const crypto = require('crypto');
const express = require('express');
const db = require('../../config/db');
const { authenticateToken, requireRole } = require('../../middleware/auth');
const { calculatePayoutBatch, releasePayoutBatch } = require('../../ledger/ledgerService');
const { dispatchAgentBroadcast } = require('../../agents/agentStub');
const { launchVotingCalls, sendBulkSmsAndVoice } = require('../../telephony/telephonyService');
const { emitGroupEvent, broadcastToGroup, broadcastToBuyer } = require('../sync/syncService');
const { uploadImageOrPdf, enforceMediaSizeLimits } = require('../../middleware/upload');
const { isSupabaseStorageConfigured, uploadMediaBuffer } = require('../../config/storage');

const router = express.Router();

const CANONICAL_ORDER_STATUSES = new Set([
    'OPEN_FOR_MATCH',
    'QUOTED',
    'SAMPLE_PENDING',
    'SAMPLE_APPROVED',
    'SHG_VOTING',
    'ESCROW_PENDING',
    'IN_PRODUCTION',
    'QUALITY_GATE',
    'DISPATCHED',
    'DELIVERED',
    'SETTLED',
    'DISPUTED',
    'CANCELLED',
]);

const LEGACY_STAGE_TO_CANONICAL = {
    'sample sign-off': 'SAMPLE_PENDING',
    'majority vote': 'SHG_VOTING',
    'material dispatched': 'IN_PRODUCTION',
    'in production': 'IN_PRODUCTION',
    '10-point qc': 'QUALITY_GATE',
    dispatched: 'DISPATCHED',
    delivered: 'DELIVERED',
    settled: 'SETTLED',
};

const VALID_CATEGORIES = new Set(['GARMENTS', 'FOOD', 'HANDICRAFTS']);
const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const SERVICE_ORDER_STATUSES = new Set([
    'pending_leader_review',
    'voting_in_progress',
    'awaiting_initial_payment',
    'initial_payment_submitted',
    'in_production',
    'awaiting_final_payment',
    'final_payment_submitted',
    'distributing_payouts',
    'settled',
]);

function normalizeBulkOrderStatus(rawStatus) {
    if (!rawStatus) return null;
    const trimmed = String(rawStatus).trim();
    if (trimmed === trimmed.toLowerCase() && SERVICE_ORDER_STATUSES.has(trimmed)) {
        return trimmed;
    }
    const upper = trimmed.toUpperCase();
    if (CANONICAL_ORDER_STATUSES.has(upper)) return upper;
    return LEGACY_STAGE_TO_CANONICAL[trimmed.toLowerCase()] || null;
}

function normalizeOrderCategory(rawCategory, fallback = 'GARMENTS') {
    const upper = String(rawCategory || '').trim().toUpperCase();
    if (VALID_CATEGORIES.has(upper)) return upper;
    if (VALID_CATEGORIES.has(fallback)) return fallback;
    return 'GARMENTS';
}

async function resolveGroupOrder(client, gid, orderRef) {
    if (!orderRef) return null;
    const ref = String(orderRef).trim();
    if (!ref) return null;
    const res = await client.query(
        `SELECT * FROM bulk_orders
         WHERE (id::text = $1 OR order_code = $1)
           AND (
               gid = $2
               OR (assigned_shg_id IS NOT NULL AND assigned_shg_id = (SELECT shg_id FROM shg_groups WHERE gid = $2))
           )
         LIMIT 1`,
        [ref, gid]
    );
    return res.rows[0] || null;
}

function formatOrderForResponse(row) {
    if (!row) return null;
    return {
        ...row,
        order_id: row.order_code,
        unit_quote: Number(row.agreed_unit_price ?? row.unit_quote ?? 0),
        total_price: Number(row.total_price || 0),
        initial_amount: Number(row.initial_amount || 0),
        amount_paid: Number(row.amount_paid || 0),
        remaining_amount: Number(row.remaining_amount || 0),
    };
}

async function allocateOrderToSakhis(client, gid, order) {
    const membersRes = await client.query(
        `SELECT sp.user_id, sp.work_duration
         FROM sakhi_profiles sp
         WHERE sp.gid = $1
         ORDER BY sp.user_id ASC`,
        [gid]
    );
    const members = membersRes.rows;
    if (members.length === 0) return [];

    const totalQty = Math.max(1, Number(order.quantity) || members.length);
    const baseShare = Math.floor(totalQty / members.length);
    let remainder = totalQty % members.length;
    const out = [];

    for (const m of members) {
        const units = baseShare + (remainder > 0 ? 1 : 0);
        if (remainder > 0) remainder -= 1;

        await client.query(
            `INSERT INTO sakhi_current_status (
                user_id, gid, current_task_id, order_code,
                assigned_units, completed_units, percent_completed,
                remaining_duration, last_update_channel, updated_at
             )
             VALUES ($1, $2, $3::uuid, $4, $5, 0, 0, $6, 'App', NOW())
             ON CONFLICT (user_id) DO UPDATE
             SET current_task_id = EXCLUDED.current_task_id,
                 order_code = EXCLUDED.order_code,
                 assigned_units = EXCLUDED.assigned_units,
                 completed_units = 0,
                 percent_completed = 0,
                 remaining_duration = EXCLUDED.remaining_duration,
                 updated_at = NOW()`,
            [m.user_id, gid, order.id, order.order_code, units, m.work_duration]
        );

        await client.query(
            `INSERT INTO sakhi_history (user_id, gid, task_id, order_code, task_type, time_taken, payment_status)
             VALUES ($1, $2, $3::uuid, $4, $5, $6, 'pending')
             ON CONFLICT (user_id, task_id) DO NOTHING`,
            [m.user_id, gid, order.id, order.order_code, order.task_type || order.category, m.work_duration]
        );

        out.push({ userId: m.user_id, assignedUnits: units });
    }
    return out;
}

async function buildLeaderVote(client, voteRow, totalMembers) {
    if (!voteRow) return null;
    const respRes = await client.query(
        'SELECT user_id, choice, channel, call_status, voted_at FROM vote_responses WHERE vote_id = $1',
        [voteRow.vote_id]
    );
    const votesByMember = {};
    let yesCount = 0;
    let noCount = 0;
    for (const r of respRes.rows) {
        votesByMember[r.user_id] = r.choice;
        if (r.choice === 'YES') yesCount += 1;
        if (r.choice === 'NO') noCount += 1;
    }
    return {
        id: voteRow.vote_id,
        orderId: voteRow.order_id || null,
        orderCode: voteRow.resolved_order_code || voteRow.order_code || '',
        orderRef: voteRow.resolved_order_code || voteRow.order_code || voteRow.order_id || '',
        voteType: voteRow.vote_type,
        title: voteRow.question,
        question: voteRow.question,
        language: voteRow.language,
        status: voteRow.status,
        majorityReached: voteRow.status === 'passed',
        yesCount,
        noCount,
        pendingCount: Math.max(0, totalMembers - yesCount - noCount),
        totalMembers,
        votesByMember,
        responses: respRes.rows,
        createdAt: voteRow.created_at,
    };
}

router.use(authenticateToken, requireRole('leader'));

// GET /api/leader/dashboard
router.get('/dashboard', async (req, res) => {
    try {
        const gid = req.user.gid;
        if (!gid) {
            return res.status(404).json({ error: 'No SHG group associated with this Leader.' });
        }

        const groupRes = await db.query(
            `SELECT g.gid, g.shg_id, g.group_name, g.group_work,
                    g.category, g.cover_image_url, g.per_person_daily_wage,
                    g.margin_percent, g.travel_expense, g.initial_payment_percent,
                    g.upi_id, g.upi_qr_url, g.happiness_score, g.total_ratings,
                    smp.nrlm_shg_code, smp.primary_category, smp.district, smp.state,
                    u.name AS leader_name, u.phone_number AS phone, u.email_id AS email, u.address, u.pincode
             FROM shg_groups g
             JOIN users u ON u.id = g.leader_id
             LEFT JOIN shg_matching_profiles smp ON smp.shg_id = g.shg_id
             WHERE g.gid = $1`,
            [gid]
        );
        const g = groupRes.rows[0];

        const unavailableRes = await db.query(
            `SELECT TO_CHAR(unavailable_date, 'YYYY-MM-DD') AS date_str, reason, order_id, order_code
             FROM shg_unavailable_dates
             WHERE gid = $1
             ORDER BY unavailable_date ASC`,
            [gid]
        );

        const membersRes = await db.query(
            `SELECT u.id, u.name, u.phone_number, sp.work, sp.work_duration, sp.happiness_score,
                    scs.current_task_id, scs.order_code AS status_order_code, bo.order_code AS resolved_order_code,
                    scs.assigned_units, scs.completed_units, scs.percent_completed,
                    scs.sharing, scs.remaining_duration, scs.last_update_channel
             FROM sakhi_profiles sp
             JOIN users u ON u.id = sp.user_id
             LEFT JOIN sakhi_current_status scs ON scs.user_id = u.id
             LEFT JOIN bulk_orders bo ON bo.id = scs.current_task_id
             WHERE sp.gid = $1
             ORDER BY u.name ASC`,
            [gid]
        );

        const ordersRes = await db.query(
            `SELECT * FROM bulk_orders
             WHERE gid = $1
                OR (assigned_shg_id IS NOT NULL AND assigned_shg_id = (SELECT shg_id FROM shg_groups WHERE gid = $1))
             ORDER BY created_at DESC`,
            [gid]
        );

        const voteRes = await db.query(
            `SELECT v.*, bo.order_code AS resolved_order_code
             FROM votes v
             LEFT JOIN bulk_orders bo ON bo.id = v.order_id
             WHERE v.gid = $1 AND v.status IN ('active', 'passed')
             ORDER BY v.created_at DESC
             LIMIT 1`,
            [gid]
        );
        const activeVote = await buildLeaderVote(db, voteRes.rows[0], membersRes.rows.length);

        const sharedRes = await db.query(
            `SELECT ws.*, uf.name AS from_name, ut.name AS to_name, bo.order_code AS resolved_order_code
             FROM work_sharing ws
             JOIN users uf ON uf.id = ws.from_id
             JOIN users ut ON ut.id = ws.to_id
             LEFT JOIN bulk_orders bo ON bo.id = ws.shared_task_id
             WHERE ws.gid = $1
             ORDER BY ws.created_at DESC`,
            [gid]
        );

        const batchesRes = await db.query(
            `SELECT pb.*, bo.order_code AS resolved_order_code
             FROM payout_batches pb
             LEFT JOIN bulk_orders bo ON bo.id = pb.order_id
             WHERE pb.gid = $1
             ORDER BY pb.created_at DESC`,
            [gid]
        );

        let latestTransactions = [];
        if (batchesRes.rows.length > 0) {
            const txRes = await db.query(
                `SELECT lt.*, u.name
                 FROM ledger_transactions lt
                 JOIN users u ON u.id = lt.user_id
                 WHERE lt.batch_id = $1
                 ORDER BY lt.tx_id ASC`,
                [batchesRes.rows[0].batch_id]
            );
            latestTransactions = txRes.rows;
        }

        const minutesRes = await db.query(
            `SELECT minute_id AS id, transcript, language, discard_raw_audio AS "discardRawAudio", created_at AS "recordedAt"
             FROM spoken_minutes
             WHERE gid = $1
             ORDER BY created_at DESC`,
            [gid]
        );

        const broadcastsRes = await db.query(
            `SELECT broadcast_id AS id, title, message, channel, target_ids AS "targetIds", created_at AS "sentAt"
             FROM broadcast_messages
             WHERE gid = $1
             ORDER BY created_at DESC`,
            [gid]
        );

        const latestOrder = ordersRes.rows[0] || null;
        const latestBatch = batchesRes.rows[0] || null;

        return res.json({
            groupInfo: g
                ? {
                      gid: g.gid,
                      shgId: g.shg_id || null,
                      nrlmShgCode: g.nrlm_shg_code || null,
                      primaryCategory: g.primary_category || null,
                      district: g.district || null,
                      state: g.state || null,
                      groupName: g.group_name,
                      workGroupCanDo: g.group_work,
                      category: g.category || 'service',
                      coverImageUrl: g.cover_image_url || '',
                      perPersonDailyWage: Number(g.per_person_daily_wage || 0),
                      marginPercent: Number(g.margin_percent ?? 20),
                      travelExpense: Number(g.travel_expense || 0),
                      initialPaymentPercent: Number(g.initial_payment_percent ?? 30),
                      upiId: g.upi_id || '',
                      upiQrUrl: g.upi_qr_url || '',
                      happinessScore: Number(g.happiness_score ?? 5),
                      totalRatings: Number(g.total_ratings || 0),
                      leaderName: g.leader_name,
                      phone: g.phone,
                      email: g.email,
                      address: g.address,
                      pincode: g.pincode,
                  }
                : null,
            unavailableDates: unavailableRes.rows,
            members: membersRes.rows.map((m) => ({
                id: m.id,
                name: m.name,
                phoneNumber: m.phone_number,
                work: m.work,
                workDuration: m.work_duration,
                happinessScore: Number(m.happiness_score),
                currentTaskId: m.current_task_id,
                currentTaskCode: m.resolved_order_code || m.status_order_code || null,
                assignedUnits: m.assigned_units ?? 0,
                completedUnits: m.completed_units ?? 0,
                percentCompleted: Number(m.percent_completed ?? 0),
                sharing: Boolean(m.sharing),
                remainingDuration: m.remaining_duration || '—',
                lastUpdateChannel: m.last_update_channel || 'App',
            })),
            orders: ordersRes.rows.map(formatOrderForResponse),
            activeOrder: latestOrder
                ? {
                      id: latestOrder.id,
                      orderId: latestOrder.id,
                      orderCode: latestOrder.order_code,
                      orderType: latestOrder.order_type || 'bulk_rfq',
                      title: latestOrder.title,
                      category: latestOrder.category,
                      taskType: latestOrder.task_type || latestOrder.category,
                      quantity: latestOrder.quantity,
                      bookedDates: latestOrder.booked_dates || [],
                      workersBooked: latestOrder.workers_booked ?? 1,
                      materialCost: Number(latestOrder.material_cost || 0),
                      labourCost: Number(latestOrder.labour_cost || 0),
                      marginPercent: Number(latestOrder.margin_percent || 20),
                      quotePerUnit: Number(latestOrder.agreed_unit_price || latestOrder.unit_quote || 0),
                      totalPrice: Number(latestOrder.total_price || 0),
                      totalValue:
                          Number(latestOrder.total_price || 0) ||
                          Number((Number(latestOrder.agreed_unit_price || 0) * latestOrder.quantity).toFixed(2)),
                      initialAmount: Number(latestOrder.initial_amount || 0),
                      remainingAmount: Number(latestOrder.remaining_amount || 0),
                      amountPaid: Number(latestOrder.amount_paid || 0),
                      initialPaymentStatus: latestOrder.initial_payment_status || 'locked',
                      initialPaymentUtr: latestOrder.initial_payment_utr || null,
                      finalPaymentStatus: latestOrder.final_payment_status || 'locked',
                      finalPaymentUtr: latestOrder.final_payment_utr || null,
                      deliveryStatus: latestOrder.delivery_status || 'pending',
                      stage: latestOrder.status,
                      status: latestOrder.status,
                      qcPassed: latestOrder.qc_passed,
                      qcChecklist: latestOrder.qc_checklist,
                      rawMaterialOrdered: latestOrder.raw_material_triggered,
                  }
                : null,
            activeVote,
            sharedWork: sharedRes.rows.map((r) => ({
                fromId: r.from_id,
                fromName: r.from_name,
                toId: r.to_id,
                toName: r.to_name,
                sharedTaskId: r.shared_task_id,
                sharedTaskCode: r.resolved_order_code || r.order_code || null,
                amountOfWorkShared: r.amount_of_work_shared,
                moneyValueOfShare: Number(r.money_value_of_share),
                percentTaskCompleted: Number(r.percent_task_completed),
            })),
            payoutBatches: batchesRes.rows,
            payoutBatch: latestBatch
                ? {
                      id: latestBatch.batch_id,
                      orderId: latestBatch.order_id,
                      orderCode: latestBatch.resolved_order_code || latestBatch.order_code || null,
                      splitPolicy: latestBatch.split_policy === 'equal' ? 'Equal Split' : 'Piece-Rate',
                      totalPool: Number(latestBatch.total_pool),
                      voteId: latestBatch.vote_id,
                      status: latestBatch.status.toUpperCase(),
                      releasedAt: latestBatch.released_at,
                      transactions: latestTransactions,
                  }
                : null,
            spokenMinutes: minutesRes.rows,
            announcements: broadcastsRes.rows,
        });
    } catch (err) {
        console.error('[Leader Dashboard Error]', err);
        return res.status(500).json({ error: 'Failed to load Leader dashboard.' });
    }
});

// POST /api/leader/orders
router.post('/orders', async (req, res) => {
    try {
        const gid = req.user.gid;
        const {
            title = 'Bulk SHG Order',
            category,
            taskType = 'Production',
            quantity,
            targetDeadline = null,
            sampleRequired = true,
            materialCost = 0,
            labourCost = 0,
            marginPercent = 20,
            status = 'SAMPLE_PENDING',
        } = req.body || {};

        const qty = Number(quantity);
        if (!Number.isInteger(qty) || qty <= 0) {
            return res.status(400).json({ error: 'Positive integer quantity is required.' });
        }

        const normalizedStatus = normalizeBulkOrderStatus(status);
        if (!normalizedStatus) {
            return res.status(400).json({ error: `Invalid order status '${status}'.` });
        }

        const grpRes = await db.query(
            `SELECT g.shg_id, smp.primary_category
             FROM shg_groups g
             LEFT JOIN shg_matching_profiles smp ON smp.shg_id = g.shg_id
             WHERE g.gid = $1`,
            [gid]
        );
        const grp = grpRes.rows[0] || {};
        const resolvedCategory = normalizeOrderCategory(
            category || taskType,
            grp.primary_category || 'GARMENTS'
        );

        const mat = Number(materialCost) || 0;
        const lab = Number(labourCost) || 0;
        const margin = Number(marginPercent) || 0;
        const unitQuote = Number(((mat + lab) * (1 + margin / 100)).toFixed(2));
        const orderValue = Number((unitQuote * qty).toFixed(2));
        const buyerFeeAmount = Number((orderValue * 0.05).toFixed(2));
        const totalBuyerPayable = Number((orderValue + buyerFeeAmount).toFixed(2));
        const orderCode = `ORD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

        const insertRes = await db.query(
            `INSERT INTO bulk_orders (
                order_code, assigned_shg_id, gid, title, category, task_type, quantity,
                target_deadline, sample_required,
                material_cost, labour_cost, margin_percent,
                agreed_unit_price, buyer_fee_percent, buyer_fee_amount, total_buyer_payable,
                status
            ) VALUES (
                $1, $2, $3, $4, $5, $6, $7,
                COALESCE($8::date, CURRENT_DATE + 14), $9,
                $10, $11, $12,
                $13, 5.00, $14, $15,
                $16
            )
            RETURNING *`,
            [
                orderCode,
                grp.shg_id || null,
                gid,
                title,
                resolvedCategory,
                taskType,
                qty,
                targetDeadline || null,
                Boolean(sampleRequired),
                mat,
                lab,
                margin,
                unitQuote,
                buyerFeeAmount,
                totalBuyerPayable,
                normalizedStatus,
            ]
        );

        const order = formatOrderForResponse(insertRes.rows[0]);
        emitGroupEvent(gid, 'ORDER_UPDATED', order);
        return res.status(201).json({ order });
    } catch (err) {
        console.error('[Create Order Error]', err);
        return res.status(500).json({ error: 'Failed to create order.' });
    }
});

// PATCH /api/leader/orders/:orderId/status
router.patch('/orders/:orderId/status', async (req, res) => {
    try {
        const { orderId } = req.params;
        const { status, stage, deliveryStatus } = req.body || {};
        const requestedStatus = status || stage;
        if (!requestedStatus && !deliveryStatus) {
            return res.status(400).json({ error: 'status or deliveryStatus is required.' });
        }

        const order = await resolveGroupOrder(db, req.user.gid, orderId);
        if (!order) {
            return res.status(404).json({ error: 'Order not found.' });
        }

        let normalizedStatus = order.status;
        if (requestedStatus) {
            normalizedStatus = normalizeBulkOrderStatus(requestedStatus);
            if (!normalizedStatus) {
                return res.status(400).json({ error: `Unsupported order status '${requestedStatus}'.` });
            }
            if (normalizedStatus === 'DISPATCHED' && !order.qc_passed) {
                return res.status(400).json({
                    error: '10-Point Quality Gate must pass before moving order to DISPATCHED.',
                });
            }
        }

        const nextDeliveryStatus = deliveryStatus ? String(deliveryStatus).trim() : order.delivery_status;
        const updatedRes = await db.query(
            `UPDATE bulk_orders
             SET status = $1,
                 delivery_status = COALESCE($2, delivery_status),
                 gid = COALESCE(gid, $3),
                 updated_at = NOW()
             WHERE id = $4
             RETURNING *`,
            [normalizedStatus, nextDeliveryStatus, req.user.gid, order.id]
        );
        const formatted = formatOrderForResponse(updatedRes.rows[0]);
        emitGroupEvent(req.user.gid, 'ORDER_UPDATED', formatted);
        if (updatedRes.rows[0].buyer_id) {
            broadcastToBuyer(updatedRes.rows[0].buyer_id, 'ORDER_UPDATED', {
                orderId: formatted.orderId,
                orderUuid: formatted.id,
                status: formatted.status,
                deliveryStatus: formatted.deliveryStatus,
            });
        }
        return res.json({ order: formatted });
    } catch (err) {
        console.error('[Order Status Error]', err);
        return res.status(500).json({ error: 'Failed to update order status.' });
    }
});

// POST /api/leader/orders/:orderId/allocate
router.post('/orders/:orderId/allocate', async (req, res) => {
    try {
        const { orderId } = req.params;
        const gid = req.user.gid;

        const { resolvedOrder, allocations } = await db.withTransaction(async (client) => {
            const order = await resolveGroupOrder(client, gid, orderId);
            if (!order) {
                const err = new Error('Order not found.');
                err.statusCode = 404;
                throw err;
            }
            await client.query('SELECT id FROM bulk_orders WHERE id = $1 FOR UPDATE', [order.id]);

            const membersRes = await client.query(
                `SELECT sp.user_id, sp.work_duration
                 FROM sakhi_profiles sp
                 WHERE sp.gid = $1
                 ORDER BY sp.user_id ASC`,
                [gid]
            );
            const members = membersRes.rows;
            if (members.length === 0) {
                const err = new Error('No Sakhis in this group to allocate units to.');
                err.statusCode = 400;
                throw err;
            }

            const baseShare = Math.floor(order.quantity / members.length);
            let remainder = order.quantity % members.length;
            const out = [];

            for (const m of members) {
                const units = baseShare + (remainder > 0 ? 1 : 0);
                if (remainder > 0) remainder -= 1;

                await client.query(
                    `INSERT INTO sakhi_current_status (
                        user_id, gid, current_task_id, order_code,
                        assigned_units, completed_units, percent_completed,
                        remaining_duration, last_update_channel, updated_at
                     )
                     VALUES ($1, $2, $3::uuid, $4, $5, 0, 0, $6, 'App', NOW())
                     ON CONFLICT (user_id) DO UPDATE
                     SET current_task_id = EXCLUDED.current_task_id,
                         order_code = EXCLUDED.order_code,
                         assigned_units = EXCLUDED.assigned_units,
                         completed_units = 0,
                         percent_completed = 0,
                         remaining_duration = EXCLUDED.remaining_duration,
                         updated_at = NOW()`,
                    [m.user_id, gid, order.id, order.order_code, units, m.work_duration]
                );

                await client.query(
                    `INSERT INTO sakhi_history (user_id, gid, task_id, order_code, task_type, time_taken, payment_status)
                     VALUES ($1, $2, $3::uuid, $4, $5, $6, 'pending')
                     ON CONFLICT (user_id, task_id) DO NOTHING`,
                    [m.user_id, gid, order.id, order.order_code, order.task_type || order.category, m.work_duration]
                );

                out.push({ userId: m.user_id, assignedUnits: units });
            }

            return { resolvedOrder: order, allocations: out };
        });

        emitGroupEvent(gid, 'PROGRESS_UPDATED', {
            orderId: resolvedOrder.id,
            orderCode: resolvedOrder.order_code,
            allocations,
        });
        return res.json({
            orderId: resolvedOrder.id,
            orderCode: resolvedOrder.order_code,
            allocations,
        });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Allocate Order Error]', err);
        return res.status(500).json({ error: 'Failed to allocate order units.' });
    }
});

// PATCH /api/leader/orders/:orderId/qc
router.patch('/orders/:orderId/qc', async (req, res) => {
    try {
        const { orderId } = req.params;
        const { qcChecklist = [], qcPassed = false } = req.body || {};

        const order = await resolveGroupOrder(db, req.user.gid, orderId);
        if (!order) {
            return res.status(404).json({ error: 'Order not found.' });
        }

        const updatedRes = await db.query(
            `UPDATE bulk_orders
             SET qc_checklist = $1::jsonb,
                 qc_passed = $2,
                 gid = COALESCE(gid, $3),
                 updated_at = NOW()
             WHERE id = $4
             RETURNING *`,
            [JSON.stringify(qcChecklist), Boolean(qcPassed), req.user.gid, order.id]
        );

        const formatted = formatOrderForResponse(updatedRes.rows[0]);
        emitGroupEvent(req.user.gid, 'ORDER_UPDATED', formatted);
        return res.json({ order: formatted });
    } catch (err) {
        console.error('[QC Update Error]', err);
        return res.status(500).json({ error: 'Failed to save QC checklist.' });
    }
});

// POST /api/leader/orders/:orderId/trigger-materials
router.post('/orders/:orderId/trigger-materials', async (req, res) => {
    try {
        const { orderId } = req.params;
        const gid = req.user.gid;

        const order = await resolveGroupOrder(db, gid, orderId);
        if (!order) {
            return res.status(404).json({ error: 'Order not found.' });
        }

        const voteRes = await db.query(
            `SELECT * FROM votes
             WHERE gid = $1 AND order_id = $2::uuid AND vote_type = 'order_accept' AND status = 'passed'
             LIMIT 1`,
            [gid, order.id]
        );
        if (voteRes.rows.length === 0) {
            return res.status(403).json({
                error: 'Majority order_accept vote must pass before triggering consolidated raw materials.',
            });
        }

        const updatedRes = await db.query(
            `UPDATE bulk_orders
             SET raw_material_triggered = TRUE,
                 status = 'IN_PRODUCTION',
                 gid = COALESCE(gid, $1),
                 updated_at = NOW()
             WHERE id = $2
             RETURNING *`,
            [gid, order.id]
        );

        const formatted = formatOrderForResponse(updatedRes.rows[0]);
        emitGroupEvent(gid, 'ORDER_UPDATED', formatted);
        return res.json({ order: formatted });
    } catch (err) {
        console.error('[Trigger Materials Error]', err);
        return res.status(500).json({ error: 'Failed to trigger raw material order.' });
    }
});

// POST /api/leader/votes
router.post('/votes', async (req, res) => {
    try {
        const gid = req.user.gid;
        const {
            orderId = null,
            voteType = 'order_accept',
            question,
            language = 'Hindi',
        } = req.body || {};

        if (!question || !String(question).trim()) {
            return res.status(400).json({ error: 'Voting question is required.' });
        }

        const normalizedType = voteType === 'payout_release' ? 'payout_release' : 'order_accept';
        const voteId = `VOT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

        const voteRow = await db.withTransaction(async (client) => {
            const resolved = orderId ? await resolveGroupOrder(client, gid, orderId) : null;
            const resolvedOrderId = resolved ? resolved.id : null;
            const resolvedOrderCode = resolved
                ? resolved.order_code
                : orderId
                ? String(orderId).trim().slice(0, 30)
                : null;

            const inserted = await client.query(
                `INSERT INTO votes (vote_id, gid, order_id, order_code, vote_type, question, language, status, created_by)
                 VALUES ($1, $2, $3::uuid, $4, $5, $6, $7, 'active', $8)
                 RETURNING *`,
                [
                    voteId,
                    gid,
                    resolvedOrderId,
                    resolvedOrderCode,
                    normalizedType,
                    String(question).trim(),
                    language,
                    req.user.id,
                ]
            );

            let updatedServiceOrder = null;
            if (
                resolved &&
                normalizedType === 'order_accept' &&
                resolved.status === 'pending_leader_review'
            ) {
                const upOrdRes = await client.query(
                    `UPDATE bulk_orders
                     SET status = 'voting_in_progress', updated_at = NOW()
                     WHERE id = $1::uuid
                     RETURNING *`,
                    [resolved.id]
                );
                updatedServiceOrder = upOrdRes.rows[0] || null;
            }

            return {
                vote: { ...inserted.rows[0], resolved_order_code: resolvedOrderCode },
                updatedServiceOrder,
            };
        });

        const membersRes = await db.query(
            'SELECT u.id, u.phone_number FROM sakhi_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.gid = $1',
            [gid]
        );

        const ivrStubResponse = await launchVotingCalls({
            gid,
            voteId,
            question: voteRow.vote.question,
            language,
            recipients: membersRes.rows,
        });

        const payload = await buildLeaderVote(db, voteRow.vote, membersRes.rows.length);
        emitGroupEvent(gid, 'VOTE_STARTED', payload);
        if (voteRow.updatedServiceOrder) {
            emitGroupEvent(gid, 'ORDER_UPDATED', formatOrderForResponse(voteRow.updatedServiceOrder));
        }

        return res.status(201).json({ vote: payload, ivr: ivrStubResponse });
    } catch (err) {
        console.error('[Create Vote Error]', err);
        return res.status(500).json({ error: 'Failed to launch voting campaign.' });
    }
});

// POST /api/leader/payouts/calculate
router.post('/payouts/calculate', async (req, res) => {
    try {
        const { orderId = null, splitPolicy = 'piece_rate', totalPool = 0, voteId = null, idempotencyKey } =
            req.body || {};

        const resolvedOrder = orderId ? await resolveGroupOrder(db, req.user.gid, orderId) : null;
        if (orderId && !resolvedOrder) {
            return res.status(404).json({ error: 'Target order not found for payout calculation.' });
        }

        const result = await calculatePayoutBatch({
            gid: req.user.gid,
            orderId: resolvedOrder?.id || null,
            orderCode: resolvedOrder?.order_code || null,
            splitPolicy,
            totalPool,
            voteId,
            createdBy: req.user.id,
            idempotencyKey,
        });
        return res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Calculate Payout Error]', err);
        return res.status(500).json({ error: 'Failed to calculate payout batch.' });
    }
});

// POST /api/leader/payouts/:batchId/distribute
router.post('/payouts/:batchId/distribute', async (req, res) => {
    const { batchId } = req.params;
    const gid = req.user.gid;

    try {
        const result = await db.withTransaction(async (client) => {
            const batchRes = await client.query(
                'SELECT * FROM payout_batches WHERE batch_id = $1 AND gid = $2 FOR UPDATE',
                [batchId, gid]
            );
            if (batchRes.rows.length === 0) {
                const err = new Error('Payout batch not found.');
                err.statusCode = 404;
                throw err;
            }
            const batch = batchRes.rows[0];

            const txRes = await client.query(
                `UPDATE ledger_transactions
                 SET disbursement_status = CASE
                         WHEN disbursement_status = 'pending' THEN 'sent_by_leader'
                         ELSE disbursement_status
                     END,
                     sent_at = COALESCE(sent_at, NOW())
                 WHERE batch_id = $1
                 RETURNING *`,
                [batchId]
            );

            return { batch, transactions: txRes.rows };
        });

        emitGroupEvent(gid, 'PAYOUT_SENT', result.batch);
        return res.json(result);
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Distribute Payout Error]', err);
        return res.status(500).json({ error: 'Failed to mark payout batch as sent to workers.' });
    }
});

// POST /api/leader/payouts/:batchId/release
router.post('/payouts/:batchId/release', async (req, res) => {
    try {
        const result = await releasePayoutBatch({
            gid: req.user.gid,
            batchId: req.params.batchId,
        });
        emitGroupEvent(req.user.gid, 'PAYOUT_RELEASED', result.batch);
        return res.json(result);
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Release Payout Error]', err);
        return res.status(500).json({ error: 'Failed to release UPI escrow payout.' });
    }
});

// POST /api/leader/comms/broadcast
router.post('/comms/broadcast', async (req, res) => {
    try {
        const gid = req.user.gid;
        const { title = 'Group Broadcast', message, channel = 'SMS + Voice', targetIds = [] } = req.body || {};
        if (!message || !String(message).trim()) {
            return res.status(400).json({ error: 'Broadcast message is required.' });
        }

        const insertRes = await db.query(
            `INSERT INTO broadcast_messages (gid, title, message, channel, target_ids, created_by)
             VALUES ($1, $2, $3, $4, $5::jsonb, $6)
             RETURNING broadcast_id AS id, title, message, channel, target_ids AS "targetIds", created_at AS "sentAt"`,
            [gid, title, String(message).trim(), channel, JSON.stringify(targetIds), req.user.id]
        );

        const agentStatus = await dispatchAgentBroadcast({ gid, title, message, targetIds });
        const ivrStatus = await sendBulkSmsAndVoice({ gid, message, channel, recipients: targetIds });

        const broadcast = insertRes.rows[0];
        emitGroupEvent(gid, 'BROADCAST_SENT', broadcast);

        return res.status(201).json({ broadcast, agentStatus, ivrStatus });
    } catch (err) {
        console.error('[Broadcast Error]', err);
        return res.status(500).json({ error: 'Failed to dispatch broadcast.' });
    }
});

// POST /api/leader/comms/minutes
router.post('/comms/minutes', async (req, res) => {
    try {
        const gid = req.user.gid;
        const { transcript, language = 'Hindi', discardRawAudio = true } = req.body || {};
        if (!transcript || !String(transcript).trim()) {
            return res.status(400).json({ error: 'Consented transcript text is required.' });
        }

        const insertRes = await db.query(
            `INSERT INTO spoken_minutes (gid, transcript, language, discard_raw_audio, created_by)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING minute_id AS id, transcript, language, discard_raw_audio AS "discardRawAudio", created_at AS "recordedAt"`,
            [gid, String(transcript).trim(), language, Boolean(discardRawAudio), req.user.id]
        );

        return res.status(201).json({ minute: insertRes.rows[0] });
    } catch (err) {
        console.error('[Spoken Minutes Error]', err);
        return res.status(500).json({ error: 'Failed to save spoken minutes.' });
    }
});

// GET /api/leader/exports/ledger.csv
router.get('/exports/ledger.csv', async (req, res) => {
    try {
        const gid = req.user.gid;
        const rowsRes = await db.query(
            `SELECT COALESCE(o.order_code, o.id::text) AS order_id,
                    o.title,
                    o.status AS order_status,
                    o.agreed_unit_price AS unit_quote,
                    u.id AS sakhi_id,
                    u.name AS sakhi_name,
                    scs.assigned_units,
                    scs.completed_units,
                    scs.percent_completed,
                    scs.last_update_channel,
                    COALESCE(lt.net_payable, 0) AS net_payable,
                    COALESCE(lt.disbursement_status, lt.status, 'pending') AS payout_status
             FROM sakhi_profiles sp
             JOIN users u ON u.id = sp.user_id
             LEFT JOIN sakhi_current_status scs ON scs.user_id = u.id
             LEFT JOIN bulk_orders o ON o.id = scs.current_task_id
             LEFT JOIN LATERAL (
                 SELECT net_payable, status, disbursement_status
                 FROM ledger_transactions lt_inner
                 WHERE lt_inner.user_id = u.id AND lt_inner.gid = $1
                 ORDER BY lt_inner.tx_id DESC
                 LIMIT 1
             ) lt ON TRUE
             WHERE sp.gid = $1
             ORDER BY u.id ASC`,
            [gid]
        );

        const headers = [
            'GroupID',
            'OrderID',
            'OrderTitle',
            'OrderStatus',
            'UnitQuoteINR',
            'SakhiID',
            'SakhiName',
            'AssignedUnits',
            'CompletedUnits',
            'PercentCompleted',
            'LastUpdateChannel',
            'NetPayableINR',
            'PayoutStatus',
        ];
        const lines = rowsRes.rows.map((r) =>
            [
                gid,
                r.order_id || '',
                r.title || '',
                r.order_status || '',
                r.unit_quote ?? '',
                r.sakhi_id,
                r.sakhi_name,
                r.assigned_units ?? 0,
                r.completed_units ?? 0,
                r.percent_completed ?? 0,
                r.last_update_channel || 'App',
                r.net_payable ?? 0,
                r.payout_status || 'pending',
            ]
                .map((v) => `"${String(v).replace(/"/g, '""')}"`)
                .join(',')
        );

        const csv = [headers.join(','), ...lines].join('\n');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="sakhisetu-ledger-${gid}.csv"`);
        return res.send(csv);
    } catch (err) {
        console.error('[CSV Export Error]', err);
        return res.status(500).json({ error: 'Failed to export CSV ledger.' });
    }
});

function handleSampleUpload(req, res, next) {
    if (req.is('multipart/form-data')) {
        return uploadImageOrPdf.fields([
            { name: 'samplePhoto', maxCount: 5 },
            { name: 'sampleMedia', maxCount: 5 },
            { name: 'file', maxCount: 5 },
        ])(req, res, (err) => {
            if (err) {
                return res.status(400).json({ error: err.message });
            }
            return enforceMediaSizeLimits(req, res, next);
        });
    }
    return next();
}

function collectUploadedFiles(req) {
    const out = [];
    if (req.file) out.push(req.file);
    if (Array.isArray(req.files)) {
        out.push(...req.files);
    } else if (req.files && typeof req.files === 'object') {
        for (const group of Object.values(req.files)) {
            if (Array.isArray(group)) out.push(...group);
        }
    }
    return out;
}

// ============================================================================
// BUYER <-> LEADER BRIDGE ENDPOINTS
// ============================================================================

// GET /api/leader/buyer-requests
router.get('/buyer-requests', async (req, res) => {
    try {
        const gid = req.user.gid;
        const grpRes = await db.query('SELECT gid, shg_id FROM shg_groups WHERE gid = $1', [gid]);
        const shgId = grpRes.rows[0]?.shg_id || null;

        if (!shgId) {
            return res.json({ shgId: null, requests: [], assignedOrders: [] });
        }

        const quotesRes = await db.query(
            `SELECT q.*,
                    bo.order_code, bo.buyer_id, bo.assigned_shg_id, bo.gid AS order_gid,
                    bo.title, bo.category, bo.quantity, bo.target_deadline, bo.sample_required,
                    bo.agreed_unit_price, bo.buyer_fee_percent, bo.buyer_fee_amount, bo.total_buyer_payable,
                    bo.status AS order_status, bo.qc_passed, bo.qc_checklist, bo.raw_material_triggered,
                    bo.created_at AS order_created_at,
                    b.contact_name AS buyer_contact_name,
                    b.kyc_status AS buyer_kyc_status,
                    b.shipping_address->>'city' AS buyer_city,
                    b.shipping_address->>'state' AS buyer_state,
                    os.description AS spec_description,
                    os.attributes AS spec_attributes,
                    os.quality_standards AS spec_quality_standards,
                    os.reference_media_urls AS spec_reference_media_urls,
                    os.packaging_instructions AS spec_packaging_instructions,
                    od.id AS delivery_id, od.qc_passed_units, od.dispatched_units,
                    od.logistics_partner, od.tracking_number, od.dispatched_at,
                    od.delivered_at, od.accepted_units, od.buyer_signoff_status
             FROM order_quotes q
             JOIN bulk_orders bo ON bo.id = q.order_id
             LEFT JOIN buyers b ON b.id = bo.buyer_id
             LEFT JOIN order_specifications os ON os.order_id = bo.id
             LEFT JOIN order_deliveries od ON od.order_id = bo.id
             WHERE q.shg_id = $1::uuid OR bo.assigned_shg_id = $1::uuid
             ORDER BY q.created_at DESC`,
            [shgId]
        );

        const orderIds = Array.from(new Set(quotesRes.rows.map((r) => r.order_id)));
        let samplesByOrder = new Map();
        if (orderIds.length > 0) {
            const samplesRes = await db.query(
                `SELECT * FROM order_samples
                 WHERE order_id = ANY($1::uuid[]) AND shg_id = $2::uuid
                 ORDER BY version_number ASC, created_at ASC`,
                [orderIds, shgId]
            );
            for (const s of samplesRes.rows) {
                if (!samplesByOrder.has(s.order_id)) samplesByOrder.set(s.order_id, []);
                samplesByOrder.get(s.order_id).push(s);
            }
        }

        const requests = quotesRes.rows.map((r) => ({
            quote_id: r.id,
            id: r.id,
            order_id: r.order_id,
            order_code: r.order_code,
            shg_id: r.shg_id,
            material_cost_per_unit: Number(r.material_cost_per_unit),
            labour_cost_per_unit: Number(r.labour_cost_per_unit),
            shg_margin_per_unit: Number(r.shg_margin_per_unit),
            unit_price: Number(r.unit_price),
            proposed_delivery_date: r.proposed_delivery_date,
            quote_status: r.quote_status,
            buyer_notes: r.buyer_notes,
            created_at: r.created_at,
            order: {
                id: r.order_id,
                order_code: r.order_code,
                title: r.title,
                category: r.category,
                quantity: r.quantity,
                target_deadline: r.target_deadline,
                sample_required: r.sample_required,
                agreed_unit_price: r.agreed_unit_price != null ? Number(r.agreed_unit_price) : null,
                status: r.order_status,
                qc_passed: r.qc_passed,
                raw_material_triggered: r.raw_material_triggered,
                assigned_shg_id: r.assigned_shg_id,
            },
            buyer: {
                id: r.buyer_id,
                contact_name: r.buyer_contact_name || 'Verified Buyer',
                kyc_status: r.buyer_kyc_status || 'PENDING',
                city: r.buyer_city || null,
                state: r.buyer_state || null,
            },
            specification: {
                description: r.spec_description || null,
                attributes: r.spec_attributes || null,
                quality_standards: r.spec_quality_standards || null,
                reference_media_urls: r.spec_reference_media_urls || [],
                packaging_instructions: r.spec_packaging_instructions || null,
            },
            samples: samplesByOrder.get(r.order_id) || [],
            delivery: r.delivery_id
                ? {
                      id: r.delivery_id,
                      qc_passed_units: r.qc_passed_units,
                      dispatched_units: r.dispatched_units,
                      logistics_partner: r.logistics_partner,
                      tracking_number: r.tracking_number,
                      dispatched_at: r.dispatched_at,
                      delivered_at: r.delivered_at,
                      accepted_units: r.accepted_units,
                      buyer_signoff_status: r.buyer_signoff_status,
                  }
                : null,
        }));

        return res.json({ shgId, requests });
    } catch (err) {
        console.error('[Leader Buyer Requests Error]', err);
        return res.status(500).json({ error: 'Failed to load incoming buyer requests.' });
    }
});

// POST /api/leader/buyer-requests/:quoteId/quote
router.post('/buyer-requests/:quoteId/quote', async (req, res) => {
    try {
        const gid = req.user.gid;
        const { quoteId } = req.params;
        const {
            material_cost_per_unit,
            labour_cost_per_unit,
            shg_margin_per_unit,
            proposed_delivery_date = null,
            notes = null,
        } = req.body || {};

        const mat = Number(material_cost_per_unit);
        const lab = Number(labour_cost_per_unit);
        const margin = Number(shg_margin_per_unit);

        if (
            !Number.isFinite(mat) ||
            !Number.isFinite(lab) ||
            !Number.isFinite(margin) ||
            mat < 0 ||
            lab < 0 ||
            margin < 0 ||
            mat + lab + margin <= 0
        ) {
            return res.status(400).json({
                error: 'Valid non-negative material_cost_per_unit, labour_cost_per_unit, and shg_margin_per_unit summing > 0 are required.',
            });
        }

        const serverUnitPrice = Number((mat + lab + margin).toFixed(2));

        const result = await db.withTransaction(async (client) => {
            const grpRes = await client.query('SELECT shg_id FROM shg_groups WHERE gid = $1', [gid]);
            const shgId = grpRes.rows[0]?.shg_id || null;
            if (!shgId) {
                const err = new Error('Your SHG group is not linked to an shg_matching_profiles record.');
                err.statusCode = 400;
                throw err;
            }

            const qRes = await client.query(
                `SELECT q.*, bo.buyer_id, bo.order_code, bo.status AS order_status
                 FROM order_quotes q
                 JOIN bulk_orders bo ON bo.id = q.order_id
                 WHERE q.id = $1::uuid AND q.shg_id = $2::uuid
                 FOR UPDATE OF q`,
                [quoteId, shgId]
            );
            if (qRes.rows.length === 0) {
                const err = new Error('Buyer quote request not found for your SHG.');
                err.statusCode = 404;
                throw err;
            }

            const existingQuote = qRes.rows[0];
            if (existingQuote.quote_status === 'ACCEPTED' || existingQuote.quote_status === 'EXPIRED') {
                const err = new Error(
                    `Quote cannot be updated when status is '${existingQuote.quote_status}'.`
                );
                err.statusCode = 409;
                throw err;
            }

            const updatedQuoteRes = await client.query(
                `UPDATE order_quotes
                 SET material_cost_per_unit = $1,
                     labour_cost_per_unit = $2,
                     shg_margin_per_unit = $3,
                     proposed_delivery_date = COALESCE($4::date, proposed_delivery_date),
                     quote_status = 'SENT',
                     buyer_notes = COALESCE($5, buyer_notes)
                 WHERE id = $6::uuid
                 RETURNING *`,
                [mat, lab, margin, proposed_delivery_date || null, notes || null, quoteId]
            );

            const updatedOrderRes = await client.query(
                `UPDATE bulk_orders
                 SET status = 'QUOTED',
                     material_cost = $1,
                     labour_cost = $2,
                     agreed_unit_price = $3,
                     gid = COALESCE(gid, $4),
                     updated_at = NOW()
                 WHERE id = $5::uuid
                 RETURNING *`,
                [mat, lab, serverUnitPrice, gid, existingQuote.order_id]
            );

            return {
                quote: updatedQuoteRes.rows[0],
                order: updatedOrderRes.rows[0],
                buyerId: existingQuote.buyer_id,
            };
        });

        broadcastToGroup(gid, 'QUOTE_SUBMITTED', {
            orderId: result.order.id,
            orderCode: result.order.order_code,
            quoteId: result.quote.id,
            unitPrice: Number(result.quote.unit_price),
        });
        if (result.buyerId) {
            broadcastToBuyer(result.buyerId, 'QUOTE_SUBMITTED', {
                orderId: result.order.id,
                orderCode: result.order.order_code,
                quoteId: result.quote.id,
                unitPrice: Number(result.quote.unit_price),
                status: result.order.status,
            });
        }

        return res.json({
            quote: result.quote,
            order: formatOrderForResponse(result.order),
        });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Leader Submit Quote Error]', err);
        return res.status(500).json({ error: 'Failed to submit itemized quote.' });
    }
});

// POST /api/leader/orders/:orderId/samples
router.post('/orders/:orderId/samples', handleSampleUpload, async (req, res) => {
    try {
        const gid = req.user.gid;
        const { orderId } = req.params;
        const body = req.body || {};

        const uploadedUrls = [];
        const files = collectUploadedFiles(req);
        if (files.length > 0 && isSupabaseStorageConfigured()) {
            for (const f of files) {
                const url = await uploadMediaBuffer({
                    buffer: f.buffer,
                    originalname: f.originalname,
                    mimetype: f.mimetype,
                    folder: 'samples',
                });
                uploadedUrls.push(url);
            }
        }

        let bodyUrls = [];
        if (Array.isArray(body.sample_media_urls)) {
            bodyUrls = body.sample_media_urls;
        } else if (typeof body.sample_media_urls === 'string' && body.sample_media_urls.trim()) {
            try {
                const parsed = JSON.parse(body.sample_media_urls);
                if (Array.isArray(parsed)) bodyUrls = parsed;
            } catch {
                bodyUrls = [body.sample_media_urls.trim()];
            }
        }
        const mediaUrls = Array.from(new Set([...uploadedUrls, ...bodyUrls])).filter(Boolean);

        const trackingId =
            body.tracking_number || body.courier_tracking_id
                ? String(body.tracking_number || body.courier_tracking_id).trim()
                : null;
        const notes = body.notes ? String(body.notes).trim() : null;

        const result = await db.withTransaction(async (client) => {
            const order = await resolveGroupOrder(client, gid, orderId);
            if (!order) {
                const err = new Error('Order not found for your SHG group.');
                err.statusCode = 404;
                throw err;
            }

            const grpRes = await client.query('SELECT shg_id FROM shg_groups WHERE gid = $1', [gid]);
            const shgId = order.assigned_shg_id || grpRes.rows[0]?.shg_id || null;
            if (!shgId) {
                const err = new Error('No SHG profile linked to this order or group.');
                err.statusCode = 400;
                throw err;
            }

            const verRes = await client.query(
                `SELECT COALESCE(MAX(version_number), 0) + 1 AS next_version
                 FROM order_samples
                 WHERE order_id = $1::uuid AND shg_id = $2::uuid`,
                [order.id, shgId]
            );
            const nextVersion = Number(verRes.rows[0]?.next_version || 1);

            const sampleRes = await client.query(
                `INSERT INTO order_samples (
                    order_id, shg_id, version_number, sample_media_urls,
                    courier_tracking_id, sample_status, buyer_feedback
                ) VALUES ($1::uuid, $2::uuid, $3, $4::jsonb, $5, 'DISPATCHED', $6)
                RETURNING *`,
                [order.id, shgId, nextVersion, JSON.stringify(mediaUrls), trackingId, notes]
            );

            const updatedOrderRes = await client.query(
                `UPDATE bulk_orders
                 SET status = CASE
                         WHEN status IN ('OPEN_FOR_MATCH', 'QUOTED', 'SAMPLE_PENDING') THEN 'SAMPLE_PENDING'
                         ELSE status
                     END,
                     gid = COALESCE(gid, $1),
                     updated_at = NOW()
                 WHERE id = $2::uuid
                 RETURNING *`,
                [gid, order.id]
            );

            return {
                sample: sampleRes.rows[0],
                order: updatedOrderRes.rows[0],
            };
        });

        broadcastToGroup(gid, 'SAMPLE_SUBMITTED', {
            orderId: result.order.id,
            orderCode: result.order.order_code,
            sampleId: result.sample.id,
            versionNumber: result.sample.version_number,
        });
        if (result.order.buyer_id) {
            broadcastToBuyer(result.order.buyer_id, 'SAMPLE_SUBMITTED', {
                orderId: result.order.id,
                orderCode: result.order.order_code,
                sampleId: result.sample.id,
                versionNumber: result.sample.version_number,
                sampleStatus: result.sample.sample_status,
                status: result.order.status,
            });
        }

        return res.status(201).json({
            sample: result.sample,
            order: formatOrderForResponse(result.order),
        });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Leader Submit Sample Error]', err);
        return res.status(500).json({ error: 'Failed to submit order sample.' });
    }
});

// POST /api/leader/orders/:orderId/dispatch
router.post('/orders/:orderId/dispatch', async (req, res) => {
    try {
        const gid = req.user.gid;
        const { orderId } = req.params;
        const {
            logistics_partner = null,
            tracking_number = null,
            qc_passed_units = null,
            dispatched_units = null,
        } = req.body || {};

        const result = await db.withTransaction(async (client) => {
            const order = await resolveGroupOrder(client, gid, orderId);
            if (!order) {
                const err = new Error('Order not found for your SHG group.');
                err.statusCode = 404;
                throw err;
            }

            const passedUnits =
                qc_passed_units != null ? Number(qc_passed_units) : Number(order.quantity);
            const shippedUnits =
                dispatched_units != null ? Number(dispatched_units) : passedUnits;

            const deliveryRes = await client.query(
                `INSERT INTO order_deliveries (
                    order_id, qc_passed_units, dispatched_units,
                    logistics_partner, tracking_number, dispatched_at, buyer_signoff_status
                ) VALUES ($1::uuid, $2, $3, $4, $5, NOW(), 'PENDING')
                ON CONFLICT (order_id) DO UPDATE SET
                    qc_passed_units = EXCLUDED.qc_passed_units,
                    dispatched_units = EXCLUDED.dispatched_units,
                    logistics_partner = COALESCE(EXCLUDED.logistics_partner, order_deliveries.logistics_partner),
                    tracking_number = COALESCE(EXCLUDED.tracking_number, order_deliveries.tracking_number),
                    dispatched_at = NOW(),
                    buyer_signoff_status = 'PENDING'
                RETURNING *`,
                [
                    order.id,
                    passedUnits,
                    shippedUnits,
                    logistics_partner ? String(logistics_partner).trim() : null,
                    tracking_number ? String(tracking_number).trim() : null,
                ]
            );

            const updatedOrderRes = await client.query(
                `UPDATE bulk_orders
                 SET status = 'DISPATCHED',
                     qc_passed = TRUE,
                     gid = COALESCE(gid, $1),
                     updated_at = NOW()
                 WHERE id = $2::uuid
                 RETURNING *`,
                [gid, order.id]
            );

            return {
                order: updatedOrderRes.rows[0],
                delivery: deliveryRes.rows[0],
            };
        });

        broadcastToGroup(gid, 'ORDER_DISPATCHED', {
            orderId: result.order.id,
            orderCode: result.order.order_code,
            trackingNumber: result.delivery.tracking_number,
        });
        if (result.order.buyer_id) {
            broadcastToBuyer(result.order.buyer_id, 'ORDER_DISPATCHED', {
                orderId: result.order.id,
                orderCode: result.order.order_code,
                logisticsPartner: result.delivery.logistics_partner,
                trackingNumber: result.delivery.tracking_number,
                qcPassedUnits: result.delivery.qc_passed_units,
                status: result.order.status,
            });
        }

        return res.json({
            order: formatOrderForResponse(result.order),
            delivery: result.delivery,
        });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Leader Dispatch Order Error]', err);
        return res.status(500).json({ error: 'Failed to dispatch order.' });
    }
});

// ============================================================================
// DIRECT SERVICE MARKETPLACE SETTINGS, CALENDAR & BOOKING ACCEPTANCE
// ============================================================================

function handleGroupSettingsUpload(req, res, next) {
    return uploadImageOrPdf.fields([
        { name: 'upi_qr', maxCount: 1 },
        { name: 'cover_image', maxCount: 1 },
    ])(req, res, (err) => {
        if (err) {
            return res.status(400).json({ error: err.message });
        }
        return enforceMediaSizeLimits(req, res, next);
    });
}

// PATCH /api/leader/group-settings
router.patch('/group-settings', async (req, res) => {
    try {
        const gid = req.user.gid;
        const {
            perPersonDailyWage,
            marginPercent,
            travelExpense,
            initialPaymentPercent,
            upiId,
            category,
        } = req.body || {};

        const wage = Number(perPersonDailyWage);
        const margin = Number(marginPercent);
        const travel = Number(travelExpense);
        const initialPct = Number(initialPaymentPercent);

        if (perPersonDailyWage !== undefined && (!Number.isFinite(wage) || wage < 0)) {
            return res.status(400).json({ error: 'perPersonDailyWage must be >= 0.' });
        }
        if (marginPercent !== undefined && (!Number.isFinite(margin) || margin < 0)) {
            return res.status(400).json({ error: 'marginPercent must be >= 0.' });
        }
        if (travelExpense !== undefined && (!Number.isFinite(travel) || travel < 0)) {
            return res.status(400).json({ error: 'travelExpense must be >= 0.' });
        }
        if (
            initialPaymentPercent !== undefined &&
            (!Number.isInteger(initialPct) || initialPct < 0 || initialPct > 100)
        ) {
            return res.status(400).json({ error: 'initialPaymentPercent must be an integer between 0 and 100.' });
        }

        const safeCategory =
            category === 'service' || category === 'product' ? category : undefined;

        const updatedRes = await db.query(
            `UPDATE shg_groups
             SET per_person_daily_wage = COALESCE($1, per_person_daily_wage),
                 margin_percent = COALESCE($2, margin_percent),
                 travel_expense = COALESCE($3, travel_expense),
                 initial_payment_percent = COALESCE($4, initial_payment_percent),
                 upi_id = COALESCE($5, upi_id),
                 category = COALESCE($6, category)
             WHERE gid = $7
             RETURNING *`,
            [
                perPersonDailyWage !== undefined ? wage : null,
                marginPercent !== undefined ? margin : null,
                travelExpense !== undefined ? travel : null,
                initialPaymentPercent !== undefined ? initialPct : null,
                upiId !== undefined ? String(upiId).trim() : null,
                safeCategory || null,
                gid,
            ]
        );

        const g = updatedRes.rows[0];
        if (!g) {
            return res.status(404).json({ error: 'SHG group not found.' });
        }

        emitGroupEvent(gid, 'GROUP_SETTINGS_UPDATED', g);
        return res.json({
            groupSettings: {
                gid: g.gid,
                category: g.category,
                coverImageUrl: g.cover_image_url,
                perPersonDailyWage: Number(g.per_person_daily_wage),
                marginPercent: Number(g.margin_percent),
                travelExpense: Number(g.travel_expense),
                initialPaymentPercent: Number(g.initial_payment_percent),
                upiId: g.upi_id,
                upiQrUrl: g.upi_qr_url,
            },
        });
    } catch (err) {
        console.error('[Group Settings Update Error]', err);
        return res.status(500).json({ error: 'Failed to update group pricing and UPI settings.' });
    }
});

// POST /api/leader/group-settings/upload (Uploads UPI QR / Group Cover Image to Supabase Storage)
router.post('/group-settings/upload', handleGroupSettingsUpload, async (req, res) => {
    try {
        const gid = req.user.gid;
        const files = req.files || {};
        const qrFile = files.upi_qr?.[0] || null;
        const coverFile = files.cover_image?.[0] || null;

        if (!qrFile && !coverFile) {
            return res.status(400).json({ error: 'Upload upi_qr or cover_image file.' });
        }

        let nextQrUrl = null;
        let nextCoverUrl = null;

        if (qrFile) {
            nextQrUrl = await uploadMediaBuffer({
                buffer: qrFile.buffer,
                originalname: qrFile.originalname,
                mimetype: qrFile.mimetype,
                folder: `group-media/${gid}`,
            });
        }
        if (coverFile) {
            nextCoverUrl = await uploadMediaBuffer({
                buffer: coverFile.buffer,
                originalname: coverFile.originalname,
                mimetype: coverFile.mimetype,
                folder: `group-media/${gid}`,
            });
        }

        const upRes = await db.query(
            `UPDATE shg_groups
             SET upi_qr_url = COALESCE($1, upi_qr_url),
                 cover_image_url = COALESCE($2, cover_image_url)
             WHERE gid = $3
             RETURNING upi_qr_url, cover_image_url`,
            [nextQrUrl, nextCoverUrl, gid]
        );

        const row = upRes.rows[0] || {};
        emitGroupEvent(gid, 'GROUP_SETTINGS_UPDATED', row);
        return res.json({
            upiQrUrl: row.upi_qr_url,
            coverImageUrl: row.cover_image_url,
        });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Group Media Upload Error]', err);
        return res.status(500).json({ error: 'Failed to upload group media to Supabase Storage.' });
    }
});

// POST /api/leader/unavailable-dates
router.post('/unavailable-dates', async (req, res) => {
    try {
        const gid = req.user.gid;
        const dateStr = String(req.body?.date || '').trim();
        if (!DATE_YYYY_MM_DD_REGEX.test(dateStr)) {
            return res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
        }

        const ins = await db.query(
            `INSERT INTO shg_unavailable_dates (gid, unavailable_date, reason)
             VALUES ($1, $2::date, 'leader_blocked')
             ON CONFLICT (gid, unavailable_date) DO NOTHING
             RETURNING TO_CHAR(unavailable_date, 'YYYY-MM-DD') AS date_str, reason, order_id, order_code`,
            [gid, dateStr]
        );

        emitGroupEvent(gid, 'CALENDAR_UPDATED', { date: dateStr, action: 'blocked' });
        return res.status(201).json({ date: ins.rows[0] || { date_str: dateStr, reason: 'already_blocked' } });
    } catch (err) {
        console.error('[Block Date Error]', err);
        return res.status(500).json({ error: 'Failed to mark date unavailable.' });
    }
});

// DELETE /api/leader/unavailable-dates/:date
router.delete('/unavailable-dates/:date', async (req, res) => {
    try {
        const gid = req.user.gid;
        const dateStr = String(req.params.date || '').trim();
        if (!DATE_YYYY_MM_DD_REGEX.test(dateStr)) {
            return res.status(400).json({ error: 'Valid YYYY-MM-DD date parameter is required.' });
        }

        const delRes = await db.query(
            `DELETE FROM shg_unavailable_dates
             WHERE gid = $1 AND unavailable_date = $2::date AND reason = 'leader_blocked'
             RETURNING id`,
            [gid, dateStr]
        );
        if (delRes.rows.length === 0) {
            return res.status(404).json({
                error: 'Blocked date not found or is locked by an accepted order.',
            });
        }

        emitGroupEvent(gid, 'CALENDAR_UPDATED', { date: dateStr, action: 'unblocked' });
        return res.json({ deleted: dateStr });
    } catch (err) {
        console.error('[Unblock Date Error]', err);
        return res.status(500).json({ error: 'Failed to unblock date.' });
    }
});

// POST /api/leader/orders/:orderId/accept
router.post('/orders/:orderId/accept', async (req, res) => {
    const { orderId } = req.params;
    const gid = req.user.gid;

    try {
        const result = await db.withTransaction(async (client) => {
            const ord = await resolveGroupOrder(client, gid, orderId);
            if (!ord) {
                const err = new Error('Order not found.');
                err.statusCode = 404;
                throw err;
            }
            await client.query('SELECT id FROM bulk_orders WHERE id = $1::uuid FOR UPDATE', [ord.id]);

            const voteRes = await client.query(
                `SELECT * FROM votes
                 WHERE gid = $1 AND order_id = $2::uuid AND vote_type = 'order_accept' AND status = 'passed'
                 ORDER BY created_at DESC LIMIT 1`,
                [gid, ord.id]
            );
            if (voteRes.rows.length === 0) {
                const err = new Error('Majority worker approval vote must pass before accepting this order.');
                err.statusCode = 403;
                throw err;
            }

            const bookedDates = Array.isArray(ord.booked_dates) ? ord.booked_dates : [];
            if (bookedDates.length > 0) {
                const conflictRes = await client.query(
                    `SELECT TO_CHAR(unavailable_date, 'YYYY-MM-DD') AS date_str
                     FROM shg_unavailable_dates
                     WHERE gid = $1 AND unavailable_date = ANY($2::date[])`,
                    [gid, bookedDates]
                );
                if (conflictRes.rows.length > 0) {
                    const datesList = conflictRes.rows.map((r) => r.date_str).join(', ');
                    const err = new Error(`Conflict: date(s) ${datesList} already unavailable.`);
                    err.statusCode = 409;
                    throw err;
                }

                for (const d of bookedDates) {
                    await client.query(
                        `INSERT INTO shg_unavailable_dates (gid, unavailable_date, reason, order_id, order_code)
                         VALUES ($1, $2::date, 'order_booked', $3::uuid, $4)`,
                        [gid, d, ord.id, ord.order_code]
                    );
                }
            }

            const upRes = await client.query(
                `UPDATE bulk_orders
                 SET status = 'awaiting_initial_payment',
                     initial_payment_status = 'pending',
                     gid = COALESCE(gid, $1),
                     updated_at = NOW()
                 WHERE id = $2::uuid
                 RETURNING *`,
                [gid, ord.id]
            );
            return upRes.rows[0];
        });

        const formatted = formatOrderForResponse(result);
        emitGroupEvent(gid, 'ORDER_ACCEPTED', formatted);
        if (result.buyer_id) {
            broadcastToBuyer(result.buyer_id, 'ORDER_ACCEPTED', {
                orderId: result.order_code,
                orderUuid: result.id,
                status: result.status,
            });
        }
        return res.json({ order: formatted });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Leader Accept Order Error]', err);
        return res.status(500).json({ error: 'Failed to accept order.' });
    }
});

// POST /api/leader/orders/:orderId/confirm-payment
router.post('/orders/:orderId/confirm-payment', async (req, res) => {
    const { orderId } = req.params;
    const paymentStage = String(req.body?.paymentStage || '').toLowerCase();
    const gid = req.user.gid;

    if (paymentStage !== 'initial' && paymentStage !== 'final') {
        return res.status(400).json({ error: "paymentStage must be 'initial' or 'final'." });
    }

    try {
        const result = await db.withTransaction(async (client) => {
            const ord = await resolveGroupOrder(client, gid, orderId);
            if (!ord) {
                const err = new Error('Order not found.');
                err.statusCode = 404;
                throw err;
            }
            await client.query('SELECT id FROM bulk_orders WHERE id = $1::uuid FOR UPDATE', [ord.id]);

            if (paymentStage === 'initial') {
                if (
                    ord.initial_payment_status !== 'submitted' &&
                    ord.status !== 'initial_payment_submitted' &&
                    ord.status !== 'awaiting_initial_payment'
                ) {
                    const err = new Error('Initial payment is not ready for verification.');
                    err.statusCode = 400;
                    throw err;
                }

                const initAmt = Number(ord.initial_amount) || 0;
                const total = Number(ord.total_price) || 0;
                const nextPaid = Number((Number(ord.amount_paid || 0) + initAmt).toFixed(2));
                const nextRem = Number(Math.max(0, total - nextPaid).toFixed(2));

                const upRes = await client.query(
                    `UPDATE bulk_orders
                     SET initial_payment_status = 'verified',
                         amount_paid = $1,
                         remaining_amount = $2,
                         status = 'in_production',
                         delivery_status = 'in_progress',
                         gid = COALESCE(gid, $3),
                         updated_at = NOW()
                     WHERE id = $4::uuid
                     RETURNING *`,
                    [nextPaid, nextRem, gid, ord.id]
                );
                const updatedOrder = upRes.rows[0];
                const allocations = await allocateOrderToSakhis(client, gid, updatedOrder);
                return { order: updatedOrder, allocations };
            }

            if (
                ord.final_payment_status !== 'submitted' &&
                ord.status !== 'final_payment_submitted' &&
                ord.status !== 'awaiting_final_payment'
            ) {
                const err = new Error('Final payment is not ready for verification.');
                err.statusCode = 400;
                throw err;
            }

            const total = Number(ord.total_price) || 0;
            const upRes = await client.query(
                `UPDATE bulk_orders
                 SET final_payment_status = 'verified',
                     amount_paid = $1,
                     remaining_amount = 0,
                     status = 'distributing_payouts',
                     delivery_status = 'completed',
                     gid = COALESCE(gid, $2),
                     updated_at = NOW()
                 WHERE id = $3::uuid
                 RETURNING *`,
                [total, gid, ord.id]
            );
            return { order: upRes.rows[0], allocations: [] };
        });

        const formatted = formatOrderForResponse(result.order);
        emitGroupEvent(gid, 'PAYMENT_VERIFIED', {
            orderId: result.order.order_code,
            orderUuid: result.order.id,
            paymentStage,
            order: formatted,
            allocations: result.allocations,
        });
        if (result.order.buyer_id) {
            broadcastToBuyer(result.order.buyer_id, 'PAYMENT_VERIFIED', {
                orderId: result.order.order_code,
                orderUuid: result.order.id,
                paymentStage,
                status: result.order.status,
            });
        }
        return res.json({ order: formatted, allocations: result.allocations });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Confirm Payment Error]', err);
        return res.status(500).json({ error: 'Failed to confirm buyer payment.' });
    }
});

router.normalizeBulkOrderStatus = normalizeBulkOrderStatus;
router.normalizeOrderCategory = normalizeOrderCategory;

module.exports = router;

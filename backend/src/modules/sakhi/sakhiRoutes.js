const express = require('express');
const db = require('../../config/db');
const { authenticateToken, requireRole } = require('../../middleware/auth');
const { transferWorkShare } = require('../../ledger/ledgerService');
const { emitGroupEvent } = require('../sync/syncService');

const router = express.Router();

router.use(authenticateToken, requireRole('sakhi'));

async function buildVotePayload(client, voteRow, totalMembers) {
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
    const pendingCount = Math.max(0, totalMembers - yesCount - noCount);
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
        pendingCount,
        totalMembers,
        votesByMember,
        responses: respRes.rows,
        createdAt: voteRow.created_at,
    };
}

// GET /api/sakhi/dashboard
router.get('/dashboard', async (req, res) => {
    try {
        const userId = req.user.id;
        const gid = req.user.gid;

        const profileRes = await db.query(
            `SELECT u.id, u.name, u.phone_number, sp.gid, sp.work, sp.work_duration, sp.happiness_score
             FROM users u
             JOIN sakhi_profiles sp ON sp.user_id = u.id
             WHERE u.id = $1`,
            [userId]
        );
        if (profileRes.rows.length === 0) {
            return res.status(404).json({ error: 'Sakhi profile not found.' });
        }
        const p = profileRes.rows[0];

        const groupRes = await db.query(
            `SELECT g.gid, g.shg_id, g.group_name, g.group_work,
                    smp.nrlm_shg_code, smp.primary_category, smp.district, smp.state,
                    u.name AS leader_name, u.phone_number AS phone, u.email_id AS email, u.address, u.pincode
             FROM shg_groups g
             JOIN users u ON u.id = g.leader_id
             LEFT JOIN shg_matching_profiles smp ON smp.shg_id = g.shg_id
             WHERE g.gid = $1`,
            [gid]
        );
        const g = groupRes.rows[0];

        const membersCountRes = await db.query(
            'SELECT COUNT(*)::int AS cnt FROM sakhi_profiles WHERE gid = $1',
            [gid]
        );
        const totalMembers = membersCountRes.rows[0]?.cnt || 0;

        const peersRes = await db.query(
            `SELECT u.id, u.name
             FROM sakhi_profiles sp
             JOIN users u ON u.id = sp.user_id
             WHERE sp.gid = $1 AND u.id <> $2
             ORDER BY u.name ASC`,
            [gid, userId]
        );

        const statusRes = await db.query(
            `SELECT scs.*, u.name,
                    bo.order_code AS resolved_order_code,
                    bo.title AS current_task_title,
                    bo.status AS order_status
             FROM sakhi_current_status scs
             JOIN users u ON u.id = scs.user_id
             LEFT JOIN bulk_orders bo ON bo.id = scs.current_task_id
             WHERE scs.user_id = $1`,
            [userId]
        );
        const scs = statusRes.rows[0];

        const voteRes = await db.query(
            `SELECT v.*, bo.order_code AS resolved_order_code
             FROM votes v
             LEFT JOIN bulk_orders bo ON bo.id = v.order_id
             WHERE v.gid = $1 AND v.status IN ('active', 'passed')
             ORDER BY v.created_at DESC
             LIMIT 1`,
            [gid]
        );
        const activeVote = await buildVotePayload(db, voteRes.rows[0], totalMembers);

        const sharedRes = await db.query(
            `SELECT ws.*, uf.name AS from_name, ut.name AS to_name, bo.order_code AS resolved_order_code
             FROM work_sharing ws
             JOIN users uf ON uf.id = ws.from_id
             JOIN users ut ON ut.id = ws.to_id
             LEFT JOIN bulk_orders bo ON bo.id = ws.shared_task_id
             WHERE ws.gid = $1 AND (ws.from_id = $2 OR ws.to_id = $2)
             ORDER BY ws.created_at DESC`,
            [gid, userId]
        );

        const historyRes = await db.query(
            `SELECT sh.*, bo.order_code AS resolved_order_code
             FROM sakhi_history sh
             LEFT JOIN bulk_orders bo ON bo.id = sh.task_id
             WHERE sh.user_id = $1
             ORDER BY sh.created_at DESC`,
            [userId]
        );

        const totalEarnings = historyRes.rows.reduce(
            (sum, row) => sum + Number(row.money_earned || 0),
            0
        );

        const payoutsRes = await db.query(
            `SELECT lt.tx_id AS id, lt.batch_id, pb.order_id, pb.order_code, bo.order_code AS resolved_order_code,
                    lt.gross_amount, lt.shared_out_deduction, lt.shared_in_credit, lt.net_payable,
                    lt.status, lt.disbursement_status, lt.sent_at, lt.received_at
             FROM ledger_transactions lt
             JOIN payout_batches pb ON pb.batch_id = lt.batch_id
             LEFT JOIN bulk_orders bo ON bo.id = pb.order_id
             WHERE lt.user_id = $1
             ORDER BY lt.created_at DESC`,
            [userId]
        );

        const announcementsRes = await db.query(
            `SELECT broadcast_id AS id, title, message, channel, created_at AS "sentAt"
             FROM broadcast_messages
             WHERE gid = $1
             ORDER BY created_at DESC
             LIMIT 20`,
            [gid]
        );

        return res.json({
            personalData: {
                id: p.id,
                gid: p.gid,
                name: p.name,
                phoneNumber: p.phone_number,
                work: p.work,
                workDuration: p.work_duration,
                happinessScore: Number(p.happiness_score),
            },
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
                      leaderName: g.leader_name,
                      phone: g.phone,
                      email: g.email,
                      address: g.address,
                      pincode: g.pincode,
                  }
                : null,
            peers: peersRes.rows,
            activeOrder: scs?.current_task_id
                ? {
                      orderId: scs.current_task_id,
                      orderCode: scs.resolved_order_code || scs.order_code || null,
                      title: scs.current_task_title || null,
                      status: scs.order_status || null,
                  }
                : null,
            currentStatus: scs
                ? {
                      id: scs.user_id,
                      name: scs.name,
                      currentTaskId: scs.current_task_id,
                      currentTaskCode: scs.resolved_order_code || scs.order_code || null,
                      currentTaskTitle: scs.current_task_title || null,
                      orderStatus: scs.order_status || null,
                      assignedUnits: scs.assigned_units,
                      completedUnits: scs.completed_units,
                      percentCompleted: Number(scs.percent_completed),
                      sharing: scs.sharing,
                      remainingDuration: scs.remaining_duration,
                      lastUpdateChannel: scs.last_update_channel,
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
            history: historyRes.rows.map((h) => ({
                taskId: h.task_id,
                taskCode: h.resolved_order_code || h.order_code || null,
                taskType: h.task_type,
                happinessScore: Number(h.happiness_score),
                timeTaken: h.time_taken,
                moneyEarned: Number(h.money_earned),
                paymentStatus: h.payment_status,
                vote: h.vote,
            })),
            payouts: payoutsRes.rows.map((row) => ({
                id: row.id,
                batchId: row.batch_id,
                orderId: row.resolved_order_code || row.order_code || row.order_id,
                grossAmount: Number(row.gross_amount),
                sharedOut: Number(row.shared_out_deduction),
                sharedIn: Number(row.shared_in_credit),
                netPayable: Number(row.net_payable),
                status: row.status,
                disbursementStatus: row.disbursement_status || 'pending',
                sentAt: row.sent_at,
                receivedAt: row.received_at,
            })),
            totalEarnings,
            announcements: announcementsRes.rows,
        });
    } catch (err) {
        console.error('[Sakhi Dashboard Error]', err);
        return res.status(500).json({ error: 'Failed to load Sakhi dashboard.' });
    }
});

// PATCH /api/sakhi/progress
router.patch('/progress', async (req, res) => {
    try {
        const userId = req.user.id;
        const gid = req.user.gid;
        const {
            completedUnits,
            percentCompleted,
            remainingDuration,
            lastUpdateChannel = 'App',
        } = req.body || {};

        const pct = Math.min(100, Math.max(0, Number(percentCompleted) || 0));
        const units = completedUnits !== undefined ? Math.max(0, Number(completedUnits) || 0) : null;

        const updateRes = await db.query(
            `UPDATE sakhi_current_status
             SET completed_units = COALESCE($1, completed_units),
                 percent_completed = $2,
                 remaining_duration = COALESCE($3, remaining_duration),
                 last_update_channel = $4,
                 updated_at = NOW()
             WHERE user_id = $5 AND gid = $6
             RETURNING *`,
            [units, pct, remainingDuration || null, lastUpdateChannel, userId, gid]
        );

        if (updateRes.rows.length === 0) {
            return res.status(404).json({ error: 'Sakhi current status row not found.' });
        }

        const updated = updateRes.rows[0];
        emitGroupEvent(gid, 'PROGRESS_UPDATED', {
            userId,
            percentCompleted: Number(updated.percent_completed),
            completedUnits: updated.completed_units,
            remainingDuration: updated.remaining_duration,
            lastUpdateChannel: updated.last_update_channel,
        });

        return res.json({ currentStatus: updated });
    } catch (err) {
        console.error('[Sakhi Progress Error]', err);
        return res.status(500).json({ error: 'Failed to update task progress.' });
    }
});

// POST /api/sakhi/share-work
router.post('/share-work', async (req, res) => {
    try {
        const { toId, sharedTaskId, amountOfWorkShared, moneyValueOfShare, idempotencyKey } = req.body || {};
        if (!sharedTaskId) {
            return res.status(400).json({ error: 'sharedTaskId is required.' });
        }

        const orderRes = await db.query(
            `SELECT id, order_code FROM bulk_orders
             WHERE (id::text = $1 OR order_code = $1)
               AND (
                   gid = $2
                   OR (assigned_shg_id IS NOT NULL AND assigned_shg_id = (SELECT shg_id FROM shg_groups WHERE gid = $2))
               )
             LIMIT 1`,
            [String(sharedTaskId).trim(), req.user.gid]
        );
        if (orderRes.rows.length === 0) {
            return res.status(404).json({ error: 'Target order not found for your SHG group.' });
        }

        const resolvedOrder = orderRes.rows[0];
        const result = await transferWorkShare({
            gid: req.user.gid,
            fromId: req.user.id,
            toId,
            sharedTaskId: resolvedOrder.id,
            orderCode: resolvedOrder.order_code,
            amountOfWorkShared,
            moneyValueOfShare,
            idempotencyKey,
        });

        emitGroupEvent(req.user.gid, 'WORK_SHARED', result.share);
        return res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Share Work Error]', err);
        return res.status(500).json({ error: 'Failed to share work atomically.' });
    }
});

// POST /api/sakhi/votes/:voteId
router.post('/votes/:voteId', async (req, res) => {
    const { voteId } = req.params;
    const choice = String(req.body?.choice || '').toUpperCase();
    const channel = req.body?.channel === 'IVR' ? 'IVR' : 'App';

    if (choice !== 'YES' && choice !== 'NO') {
        return res.status(400).json({ error: "Choice must be 'YES' or 'NO'." });
    }

    try {
        const result = await db.withTransaction(async (client) => {
            const voteRes = await client.query(
                'SELECT * FROM votes WHERE vote_id = $1 AND gid = $2 FOR UPDATE',
                [voteId, req.user.gid]
            );
            if (voteRes.rows.length === 0) {
                const err = new Error('Vote not found in your group.');
                err.statusCode = 404;
                throw err;
            }
            const voteRow = voteRes.rows[0];
            if (voteRow.status === 'closed' || voteRow.status === 'rejected') {
                const err = new Error(`Vote is already ${voteRow.status}.`);
                err.statusCode = 409;
                throw err;
            }

            // Allow updating placeholder IVR row where choice IS NULL, but preserve already answered votes
            await client.query(
                `INSERT INTO vote_responses (vote_id, user_id, choice, channel, call_status)
                 VALUES ($1, $2, $3, $4, 'answered')
                 ON CONFLICT (vote_id, user_id)
                 DO UPDATE SET choice = EXCLUDED.choice, channel = EXCLUDED.channel, call_status = 'answered', voted_at = NOW()
                 WHERE vote_responses.choice IS NULL`,
                [voteId, req.user.id, choice, channel]
            );

            const countRes = await client.query(
                'SELECT COUNT(*)::int AS total FROM sakhi_profiles WHERE gid = $1',
                [req.user.gid]
            );
            const totalMembers = countRes.rows[0]?.total || 0;

            const yesRes = await client.query(
                "SELECT COUNT(*)::int AS yes_cnt FROM vote_responses WHERE vote_id = $1 AND choice = 'YES'",
                [voteId]
            );
            const yesCount = yesRes.rows[0]?.yes_cnt || 0;

            if (totalMembers > 0 && yesCount > totalMembers / 2) {
                await client.query("UPDATE votes SET status = 'passed' WHERE vote_id = $1", [voteId]);
            }

            const updatedVoteRes = await client.query(
                `SELECT v.*, bo.order_code AS resolved_order_code
                 FROM votes v
                 LEFT JOIN bulk_orders bo ON bo.id = v.order_id
                 WHERE v.vote_id = $1`,
                [voteId]
            );
            return buildVotePayload(client, updatedVoteRes.rows[0], totalMembers);
        });

        emitGroupEvent(req.user.gid, 'VOTE_CAST', result);
        return res.json({ vote: result });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Sakhi Vote Error]', err);
        return res.status(500).json({ error: 'Failed to record vote.' });
    }
});

// POST /api/sakhi/payouts/:payoutId/confirm-received
router.post('/payouts/:payoutId/confirm-received', async (req, res) => {
    const payoutId = Number(req.params.payoutId);
    if (!Number.isInteger(payoutId)) {
        return res.status(400).json({ error: 'Valid payoutId is required.' });
    }

    try {
        const result = await db.withTransaction(async (client) => {
            const txRes = await client.query(
                'SELECT * FROM ledger_transactions WHERE tx_id = $1 AND user_id = $2 FOR UPDATE',
                [payoutId, req.user.id]
            );
            if (txRes.rows.length === 0) {
                const err = new Error('Payout record not found.');
                err.statusCode = 404;
                throw err;
            }
            const tx = txRes.rows[0];
            if (tx.disbursement_status === 'received_by_sakhi') {
                return { payout: tx, orderSettled: false, alreadyConfirmed: true };
            }
            if (tx.disbursement_status !== 'sent_by_leader') {
                const err = new Error('Leader has not marked this payout as sent yet.');
                err.statusCode = 400;
                throw err;
            }

            const updatedTxRes = await client.query(
                `UPDATE ledger_transactions
                 SET disbursement_status = 'received_by_sakhi',
                     status = 'released',
                     received_at = NOW()
                 WHERE tx_id = $1
                 RETURNING *`,
                [payoutId]
            );

            const batchRes = await client.query(
                'SELECT * FROM payout_batches WHERE batch_id = $1 FOR UPDATE',
                [tx.batch_id]
            );
            const batch = batchRes.rows[0];

            if (batch?.order_id) {
                await client.query(
                    `UPDATE sakhi_history
                     SET payment_status = 'paid',
                         money_earned = $1
                     WHERE user_id = $2 AND task_id = $3::uuid`,
                    [tx.net_payable, req.user.id, batch.order_id]
                );
            }

            const pendingRes = await client.query(
                `SELECT COUNT(*)::int AS remaining
                 FROM ledger_transactions
                 WHERE batch_id = $1 AND disbursement_status <> 'received_by_sakhi'`,
                [tx.batch_id]
            );
            const allConfirmed = (pendingRes.rows[0]?.remaining || 0) === 0;

            let orderSettled = false;
            if (allConfirmed) {
                await client.query(
                    `UPDATE payout_batches
                     SET status = 'released', released_at = COALESCE(released_at, NOW())
                     WHERE batch_id = $1`,
                    [tx.batch_id]
                );
                if (batch?.order_id) {
                    await client.query(
                        `UPDATE bulk_orders
                         SET status = 'SETTLED', updated_at = NOW()
                         WHERE id = $1::uuid`,
                        [batch.order_id]
                    );
                    orderSettled = true;
                }
            }

            return {
                payout: updatedTxRes.rows[0],
                orderId: batch?.order_id || null,
                orderSettled,
                alreadyConfirmed: false,
            };
        });

        emitGroupEvent(req.user.gid, result.orderSettled ? 'ORDER_SETTLED' : 'PAYOUT_RELEASED', result);
        return res.json(result);
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Confirm Payout Received Error]', err);
        return res.status(500).json({ error: 'Failed to confirm payout receipt.' });
    }
});

module.exports = router;

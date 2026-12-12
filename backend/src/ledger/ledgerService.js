const crypto = require('crypto');
const { withTransaction } = require('../config/db');

function makeError(message, statusCode = 400) {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
}

/**
 * Atomically transfers assigned work units from one Sakhi to another in the same SHG.
 * Uses deterministic row-level locking (ORDER BY user_id FOR UPDATE) and idempotency_key.
 */
async function transferWorkShare(
    {
        gid,
        fromId,
        toId,
        sharedTaskId,
        orderCode = null,
        amountOfWorkShared,
        moneyValueOfShare,
        idempotencyKey,
    },
    { withTx = withTransaction } = {}
) {
    const units = Number(amountOfWorkShared);
    const value = Number(moneyValueOfShare) || 0;
    if (!gid || !fromId || !toId || !sharedTaskId || !Number.isInteger(units) || units <= 0) {
        throw makeError('Valid gid, fromId, toId, sharedTaskId, and positive integer units are required.', 400);
    }
    if (fromId === toId) {
        throw makeError('Cannot share work with yourself.', 400);
    }
    if (value < 0) {
        throw makeError('moneyValueOfShare cannot be negative.', 400);
    }

    const cleanKey = String(idempotencyKey || '').trim();
    const key = (cleanKey || crypto.randomUUID()).slice(0, 64);

    return withTx(async (client) => {
        // 1. Idempotency check
        const existing = await client.query(
            'SELECT * FROM work_sharing WHERE idempotency_key = $1',
            [key]
        );
        if (existing.rows.length > 0) {
            return { share: existing.rows[0], deduplicated: true };
        }

        // 2. Lock both Sakhi status rows in deterministic order to prevent deadlocks
        const lockOrder = [fromId, toId].sort();
        const lockedRes = await client.query(
            `SELECT * FROM sakhi_current_status
             WHERE gid = $1 AND user_id = ANY($2::varchar[])
             ORDER BY user_id ASC
             FOR UPDATE`,
            [gid, lockOrder]
        );

        const fromRow = lockedRes.rows.find((r) => r.user_id === fromId);
        const toRow = lockedRes.rows.find((r) => r.user_id === toId);

        if (!fromRow || !toRow) {
            throw makeError('Both Sakhis must belong to the same SHG group.', 404);
        }

        const remainingUnits = Math.max(0, fromRow.assigned_units - fromRow.completed_units);
        if (remainingUnits < units) {
            throw makeError(
                `Insufficient remaining units to share. Available: ${remainingUnits}, requested: ${units}.`,
                409
            );
        }

        const newFromAssigned = fromRow.assigned_units - units;
        const newFromPct =
            newFromAssigned > 0
                ? Math.min(100, Number(((fromRow.completed_units / newFromAssigned) * 100).toFixed(2)))
                : 100;

        const newToAssigned = toRow.assigned_units + units;
        const newToPct =
            newToAssigned > 0
                ? Math.min(100, Number(((toRow.completed_units / newToAssigned) * 100).toFixed(2)))
                : 0;

        await client.query(
            `UPDATE sakhi_current_status
             SET assigned_units = $1, percent_completed = $2, sharing = TRUE, updated_at = NOW()
             WHERE user_id = $3`,
            [newFromAssigned, newFromPct, fromId]
        );

        await client.query(
            `UPDATE sakhi_current_status
             SET assigned_units = $1,
                 current_task_id = COALESCE(current_task_id, $2::uuid),
                 order_code = COALESCE(order_code, $3),
                 percent_completed = $4,
                 updated_at = NOW()
             WHERE user_id = $5`,
            [newToAssigned, sharedTaskId, orderCode || null, newToPct, toId]
        );

        const insertRes = await client.query(
            `INSERT INTO work_sharing (
                gid, from_id, to_id, shared_task_id, order_code,
                amount_of_work_shared, money_value_of_share,
                percent_task_completed, idempotency_key
            ) VALUES ($1, $2, $3, $4::uuid, $5, $6, $7, $8, $9)
            RETURNING *`,
            [gid, fromId, toId, sharedTaskId, orderCode || null, units, value, newFromPct, key]
        );

        return { share: insertRes.rows[0], deduplicated: false };
    });
}

/**
 * Calculates per-member ACID pay slips (gross - sharedOut + sharedIn) in a payout_batch.
 * Strictly scopes work_sharing adjustments to BOTH gid AND the target orderId (shared_task_id)
 * so peer shares from earlier orders never bleed into subsequent order batches.
 */
async function calculatePayoutBatch(
    {
        gid,
        orderId = null,
        orderCode = null,
        splitPolicy = 'piece_rate',
        totalPool = 0,
        voteId = null,
        createdBy,
        idempotencyKey,
    },
    { withTx = withTransaction } = {}
) {
    const normalizedPolicy = splitPolicy === 'equal' ? 'equal' : 'piece_rate';
    const numericPool = Number(totalPool) || 0;
    const cleanKey = String(idempotencyKey || '').trim();
    const key = (cleanKey || crypto.randomUUID()).slice(0, 64);

    return withTx(async (client) => {
        const existingBatch = await client.query(
            'SELECT * FROM payout_batches WHERE idempotency_key = $1',
            [key]
        );
        if (existingBatch.rows.length > 0) {
            const txRes = await client.query(
                'SELECT * FROM ledger_transactions WHERE batch_id = $1 ORDER BY tx_id ASC',
                [existingBatch.rows[0].batch_id]
            );
            return { batch: existingBatch.rows[0], transactions: txRes.rows, deduplicated: true };
        }

        const membersRes = await client.query(
            `SELECT u.id, u.name, scs.completed_units, scs.assigned_units, scs.percent_completed
             FROM sakhi_profiles sp
             JOIN users u ON u.id = sp.user_id
             LEFT JOIN sakhi_current_status scs ON scs.user_id = u.id
             WHERE sp.gid = $1
             ORDER BY u.id ASC
             FOR UPDATE OF sp`,
            [gid]
        );

        const members = membersRes.rows;
        if (members.length === 0) {
            throw makeError('No Sakhis found in this group to calculate payouts.', 400);
        }

        let shares = [];
        if (orderId) {
            const sharesRes = await client.query(
                `SELECT from_id, to_id, money_value_of_share
                 FROM work_sharing
                 WHERE gid = $1 AND shared_task_id = $2`,
                [gid, orderId]
            );
            shares = sharesRes.rows;
        }

        const batchId = `BAT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        await client.query(
            `INSERT INTO payout_batches (
                batch_id, gid, order_id, order_code, split_policy, total_pool, vote_id, status, idempotency_key, created_by
            ) VALUES ($1, $2, $3::uuid, $4, $5, $6, $7, $8, $9, $10)`,
            [
                batchId,
                gid,
                orderId || null,
                orderCode || null,
                normalizedPolicy,
                numericPool,
                voteId || null,
                voteId ? 'voting' : 'draft',
                key,
                createdBy,
            ]
        );

        const totalCompleted = members.reduce(
            (sum, m) => sum + (Number(m.completed_units) || Number(m.percent_completed) || 0),
            0
        );

        const transactions = [];
        for (const m of members) {
            const memberScore = Number(m.completed_units) || Number(m.percent_completed) || 0;
            const gross =
                normalizedPolicy === 'equal'
                    ? numericPool / members.length
                    : totalCompleted > 0
                    ? (memberScore / totalCompleted) * numericPool
                    : 0;

            const sharedOut = shares
                .filter((s) => s.from_id === m.id)
                .reduce((sum, s) => sum + Number(s.money_value_of_share || 0), 0);

            const sharedIn = shares
                .filter((s) => s.to_id === m.id)
                .reduce((sum, s) => sum + Number(s.money_value_of_share || 0), 0);

            const netPayable = Math.max(0, Number((gross - sharedOut + sharedIn).toFixed(2)));
            const txKey = `${batchId}-${m.id}`;

            const txRes = await client.query(
                `INSERT INTO ledger_transactions (
                    batch_id, gid, order_id, user_id, gross_amount, shared_out_deduction,
                    shared_in_credit, net_payable, status, idempotency_key
                ) VALUES ($1, $2, $3::uuid, $4, $5, $6, $7, $8, 'pending', $9)
                RETURNING *`,
                [
                    batchId,
                    gid,
                    orderId || null,
                    m.id,
                    Number(gross.toFixed(2)),
                    Number(sharedOut.toFixed(2)),
                    Number(sharedIn.toFixed(2)),
                    netPayable,
                    txKey,
                ]
            );
            transactions.push(txRes.rows[0]);
        }

        const batchRes = await client.query('SELECT * FROM payout_batches WHERE batch_id = $1', [batchId]);
        return { batch: batchRes.rows[0], transactions, deduplicated: false };
    });
}

/**
 * Releases UPI Escrow payout ONLY if linked payout_release vote has status = 'passed'.
 */
async function releasePayoutBatch({ gid, batchId }, { withTx = withTransaction } = {}) {
    return withTx(async (client) => {
        const batchRes = await client.query(
            'SELECT * FROM payout_batches WHERE batch_id = $1 AND gid = $2 FOR UPDATE',
            [batchId, gid]
        );
        if (batchRes.rows.length === 0) {
            throw makeError('Payout batch not found.', 404);
        }

        const batch = batchRes.rows[0];
        if (batch.status === 'released') {
            const existingTxRes = await client.query(
                'SELECT * FROM ledger_transactions WHERE batch_id = $1 ORDER BY tx_id ASC',
                [batchId]
            );
            return { batch, transactions: existingTxRes.rows, alreadyReleased: true };
        }

        if (!batch.vote_id) {
            throw makeError(
                'Mandatory Group Approval Gate: Link a payout_release vote before releasing funds.',
                403
            );
        }

        const voteRes = await client.query(
            'SELECT * FROM votes WHERE vote_id = $1 AND gid = $2 FOR UPDATE',
            [batch.vote_id, gid]
        );
        if (voteRes.rows.length === 0) {
            throw makeError('Linked payout approval vote not found.', 403);
        }

        const vote = voteRes.rows[0];
        if (vote.vote_type !== 'payout_release' || vote.status !== 'passed') {
            throw makeError(
                `Group Approval Gate blocked release: payout vote status is '${vote.status}', expected 'passed'.`,
                403
            );
        }

        const txRes = await client.query(
            `UPDATE ledger_transactions
             SET status = 'released'
             WHERE batch_id = $1
             RETURNING *`,
            [batchId]
        );

        if (batch.order_id) {
            for (const tx of txRes.rows) {
                await client.query(
                    `UPDATE sakhi_history
                     SET payment_status = 'paid',
                         money_earned = $1
                     WHERE user_id = $2 AND task_id = $3`,
                    [tx.net_payable, tx.user_id, batch.order_id]
                );
            }
        }

        const updatedBatchRes = await client.query(
            `UPDATE payout_batches
             SET status = 'released', released_at = NOW()
             WHERE batch_id = $1
             RETURNING *`,
            [batchId]
        );

        return {
            batch: updatedBatchRes.rows[0],
            transactions: txRes.rows,
            alreadyReleased: false,
        };
    });
}

module.exports = {
    transferWorkShare,
    calculatePayoutBatch,
    releasePayoutBatch,
};

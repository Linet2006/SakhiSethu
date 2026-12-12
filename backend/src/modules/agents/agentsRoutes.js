const express = require('express');
const db = require('../../config/db');
const { authenticateToken, requireRole } = require('../../middleware/auth');
const { callLyzrAgent } = require('../../agents/lyzrClient');
const { emitGroupEvent } = require('../sync/syncService');
const { sendBulkSmsAndVoice } = require('../../telephony/telephonyService');

const router = express.Router();

/**
 * Shared ACID Sakhi Agent execution (used by both Web Chat and Phone Voice IVR).
 */
async function executeSakhiAgentTurn({
    userId,
    gid,
    message,
    language = 'en-IN',
    channel = 'App',
}) {
    const profileRes = await db.query(
        `SELECT u.id, u.name, sp.work, sp.work_duration, sp.happiness_score,
                g.group_name, g.group_work
         FROM users u
         JOIN sakhi_profiles sp ON sp.user_id = u.id
         JOIN shg_groups g ON g.gid = sp.gid
         WHERE u.id = $1 AND sp.gid = $2`,
        [userId, gid]
    );
    if (profileRes.rows.length === 0) {
        const err = new Error('Sakhi profile not found.');
        err.statusCode = 404;
        throw err;
    }
    const profile = profileRes.rows[0];

    const statusRes = await db.query(
        `SELECT scs.*, bo.order_code AS resolved_order_code, bo.title AS order_title, bo.status AS order_status
         FROM sakhi_current_status scs
         LEFT JOIN bulk_orders bo ON bo.id = scs.current_task_id
         WHERE scs.user_id = $1`,
        [userId]
    );
    const currentStatus = statusRes.rows[0] || null;

    const voteRes = await db.query(
        `SELECT vote_id, order_id, order_code, vote_type, question, status
         FROM votes
         WHERE gid = $1 AND status = 'active'
         ORDER BY created_at DESC
         LIMIT 1`,
        [gid]
    );
    const activeVote = voteRes.rows[0] || null;

    const sharesRes = await db.query(
        `SELECT from_id, to_id, shared_task_id, order_code, amount_of_work_shared, money_value_of_share
         FROM work_sharing
         WHERE gid = $1 AND (from_id = $2 OR to_id = $2)
         ORDER BY created_at DESC
         LIMIT 5`,
        [gid, userId]
    );

    const historyRes = await db.query(
        `SELECT task_id, order_code, task_type, money_earned, payment_status
         FROM sakhi_history
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 10`,
        [userId]
    );

    const totalEarnings = historyRes.rows.reduce(
        (sum, r) => sum + Number(r.money_earned || 0),
        0
    );

    const contextSnapshot = {
        sakhi: {
            id: profile.id,
            name: profile.name,
            groupId: gid,
            groupName: profile.group_name,
            work: profile.work,
            workDuration: profile.work_duration,
            happinessScore: Number(profile.happiness_score),
            totalEarningsINR: totalEarnings,
        },
        currentStatus: currentStatus
            ? {
                  currentTaskId: currentStatus.current_task_id,
                  orderCode: currentStatus.resolved_order_code || currentStatus.order_code || null,
                  orderTitle: currentStatus.order_title,
                  orderStatus: currentStatus.order_status,
                  assignedUnits: currentStatus.assigned_units,
                  completedUnits: currentStatus.completed_units,
                  percentCompleted: Number(currentStatus.percent_completed),
                  remainingDuration: currentStatus.remaining_duration,
              }
            : null,
        activeVote,
        recentSharedWork: sharesRes.rows,
        recentHistory: historyRes.rows,
        preferredLanguage: language,
    };

    const systemInstruction = [
        'You are SakhiSetu AI Assistant helping a rural Self-Help Group worker.',
        'Answer concisely and warmly in the user preferredLanguage using ONLY the LIVE POSTGRESQL CONTEXT.',
        'Never invent tasks, earnings, or votes.',
        'If the user asks to update her progress (and currentStatus is active or orderStatus is IN_PRODUCTION), append on a new line:',
        'ACTION_JSON:{"type":"UPDATE_PROGRESS","percentCompleted":<0-100>,"remainingDuration":"<text>"}',
        'If the user asks to cast a YES or NO vote on activeVote, append on a new line:',
        'ACTION_JSON:{"type":"CAST_VOTE","voteId":"<activeVote.vote_id>","choice":"YES|NO"}',
    ].join(' ');

    const { cleanReply, action } = await callLyzrAgent({
        agentIdEnvKey: 'LYZR_SAKHI_AGENT_ID',
        userId,
        sessionId: `sakhi-${userId}`,
        userMessage: message,
        contextSnapshot,
        systemInstruction,
    });

    let actionExecuted = null;
    let updatedState = null;

    if (action?.type === 'UPDATE_PROGRESS') {
        const orderStatusUpper = String(currentStatus?.order_status || '').toUpperCase();
        const allowProgress =
            Boolean(currentStatus) &&
            (Boolean(currentStatus.current_task_id && ['IN_PRODUCTION', 'QUALITY_GATE'].includes(orderStatusUpper)) ||
                !currentStatus.current_task_id);

        if (allowProgress) {
            const pct = Math.min(100, Math.max(0, Number(action.percentCompleted) || 0));
            const rem = action.remainingDuration
                ? String(action.remainingDuration).slice(0, 64)
                : currentStatus.remaining_duration;

            const upRes = await db.query(
                `UPDATE sakhi_current_status
                 SET percent_completed = $1,
                     remaining_duration = $2,
                     last_update_channel = $3,
                     updated_at = NOW()
                 WHERE user_id = $4 AND gid = $5
                 RETURNING *`,
                [pct, rem, channel, userId, gid]
            );
            updatedState = upRes.rows[0];
            actionExecuted = { type: 'UPDATE_PROGRESS', percentCompleted: pct, channel };
            emitGroupEvent(gid, 'PROGRESS_UPDATED', {
                userId,
                percentCompleted: pct,
                remainingDuration: rem,
                lastUpdateChannel: channel,
            });
        }
    } else if (action?.type === 'CAST_VOTE') {
        const targetVoteId = action.voteId || activeVote?.vote_id;
        const choice = String(action.choice || '').toUpperCase();
        if (targetVoteId && (choice === 'YES' || choice === 'NO')) {
            const voteResult = await db.withTransaction(async (client) => {
                const vRes = await client.query(
                    "SELECT * FROM votes WHERE vote_id = $1 AND gid = $2 AND status = 'active' FOR UPDATE",
                    [targetVoteId, gid]
                );
                if (vRes.rows.length === 0) return null;

                await client.query(
                    `INSERT INTO vote_responses (vote_id, user_id, choice, channel, call_status)
                     VALUES ($1, $2, $3, $4, 'answered')
                     ON CONFLICT (vote_id, user_id)
                     DO UPDATE SET choice = EXCLUDED.choice, channel = EXCLUDED.channel, call_status = 'answered', voted_at = NOW()`,
                    [targetVoteId, userId, choice, channel === 'Voice Call' || channel === 'IVR' ? 'IVR' : 'App']
                );

                const totalRes = await client.query(
                    'SELECT COUNT(*)::int AS total FROM sakhi_profiles WHERE gid = $1',
                    [gid]
                );
                const totalMembers = totalRes.rows[0]?.total || 0;
                const yesRes = await client.query(
                    "SELECT COUNT(*)::int AS yes_cnt FROM vote_responses WHERE vote_id = $1 AND choice = 'YES'",
                    [targetVoteId]
                );
                const yesCount = yesRes.rows[0]?.yes_cnt || 0;
                if (totalMembers > 0 && yesCount > totalMembers / 2) {
                    await client.query("UPDATE votes SET status = 'passed' WHERE vote_id = $1", [
                        targetVoteId,
                    ]);
                }
                return { voteId: targetVoteId, choice, yesCount, totalMembers };
            });

            if (voteResult) {
                actionExecuted = { type: 'CAST_VOTE', ...voteResult };
                updatedState = voteResult;
                emitGroupEvent(gid, 'VOTE_CAST', voteResult);
            }
        }
    }

    return {
        reply: cleanReply,
        language,
        actionExecuted,
        updatedState,
    };
}

// POST /api/agents/sakhi/chat
router.post('/sakhi/chat', authenticateToken, requireRole('sakhi'), async (req, res) => {
    try {
        const message = String(req.body?.message || '').trim();
        const language = String(req.body?.language || 'en-IN');
        if (!message) {
            return res.status(400).json({ error: 'message is required.' });
        }

        const result = await executeSakhiAgentTurn({
            userId: req.user.id,
            gid: req.user.gid,
            message,
            language,
            channel: 'App',
        });
        return res.json(result);
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Sakhi Agent Chat Error]', err);
        return res.status(500).json({ error: 'Failed to process Sakhi AI request.' });
    }
});

// POST /api/agents/leader/chat
router.post('/leader/chat', authenticateToken, requireRole('leader'), async (req, res) => {
    try {
        const gid = req.user.gid;
        const message = String(req.body?.message || '').trim();
        const language = String(req.body?.language || 'en-IN');
        if (!message) {
            return res.status(400).json({ error: 'message is required.' });
        }

        const [groupRes, membersRes, ordersRes, votesRes, sharesRes, batchesRes] = await Promise.all([
            db.query('SELECT * FROM shg_groups WHERE gid = $1', [gid]),
            db.query(
                `SELECT u.id, u.name, sp.work, scs.current_task_id, scs.order_code, scs.percent_completed, scs.remaining_duration
                 FROM sakhi_profiles sp
                 JOIN users u ON u.id = sp.user_id
                 LEFT JOIN sakhi_current_status scs ON scs.user_id = u.id
                 WHERE sp.gid = $1`,
                [gid]
            ),
            db.query(
                `SELECT bo.id, bo.order_code, bo.title, bo.category, bo.quantity,
                        bo.agreed_unit_price, bo.total_buyer_payable, bo.status
                 FROM bulk_orders bo
                 WHERE bo.gid = $1
                    OR (bo.assigned_shg_id IS NOT NULL AND bo.assigned_shg_id = (SELECT shg_id FROM shg_groups WHERE gid = $1))
                 ORDER BY bo.created_at DESC
                 LIMIT 10`,
                [gid]
            ),
            db.query(
                'SELECT vote_id, vote_type, question, status FROM votes WHERE gid = $1 ORDER BY created_at DESC LIMIT 5',
                [gid]
            ),
            db.query(
                'SELECT from_id, to_id, order_code, amount_of_work_shared, money_value_of_share FROM work_sharing WHERE gid = $1 ORDER BY created_at DESC LIMIT 10',
                [gid]
            ),
            db.query(
                'SELECT batch_id, order_code, split_policy, total_pool, status FROM payout_batches WHERE gid = $1 ORDER BY created_at DESC LIMIT 5',
                [gid]
            ),
        ]);

        const contextSnapshot = {
            group: groupRes.rows[0] || null,
            members: membersRes.rows,
            orders: ordersRes.rows,
            votes: votesRes.rows,
            workSharing: sharesRes.rows,
            payoutBatches: batchesRes.rows,
            preferredLanguage: language,
        };

        const systemInstruction = [
            'You are SakhiSetu Leader Operations AI Assistant.',
            'Analyze the LIVE POSTGRESQL CONTEXT to answer group management questions, highlight bottlenecks, or draft concise SMS/Voice broadcasts.',
            'If drafting a broadcast message for Sakhis, also append on a new line: ACTION_JSON:{"type":"SUGGEST_BROADCAST","suggestedBroadcast":"<short SMS text under 160 chars>"}',
        ].join(' ');

        const { cleanReply, action } = await callLyzrAgent({
            agentIdEnvKey: 'LYZR_LEADER_AGENT_ID',
            userId: req.user.id,
            sessionId: `leader-${req.user.id}`,
            userMessage: message,
            contextSnapshot,
            systemInstruction,
        });

        return res.json({
            reply: cleanReply,
            suggestedBroadcast: action?.suggestedBroadcast || null,
        });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Leader Agent Chat Error]', err);
        return res.status(500).json({ error: 'Failed to process Leader AI request.' });
    }
});

// POST /api/agents/leader/parse-minutes
router.post('/leader/parse-minutes', authenticateToken, requireRole('leader'), async (req, res) => {
    try {
        const gid = req.user.gid;
        const transcript = String(req.body?.transcript || '').trim();
        const language = String(req.body?.language || 'Hindi');
        if (!transcript) {
            return res.status(400).json({ error: 'Consented meeting transcript text is required.' });
        }

        const systemInstruction = [
            'Summarize the consented SHG meeting transcript into a concise, clear native-script bulleted summary ending with: "[1] Confirm / [2] Query".',
            'Keep it suitable for SMS and voice readout. Output only the summary text.',
        ].join(' ');

        const { cleanReply } = await callLyzrAgent({
            agentIdEnvKey: 'LYZR_LEADER_AGENT_ID',
            userId: req.user.id,
            sessionId: `leader-minutes-${gid}`,
            userMessage: `Language: ${language}\nTranscript:\n${transcript}`,
            contextSnapshot: { gid, language, zeroSurveillance: true },
            systemInstruction,
        });

        const summaryText = cleanReply || transcript;

        const minRes = await db.query(
            `INSERT INTO spoken_minutes (gid, transcript, language, discard_raw_audio, created_by)
             VALUES ($1, $2, $3, TRUE, $4)
             RETURNING minute_id AS id, transcript, language, discard_raw_audio AS "discardRawAudio", created_at AS "recordedAt"`,
            [gid, summaryText, language, req.user.id]
        );

        const membersRes = await db.query(
            'SELECT u.id, u.phone_number FROM sakhi_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.gid = $1',
            [gid]
        );

        const broadcastRes = await db.query(
            `INSERT INTO broadcast_messages (gid, title, message, channel, target_ids, created_by)
             VALUES ($1, 'Spoken Meeting Minutes', $2, 'SMS + Voice', '[]'::jsonb, $3)
             RETURNING broadcast_id AS id, title, message, channel, created_at AS "sentAt"`,
            [gid, summaryText, req.user.id]
        );

        const smsResults = await sendBulkSmsAndVoice({
            gid,
            message: summaryText,
            channel: 'SMS + Voice',
            recipients: membersRes.rows,
        });

        emitGroupEvent(gid, 'BROADCAST_SENT', broadcastRes.rows[0]);

        return res.status(201).json({
            minute: minRes.rows[0],
            broadcast: broadcastRes.rows[0],
            telephony: smsResults,
        });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Parse Minutes Error]', err);
        return res.status(500).json({ error: 'Failed to parse and broadcast meeting minutes.' });
    }
});

// POST /api/agents/buyer/chat
router.post('/buyer/chat', authenticateToken, requireRole('buyer'), async (req, res) => {
    try {
        const message = String(req.body?.message || '').trim();
        const language = String(req.body?.language || 'en-IN');
        if (!message) {
            return res.status(400).json({ error: 'message is required.' });
        }

        // STRICT PRIVACY: Query sanitized SHG catalog without Leader phone, email, banking, or Sakhi PII
        const groupsRes = await db.query(
            `SELECT smp.shg_id, smp.nrlm_shg_code, smp.shg_name, smp.block_name, smp.district, smp.state,
                    smp.clf_name, smp.member_count AS catalog_member_count, smp.primary_category, smp.specialties,
                    smp.price_tier, smp.avg_quality_score, smp.on_time_delivery_pct,
                    smp.monthly_unit_capacity, smp.current_available_capacity, smp.certifications,
                    sg.gid, sg.group_name, sg.group_work, sg.per_person_daily_wage,
                    sg.margin_percent, sg.travel_expense, sg.initial_payment_percent,
                    sg.happiness_score, sg.total_ratings,
                    COUNT(DISTINCT sp.user_id)::int AS live_member_count,
                    COALESCE(
                        JSON_AGG(DISTINCT TO_CHAR(ud.unavailable_date, 'YYYY-MM-DD'))
                        FILTER (WHERE ud.unavailable_date IS NOT NULL),
                        '[]'::json
                    ) AS unavailable_dates
             FROM shg_matching_profiles smp
             LEFT JOIN shg_groups sg ON sg.shg_id = smp.shg_id
             LEFT JOIN sakhi_profiles sp ON sp.gid = sg.gid
             LEFT JOIN shg_unavailable_dates ud ON ud.gid = sg.gid AND ud.unavailable_date >= CURRENT_DATE
             WHERE smp.is_active = TRUE
             GROUP BY smp.shg_id, sg.gid
             ORDER BY (sg.gid IS NOT NULL) DESC, smp.avg_quality_score DESC
             LIMIT 30`
        );

        const catalog = groupsRes.rows.map((r) => ({
            ...r,
            group_name: r.group_name || r.shg_name,
            group_work:
                r.group_work ||
                (Array.isArray(r.specialties) ? r.specialties.join(', ') : r.primary_category),
            member_count: r.gid ? r.live_member_count : r.catalog_member_count,
            per_person_daily_wage: Number(r.per_person_daily_wage) || 0,
            happiness_score:
                r.gid && Number(r.happiness_score) > 0
                    ? Number(r.happiness_score)
                    : Number(r.avg_quality_score) || 0,
        }));
        const systemInstruction = [
            'You are SakhiSetu Buyer Discovery Assistant.',
            'Recommend ONLY SHGs present in LIVE POSTGRESQL CONTEXT matching the buyer request (category, specialties, location, capacity).',
            'NEVER invent SHGs and NEVER reveal personal contact details.',
            'At the end of your reply, append on a new line: ACTION_JSON:{"type":"MATCHED_GROUPS","shgIds":["<shg_id>"]}',
        ].join(' ');

        const buyerSubjectId = req.user.buyerId || req.user.id || 'buyer';
        const { cleanReply, action } = await callLyzrAgent({
            agentIdEnvKey: 'LYZR_BUYER_AGENT_ID',
            userId: buyerSubjectId,
            sessionId: `buyer-${buyerSubjectId}`,
            userMessage: message,
            contextSnapshot: { shgCatalog: catalog, preferredLanguage: language },
            systemInstruction,
        });

        const matchedIds = Array.isArray(action?.shgIds) ? action.shgIds : [];
        const matchedGroups = catalog.filter(
            (g) => matchedIds.includes(g.shg_id) || (g.gid && matchedIds.includes(g.gid))
        );

        return res.json({
            reply: cleanReply,
            matchedGroups,
        });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Buyer Agent Chat Error]', err);
        return res.status(500).json({ error: 'Failed to process Buyer AI request.' });
    }
});

module.exports = router;
module.exports.executeSakhiAgentTurn = executeSakhiAgentTurn;

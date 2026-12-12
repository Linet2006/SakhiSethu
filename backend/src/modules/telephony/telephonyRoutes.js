const express = require('express');
const db = require('../../config/db');
const { emitGroupEvent } = require('../sync/syncService');
const { executeSakhiAgentTurn } = require('../agents/agentsRoutes');
const { handleMissedCallRetry } = require('../../telephony/telephonyService');

const router = express.Router();

function escapeXml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function sendTwiml(res, xml) {
    res.setHeader('Content-Type', 'text/xml; charset=utf-8');
    return res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<Response>${xml}</Response>`);
}

// POST/GET /api/telephony/ivr/vote-twiml
router.all('/ivr/vote-twiml', async (req, res) => {
    const voteId = String(req.query.voteId || req.body?.voteId || '');
    const userId = String(req.query.userId || req.body?.userId || '');

    try {
        const vRes = await db.query('SELECT question, language FROM votes WHERE vote_id = $1', [
            voteId,
        ]);
        const question = vRes.rows[0]?.question || 'Please cast your SakhiSetu group vote.';
        const actionUrl = `/api/telephony/ivr/dtmf?voteId=${encodeURIComponent(
            voteId
        )}&userId=${encodeURIComponent(userId)}`;

        return sendTwiml(
            res,
            `<Gather numDigits="1" action="${escapeXml(actionUrl)}" method="POST" timeout="10">
                <Say language="en-IN">Namaste from SakhiSetu. ${escapeXml(
                    question
                )}. Press 1 to accept, or Press 2 to reject.</Say>
            </Gather>
            <Say language="en-IN">We did not receive your input. Goodbye.</Say>`
        );
    } catch (err) {
        console.error('[IVR TwiML Error]', err);
        return sendTwiml(res, '<Say language="en-IN">System error. Please try again later.</Say>');
    }
});

// POST /api/telephony/ivr/dtmf
router.post('/ivr/dtmf', async (req, res) => {
    const voteId = String(req.query.voteId || req.body?.voteId || '').trim();
    const userId = String(req.query.userId || req.body?.userId || '').trim();
    const digits = String(req.body?.Digits || req.body?.digits || '').trim();

    const choice = digits === '1' ? 'YES' : digits === '2' ? 'NO' : null;
    if (!voteId || !userId || !choice) {
        if (req.headers.accept?.includes('application/json')) {
            return res.status(400).json({ error: 'voteId, userId, and Digits (1 or 2) are required.' });
        }
        return sendTwiml(res, '<Say language="en-IN">Invalid selection. Press 1 for Yes or 2 for No.</Say>');
    }

    try {
        const result = await db.withTransaction(async (client) => {
            const vRes = await client.query('SELECT * FROM votes WHERE vote_id = $1 FOR UPDATE', [
                voteId,
            ]);
            if (vRes.rows.length === 0) {
                const err = new Error('Vote not found.');
                err.statusCode = 404;
                throw err;
            }
            const vote = vRes.rows[0];

            await client.query(
                `INSERT INTO vote_responses (vote_id, user_id, choice, channel, call_status, voted_at)
                 VALUES ($1, $2, $3, 'IVR', 'answered', NOW())
                 ON CONFLICT (vote_id, user_id)
                 DO UPDATE SET choice = EXCLUDED.choice, channel = 'IVR', call_status = 'answered', voted_at = NOW()`,
                [voteId, userId, choice]
            );

            const countRes = await client.query(
                'SELECT COUNT(*)::int AS total FROM sakhi_profiles WHERE gid = $1',
                [vote.gid]
            );
            const totalMembers = countRes.rows[0]?.total || 0;

            const yesRes = await client.query(
                "SELECT COUNT(*)::int AS yes_cnt FROM vote_responses WHERE vote_id = $1 AND choice = 'YES'",
                [voteId]
            );
            const yesCount = yesRes.rows[0]?.yes_cnt || 0;

            let nextStatus = vote.status;
            if (totalMembers > 0 && yesCount > totalMembers / 2) {
                nextStatus = 'passed';
                await client.query("UPDATE votes SET status = 'passed' WHERE vote_id = $1", [voteId]);
            }

            return {
                gid: vote.gid,
                voteId,
                userId,
                choice,
                yesCount,
                totalMembers,
                status: nextStatus,
            };
        });

        emitGroupEvent(result.gid, 'VOTE_CAST', result);

        if (req.headers.accept?.includes('application/json')) {
            return res.json({ ok: true, ...result });
        }

        return sendTwiml(
            res,
            `<Say language="en-IN">Thank you. Your ${
                choice === 'YES' ? 'Yes' : 'No'
            } vote has been recorded on SakhiSetu.</Say>`
        );
    } catch (err) {
        console.error('[IVR DTMF Error]', err);
        if (req.headers.accept?.includes('application/json')) {
            return res.status(err.statusCode || 500).json({ error: err.message });
        }
        return sendTwiml(res, '<Say language="en-IN">Unable to record your vote right now.</Say>');
    }
});

// POST /api/telephony/ivr/status-callback
router.post('/ivr/status-callback', async (req, res) => {
    const voteId = String(req.query.voteId || req.body?.voteId || '').trim();
    const userId = String(req.query.userId || req.body?.userId || '').trim();
    const attempt = Number(req.query.attempt || req.body?.attempt || 1);
    const callStatus = String(req.body?.CallStatus || '').toLowerCase();

    if (!voteId || !userId) {
        return res.status(400).json({ error: 'voteId and userId are required.' });
    }

    if (callStatus === 'no-answer' || callStatus === 'busy' || callStatus === 'failed') {
        try {
            const userRes = await db.query(
                `SELECT u.phone_number, sp.gid
                 FROM users u
                 JOIN sakhi_profiles sp ON sp.user_id = u.id
                 WHERE u.id = $1`,
                [userId]
            );
            if (userRes.rows.length > 0) {
                const { phone_number: phoneNumber, gid } = userRes.rows[0];
                const nextStatus = await handleMissedCallRetry({
                    voteId,
                    userId,
                    gid,
                    phoneNumber,
                    attempt,
                });
                return res.json({ voteId, userId, nextStatus });
            }
        } catch (err) {
            console.error('[IVR Status Callback Error]', err);
        }
    }

    return res.json({ received: true });
});

// POST /api/telephony/ivr/voice-inbound
router.post('/ivr/voice-inbound', async (req, res) => {
    const rawFrom = String(req.body?.From || req.body?.from || '');
    const digitsOnly = rawFrom.replace(/\D/g, '').slice(-10);

    try {
        const userRes = await db.query(
            `SELECT u.id, u.name, sp.gid
             FROM users u
             JOIN sakhi_profiles sp ON sp.user_id = u.id
             WHERE u.role = 'sakhi' AND RIGHT(REGEXP_REPLACE(u.phone_number, '\\D', '', 'g'), 10) = $1
             LIMIT 1`,
            [digitsOnly]
        );

        if (userRes.rows.length === 0) {
            return sendTwiml(
                res,
                '<Say language="en-IN">Namaste. Your phone number is not registered as a Sakhi on SakhiSetu.</Say>'
            );
        }

        const sakhi = userRes.rows[0];
        const actionUrl = `/api/telephony/ivr/voice-turn?userId=${encodeURIComponent(
            sakhi.id
        )}&gid=${encodeURIComponent(sakhi.gid)}`;

        return sendTwiml(
            res,
            `<Gather input="speech dtmf" speechTimeout="auto" language="en-IN" action="${escapeXml(
                actionUrl
            )}" method="POST">
                <Say language="en-IN">Namaste ${escapeXml(
                    sakhi.name
                )}. Ask about your task, earnings, or say your completed percentage.</Say>
            </Gather>
            <Say language="en-IN">We did not hear anything. Goodbye.</Say>`
        );
    } catch (err) {
        console.error('[Voice Inbound Error]', err);
        return sendTwiml(res, '<Say language="en-IN">System error. Please call back shortly.</Say>');
    }
});

// POST /api/telephony/ivr/voice-turn
router.post('/ivr/voice-turn', async (req, res) => {
    const userId = String(req.query.userId || req.body?.userId || '').trim();
    const speechResult = String(
        req.body?.SpeechResult || req.body?.message || req.body?.Digits || ''
    ).trim();

    if (!userId || !speechResult) {
        if (req.headers.accept?.includes('application/json')) {
            return res.status(400).json({ error: 'userId and SpeechResult/message are required.' });
        }
        return sendTwiml(res, '<Say language="en-IN">Sorry, I could not hear that. Goodbye.</Say>');
    }

    try {
        let gid = String(req.query.gid || req.body?.gid || '').trim();
        if (!gid) {
            const spRes = await db.query('SELECT gid FROM sakhi_profiles WHERE user_id = $1', [userId]);
            gid = spRes.rows[0]?.gid || '';
        }

        const result = await executeSakhiAgentTurn({
            userId,
            gid,
            message: speechResult,
            language: 'en-IN',
            channel: 'Voice Call',
        });

        if (req.headers.accept?.includes('application/json')) {
            return res.json(result);
        }

        return sendTwiml(res, `<Say language="en-IN">${escapeXml(result.reply)}</Say>`);
    } catch (err) {
        console.error('[Voice Turn Error]', err);
        if (req.headers.accept?.includes('application/json')) {
            return res.status(err.statusCode || 500).json({ error: err.message });
        }
        return sendTwiml(
            res,
            '<Say language="en-IN">Your SakhiSetu voice assistant is currently unavailable.</Say>'
        );
    }
});

module.exports = router;

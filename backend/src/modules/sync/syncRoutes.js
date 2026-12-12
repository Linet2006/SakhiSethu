const express = require('express');
const db = require('../../config/db');
const { authenticateToken } = require('../../middleware/auth');
const { addSubscriber, addBuyerSubscriber } = require('./syncService');

const router = express.Router();

function initSseStream(res, initialEventPayload, registerFn) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write('event: CONNECTED\n');
    res.write(`data: ${JSON.stringify({ ...initialEventPayload, timestamp: new Date().toISOString() })}\n\n`);

    const remove = registerFn(res);

    const heartbeat = setInterval(() => {
        try {
            res.write(': keep-alive\n\n');
        } catch {
            clearInterval(heartbeat);
            remove();
        }
    }, 25000);

    return { heartbeat, remove };
}

// GET /api/sync/stream/:gid (Leader & Sakhi portals)
router.get('/stream/:gid', authenticateToken, (req, res) => {
    const { gid } = req.params;
    if (!gid) {
        return res.status(400).json({ error: 'Group ID (gid) is required.' });
    }

    const { heartbeat, remove } = initSseStream(
        res,
        { gid, userId: req.user.id || req.user.userId || null },
        (streamRes) => addSubscriber(gid, streamRes)
    );

    req.on('close', () => {
        clearInterval(heartbeat);
        remove();
    });
});

// GET /api/sync/buyer/stream (Buyer portal)
router.get('/buyer/stream', authenticateToken, async (req, res) => {
    try {
        if (req.user.role !== 'buyer') {
            return res.status(403).json({ error: 'Access denied. Buyer role required.' });
        }

        let buyerId = req.user.buyerId || null;
        if (!buyerId && req.user.id) {
            const bRes = await db.query('SELECT id FROM buyers WHERE user_id = $1 LIMIT 1', [req.user.id]);
            buyerId = bRes.rows[0]?.id || null;
        }
        if (!buyerId) {
            return res.status(404).json({ error: 'Buyer profile not found for SSE stream.' });
        }

        const { heartbeat, remove } = initSseStream(
            res,
            { buyerId, userId: req.user.userId || req.user.id || null },
            (streamRes) => addBuyerSubscriber(buyerId, streamRes)
        );

        req.on('close', () => {
            clearInterval(heartbeat);
            remove();
        });
    } catch (err) {
        console.error('[Buyer SSE Stream Error]', err);
        return res.status(500).json({ error: 'Failed to open Buyer SSE stream.' });
    }
});

module.exports = router;

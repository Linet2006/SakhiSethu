const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../../config/db');
const { authenticateToken } = require('../../middleware/auth');
const { uploadExcel } = require('../../middleware/upload');
const { isSupabaseStorageConfigured, uploadMediaBuffer } = require('../../config/storage');

const router = express.Router();

const ROLE_PREFIX = {
    leader: 'LDR',
    sakhi: 'SKH',
    buyer: 'BYR',
    seller: 'SLR',
};

const GOOGLE_SHEET_REGEX = /^https:\/\/docs\.google\.com\/spreadsheets\/.+/i;

function generateReadableId(prefix) {
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `${prefix}-${code}`;
}

function handleUpload(req, res, next) {
    if (req.params.role === 'seller' && req.is('multipart/form-data')) {
        return uploadExcel.single('materialsFile')(req, res, (err) => {
            if (err) {
                return res.status(400).json({ error: err.message });
            }
            return next();
        });
    }
    return next();
}

// POST /api/auth/register/:role
router.post('/register/:role', handleUpload, async (req, res) => {
    const role = (req.params.role || '').toLowerCase();
    if (!ROLE_PREFIX[role]) {
        return res.status(400).json({ error: 'Invalid role. Must be sakhi, leader, buyer, or seller.' });
    }

    const body = req.body || {};
    const phoneNumber = String(body.phoneNumber || '').trim();
    const address = String(body.address || '').trim();
    const pincode = String(body.pincode || '').trim();
    const password = String(body.password || '');

    if (!/^\d{10}$/.test(phoneNumber)) {
        return res.status(400).json({ error: 'Phone number must be exactly 10 digits.' });
    }
    if (!/^\d{6}$/.test(pincode)) {
        return res.status(400).json({ error: 'Pincode must be exactly 6 digits.' });
    }
    if (!address || password.length < 6) {
        return res.status(400).json({ error: 'Address and a password of at least 6 characters are required.' });
    }

    try {
        const passwordHash = await bcrypt.hash(password, 10);
        const userId = generateReadableId(ROLE_PREFIX[role]);

        if (role === 'leader') {
            const groupName = String(body.groupName || '').trim();
            const groupWork = String(body.groupWork || '').trim();
            const leaderName = String(body.leaderName || body.name || '').trim();
            const emailId = String(body.emailId || '').trim();
            const shgId = body.shgId ? String(body.shgId).trim() : null;

            if (!groupName || !groupWork || !leaderName || !emailId) {
                return res.status(400).json({
                    error: 'groupName, groupWork, leaderName, and emailId are required for Leader registration.',
                });
            }

            const gid = generateReadableId('GRP');

            await db.withTransaction(async (client) => {
                await client.query(
                    `INSERT INTO users (id, role, name, phone_number, email_id, address, pincode, password_hash)
                     VALUES ($1, 'leader', $2, $3, $4, $5, $6, $7)`,
                    [userId, leaderName, phoneNumber, emailId, address, pincode, passwordHash]
                );

                await client.query(
                    `INSERT INTO shg_groups (gid, shg_id, group_name, group_work, leader_id)
                     VALUES ($1, $2, $3, $4, $5)`,
                    [gid, shgId, groupName, groupWork, userId]
                );
            });

            return res.status(201).json({
                userId,
                gid,
                shgId,
                role: 'leader',
                name: leaderName,
                groupName,
            });
        }

        if (role === 'sakhi') {
            const name = String(body.name || '').trim();
            const gid = String(body.groupId || '').trim().toUpperCase();
            const work = String(body.workCanDo || body.work || '').trim();
            const workDuration = String(body.weeklyDuration || body.workDuration || '').trim();

            if (!name || !gid || !work || !workDuration) {
                return res.status(400).json({
                    error: 'name, groupId, workCanDo, and weeklyDuration are required for Sakhi registration.',
                });
            }

            const result = await db.withTransaction(async (client) => {
                const groupCheck = await client.query(
                    'SELECT gid, group_name FROM shg_groups WHERE gid = $1',
                    [gid]
                );
                if (groupCheck.rows.length === 0) {
                    const err = new Error(`Group ID '${gid}' not found. Ask your SHG Leader for a valid Group ID.`);
                    err.statusCode = 404;
                    throw err;
                }

                await client.query(
                    `INSERT INTO users (id, role, name, phone_number, address, pincode, password_hash)
                     VALUES ($1, 'sakhi', $2, $3, $4, $5, $6)`,
                    [userId, name, phoneNumber, address, pincode, passwordHash]
                );

                await client.query(
                    `INSERT INTO sakhi_profiles (user_id, gid, work, work_duration)
                     VALUES ($1, $2, $3, $4)`,
                    [userId, gid, work, workDuration]
                );

                await client.query(
                    `INSERT INTO sakhi_current_status (user_id, gid)
                     VALUES ($1, $2)`,
                    [userId, gid]
                );

                return groupCheck.rows[0];
            });

            return res.status(201).json({
                userId,
                gid: result.gid,
                groupName: result.group_name,
                role: 'sakhi',
                name,
            });
        }

        if (role === 'buyer') {
            const name = String(body.name || '').trim();
            if (!name) {
                return res.status(400).json({ error: 'Name is required for Buyer registration.' });
            }

            const e164Phone = `+91${phoneNumber}`;
            const shippingAddress = {
                street: address,
                city: String(body.city || '').trim() || 'Guwahati',
                district: String(body.district || '').trim() || 'Kamrup',
                state: String(body.state || '').trim() || 'Assam',
                pincode,
            };

            const buyerRow = await db.withTransaction(async (client) => {
                await client.query(
                    `INSERT INTO users (id, role, name, phone_number, address, pincode, password_hash)
                     VALUES ($1, 'buyer', $2, $3, $4, $5, $6)`,
                    [userId, name, phoneNumber, address, pincode, passwordHash]
                );

                const buyerRes = await client.query(
                    `INSERT INTO buyers (user_id, contact_name, phone, shipping_address, kyc_status)
                     VALUES ($1, $2, $3, $4::jsonb, 'PENDING')
                     ON CONFLICT (phone) DO UPDATE
                     SET user_id = COALESCE(buyers.user_id, EXCLUDED.user_id),
                         contact_name = EXCLUDED.contact_name,
                         updated_at = NOW()
                     RETURNING id`,
                    [userId, name, e164Phone, JSON.stringify(shippingAddress)]
                );
                return buyerRes.rows[0];
            });

            return res.status(201).json({
                userId,
                buyerId: buyerRow.id,
                role: 'buyer',
                name,
            });
        }

        // Seller
        const name = String(body.name || '').trim();
        if (!name) {
            return res.status(400).json({ error: 'Name is required for Seller registration.' });
        }

        let materialsType = null;
        let materialsSource = null;

        if (req.file) {
            materialsType = 'excel';
            if (req.file.buffer && isSupabaseStorageConfigured()) {
                materialsSource = await uploadMediaBuffer({
                    buffer: req.file.buffer,
                    originalname: req.file.originalname,
                    mimetype: req.file.mimetype,
                    folder: 'seller-materials',
                });
            } else {
                materialsSource = req.file.filename || req.file.originalname || 'seller-materials.xlsx';
            }
        } else if (body.googleSheetUrl && GOOGLE_SHEET_REGEX.test(String(body.googleSheetUrl).trim())) {
            materialsType = 'gsheet';
            materialsSource = String(body.googleSheetUrl).trim();
        } else {
            return res.status(400).json({
                error: 'Seller must upload an Excel file (.xlsx/.xls) or provide a valid Google Sheets URL.',
            });
        }

        await db.withTransaction(async (client) => {
            await client.query(
                `INSERT INTO users (id, role, name, phone_number, address, pincode, password_hash)
                 VALUES ($1, 'seller', $2, $3, $4, $5, $6)`,
                [userId, name, phoneNumber, address, pincode, passwordHash]
            );

            await client.query(
                `INSERT INTO seller_profiles (user_id, materials_type, materials_source)
                 VALUES ($1, $2, $3)`,
                [userId, materialsType, materialsSource]
            );
        });

        return res.status(201).json({
            userId,
            role: 'seller',
            name,
            materialsType,
        });
    } catch (err) {
        if (err.code === '23505') {
            return res.status(409).json({
                error: 'An account with that phone number or identifier already exists.',
            });
        }
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Register Error]', err);
        return res.status(500).json({ error: 'Registration failed due to a server error.' });
    }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
    const role = String(req.body?.role || '').toLowerCase().trim();
    const id = String(req.body?.id || '').trim().toUpperCase();
    const password = String(req.body?.password || '');

    if (!role || !id || !password) {
        return res.status(400).json({ error: 'role, id, and password are required.' });
    }

    try {
        const userRes = await db.query('SELECT * FROM users WHERE id = $1 AND role = $2', [id, role]);
        if (userRes.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid ID, role, or password.' });
        }

        const user = userRes.rows[0];
        const valid = await bcrypt.compare(password, user.password_hash);
        if (!valid) {
            return res.status(401).json({ error: 'Invalid ID, role, or password.' });
        }

        let gid = null;
        let buyerId = null;
        if (role === 'leader') {
            const grpRes = await db.query('SELECT gid FROM shg_groups WHERE leader_id = $1 LIMIT 1', [user.id]);
            gid = grpRes.rows[0]?.gid || null;
        } else if (role === 'sakhi') {
            const spRes = await db.query('SELECT gid FROM sakhi_profiles WHERE user_id = $1 LIMIT 1', [user.id]);
            gid = spRes.rows[0]?.gid || null;
        } else if (role === 'buyer') {
            const buyerRes = await db.query('SELECT id FROM buyers WHERE user_id = $1 LIMIT 1', [user.id]);
            buyerId = buyerRes.rows[0]?.id || null;
        }

        const token = jwt.sign(
            { id: user.id, role: user.role, gid, buyerId, name: user.name },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        return res.json({
            token,
            user: {
                id: user.id,
                role: user.role,
                name: user.name,
                phoneNumber: user.phone_number,
                emailId: user.email_id,
                gid,
                buyerId,
            },
        });
    } catch (err) {
        console.error('[Login Error]', err);
        return res.status(500).json({ error: 'Authentication failed.' });
    }
});

// GET /api/auth/me
router.get('/me', authenticateToken, async (req, res) => {
    try {
        const userRes = await db.query(
            'SELECT id, role, name, phone_number, email_id, address, pincode, created_at FROM users WHERE id = $1',
            [req.user.id]
        );
        if (userRes.rows.length === 0) {
            return res.status(404).json({ error: 'User not found.' });
        }

        const user = userRes.rows[0];
        let groupInfo = null;

        if (req.user.gid) {
            const grpRes = await db.query(
                `SELECT g.gid, g.shg_id, g.group_name, g.group_work, g.leader_id,
                        smp.nrlm_shg_code, smp.primary_category, smp.district, smp.state,
                        u.name AS leader_name, u.phone_number, u.email_id, u.address, u.pincode
                 FROM shg_groups g
                 JOIN users u ON u.id = g.leader_id
                 LEFT JOIN shg_matching_profiles smp ON smp.shg_id = g.shg_id
                 WHERE g.gid = $1`,
                [req.user.gid]
            );
            groupInfo = grpRes.rows[0] || null;
        }

        return res.json({ user, groupInfo });
    } catch (err) {
        console.error('[Auth Me Error]', err);
        return res.status(500).json({ error: 'Failed to load authenticated profile.' });
    }
});

module.exports = router;

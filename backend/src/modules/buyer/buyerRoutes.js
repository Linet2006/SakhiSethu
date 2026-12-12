const crypto = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');
const express = require('express');
const jwt = require('jsonwebtoken');
const db = require('../../config/db');
const { authenticateToken, requireRole } = require('../../middleware/auth');
const {
    uploadMedia,
    uploadImageOrPdf,
    enforceMediaSizeLimits,
} = require('../../middleware/upload');
const { isSupabaseStorageConfigured, uploadMediaBuffer } = require('../../config/storage');
const { broadcastToBuyer, broadcastToGroup } = require('../sync/syncService');

const router = express.Router();

const MATCHING_ENGINE_PATH = path.resolve(
    __dirname,
    '../../../../frontend/src/buyer/engine/matchingEngine.js'
);
let matchingEnginePromise = null;

async function getMatchingEngine() {
    if (!matchingEnginePromise) {
        matchingEnginePromise = import(pathToFileURL(MATCHING_ENGINE_PATH).href);
    }
    return matchingEnginePromise;
}

const DEFAULT_PRICE_BANDS = {
    GARMENTS: { ECONOMY: { min: 145, max: 210 }, STANDARD: { min: 220, max: 340 }, PREMIUM: { min: 380, max: 620 } },
    FOOD: { ECONOMY: { min: 75, max: 115 }, STANDARD: { min: 105, max: 155 }, PREMIUM: { min: 165, max: 240 } },
    HANDICRAFTS: { ECONOMY: { min: 130, max: 210 }, STANDARD: { min: 220, max: 360 }, PREMIUM: { min: 390, max: 680 } },
};

const VALID_KYC_STATUSES = new Set(['PENDING', 'VERIFIED', 'REJECTED']);
const VALID_CATEGORIES = new Set(['GARMENTS', 'FOOD', 'HANDICRAFTS']);

function round2(val) {
    return Number((Number(val) || 0).toFixed(2));
}

function makeError(message, statusCode = 400) {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
}

function normalizeIndianPhone(rawPhone) {
    const digits = String(rawPhone || '').replace(/\D/g, '').slice(-10);
    if (digits.length !== 10) {
        throw makeError('Please enter a valid 10-digit Indian mobile number.', 400);
    }
    return `+91${digits}`;
}

function mapDbShgToEngineProfile(row) {
    const cat = VALID_CATEGORIES.has(row.primary_category) ? row.primary_category : 'HANDICRAFTS';
    const tier = row.price_tier || 'STANDARD';
    const fallbackBand = DEFAULT_PRICE_BANDS[cat]?.[tier] || { min: 150, max: 240 };

    return {
        shg_id: row.shg_id,
        nrlm_shg_code: row.nrlm_shg_code,
        shg_name: row.shg_name,
        block: row.block_name,
        block_name: row.block_name,
        district: row.district,
        state: row.state,
        federation_name: row.clf_name || null,
        cluster_federation_name: row.clf_name || null,
        cluster_federation_id: row.cluster_federation_id || null,
        active_members: Number(row.member_count) || 0,
        primary_category: cat,
        specialties: Array.isArray(row.specialties) ? row.specialties : [],
        base_geo: row.base_geo || { lat: 26.1445, lng: 91.7362 },
        price_tier: tier,
        estimated_unit_price_band: row.estimated_unit_price_band || fallbackBand,
        avg_quality_score: Number(row.avg_quality_score) || 0,
        defect_rate_pct: Number(row.defect_rate_pct) || 0,
        on_time_delivery_pct: Number(row.on_time_delivery_pct) || 0,
        completed_orders_count: Number(row.completed_orders_count) || 0,
        monthly_unit_capacity: Number(row.monthly_unit_capacity) || 0,
        current_available_capacity: Number(row.current_available_capacity) || 0,
        certifications: Array.isArray(row.certifications) ? row.certifications : null,
        is_active: Boolean(row.is_active),
        updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    };
}

async function fetchShgDirectory({ activeOnly = false } = {}) {
    const res = await db.query(
        `SELECT smp.shg_id, smp.nrlm_shg_code, smp.shg_name, smp.block_name,
                smp.district, smp.state, smp.clf_name, smp.cluster_federation_id,
                smp.member_count, smp.primary_category, smp.specialties, smp.base_geo,
                smp.price_tier, smp.estimated_unit_price_band, smp.avg_quality_score,
                smp.defect_rate_pct, smp.on_time_delivery_pct, smp.completed_orders_count,
                smp.monthly_unit_capacity, smp.current_available_capacity, smp.certifications,
                smp.is_active, smp.updated_at,
                sg.gid
         FROM shg_matching_profiles smp
         LEFT JOIN shg_groups sg ON sg.shg_id = smp.shg_id
         ${activeOnly ? 'WHERE smp.is_active = TRUE' : ''}
         ORDER BY smp.avg_quality_score DESC, smp.shg_name ASC`
    );

    const gidByShgId = new Map();
    const profiles = res.rows.map((row) => {
        if (row.gid) {
            gidByShgId.set(row.shg_id, row.gid);
        }
        return mapDbShgToEngineProfile(row);
    });

    return { profiles, gidByShgId };
}

async function requireBuyerAuth(req, res, next) {
    return authenticateToken(req, res, () =>
        requireRole('buyer')(req, res, async () => {
            try {
                let buyer = null;
                if (req.user.buyerId) {
                    const bRes = await db.query('SELECT * FROM buyers WHERE id = $1 LIMIT 1', [
                        req.user.buyerId,
                    ]);
                    buyer = bRes.rows[0] || null;
                } else if (req.user.id) {
                    const bRes = await db.query('SELECT * FROM buyers WHERE user_id = $1 LIMIT 1', [
                        req.user.id,
                    ]);
                    buyer = bRes.rows[0] || null;
                }

                if (!buyer) {
                    return res.status(404).json({ error: 'Buyer profile not found.' });
                }

                req.buyerId = buyer.id;
                req.buyer = buyer;
                return next();
            } catch (err) {
                console.error('[Buyer Auth Error]', err);
                return res.status(500).json({ error: 'Failed to verify buyer profile.' });
            }
        })
    );
}

function handleBuyerUpload(req, res, next) {
    return uploadMedia.fields([
        { name: 'file', maxCount: 1 },
        { name: 'media', maxCount: 1 },
    ])(req, res, (err) => {
        if (err) {
            return res.status(400).json({ error: err.message });
        }
        return enforceMediaSizeLimits(req, res, next);
    });
}

function handleDeliverySlipUpload(req, res, next) {
    if (req.is('multipart/form-data')) {
        return uploadImageOrPdf.fields([
            { name: 'slip', maxCount: 1 },
            { name: 'signedSlip', maxCount: 1 },
            { name: 'file', maxCount: 1 },
        ])(req, res, (err) => {
            if (err) {
                return res.status(400).json({ error: err.message });
            }
            return enforceMediaSizeLimits(req, res, next);
        });
    }
    return next();
}

function extractFirstUploadedFile(req) {
    if (req.file) return req.file;
    if (req.files && typeof req.files === 'object') {
        for (const arr of Object.values(req.files)) {
            if (Array.isArray(arr) && arr.length > 0) return arr[0];
        }
    }
    return null;
}

// ============================================================================
// 1. BUYER OTP AUTH & PROFILE
// ============================================================================

// POST /api/buyer/auth/request-otp
router.post('/auth/request-otp', async (req, res) => {
    try {
        const normalizedPhone = normalizeIndianPhone(req.body?.phone);
        const digits10 = normalizedPhone.slice(-10);

        const existingRes = await db.query(
            'SELECT * FROM buyers WHERE phone = $1 OR phone = $2 LIMIT 1',
            [normalizedPhone, digits10]
        );

        let buyer = existingRes.rows[0] || null;
        if (!buyer) {
            const defaultShipping = {
                street: '',
                city: 'Guwahati',
                district: 'Kamrup',
                state: 'Assam',
                pincode: '781001',
                lat: 26.1445,
                lng: 91.7362,
            };
            const insertRes = await db.query(
                `INSERT INTO buyers (contact_name, phone, shipping_address, kyc_status)
                 VALUES ($1, $2, $3::jsonb, 'PENDING')
                 ON CONFLICT (phone) DO UPDATE SET updated_at = NOW()
                 RETURNING *`,
                [`Buyer ${digits10.slice(-4)}`, normalizedPhone, JSON.stringify(defaultShipping)]
            );
            buyer = insertRes.rows[0];
        }

        const demoOtp = process.env.DEMO_BUYER_OTP || '123456';
        return res.json({
            ok: true,
            demoOtp,
            buyer,
        });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Buyer Request OTP Error]', err);
        return res.status(500).json({ error: 'Failed to issue Buyer OTP.' });
    }
});

// POST /api/buyer/auth/verify-otp
router.post('/auth/verify-otp', async (req, res) => {
    try {
        const normalizedPhone = normalizeIndianPhone(req.body?.phone);
        const digits10 = normalizedPhone.slice(-10);
        const otp = String(req.body?.otp || '').trim();
        const expectedOtp = process.env.DEMO_BUYER_OTP || '123456';

        if (!otp || otp !== expectedOtp) {
            return res.status(401).json({ error: 'Invalid OTP code.' });
        }

        const buyerRes = await db.query(
            'SELECT * FROM buyers WHERE phone = $1 OR phone = $2 LIMIT 1',
            [normalizedPhone, digits10]
        );
        if (buyerRes.rows.length === 0) {
            return res.status(404).json({ error: 'Buyer account not found. Request an OTP first.' });
        }

        const buyer = buyerRes.rows[0];
        const token = jwt.sign(
            {
                role: 'buyer',
                buyerId: buyer.id,
                userId: buyer.user_id || null,
                phone: buyer.phone,
            },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        return res.json({ token, buyer });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Buyer Verify OTP Error]', err);
        return res.status(500).json({ error: 'Failed to verify Buyer OTP.' });
    }
});

// GET /api/buyer/me
router.get('/me', requireBuyerAuth, async (req, res) => {
    return res.json({ buyer: req.buyer });
});

// PATCH /api/buyer/profile
router.patch('/profile', requireBuyerAuth, async (req, res) => {
    try {
        const { contact_name, shipping_address, billing_address, kyc_status } = req.body || {};

        let nextKyc = req.buyer.kyc_status;
        if (kyc_status !== undefined) {
            const upperKyc = String(kyc_status).toUpperCase().trim();
            if (!VALID_KYC_STATUSES.has(upperKyc)) {
                return res.status(400).json({
                    error: 'kyc_status must be PENDING, VERIFIED, or REJECTED.',
                });
            }
            nextKyc = upperKyc;
        }

        const nextName =
            contact_name !== undefined && String(contact_name).trim()
                ? String(contact_name).trim()
                : req.buyer.contact_name;
        const nextShipping =
            shipping_address !== undefined ? shipping_address : req.buyer.shipping_address;
        const nextBilling =
            billing_address !== undefined ? billing_address : req.buyer.billing_address;

        const updatedBuyer = await db.withTransaction(async (client) => {
            const upRes = await client.query(
                `UPDATE buyers
                 SET contact_name = $1,
                     shipping_address = $2::jsonb,
                     billing_address = $3::jsonb,
                     kyc_status = $4,
                     updated_at = NOW()
                 WHERE id = $5
                 RETURNING *`,
                [
                    nextName,
                    JSON.stringify(nextShipping),
                    nextBilling ? JSON.stringify(nextBilling) : null,
                    nextKyc,
                    req.buyerId,
                ]
            );
            const buyerRow = upRes.rows[0];
            if (buyerRow.user_id && contact_name !== undefined) {
                await client.query('UPDATE users SET name = $1 WHERE id = $2', [
                    nextName,
                    buyerRow.user_id,
                ]);
            }
            return buyerRow;
        });

        return res.json({ buyer: updatedBuyer });
    } catch (err) {
        console.error('[Buyer Profile Update Error]', err);
        return res.status(500).json({ error: 'Failed to update Buyer profile.' });
    }
});

// ============================================================================
// 2. SUPABASE STORAGE MEDIA UPLOADS
// ============================================================================

// POST /api/buyer/uploads
router.post('/uploads', requireBuyerAuth, handleBuyerUpload, async (req, res) => {
    try {
        const file = extractFirstUploadedFile(req);
        if (!file) {
            return res.status(400).json({ error: 'A media file (field "file" or "media") is required.' });
        }

        const url = await uploadMediaBuffer({
            buffer: file.buffer,
            originalname: file.originalname,
            mimetype: file.mimetype,
            folder: 'buyer-media',
        });

        return res.status(201).json({
            url,
            originalname: file.originalname,
            mimetype: file.mimetype,
            size: file.size ?? file.buffer?.length ?? 0,
        });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Buyer Upload Error]', err);
        return res.status(500).json({ error: 'Failed to upload buyer media.' });
    }
});

// ============================================================================
// 3. LIVE SHG DISCOVERY & DETERMINISTIC MATCHING ENGINE
// ============================================================================

// GET /api/buyer/shgs
router.get('/shgs', async (_req, res) => {
    try {
        const { profiles, gidByShgId } = await fetchShgDirectory({ activeOnly: true });
        const shgs = profiles.map((p) => ({
            ...p,
            gid: gidByShgId.get(p.shg_id) || null,
            has_live_group: gidByShgId.has(p.shg_id),
        }));
        return res.json({ shgs, count: shgs.length });
    } catch (err) {
        console.error('[Buyer List SHGs Error]', err);
        return res.status(500).json({ error: 'Failed to load SHG profiles.' });
    }
});

// POST /api/buyer/match
router.post('/match', requireBuyerAuth, async (req, res) => {
    try {
        const body = req.body || {};
        const engine = await getMatchingEngine();
        const { inferOrderPreferences, evaluateAndRankSHGs } = engine;

        const rawOrder = body.order || body;
        const category = String(rawOrder.category || 'HANDICRAFTS').toUpperCase().trim();
        if (!VALID_CATEGORIES.has(category)) {
            return res.status(400).json({
                error: 'category must be GARMENTS, FOOD, or HANDICRAFTS.',
            });
        }

        const order = {
            title: String(rawOrder.title || 'Bulk SHG Order').trim(),
            category,
            quantity: Math.max(1, Number(rawOrder.quantity) || 100),
            target_deadline: rawOrder.target_deadline || rawOrder.targetDeadline || null,
            sample_required: rawOrder.sample_required !== false,
            target_max_unit_price:
                rawOrder.target_max_unit_price ?? rawOrder.targetMaxUnitPrice ?? null,
            required_certifications: Array.isArray(rawOrder.required_certifications)
                ? rawOrder.required_certifications
                : undefined,
            is_perishable_or_fragile: Boolean(rawOrder.is_perishable_or_fragile),
            requires_in_person_sample: Boolean(rawOrder.requires_in_person_sample),
        };

        const deliveryGeo =
            body.delivery_geo ||
            body.preferences?.delivery_geo ||
            req.buyer.shipping_address || {
                lat: 26.1445,
                lng: 91.7362,
                city: 'Guwahati',
                state: 'Assam',
            };

        const specifications = body.specifications || null;
        const inferredPrefs = inferOrderPreferences(order, deliveryGeo, specifications);
        const effectivePrefs = body.preferences
            ? {
                  ...inferredPrefs,
                  ...body.preferences,
                  delivery_geo: body.preferences.delivery_geo || deliveryGeo,
              }
            : inferredPrefs;

        const { profiles, gidByShgId } = await fetchShgDirectory({ activeOnly: false });
        const rawResults = evaluateAndRankSHGs({
            order,
            preferences: effectivePrefs,
            shgProfiles: profiles,
            specifications,
        });

        const enrich = (item) => ({
            ...item,
            gid: gidByShgId.get(item.shg_id) || null,
            has_live_group: gidByShgId.has(item.shg_id),
        });

        const results = {
            ...rawResults,
            rankedMatches: rawResults.rankedMatches.map(enrich),
            filteredOut: rawResults.filteredOut.map(enrich),
        };

        return res.json({
            results,
            preferences: effectivePrefs,
            meta: {
                totalEvaluated: results.totalEvaluated,
                matchedCount: results.rankedMatches.length,
                filteredCount: results.filteredOut.length,
                liveLinkedCount: results.rankedMatches.filter((m) => m.has_live_group).length,
            },
        });
    } catch (err) {
        console.error('[Buyer Match Error]', err);
        return res.status(500).json({ error: 'Failed to run SHG matching engine.' });
    }
});

// ============================================================================
// 4. BULK ORDERS, QUOTES, SAMPLES, ESCROW & DELIVERY SIGN-OFF
// ============================================================================

async function generateUniqueOrderCode(client) {
    const seqRes = await client.query(
        "SELECT COALESCE(MAX(SUBSTRING(order_code FROM '^ORD-([0-9]+)$')::int), 200) + 1 AS next_num FROM bulk_orders"
    );
    const candidate = `ORD-${seqRes.rows[0]?.next_num || 201}`;
    const existsRes = await client.query('SELECT 1 FROM bulk_orders WHERE order_code = $1', [candidate]);
    if (existsRes.rows.length === 0) return candidate;
    return `ORD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

// POST /api/buyer/orders
router.post('/orders', requireBuyerAuth, async (req, res) => {
    try {
        const body = req.body || {};
        const title = String(body.title || '').trim();
        const category = String(body.category || '').toUpperCase().trim();
        const quantity = Number(body.quantity);
        const targetDeadline = body.target_deadline || body.targetDeadline;
        const sampleRequired = body.sample_required !== false;

        if (!title || !VALID_CATEGORIES.has(category) || !Number.isInteger(quantity) || quantity <= 0) {
            return res.status(400).json({
                error: 'title, valid category (GARMENTS/FOOD/HANDICRAFTS), and positive integer quantity are required.',
            });
        }

        const engine = await getMatchingEngine();
        const { inferOrderPreferences } = engine;

        const deliveryGeo =
            body.delivery_geo ||
            body.preferences?.delivery_geo ||
            req.buyer.shipping_address || {
                lat: 26.1445,
                lng: 91.7362,
                city: 'Guwahati',
                state: 'Assam',
            };

        const specsInput = body.specifications || null;
        const inferredPrefs = inferOrderPreferences(
            {
                title,
                category,
                quantity,
                target_deadline: targetDeadline,
                sample_required: sampleRequired,
                target_max_unit_price: body.target_max_unit_price ?? null,
            },
            deliveryGeo,
            specsInput
        );
        const effectivePrefs = {
            ...inferredPrefs,
            ...(body.preferences || {}),
            delivery_geo: body.preferences?.delivery_geo || deliveryGeo,
        };

        const targetShgIds = Array.from(
            new Set(
                (Array.isArray(body.targetShgIds) ? body.targetShgIds : [])
                    .map((id) => String(id || '').trim())
                    .filter(Boolean)
            )
        );
        const recsInput = Array.isArray(body.recommendations) ? body.recommendations : [];

        const created = await db.withTransaction(async (client) => {
            const orderCode = await generateUniqueOrderCode(client);

            const orderRes = await client.query(
                `INSERT INTO bulk_orders (
                    order_code, buyer_id, title, category, task_type, quantity,
                    target_deadline, sample_required, buyer_fee_percent, status
                ) VALUES ($1, $2::uuid, $3, $4, $5, $6, COALESCE($7::date, CURRENT_DATE + 14), $8, 5.00, 'OPEN_FOR_MATCH')
                RETURNING *`,
                [
                    orderCode,
                    req.buyerId,
                    title,
                    category,
                    category,
                    quantity,
                    targetDeadline || null,
                    sampleRequired,
                ]
            );
            const order = orderRes.rows[0];

            let specification = null;
            if (specsInput) {
                const mediaUrls = Array.isArray(specsInput.reference_media_urls)
                    ? specsInput.reference_media_urls
                    : [];
                const specRes = await client.query(
                    `INSERT INTO order_specifications (
                        order_id, description, attributes, quality_standards,
                        reference_media_urls, packaging_instructions
                    ) VALUES ($1::uuid, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6)
                    RETURNING *`,
                    [
                        order.id,
                        specsInput.description || null,
                        specsInput.attributes ? JSON.stringify(specsInput.attributes) : null,
                        specsInput.quality_standards ? JSON.stringify(specsInput.quality_standards) : null,
                        JSON.stringify(mediaUrls),
                        specsInput.packaging_instructions || null,
                    ]
                );
                specification = specRes.rows[0];
            }

            const prefRes = await client.query(
                `INSERT INTO order_matching_preferences (
                    order_id, priority_mode, weight_quality, weight_cost, weight_speed, weight_proximity,
                    target_max_unit_price, is_perishable_or_fragile, requires_in_person_sample,
                    required_certifications, location_rule, delivery_geo, max_distance_km,
                    preferred_districts, preferred_states
                ) VALUES (
                    $1::uuid, $2, $3, $4, $5, $6,
                    $7, $8, $9,
                    $10::jsonb, $11, $12::jsonb, $13,
                    $14::jsonb, $15::jsonb
                )
                RETURNING *`,
                [
                    order.id,
                    effectivePrefs.priority_mode || 'BALANCED',
                    round2(effectivePrefs.weight_quality ?? 0.3),
                    round2(effectivePrefs.weight_cost ?? 0.25),
                    round2(effectivePrefs.weight_speed ?? 0.25),
                    round2(effectivePrefs.weight_proximity ?? 0.2),
                    effectivePrefs.target_max_unit_price ?? null,
                    Boolean(effectivePrefs.is_perishable_or_fragile),
                    Boolean(effectivePrefs.requires_in_person_sample),
                    effectivePrefs.required_certifications
                        ? JSON.stringify(effectivePrefs.required_certifications)
                        : null,
                    effectivePrefs.location_rule || 'PREFER_NEARBY',
                    JSON.stringify(effectivePrefs.delivery_geo || deliveryGeo),
                    effectivePrefs.max_distance_km ?? null,
                    JSON.stringify(effectivePrefs.preferred_districts || []),
                    JSON.stringify(effectivePrefs.preferred_states || []),
                ]
            );
            const preferencesRow = prefRes.rows[0];

            const savedRecommendations = [];
            for (let idx = 0; idx < recsInput.length; idx += 1) {
                const rec = recsInput[idx];
                if (!rec?.shg_id) continue;
                const isTarget = targetShgIds.includes(rec.shg_id);
                const recRes = await client.query(
                    `INSERT INTO order_shg_recommendations (
                        order_id, shg_id, rank_position, overall_match_score,
                        distance_km, est_transit_days, match_reasons, buyer_action
                    ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7::jsonb, $8)
                    ON CONFLICT (order_id, shg_id) DO UPDATE SET
                        buyer_action = EXCLUDED.buyer_action
                    RETURNING *`,
                    [
                        order.id,
                        rec.shg_id,
                        Number(rec.rank_position) || idx + 1,
                        round2(rec.overall_match_score || 0),
                        rec.distance_km != null ? round2(rec.distance_km) : null,
                        rec.est_transit_days != null ? Number(rec.est_transit_days) : null,
                        JSON.stringify(rec.match_reasons || {}),
                        isTarget ? 'REQUESTED_QUOTE' : rec.buyer_action || 'SHOWN',
                    ]
                );
                savedRecommendations.push(recRes.rows[0]);
            }

            const quotes = [];
            const notifiedGids = new Set();

            if (targetShgIds.length > 0) {
                const shgsRes = await client.query(
                    `SELECT smp.shg_id, smp.shg_name, smp.block_name, smp.district, smp.state,
                            smp.primary_category, smp.price_tier, smp.estimated_unit_price_band,
                            sg.gid
                     FROM shg_matching_profiles smp
                     LEFT JOIN shg_groups sg ON sg.shg_id = smp.shg_id
                     WHERE smp.shg_id = ANY($1::uuid[])`,
                    [targetShgIds]
                );

                for (const shg of shgsRes.rows) {
                    const fallbackBand =
                        DEFAULT_PRICE_BANDS[shg.primary_category]?.[shg.price_tier] || {
                            min: 140,
                            max: 220,
                        };
                    const band = shg.estimated_unit_price_band || fallbackBand;
                    const estMid = Math.round(((Number(band.min) || 140) + (Number(band.max) || 220)) / 2);
                    const mat = Math.round(estMid * 0.56);
                    const lab = Math.round(estMid * 0.3);
                    const mar = Math.max(1, estMid - mat - lab);

                    const quoteRes = await client.query(
                        `INSERT INTO order_quotes (
                            order_id, shg_id, material_cost_per_unit, labour_cost_per_unit,
                            shg_margin_per_unit, proposed_delivery_date, quote_status, buyer_notes
                        ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::date, 'SENT', $7)
                        RETURNING *`,
                        [
                            order.id,
                            shg.shg_id,
                            mat,
                            lab,
                            mar,
                            order.target_deadline,
                            'Quote requested by Buyer',
                        ]
                    );
                    quotes.push({
                        ...quoteRes.rows[0],
                        shg_name: shg.shg_name,
                        block_name: shg.block_name,
                        district: shg.district,
                        state: shg.state,
                        price_tier: shg.price_tier,
                        gid: shg.gid || null,
                    });

                    await client.query(
                        `INSERT INTO order_shg_recommendations (
                            order_id, shg_id, rank_position, overall_match_score, buyer_action
                        ) VALUES ($1::uuid, $2::uuid, 1, 0, 'REQUESTED_QUOTE')
                        ON CONFLICT (order_id, shg_id) DO UPDATE SET buyer_action = 'REQUESTED_QUOTE'`,
                        [order.id, shg.shg_id]
                    );

                    if (shg.gid) {
                        notifiedGids.add(shg.gid);
                    }
                }
            }

            return {
                order,
                specification,
                preferences: preferencesRow,
                recommendations: savedRecommendations,
                quotes,
                notifiedGids: Array.from(notifiedGids),
            };
        });

        broadcastToBuyer(req.buyerId, 'ORDER_CREATED', {
            orderId: created.order.id,
            orderCode: created.order.order_code,
            status: created.order.status,
        });
        for (const gid of created.notifiedGids) {
            broadcastToGroup(gid, 'BUYER_ORDER_REQUESTED', {
                orderId: created.order.id,
                orderCode: created.order.order_code,
                title: created.order.title,
                quantity: created.order.quantity,
                category: created.order.category,
            });
        }

        return res.status(201).json({
            order: created.order,
            specification: created.specification,
            preferences: created.preferences,
            recommendations: created.recommendations,
            quotes: created.quotes,
        });
    } catch (err) {
        console.error('[Create Buyer Order Error]', err);
        return res.status(500).json({ error: 'Failed to create buyer bulk order.' });
    }
});

// GET /api/buyer/orders
router.get('/orders', requireBuyerAuth, async (req, res) => {
    try {
        const ordersRes = await db.query(
            `SELECT bo.*,
                    smp.shg_name AS assigned_shg_name,
                    smp.block_name AS assigned_shg_block,
                    smp.district AS assigned_shg_district,
                    smp.state AS assigned_shg_state
             FROM bulk_orders bo
             LEFT JOIN shg_matching_profiles smp ON smp.shg_id = bo.assigned_shg_id
             WHERE bo.buyer_id = $1::uuid
             ORDER BY bo.created_at DESC`,
            [req.buyerId]
        );

        const orders = ordersRes.rows;
        if (orders.length === 0) {
            return res.json({ orders: [] });
        }

        const orderIds = orders.map((o) => o.id);

        const [specsRes, prefsRes, quotesRes, samplesRes, escrowRes, deliveriesRes] = await Promise.all([
            db.query('SELECT * FROM order_specifications WHERE order_id = ANY($1::uuid[])', [orderIds]),
            db.query('SELECT * FROM order_matching_preferences WHERE order_id = ANY($1::uuid[])', [orderIds]),
            db.query(
                `SELECT q.*,
                        smp.shg_name, smp.block_name, smp.district, smp.state, smp.price_tier,
                        sg.gid
                 FROM order_quotes q
                 JOIN shg_matching_profiles smp ON smp.shg_id = q.shg_id
                 LEFT JOIN shg_groups sg ON sg.shg_id = q.shg_id
                 WHERE q.order_id = ANY($1::uuid[])
                 ORDER BY q.created_at DESC`,
                [orderIds]
            ),
            db.query(
                `SELECT * FROM order_samples
                 WHERE order_id = ANY($1::uuid[])
                 ORDER BY version_number ASC, created_at ASC`,
                [orderIds]
            ),
            db.query(
                `SELECT * FROM buyer_escrow_transactions
                 WHERE order_id = ANY($1::uuid[])
                 ORDER BY created_at DESC`,
                [orderIds]
            ),
            db.query('SELECT * FROM order_deliveries WHERE order_id = ANY($1::uuid[])', [orderIds]),
        ]);

        const specByOrder = new Map(specsRes.rows.map((r) => [r.order_id, r]));
        const prefByOrder = new Map(prefsRes.rows.map((r) => [r.order_id, r]));
        const deliveryByOrder = new Map(deliveriesRes.rows.map((r) => [r.order_id, r]));

        const groupMany = (rows) => {
            const map = new Map();
            for (const row of rows) {
                if (!map.has(row.order_id)) map.set(row.order_id, []);
                map.get(row.order_id).push(row);
            }
            return map;
        };

        const quotesByOrder = groupMany(quotesRes.rows);
        const samplesByOrder = groupMany(samplesRes.rows);
        const escrowByOrder = groupMany(escrowRes.rows);

        const enrichedOrders = orders.map((o) => ({
            ...o,
            specification: specByOrder.get(o.id) || null,
            preferences: prefByOrder.get(o.id) || null,
            quotes: quotesByOrder.get(o.id) || [],
            samples: samplesByOrder.get(o.id) || [],
            escrow_transactions: escrowByOrder.get(o.id) || [],
            delivery: deliveryByOrder.get(o.id) || null,
        }));

        return res.json({ orders: enrichedOrders });
    } catch (err) {
        console.error('[List Buyer Orders Error]', err);
        return res.status(500).json({ error: 'Failed to load buyer orders.' });
    }
});

// POST /api/buyer/orders/:orderId/quotes/:quoteId/accept
router.post('/orders/:orderId/quotes/:quoteId/accept', requireBuyerAuth, async (req, res) => {
    try {
        const { orderId, quoteId } = req.params;

        const result = await db.withTransaction(async (client) => {
            const buyerRes = await client.query('SELECT * FROM buyers WHERE id = $1::uuid FOR SHARE', [
                req.buyerId,
            ]);
            const buyer = buyerRes.rows[0];
            if (!buyer || buyer.kyc_status !== 'VERIFIED') {
                throw makeError(
                    'Buyer KYC verification (VERIFIED) is required before accepting a quote.',
                    403
                );
            }

            const orderRes = await client.query(
                'SELECT * FROM bulk_orders WHERE id = $1::uuid AND buyer_id = $2::uuid FOR UPDATE',
                [orderId, req.buyerId]
            );
            if (orderRes.rows.length === 0) {
                throw makeError('Order not found.', 404);
            }
            const order = orderRes.rows[0];

            const quoteRes = await client.query(
                `SELECT q.*, sg.gid
                 FROM order_quotes q
                 LEFT JOIN shg_groups sg ON sg.shg_id = q.shg_id
                 WHERE q.id = $1::uuid AND q.order_id = $2::uuid
                 FOR UPDATE OF q`,
                [quoteId, order.id]
            );
            if (quoteRes.rows.length === 0) {
                throw makeError('Quote not found for this order.', 404);
            }
            const quote = quoteRes.rows[0];
            if (quote.quote_status !== 'SENT' && quote.quote_status !== 'REVISED') {
                throw makeError(
                    `Only SENT or REVISED quotes can be accepted (current status: ${quote.quote_status}).`,
                    409
                );
            }

            const agreedUnitPrice = round2(quote.unit_price);
            const orderValue = round2(agreedUnitPrice * order.quantity);
            const feePct = round2(order.buyer_fee_percent || 5.0);
            const buyerFeeAmount = round2(orderValue * (feePct / 100));
            const totalBuyerPayable = round2(orderValue + buyerFeeAmount);
            const nextStatus = order.sample_required ? 'SAMPLE_PENDING' : 'ESCROW_PENDING';

            const acceptedRes = await client.query(
                `UPDATE order_quotes
                 SET quote_status = 'ACCEPTED'
                 WHERE id = $1::uuid
                 RETURNING *`,
                [quote.id]
            );

            await client.query(
                `UPDATE order_quotes
                 SET quote_status = 'EXPIRED'
                 WHERE order_id = $1::uuid AND id <> $2::uuid AND quote_status IN ('SENT', 'REVISED')`,
                [order.id, quote.id]
            );

            const updatedOrderRes = await client.query(
                `UPDATE bulk_orders
                 SET assigned_shg_id = $1::uuid,
                     gid = $2,
                     material_cost = $3,
                     labour_cost = $4,
                     agreed_unit_price = $5,
                     buyer_fee_percent = $6,
                     buyer_fee_amount = $7,
                     total_buyer_payable = $8,
                     status = $9,
                     updated_at = NOW()
                 WHERE id = $10::uuid
                 RETURNING *`,
                [
                    quote.shg_id,
                    quote.gid || null,
                    round2(quote.material_cost_per_unit),
                    round2(quote.labour_cost_per_unit),
                    agreedUnitPrice,
                    feePct,
                    buyerFeeAmount,
                    totalBuyerPayable,
                    nextStatus,
                    order.id,
                ]
            );

            return {
                order: updatedOrderRes.rows[0],
                quote: { ...acceptedRes.rows[0], gid: quote.gid || null },
            };
        });

        broadcastToBuyer(req.buyerId, 'QUOTE_ACCEPTED', {
            orderId: result.order.id,
            orderCode: result.order.order_code,
            quoteId: result.quote.id,
            status: result.order.status,
        });
        if (result.order.gid) {
            broadcastToGroup(result.order.gid, 'QUOTE_ACCEPTED', {
                orderId: result.order.id,
                orderCode: result.order.order_code,
                quoteId: result.quote.id,
                status: result.order.status,
            });
        }

        return res.json(result);
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Accept Quote Error]', err);
        return res.status(500).json({ error: 'Failed to accept quote.' });
    }
});

// POST /api/buyer/orders/:orderId/quotes/:quoteId/reject
router.post('/orders/:orderId/quotes/:quoteId/reject', requireBuyerAuth, async (req, res) => {
    try {
        const { orderId, quoteId } = req.params;
        const { buyer_notes } = req.body || {};

        const result = await db.withTransaction(async (client) => {
            const orderRes = await client.query(
                'SELECT id, order_code FROM bulk_orders WHERE id = $1::uuid AND buyer_id = $2::uuid',
                [orderId, req.buyerId]
            );
            if (orderRes.rows.length === 0) {
                throw makeError('Order not found.', 404);
            }
            const order = orderRes.rows[0];

            const qRes = await client.query(
                `UPDATE order_quotes
                 SET quote_status = 'REJECTED',
                     buyer_notes = COALESCE($1, buyer_notes)
                 WHERE id = $2::uuid AND order_id = $3::uuid AND quote_status IN ('SENT', 'REVISED')
                 RETURNING *`,
                [buyer_notes || null, quoteId, order.id]
            );
            if (qRes.rows.length === 0) {
                throw makeError('Quote not found or cannot be rejected in its current state.', 404);
            }
            const quote = qRes.rows[0];

            const grpRes = await client.query(
                'SELECT gid FROM shg_groups WHERE shg_id = $1::uuid LIMIT 1',
                [quote.shg_id]
            );
            return {
                order,
                quote,
                gid: grpRes.rows[0]?.gid || null,
            };
        });

        broadcastToBuyer(req.buyerId, 'QUOTE_REJECTED', {
            orderId: result.order.id,
            quoteId: result.quote.id,
        });
        if (result.gid) {
            broadcastToGroup(result.gid, 'QUOTE_REJECTED', {
                orderId: result.order.id,
                orderCode: result.order.order_code,
                quoteId: result.quote.id,
            });
        }

        return res.json({ quote: result.quote });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Reject Quote Error]', err);
        return res.status(500).json({ error: 'Failed to reject quote.' });
    }
});

// POST /api/buyer/orders/:orderId/samples/:sampleId/review
router.post('/orders/:orderId/samples/:sampleId/review', requireBuyerAuth, async (req, res) => {
    try {
        const { orderId, sampleId } = req.params;
        const rawDecision = String(req.body?.decision || '').toUpperCase().trim();
        const feedback = req.body?.feedback ? String(req.body.feedback).trim() : null;

        let sampleStatus = null;
        let nextOrderStatus = null;
        if (rawDecision === 'APPROVE' || rawDecision === 'APPROVED') {
            sampleStatus = 'APPROVED';
            nextOrderStatus = 'ESCROW_PENDING';
        } else if (rawDecision === 'REVISION_REQUESTED' || rawDecision === 'REVISION_NEEDED') {
            sampleStatus = 'REVISION_NEEDED';
            nextOrderStatus = 'SAMPLE_PENDING';
        } else if (rawDecision === 'REJECT' || rawDecision === 'REJECTED') {
            sampleStatus = 'REJECTED';
            nextOrderStatus = 'OPEN_FOR_MATCH';
        } else {
            return res.status(400).json({
                error: "decision must be 'APPROVE' or 'REVISION_REQUESTED'.",
            });
        }

        const result = await db.withTransaction(async (client) => {
            const orderRes = await client.query(
                'SELECT * FROM bulk_orders WHERE id = $1::uuid AND buyer_id = $2::uuid FOR UPDATE',
                [orderId, req.buyerId]
            );
            if (orderRes.rows.length === 0) {
                throw makeError('Order not found.', 404);
            }
            const order = orderRes.rows[0];

            const sampleRes = await client.query(
                `UPDATE order_samples
                 SET sample_status = $1,
                     buyer_feedback = COALESCE($2, buyer_feedback),
                     reviewed_at = NOW()
                 WHERE id = $3::uuid AND order_id = $4::uuid
                 RETURNING *`,
                [sampleStatus, feedback, sampleId, order.id]
            );
            if (sampleRes.rows.length === 0) {
                throw makeError('Sample not found for this order.', 404);
            }

            const reopenForMatch = nextOrderStatus === 'OPEN_FOR_MATCH';
            const updatedOrderRes = await client.query(
                `UPDATE bulk_orders
                 SET status = $1,
                     assigned_shg_id = CASE WHEN $2::boolean THEN NULL ELSE assigned_shg_id END,
                     gid = CASE WHEN $2::boolean THEN NULL ELSE gid END,
                     updated_at = NOW()
                 WHERE id = $3::uuid
                 RETURNING *`,
                [nextOrderStatus, reopenForMatch, order.id]
            );

            return {
                sample: sampleRes.rows[0],
                order: updatedOrderRes.rows[0],
                notifyGid: order.gid || null,
            };
        });

        broadcastToBuyer(req.buyerId, 'SAMPLE_REVIEWED', {
            orderId: result.order.id,
            sampleId: result.sample.id,
            sampleStatus: result.sample.sample_status,
            orderStatus: result.order.status,
        });
        if (result.notifyGid) {
            broadcastToGroup(result.notifyGid, 'SAMPLE_REVIEWED', {
                orderId: result.order.id,
                orderCode: result.order.order_code,
                sampleId: result.sample.id,
                sampleStatus: result.sample.sample_status,
                orderStatus: result.order.status,
                feedback: result.sample.buyer_feedback,
            });
        }

        return res.json({ sample: result.sample, order: result.order });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Review Sample Error]', err);
        return res.status(500).json({ error: 'Failed to review sample.' });
    }
});

// POST /api/buyer/orders/:orderId/escrow/fund
router.post('/orders/:orderId/escrow/fund', requireBuyerAuth, async (req, res) => {
    try {
        const { orderId } = req.params;
        const {
            idempotencyKey,
            paymentMethod = 'RAZORPAY_ESCROW_SIM',
            targetStatus = 'IN_PRODUCTION',
        } = req.body || {};

        const cleanKey = String(idempotencyKey || '').trim();
        if (!cleanKey) {
            return res.status(400).json({ error: 'idempotencyKey is required to fund escrow.' });
        }

        const result = await db.withTransaction(async (client) => {
            const buyerRes = await client.query('SELECT * FROM buyers WHERE id = $1::uuid FOR SHARE', [
                req.buyerId,
            ]);
            const buyer = buyerRes.rows[0];
            if (!buyer || buyer.kyc_status !== 'VERIFIED') {
                throw makeError('KYC verification is required before funding escrow.', 403);
            }

            const orderRes = await client.query(
                'SELECT * FROM bulk_orders WHERE id = $1::uuid AND buyer_id = $2::uuid FOR UPDATE',
                [orderId, req.buyerId]
            );
            if (orderRes.rows.length === 0) {
                throw makeError('Order not found.', 404);
            }
            const order = orderRes.rows[0];

            const existingRes = await client.query(
                'SELECT * FROM buyer_escrow_transactions WHERE idempotency_key = $1',
                [cleanKey.slice(0, 100)]
            );
            if (existingRes.rows.length > 0) {
                const existingTx = existingRes.rows[0];
                if (existingTx.order_id !== order.id) {
                    throw makeError('Idempotency key already belongs to a different order.', 409);
                }
                return { escrow: existingTx, order, deduplicated: true };
            }

            if (!order.assigned_shg_id || order.agreed_unit_price == null) {
                throw makeError('Accept an SHG quote before funding escrow.', 400);
            }

            const orderValueAmount = round2(Number(order.agreed_unit_price) * order.quantity);
            const facilitationFeeAmount = round2(
                order.buyer_fee_amount != null
                    ? order.buyer_fee_amount
                    : orderValueAmount * (Number(order.buyer_fee_percent || 5.0) / 100)
            );
            const totalLockedAmount = round2(orderValueAmount + facilitationFeeAmount);
            const partnerEscrowRef = `ESC-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

            const txRes = await client.query(
                `INSERT INTO buyer_escrow_transactions (
                    order_id, buyer_id, idempotency_key, payment_partner, partner_escrow_ref,
                    order_value_amount, facilitation_fee_amount, total_locked_amount,
                    escrow_status, funded_at
                ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, 'FUNDED', NOW())
                RETURNING *`,
                [
                    order.id,
                    req.buyerId,
                    cleanKey.slice(0, 100),
                    String(paymentMethod).slice(0, 50),
                    partnerEscrowRef,
                    orderValueAmount,
                    facilitationFeeAmount,
                    totalLockedAmount,
                ]
            );

            const nextOrderStatus = targetStatus === 'SHG_VOTING' ? 'SHG_VOTING' : 'IN_PRODUCTION';
            const updatedOrderRes = await client.query(
                `UPDATE bulk_orders
                 SET status = $1,
                     raw_material_triggered = TRUE,
                     updated_at = NOW()
                 WHERE id = $2::uuid
                 RETURNING *`,
                [nextOrderStatus, order.id]
            );

            return {
                escrow: txRes.rows[0],
                order: updatedOrderRes.rows[0],
                deduplicated: false,
            };
        });

        if (!result.deduplicated) {
            broadcastToBuyer(req.buyerId, 'ESCROW_FUNDED', {
                orderId: result.order.id,
                orderCode: result.order.order_code,
                escrowId: result.escrow.id,
                escrowStatus: result.escrow.escrow_status,
                status: result.order.status,
            });
            if (result.order.gid) {
                broadcastToGroup(result.order.gid, 'ESCROW_FUNDED', {
                    orderId: result.order.id,
                    orderCode: result.order.order_code,
                    escrowStatus: result.escrow.escrow_status,
                    status: result.order.status,
                });
            }
        }

        return res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        console.error('[Fund Escrow Error]', err);
        return res.status(500).json({ error: 'Failed to fund escrow.' });
    }
});

// POST /api/buyer/orders/:orderId/delivery/confirm
router.post(
    '/orders/:orderId/delivery/confirm',
    requireBuyerAuth,
    handleDeliverySlipUpload,
    async (req, res) => {
        try {
            const { orderId } = req.params;
            const body = req.body || {};

            let slipUrl = body.signed_delivery_slip_url || body.signed_slip_url || null;
            const uploadedFile = extractFirstUploadedFile(req);
            if (uploadedFile && isSupabaseStorageConfigured()) {
                slipUrl = await uploadMediaBuffer({
                    buffer: uploadedFile.buffer,
                    originalname: uploadedFile.originalname,
                    mimetype: uploadedFile.mimetype,
                    folder: 'delivery-slips',
                });
            }

            const rawDecision = String(body.decision || body.action || 'ACCEPTED').toUpperCase().trim();
            let signoffStatus = 'ACCEPTED';
            if (rawDecision === 'PARTIAL_DISPUTE') signoffStatus = 'PARTIAL_DISPUTE';
            else if (rawDecision === 'REJECT' || rawDecision === 'REJECTED') signoffStatus = 'REJECTED';

            const nextOrderStatus = signoffStatus === 'ACCEPTED' ? 'DELIVERED' : 'DISPUTED';
            const nextEscrowStatus = signoffStatus === 'ACCEPTED' ? 'SETTLED' : 'DISPUTED';

            const result = await db.withTransaction(async (client) => {
                const orderRes = await client.query(
                    'SELECT * FROM bulk_orders WHERE id = $1::uuid AND buyer_id = $2::uuid FOR UPDATE',
                    [orderId, req.buyerId]
                );
                if (orderRes.rows.length === 0) {
                    throw makeError('Order not found.', 404);
                }
                const order = orderRes.rows[0];

                const existingDeliveryRes = await client.query(
                    'SELECT * FROM order_deliveries WHERE order_id = $1::uuid FOR UPDATE',
                    [order.id]
                );
                const existingDelivery = existingDeliveryRes.rows[0] || null;
                const acceptedUnits =
                    body.accepted_units != null
                        ? Number(body.accepted_units)
                        : existingDelivery?.dispatched_units || order.quantity;

                const deliveryRes = await client.query(
                    `INSERT INTO order_deliveries (
                        order_id, qc_passed_units, dispatched_units,
                        delivered_at, accepted_units, signed_delivery_slip_url,
                        buyer_signoff_status, buyer_remarks
                    ) VALUES ($1::uuid, $2, $3, NOW(), $4, $5, $6, $7)
                    ON CONFLICT (order_id) DO UPDATE SET
                        delivered_at = COALESCE(order_deliveries.delivered_at, NOW()),
                        accepted_units = EXCLUDED.accepted_units,
                        signed_delivery_slip_url = COALESCE(EXCLUDED.signed_delivery_slip_url, order_deliveries.signed_delivery_slip_url),
                        buyer_signoff_status = EXCLUDED.buyer_signoff_status,
                        buyer_remarks = COALESCE(EXCLUDED.buyer_remarks, order_deliveries.buyer_remarks)
                    RETURNING *`,
                    [
                        order.id,
                        existingDelivery?.qc_passed_units ?? order.quantity,
                        existingDelivery?.dispatched_units ?? order.quantity,
                        acceptedUnits,
                        slipUrl,
                        signoffStatus,
                        body.buyer_remarks || body.remarks || null,
                    ]
                );

                const updatedOrderRes = await client.query(
                    `UPDATE bulk_orders
                     SET status = $1, updated_at = NOW()
                     WHERE id = $2::uuid
                     RETURNING *`,
                    [nextOrderStatus, order.id]
                );

                const markSettled = nextEscrowStatus === 'SETTLED';
                const escrowRes = await client.query(
                    `UPDATE buyer_escrow_transactions
                     SET escrow_status = $1,
                         settled_at = CASE WHEN $2::boolean THEN NOW() ELSE settled_at END
                     WHERE order_id = $3::uuid AND escrow_status IN ('FUNDED', 'RELEASE_TRIGGERED')
                     RETURNING *`,
                    [nextEscrowStatus, markSettled, order.id]
                );

                return {
                    delivery: deliveryRes.rows[0],
                    order: updatedOrderRes.rows[0],
                    escrowTransactions: escrowRes.rows,
                };
            });

            broadcastToBuyer(req.buyerId, 'DELIVERY_CONFIRMED', {
                orderId: result.order.id,
                orderCode: result.order.order_code,
                signoffStatus: result.delivery.buyer_signoff_status,
                status: result.order.status,
            });
            if (result.order.gid) {
                broadcastToGroup(result.order.gid, 'DELIVERY_CONFIRMED', {
                    orderId: result.order.id,
                    orderCode: result.order.order_code,
                    signoffStatus: result.delivery.buyer_signoff_status,
                    status: result.order.status,
                });
            }

            return res.json(result);
        } catch (err) {
            if (err.statusCode) {
                return res.status(err.statusCode).json({ error: err.message });
            }
            console.error('[Confirm Delivery Error]', err);
            return res.status(500).json({ error: 'Failed to confirm delivery.' });
        }
    }
);

module.exports = router;

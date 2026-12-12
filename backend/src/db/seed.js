const path = require('path');
const { pathToFileURL } = require('url');
const bcrypt = require('bcryptjs');
const db = require('../config/db');

const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD || 'SakhiSetu@2026';
const KAMRUP_PROFILES_PATH = path.resolve(
    __dirname,
    '../../../frontend/src/buyer/data/kamrupShgProfiles.js'
);

const FORBIDDEN_PII_KEY_PATTERN = /(bank|ifsc|account_no|account_number|acct|phone|mobile|aadhaar|pan_no|member_name)/i;

function formatShgDisplayName(rawName) {
    if (!rawName) return '';
    return String(rawName)
        .trim()
        .replace(/^(?:Mr\/Ms|M\/S)\s+/i, '')
        .replace(/\bShg\b/gi, 'SHG')
        .replace(/\bClf\b/gi, 'CLF')
        .replace(/\bVo\b/gi, 'VO')
        .replace(/\bAsg\b/gi, 'ASG')
        .replace(/\bAsrlm\b/gi, 'ASRLM');
}

function assertNoSensitiveFields(obj, contextPath = 'shg') {
    if (Array.isArray(obj)) {
        obj.forEach((item, idx) => assertNoSensitiveFields(item, `${contextPath}[${idx}]`));
        return;
    }
    if (obj && typeof obj === 'object') {
        for (const [key, val] of Object.entries(obj)) {
            if (FORBIDDEN_PII_KEY_PATTERN.test(key)) {
                throw new Error(`Refusing to seed sensitive field "${key}" at ${contextPath}`);
            }
            assertNoSensitiveFields(val, `${contextPath}.${key}`);
        }
    }
}

async function loadKamrupProfiles() {
    const mod = await import(pathToFileURL(KAMRUP_PROFILES_PATH).href);
    const profiles = mod.KAMRUP_SHG_PROFILES || [];
    if (!Array.isArray(profiles) || profiles.length === 0) {
        throw new Error(`No Kamrup SHG profiles found at ${KAMRUP_PROFILES_PATH}`);
    }
    return profiles;
}

function selectLinkedDemoShgs(profiles) {
    const rangaparaShg = profiles.find(
        (s) =>
            s.primary_category === 'HANDICRAFTS' &&
            String(s.shg_name || '').toLowerCase().includes('rangapara')
    );
    if (!rangaparaShg) {
        throw new Error('Could not locate Rangapara SHG in kamrupShgProfiles.js');
    }

    const topFoodShg = [...profiles]
        .filter((s) => s.primary_category === 'FOOD' && s.is_active)
        .sort((a, b) => Number(b.avg_quality_score) - Number(a.avg_quality_score))[0];
    if (!topFoodShg) {
        throw new Error('Could not locate an active FOOD SHG in kamrupShgProfiles.js');
    }

    return { rangaparaShg, topFoodShg };
}

function buildSeedData(profiles) {
    const shgProfiles = profiles.map((raw, idx) => {
        assertNoSensitiveFields(raw, `KAMRUP_SHG_PROFILES[${idx}]`);
        return {
            shg_id: raw.shg_id,
            nrlm_shg_code: raw.nrlm_shg_code,
            shg_name: formatShgDisplayName(raw.shg_name),
            block_name: raw.block,
            district: raw.district,
            state: raw.state,
            clf_name: formatShgDisplayName(raw.cluster_federation_name || raw.federation_name || 'Assam NRLM Cluster'),
            cluster_federation_id: raw.cluster_federation_id || null,
            member_count: Number(raw.active_members) || 0,
            primary_category: raw.primary_category,
            specialties: Array.isArray(raw.specialties) ? raw.specialties : [],
            base_geo: raw.base_geo,
            price_tier: raw.price_tier || 'STANDARD',
            estimated_unit_price_band: raw.estimated_unit_price_band || null,
            avg_quality_score: Number(raw.avg_quality_score) || 0,
            defect_rate_pct: Number(raw.defect_rate_pct) || 0,
            on_time_delivery_pct: Number(raw.on_time_delivery_pct) || 0,
            completed_orders_count: Number(raw.completed_orders_count) || 0,
            monthly_unit_capacity: Number(raw.monthly_unit_capacity) || 0,
            current_available_capacity: Number(raw.current_available_capacity) || 0,
            certifications: Array.isArray(raw.certifications) ? raw.certifications : null,
            is_active: raw.is_active !== false,
            updated_at: raw.updated_at || new Date().toISOString(),
        };
    });

    const { rangaparaShg, topFoodShg } = selectLinkedDemoShgs(profiles);

    // Demo Buyers matching frontend/src/buyer/data/mockDatabase.js INITIAL_BUYERS
    const demoBuyers = [
        {
            userId: 'BYR-101',
            buyerId: 'b1000000-0000-4000-8000-000000000003',
            contact_name: 'Ananya Borah',
            phone10: '9864011223',
            phoneE164: '+919864011223',
            email_id: 'ananya.borah@sakhisetu.demo',
            shipping_address: {
                street: '28 GS Road, Dispur',
                city: 'Guwahati',
                district: 'Kamrup',
                state: 'Assam',
                pincode: '781006',
                lat: 26.1445,
                lng: 91.7362,
            },
            billing_address: null,
            kyc_status: 'VERIFIED',
        },
        {
            userId: 'BYR-102',
            buyerId: 'b1000000-0000-4000-8000-000000000001',
            contact_name: 'Meera Deshmukh',
            phone10: '9820144510',
            phoneE164: '+919820144510',
            email_id: 'meera.deshmukh@sakhisetu.demo',
            shipping_address: {
                street: '14 Lotus Chambers, Lower Parel',
                city: 'Mumbai',
                district: 'Mumbai Suburban',
                state: 'Maharashtra',
                pincode: '400013',
                lat: 19.076,
                lng: 72.8777,
            },
            billing_address: null,
            kyc_status: 'VERIFIED',
        },
        {
            userId: 'BYR-103',
            buyerId: 'b1000000-0000-4000-8000-000000000002',
            contact_name: 'Aarav Rathore',
            phone10: '9811077234',
            phoneE164: '+919811077234',
            email_id: 'aarav.rathore@sakhisetu.demo',
            shipping_address: {
                street: '42 Johari Bazaar Road',
                city: 'Jaipur',
                district: 'Jaipur',
                state: 'Rajasthan',
                pincode: '302003',
                lat: 26.9124,
                lng: 75.7873,
            },
            billing_address: {
                street: '42 Johari Bazaar Road',
                city: 'Jaipur',
                district: 'Jaipur',
                state: 'Rajasthan',
                pincode: '302003',
            },
            kyc_status: 'PENDING',
        },
    ];

    const demoGroups = [
        {
            gid: 'SHG-KAMRUP-01',
            shg_id: rangaparaShg.shg_id,
            nrlm_shg_code: rangaparaShg.nrlm_shg_code,
            group_name: formatShgDisplayName(rangaparaShg.shg_name),
            group_work: (rangaparaShg.specialties || ['Terracotta Planters', 'Fragile Clay Lamps']).join(', '),
            category: 'service',
            per_person_daily_wage: 550,
            margin_percent: 20,
            travel_expense: 250,
            initial_payment_percent: 30,
            upi_id: 'rangapara.shg@okaxis',
            happiness_score: 4.88,
            leader: {
                id: 'LDR-101',
                name: 'Minoti Kalita',
                phone_number: '9864100101',
                email_id: 'minoti.kalita@sakhisetu.demo',
                address: `${rangaparaShg.village || 'Rangapara'}, ${rangaparaShg.block} Block, Kamrup, Assam`,
                pincode: '781131',
            },
            sakhis: [
                {
                    id: 'SKH-101',
                    name: 'Bina Das',
                    phone_number: '9864100102',
                    address: 'Rangapara, Rani Block, Kamrup, Assam',
                    pincode: '781131',
                    work: 'Terracotta Planters & Clay Molding',
                    work_duration: '24 hours / week',
                    happiness_score: 4.85,
                },
                {
                    id: 'SKH-102',
                    name: 'Rupa Rabha',
                    phone_number: '9864100103',
                    address: 'Rangapara, Rani Block, Kamrup, Assam',
                    pincode: '781131',
                    work: 'Fragile Clay Lamps & Kiln Finishing',
                    work_duration: '20 hours / week',
                    happiness_score: 4.78,
                },
                {
                    id: 'SKH-103',
                    name: 'Junali Boro',
                    phone_number: '9864100104',
                    address: 'Rangapara, Rani Block, Kamrup, Assam',
                    pincode: '781131',
                    work: 'Artisan Home Decor & Corrugated Packing',
                    work_duration: '18 hours / week',
                    happiness_score: 4.82,
                },
            ],
        },
        {
            gid: 'SHG-KAMRUP-02',
            shg_id: topFoodShg.shg_id,
            nrlm_shg_code: topFoodShg.nrlm_shg_code,
            group_name: formatShgDisplayName(topFoodShg.shg_name),
            group_work: (topFoodShg.specialties || ['Dehydrated Chips', 'Jaggery Snacks']).join(', '),
            category: 'service',
            per_person_daily_wage: 500,
            margin_percent: 18,
            travel_expense: 200,
            initial_payment_percent: 30,
            upi_id: 'dahshin.shg@okaxis',
            happiness_score: 4.92,
            leader: {
                id: 'LDR-201',
                name: 'Farida Begum',
                phone_number: '9864200201',
                email_id: 'farida.begum@sakhisetu.demo',
                address: `${topFoodShg.village || 'Hahsoripathar'}, ${topFoodShg.block} Block, Kamrup, Assam`,
                pincode: '781137',
            },
            sakhis: [
                {
                    id: 'SKH-201',
                    name: 'Anwara Khatun',
                    phone_number: '9864200202',
                    address: `${topFoodShg.village || 'Hahsoripathar'}, ${topFoodShg.block} Block, Kamrup, Assam`,
                    pincode: '781137',
                    work: 'Dehydrated Chips & Roasting',
                    work_duration: '25 hours / week',
                    happiness_score: 4.9,
                },
                {
                    id: 'SKH-202',
                    name: 'Mitali Nath',
                    phone_number: '9864200203',
                    address: `${topFoodShg.village || 'Hahsoripathar'}, ${topFoodShg.block} Block, Kamrup, Assam`,
                    pincode: '781137',
                    work: 'Jaggery Snacks & Millet Prep',
                    work_duration: '22 hours / week',
                    happiness_score: 4.84,
                },
                {
                    id: 'SKH-203',
                    name: 'Purnima Medhi',
                    phone_number: '9864200204',
                    address: `${topFoodShg.village || 'Hahsoripathar'}, ${topFoodShg.block} Block, Kamrup, Assam`,
                    pincode: '781137',
                    work: 'Vacuum-Packed Khakhra & FSSAI Sealing',
                    work_duration: '20 hours / week',
                    happiness_score: 4.88,
                },
            ],
        },
    ];

    return { shgProfiles, demoBuyers, demoGroups };
}

async function seedDatabase(withTx = db.withTransaction) {
    const rawProfiles = await loadKamrupProfiles();
    const { shgProfiles, demoBuyers, demoGroups } = buildSeedData(rawProfiles);
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

    return withTx(async (client) => {
        for (const shg of shgProfiles) {
            await client.query(
                `INSERT INTO shg_matching_profiles (
                    shg_id, nrlm_shg_code, shg_name, block_name, district, state,
                    clf_name, cluster_federation_id, member_count, primary_category,
                    specialties, base_geo, price_tier, estimated_unit_price_band,
                    avg_quality_score, defect_rate_pct, on_time_delivery_pct,
                    completed_orders_count, monthly_unit_capacity, current_available_capacity,
                    certifications, is_active, updated_at
                ) VALUES (
                    $1::uuid, $2, $3, $4, $5, $6,
                    $7, $8::uuid, $9, $10,
                    $11::jsonb, $12::jsonb, $13, $14::jsonb,
                    $15, $16, $17,
                    $18, $19, $20,
                    $21::jsonb, $22, $23::timestamptz
                )
                ON CONFLICT (shg_id) DO UPDATE SET
                    nrlm_shg_code = EXCLUDED.nrlm_shg_code,
                    shg_name = EXCLUDED.shg_name,
                    block_name = EXCLUDED.block_name,
                    district = EXCLUDED.district,
                    state = EXCLUDED.state,
                    clf_name = EXCLUDED.clf_name,
                    cluster_federation_id = EXCLUDED.cluster_federation_id,
                    member_count = EXCLUDED.member_count,
                    primary_category = EXCLUDED.primary_category,
                    specialties = EXCLUDED.specialties,
                    base_geo = EXCLUDED.base_geo,
                    price_tier = EXCLUDED.price_tier,
                    estimated_unit_price_band = EXCLUDED.estimated_unit_price_band,
                    avg_quality_score = EXCLUDED.avg_quality_score,
                    defect_rate_pct = EXCLUDED.defect_rate_pct,
                    on_time_delivery_pct = EXCLUDED.on_time_delivery_pct,
                    completed_orders_count = EXCLUDED.completed_orders_count,
                    monthly_unit_capacity = EXCLUDED.monthly_unit_capacity,
                    current_available_capacity = EXCLUDED.current_available_capacity,
                    certifications = EXCLUDED.certifications,
                    is_active = EXCLUDED.is_active,
                    updated_at = EXCLUDED.updated_at`,
                [
                    shg.shg_id,
                    shg.nrlm_shg_code,
                    shg.shg_name,
                    shg.block_name,
                    shg.district,
                    shg.state,
                    shg.clf_name,
                    shg.cluster_federation_id,
                    shg.member_count,
                    shg.primary_category,
                    JSON.stringify(shg.specialties),
                    JSON.stringify(shg.base_geo),
                    shg.price_tier,
                    shg.estimated_unit_price_band ? JSON.stringify(shg.estimated_unit_price_band) : null,
                    shg.avg_quality_score,
                    shg.defect_rate_pct,
                    shg.on_time_delivery_pct,
                    shg.completed_orders_count,
                    shg.monthly_unit_capacity,
                    shg.current_available_capacity,
                    shg.certifications ? JSON.stringify(shg.certifications) : null,
                    shg.is_active,
                    shg.updated_at,
                ]
            );
        }

        for (const buyer of demoBuyers) {
            const addrText = `${buyer.shipping_address.street}, ${buyer.shipping_address.city}, ${buyer.shipping_address.state}`;
            await client.query(
                `INSERT INTO users (id, role, name, phone_number, email_id, address, pincode, password_hash)
                 VALUES ($1, 'buyer', $2, $3, $4, $5, $6, $7)
                 ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    phone_number = EXCLUDED.phone_number,
                    email_id = EXCLUDED.email_id,
                    address = EXCLUDED.address,
                    pincode = EXCLUDED.pincode,
                    password_hash = EXCLUDED.password_hash`,
                [
                    buyer.userId,
                    buyer.contact_name,
                    buyer.phone10,
                    buyer.email_id,
                    addrText,
                    buyer.shipping_address.pincode,
                    passwordHash,
                ]
            );

            await client.query(
                `INSERT INTO buyers (id, user_id, contact_name, phone, shipping_address, billing_address, kyc_status)
                 VALUES ($1::uuid, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
                 ON CONFLICT (id) DO UPDATE SET
                    user_id = EXCLUDED.user_id,
                    contact_name = EXCLUDED.contact_name,
                    phone = EXCLUDED.phone,
                    shipping_address = EXCLUDED.shipping_address,
                    billing_address = EXCLUDED.billing_address,
                    kyc_status = EXCLUDED.kyc_status,
                    updated_at = NOW()`,
                [
                    buyer.buyerId,
                    buyer.userId,
                    buyer.contact_name,
                    buyer.phoneE164,
                    JSON.stringify(buyer.shipping_address),
                    buyer.billing_address ? JSON.stringify(buyer.billing_address) : null,
                    buyer.kyc_status,
                ]
            );
        }

        for (const grp of demoGroups) {
            await client.query(
                `INSERT INTO users (id, role, name, phone_number, email_id, address, pincode, password_hash)
                 VALUES ($1, 'leader', $2, $3, $4, $5, $6, $7)
                 ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    phone_number = EXCLUDED.phone_number,
                    email_id = EXCLUDED.email_id,
                    address = EXCLUDED.address,
                    pincode = EXCLUDED.pincode,
                    password_hash = EXCLUDED.password_hash`,
                [
                    grp.leader.id,
                    grp.leader.name,
                    grp.leader.phone_number,
                    grp.leader.email_id,
                    grp.leader.address,
                    grp.leader.pincode,
                    passwordHash,
                ]
            );

            await client.query(
                `INSERT INTO shg_groups (
                    gid, shg_id, group_name, group_work, leader_id,
                    category, per_person_daily_wage, margin_percent, travel_expense,
                    initial_payment_percent, upi_id, happiness_score
                 )
                 VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
                 ON CONFLICT (gid) DO UPDATE SET
                    shg_id = EXCLUDED.shg_id,
                    group_name = EXCLUDED.group_name,
                    group_work = EXCLUDED.group_work,
                    leader_id = EXCLUDED.leader_id,
                    per_person_daily_wage = CASE
                        WHEN shg_groups.per_person_daily_wage = 0 THEN EXCLUDED.per_person_daily_wage
                        ELSE shg_groups.per_person_daily_wage
                    END,
                    upi_id = CASE
                        WHEN COALESCE(shg_groups.upi_id, '') = '' THEN EXCLUDED.upi_id
                        ELSE shg_groups.upi_id
                    END`,
                [
                    grp.gid,
                    grp.shg_id,
                    grp.group_name,
                    grp.group_work,
                    grp.leader.id,
                    grp.category || 'service',
                    grp.per_person_daily_wage ?? 500,
                    grp.margin_percent ?? 20,
                    grp.travel_expense ?? 200,
                    grp.initial_payment_percent ?? 30,
                    grp.upi_id || '',
                    grp.happiness_score ?? 4.85,
                ]
            );

            for (const sakhi of grp.sakhis) {
                await client.query(
                    `INSERT INTO users (id, role, name, phone_number, address, pincode, password_hash)
                     VALUES ($1, 'sakhi', $2, $3, $4, $5, $6)
                     ON CONFLICT (id) DO UPDATE SET
                        name = EXCLUDED.name,
                        phone_number = EXCLUDED.phone_number,
                        address = EXCLUDED.address,
                        pincode = EXCLUDED.pincode,
                        password_hash = EXCLUDED.password_hash`,
                    [
                        sakhi.id,
                        sakhi.name,
                        sakhi.phone_number,
                        sakhi.address,
                        sakhi.pincode,
                        passwordHash,
                    ]
                );

                await client.query(
                    `INSERT INTO sakhi_profiles (user_id, gid, work, work_duration, happiness_score)
                     VALUES ($1, $2, $3, $4, $5)
                     ON CONFLICT (user_id) DO UPDATE SET
                        gid = EXCLUDED.gid,
                        work = EXCLUDED.work,
                        work_duration = EXCLUDED.work_duration,
                        happiness_score = EXCLUDED.happiness_score`,
                    [sakhi.id, grp.gid, sakhi.work, sakhi.work_duration, sakhi.happiness_score]
                );

                await client.query(
                    `INSERT INTO sakhi_current_status (user_id, gid)
                     VALUES ($1, $2)
                     ON CONFLICT (user_id) DO UPDATE SET
                        gid = EXCLUDED.gid`,
                    [sakhi.id, grp.gid]
                );
            }
        }

        return {
            shgCount: shgProfiles.length,
            buyerCount: demoBuyers.length,
            groupCount: demoGroups.length,
            groups: demoGroups.map((g) => ({
                gid: g.gid,
                shg_id: g.shg_id,
                nrlm_shg_code: g.nrlm_shg_code,
                group_name: g.group_name,
                leader_id: g.leader.id,
                sakhi_ids: g.sakhis.map((s) => s.id),
            })),
        };
    });
}

if (require.main === module) {
    seedDatabase()
        .then(async (summary) => {
            console.log(
                `Seeded ${summary.shgCount} Kamrup SHGs, ${summary.buyerCount} Buyers, and ${summary.groupCount} Leader/Sakhi demo groups.`
            );
            console.log('Demo Groups:', JSON.stringify(summary.groups, null, 2));
            console.log(`Demo Password for all seeded users: ${DEMO_PASSWORD}`);
            await db.pool.end();
            process.exit(0);
        })
        .catch(async (err) => {
            console.error('[Seed Error]', err.message);
            try {
                await db.pool.end();
            } catch {
                // Ignore pool shutdown error
            }
            process.exit(1);
        });
}

module.exports = {
    DEMO_PASSWORD,
    formatShgDisplayName,
    assertNoSensitiveFields,
    loadKamrupProfiles,
    selectLinkedDemoShgs,
    buildSeedData,
    seedDatabase,
};

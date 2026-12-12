-- SakhiSetu Unified PostgreSQL 15+ Schema (Single Source of Truth)
-- Combines Buyer v2 B2B Sourcing & Escrow with Supply-Side Leader/Sakhi ACID Ledger
-- Compatible with standard PostgreSQL 15+ without requiring PostGIS (geo stored as JSONB)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. CORE IDENTITY & SHG LINKING
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(32) PRIMARY KEY,
    role VARCHAR(16) NOT NULL CHECK (role IN ('sakhi', 'leader', 'buyer', 'seller')),
    name VARCHAR(150) NOT NULL,
    phone_number VARCHAR(20) UNIQUE NOT NULL,
    email_id VARCHAR(150),
    address TEXT NOT NULL,
    pincode VARCHAR(10) NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS buyers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR(32) UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    contact_name VARCHAR(150) NOT NULL,
    phone VARCHAR(20) UNIQUE NOT NULL,
    shipping_address JSONB NOT NULL,
    billing_address JSONB,
    kyc_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (
        kyc_status IN ('PENDING', 'VERIFIED', 'REJECTED')
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Privacy-Safe SHG Matching Index: zero banking, IFSC, or member phone columns
CREATE TABLE IF NOT EXISTS shg_matching_profiles (
    shg_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nrlm_shg_code VARCHAR(32) UNIQUE NOT NULL,
    shg_name VARCHAR(200) NOT NULL,
    block_name VARCHAR(100) NOT NULL,
    district VARCHAR(100) NOT NULL,
    state VARCHAR(100) NOT NULL,
    clf_name VARCHAR(180),
    cluster_federation_id UUID,
    member_count INTEGER NOT NULL DEFAULT 0,
    primary_category VARCHAR(30) NOT NULL CHECK (
        primary_category IN ('GARMENTS', 'FOOD', 'HANDICRAFTS')
    ),
    specialties JSONB NOT NULL DEFAULT '[]'::jsonb,
    base_geo JSONB NOT NULL, -- { "lat": 26.0278, "lng": 91.61405 }
    price_tier VARCHAR(20) NOT NULL DEFAULT 'STANDARD' CHECK (
        price_tier IN ('ECONOMY', 'STANDARD', 'PREMIUM')
    ),
    estimated_unit_price_band JSONB, -- { "min": 130, "max": 210 }
    avg_quality_score NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    defect_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    on_time_delivery_pct NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    completed_orders_count INTEGER NOT NULL DEFAULT 0,
    monthly_unit_capacity INTEGER NOT NULL DEFAULT 0,
    current_available_capacity INTEGER NOT NULL DEFAULT 0,
    certifications JSONB,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shg_groups (
    gid VARCHAR(32) PRIMARY KEY,
    shg_id UUID UNIQUE REFERENCES shg_matching_profiles(shg_id) ON DELETE SET NULL,
    group_name VARCHAR(180) NOT NULL,
    group_work TEXT NOT NULL,
    leader_id VARCHAR(32) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    category VARCHAR(24) NOT NULL DEFAULT 'service',
    cover_image_url TEXT DEFAULT '',
    per_person_daily_wage NUMERIC(10, 2) NOT NULL DEFAULT 0,
    margin_percent NUMERIC(5, 2) NOT NULL DEFAULT 20.00,
    travel_expense NUMERIC(10, 2) NOT NULL DEFAULT 0,
    initial_payment_percent INTEGER NOT NULL DEFAULT 30,
    upi_id VARCHAR(120) DEFAULT '',
    upi_qr_url TEXT DEFAULT '',
    happiness_score NUMERIC(3, 2) NOT NULL DEFAULT 5.00,
    total_ratings INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sakhi_profiles (
    user_id VARCHAR(32) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    gid VARCHAR(32) NOT NULL REFERENCES shg_groups(gid) ON DELETE CASCADE,
    work TEXT NOT NULL,
    work_duration VARCHAR(64) NOT NULL,
    happiness_score NUMERIC(3, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS seller_profiles (
    user_id VARCHAR(32) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    materials_type VARCHAR(16) NOT NULL CHECK (materials_type IN ('excel', 'gsheet')),
    materials_source TEXT NOT NULL,
    rating NUMERIC(3, 2) NOT NULL DEFAULT 0
);

-- ============================================================================
-- 2. UNIFIED ORDER CONTRACT HUB (Replaces Legacy Supply-Side orders Table)
-- ============================================================================

CREATE TABLE IF NOT EXISTS bulk_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_code VARCHAR(30) UNIQUE NOT NULL,
    buyer_id UUID REFERENCES buyers(id) ON DELETE SET NULL,
    assigned_shg_id UUID REFERENCES shg_matching_profiles(shg_id) ON DELETE SET NULL,
    gid VARCHAR(32) REFERENCES shg_groups(gid) ON DELETE SET NULL,
    order_type VARCHAR(24) NOT NULL DEFAULT 'bulk_rfq',
    title VARCHAR(200) NOT NULL,
    category VARCHAR(30) NOT NULL DEFAULT 'GARMENTS' CONSTRAINT bulk_orders_category_check CHECK (
        category IN ('GARMENTS', 'FOOD', 'HANDICRAFTS', 'service', 'product')
    ),
    task_type VARCHAR(120),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    booked_dates JSONB NOT NULL DEFAULT '[]'::jsonb,
    workers_booked INTEGER NOT NULL DEFAULT 1,
    target_deadline DATE NOT NULL DEFAULT (CURRENT_DATE + 14),
    sample_required BOOLEAN NOT NULL DEFAULT TRUE,

    -- True-cost & locked pricing snapshot (Bulk RFQ + Service Booking)
    material_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
    labour_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
    margin_percent NUMERIC(5, 2) NOT NULL DEFAULT 20.00,
    unit_quote NUMERIC(10, 2) NOT NULL DEFAULT 0,
    total_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    agreed_unit_price NUMERIC(12, 2),
    buyer_fee_percent NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
    buyer_fee_amount NUMERIC(12, 2),
    total_buyer_payable NUMERIC(12, 2),
    initial_payment_percent INTEGER NOT NULL DEFAULT 30,
    initial_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    amount_paid NUMERIC(12, 2) NOT NULL DEFAULT 0,
    remaining_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    initial_payment_status VARCHAR(24) NOT NULL DEFAULT 'locked',
    initial_payment_utr VARCHAR(120),
    final_payment_status VARCHAR(24) NOT NULL DEFAULT 'locked',
    final_payment_utr VARCHAR(120),
    delivery_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    buyer_rating NUMERIC(3, 2),
    notes TEXT DEFAULT '',
    idempotency_key VARCHAR(128),

    status VARCHAR(32) NOT NULL DEFAULT 'OPEN_FOR_MATCH' CONSTRAINT bulk_orders_status_check CHECK (
        status IN (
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
            'pending_leader_review',
            'voting_in_progress',
            'awaiting_initial_payment',
            'initial_payment_submitted',
            'in_production',
            'awaiting_final_payment',
            'final_payment_submitted',
            'distributing_payouts',
            'settled'
        )
    ),
    qc_passed BOOLEAN NOT NULL DEFAULT FALSE,
    qc_checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
    raw_material_triggered BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. BUYER-SIDE V2 RELATIONAL TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS order_specifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL UNIQUE REFERENCES bulk_orders(id) ON DELETE CASCADE,
    description TEXT,
    attributes JSONB,
    quality_standards JSONB,
    reference_media_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
    packaging_instructions TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_matching_preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL UNIQUE REFERENCES bulk_orders(id) ON DELETE CASCADE,
    priority_mode VARCHAR(25) NOT NULL DEFAULT 'BALANCED' CHECK (
        priority_mode IN (
            'COST_OPTIMIZED',
            'QUALITY_FIRST',
            'URGENT_DEADLINE',
            'HIGH_VOLUME_SCALE',
            'LOCAL_OR_ORIGIN',
            'BALANCED'
        )
    ),
    weight_quality NUMERIC(3, 2) NOT NULL DEFAULT 0.30,
    weight_cost NUMERIC(3, 2) NOT NULL DEFAULT 0.25,
    weight_speed NUMERIC(3, 2) NOT NULL DEFAULT 0.25,
    weight_proximity NUMERIC(3, 2) NOT NULL DEFAULT 0.20,
    target_max_unit_price NUMERIC(12, 2),
    is_perishable_or_fragile BOOLEAN NOT NULL DEFAULT FALSE,
    requires_in_person_sample BOOLEAN NOT NULL DEFAULT FALSE,
    required_certifications JSONB,
    location_rule VARCHAR(20) NOT NULL DEFAULT 'PREFER_NEARBY' CHECK (
        location_rule IN ('STRICT_RADIUS', 'PREFER_NEARBY', 'TARGET_REGION', 'ANYWHERE')
    ),
    delivery_geo JSONB, -- { "lat": 26.1445, "lng": 91.7362 }
    max_distance_km INTEGER,
    preferred_districts JSONB NOT NULL DEFAULT '[]'::jsonb,
    preferred_states JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_shg_recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES bulk_orders(id) ON DELETE CASCADE,
    shg_id UUID NOT NULL REFERENCES shg_matching_profiles(shg_id) ON DELETE CASCADE,
    rank_position INTEGER NOT NULL,
    overall_match_score NUMERIC(5, 2) NOT NULL,
    distance_km NUMERIC(8, 2),
    est_transit_days INTEGER,
    match_reasons JSONB NOT NULL DEFAULT '{}'::jsonb,
    buyer_action VARCHAR(25) NOT NULL DEFAULT 'SHOWN' CHECK (
        buyer_action IN ('SHOWN', 'REQUESTED_QUOTE', 'SHORTLISTED', 'DISMISSED')
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (order_id, shg_id)
);

CREATE TABLE IF NOT EXISTS order_quotes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES bulk_orders(id) ON DELETE CASCADE,
    shg_id UUID NOT NULL REFERENCES shg_matching_profiles(shg_id) ON DELETE CASCADE,
    material_cost_per_unit NUMERIC(12, 2) NOT NULL,
    labour_cost_per_unit NUMERIC(12, 2) NOT NULL,
    shg_margin_per_unit NUMERIC(12, 2) NOT NULL,
    unit_price NUMERIC(12, 2) GENERATED ALWAYS AS (
        material_cost_per_unit + labour_cost_per_unit + shg_margin_per_unit
    ) STORED,
    proposed_delivery_date DATE NOT NULL,
    quote_status VARCHAR(20) NOT NULL DEFAULT 'SENT' CHECK (
        quote_status IN ('SENT', 'ACCEPTED', 'REJECTED', 'REVISED', 'EXPIRED')
    ),
    buyer_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_samples (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES bulk_orders(id) ON DELETE CASCADE,
    shg_id UUID NOT NULL REFERENCES shg_matching_profiles(shg_id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL DEFAULT 1,
    sample_media_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
    courier_tracking_id VARCHAR(100),
    sample_status VARCHAR(25) NOT NULL DEFAULT 'REQUESTED' CHECK (
        sample_status IN ('REQUESTED', 'DISPATCHED', 'APPROVED', 'REVISION_NEEDED', 'REJECTED')
    ),
    buyer_feedback TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (order_id, shg_id, version_number)
);

CREATE TABLE IF NOT EXISTS buyer_escrow_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES bulk_orders(id) ON DELETE RESTRICT,
    buyer_id UUID NOT NULL REFERENCES buyers(id) ON DELETE RESTRICT,
    idempotency_key VARCHAR(100) UNIQUE NOT NULL,
    payment_partner VARCHAR(50) NOT NULL,
    partner_escrow_ref VARCHAR(120) UNIQUE,
    order_value_amount NUMERIC(12, 2) NOT NULL,
    facilitation_fee_amount NUMERIC(12, 2) NOT NULL,
    total_locked_amount NUMERIC(12, 2) NOT NULL,
    escrow_status VARCHAR(25) NOT NULL DEFAULT 'INITIATED' CHECK (
        escrow_status IN ('INITIATED', 'FUNDED', 'RELEASE_TRIGGERED', 'SETTLED', 'REFUNDED', 'DISPUTED')
    ),
    funded_at TIMESTAMPTZ,
    settled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL UNIQUE REFERENCES bulk_orders(id) ON DELETE CASCADE,
    qc_report_id UUID,
    qc_passed_units INTEGER NOT NULL DEFAULT 0,
    dispatched_units INTEGER NOT NULL DEFAULT 0,
    logistics_partner VARCHAR(100),
    tracking_number VARCHAR(100),
    dispatched_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    accepted_units INTEGER,
    signed_delivery_slip_url TEXT,
    buyer_signoff_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (
        buyer_signoff_status IN ('PENDING', 'ACCEPTED', 'PARTIAL_DISPUTE', 'REJECTED')
    ),
    buyer_remarks TEXT
);

-- ============================================================================
-- 4. SUPPLY-SIDE WORK, DEMOCRATIC GOVERNANCE & ACID LEDGER TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS sakhi_current_status (
    user_id VARCHAR(32) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    gid VARCHAR(32) NOT NULL REFERENCES shg_groups(gid) ON DELETE CASCADE,
    current_task_id UUID REFERENCES bulk_orders(id) ON DELETE SET NULL,
    order_code VARCHAR(30),
    assigned_units INT NOT NULL DEFAULT 0,
    completed_units INT NOT NULL DEFAULT 0,
    percent_completed NUMERIC(5, 2) NOT NULL DEFAULT 0,
    sharing BOOLEAN NOT NULL DEFAULT FALSE,
    remaining_duration VARCHAR(64) DEFAULT '—',
    last_update_channel VARCHAR(20) NOT NULL DEFAULT 'App',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS work_sharing (
    share_id SERIAL PRIMARY KEY,
    gid VARCHAR(32) NOT NULL REFERENCES shg_groups(gid) ON DELETE CASCADE,
    from_id VARCHAR(32) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    to_id VARCHAR(32) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    shared_task_id UUID NOT NULL REFERENCES bulk_orders(id) ON DELETE RESTRICT,
    order_code VARCHAR(30),
    amount_of_work_shared INT NOT NULL CHECK (amount_of_work_shared > 0),
    money_value_of_share NUMERIC(10, 2) NOT NULL CHECK (money_value_of_share >= 0),
    percent_task_completed NUMERIC(5, 2) NOT NULL DEFAULT 0,
    idempotency_key VARCHAR(64) UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS votes (
    vote_id VARCHAR(24) PRIMARY KEY,
    gid VARCHAR(32) NOT NULL REFERENCES shg_groups(gid) ON DELETE CASCADE,
    order_id UUID REFERENCES bulk_orders(id) ON DELETE SET NULL,
    order_code VARCHAR(30),
    vote_type VARCHAR(24) NOT NULL CHECK (vote_type IN ('order_accept', 'payout_release')),
    question TEXT NOT NULL,
    language VARCHAR(24) NOT NULL DEFAULT 'en',
    status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'passed', 'rejected', 'closed')),
    created_by VARCHAR(32) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vote_responses (
    vote_id VARCHAR(24) NOT NULL REFERENCES votes(vote_id) ON DELETE CASCADE,
    user_id VARCHAR(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    choice VARCHAR(8) CHECK (choice IN ('YES', 'NO')),
    channel VARCHAR(12) NOT NULL DEFAULT 'App' CHECK (channel IN ('App', 'IVR')),
    call_status VARCHAR(32) NOT NULL DEFAULT 'answered',
    voted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (vote_id, user_id)
);

CREATE TABLE IF NOT EXISTS sakhi_history (
    history_id SERIAL PRIMARY KEY,
    user_id VARCHAR(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    gid VARCHAR(32) NOT NULL REFERENCES shg_groups(gid) ON DELETE CASCADE,
    task_id UUID NOT NULL REFERENCES bulk_orders(id) ON DELETE CASCADE,
    order_code VARCHAR(30),
    task_type VARCHAR(120) NOT NULL,
    happiness_score NUMERIC(3, 2) NOT NULL DEFAULT 0,
    time_taken VARCHAR(64) DEFAULT '—',
    money_earned NUMERIC(10, 2) NOT NULL DEFAULT 0,
    payment_status VARCHAR(24) NOT NULL DEFAULT 'pending',
    vote VARCHAR(16) DEFAULT '—',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, task_id)
);

CREATE TABLE IF NOT EXISTS payout_batches (
    batch_id VARCHAR(24) PRIMARY KEY,
    gid VARCHAR(32) NOT NULL REFERENCES shg_groups(gid) ON DELETE CASCADE,
    order_id UUID REFERENCES bulk_orders(id) ON DELETE SET NULL,
    order_code VARCHAR(30),
    split_policy VARCHAR(20) NOT NULL CHECK (split_policy IN ('piece_rate', 'equal')),
    total_pool NUMERIC(12, 2) NOT NULL DEFAULT 0,
    vote_id VARCHAR(24) REFERENCES votes(vote_id) ON DELETE SET NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'voting', 'released')),
    idempotency_key VARCHAR(64) UNIQUE NOT NULL,
    created_by VARCHAR(32) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    released_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS ledger_transactions (
    tx_id SERIAL PRIMARY KEY,
    batch_id VARCHAR(24) NOT NULL REFERENCES payout_batches(batch_id) ON DELETE CASCADE,
    gid VARCHAR(32) NOT NULL REFERENCES shg_groups(gid) ON DELETE CASCADE,
    order_id UUID REFERENCES bulk_orders(id) ON DELETE SET NULL,
    user_id VARCHAR(32) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    gross_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    shared_out_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
    shared_in_credit NUMERIC(12, 2) NOT NULL DEFAULT 0,
    net_payable NUMERIC(12, 2) NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'pending',
    disbursement_status VARCHAR(24) NOT NULL DEFAULT 'pending' CHECK (disbursement_status IN ('pending', 'sent_by_leader', 'received_by_sakhi')),
    sent_at TIMESTAMPTZ,
    received_at TIMESTAMPTZ,
    idempotency_key VARCHAR(64) UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS spoken_minutes (
    minute_id SERIAL PRIMARY KEY,
    gid VARCHAR(32) NOT NULL REFERENCES shg_groups(gid) ON DELETE CASCADE,
    transcript TEXT NOT NULL,
    language VARCHAR(24) NOT NULL DEFAULT 'Hindi',
    discard_raw_audio BOOLEAN NOT NULL DEFAULT TRUE,
    created_by VARCHAR(32) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS broadcast_messages (
    broadcast_id SERIAL PRIMARY KEY,
    gid VARCHAR(32) NOT NULL REFERENCES shg_groups(gid) ON DELETE CASCADE,
    title VARCHAR(120) NOT NULL,
    message TEXT NOT NULL,
    channel VARCHAR(48) NOT NULL DEFAULT 'SMS + Voice',
    target_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_by VARCHAR(32) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. INDEXES FOR SPATIAL/MATCHING, ORDER PIPELINE & LEDGER QUERIES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_buyers_user_id ON buyers(user_id);
CREATE INDEX IF NOT EXISTS idx_shg_profiles_cat_active ON shg_matching_profiles(primary_category, is_active);
CREATE INDEX IF NOT EXISTS idx_shg_profiles_district_state ON shg_matching_profiles(district, state);
CREATE INDEX IF NOT EXISTS idx_shg_groups_shg_id ON shg_groups(shg_id);
CREATE INDEX IF NOT EXISTS idx_sakhi_profiles_gid ON sakhi_profiles(gid);

CREATE INDEX IF NOT EXISTS idx_bulk_orders_buyer_id ON bulk_orders(buyer_id);
CREATE INDEX IF NOT EXISTS idx_bulk_orders_assigned_shg_id ON bulk_orders(assigned_shg_id);
CREATE INDEX IF NOT EXISTS idx_bulk_orders_gid ON bulk_orders(gid);
CREATE INDEX IF NOT EXISTS idx_bulk_orders_status ON bulk_orders(status);

CREATE INDEX IF NOT EXISTS idx_order_shg_recs_order_id ON order_shg_recommendations(order_id);
CREATE INDEX IF NOT EXISTS idx_order_quotes_order_id ON order_quotes(order_id);
CREATE INDEX IF NOT EXISTS idx_order_samples_order_id ON order_samples(order_id);
CREATE INDEX IF NOT EXISTS idx_buyer_escrow_order_id ON buyer_escrow_transactions(order_id);

CREATE INDEX IF NOT EXISTS idx_sakhi_status_gid_task ON sakhi_current_status(gid, current_task_id);
CREATE INDEX IF NOT EXISTS idx_work_sharing_gid_task ON work_sharing(gid, shared_task_id);
CREATE INDEX IF NOT EXISTS idx_votes_gid_order ON votes(gid, order_id);
CREATE INDEX IF NOT EXISTS idx_sakhi_history_user_task ON sakhi_history(user_id, task_id);
CREATE INDEX IF NOT EXISTS idx_payout_batches_gid_order ON payout_batches(gid, order_id);
CREATE INDEX IF NOT EXISTS idx_ledger_tx_batch_user ON ledger_transactions(batch_id, user_id);
CREATE INDEX IF NOT EXISTS idx_ledger_tx_user_id ON ledger_transactions(user_id);

-- Idempotent upgrades for live databases initialized prior to voice/IVR & disbursement tracking
ALTER TABLE vote_responses
    ALTER COLUMN choice DROP NOT NULL;

ALTER TABLE ledger_transactions
    ADD COLUMN IF NOT EXISTS disbursement_status VARCHAR(24) NOT NULL DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS shg_unavailable_dates (
    id SERIAL PRIMARY KEY,
    gid VARCHAR(32) NOT NULL REFERENCES shg_groups(gid) ON DELETE CASCADE,
    unavailable_date DATE NOT NULL,
    reason VARCHAR(32) NOT NULL DEFAULT 'leader_blocked',
    order_id UUID REFERENCES bulk_orders(id) ON DELETE SET NULL,
    order_code VARCHAR(30),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (gid, unavailable_date)
);

CREATE INDEX IF NOT EXISTS idx_shg_unavailable_dates_gid ON shg_unavailable_dates(gid);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ledger_tx_disbursement_status_check'
    ) THEN
        ALTER TABLE ledger_transactions
            ADD CONSTRAINT ledger_tx_disbursement_status_check
            CHECK (disbursement_status IN ('pending', 'sent_by_leader', 'received_by_sakhi'));
    END IF;
END $$;

-- Idempotent upgrades for existing databases upgrading from Buyer v2 to Direct Service Marketplace
ALTER TABLE shg_groups
    ADD COLUMN IF NOT EXISTS category VARCHAR(24) NOT NULL DEFAULT 'service',
    ADD COLUMN IF NOT EXISTS cover_image_url TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS per_person_daily_wage NUMERIC(10, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS margin_percent NUMERIC(5, 2) NOT NULL DEFAULT 20.00,
    ADD COLUMN IF NOT EXISTS travel_expense NUMERIC(10, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS initial_payment_percent INTEGER NOT NULL DEFAULT 30,
    ADD COLUMN IF NOT EXISTS upi_id VARCHAR(120) DEFAULT '',
    ADD COLUMN IF NOT EXISTS upi_qr_url TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS happiness_score NUMERIC(3, 2) NOT NULL DEFAULT 5.00,
    ADD COLUMN IF NOT EXISTS total_ratings INTEGER NOT NULL DEFAULT 0;

ALTER TABLE bulk_orders
    ADD COLUMN IF NOT EXISTS order_type VARCHAR(24) NOT NULL DEFAULT 'bulk_rfq',
    ADD COLUMN IF NOT EXISTS booked_dates JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS workers_booked INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS unit_quote NUMERIC(10, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS initial_payment_percent INTEGER NOT NULL DEFAULT 30,
    ADD COLUMN IF NOT EXISTS initial_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS remaining_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS initial_payment_status VARCHAR(24) NOT NULL DEFAULT 'locked',
    ADD COLUMN IF NOT EXISTS initial_payment_utr VARCHAR(120),
    ADD COLUMN IF NOT EXISTS final_payment_status VARCHAR(24) NOT NULL DEFAULT 'locked',
    ADD COLUMN IF NOT EXISTS final_payment_utr VARCHAR(120),
    ADD COLUMN IF NOT EXISTS delivery_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS buyer_rating NUMERIC(3, 2),
    ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128);

CREATE UNIQUE INDEX IF NOT EXISTS idx_bulk_orders_idempotency_key
    ON bulk_orders(idempotency_key) WHERE idempotency_key IS NOT NULL;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bulk_orders_status_check') THEN
        ALTER TABLE bulk_orders DROP CONSTRAINT bulk_orders_status_check;
    END IF;
    ALTER TABLE bulk_orders
        ADD CONSTRAINT bulk_orders_status_check CHECK (
            status IN (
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
                'pending_leader_review',
                'voting_in_progress',
                'awaiting_initial_payment',
                'initial_payment_submitted',
                'in_production',
                'awaiting_final_payment',
                'final_payment_submitted',
                'distributing_payouts',
                'settled'
            )
        );

    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bulk_orders_category_check') THEN
        ALTER TABLE bulk_orders DROP CONSTRAINT bulk_orders_category_check;
    END IF;
    ALTER TABLE bulk_orders
        ADD CONSTRAINT bulk_orders_category_check CHECK (
            category IN ('GARMENTS', 'FOOD', 'HANDICRAFTS', 'service', 'product')
        );
END $$;

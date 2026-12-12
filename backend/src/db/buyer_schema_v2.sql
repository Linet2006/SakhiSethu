-- SakhiSetu Technical Specification • Version 2
-- Buyer-Side Database Schema (PostgreSQL 15+ with PostGIS)

CREATE EXTENSION IF NOT EXISTS pgcrypto; -- UUID generation via gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS postgis;  -- Spatial GEOGRAPHY points & ST_DWithin km filters

-- Table 1: buyers (Lean Profile — Auth, Delivery & KYC Status)
CREATE TABLE buyers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_name VARCHAR(150) NOT NULL,
    phone VARCHAR(15) UNIQUE NOT NULL, -- OTP login & verification
    shipping_address JSONB NOT NULL,   -- {street, city, district, state, pincode}
    billing_address JSONB,             -- Optional
    kyc_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (
        kyc_status IN ('PENDING', 'VERIFIED', 'REJECTED')
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 2: shg_matching_profiles (AI Filtering & Ranking Index)
CREATE TABLE shg_matching_profiles (
    shg_id UUID PRIMARY KEY, -- Mirrors shg_groups(id)
    primary_category VARCHAR(30) NOT NULL CHECK (
        primary_category IN ('GARMENTS', 'FOOD', 'HANDICRAFTS')
    ),
    specialties TEXT[] DEFAULT '{}',
    base_geo GEOGRAPHY(Point, 4326) NOT NULL,
    district VARCHAR(100) NOT NULL,
    state VARCHAR(100) NOT NULL,
    cluster_federation_id UUID,
    price_tier VARCHAR(20) NOT NULL DEFAULT 'STANDARD' CHECK (
        price_tier IN ('ECONOMY', 'STANDARD', 'PREMIUM')
    ),
    avg_quality_score NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    defect_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    on_time_delivery_pct NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    completed_orders_count INTEGER NOT NULL DEFAULT 0,
    monthly_unit_capacity INTEGER NOT NULL DEFAULT 0,
    current_available_capacity INTEGER NOT NULL DEFAULT 0,
    certifications TEXT[], -- Optional (NULL if none)
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_shg_profiles_geo ON shg_matching_profiles USING GIST (base_geo);

-- Table 3: bulk_orders (Core Buyer-to-SHG Contract Hub)
CREATE TABLE bulk_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_code VARCHAR(30) UNIQUE NOT NULL, -- Human-readable ID, e.g., 'ORD-104'
    buyer_id UUID NOT NULL REFERENCES buyers(id),
    assigned_shg_id UUID REFERENCES shg_matching_profiles(shg_id),
    title VARCHAR(200) NOT NULL,
    category VARCHAR(30) NOT NULL CHECK (
        category IN ('GARMENTS', 'FOOD', 'HANDICRAFTS')
    ),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    target_deadline DATE NOT NULL,
    sample_required BOOLEAN NOT NULL DEFAULT TRUE,

    -- Locked pricing snapshot after quote acceptance
    agreed_unit_price NUMERIC(12, 2),
    buyer_fee_percent NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
    buyer_fee_amount NUMERIC(12, 2),
    total_buyer_payable NUMERIC(12, 2),

    status VARCHAR(30) NOT NULL DEFAULT 'DRAFT' CHECK (
        status IN (
            'DRAFT', 'OPEN_FOR_MATCH', 'QUOTED',
            'SAMPLE_PENDING', 'SAMPLE_APPROVED', 'SHG_VOTING',
            'ESCROW_PENDING', 'IN_PRODUCTION', 'QUALITY_GATE',
            'DISPATCHED', 'DELIVERED', 'SETTLED',
            'CANCELLED', 'DISPUTED'
        )
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 4: order_specifications (Optional 0-or-1 Table)
CREATE TABLE order_specifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL UNIQUE REFERENCES bulk_orders(id) ON DELETE CASCADE,
    description TEXT,                 -- Optional
    attributes JSONB,                 -- Optional: {sizes, gsm, shelf_life}
    quality_standards JSONB,          -- Optional: custom QC rules
    reference_media_urls TEXT[],      -- Optional: photos, PDFs, voice specs
    packaging_instructions TEXT,      -- Optional
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 5: order_matching_preferences (1-to-1 AI Priority & Location Rules)
CREATE TABLE order_matching_preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL UNIQUE REFERENCES bulk_orders(id) ON DELETE CASCADE,
    priority_mode VARCHAR(25) NOT NULL DEFAULT 'BALANCED' CHECK (
        priority_mode IN (
            'COST_OPTIMIZED', 'QUALITY_FIRST', 'URGENT_DEADLINE',
            'HIGH_VOLUME_SCALE', 'LOCAL_OR_ORIGIN', 'BALANCED'
        )
    ),
    weight_quality NUMERIC(3, 2) NOT NULL DEFAULT 0.30,
    weight_cost NUMERIC(3, 2) NOT NULL DEFAULT 0.25,
    weight_speed NUMERIC(3, 2) NOT NULL DEFAULT 0.25,
    weight_proximity NUMERIC(3, 2) NOT NULL DEFAULT 0.20,
    target_max_unit_price NUMERIC(12, 2), -- NULL if no strict price ceiling
    is_perishable_or_fragile BOOLEAN NOT NULL DEFAULT FALSE,
    requires_in_person_sample BOOLEAN NOT NULL DEFAULT FALSE,
    required_certifications TEXT[], -- Optional
    location_rule VARCHAR(20) NOT NULL DEFAULT 'PREFER_NEARBY' CHECK (
        location_rule IN ('STRICT_RADIUS', 'PREFER_NEARBY', 'TARGET_REGION', 'ANYWHERE')
    ),
    delivery_geo GEOGRAPHY(Point, 4326),
    max_distance_km INTEGER,
    preferred_districts TEXT[] DEFAULT '{}',
    preferred_states TEXT[] DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 6: order_shg_recommendations (AI-Scored Matches & Buyer Actions)
CREATE TABLE order_shg_recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES bulk_orders(id) ON DELETE CASCADE,
    shg_id UUID NOT NULL REFERENCES shg_matching_profiles(shg_id),
    rank_position INTEGER NOT NULL,
    overall_match_score NUMERIC(5, 2) NOT NULL,
    distance_km NUMERIC(8, 2),
    est_transit_days INTEGER,
    match_reasons JSONB NOT NULL DEFAULT '{}',
    buyer_action VARCHAR(25) NOT NULL DEFAULT 'SHOWN' CHECK (
        buyer_action IN ('SHOWN', 'REQUESTED_QUOTE', 'SHORTLISTED', 'DISMISSED')
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (order_id, shg_id)
);

-- Table 7: order_quotes (True-Cost Breakdown: Material + Labour + Margin)
CREATE TABLE order_quotes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES bulk_orders(id) ON DELETE CASCADE,
    shg_id UUID NOT NULL REFERENCES shg_matching_profiles(shg_id),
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

-- Table 8: order_samples (Pre-Escrow Sample Approval Gate)
CREATE TABLE order_samples (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES bulk_orders(id) ON DELETE CASCADE,
    shg_id UUID NOT NULL REFERENCES shg_matching_profiles(shg_id),
    version_number INTEGER NOT NULL DEFAULT 1,
    sample_media_urls TEXT[] DEFAULT '{}',
    courier_tracking_id VARCHAR(100),
    status VARCHAR(25) NOT NULL DEFAULT 'REQUESTED' CHECK (
        status IN ('REQUESTED', 'DISPATCHED', 'APPROVED', 'REVISION_NEEDED', 'REJECTED')
    ),
    buyer_feedback TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 9: buyer_escrow_transactions (Partner-Held Payment & Settlement Log)
CREATE TABLE buyer_escrow_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES bulk_orders(id),
    buyer_id UUID NOT NULL REFERENCES buyers(id),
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

-- Table 10: order_deliveries (10-Point QC Gate, Shipping & Final Sign-Off)
CREATE TABLE order_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL UNIQUE REFERENCES bulk_orders(id),
    qc_report_id UUID, -- Links to SHG-side 10-point QC table
    qc_passed_units INTEGER NOT NULL DEFAULT 0,
    dispatched_units INTEGER NOT NULL DEFAULT 0,
    logistics_partner VARCHAR(100),
    tracking_number VARCHAR(100),
    dispatched_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    accepted_units INTEGER,
    signed_slip_url TEXT,
    buyer_signoff_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (
        buyer_signoff_status IN ('PENDING', 'ACCEPTED', 'PARTIAL_DISPUTE', 'REJECTED')
    ),
    buyer_remarks TEXT
);

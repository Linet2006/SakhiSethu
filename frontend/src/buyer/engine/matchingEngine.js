/**
 * SakhiSetu AI Order Intelligence & Matching Engine
 * Implements Buyer-Side Database Schema v2 guidelines:
 * - Dynamic Priority Classification (no fixed buyer_type)
 * - Task-Aware Spatial Filtering (PostGIS ST_DWithin equivalent via Haversine)
 * - Multi-factor weighted ranking with transparent JSONB match_reasons
 * - Clean Stage-1 hybrid hook (extractOrderSignals + buildPreferencesFromSignals)
 */

export const PRIORITY_PRESETS = {
  BALANCED: {
    label: 'Balanced',
    description: 'Even trade-off across quality, fair cost, speed, and proximity.',
    weights: { quality: 0.3, cost: 0.25, speed: 0.25, proximity: 0.2 },
  },
  QUALITY_FIRST: {
    label: 'Quality First',
    description: 'Prioritizes defect-free craftsmanship, certifications, and proven ratings.',
    weights: { quality: 0.5, cost: 0.12, speed: 0.22, proximity: 0.16 },
  },
  COST_OPTIMIZED: {
    label: 'Cost Optimized',
    description: 'Prioritizes ECONOMY-tier SHGs and strict unit-price ceiling adherence.',
    weights: { quality: 0.2, cost: 0.48, speed: 0.18, proximity: 0.14 },
  },
  URGENT_DEADLINE: {
    label: 'Urgent Deadline',
    description: 'Prioritizes on-time reliability, nearby transit, and immediate capacity.',
    weights: { quality: 0.2, cost: 0.12, speed: 0.42, proximity: 0.26 },
  },
  HIGH_VOLUME_SCALE: {
    label: 'High-Volume Scale',
    description: 'Prioritizes large monthly capacity headroom and bulk order track record.',
    weights: { quality: 0.28, cost: 0.27, speed: 0.32, proximity: 0.13 },
  },
  LOCAL_OR_ORIGIN: {
    label: 'Local / Origin Focus',
    description: 'Prioritizes closest cluster distance, low carbon miles, and local provenance.',
    weights: { quality: 0.24, cost: 0.16, speed: 0.2, proximity: 0.4 },
  },
};

export const SPECIALTY_SYNONYMS = {
  GARMENTS: {
    uniform: ['tailoring', 'stitching', 'cotton', 'apparel', 'uniforms', 'workwear', 'shirts'],
    uniforms: ['tailoring', 'stitching', 'cotton', 'apparel', 'uniform', 'workwear', 'shirts'],
    apparel: ['kurtis', 'shirts', 'scarves', 'tees', 'hoodies', 'resort wear', 'cotton'],
    clothing: ['kurtis', 'shirts', 'scarves', 'tees', 'hoodies', 'resort wear', 'cotton'],
    garment: ['kurtis', 'shirts', 'tees', 'hoodies', 'tailored', 'cotton'],
    garments: ['kurtis', 'shirts', 'tees', 'hoodies', 'tailored', 'cotton'],
    tailored: ['tailoring', 'stitching', 'shirts', 'kurtis', 'stitch'],
    tailoring: ['tailored', 'stitching', 'shirts', 'kurtis', 'uniforms'],
    stitching: ['stitch', 'tailored', 'shirts', 'uniforms', 'aprons', 'scrubs'],
    tote: ['tote bags', 'canvas bags', 'merchandise', 'pouches'],
    bag: ['tote bags', 'canvas bags', 'pouches'],
    bags: ['tote bags', 'canvas bags', 'pouches'],
    block: ['hand block print', 'natural dye', 'scarves'],
    printed: ['hand block print', 'natural dye', 'resort wear'],
    corporate: ['corporate hoodies', 'event merchandise', 'canvas bags', 'shirts'],
    scrubs: ['hospital scrubs', 'workwear aprons', 'stitch'],
    medical: ['hospital scrubs', 'workwear aprons'],
  },
  FOOD: {
    millet: ['snacks', 'dry food', 'baked', 'khakhra', 'cookies', 'laddoos'],
    ragi: ['snacks', 'dry food', 'baked', 'cookies', 'millet'],
    snack: ['millet snacks', 'khakhra', 'banana chips', 'cookies', 'laddoos', 'dry food'],
    snacks: ['millet snacks', 'khakhra', 'banana chips', 'cookies', 'laddoos', 'dry food'],
    baked: ['ragi cookies', 'khakhra', 'snacks'],
    biscuit: ['ragi cookies', 'baked', 'snacks'],
    biscuits: ['ragi cookies', 'baked', 'snacks'],
    sweet: ['festive laddoos', 'halwa packs', 'amla candy', 'jaggery bars', 'forest honey'],
    sweets: ['festive laddoos', 'halwa packs', 'amla candy', 'jaggery bars', 'forest honey'],
    mithai: ['festive laddoos', 'halwa packs', 'jaggery bars'],
    spice: ['spice blends', 'dry chutneys', 'artisanal pickles', 'dehydrated powders', 'cardamom'],
    spices: ['spice blends', 'dry chutneys', 'artisanal pickles', 'dehydrated powders', 'cardamom'],
    masala: ['spice blends', 'dry chutneys', 'dehydrated powders'],
    condiment: ['dry chutneys', 'artisanal pickles', 'spice blends'],
    condiments: ['dry chutneys', 'artisanal pickles', 'spice blends'],
    'dry food': ['millet snacks', 'khakhra', 'dry chutneys', 'organic dal', 'dehydrated powders'],
    pantry: ['organic dal', 'forest honey', 'spice blends', 'artisanal pickles', 'tea mix'],
    beverage: ['cardamom tea mix'],
    tea: ['cardamom tea mix'],
  },
  HANDICRAFTS: {
    decor: ['terracotta', 'clay', 'artisan', 'handcrafted', 'mirror work decor', 'wall hangings', 'table runners', 'cushions'],
    decoration: ['terracotta', 'clay', 'artisan', 'handcrafted', 'mirror work decor', 'wall hangings'],
    gifting: ['terracotta', 'clay', 'artisan', 'handcrafted', 'corporate gifting', 'festive hampers', 'eco hampers', 'gift boxes'],
    gift: ['terracotta', 'clay', 'artisan', 'handcrafted', 'corporate gifting', 'festive hampers', 'gift boxes'],
    gifts: ['corporate gifting', 'festive hampers', 'eco hampers', 'gift boxes', 'desk organizers'],
    hamper: ['festive hampers', 'eco hampers', 'gift boxes', 'corporate gifting'],
    hampers: ['festive hampers', 'eco hampers', 'gift boxes', 'corporate gifting'],
    terracotta: ['clay', 'terracotta planters', 'fragile clay lamps', 'decor'],
    clay: ['terracotta', 'terracotta planters', 'fragile clay lamps'],
    pottery: ['terracotta', 'clay', 'terracotta planters', 'fragile clay lamps'],
    ceramic: ['terracotta', 'clay', 'terracotta planters', 'fragile clay lamps'],
    wood: ['lacquer wood toys', 'desk organizers', 'serving trays'],
    wooden: ['lacquer wood toys', 'desk organizers', 'serving trays'],
    office: ['desk organizers', 'corporate gifting', 'warli coasters'],
    desk: ['desk organizers', 'warli coasters', 'serving trays'],
    basket: ['bamboo baskets', 'sabai grass baskets', 'eco hampers'],
    baskets: ['bamboo baskets', 'sabai grass baskets', 'eco hampers'],
    woven: ['bamboo baskets', 'sabai grass baskets', 'table runners'],
    artisan: ['mirror work', 'terracotta', 'lacquer wood', 'warli', 'applique', 'sabai grass'],
    handcrafted: ['mirror work', 'terracotta', 'lacquer wood', 'warli', 'applique', 'sabai grass'],
    handmade: ['mirror work', 'terracotta', 'lacquer wood', 'warli', 'applique', 'sabai grass'],
  },
};

const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(geoA, geoB) {
  if (!geoA || !geoB || geoA.lat == null || geoB.lat == null) return null;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(geoB.lat - geoA.lat);
  const dLng = toRad(geoB.lng - geoA.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(geoA.lat)) * Math.cos(toRad(geoB.lat)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

export function daysUntilDate(targetDateStr, nowDate = new Date()) {
  if (!targetDateStr) return 30;
  const target = new Date(targetDateStr);
  const startOfNow = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const diffMs = startOfTarget.getTime() - startOfNow.getTime();
  return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

export function normalizeWeights(weights) {
  const keys = ['weight_quality', 'weight_cost', 'weight_speed', 'weight_proximity'];
  const sum = keys.reduce((acc, k) => acc + Math.max(0, Number(weights[k]) || 0), 0);
  if (sum <= 0) {
    return {
      weight_quality: 0.3,
      weight_cost: 0.25,
      weight_speed: 0.25,
      weight_proximity: 0.2,
    };
  }
  const normalized = {};
  let running = 0;
  keys.forEach((k, idx) => {
    if (idx === keys.length - 1) {
      normalized[k] = Number(Math.max(0, 1 - running).toFixed(2));
    } else {
      const val = Number((Math.max(0, Number(weights[k]) || 0) / sum).toFixed(2));
      normalized[k] = val;
      running += val;
    }
  });
  return normalized;
}

/**
 * Stage 1A: Deterministic signal extraction from order + optional specs.
 * Kept isolated from weight building so a future Stage-1 LLM parser can feed
 * structured intent signals into buildPreferencesFromSignals() seamlessly.
 */
export function extractOrderSignals(order, specifications = null, nowDate = new Date()) {
  const textCorpus = [
    order.title || '',
    specifications?.description || '',
    specifications?.packaging_instructions || '',
    JSON.stringify(specifications?.attributes || {}),
    JSON.stringify(specifications?.quality_standards || {}),
  ]
    .join(' ')
    .toLowerCase();

  const quantity = Math.max(1, Number(order.quantity) || 100);
  const daysLeft = daysUntilDate(order.target_deadline, nowDate);
  const hasPriceCeiling =
    order.target_max_unit_price !== '' &&
    order.target_max_unit_price != null &&
    Number(order.target_max_unit_price) > 0;
  const priceCeiling = hasPriceCeiling ? Number(order.target_max_unit_price) : null;

  // Signal 1: Perishable / Fragile detection
  const perishableKeywords = [
    'fresh',
    'snack',
    'laddoo',
    'khakhra',
    'pickle',
    'chips',
    'halwa',
    'terracotta',
    'clay',
    'glass',
    'fragile',
    'ceramic',
    'shelf',
  ];
  const isPerishableOrFragile =
    Boolean(order.is_perishable_or_fragile) ||
    (order.category === 'FOOD' && perishableKeywords.some((kw) => textCorpus.includes(kw))) ||
    (order.category === 'HANDICRAFTS' &&
      ['terracotta', 'clay', 'glass', 'fragile', 'ceramic'].some((kw) => textCorpus.includes(kw)));

  // Signal 2: Quality expectations & certifications
  // Explicit buyer-selected certifications go into required_certifications (hard filter);
  // keyword-guessed certifications go into suggested_certifications (soft boost only).
  // FOOD orders default FSSAI into required_certifications (one-click uncheckable in TweakBar).
  const explicitRequired = Array.isArray(order.required_certifications)
    ? [...order.required_certifications]
    : [];
  const requiredCertifications = [...explicitRequired];
  if (order.category === 'FOOD' && !requiredCertifications.includes('FSSAI')) {
    requiredCertifications.push('FSSAI');
  }

  const suggestedCertifications = [];
  if (
    order.category !== 'FOOD' &&
    textCorpus.includes('fssai') &&
    !requiredCertifications.includes('FSSAI')
  ) {
    suggestedCertifications.push('FSSAI');
  }
  if (textCorpus.includes('organic') || textCorpus.includes('gots')) {
    if (order.category === 'GARMENTS' && !requiredCertifications.includes('GOTS Organic')) {
      suggestedCertifications.push('GOTS Organic');
    }
    if (order.category === 'FOOD' && !requiredCertifications.includes('Organic India')) {
      suggestedCertifications.push('Organic India');
    }
  }
  if (
    (textCorpus.includes('gi ') || textCorpus.includes('gi-certified') || textCorpus.includes('provenance')) &&
    !requiredCertifications.includes('GI Tag')
  ) {
    suggestedCertifications.push('GI Tag');
  }
  if (textCorpus.includes('craftmark') && !requiredCertifications.includes('Craftmark')) {
    suggestedCertifications.push('Craftmark');
  }
  if (
    (textCorpus.includes('iso-22000') || textCorpus.includes('iso 22000')) &&
    !requiredCertifications.includes('ISO-22000')
  ) {
    suggestedCertifications.push('ISO-22000');
  }

  const qualitySignals = [
    'export',
    'boutique',
    'artisan',
    'artisanal',
    'heritage',
    'organic',
    'craftmark',
    'gi ',
    'premium',
    'fine',
  ];
  const highQualitySignal =
    qualitySignals.some((kw) => textCorpus.includes(kw)) ||
    suggestedCertifications.length > 0 ||
    explicitRequired.length > 0 ||
    Boolean(specifications?.quality_standards && Object.keys(specifications.quality_standards).length > 0);

  // Signal 3: Cost sensitivity
  const economyKeywords = [
    'uniform',
    'budget',
    'affordable',
    'economy',
    'wholesale',
    'low cost',
    'cheap',
    'mass',
  ];
  const strongCostSignal = hasPriceCeiling || economyKeywords.some((kw) => textCorpus.includes(kw));

  // Signal 4: Deadline urgency
  const isUrgent = daysLeft <= 15;

  // Signal 5: Quantity & scale
  const isHighVolume = quantity >= 1500;

  return {
    quantity,
    days_until_deadline: daysLeft,
    has_price_ceiling: hasPriceCeiling,
    price_ceiling: priceCeiling,
    is_perishable_or_fragile: isPerishableOrFragile,
    requires_in_person_sample: Boolean(order.requires_in_person_sample),
    required_certifications: requiredCertifications,
    suggested_certifications: suggestedCertifications,
    high_quality_signal: highQualitySignal,
    strong_cost_signal: strongCostSignal,
    is_urgent: isUrgent,
    is_high_volume: isHighVolume,
    dual_urgent_quality: isUrgent && highQualitySignal,
  };
}

/**
 * Stage 1B: Converts extracted signals (from rule engine or future LLM parser)
 * into schema-compatible order_matching_preferences + normalized weights.
 */
export function buildPreferencesFromSignals(
  signals,
  deliveryGeo,
  { source = 'RULE_ENGINE', overrides = null } = {}
) {
  const {
    quantity,
    days_until_deadline: daysLeft,
    has_price_ceiling: hasPriceCeiling,
    price_ceiling: priceCeiling,
    is_perishable_or_fragile: isPerishableOrFragile,
    requires_in_person_sample: requiresInPersonSample,
    required_certifications: requiredCertifications,
    suggested_certifications: suggestedCertifications = [],
    high_quality_signal: highQualitySignal,
    strong_cost_signal: strongCostSignal,
    is_urgent: isUrgent,
    is_high_volume: isHighVolume,
    dual_urgent_quality: dualUrgentQuality,
  } = signals;

  let priority_mode = overrides?.priority_mode || 'BALANCED';
  const reasoning = [];

  if (!overrides?.priority_mode) {
    if (isUrgent && highQualitySignal) {
      priority_mode = 'URGENT_DEADLINE';
      reasoning.push(
        `Dual urgency (${daysLeft} days left) and quality/certification requirements detected — blended weights to keep both Quality and Speed high.`
      );
    } else if (isUrgent) {
      priority_mode = 'URGENT_DEADLINE';
      reasoning.push(
        `Target deadline is ${daysLeft} days away — prioritizing fast turnaround, on-time % and short transit.`
      );
    } else if (strongCostSignal && !highQualitySignal) {
      priority_mode = 'COST_OPTIMIZED';
      reasoning.push(
        hasPriceCeiling
          ? `Unit price ceiling of ₹${priceCeiling} set — prioritizing ECONOMY-tier SHGs within budget.`
          : 'Cost-sensitive bulk keywords detected — prioritizing ECONOMY-tier SHGs.'
      );
    } else if (isHighVolume && !highQualitySignal) {
      priority_mode = 'HIGH_VOLUME_SCALE';
      reasoning.push(
        `High order quantity (${quantity.toLocaleString()} units) — favoring SHGs with large capacity headroom.`
      );
    } else if (highQualitySignal) {
      priority_mode = 'QUALITY_FIRST';
      reasoning.push(
        'Quality/certification cues detected — weighting defect rate, quality score, and verified credentials.'
      );
    } else if (isPerishableOrFragile) {
      priority_mode = 'LOCAL_OR_ORIGIN';
      reasoning.push(
        'Perishable or fragile goods detected — prioritizing closer SHGs to reduce transit risk.'
      );
    } else {
      reasoning.push(
        'Standard timeline and balanced requirements — applying balanced multi-factor weights.'
      );
    }
  }

  if (requiredCertifications.length > 0) {
    reasoning.push(
      `Strict filter active for required certification(s): ${requiredCertifications.join(', ')} (uncheck in Preferences if optional).`
    );
  }
  if (suggestedCertifications.length > 0) {
    reasoning.push(
      `Soft ranking boost for suggested certification(s): ${suggestedCertifications.join(', ')} (non-blocking unless promoted to Strict Required).`
    );
  }

  // Location rule inference (Task-Aware Spatial Filtering per Section 5)
  let location_rule = overrides?.location_rule || 'PREFER_NEARBY';
  let max_distance_km = overrides?.max_distance_km ?? 900;

  if (!overrides?.location_rule) {
    if (isPerishableOrFragile || requiresInPersonSample || daysLeft <= 10) {
      location_rule = 'STRICT_RADIUS';
      max_distance_km = daysLeft <= 10 ? 350 : 450;
      reasoning.push(
        `Location Impact: Enforcing STRICT_RADIUS (${max_distance_km} km PostGIS ST_DWithin) due to ${
          isPerishableOrFragile
            ? 'perishable/fragile handling'
            : requiresInPersonSample
              ? 'in-person sample review'
              : 'tight deadline'
        }.`
      );
    } else if (isHighVolume) {
      location_rule = 'ANYWHERE';
      max_distance_km = null;
      reasoning.push(
        'Location Impact: Set to ANYWHERE so high-capacity national clusters are not excluded.'
      );
    } else {
      reasoning.push(
        'Location Impact: Using PREFER_NEARBY as a soft ranking boost without excluding top distant SHGs.'
      );
    }
  }

  let rawWeights;
  if (overrides?.weights) {
    rawWeights = overrides.weights;
  } else if (dualUrgentQuality) {
    // 1.1 Dual Urgent + Quality conflict resolution: keep both Quality (~0.34) & Speed (~0.36) high
    rawWeights = {
      weight_quality: 0.34,
      weight_cost: hasPriceCeiling ? 0.16 : 0.12,
      weight_speed: 0.36,
      weight_proximity: hasPriceCeiling ? 0.14 : 0.18,
    };
  } else {
    const preset = PRIORITY_PRESETS[priority_mode].weights;
    rawWeights = {
      weight_quality: preset.quality,
      weight_cost:
        hasPriceCeiling && priority_mode !== 'COST_OPTIMIZED'
          ? Math.min(0.4, preset.cost + 0.08)
          : preset.cost,
      weight_speed: isUrgent ? Math.max(0.38, preset.speed) : preset.speed,
      weight_proximity:
        location_rule === 'STRICT_RADIUS'
          ? Math.max(0.24, preset.proximity)
          : preset.proximity,
    };
  }

  const weights = normalizeWeights(rawWeights);

  return {
    source,
    priority_mode,
    ...weights,
    target_max_unit_price: priceCeiling,
    is_perishable_or_fragile: isPerishableOrFragile,
    requires_in_person_sample: requiresInPersonSample,
    required_certifications: overrides?.required_certifications ?? requiredCertifications,
    suggested_certifications: suggestedCertifications,
    location_rule,
    delivery_geo: deliveryGeo || { lat: 19.076, lng: 72.8777, city: 'Mumbai', state: 'Maharashtra' },
    max_distance_km,
    preferred_districts: overrides?.preferred_districts || [],
    preferred_states: overrides?.preferred_states || [],
    ai_reasoning: overrides?.ai_reasoning || reasoning,
    evaluated_signals: {
      days_until_deadline: daysLeft,
      quantity,
      is_high_volume: isHighVolume,
      has_price_ceiling: hasPriceCeiling,
      high_quality_signal: highQualitySignal,
      is_perishable_or_fragile: isPerishableOrFragile,
      dual_urgent_quality: Boolean(dualUrgentQuality),
    },
  };
}

/**
 * Automatically evaluates the 5 order intelligence signals:
 * 1. Location impact
 * 2. Quality expectations
 * 3. Cost sensitivity
 * 4. Deadline urgency
 * 5. Quantity & scale
 */
export function inferOrderPreferences(
  order,
  deliveryGeo,
  specifications = null,
  nowDate = new Date(),
  llmIntentOverride = null
) {
  const signals = extractOrderSignals(order, specifications, nowDate);
  if (llmIntentOverride) {
    return buildPreferencesFromSignals(signals, deliveryGeo, {
      source: 'HYBRID_LLM',
      overrides: llmIntentOverride,
    });
  }
  return buildPreferencesFromSignals(signals, deliveryGeo, { source: 'RULE_ENGINE' });
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
}

function findMatchedSpecialties(order, specifications, shg) {
  const rawOrderText = [
    order.title || '',
    specifications?.description || '',
    specifications?.packaging_instructions || '',
    JSON.stringify(specifications?.attributes || {}),
  ]
    .join(' ')
    .toLowerCase();

  const orderTokens = tokenize(rawOrderText);
  const categorySynonyms = SPECIALTY_SYNONYMS[order.category] || {};

  // Build deterministic set of expanded phrases and single tokens
  const expandedTerms = new Set(orderTokens);
  for (const tok of orderTokens) {
    const mapped = categorySynonyms[tok];
    if (mapped) {
      mapped.forEach((phrase) => {
        expandedTerms.add(phrase.toLowerCase());
        tokenize(phrase).forEach((subTok) => expandedTerms.add(subTok));
      });
    }
  }
  for (const [phraseKey, mapped] of Object.entries(categorySynonyms)) {
    if (phraseKey.includes(' ') && rawOrderText.includes(phraseKey)) {
      expandedTerms.add(phraseKey);
      mapped.forEach((phrase) => {
        expandedTerms.add(phrase.toLowerCase());
        tokenize(phrase).forEach((subTok) => expandedTerms.add(subTok));
      });
    }
  }

  return shg.specialties.filter((specialty) => {
    const specLower = specialty.toLowerCase();
    if (expandedTerms.has(specLower)) return true;
    const specTokens = tokenize(specLower);
    return specTokens.some((st) => expandedTerms.has(st)) ||
      Array.from(expandedTerms).some((term) => term.includes(' ') && specLower.includes(term));
  });
}

/**
 * Evaluates, filters, and ranks all SHGs for an order + matching preferences.
 */
export function evaluateAndRankSHGs({
  order,
  preferences,
  shgProfiles,
  specifications = null,
  nowDate = new Date(),
}) {
  const quantity = Math.max(1, Number(order.quantity) || 1);
  const daysLeft = daysUntilDate(order.target_deadline, nowDate);
  const weights = normalizeWeights(preferences);

  const ranked = [];
  const filteredOut = [];

  for (const shg of shgProfiles) {
    // 1. Active check
    if (!shg.is_active) {
      filteredOut.push({
        shg_id: shg.shg_id,
        shg_name: shg.shg_name,
        federation_name: shg.federation_name || shg.cluster_federation_name || null,
        block: shg.block || null,
        district: shg.district,
        state: shg.state,
        reason_code: 'INACTIVE',
        reason: 'SHG profile is currently paused/inactive.',
      });
      continue;
    }

    // 2. Category match
    if (shg.primary_category !== order.category) {
      filteredOut.push({
        shg_id: shg.shg_id,
        shg_name: shg.shg_name,
        federation_name: shg.federation_name || shg.cluster_federation_name || null,
        block: shg.block || null,
        district: shg.district,
        state: shg.state,
        reason_code: 'CATEGORY_MISMATCH',
        reason: `Specializes in ${shg.primary_category}, order requires ${order.category}.`,
      });
      continue;
    }

    // 3. Capacity check
    if (shg.current_available_capacity < quantity) {
      filteredOut.push({
        shg_id: shg.shg_id,
        shg_name: shg.shg_name,
        federation_name: shg.federation_name || shg.cluster_federation_name || null,
        block: shg.block || null,
        district: shg.district,
        state: shg.state,
        reason_code: 'CAPACITY_SHORTFALL',
        reason: `Available capacity (${shg.current_available_capacity.toLocaleString()} units) is below order quantity (${quantity.toLocaleString()}).`,
      });
      continue;
    }

    const distanceKm = haversineDistanceKm(shg.base_geo, preferences.delivery_geo);
    const estTransitDays = distanceKm != null ? Math.max(1, Math.ceil(distanceKm / 380)) : 3;

    // 4. Spatial rule check (PostGIS ST_DWithin equivalent)
    if (
      preferences.location_rule === 'STRICT_RADIUS' &&
      preferences.max_distance_km != null &&
      distanceKm != null &&
      distanceKm > Number(preferences.max_distance_km)
    ) {
      filteredOut.push({
        shg_id: shg.shg_id,
        shg_name: shg.shg_name,
        federation_name: shg.federation_name || shg.cluster_federation_name || null,
        block: shg.block || null,
        district: shg.district,
        state: shg.state,
        distance_km: distanceKm,
        reason_code: 'OUTSIDE_STRICT_RADIUS',
        reason: `Distance ${distanceKm.toFixed(0)} km exceeds STRICT_RADIUS limit of ${preferences.max_distance_km} km.`,
      });
      continue;
    }

    if (preferences.location_rule === 'TARGET_REGION') {
      const hasStates = preferences.preferred_states && preferences.preferred_states.length > 0;
      const hasDistricts = preferences.preferred_districts && preferences.preferred_districts.length > 0;
      if (hasStates || hasDistricts) {
        const stateMatch = hasStates && preferences.preferred_states.includes(shg.state);
        const districtMatch = hasDistricts && preferences.preferred_districts.includes(shg.district);
        if (!stateMatch && !districtMatch) {
          filteredOut.push({
            shg_id: shg.shg_id,
            shg_name: shg.shg_name,
            federation_name: shg.federation_name || shg.cluster_federation_name || null,
            block: shg.block || null,
            district: shg.district,
            state: shg.state,
            distance_km: distanceKm,
            reason_code: 'OUTSIDE_TARGET_REGION',
            reason: `Located in ${shg.district}, ${shg.state}; outside buyer's target region.`,
          });
          continue;
        }
      }
    }

    // 5. Required certifications (null-safe TEXT[])
    const requiredCerts = preferences.required_certifications || [];
    const shgCerts = shg.certifications || [];
    const missingCerts = requiredCerts.filter(
      (req) => !shgCerts.some((c) => c.toLowerCase() === req.toLowerCase())
    );
    if (missingCerts.length > 0) {
      filteredOut.push({
        shg_id: shg.shg_id,
        shg_name: shg.shg_name,
        federation_name: shg.federation_name || shg.cluster_federation_name || null,
        block: shg.block || null,
        district: shg.district,
        state: shg.state,
        distance_km: distanceKm,
        reason_code: 'MISSING_CERTIFICATION',
        reason: `Missing required certification(s): ${missingCerts.join(', ')}.`,
      });
      continue;
    }

    // 6. Price ceiling check
    const priceCeiling =
      preferences.target_max_unit_price != null && preferences.target_max_unit_price !== ''
        ? Number(preferences.target_max_unit_price)
        : null;
    if (priceCeiling != null && shg.estimated_unit_price_band.min > priceCeiling) {
      filteredOut.push({
        shg_id: shg.shg_id,
        shg_name: shg.shg_name,
        federation_name: shg.federation_name || shg.cluster_federation_name || null,
        block: shg.block || null,
        district: shg.district,
        state: shg.state,
        distance_km: distanceKm,
        reason_code: 'ABOVE_PRICE_CEILING',
        reason: `Estimated unit price (₹${shg.estimated_unit_price_band.min}–₹${shg.estimated_unit_price_band.max}) exceeds ceiling of ₹${priceCeiling}.`,
      });
      continue;
    }

    // --- SCORING DIMENSIONS (0 - 100) ---
    // A. Quality Score with deterministic domain synonym matching + soft/hard cert boost
    const defectQuality = Math.max(0, 100 - shg.defect_rate_pct * 12);
    const trackRecord = Math.min(100, 60 + (shg.completed_orders_count / 120) * 40);
    const suggestedCerts = preferences.suggested_certifications || [];
    const preferredCerts = Array.from(new Set([...requiredCerts, ...suggestedCerts]));
    const matchedPreferredCerts = preferredCerts.filter((pref) =>
      shgCerts.some((c) => c.toLowerCase() === pref.toLowerCase())
    );
    const missingSuggestedCerts = suggestedCerts.filter(
      (sug) =>
        !requiredCerts.some((r) => r.toLowerCase() === sug.toLowerCase()) &&
        !shgCerts.some((c) => c.toLowerCase() === sug.toLowerCase())
    );
    const certBonus =
      preferredCerts.length > 0
        ? Math.min(10, shgCerts.length * 2 + matchedPreferredCerts.length * 5)
        : Math.min(10, shgCerts.length * 4);
    const matchedSpecialties = findMatchedSpecialties(order, specifications, shg);
    const specialtyBonus =
      matchedSpecialties.length > 0 ? Math.min(8, matchedSpecialties.length * 4) : 0;
    const qualityDimension = Math.min(
      100,
      shg.avg_quality_score * 0.58 + defectQuality * 0.24 + trackRecord * 0.1 + certBonus + specialtyBonus
    );

    // B. Cost Score (Section 5 guideline: prioritize ECONOMY only when COST_OPTIMIZED or target_max_unit_price is set;
    // equalize ECONOMY and STANDARD at 85 in normal modes without a price ceiling)
    let costDimension = 85;
    const prioritizeEconomy = preferences.priority_mode === 'COST_OPTIMIZED' || priceCeiling != null;
    if (prioritizeEconomy) {
      if (shg.price_tier === 'ECONOMY') costDimension = 96;
      else if (shg.price_tier === 'STANDARD') costDimension = 73;
      else costDimension = 42;
      if (priceCeiling != null) {
        const midPrice =
          (shg.estimated_unit_price_band.min + shg.estimated_unit_price_band.max) / 2;
        if (midPrice <= priceCeiling) costDimension = Math.min(100, costDimension + 6);
        else costDimension = Math.max(30, costDimension - 12);
      }
    } else if (preferences.priority_mode === 'QUALITY_FIRST') {
      costDimension = shg.price_tier === 'STANDARD' ? 88 : shg.price_tier === 'PREMIUM' ? 84 : 78;
    } else {
      costDimension = shg.price_tier === 'PREMIUM' ? 70 : 85;
    }

    // C. Speed & Deadline Feasibility Score (calibrated late-deadline fallback)
    const estProductionDays = Math.max(
      3,
      Math.ceil((quantity / Math.max(shg.monthly_unit_capacity, 1)) * 22)
    );
    const sampleBufferDays = order.sample_required ? 4 : 0;
    const estTotalDays = estProductionDays + estTransitDays + sampleBufferDays;
    const canMeetDeadline = estTotalDays <= daysLeft;
    const deadlineGapDays = canMeetDeadline ? 0 : estTotalDays - daysLeft;
    const slackDays = daysLeft - estTotalDays;
    const deadlineFit = canMeetDeadline
      ? Math.min(100, 82 + Math.min(18, slackDays * 1.5))
      : Math.max(10, 45 - deadlineGapDays * 6);
    const capacityHeadroomRatio = shg.current_available_capacity / quantity;
    const capacityScore = Math.min(100, 62 + Math.min(38, (capacityHeadroomRatio - 1) * 18));
    const rawSpeed = shg.on_time_delivery_pct * 0.42 + deadlineFit * 0.4 + capacityScore * 0.18;
    const speedDimension = canMeetDeadline
      ? Math.min(100, rawSpeed)
      : Math.min(60, rawSpeed);

    // D. Proximity Score
    let proximityDimension = 80;
    if (preferences.location_rule === 'ANYWHERE') {
      proximityDimension =
        distanceKm != null ? Math.max(68, 96 - (distanceKm / 2500) * 24) : 82;
    } else if (distanceKm != null) {
      const sameStateBonus =
        preferences.delivery_geo?.state && shg.state === preferences.delivery_geo.state ? 8 : 0;
      proximityDimension = Math.min(
        100,
        Math.max(18, 100 * Math.exp(-distanceKm / 1100) + sameStateBonus)
      );
    }

    const rawOverallScore =
      qualityDimension * weights.weight_quality +
      costDimension * weights.weight_cost +
      speedDimension * weights.weight_speed +
      proximityDimension * weights.weight_proximity;
    const overallMatchScore = Number(
      (canMeetDeadline ? rawOverallScore : rawOverallScore * 0.85).toFixed(2)
    );

    // Build transparent, human-readable match_reasons (Table 6 JSONB)
    const highlights = [];
    const tradeOffs = [];
    const capacityUtilizationPct = Number(
      ((quantity / shg.current_available_capacity) * 100).toFixed(1)
    );

    if (shg.avg_quality_score >= 94) {
      highlights.push(
        `Top-tier quality rating (${shg.avg_quality_score}/100) with only ${shg.defect_rate_pct}% defect rate.`
      );
    } else {
      highlights.push(
        `Quality rating ${shg.avg_quality_score}/100 across ${shg.completed_orders_count} completed bulk orders.`
      );
    }

    if (matchedSpecialties.length > 0) {
      highlights.push(`Direct specialty match: ${matchedSpecialties.join(', ')}.`);
    }

    if (matchedPreferredCerts.length > 0) {
      highlights.push(`Holds matching certification(s): ${matchedPreferredCerts.join(', ')}.`);
    }

    if (distanceKm != null) {
      highlights.push(
        `${distanceKm.toFixed(0)} km away (${shg.district}, ${shg.state}) — est. ${estTransitDays}d transit.`
      );
    }

    highlights.push(
      `Uses ${capacityUtilizationPct}% of live available capacity (${shg.current_available_capacity.toLocaleString()} units open).`
    );

    if (prioritizeEconomy && shg.price_tier === 'ECONOMY') {
      highlights.push(
        `ECONOMY price tier (₹${shg.estimated_unit_price_band.min}–₹${shg.estimated_unit_price_band.max}/unit) aligns with cost priority.`
      );
    } else if (priceCeiling != null && shg.estimated_unit_price_band.max > priceCeiling) {
      tradeOffs.push(
        `Upper quote band (₹${shg.estimated_unit_price_band.max}) may sit near your ₹${priceCeiling} ceiling.`
      );
    }

    if (!canMeetDeadline) {
      tradeOffs.push(
        `Estimated ${estTotalDays} days exceeds target deadline by ${deadlineGapDays} ${
          deadlineGapDays === 1 ? 'day' : 'days'
        } (incl. ${estTransitDays}d transit${order.sample_required ? ' + 4d sample gate' : ''}).`
      );
    }

    if (missingSuggestedCerts.length > 0) {
      tradeOffs.push(
        `Does not hold suggested certification: ${missingSuggestedCerts.join(', ')} (optional unless marked required).`
      );
    }

    if (shgCerts.length === 0 && missingSuggestedCerts.length === 0) {
      tradeOffs.push('No formal third-party certifications listed on profile.');
    }

    const summary = `${shg.shg_name} scores ${overallMatchScore}% overall — ${
      canMeetDeadline
        ? `fits your ${daysLeft}-day schedule`
        : `runs ${deadlineGapDays}d past your ${daysLeft}-day schedule`
    } at ${distanceKm != null ? `${distanceKm.toFixed(0)} km` : 'regional distance'} with ${shg.on_time_delivery_pct}% on-time delivery.`;

    ranked.push({
      shg_id: shg.shg_id,
      shg_name: shg.shg_name,
      federation_name: shg.federation_name || shg.cluster_federation_name || null,
      cluster_federation_id: shg.cluster_federation_id || null,
      cluster_federation_name: shg.cluster_federation_name || shg.federation_name || null,
      block: shg.block || null,
      gram_panchayat: shg.gram_panchayat || null,
      village: shg.village || null,
      vo_name: shg.vo_name || null,
      nrlm_shg_code: shg.nrlm_shg_code || null,
      active_members: shg.active_members ?? null,
      formation_year: shg.formation_year ?? null,
      is_cold_start_profile: Boolean(shg.is_cold_start_profile),
      data_provenance: shg.data_provenance || null,
      base_geo: shg.base_geo,
      district: shg.district,
      state: shg.state,
      primary_category: shg.primary_category,
      specialties: shg.specialties,
      price_tier: shg.price_tier,
      estimated_unit_price_band: shg.estimated_unit_price_band,
      avg_quality_score: shg.avg_quality_score,
      defect_rate_pct: shg.defect_rate_pct,
      on_time_delivery_pct: shg.on_time_delivery_pct,
      completed_orders_count: shg.completed_orders_count,
      current_available_capacity: shg.current_available_capacity,
      monthly_unit_capacity: shg.monthly_unit_capacity,
      certifications: shg.certifications,
      is_active: shg.is_active,
      updated_at: shg.updated_at || null,
      overall_match_score: overallMatchScore,
      distance_km: distanceKm,
      est_transit_days: estTransitDays,
      est_total_days: estTotalDays,
      buyer_action: 'SHOWN',
      match_reasons: {
        summary,
        dimension_scores: {
          quality: Number(qualityDimension.toFixed(1)),
          cost: Number(costDimension.toFixed(1)),
          speed: Number(speedDimension.toFixed(1)),
          proximity: Number(proximityDimension.toFixed(1)),
        },
        highlights,
        trade_offs: tradeOffs,
        capacity_utilization_pct: capacityUtilizationPct,
        can_meet_deadline: canMeetDeadline,
        est_total_days: estTotalDays,
        deadline_gap_days: deadlineGapDays,
        matched_specialties: matchedSpecialties,
      },
    });
  }

  ranked.sort((a, b) => b.overall_match_score - a.overall_match_score);
  const rankedWithPosition = ranked.map((item, idx) => ({
    ...item,
    rank_position: idx + 1,
  }));

  return {
    rankedMatches: rankedWithPosition,
    filteredOut,
    totalEvaluated: shgProfiles.length,
    normalizedWeights: weights,
  };
}

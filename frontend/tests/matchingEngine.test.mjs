import test from 'node:test';
import assert from 'node:assert/strict';
import {
  haversineDistanceKm,
  inferOrderPreferences,
  evaluateAndRankSHGs,
} from '../src/buyer/engine/matchingEngine.js';
import { LEGACY_SHG_MATCHING_PROFILES as SHG_MATCHING_PROFILES } from './legacyShgFixtures.js';
import { KAMRUP_SHG_PROFILES } from '../src/buyer/data/kamrupShgProfiles.js';
import { SHG_MATCHING_PROFILES as PORTAL_SHG_PROFILES } from '../src/buyer/data/mockDatabase.js';

const MUMBAI_GEO = { lat: 19.076, lng: 72.8777, city: 'Mumbai', state: 'Maharashtra' };
const GUWAHATI_GEO = { lat: 26.1445, lng: 91.7362, city: 'Guwahati', state: 'Assam' };

test('haversineDistanceKm computes realistic Mumbai to Pune distance', () => {
  const pune = { lat: 18.5204, lng: 73.8567 };
  const dist = haversineDistanceKm(MUMBAI_GEO, pune);
  assert.ok(dist > 110 && dist < 140, `Expected 110-140 km, got ${dist}`);
});

test('inferOrderPreferences enforces STRICT_RADIUS and FSSAI for perishable food orders', () => {
  const order = {
    title: 'Fresh Millet Khakhra & Laddoo Pack',
    category: 'FOOD',
    quantity: 500,
    target_deadline: '2026-12-13',
    sample_required: true,
    target_max_unit_price: 150,
  };
  const prefs = inferOrderPreferences(order, MUMBAI_GEO, null, new Date('2026-12-03'));
  assert.equal(prefs.location_rule, 'STRICT_RADIUS');
  assert.ok(prefs.required_certifications.includes('FSSAI'));
  assert.equal(prefs.is_perishable_or_fragile, true);
  assert.equal(prefs.priority_mode, 'URGENT_DEADLINE');
});

test('evaluateAndRankSHGs filters out inactive, wrong category, and distant SHGs under STRICT_RADIUS', () => {
  const order = {
    title: 'Fresh Millet Khakhra Pack',
    category: 'FOOD',
    quantity: 500,
    target_deadline: '2026-12-13',
    sample_required: true,
    target_max_unit_price: 150,
  };
  const prefs = inferOrderPreferences(order, MUMBAI_GEO, null, new Date('2026-12-03'));
  const result = evaluateAndRankSHGs({
    order,
    preferences: prefs,
    shgProfiles: SHG_MATCHING_PROFILES,
    nowDate: new Date('2026-12-03'),
  });

  assert.ok(result.rankedMatches.length >= 1);
  assert.equal(result.rankedMatches[0].rank_position, 1);
  // Ensure every ranked SHG is FOOD, active, and within max_distance_km
  for (const match of result.rankedMatches) {
    assert.equal(match.primary_category, 'FOOD');
    assert.ok(match.distance_km <= prefs.max_distance_km);
  }
  // Ensure Kerala & Indore FOOD SHGs were filtered out by STRICT_RADIUS
  const outsideRadius = result.filteredOut.filter((f) => f.reason_code === 'OUTSIDE_STRICT_RADIUS');
  assert.ok(outsideRadius.length >= 2);
});

test('COST_OPTIMIZED mode prioritizes ECONOMY SHGs over PREMIUM SHGs (Section 5 guideline)', () => {
  const order = {
    title: 'Budget Bulk Cotton Uniforms',
    category: 'GARMENTS',
    quantity: 1000,
    target_deadline: '2027-01-15',
    sample_required: false,
    target_max_unit_price: 250,
  };
  const prefs = inferOrderPreferences(order, MUMBAI_GEO, null, new Date('2026-12-03'));
  assert.equal(prefs.priority_mode, 'COST_OPTIMIZED');

  const result = evaluateAndRankSHGs({
    order,
    preferences: prefs,
    shgProfiles: SHG_MATCHING_PROFILES,
    nowDate: new Date('2026-12-03'),
  });

  assert.ok(result.rankedMatches.length >= 2);
  assert.equal(result.rankedMatches[0].price_tier, 'ECONOMY');
});

test('QUALITY_FIRST mode does not blindly put ECONOMY at #1 over higher quality STANDARD/PREMIUM SHGs', () => {
  const order = {
    title: 'Heritage GI-Certified Handicraft Wall Decor',
    category: 'HANDICRAFTS',
    quantity: 300,
    target_deadline: '2027-01-20',
    sample_required: true,
    target_max_unit_price: '',
  };
  const prefs = inferOrderPreferences(order, MUMBAI_GEO, null, new Date('2026-12-03'));
  assert.equal(prefs.priority_mode, 'QUALITY_FIRST');
  assert.ok(prefs.suggested_certifications.includes('GI Tag'));
  assert.deepEqual(prefs.required_certifications, []);

  const result = evaluateAndRankSHGs({
    order,
    preferences: prefs,
    shgProfiles: SHG_MATCHING_PROFILES,
    nowDate: new Date('2026-12-03'),
  });

  assert.ok(result.rankedMatches.length >= 2);
  assert.notEqual(result.rankedMatches[0].price_tier, 'ECONOMY');
});

test('Urgent + high-quality order blends quality and speed weights instead of dropping quality to 0.20', () => {
  const order = {
    title: 'Urgent Export Organic Cotton Kurtis',
    category: 'GARMENTS',
    quantity: 600,
    target_deadline: '2026-12-14',
    sample_required: true,
    target_max_unit_price: null,
  };
  const prefs = inferOrderPreferences(order, MUMBAI_GEO, null, new Date('2026-12-03'));
  assert.equal(prefs.source, 'RULE_ENGINE');
  assert.equal(prefs.priority_mode, 'URGENT_DEADLINE');
  assert.equal(prefs.evaluated_signals.dual_urgent_quality, true);
  assert.ok(
    prefs.weight_quality >= 0.34,
    `Expected blended weight_quality >= 0.34, got ${prefs.weight_quality}`
  );
  assert.ok(
    prefs.weight_speed >= 0.36,
    `Expected blended weight_speed >= 0.36, got ${prefs.weight_speed}`
  );
  assert.ok(
    prefs.ai_reasoning.some((r) => r.toLowerCase().includes('blended')),
    'Expected ai_reasoning to explain blended weights for dual urgency and quality'
  );
});

test('Paraphrased order titles trigger specialtyBonus via deterministic domain synonym map', () => {
  const orderWithSynonyms = {
    title: 'Festive Corporate Gifting & Home Decor Pottery',
    category: 'HANDICRAFTS',
    quantity: 300,
    target_deadline: '2027-01-20',
    sample_required: false,
    target_max_unit_price: null,
  };
  const orderWithoutMatch = {
    title: 'Plain Unspecified Bulk Batch',
    category: 'HANDICRAFTS',
    quantity: 300,
    target_deadline: '2027-01-20',
    sample_required: false,
    target_max_unit_price: null,
  };

  const prefs = {
    priority_mode: 'QUALITY_FIRST',
    weight_quality: 0.5,
    weight_cost: 0.12,
    weight_speed: 0.22,
    weight_proximity: 0.16,
    location_rule: 'ANYWHERE',
    delivery_geo: MUMBAI_GEO,
    required_certifications: [],
    target_max_unit_price: null,
  };

  const resWithSyn = evaluateAndRankSHGs({
    order: orderWithSynonyms,
    preferences: prefs,
    shgProfiles: SHG_MATCHING_PROFILES,
    nowDate: new Date('2026-12-03'),
  });
  const resNoMatch = evaluateAndRankSHGs({
    order: orderWithoutMatch,
    preferences: prefs,
    shgProfiles: SHG_MATCHING_PROFILES,
    nowDate: new Date('2026-12-03'),
  });

  // Look up Warli & Bamboo Craft Vasai SHG (has "Fragile Clay Lamps" which maps from pottery/decor)
  const vasaiSyn = resWithSyn.rankedMatches.find(
    (m) => m.shg_name === 'Warli & Bamboo Craft Vasai SHG'
  );
  const vasaiPlain = resNoMatch.rankedMatches.find(
    (m) => m.shg_name === 'Warli & Bamboo Craft Vasai SHG'
  );

  assert.ok(vasaiSyn && vasaiPlain);
  assert.ok(
    vasaiSyn.match_reasons.matched_specialties.includes('Fragile Clay Lamps'),
    `Expected synonym match for Fragile Clay Lamps, got ${JSON.stringify(
      vasaiSyn.match_reasons.matched_specialties
    )}`
  );
  assert.ok(
    vasaiSyn.match_reasons.dimension_scores.quality >
      vasaiPlain.match_reasons.dimension_scores.quality,
    'Expected quality dimension score to increase via specialtyBonus'
  );
});

test('Impossible deadline keeps fallback SHGs with can_meet_deadline=false, accurate deadline_gap_days, and trade-off warning', () => {
  const impossibleOrder = {
    title: 'Custom Cotton Tote Bags',
    category: 'GARMENTS',
    quantity: 1200,
    target_deadline: '2026-12-05', // 2 days from 2026-12-03
    sample_required: true, // adds 4-day sample gate -> guarantees estTotalDays > 2
    target_max_unit_price: null,
  };
  const prefs = {
    priority_mode: 'URGENT_DEADLINE',
    weight_quality: 0.2,
    weight_cost: 0.12,
    weight_speed: 0.42,
    weight_proximity: 0.26,
    location_rule: 'ANYWHERE',
    delivery_geo: MUMBAI_GEO,
    required_certifications: [],
    target_max_unit_price: null,
  };

  const result = evaluateAndRankSHGs({
    order: impossibleOrder,
    preferences: prefs,
    shgProfiles: SHG_MATCHING_PROFILES,
    nowDate: new Date('2026-12-03'),
  });

  assert.ok(result.rankedMatches.length > 0, 'Expected soft-scored fallback SHGs instead of empty list');
  const first = result.rankedMatches[0];
  assert.equal(first.match_reasons.can_meet_deadline, false);
  assert.equal(
    first.match_reasons.deadline_gap_days,
    first.match_reasons.est_total_days - 2
  );
  assert.ok(first.match_reasons.deadline_gap_days > 0);
  assert.ok(
    first.match_reasons.trade_offs.some((t) =>
      t.includes(`exceeds target deadline by ${first.match_reasons.deadline_gap_days} day`)
    ),
    `Expected plain-English deadline gap warning in trade_offs, got ${JSON.stringify(
      first.match_reasons.trade_offs
    )}`
  );
});

test('Keyword-inferred certifications boost certified SHGs via certBonus without hard-filtering, while explicit required_certifications hard-exclude', () => {
  const order = {
    title: 'Organic Cotton Kurtis Bulk Order',
    category: 'GARMENTS',
    quantity: 600,
    target_deadline: '2027-01-20',
    sample_required: true,
    target_max_unit_price: null,
  };

  // Soft inferred path
  const softPrefs = inferOrderPreferences(order, MUMBAI_GEO, null, new Date('2026-12-03'));
  assert.ok(softPrefs.suggested_certifications.includes('GOTS Organic'));
  assert.deepEqual(softPrefs.required_certifications, []);

  const softResult = evaluateAndRankSHGs({
    order,
    preferences: softPrefs,
    shgProfiles: SHG_MATCHING_PROFILES,
    nowDate: new Date('2026-12-03'),
  });

  // Uncertified Navjeevan & Dharavi remain in rankedMatches (not hard-excluded), with trade-off note
  const dharavi = softResult.rankedMatches.find(
    (m) => m.shg_name === 'Dharavi Stitch & Finish Guild'
  );
  assert.ok(dharavi, 'Expected SHG without GOTS Organic to remain in soft results');
  assert.ok(
    dharavi.match_reasons.trade_offs.some((t) =>
      t.includes('Does not hold suggested certification: GOTS Organic')
    )
  );
  // Certified Savitri (GOTS Organic) ranks #1 ahead of uncertified SHGs
  assert.equal(softResult.rankedMatches[0].shg_name, 'Savitri Mahila Vastra Sangh');

  // Strict explicit required_certifications path
  const strictPrefs = {
    ...softPrefs,
    required_certifications: ['GOTS Organic'],
  };
  const strictResult = evaluateAndRankSHGs({
    order,
    preferences: strictPrefs,
    shgProfiles: SHG_MATCHING_PROFILES,
    nowDate: new Date('2026-12-03'),
  });

  const excludedCert = strictResult.filteredOut.filter(
    (f) => f.reason_code === 'MISSING_CERTIFICATION'
  );
  assert.ok(excludedCert.length >= 3);
  assert.equal(strictResult.rankedMatches.length, 2);
});

test('BALANCED mode with no price ceiling scores ECONOMY and STANDARD equally at 85 so a stronger Economy SHG can rank #1', () => {
  const syntheticShgs = [
    {
      shg_id: '00000000-0000-4000-8000-000000000a01',
      shg_name: 'Strong Economy Cluster',
      federation_name: 'Fed A',
      primary_category: 'GARMENTS',
      specialties: ['Cotton Tote Bags'],
      base_geo: { lat: 19.05, lng: 72.88 }, // right near Mumbai
      district: 'Mumbai',
      state: 'Maharashtra',
      price_tier: 'ECONOMY',
      estimated_unit_price_band: { min: 140, max: 180 },
      avg_quality_score: 96.0,
      defect_rate_pct: 0.4,
      on_time_delivery_pct: 99.0,
      completed_orders_count: 110,
      monthly_unit_capacity: 6000,
      current_available_capacity: 4000,
      certifications: ['ISO-9001'],
      is_active: true,
    },
    {
      shg_id: '00000000-0000-4000-8000-000000000a02',
      shg_name: 'Average Standard Cluster',
      federation_name: 'Fed B',
      primary_category: 'GARMENTS',
      specialties: ['Cotton Tote Bags'],
      base_geo: { lat: 12.9716, lng: 77.5946 }, // Bengaluru (~845 km)
      district: 'Bengaluru',
      state: 'Karnataka',
      price_tier: 'STANDARD',
      estimated_unit_price_band: { min: 240, max: 300 },
      avg_quality_score: 88.0,
      defect_rate_pct: 1.5,
      on_time_delivery_pct: 91.0,
      completed_orders_count: 40,
      monthly_unit_capacity: 3000,
      current_available_capacity: 1500,
      certifications: ['ISO-9001'],
      is_active: true,
    },
  ];

  const order = {
    title: 'Plain Cotton Bags',
    category: 'GARMENTS',
    quantity: 500,
    target_deadline: '2027-01-20',
    sample_required: false,
    target_max_unit_price: null,
  };
  const prefs = inferOrderPreferences(order, MUMBAI_GEO, null, new Date('2026-12-03'));
  assert.equal(prefs.priority_mode, 'BALANCED');
  assert.equal(prefs.target_max_unit_price, null);

  const result = evaluateAndRankSHGs({
    order,
    preferences: prefs,
    shgProfiles: syntheticShgs,
    nowDate: new Date('2026-12-03'),
  });

  assert.equal(result.rankedMatches.length, 2);
  assert.equal(result.rankedMatches[0].match_reasons.dimension_scores.cost, 85);
  assert.equal(result.rankedMatches[1].match_reasons.dimension_scores.cost, 85);
  assert.equal(result.rankedMatches[0].shg_name, 'Strong Economy Cluster');
});

test('Late-deadline fallback caps speed <= 60 and applies 0.85 fallback multiplier to avoid 80%+ scores', () => {
  const impossibleOrder = {
    title: 'Corporate Gifting & Home Decor Pottery',
    category: 'HANDICRAFTS',
    quantity: 800,
    target_deadline: '2026-12-09',
    sample_required: true,
    target_max_unit_price: null,
  };
  const now = new Date('2026-12-06');
  const prefs = {
    ...inferOrderPreferences(impossibleOrder, MUMBAI_GEO, null, now),
    location_rule: 'ANYWHERE',
  };

  const result = evaluateAndRankSHGs({
    order: impossibleOrder,
    preferences: prefs,
    shgProfiles: SHG_MATCHING_PROFILES,
    nowDate: now,
  });

  assert.ok(result.rankedMatches.length > 0);
  for (const match of result.rankedMatches) {
    assert.equal(match.match_reasons.can_meet_deadline, false);
    assert.ok(
      match.match_reasons.dimension_scores.speed <= 60,
      `Expected capped speed <= 60, got ${match.match_reasons.dimension_scores.speed}`
    );
    assert.ok(
      match.overall_match_score < 75,
      `Expected calibrated fallback score < 75%, got ${match.overall_match_score}%`
    );
  }
});

test('Transcribed order_specifications.description triggers Stage-1 signals and specialtyBonus even with a generic order title', () => {
  const genericOrder = {
    title: 'Bulk Assorted Batch',
    category: 'HANDICRAFTS',
    quantity: 400,
    target_deadline: '2027-01-20',
    sample_required: true,
    target_max_unit_price: null,
  };
  const now = new Date('2026-12-06');

  // Without specs: generic title yields BALANCED and no suggested certs / specialty match
  const baselinePrefs = inferOrderPreferences(genericOrder, MUMBAI_GEO, null, now);
  assert.equal(baselinePrefs.priority_mode, 'BALANCED');
  assert.deepEqual(baselinePrefs.suggested_certifications, []);

  // With spoken/transcribed specs in order_specifications.description
  const spokenSpecs = {
    description:
      'Handcrafted terracotta pottery and mirror decor gift box with Craftmark provenance tag.',
    attributes: null,
    quality_standards: null,
    reference_media_urls: [
      'https://cdn.sakhisetu.in/specs/ORD-105/sample-swatch-reference.png',
    ],
    packaging_instructions: null,
  };

  const specPrefs = inferOrderPreferences(genericOrder, MUMBAI_GEO, spokenSpecs, now);
  assert.equal(specPrefs.priority_mode, 'QUALITY_FIRST');
  assert.equal(specPrefs.is_perishable_or_fragile, true);
  assert.equal(specPrefs.location_rule, 'STRICT_RADIUS');
  assert.ok(specPrefs.suggested_certifications.includes('Craftmark'));

  // Evaluate with ANYWHERE to check specialtyBonus on all HANDICRAFTS SHGs
  const specResult = evaluateAndRankSHGs({
    order: genericOrder,
    preferences: { ...specPrefs, location_rule: 'ANYWHERE' },
    shgProfiles: SHG_MATCHING_PROFILES,
    specifications: spokenSpecs,
    nowDate: now,
  });
  const baseResult = evaluateAndRankSHGs({
    order: genericOrder,
    preferences: { ...specPrefs, location_rule: 'ANYWHERE' },
    shgProfiles: SHG_MATCHING_PROFILES,
    specifications: null,
    nowDate: now,
  });

  const kutchWithSpec = specResult.rankedMatches.find(
    (m) => m.shg_name === 'Kutch Aaina Embroidery & Terracotta SHG'
  );
  const kutchNoSpec = baseResult.rankedMatches.find(
    (m) => m.shg_name === 'Kutch Aaina Embroidery & Terracotta SHG'
  );

  assert.ok(kutchWithSpec && kutchNoSpec);
  assert.ok(
    kutchWithSpec.match_reasons.matched_specialties.includes('Terracotta Planters'),
    `Expected Terracotta Planters matched from spec description, got ${JSON.stringify(
      kutchWithSpec.match_reasons.matched_specialties
    )}`
  );
  assert.ok(
    kutchWithSpec.match_reasons.dimension_scores.quality >
      kutchNoSpec.match_reasons.dimension_scores.quality,
    'Expected quality dimension score to increase via specialtyBonus from order_specifications.description'
  );
});

test('KAMRUP_SHG_PROFILES privacy audit: 60 sanitized records with zero bank account, IFSC, or member phone fields', () => {
  assert.equal(KAMRUP_SHG_PROFILES.length, 60);
  assert.equal(PORTAL_SHG_PROFILES.length, 60);

  const forbiddenKeyPattern = /(bank|ifsc|account_no|account_number|acct|phone|mobile|aadhaar|pan_no|member_name)/i;
  const ifscValuePattern = /\b[A-Z]{4}0[A-Z0-9]{6}\b/;

  function scanObject(obj, path = '') {
    if (Array.isArray(obj)) {
      obj.forEach((item, idx) => scanObject(item, `${path}[${idx}]`));
      return;
    }
    if (obj && typeof obj === 'object') {
      for (const [key, val] of Object.entries(obj)) {
        assert.equal(
          forbiddenKeyPattern.test(key),
          false,
          `Found sensitive key "${key}" at ${path}`
        );
        scanObject(val, `${path}.${key}`);
      }
      return;
    }
    if (typeof obj === 'string') {
      assert.equal(
        ifscValuePattern.test(obj),
        false,
        `Found IFSC-like value "${obj}" at ${path}`
      );
      assert.equal(
        /^\+91\d{10}$/.test(obj),
        false,
        `Found phone-like value "${obj}" at ${path}`
      );
    }
  }

  for (let i = 0; i < KAMRUP_SHG_PROFILES.length; i += 1) {
    const shg = KAMRUP_SHG_PROFILES[i];
    const normalized = PORTAL_SHG_PROFILES[i];
    assert.ok(shg.shg_id && shg.shg_name);
    assert.equal(shg.district, 'Kamrup');
    assert.equal(shg.state, 'Assam');
    assert.ok(normalized.federation_name, 'Expected normalized federation_name on portal SHG');
    scanObject(shg, `KAMRUP_SHG_PROFILES[${i}]`);
  }
});

test('KAMRUP_SHG_PROFILES spatial behavior: Guwahati perishable FOOD returns multiple SHGs, while Mumbai STRICT_RADIUS excludes Kamrup SHGs', () => {
  const foodOrder = {
    title: 'Assam Millet Pitha & Roasted Snack Corporate Hampers',
    category: 'FOOD',
    quantity: 800,
    target_deadline: '2026-12-20',
    sample_required: true,
    target_max_unit_price: 150,
  };
  const now = new Date('2026-12-08');

  // Guwahati delivery -> STRICT_RADIUS includes multiple nearby Kamrup SHGs
  const ghyPrefs = inferOrderPreferences(foodOrder, GUWAHATI_GEO, null, now);
  assert.equal(ghyPrefs.location_rule, 'STRICT_RADIUS');
  const ghyResult = evaluateAndRankSHGs({
    order: foodOrder,
    preferences: ghyPrefs,
    shgProfiles: PORTAL_SHG_PROFILES,
    nowDate: now,
  });

  assert.ok(
    ghyResult.rankedMatches.length > 1,
    `Expected > 1 ranked Kamrup FOOD SHGs for Guwahati, got ${ghyResult.rankedMatches.length}`
  );
  assert.ok(ghyResult.rankedMatches[0].block, 'Expected block field on ranked Kamrup SHG');
  assert.ok(
    ghyResult.rankedMatches[0].federation_name,
    'Expected federation_name on ranked Kamrup SHG'
  );

  // Mumbai delivery -> STRICT_RADIUS excludes Kamrup SHGs with OUTSIDE_STRICT_RADIUS
  const mumPrefs = inferOrderPreferences(foodOrder, MUMBAI_GEO, null, now);
  assert.equal(mumPrefs.location_rule, 'STRICT_RADIUS');
  const mumResult = evaluateAndRankSHGs({
    order: foodOrder,
    preferences: mumPrefs,
    shgProfiles: PORTAL_SHG_PROFILES,
    nowDate: now,
  });

  assert.equal(mumResult.rankedMatches.length, 0);
  const outsideRadius = mumResult.filteredOut.filter(
    (f) => f.reason_code === 'OUTSIDE_STRICT_RADIUS'
  );
  assert.equal(outsideRadius.length, 20);
});

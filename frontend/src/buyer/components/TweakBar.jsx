import { Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { PRIORITY_PRESETS, normalizeWeights } from '../engine/matchingEngine';

const ALL_CERTIFICATIONS = [
  'FSSAI',
  'ISO-22000',
  'Organic India',
  'GOTS Organic',
  'Handloom Mark',
  'GI Tag',
  'Craftmark',
  'SEDEX',
];
const ALL_STATES = [
  'Assam',
  'Meghalaya',
  'West Bengal',
  'Maharashtra',
  'Gujarat',
  'Rajasthan',
  'Tamil Nadu',
  'Karnataka',
  'Madhya Pradesh',
  'Odisha',
  'Kerala',
];

export default function TweakBar({
  preferences,
  isOverridden,
  onChangePreferences,
  onReset,
}) {
  const handlePresetClick = (modeKey) => {
    const w = PRIORITY_PRESETS[modeKey].weights;
    onChangePreferences({
      ...preferences,
      priority_mode: modeKey,
      weight_quality: w.quality,
      weight_cost: w.cost,
      weight_speed: w.speed,
      weight_proximity: w.proximity,
    });
  };

  const handleWeightSlider = (field, rawVal) => {
    const newVal = Number(rawVal);
    const updated = { ...preferences, [field]: newVal };
    const normalized = normalizeWeights(updated);
    onChangePreferences({
      ...updated,
      ...normalized,
    });
  };

  const toggleCertification = (cert) => {
    const current = preferences.required_certifications || [];
    const next = current.includes(cert)
      ? current.filter((c) => c !== cert)
      : [...current, cert];
    onChangePreferences({ ...preferences, required_certifications: next });
  };

  const toggleState = (st) => {
    const current = preferences.preferred_states || [];
    const next = current.includes(st)
      ? current.filter((s) => s !== st)
      : [...current, st];
    onChangePreferences({ ...preferences, preferred_states: next });
  };

  const unpromotedSuggested = (preferences.suggested_certifications || []).filter(
    (sug) =>
      !(preferences.required_certifications || []).some(
        (r) => r.toLowerCase() === sug.toLowerCase()
      )
  );

  return (
    <aside className="bg-white rounded-2xl border border-earth-200 shadow-sm p-4 space-y-4">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-earth-200">
        <div className="flex items-center gap-1.5">
          <SlidersHorizontal className="w-4 h-4 text-saffron-600 shrink-0" />
          <h3 className="font-display text-sm font-semibold text-slate-900">
            AI Preferences
          </h3>
        </div>
        <button
          type="button"
          disabled={!isOverridden}
          onClick={onReset}
          title="Reset to AI Recommendation"
          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition ${
            isOverridden
              ? 'bg-earth-50 hover:bg-earth-100 text-slate-800 border-earth-300'
              : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
          }`}
        >
          <RotateCcw className="w-3 h-3" />
          Reset to AI
        </button>
      </div>

      {/* 2-Column Grid of Compact Priority Mode Pills */}
      <div>
        <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
          Priority Mode
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {Object.entries(PRIORITY_PRESETS).map(([key, meta]) => {
            const active = preferences.priority_mode === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handlePresetClick(key)}
                className={`px-2.5 py-1.5 rounded-lg border text-left transition ${
                  active
                    ? 'bg-forest-800 text-white border-forest-800 shadow-sm'
                    : 'bg-earth-50/60 hover:bg-earth-100 text-slate-700 border-earth-200'
                }`}
              >
                <div className="text-[11px] font-semibold leading-tight truncate">
                  {meta.label}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Slim Stacked Weight Sliders */}
      <div className="space-y-2.5 pt-1 border-t border-earth-100">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
          <span>Scoring Weights</span>
          <span className="text-[10px] font-mono text-slate-400">Auto-100%</span>
        </div>
        {[
          { key: 'weight_quality', label: 'Quality' },
          { key: 'weight_cost', label: 'Cost' },
          { key: 'weight_speed', label: 'Deadline & Speed' },
          { key: 'weight_proximity', label: 'Proximity' },
        ].map((item) => (
          <div key={item.key} className="space-y-0.5">
            <div className="flex items-center justify-between text-[11px] text-slate-700">
              <span>{item.label}</span>
              <span className="font-mono font-semibold text-forest-800 tabular-nums">
                {Math.round((preferences[item.key] || 0) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.8}
              step={0.05}
              value={preferences[item.key] || 0.25}
              onChange={(e) => handleWeightSlider(item.key, e.target.value)}
              className="w-full h-1.5 cursor-pointer"
            />
          </div>
        ))}
      </div>

      {/* Compact PostGIS Location Rule */}
      <div className="space-y-2.5 pt-2 border-t border-earth-100">
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
            PostGIS Location Rule
          </label>
          <select
            value={preferences.location_rule}
            onChange={(e) => {
              const rule = e.target.value;
              onChangePreferences({
                ...preferences,
                location_rule: rule,
                max_distance_km:
                  rule === 'STRICT_RADIUS'
                    ? preferences.max_distance_km || 450
                    : rule === 'PREFER_NEARBY'
                      ? preferences.max_distance_km || 900
                      : null,
              });
            }}
            className="w-full px-2.5 py-1.5 rounded-lg border border-earth-300 bg-white text-xs font-semibold"
          >
            <option value="STRICT_RADIUS">STRICT_RADIUS (Hard km Filter)</option>
            <option value="PREFER_NEARBY">PREFER_NEARBY (Soft Boost)</option>
            <option value="TARGET_REGION">TARGET_REGION (State Filter)</option>
            <option value="ANYWHERE">ANYWHERE (National Pool)</option>
          </select>
        </div>

        {(preferences.location_rule === 'STRICT_RADIUS' ||
          preferences.location_rule === 'PREFER_NEARBY') && (
          <div>
            <div className="flex justify-between text-[11px] text-slate-600 mb-0.5">
              <span>
                {preferences.location_rule === 'STRICT_RADIUS' ? 'Hard Radius' : 'Reference Range'}
              </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {preferences.max_distance_km || 500} km
              </span>
            </div>
            <input
              type="range"
              min={100}
              max={2000}
              step={50}
              value={preferences.max_distance_km || 500}
              onChange={(e) =>
                onChangePreferences({
                  ...preferences,
                  max_distance_km: Number(e.target.value),
                })
              }
              className="w-full h-1.5 cursor-pointer"
            />
          </div>
        )}

        {preferences.location_rule === 'TARGET_REGION' && (
          <div className="flex flex-wrap gap-1">
            {ALL_STATES.map((st) => {
              const selected = (preferences.preferred_states || []).includes(st);
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => toggleState(st)}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium border transition ${
                    selected
                      ? 'bg-forest-700 text-white border-forest-700'
                      : 'bg-white text-slate-600 border-earth-200 hover:border-forest-400'
                  }`}
                >
                  {st}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Price Ceiling & Risk Flags */}
      <div className="space-y-2.5 pt-2 border-t border-earth-100">
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
            Max Unit Price Ceiling (₹)
          </label>
          <input
            type="number"
            min={1}
            value={preferences.target_max_unit_price ?? ''}
            onChange={(e) =>
              onChangePreferences({
                ...preferences,
                target_max_unit_price: e.target.value ? Number(e.target.value) : null,
              })
            }
            placeholder="No ceiling"
            className="w-full px-2.5 py-1.5 rounded-lg border border-earth-300 text-xs tabular-nums"
          />
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(preferences.is_perishable_or_fragile)}
              onChange={(e) =>
                onChangePreferences({
                  ...preferences,
                  is_perishable_or_fragile: e.target.checked,
                })
              }
              className="rounded border-earth-300 text-forest-700"
            />
            Perishable / Fragile
          </label>

          <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(preferences.requires_in_person_sample)}
              onChange={(e) =>
                onChangePreferences({
                  ...preferences,
                  requires_in_person_sample: e.target.checked,
                })
              }
              className="rounded border-earth-300 text-forest-700"
            />
            In-person sample
          </label>
        </div>
      </div>

      {/* Compact Clickable Certifications */}
      <div className="space-y-2 pt-2 border-t border-earth-100">
        <div className="text-[11px] font-semibold text-slate-700">
          Certifications <span className="font-normal text-slate-500">(Click to require)</span>
        </div>

        {unpromotedSuggested.length > 0 && (
          <div className="flex flex-wrap gap-1 rounded-lg bg-emerald-50/70 border border-emerald-200 p-1.5">
            {unpromotedSuggested.map((cert) => (
              <button
                key={`sug-${cert}`}
                type="button"
                onClick={() => toggleCertification(cert)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white hover:bg-emerald-100 border border-emerald-300 text-[10px] font-semibold text-emerald-800 transition"
              >
                <Plus className="w-2.5 h-2.5" /> {cert} (suggested)
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-1">
          {ALL_CERTIFICATIONS.map((cert) => {
            const active = (preferences.required_certifications || []).includes(cert);
            return (
              <button
                key={cert}
                type="button"
                onClick={() => toggleCertification(cert)}
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition ${
                  active
                    ? 'bg-saffron-600 text-white border-saffron-600'
                    : 'bg-earth-50 text-slate-600 border-earth-200 hover:border-saffron-400'
                }`}
              >
                {cert}
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

import { useState } from 'react';
import {
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  IndianRupee,
  Layers,
  MapPin,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { PRIORITY_PRESETS } from '../engine/matchingEngine';

export default function AiIntelligenceHeader({
  order,
  preferences,
  isOverridden,
  onEditOrder,
  onPromoteSuggestedCert,
  matchedCount,
  totalEvaluated,
}) {
  const [showWhyAi, setShowWhyAi] = useState(false);

  const modeMeta = PRIORITY_PRESETS[preferences.priority_mode] || PRIORITY_PRESETS.BALANCED;
  const signals = preferences.evaluated_signals || {};
  const requiredCerts = preferences.required_certifications || [];
  const unpromotedSuggested = (preferences.suggested_certifications || []).filter(
    (sug) => !requiredCerts.some((r) => r.toLowerCase() === sug.toLowerCase())
  );

  const weightSegments = [
    { label: 'Quality', value: preferences.weight_quality, color: 'bg-emerald-400' },
    { label: 'Cost', value: preferences.weight_cost, color: 'bg-saffron-400' },
    { label: 'Speed', value: preferences.weight_speed, color: 'bg-sky-400' },
    { label: 'Location', value: preferences.weight_proximity, color: 'bg-amber-200' },
  ];

  return (
    <div className="rounded-2xl border border-forest-800 bg-gradient-to-r from-forest-900 via-forest-800 to-forest-900 text-white shadow-sm overflow-hidden">
      {/* Slim Primary Strip */}
      <div className="px-4 sm:px-5 py-3.5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        {/* Order Identity + Edit Order */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white/15 text-saffron-300 shrink-0">
            {order.order_code}
          </span>
          <h2 className="font-display text-base sm:text-lg font-semibold text-white truncate max-w-md">
            {order.title}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-forest-200 tabular-nums">
            <span className="px-2 py-0.5 rounded bg-white/10 font-medium text-white">
              {order.category}
            </span>
            <span>{Number(order.quantity).toLocaleString()} units</span>
            <span>•</span>
            <span>{signals.days_until_deadline || '—'}d left</span>
            <span className="hidden 2xl:inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-[10px] font-semibold text-emerald-100">
              Kamrup, Assam NRLM Pilot (60 Verified SHGs)
            </span>
          </div>
          <button
            type="button"
            onClick={onEditOrder}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition"
          >
            <Edit3 className="w-3 h-3" />
            Edit Order
          </button>
        </div>

        {/* Priority Mode + Compact Inline Weight Bar + Why AI Toggle */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-saffron-300">
              <BrainCircuit className="w-3.5 h-3.5" />
              {modeMeta.label}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                isOverridden
                  ? 'bg-saffron-500 text-white'
                  : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
              }`}
            >
              {isOverridden ? 'Buyer Override Active' : 'Auto-Classified'}
            </span>
            <span className="text-xs text-forest-200 tabular-nums hidden sm:inline">
              ({matchedCount}/{totalEvaluated})
            </span>
          </div>

          {/* Compact Inline Weight Distribution Bar */}
          <div className="flex items-center gap-2 bg-white/10 border border-white/10 rounded-xl px-2.5 py-1.5">
            <div className="w-20 h-2 rounded-full overflow-hidden flex bg-forest-950/60 shrink-0">
              {weightSegments.map((seg) => (
                <div
                  key={seg.label}
                  style={{ width: `${Math.round(seg.value * 100)}%` }}
                  className={seg.color}
                  title={`${seg.label}: ${Math.round(seg.value * 100)}%`}
                />
              ))}
            </div>
            <div className="flex items-center gap-2 text-[10px] text-forest-100 tabular-nums">
              {weightSegments.map((seg) => (
                <span key={seg.label} className="inline-flex items-center gap-1">
                  <span className={`w-1.5 h-1.5 rounded-full ${seg.color}`} />
                  {seg.label[0]}:{Math.round(seg.value * 100)}%
                </span>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowWhyAi((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-forest-900 hover:bg-earth-100 text-xs font-semibold transition"
          >
            Why AI Picked This
            {showWhyAi ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Collapsible On-Demand 5 Evaluated Signals + AI Reasoning */}
      {showWhyAi && (
        <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-white/15 bg-forest-950/35 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            <div className="rounded-xl bg-white/10 border border-white/10 px-3 py-2">
              <div className="text-[11px] text-forest-200 flex items-center gap-1">
                <MapPin className="w-3 h-3 text-saffron-300" /> Location Impact
              </div>
              <div className="text-xs font-semibold text-white mt-0.5">
                {preferences.location_rule}
                {preferences.max_distance_km ? ` (${preferences.max_distance_km} km)` : ''}
              </div>
            </div>

            <div className="rounded-xl bg-white/10 border border-white/10 px-3 py-2">
              <div className="text-[11px] text-forest-200 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-saffron-300" /> Quality &amp; Certs
              </div>
              <div className="text-xs font-semibold text-white mt-0.5 truncate">
                {requiredCerts.length > 0
                  ? `Required: ${requiredCerts.join(', ')}`
                  : unpromotedSuggested.length > 0
                    ? `Boost: ${unpromotedSuggested.join(', ')}`
                    : order.sample_required
                      ? 'Sample Gate Active'
                      : 'Standard QC'}
              </div>
            </div>

            <div className="rounded-xl bg-white/10 border border-white/10 px-3 py-2">
              <div className="text-[11px] text-forest-200 flex items-center gap-1">
                <IndianRupee className="w-3 h-3 text-saffron-300" /> Cost Sensitivity
              </div>
              <div className="text-xs font-semibold text-white mt-0.5 tabular-nums">
                {preferences.target_max_unit_price
                  ? `Ceiling ≤ ₹${preferences.target_max_unit_price}/unit`
                  : preferences.priority_mode === 'COST_OPTIMIZED'
                    ? 'Economy Tier Priority'
                    : 'Balanced Fair Price'}
              </div>
            </div>

            <div className="rounded-xl bg-white/10 border border-white/10 px-3 py-2">
              <div className="text-[11px] text-forest-200 flex items-center gap-1">
                <Clock className="w-3 h-3 text-saffron-300" /> Deadline Urgency
              </div>
              <div className="text-xs font-semibold text-white mt-0.5 tabular-nums">
                {signals.days_until_deadline || '—'} days remaining
              </div>
            </div>

            <div className="rounded-xl bg-white/10 border border-white/10 px-3 py-2 col-span-2 sm:col-span-1">
              <div className="text-[11px] text-forest-200 flex items-center gap-1">
                <Layers className="w-3 h-3 text-saffron-300" /> Quantity &amp; Scale
              </div>
              <div className="text-xs font-semibold text-white mt-0.5 tabular-nums">
                {Number(order.quantity).toLocaleString()} units
              </div>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <ul className="space-y-1">
              {(preferences.ai_reasoning || []).map((reason, idx) => (
                <li key={idx} className="text-xs text-forest-100 flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-saffron-400 mt-1.5 shrink-0" />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>

            {unpromotedSuggested.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {unpromotedSuggested.map((cert) => (
                  <button
                    key={cert}
                    type="button"
                    onClick={() => onPromoteSuggestedCert?.(cert)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-300/40 text-[11px] font-medium text-emerald-100 transition"
                  >
                    <Plus className="w-3 h-3 text-emerald-300" />
                    Promote {cert} to Required
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

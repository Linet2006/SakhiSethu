import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FilterX,
  MapPin,
  Send,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
  XCircle,
} from 'lucide-react';

const PRICE_TIER_STYLES = {
  ECONOMY: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  STANDARD: 'bg-sky-50 text-sky-800 border-sky-200',
  PREMIUM: 'bg-amber-50 text-amber-800 border-amber-200',
};

export default function ShgRecommendationList({
  rankedMatches,
  filteredOut,
  buyerActions,
  orderQuantity,
  buyerKycStatus = 'VERIFIED',
  onBuyerAction,
  onSwitchToAnywhere,
  onRelaxFilters,
}) {
  const [activeTab, setActiveTab] = useState('QUALIFIED'); // 'QUALIFIED' | 'SHORTLISTED' | 'FILTERED_OUT'
  const [expandedCards, setExpandedCards] = useState({});

  const visibleMatches = rankedMatches.filter(
    (m) => buyerActions[m.shg_id] !== 'DISMISSED'
  );
  const shortlistedMatches = visibleMatches.filter(
    (m) => buyerActions[m.shg_id] === 'SHORTLISTED'
  );
  const dismissedCount = rankedMatches.length - visibleMatches.length;
  const hasSpatialExclusion = filteredOut.some(
    (f) => f.reason_code === 'OUTSIDE_STRICT_RADIUS' || f.reason_code === 'OUTSIDE_TARGET_REGION'
  );
  const displayedMatches = activeTab === 'SHORTLISTED' ? shortlistedMatches : visibleMatches;

  const toggleCardDetails = (shgId) => {
    setExpandedCards((prev) => ({ ...prev, [shgId]: !prev[shgId] }));
  };

  return (
    <div className="space-y-3">
      {/* Right Column Clean Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-earth-200 px-3 py-2 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('QUALIFIED')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
              activeTab === 'QUALIFIED'
                ? 'bg-forest-800 text-white shadow-sm'
                : 'text-slate-600 hover:bg-earth-100'
            }`}
          >
            Qualified Matches ({visibleMatches.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('SHORTLISTED')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'SHORTLISTED'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-earth-100'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            Shortlisted ({shortlistedMatches.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('FILTERED_OUT')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'FILTERED_OUT'
                ? 'bg-forest-800 text-white shadow-sm'
                : 'text-slate-600 hover:bg-earth-100'
            }`}
          >
            <FilterX className="w-3.5 h-3.5" />
            Filtered Out ({filteredOut.length})
          </button>
        </div>

        <div className="text-[11px] text-slate-500 px-2">
          {dismissedCount > 0 ? `${dismissedCount} dismissed • ` : ''}
          Federation-level privacy active
        </div>
      </div>

      {/* Subtle PENDING KYC Guardrail Banner at Top of Results Column */}
      {buyerKycStatus !== 'VERIFIED' && (
        <div className="rounded-xl bg-amber-50/90 border border-amber-200 px-3.5 py-2 flex items-center gap-2 text-xs text-amber-950">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            <strong>KYC {buyerKycStatus}:</strong> You can shortlist and preview True-Cost quotes now. Physical sample dispatch and escrow locking require <strong>VERIFIED</strong> KYC.
          </span>
        </div>
      )}

      {/* TAB 2: Filtered Out SHGs */}
      {activeTab === 'FILTERED_OUT' && (
        <div className="bg-white rounded-2xl border border-earth-200 p-4 space-y-3">
          <div>
            <h4 className="text-xs font-semibold text-slate-900">
              Excluded Before Ranking ({filteredOut.length} SHGs)
            </h4>
            <p className="text-[11px] text-slate-500">
              Every excluded SHG failed a strict filter from your active preferences. Adjust controls in the left sidebar to include them.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {filteredOut.map((item) => (
              <div
                key={item.shg_id}
                className="rounded-xl bg-earth-50/70 border border-earth-200 px-3 py-2.5 text-xs flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 truncate">{item.shg_name}</div>
                  <div className="text-[11px] text-slate-500">
                    {item.block ? `${item.block} Block, ` : ''}
                    {item.district}, {item.state}
                    {item.distance_km != null ? ` • ${item.distance_km.toFixed(0)} km` : ''}
                  </div>
                  <div className="text-[11px] text-red-700 mt-1">{item.reason}</div>
                </div>
                <span className="shrink-0 font-mono text-[10px] px-2 py-0.5 rounded bg-white border border-earth-200 text-slate-600">
                  {item.reason_code}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 1 & TAB 2: Qualified Matches / Shortlisted SHGs */}
      {(activeTab === 'QUALIFIED' || activeTab === 'SHORTLISTED') && (
        <>
          {activeTab === 'QUALIFIED' && visibleMatches.length === 0 && (
            <div className="bg-white rounded-2xl border border-saffron-200 p-7 text-center space-y-3 shadow-sm">
              <AlertTriangle className="w-8 h-8 text-saffron-500 mx-auto" />
              <h4 className="font-display text-lg font-semibold text-slate-900">
                {hasSpatialExclusion
                  ? 'No SHGs matched your current spatial filter'
                  : 'No SHGs matched all strict constraints'}
              </h4>
              <p className="text-sm text-slate-600 max-w-lg mx-auto">
                {hasSpatialExclusion
                  ? 'No SHGs matched your current spatial filter. All 60 active pilot SHGs are currently in Kamrup, Assam.'
                  : 'Your current certification filter or price ceiling excluded all active SHGs in this category.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {hasSpatialExclusion ? (
                  <button
                    type="button"
                    onClick={onSwitchToAnywhere || onRelaxFilters}
                    className="px-4 py-2.5 rounded-xl bg-saffron-600 hover:bg-saffron-700 text-white text-xs font-semibold shadow-sm transition"
                  >
                    Switch to National Delivery (ANYWHERE)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRelaxFilters}
                    className="px-4 py-2.5 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold"
                  >
                    Switch Location Rule to PREFER_NEARBY
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('FILTERED_OUT')}
                  className="text-xs font-semibold text-forest-800 hover:text-forest-950 underline"
                >
                  View Filtered Out ({filteredOut.length})
                </button>
              </div>
            </div>
          )}

          {activeTab === 'SHORTLISTED' && shortlistedMatches.length === 0 && (
            <div className="bg-white rounded-2xl border border-earth-200 p-7 text-center space-y-3 shadow-sm">
              <Bookmark className="w-8 h-8 text-amber-500 mx-auto" />
              <h4 className="font-display text-lg font-semibold text-slate-900">
                No SHGs shortlisted yet
              </h4>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Click <strong>Shortlist</strong> on any qualified SHG card to save top candidates here for side-by-side comparison before requesting True-Cost quotes.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('QUALIFIED')}
                className="px-4 py-2 rounded-xl bg-forest-800 hover:bg-forest-900 text-white text-xs font-semibold transition"
              >
                Browse Qualified Matches ({visibleMatches.length})
              </button>
            </div>
          )}

          <div className="space-y-3">
            {displayedMatches.map((shg) => {
              const action = buyerActions[shg.shg_id] || 'SHOWN';
              const dims = shg.match_reasons.dimension_scores;
              const isTop = shg.rank_position === 1;
              const isExpanded = Boolean(expandedCards[shg.shg_id]);

              // Concise 2-3 one-line summary bullets
              const conciseHighlights = shg.match_reasons.highlights.slice(0, 2);
              const primaryTradeOff = shg.match_reasons.trade_offs[0] || null;

              return (
                <div
                  key={shg.shg_id}
                  className={`bg-white rounded-2xl border transition shadow-sm overflow-hidden ${
                    action === 'REQUESTED_QUOTE'
                      ? 'border-forest-500 ring-2 ring-forest-500/15'
                      : isTop
                        ? 'border-saffron-300'
                        : 'border-earth-200'
                  }`}
                >
                  <div className="p-4 space-y-3">
                    {/* Top Row: Rank, Name + Meta, Badges, Compact Match Score */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                              isTop
                                ? 'bg-saffron-600 text-white'
                                : 'bg-forest-100 text-forest-900'
                            }`}
                          >
                            #{shg.rank_position} {isTop ? 'Best AI Match' : 'Ranked'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              PRICE_TIER_STYLES[shg.price_tier]
                            }`}
                          >
                            {shg.price_tier} • ₹{shg.estimated_unit_price_band.min}–₹{shg.estimated_unit_price_band.max}/unit
                          </span>
                          {(shg.nrlm_shg_code ||
                            shg.data_provenance?.identity_and_federation === 'NRLM_VERIFIED') && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-forest-50 text-forest-800 border border-forest-200">
                              <ShieldCheck className="w-3 h-3 text-forest-700" />
                              NRLM Verified
                            </span>
                          )}
                          {shg.has_live_group && (
                            <span
                              title={`Connected live to Work Leader & Sakhi portal (${shg.gid || 'Active Group'})`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-forest-700 text-white border border-forest-800 shadow-xs"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                              Live Portal Connected{shg.gid ? ` (${shg.gid})` : ''}
                            </span>
                          )}
                          {shg.is_cold_start_profile && (
                            <span
                              title="New SHG onboarding baseline — completed_orders_count starts at 0"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200"
                            >
                              <Sparkles className="w-3 h-3 text-sky-600" />
                              New SHG • Cold-Start Baseline
                            </span>
                          )}
                          {!shg.match_reasons.can_meet_deadline && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 tabular-nums">
                              <AlertTriangle className="w-3 h-3 text-amber-700" />
                              Deadline Risk: Est. {shg.match_reasons.est_total_days}d (+{shg.match_reasons.deadline_gap_days}d late)
                            </span>
                          )}
                          {action === 'SHORTLISTED' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-900">
                              SHORTLISTED
                            </span>
                          )}
                          {action === 'REQUESTED_QUOTE' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-forest-700 text-white">
                              QUOTE REQUESTED
                            </span>
                          )}
                        </div>

                        <h4 className="font-display text-base sm:text-lg font-semibold text-slate-900 truncate">
                          {shg.shg_name}
                        </h4>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                          <span className="font-medium text-slate-700">
                            {shg.federation_name || shg.cluster_federation_name}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-forest-700" />
                            {shg.block ? `${shg.block} Block, ` : ''}
                            {shg.district}, {shg.state}
                            {shg.distance_km != null && (
                              <strong className="text-slate-900 tabular-nums ml-0.5">
                                ({shg.distance_km.toFixed(0)} km)
                              </strong>
                            )}
                          </span>
                          {shg.active_members != null && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Users className="w-3 h-3 text-forest-700" />
                              {shg.active_members} members
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Truck className="w-3 h-3 text-forest-700" />
                            Est. {shg.est_total_days}d total ({shg.est_transit_days}d transit)
                          </span>
                        </div>
                      </div>

                      {/* Compact Match Score Pill */}
                      <div className="shrink-0 text-right bg-earth-50 border border-earth-200 rounded-xl px-3 py-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Match
                        </div>
                        <div className="font-display text-xl sm:text-2xl font-bold text-forest-800 tabular-nums leading-tight">
                          {shg.overall_match_score.toFixed(1)}
                          <span className="text-xs font-normal text-slate-500">%</span>
                        </div>
                      </div>
                    </div>

                    {/* Middle Row: Slim 4-Column Inline Progress Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { label: 'Quality Fit', val: dims.quality },
                        { label: 'Cost Fit', val: dims.cost },
                        { label: 'Speed & Capacity', val: dims.speed },
                        { label: 'Location Impact', val: dims.proximity },
                      ].map((d) => (
                        <div
                          key={d.label}
                          className="rounded-lg bg-earth-50/70 border border-earth-200/70 px-2.5 py-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                            <span className="truncate">{d.label}</span>
                            <span className="tabular-nums text-slate-900 ml-1">{d.val}</span>
                          </div>
                          <div className="h-1 bg-earth-200 rounded-full overflow-hidden mt-1">
                            <div
                              className="h-full bg-forest-700 rounded-full transition-all duration-300"
                              style={{ width: `${Math.min(100, Math.round(d.val))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Summary Row: 2-3 Concise Highlights/Trade-offs + Key Certification Chips */}
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        {conciseHighlights.map((h, idx) => (
                          <div key={idx} className="flex items-center gap-1.5 text-[11px] text-slate-700">
                            <CheckCircle2 className="w-3 h-3 text-forest-600 shrink-0" />
                            <span className="truncate">{h}</span>
                          </div>
                        ))}
                        {primaryTradeOff && (
                          <div className="flex items-center gap-1.5 text-[11px] text-amber-800">
                            <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                            <span className="truncate">{primaryTradeOff}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                        {shg.certifications && shg.certifications.length > 0 ? (
                          shg.certifications.map((cert) => (
                            <span
                              key={cert}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold"
                            >
                              <Award className="w-2.5 h-2.5" /> {cert}
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] text-slate-400 italic">No certs listed</span>
                        )}
                      </div>
                    </div>

                    {/* Expandable Score Breakdown & Details */}
                    {isExpanded && (
                      <div className="rounded-xl bg-forest-50/60 border border-forest-200/70 p-3.5 space-y-2.5 text-xs">
                        <div className="font-semibold text-forest-900">
                          {shg.match_reasons.summary}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {shg.match_reasons.highlights.map((h, i) => (
                            <div key={i} className="flex items-start gap-1.5 text-[11px] text-slate-700">
                              <CheckCircle2 className="w-3.5 h-3.5 text-forest-600 shrink-0 mt-0.5" />
                              <span>{h}</span>
                            </div>
                          ))}
                          {shg.match_reasons.trade_offs.map((t, i) => (
                            <div key={`t-${i}`} className="flex items-start gap-1.5 text-[11px] text-amber-800">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                              <span>{t}</span>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-forest-200/60">
                          <span className="text-[11px] font-semibold text-slate-700">Specialties:</span>
                          {shg.specialties.map((sp) => {
                            const isMatched = shg.match_reasons.matched_specialties.includes(sp);
                            return (
                              <span
                                key={sp}
                                className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                                  isMatched
                                    ? 'bg-forest-700 text-white'
                                    : 'bg-white border border-earth-200 text-slate-700'
                                }`}
                              >
                                {sp}
                              </span>
                            );
                          })}
                          <span className="text-[11px] text-slate-600 ml-auto tabular-nums">
                            Capacity: {orderQuantity.toLocaleString()} / {shg.current_available_capacity.toLocaleString()} open ({shg.match_reasons.capacity_utilization_pct}%)
                          </span>
                        </div>

                        {(shg.nrlm_shg_code || shg.data_provenance) && (
                          <div className="rounded-lg bg-white/85 border border-forest-200/80 px-3 py-2 text-[11px] text-slate-600 space-y-1">
                            <div>
                              <strong className="text-forest-900">Verified NRLM Registry:</strong>{' '}
                              Code <span className="font-mono text-slate-800">{shg.nrlm_shg_code || '—'}</span>
                              {shg.village ? ` • Village: ${shg.village}` : ''}
                              {shg.vo_name ? ` • VO: ${shg.vo_name}` : ''}
                              {(shg.cluster_federation_name || shg.federation_name)
                                ? ` • CLF: ${shg.cluster_federation_name || shg.federation_name}`
                                : ''}
                              {shg.active_members != null ? ` • Active Members: ${shg.active_members}` : ''}
                            </div>
                            {shg.data_provenance && (
                              <div className="text-[10px] text-slate-500">
                                <strong className="text-slate-700">Derived / Baseline Fields:</strong>{' '}
                                Location: {shg.data_provenance.location_coordinates} • Capacity:{' '}
                                {shg.data_provenance.capacity} • Metrics:{' '}
                                {shg.data_provenance.performance_metrics}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Bottom Action Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-earth-100">
                      <button
                        type="button"
                        onClick={() => toggleCardDetails(shg.shg_id)}
                        className="text-xs font-semibold text-forest-800 hover:text-forest-900 inline-flex items-center gap-1"
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        Score Breakdown &amp; Details
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onBuyerAction(shg, 'DISMISSED')}
                          className="px-2.5 py-1.5 rounded-lg border border-earth-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-xs font-semibold text-slate-600 flex items-center gap-1 transition"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Dismiss
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onBuyerAction(
                              shg,
                              action === 'SHORTLISTED' ? 'SHOWN' : 'SHORTLISTED'
                            )
                          }
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition ${
                            action === 'SHORTLISTED'
                              ? 'bg-amber-100 border-amber-300 text-amber-900'
                              : 'bg-white border-earth-300 hover:bg-earth-50 text-slate-700'
                          }`}
                        >
                          <Bookmark className="w-3.5 h-3.5" />
                          {action === 'SHORTLISTED' ? 'Shortlisted' : 'Shortlist'}
                        </button>

                        <button
                          type="button"
                          onClick={() => onBuyerAction(shg, 'REQUESTED_QUOTE')}
                          disabled={action === 'REQUESTED_QUOTE'}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                            action === 'REQUESTED_QUOTE'
                              ? 'bg-forest-100 text-forest-800 cursor-default'
                              : 'bg-saffron-600 hover:bg-saffron-700 text-white shadow-sm'
                          }`}
                        >
                          <Send className="w-3.5 h-3.5" />
                          {action === 'REQUESTED_QUOTE' ? 'Quote Requested' : 'Request Quote'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

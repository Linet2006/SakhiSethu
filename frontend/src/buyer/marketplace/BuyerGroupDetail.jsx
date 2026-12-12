import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
    ArrowLeft,
    Users,
    Star,
    MapPin,
    Calendar,
    ChevronLeft,
    ChevronRight,
    CheckCircle2,
    AlertCircle,
    Sparkles,
    ShieldCheck,
} from 'lucide-react';
import { apiRequest, resolveMediaUrl } from '../../shared/api/client';

function formatYmd(year, monthIndex, day) {
    const m = String(monthIndex + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    return `${year}-${m}-${d}`;
}

export default function BuyerGroupDetail() {
    const { gid } = useParams();
    const navigate = useNavigate();

    const [group, setGroup] = useState(null);
    const [unavailableDates, setUnavailableDates] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    // Booking Panel State
    const [showBooking, setShowBooking] = useState(false);
    const [selectedDates, setSelectedDates] = useState([]);
    const [workersBooked, setWorkersBooked] = useState(1);
    const [notes, setNotes] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [bookingResult, setBookingResult] = useState(null);

    // Calendar month cursor
    const [today] = useState(() => new Date());
    const [calYear, setCalYear] = useState(() => new Date().getFullYear());
    const [calMonth, setCalMonth] = useState(() => new Date().getMonth());

    useEffect(() => {
        let active = true;
        async function load() {
            setLoading(true);
            setError('');
            try {
                const data = await apiRequest(`/buyer/groups/${encodeURIComponent(gid)}`);
                if (active) {
                    setGroup(data.group);
                    setUnavailableDates(data.unavailable_dates || []);
                    setWorkersBooked(Math.min(1, data.group?.member_count || 1));
                }
            } catch (err) {
                if (active) setError(err.message || 'Failed to load SHG group.');
            } finally {
                if (active) setLoading(false);
            }
        }
        load();
        return () => {
            active = false;
        };
    }, [gid]);

    const unavailableSet = useMemo(() => new Set(unavailableDates), [unavailableDates]);
    const todayYmd = formatYmd(today.getFullYear(), today.getMonth(), today.getDate());

    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const firstWeekday = new Date(calYear, calMonth, 1).getDay();
    const monthLabel = new Date(calYear, calMonth, 1).toLocaleString('en-IN', {
        month: 'long',
        year: 'numeric',
    });

    const toggleDate = (dateStr) => {
        if (unavailableSet.has(dateStr) || dateStr < todayYmd) return;
        setSelectedDates((prev) =>
            prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr].sort()
        );
    };

    const prevMonth = () => {
        if (calMonth === 0) {
            setCalYear((y) => y - 1);
            setCalMonth(11);
        } else {
            setCalMonth((m) => m - 1);
        }
    };

    const nextMonth = () => {
        if (calMonth === 11) {
            setCalYear((y) => y + 1);
            setCalMonth(0);
        } else {
            setCalMonth((m) => m + 1);
        }
    };

    // Live itemized pricing calculation matching server formula
    const pricing = useMemo(() => {
        if (!group) {
            return { base: 0, marginAmt: 0, travel: 0, total: 0, initial: 0, remaining: 0 };
        }
        const wage = Number(group.per_person_daily_wage) || 0;
        const marginPct = Number(group.margin_percent) || 0;
        const travel = Number(group.travel_expense) || 0;
        const initPct = Number(group.initial_payment_percent) || 30;
        const days = selectedDates.length;
        const workers = Math.max(1, Number(workersBooked) || 1);

        const base = workers * days * wage;
        const marginAmt = base * (marginPct / 100);
        const total = days > 0 ? Number((base + marginAmt + travel).toFixed(2)) : 0;
        const initial = Math.round((total * initPct) / 100);
        const remaining = Number((total - initial).toFixed(2));
        return { base, marginAmt, travel, total, initial, remaining };
    }, [group, selectedDates.length, workersBooked]);

    const handleConfirmBooking = async () => {
        if (!group || selectedDates.length === 0) {
            setError('Please select at least one available date on the calendar.');
            return;
        }
        setSubmitting(true);
        setError('');
        try {
            const res = await apiRequest('/buyer/orders', {
                method: 'POST',
                body: {
                    gid: group.gid,
                    booked_dates: selectedDates,
                    workers_booked: Number(workersBooked),
                    notes,
                },
            });
            setBookingResult(res.order);
        } catch (err) {
            setError(err.message || 'Booking request failed.');
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="rounded-2xl border border-[#072B27]/12 bg-white p-10 text-center text-xs text-[#072B27]/60">
                Loading SHG details...
            </div>
        );
    }

    if (!group) {
        return (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center text-xs text-rose-800">
                {error || 'SHG group not found.'}
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <button
                type="button"
                onClick={() => navigate('/buyer/marketplace')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#072B27]/70 hover:text-[#072B27]"
            >
                <ArrowLeft className="h-4 w-4" /> Back to SHG Marketplace
            </button>

            {/* SHG Detail Hero Card */}
            <div className="overflow-hidden rounded-2xl border border-[#072B27]/12 bg-white shadow-sm">
                <div className="relative h-52 w-full bg-[#072B27]">
                    {group.cover_image_url ? (
                        <img
                            src={resolveMediaUrl(group.cover_image_url)}
                            alt={group.group_name}
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#072B27] to-[#0D3F39] text-[#F5A623]">
                            <Sparkles className="h-12 w-12" />
                            <span className="mt-2 text-xs font-bold uppercase tracking-widest text-emerald-100/80">
                                {group.group_name}
                            </span>
                        </div>
                    )}
                </div>

                <div className="p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#0F8B78]">
                                <span className="inline-flex items-center gap-1">
                                    <Users className="h-4 w-4" /> {group.member_count} Verified Sakhis
                                </span>
                                <span className="inline-flex items-center gap-1 text-[#072B27]/65">
                                    <MapPin className="h-4 w-4" /> Pincode {group.pincode}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[#C84B11]">
                                    <Star className="h-3.5 w-3.5 fill-[#E59500] text-[#E59500]" />
                                    {Number(group.happiness_score || 0).toFixed(1)} ({group.total_ratings || 0} ratings)
                                </span>
                            </div>
                            <h1 className="mt-2 font-serif text-2xl font-bold text-[#072B27] sm:text-3xl">
                                {group.group_name}
                            </h1>
                            <p className="mt-1 text-sm text-[#072B27]/75">{group.group_work}</p>
                        </div>

                        <button
                            type="button"
                            disabled={group.member_count < 1}
                            onClick={() => setShowBooking((prev) => !prev)}
                            className="rounded-xl bg-[#E59500] px-6 py-3 text-sm font-bold text-[#072B27] shadow-md transition hover:bg-[#f5a623] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {showBooking ? 'Hide Booking Panel' : 'Book Order'}
                        </button>
                    </div>

                    <div className="mt-5 grid gap-3 rounded-xl bg-[#FAF8F3] p-4 text-xs sm:grid-cols-4">
                        <div>
                            <span className="text-[#072B27]/60">Daily Wage / Sakhi</span>
                            <p className="mt-0.5 font-serif text-base font-bold text-[#072B27]">
                                ₹{Number(group.per_person_daily_wage || 0).toLocaleString('en-IN')}
                            </p>
                        </div>
                        <div>
                            <span className="text-[#072B27]/60">Group Margin</span>
                            <p className="mt-0.5 font-serif text-base font-bold text-[#072B27]">
                                {Number(group.margin_percent || 0)}%
                            </p>
                        </div>
                        <div>
                            <span className="text-[#072B27]/60">Travel Expense</span>
                            <p className="mt-0.5 font-serif text-base font-bold text-[#072B27]">
                                ₹{Number(group.travel_expense || 0).toLocaleString('en-IN')}
                            </p>
                        </div>
                        <div>
                            <span className="text-[#072B27]/60">Initial Advance</span>
                            <p className="mt-0.5 font-serif text-base font-bold text-[#0F8B78]">
                                {Number(group.initial_payment_percent || 30)}% on Approval
                            </p>
                        </div>
                    </div>

                    <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#072B27]/60">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#0F8B78]" />
                        Privacy Protected: Leader contact &amp; UPI QR unlock only after group majority vote approves your order.
                    </p>
                </div>
            </div>

            {error && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {error}
                </div>
            )}

            {bookingResult && (
                <div className="space-y-2 rounded-2xl border border-[#0F8B78]/30 bg-emerald-50 p-5 text-xs text-[#072B27]">
                    <div className="flex items-center gap-2 font-bold text-[#0F8B78]">
                        <CheckCircle2 className="h-5 w-5" />
                        Booking Request Submitted ({bookingResult.order_id})
                    </div>
                    <p>
                        Your booking is now in <strong>pending_leader_review</strong>. Once the SHG Leader launches and passes the worker vote, initial payment will unlock in your Payments page.
                    </p>
                    <button
                        type="button"
                        onClick={() => navigate('/buyer/marketplace/orders')}
                        className="mt-1 rounded-xl bg-[#072B27] px-4 py-2 text-xs font-bold text-white"
                    >
                        Track in My Orders
                    </button>
                </div>
            )}

            {/* Interactive Booking Panel */}
            {showBooking && !bookingResult && (
                <div className="grid gap-6 lg:grid-cols-2">
                    {/* Multi-Date Calendar Picker */}
                    <section className="rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Calendar className="h-4 w-4 text-[#C84B11]" />
                                <h2 className="font-serif text-lg font-bold">Select Service Dates</h2>
                            </div>
                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={prevMonth}
                                    aria-label="Previous month"
                                    className="rounded-lg border border-[#072B27]/15 p-1.5 hover:bg-[#FAF8F3]"
                                >
                                    <ChevronLeft className="h-4 w-4" />
                                </button>
                                <span className="px-2 text-xs font-bold">{monthLabel}</span>
                                <button
                                    type="button"
                                    onClick={nextMonth}
                                    aria-label="Next month"
                                    className="rounded-lg border border-[#072B27]/15 p-1.5 hover:bg-[#FAF8F3]"
                                >
                                    <ChevronRight className="h-4 w-4" />
                                </button>
                            </div>
                        </div>

                        <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-[#072B27]/55">
                            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                                <div key={d}>{d}</div>
                            ))}
                        </div>

                        <div className="mt-2 grid grid-cols-7 gap-1.5">
                            {Array.from({ length: firstWeekday }).map((_, i) => (
                                <div key={`empty-${i}`} />
                            ))}
                            {Array.from({ length: daysInMonth }).map((_, idx) => {
                                const day = idx + 1;
                                const dateStr = formatYmd(calYear, calMonth, day);
                                const isBlocked = unavailableSet.has(dateStr) || dateStr < todayYmd;
                                const isSelected = selectedDates.includes(dateStr);

                                return (
                                    <button
                                        key={dateStr}
                                        type="button"
                                        disabled={isBlocked}
                                        onClick={() => toggleDate(dateStr)}
                                        className={`rounded-xl py-2 text-xs font-bold transition ${
                                            isBlocked
                                                ? 'cursor-not-allowed bg-rose-50 text-rose-300 line-through'
                                                : isSelected
                                                ? 'bg-[#072B27] text-[#F5A623] ring-2 ring-[#E59500]'
                                                : 'bg-[#FAF8F3] text-[#072B27] hover:bg-emerald-50'
                                        }`}
                                    >
                                        {day}
                                    </button>
                                );
                            })}
                        </div>

                        <p className="mt-3 text-[11px] text-[#072B27]/60">
                            Selected: <strong>{selectedDates.length}</strong> day(s) • Red strikethrough dates are unavailable or already booked.
                        </p>
                    </section>

                    {/* Workers & Live Price Calculator */}
                    <section className="flex flex-col justify-between space-y-4 rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm">
                        <div className="space-y-4">
                            <h2 className="font-serif text-lg font-bold">Booking &amp; Price Breakdown</h2>

                            <label className="block text-xs font-semibold text-[#072B27]">
                                Number of Sakhis Needed (Max {group.member_count})
                                <input
                                    type="number"
                                    min={1}
                                    max={Math.max(1, group.member_count)}
                                    value={workersBooked}
                                    onChange={(e) =>
                                        setWorkersBooked(
                                            Math.min(
                                                Math.max(1, group.member_count),
                                                Math.max(1, Number(e.target.value) || 1)
                                            )
                                        )
                                    }
                                    className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                                />
                            </label>

                            <label className="block text-xs font-semibold text-[#072B27]">
                                Task Notes (Optional)
                                <textarea
                                    rows={2}
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    placeholder="Describe work location, timings, or special requirements..."
                                    className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3.5 py-2 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                                />
                            </label>

                            <div className="space-y-2 rounded-xl bg-[#FAF8F3] p-4 text-xs">
                                <div className="flex justify-between">
                                    <span>
                                        Workers × Days × Daily Wage ({workersBooked} × {selectedDates.length} × ₹
                                        {Number(group.per_person_daily_wage || 0)})
                                    </span>
                                    <span className="font-bold">₹{pricing.base.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span>Group Margin ({Number(group.margin_percent || 0)}%)</span>
                                    <span className="font-bold">₹{pricing.marginAmt.toFixed(2)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span>Travel Expense</span>
                                    <span className="font-bold">₹{pricing.travel.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="flex justify-between border-t border-[#072B27]/15 pt-2 text-sm font-bold text-[#072B27]">
                                    <span>Total Price</span>
                                    <span>₹{pricing.total.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="flex justify-between text-[#0F8B78]">
                                    <span>Initial ({Number(group.initial_payment_percent || 30)}% Due After Approval)</span>
                                    <span className="font-bold">₹{pricing.initial.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="flex justify-between text-[#072B27]/70">
                                    <span>Remaining Balance</span>
                                    <span className="font-bold">₹{pricing.remaining.toLocaleString('en-IN')}</span>
                                </div>
                            </div>
                        </div>

                        <button
                            type="button"
                            disabled={submitting || selectedDates.length === 0}
                            onClick={handleConfirmBooking}
                            className="w-full rounded-xl bg-[#E59500] py-3.5 text-sm font-bold text-[#072B27] shadow-md transition hover:bg-[#f5a623] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {submitting ? 'Submitting Booking...' : 'Confirm Booking Request'}
                        </button>
                    </section>
                </div>
            )}
        </div>
    );
}

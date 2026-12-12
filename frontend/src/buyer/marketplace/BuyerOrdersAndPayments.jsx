import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    User,
    Hash,
    Phone,
    MapPin,
    Navigation,
    ShoppingBag,
    CreditCard,
    Star,
    Bot,
    Inbox,
    CheckCircle2,
    Lock,
    Send,
    Mic,
    MicOff,
    Users,
    ArrowRight,
} from 'lucide-react';
import { apiRequest, resolveMediaUrl } from '../../shared/api/client';
import { INDIAN_VOICE_LANGUAGES, useVoiceIO } from '../../shared/hooks/useVoiceIO';

/* 1. BUYER ACCOUNT PAGE */
export function BuyerAccount() {
    const [account, setAccount] = useState(null);

    useEffect(() => {
        apiRequest('/buyer/account')
            .then((data) => setAccount(data.account))
            .catch(() => {});
    }, []);

    const fields = [
        { label: 'Buyer ID', value: account?.id, icon: Hash },
        { label: 'Name', value: account?.name, icon: User },
        { label: 'Phone Number', value: account?.phone_number, icon: Phone },
        { label: 'Address', value: account?.address, icon: MapPin },
        { label: 'Pincode', value: account?.pincode, icon: Navigation },
    ];

    return (
        <div className="space-y-6">
            <div className="rounded-2xl bg-[#072B27] p-6 text-white shadow-md">
                <span className="text-[11px] font-bold uppercase tracking-widest text-[#F5A623]">
                    Buyer Account
                </span>
                <h1 className="mt-1 font-serif text-2xl font-bold">{account?.name || 'Buyer Profile'}</h1>
                <p className="text-xs text-emerald-200/75">ID: {account?.id || '—'}</p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                {fields.map((f) => {
                    const Icon = f.icon;
                    return (
                        <div
                            key={f.label}
                            className="flex items-start gap-3.5 rounded-2xl border border-[#072B27]/12 bg-white p-4 shadow-sm"
                        >
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#072B27]/5 text-[#0F8B78]">
                                <Icon className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#072B27]/60">
                                    {f.label}
                                </p>
                                <p className="mt-1 text-sm font-bold text-[#072B27]">{f.value || '—'}</p>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

/* 2. BUYER ORDERS PAGE (WITH HAPPINESS RATING) */
export function BuyerOrders() {
    const [orders, setOrders] = useState([]);
    const [ratingMap, setRatingMap] = useState({});
    const [notice, setNotice] = useState('');
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let active = true;
        apiRequest('/buyer/orders')
            .then((data) => {
                if (active) setOrders(data.orders || []);
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [refreshKey]);

    const handleSubmitRating = async (orderId) => {
        const rating = Number(ratingMap[orderId] || 0);
        if (rating < 1 || rating > 5) return;
        try {
            await apiRequest(`/buyer/orders/${encodeURIComponent(orderId)}/rate`, {
                method: 'POST',
                body: { rating },
            });
            setNotice(`Thank you! Rated ${orderId} with ${rating} stars.`);
            setRefreshKey((k) => k + 1);
        } catch (err) {
            setNotice(err.message || 'Failed to submit rating.');
        }
    };

    const serviceOrders = orders.filter((o) => o.order_type === 'service_booking' || o.gid);

    return (
        <div className="space-y-6">
            <div>
                <span className="text-xs font-bold uppercase tracking-widest text-[#0F8B78]">
                    Live Order Tracking
                </span>
                <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">My Bookings &amp; Orders</h1>
            </div>

            {notice && (
                <div className="flex items-center gap-2 rounded-xl border border-[#0F8B78]/30 bg-emerald-50 px-4 py-3 text-xs font-semibold text-[#072B27]">
                    <CheckCircle2 className="h-4 w-4 text-[#0F8B78]" />
                    {notice}
                </div>
            )}

            {serviceOrders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#072B27]/20 bg-white p-10 text-center">
                    <ShoppingBag className="mx-auto h-10 w-10 text-[#072B27]/30" />
                    <h2 className="mt-3 font-serif text-lg font-bold">No Bookings Yet</h2>
                    <p className="mt-1 text-xs text-[#072B27]/65">
                        Browse verified SHGs on the SHG Directory tab to place your first service booking.
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    {serviceOrders.map((ord) => {
                        const orderRef = ord.order_id || ord.order_code || ord.id;
                        const canRate = ['settled', 'SETTLED', 'DELIVERED'].includes(ord.status);
                        return (
                            <div
                                key={ord.id || orderRef}
                                className="space-y-4 rounded-2xl border border-[#072B27]/12 bg-white p-5 shadow-sm"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#072B27]/10 pb-3">
                                    <div>
                                        <span className="font-mono text-xs font-bold text-[#0F8B78]">
                                            {orderRef}
                                        </span>
                                        <h2 className="font-serif text-lg font-bold">
                                            {ord.group_name || ord.title}
                                        </h2>
                                        <p className="text-xs text-[#072B27]/65">
                                            {ord.group_work || ord.category}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                                        <span className="rounded-full bg-[#072B27] px-3 py-1 text-white">
                                            Order: {ord.status}
                                        </span>
                                        <span className="rounded-full bg-amber-50 px-3 py-1 text-[#C84B11]">
                                            Delivery: {ord.delivery_status || 'pending'}
                                        </span>
                                    </div>
                                </div>

                                <div className="grid gap-3 text-xs sm:grid-cols-4">
                                    <div>
                                        <span className="text-[#072B27]/60">Workers Booked</span>
                                        <p className="font-bold">{ord.workers_booked || ord.quantity} Sakhis</p>
                                    </div>
                                    <div>
                                        <span className="text-[#072B27]/60">Booked Dates</span>
                                        <p className="font-mono font-bold">
                                            {Array.isArray(ord.booked_dates) && ord.booked_dates.length > 0
                                                ? ord.booked_dates.join(', ')
                                                : '—'}
                                        </p>
                                    </div>
                                    <div>
                                        <span className="text-[#072B27]/60">Total / Paid</span>
                                        <p className="font-bold text-[#0F8B78]">
                                            ₹{Number(ord.total_price || ord.total_buyer_payable || 0).toLocaleString('en-IN')} / ₹
                                            {Number(ord.amount_paid || 0).toLocaleString('en-IN')}
                                        </p>
                                    </div>
                                    <div>
                                        <span className="text-[#072B27]/60">Remaining</span>
                                        <p className="font-bold text-[#C84B11]">
                                            ₹{Number(ord.remaining_amount || 0).toLocaleString('en-IN')}
                                        </p>
                                    </div>
                                </div>

                                {canRate && ord.gid && (
                                    <div className="rounded-xl border border-[#E59500]/30 bg-[#FAF8F3] p-4">
                                        {ord.buyer_rating ? (
                                            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F8B78]">
                                                <Star className="h-4 w-4 fill-[#E59500] text-[#E59500]" />
                                                You rated this SHG {ord.buyer_rating}/5
                                            </p>
                                        ) : (
                                            <div className="flex flex-wrap items-center justify-between gap-3">
                                                <span className="text-xs font-bold text-[#072B27]">
                                                    Rate SHG Happiness Score:
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                    {[1, 2, 3, 4, 5].map((star) => (
                                                        <button
                                                            key={star}
                                                            type="button"
                                                            onClick={() =>
                                                                setRatingMap((prev) => ({ ...prev, [orderRef]: star }))
                                                            }
                                                            className="p-1"
                                                        >
                                                            <Star
                                                                className={`h-5 w-5 ${
                                                                    (ratingMap[orderRef] || 0) >= star
                                                                        ? 'fill-[#E59500] text-[#E59500]'
                                                                        : 'text-[#072B27]/25'
                                                                }`}
                                                            />
                                                        </button>
                                                    ))}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleSubmitRating(orderRef)}
                                                        className="ml-2 rounded-lg bg-[#072B27] px-3 py-1.5 text-xs font-bold text-white"
                                                    >
                                                        Submit
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

/* 3. BUYER PAYMENTS PAGE (TWO-STAGE UPI QR + UTR SUBMISSION) */
export function BuyerPayments() {
    const [payments, setPayments] = useState([]);
    const [utrInputs, setUtrInputs] = useState({});
    const [notice, setNotice] = useState('');
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let active = true;
        apiRequest('/buyer/payments')
            .then((data) => {
                if (active) setPayments(data.payments || []);
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [refreshKey]);

    const handleMarkPaid = async (orderId, paymentStage) => {
        const utr = String(utrInputs[`${orderId}-${paymentStage}`] || '').trim();
        if (!utr) {
            setNotice('Please enter your UPI UTR / Transaction Reference number.');
            return;
        }
        try {
            await apiRequest(`/buyer/orders/${encodeURIComponent(orderId)}/pay`, {
                method: 'POST',
                body: { paymentStage, utr },
            });
            setNotice(`${paymentStage === 'initial' ? 'Initial' : 'Final'} UTR submitted for Leader verification.`);
            setRefreshKey((k) => k + 1);
        } catch (err) {
            setNotice(err.message || 'Failed to submit payment UTR.');
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <span className="text-xs font-bold uppercase tracking-widest text-[#C84B11]">
                    Two-Stage UPI Settlement
                </span>
                <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">Payments</h1>
            </div>

            {notice && (
                <div className="flex items-center gap-2 rounded-xl border border-[#0F8B78]/30 bg-emerald-50 px-4 py-3 text-xs font-semibold text-[#072B27]">
                    <CheckCircle2 className="h-4 w-4 text-[#0F8B78]" />
                    {notice}
                </div>
            )}

            {payments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#072B27]/20 bg-white p-10 text-center">
                    <CreditCard className="mx-auto h-10 w-10 text-[#072B27]/30" />
                    <h2 className="mt-3 font-serif text-lg font-bold">No Payment Records</h2>
                    <p className="mt-1 text-xs text-[#072B27]/65">
                        Place a service booking first. Leader UPI QR details unlock here after SHG majority approval.
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    {payments.map((p) => {
                        const activeStage =
                            p.initial_payment_status === 'pending'
                                ? 'initial'
                                : p.final_payment_status === 'pending'
                                ? 'final'
                                : null;

                        return (
                            <div
                                key={p.order_id}
                                className="space-y-4 rounded-2xl border border-[#072B27]/12 bg-white p-5 shadow-sm"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#072B27]/10 pb-3">
                                    <div>
                                        <span className="font-mono text-xs font-bold text-[#0F8B78]">
                                            {p.order_id}
                                        </span>
                                        <h2 className="font-serif text-lg font-bold">{p.group_name}</h2>
                                    </div>
                                    <span className="rounded-full bg-[#FAF8F3] px-3 py-1 text-xs font-bold text-[#072B27]">
                                        {p.status}
                                    </span>
                                </div>

                                <div className="grid gap-3 text-xs sm:grid-cols-3">
                                    <div className="rounded-xl bg-[#FAF8F3] p-3">
                                        <span className="text-[#072B27]/60">Total Price</span>
                                        <p className="mt-0.5 font-serif text-base font-bold">
                                            ₹{p.total_price.toLocaleString('en-IN')}
                                        </p>
                                    </div>
                                    <div className="rounded-xl bg-emerald-50 p-3">
                                        <span className="text-[#072B27]/60">Amount Paid</span>
                                        <p className="mt-0.5 font-serif text-base font-bold text-[#0F8B78]">
                                            ₹{p.amount_paid.toLocaleString('en-IN')}
                                        </p>
                                    </div>
                                    <div className="rounded-xl bg-amber-50 p-3">
                                        <span className="text-[#072B27]/60">Remaining to Pay</span>
                                        <p className="mt-0.5 font-serif text-base font-bold text-[#C84B11]">
                                            ₹{p.remaining_amount.toLocaleString('en-IN')}
                                        </p>
                                    </div>
                                </div>

                                {!p.upi_id && !p.upi_qr_url ? (
                                    <div className="flex items-center gap-2 rounded-xl border border-dashed border-[#072B27]/20 bg-[#FAF8F3] p-4 text-xs text-[#072B27]/65">
                                        <Lock className="h-4 w-4 text-[#C84B11]" />
                                        Leader UPI QR and contact phone remain locked until SHG majority vote approves this booking.
                                    </div>
                                ) : activeStage ? (
                                    <div className="grid gap-4 rounded-xl border border-[#E59500]/35 bg-[#FAF8F3] p-4 sm:grid-cols-2 sm:items-center">
                                        <div className="flex items-center gap-4">
                                            {p.upi_qr_url && (
                                                <img
                                                    src={resolveMediaUrl(p.upi_qr_url)}
                                                    alt="Leader UPI QR"
                                                    className="h-28 w-28 rounded-xl border border-[#072B27]/15 bg-white object-contain p-1"
                                                />
                                            )}
                                            <div className="space-y-1 text-xs">
                                                <p className="font-bold uppercase tracking-wider text-[#C84B11]">
                                                    {activeStage === 'initial'
                                                        ? `Initial Payment Due: ₹${p.initial_amount.toLocaleString('en-IN')}`
                                                        : `Final Payment Due: ₹${p.remaining_amount.toLocaleString('en-IN')}`}
                                                </p>
                                                <p>
                                                    UPI ID: <strong className="font-mono">{p.upi_id || '—'}</strong>
                                                </p>
                                                <p>
                                                    Leader Contact: <strong>{p.leader_phone || '—'}</strong>
                                                </p>
                                            </div>
                                        </div>

                                        <div className="space-y-2">
                                            <input
                                                type="text"
                                                value={utrInputs[`${p.order_id}-${activeStage}`] || ''}
                                                onChange={(e) =>
                                                    setUtrInputs((prev) => ({
                                                        ...prev,
                                                        [`${p.order_id}-${activeStage}`]: e.target.value,
                                                    }))
                                                }
                                                placeholder="Enter 12-digit UPI UTR Reference"
                                                className="w-full rounded-xl border border-[#072B27]/20 bg-white px-3.5 py-2.5 text-xs outline-none focus:border-[#0F8B78]"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => handleMarkPaid(p.order_id, activeStage)}
                                                className="w-full rounded-xl bg-[#E59500] py-2.5 text-xs font-bold text-[#072B27] transition hover:bg-[#f5a623]"
                                            >
                                                Mark Payment Done
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="text-xs font-medium text-[#072B27]/70">
                                        Initial: <strong>{p.initial_payment_status}</strong> • Final:{' '}
                                        <strong>{p.final_payment_status}</strong>
                                        {p.leader_phone && ` • Leader Phone: ${p.leader_phone}`}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

/* 4. BUYER SMART SHG DISCOVERY ASSISTANT */
export function BuyerAIAssistant({ onSelectShg }) {
    const navigate = useNavigate();
    const { language, setLanguage, listening, startListening, stopListening } = useVoiceIO('en-IN');

    const [prompt, setPrompt] = useState('');
    const [messages, setMessages] = useState([]);
    const [sending, setSending] = useState(false);

    const sendPrompt = async (textToSend) => {
        const trimmed = String(textToSend || '').trim();
        if (!trimmed || sending) return;

        setMessages((prev) => [...prev, { id: Date.now(), sender: 'buyer', text: trimmed }]);
        setPrompt('');
        setSending(true);

        try {
            const data = await apiRequest('/agents/buyer/chat', {
                method: 'POST',
                body: { message: trimmed, language },
            });
            setMessages((prev) => [
                ...prev,
                {
                    id: Date.now() + 1,
                    sender: 'ai',
                    text: data.reply || '',
                    matchedGroups: data.matchedGroups || [],
                },
            ]);
        } catch (err) {
            setMessages((prev) => [
                ...prev,
                {
                    id: Date.now() + 1,
                    sender: 'ai',
                    text: err.message || 'Unable to reach Buyer AI assistant.',
                    isError: true,
                },
            ]);
        } finally {
            setSending(false);
        }
    };

    const handleSend = (e) => {
        e.preventDefault();
        sendPrompt(prompt);
    };

    const handleToggleMic = () => {
        if (listening) {
            stopListening();
            return;
        }
        startListening(
            (transcript) => {
                setPrompt(transcript);
                sendPrompt(transcript);
            },
            (errMsg) => {
                setMessages((prev) => [
                    ...prev,
                    { id: Date.now(), sender: 'ai', text: errMsg, isError: true },
                ]);
            }
        );
    };

    return (
        <div className="flex h-[calc(100vh-11.5rem)] min-h-[480px] flex-col overflow-hidden rounded-2xl border border-[#072B27]/12 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#072B27] px-5 py-3.5 text-white">
                <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E59500] text-[#072B27]">
                        <Bot className="h-5 w-5" />
                    </div>
                    <div>
                        <h1 className="font-serif text-lg font-bold">Buyer AI Assistant</h1>
                        <p className="text-[11px] text-emerald-200/80">
                            Lyzr AI Smart SHG Discovery (Live PostgreSQL Catalog)
                        </p>
                    </div>
                </div>

                <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    aria-label="Voice language"
                    className="rounded-lg border border-white/20 bg-[#0D3F39] px-2.5 py-1.5 text-[11px] font-semibold text-white outline-none"
                >
                    {INDIAN_VOICE_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                            {l.label}
                        </option>
                    ))}
                </select>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto bg-[#FAF8F3]/60 p-4">
                {messages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center text-center text-[#072B27]/60">
                        <Inbox className="h-10 w-10 text-[#0F8B78]/45" />
                        <p className="mt-2 text-sm font-semibold text-[#072B27]">
                            Find the Right Self-Help Group
                        </p>
                        <p className="mt-1 max-w-md text-xs">
                            Describe the craft, quantity, food items, event catering, or Assam Kamrup block you need. Ask in English, Hindi, Assamese, or any supported regional language.
                        </p>
                    </div>
                ) : (
                    messages.map((m) => (
                        <div
                            key={m.id}
                            className={`flex flex-col ${m.sender === 'buyer' ? 'items-end' : 'items-start'}`}
                        >
                            <div
                                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs shadow-xs ${
                                    m.sender === 'buyer'
                                        ? 'bg-[#072B27] text-white'
                                        : m.isError
                                        ? 'border border-rose-200 bg-rose-50 text-rose-800'
                                        : 'border border-[#072B27]/10 bg-white text-[#072B27]'
                                }`}
                            >
                                <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                            </div>

                            {Array.isArray(m.matchedGroups) && m.matchedGroups.length > 0 && (
                                <div className="mt-2 grid w-full max-w-[85%] gap-2 sm:grid-cols-2">
                                    {m.matchedGroups.map((g) => (
                                        <div
                                            key={g.gid || g.shg_id}
                                            className="rounded-xl border border-[#0F8B78]/25 bg-white p-3 text-xs shadow-xs"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-serif font-bold text-[#072B27]">
                                                    {g.group_name || g.shg_name}
                                                </span>
                                                <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#C84B11]">
                                                    <Star className="h-3 w-3 fill-[#E59500] text-[#E59500]" />
                                                    {Number(g.happiness_score || 0).toFixed(1)}
                                                </span>
                                            </div>
                                            <p className="mt-1 line-clamp-2 text-[11px] text-[#072B27]/65">
                                                {g.group_work}
                                            </p>
                                            <div className="mt-2 flex items-center justify-between text-[11px] font-semibold">
                                                <span className="inline-flex items-center gap-1 text-[#0F8B78]">
                                                    <Users className="h-3 w-3" /> {g.member_count} Sakhis
                                                </span>
                                                <span>₹{Number(g.per_person_daily_wage || 0)}/day</span>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (onSelectShg) {
                                                        onSelectShg(g);
                                                    } else if (g.gid) {
                                                        navigate(`/buyer/marketplace/group/${g.gid}`);
                                                    } else {
                                                        navigate('/buyer');
                                                    }
                                                }}
                                                className="mt-2.5 inline-flex w-full items-center justify-center gap-1 rounded-lg bg-[#E59500] py-1.5 text-[11px] font-bold text-[#072B27] hover:bg-[#f5a623]"
                                            >
                                                {g.gid ? 'View & Book SHG' : 'Open in Bulk Matching'}{' '}
                                                <ArrowRight className="h-3 w-3" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))
                )}
            </div>

            <form
                onSubmit={handleSend}
                className="flex items-center gap-2 border-t border-[#072B27]/10 bg-white p-3"
            >
                <button
                    type="button"
                    onClick={handleToggleMic}
                    aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
                        listening
                            ? 'bg-rose-600 text-white animate-pulse'
                            : 'border border-[#072B27]/15 bg-[#FAF8F3] text-[#072B27] hover:bg-emerald-50'
                    }`}
                >
                    {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <input
                    type="text"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Ask SakhiSetu AI to find a Sakhi SHG or bamboo/food cluster..."
                    className="flex-1 rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3.5 py-2.5 text-xs outline-none focus:border-[#0F8B78] focus:bg-white"
                />
                <button
                    type="submit"
                    disabled={sending || !prompt.trim()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#072B27] px-4 text-xs font-bold text-white transition hover:bg-[#0D3F39] disabled:opacity-50"
                >
                    <Send className="h-3.5 w-3.5" />
                    {sending ? '...' : 'Ask AI'}
                </button>
            </form>
        </div>
    );
}

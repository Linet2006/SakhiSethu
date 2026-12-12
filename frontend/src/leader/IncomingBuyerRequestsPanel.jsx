import { useState } from 'react';
import {
    AlertCircle,
    Calendar,
    Camera,
    CheckCircle2,
    ExternalLink,
    FileText,
    IndianRupee,
    Loader2,
    MapPin,
    PackageCheck,
    RefreshCw,
    Send,
    ShieldCheck,
    ShoppingBag,
    Truck,
} from 'lucide-react';
import { useGroupSync } from '../shared/context/GroupSyncContext';

const STATUS_BADGE_MAP = {
    OPEN_FOR_MATCH: 'bg-slate-100 text-slate-700 border-slate-200',
    QUOTED: 'bg-sky-50 text-sky-800 border-sky-200',
    SAMPLE_PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
    SAMPLE_APPROVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    SHG_VOTING: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    ESCROW_PENDING: 'bg-orange-50 text-orange-800 border-orange-200',
    IN_PRODUCTION: 'bg-emerald-50 text-[#0F8B78] border-[#0F8B78]/30',
    QUALITY_GATE: 'bg-emerald-100 text-[#072B27] border-[#072B27]/25',
    DISPATCHED: 'bg-sky-100 text-sky-900 border-sky-300',
    DELIVERED: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    SETTLED: 'bg-[#072B27] text-white border-[#072B27]',
    DISPUTED: 'bg-rose-50 text-rose-800 border-rose-200',
};

function classifyMediaType(url) {
    const clean = String(url || '').toLowerCase().split('?')[0];
    if (clean.endsWith('.pdf')) return 'pdf';
    if (/\.(mp4|mov)$/.test(clean) || (clean.endsWith('.webm') && !clean.includes('voice') && !clean.includes('aud'))) {
        return 'video';
    }
    if (/\.(wav|mp3|m4a|ogg)$/.test(clean) || clean.includes('voice') || clean.includes('audio')) {
        return 'audio';
    }
    return 'image';
}

function BuyerRequestCard({ request }) {
    const { submitBuyerRequestQuote, submitBuyerSample, dispatchBuyerOrder } = useGroupSync();
    const order = request.order || {};
    const buyer = request.buyer || {};
    const spec = request.specification || {};
    const mediaUrls = Array.isArray(spec.reference_media_urls) ? spec.reference_media_urls : [];
    const samples = Array.isArray(request.samples) ? request.samples : [];
    const delivery = request.delivery || null;

    // Contextual form states
    const [matCost, setMatCost] = useState(
        request.material_cost_per_unit != null ? String(request.material_cost_per_unit) : ''
    );
    const [labCost, setLabCost] = useState(
        request.labour_cost_per_unit != null ? String(request.labour_cost_per_unit) : ''
    );
    const [marginCost, setMarginCost] = useState(
        request.shg_margin_per_unit != null ? String(request.shg_margin_per_unit) : ''
    );
    const [deliveryDate, setDeliveryDate] = useState(
        request.proposed_delivery_date
            ? String(request.proposed_delivery_date).slice(0, 10)
            : order.target_deadline
              ? String(order.target_deadline).slice(0, 10)
              : ''
    );
    const [quoteNotes, setQuoteNotes] = useState('');

    // Sample upload form state
    const [sampleFile, setSampleFile] = useState(null);
    const [sampleTracking, setSampleTracking] = useState('');
    const [sampleNotes, setSampleNotes] = useState('');

    // Dispatch form state
    const [logisticsPartner, setLogisticsPartner] = useState('India Post Business Parcel');
    const [trackingNumber, setTrackingNumber] = useState('');
    const [qcPassedUnits, setQcPassedUnits] = useState(String(order.quantity || ''));

    const [submitting, setSubmitting] = useState('');
    const [feedbackMsg, setFeedbackMsg] = useState(null);

    const calcUnitPrice =
        (Number(matCost) || 0) + (Number(labCost) || 0) + (Number(marginCost) || 0);
    const calcTotalPayout = calcUnitPrice * (Number(order.quantity) || 0);

    const canSubmitQuote =
        ['SENT', 'DRAFT', 'REVISED'].includes(request.quote_status) &&
        ['OPEN_FOR_MATCH', 'QUOTED'].includes(order.status);
    const canUploadSample = order.status === 'SAMPLE_PENDING';
    const canDispatchOrder =
        order.status === 'IN_PRODUCTION' || order.status === 'QUALITY_GATE';

    const latestSample = samples.length > 0 ? samples[samples.length - 1] : null;

    const handleQuoteSubmit = async (e) => {
        e.preventDefault();
        if (calcUnitPrice <= 0) {
            setFeedbackMsg({ type: 'error', text: 'Enter positive Material, Labour, and Margin values.' });
            return;
        }
        setSubmitting('quote');
        setFeedbackMsg(null);
        try {
            await submitBuyerRequestQuote(request.quote_id, {
                material_cost_per_unit: Number(matCost) || 0,
                labour_cost_per_unit: Number(labCost) || 0,
                shg_margin_per_unit: Number(marginCost) || 0,
                proposed_delivery_date: deliveryDate || null,
                notes: quoteNotes.trim() || null,
            });
            setFeedbackMsg({
                type: 'success',
                text: `Quote ₹${calcUnitPrice.toFixed(2)}/unit sent live to ${buyer.contact_name || 'Buyer'}.`,
            });
        } catch (err) {
            setFeedbackMsg({ type: 'error', text: err.message || 'Failed to submit quote.' });
        } finally {
            setSubmitting('');
        }
    };

    const handleSampleSubmit = async (e) => {
        e.preventDefault();
        if (!sampleFile) {
            setFeedbackMsg({ type: 'error', text: 'Select a sample photo (JPG, PNG, WebP, or PDF) to upload.' });
            return;
        }
        setSubmitting('sample');
        setFeedbackMsg(null);
        try {
            await submitBuyerSample(order.id, {
                file: sampleFile,
                tracking_number: sampleTracking.trim() || null,
                notes: sampleNotes.trim() || null,
            });
            setSampleFile(null);
            setSampleTracking('');
            setSampleNotes('');
            setFeedbackMsg({
                type: 'success',
                text: `Sample photo uploaded to Supabase Storage and sent to ${buyer.contact_name || 'Buyer'}.`,
            });
        } catch (err) {
            setFeedbackMsg({ type: 'error', text: err.message || 'Failed to upload sample proof.' });
        } finally {
            setSubmitting('');
        }
    };

    const handleDispatchSubmit = async (e) => {
        e.preventDefault();
        if (!logisticsPartner.trim() || !trackingNumber.trim()) {
            setFeedbackMsg({ type: 'error', text: 'Enter Logistics Partner and Tracking Number.' });
            return;
        }
        setSubmitting('dispatch');
        setFeedbackMsg(null);
        try {
            await dispatchBuyerOrder(order.id, {
                logistics_partner: logisticsPartner.trim(),
                tracking_number: trackingNumber.trim(),
                qc_passed_units: Number(qcPassedUnits) || Number(order.quantity) || 0,
            });
            setFeedbackMsg({
                type: 'success',
                text: `Dispatched ${order.order_code} via ${logisticsPartner.trim()}.`,
            });
        } catch (err) {
            setFeedbackMsg({ type: 'error', text: err.message || 'Failed to dispatch order.' });
        } finally {
            setSubmitting('');
        }
    };

    return (
        <div className="rounded-2xl border border-[#072B27]/12 bg-[#FAF8F3]/60 p-4 sm:p-5 space-y-4">
            {/* Header Strip */}
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#072B27] px-2 py-0.5 font-mono text-[11px] font-bold text-[#F5A623]">
                            {order.order_code || request.order_code}
                        </span>
                        <span className="rounded-full border border-[#072B27]/15 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#072B27]">
                            {order.category || 'BULK'}
                        </span>
                        <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                STATUS_BADGE_MAP[order.status] || STATUS_BADGE_MAP.OPEN_FOR_MATCH
                            }`}
                        >
                            Order: {order.status}
                        </span>
                        <span className="rounded-full border border-[#072B27]/15 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#072B27]/75">
                            Quote: {request.quote_status}
                        </span>
                    </div>
                    <h3 className="font-serif text-base sm:text-lg font-bold text-[#072B27]">
                        {order.title || 'Bulk SHG Requirement'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#072B27]/75">
                        <span className="font-semibold text-[#072B27]">
                            Buyer: {buyer.contact_name || 'Verified Buyer'}
                        </span>
                        {(buyer.city || buyer.state) && (
                            <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 text-[#0F8B78]" />
                                {[buyer.city, buyer.state].filter(Boolean).join(', ')}
                            </span>
                        )}
                        <span className="font-semibold text-[#072B27] tabular-nums">
                            Qty: {Number(order.quantity || 0).toLocaleString('en-IN')} units
                        </span>
                        {order.target_deadline && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                                <Calendar className="h-3.5 w-3.5 text-[#C84B11]" />
                                Deadline: {String(order.target_deadline).slice(0, 10)}
                            </span>
                        )}
                    </div>
                </div>

                {request.unit_price > 0 && (
                    <div className="rounded-xl border border-[#072B27]/12 bg-white px-3.5 py-2 text-right">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#072B27]/60">
                            {request.quote_status === 'ACCEPTED' ? 'Agreed Price' : 'Current Quote'}
                        </div>
                        <div className="font-serif text-lg font-bold text-[#0F8B78] tabular-nums">
                            ₹{Number(request.unit_price).toLocaleString('en-IN')}/unit
                        </div>
                    </div>
                )}
            </div>

            {/* Reference Specs + Uploaded Media Gallery */}
            {(spec.description || mediaUrls.length > 0) && (
                <div className="rounded-xl border border-[#072B27]/10 bg-white p-3.5 space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#072B27]/65">
                        Buyer Specification &amp; Reference Media
                    </div>
                    {spec.description && (
                        <p className="text-xs leading-relaxed text-[#072B27]/85">{spec.description}</p>
                    )}

                    {mediaUrls.length > 0 && (
                        <div className="grid gap-3 sm:grid-cols-2">
                            {mediaUrls.map((url, idx) => {
                                const kind = classifyMediaType(url);
                                const filename = String(url).split('/').pop()?.split('?')[0] || `attachment-${idx + 1}`;

                                if (kind === 'image') {
                                    return (
                                        <a
                                            key={`${url}-${idx}`}
                                            href={url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="flex items-center gap-3 rounded-xl border border-[#072B27]/12 bg-[#FAF8F3] p-2 hover:border-[#0F8B78] transition"
                                        >
                                            <img
                                                src={url}
                                                alt={filename}
                                                className="h-14 w-14 rounded-lg object-cover border border-[#072B27]/10 shrink-0"
                                            />
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate text-xs font-semibold text-[#072B27]">
                                                    {filename}
                                                </div>
                                                <div className="text-[10px] text-[#0F8B78] inline-flex items-center gap-1 mt-0.5">
                                                    Open reference image <ExternalLink className="h-3 w-3" />
                                                </div>
                                            </div>
                                        </a>
                                    );
                                }

                                if (kind === 'video') {
                                    return (
                                        <div
                                            key={`${url}-${idx}`}
                                            className="rounded-xl border border-[#072B27]/12 bg-[#FAF8F3] p-2.5 space-y-1.5"
                                        >
                                            <div className="truncate text-[11px] font-semibold text-[#072B27]">
                                                Video Brief: {filename}
                                            </div>
                                            <video
                                                controls
                                                src={url}
                                                className="w-full max-h-40 rounded-lg bg-black"
                                            />
                                        </div>
                                    );
                                }

                                if (kind === 'audio') {
                                    return (
                                        <div
                                            key={`${url}-${idx}`}
                                            className="rounded-xl border border-[#072B27]/12 bg-[#FAF8F3] p-2.5 space-y-1.5"
                                        >
                                            <div className="truncate text-[11px] font-semibold text-[#072B27]">
                                                Buyer Voice Note: {filename}
                                            </div>
                                            <audio controls src={url} className="w-full h-9" />
                                        </div>
                                    );
                                }

                                return (
                                    <a
                                        key={`${url}-${idx}`}
                                        href={url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex items-center gap-2.5 rounded-xl border border-[#072B27]/12 bg-[#FAF8F3] px-3 py-2.5 text-xs font-semibold text-[#072B27] hover:border-[#0F8B78]"
                                    >
                                        <FileText className="h-4 w-4 text-[#C84B11] shrink-0" />
                                        <span className="truncate flex-1">{filename}</span>
                                        <ExternalLink className="h-3.5 w-3.5 text-[#0F8B78] shrink-0" />
                                    </a>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {/* Status Feedback */}
            {feedbackMsg && (
                <div
                    className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                        feedbackMsg.type === 'error'
                            ? 'border-rose-300 bg-rose-50 text-rose-800'
                            : 'border-[#0F8B78]/30 bg-emerald-50 text-[#072B27]'
                    }`}
                >
                    {feedbackMsg.type === 'error' ? (
                        <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                    ) : (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F8B78]" />
                    )}
                    <span>{feedbackMsg.text}</span>
                </div>
            )}

            {/* ACTION 1: Submit Itemized Quote */}
            {canSubmitQuote && (
                <form
                    onSubmit={handleQuoteSubmit}
                    className="rounded-xl border border-[#0F8B78]/25 bg-white p-4 space-y-3"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-[#072B27] flex items-center gap-1.5">
                            <IndianRupee className="h-4 w-4 text-[#0F8B78]" />
                            Submit / Update Itemized SHG Quote
                        </div>
                        <span className="text-xs font-bold text-[#0F8B78] tabular-nums">
                            Unit Price: ₹{calcUnitPrice.toFixed(2)} • Payout Est: ₹
                            {calcTotalPayout.toLocaleString('en-IN')}
                        </span>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-4">
                        <label className="block text-[11px] font-semibold text-[#072B27]">
                            Material Cost / Unit (₹)
                            <input
                                type="number"
                                step="0.5"
                                min="0"
                                required
                                value={matCost}
                                onChange={(e) => setMatCost(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-[#072B27]/20 bg-[#FAF8F3] px-2.5 py-1.5 text-xs focus:border-[#0F8B78] focus:bg-white focus:outline-none tabular-nums"
                            />
                        </label>
                        <label className="block text-[11px] font-semibold text-[#072B27]">
                            Labour Cost / Unit (₹)
                            <input
                                type="number"
                                step="0.5"
                                min="0"
                                required
                                value={labCost}
                                onChange={(e) => setLabCost(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-[#072B27]/20 bg-[#FAF8F3] px-2.5 py-1.5 text-xs focus:border-[#0F8B78] focus:bg-white focus:outline-none tabular-nums"
                            />
                        </label>
                        <label className="block text-[11px] font-semibold text-[#072B27]">
                            SHG Margin / Unit (₹)
                            <input
                                type="number"
                                step="0.5"
                                min="0"
                                required
                                value={marginCost}
                                onChange={(e) => setMarginCost(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-[#072B27]/20 bg-[#FAF8F3] px-2.5 py-1.5 text-xs focus:border-[#0F8B78] focus:bg-white focus:outline-none tabular-nums"
                            />
                        </label>
                        <label className="block text-[11px] font-semibold text-[#072B27]">
                            Proposed Delivery Date
                            <input
                                type="date"
                                value={deliveryDate}
                                onChange={(e) => setDeliveryDate(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-[#072B27]/20 bg-[#FAF8F3] px-2.5 py-1.5 text-xs focus:border-[#0F8B78] focus:bg-white focus:outline-none"
                            />
                        </label>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                            type="text"
                            value={quoteNotes}
                            onChange={(e) => setQuoteNotes(e.target.value)}
                            placeholder="Optional SHG note (e.g., Grade-A bamboo weaving, ready in 10 days)"
                            className="flex-1 rounded-lg border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2 text-xs focus:border-[#0F8B78] focus:bg-white focus:outline-none"
                        />
                        <button
                            type="submit"
                            disabled={submitting === 'quote'}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#072B27] px-4 py-2 text-xs font-bold text-white hover:bg-[#0D3F39] disabled:opacity-60 transition shrink-0"
                        >
                            {submitting === 'quote' ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <Send className="h-3.5 w-3.5 text-[#F5A623]" />
                            )}
                            {submitting === 'quote' ? 'Submitting...' : 'Submit Itemized Quote'}
                        </button>
                    </div>
                </form>
            )}

            {/* ACTION 2: Upload Sample Proof */}
            {canUploadSample && (
                <div className="rounded-xl border border-amber-300 bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-[#072B27] flex items-center gap-1.5">
                            <Camera className="h-4 w-4 text-[#C84B11]" />
                            Pre-Escrow Sample Gate ({samples.length} round{samples.length === 1 ? '' : 's'} submitted)
                        </div>
                        {latestSample && (
                            <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                                Latest v{latestSample.version_number}: {latestSample.sample_status}
                            </span>
                        )}
                    </div>

                    {samples.length > 0 && (
                        <div className="space-y-2">
                            {samples.map((smp) => (
                                <div
                                    key={smp.id}
                                    className="rounded-lg border border-[#072B27]/10 bg-[#FAF8F3] px-3 py-2 text-xs space-y-1"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-semibold text-[#072B27]">
                                            Sample v{smp.version_number} • {smp.sample_status}
                                        </span>
                                        {smp.courier_tracking_id && (
                                            <span className="font-mono text-[11px] text-[#072B27]/70">
                                                Tracking: {smp.courier_tracking_id}
                                            </span>
                                        )}
                                    </div>
                                    {smp.buyer_feedback && (
                                        <div className="rounded bg-amber-100/80 px-2.5 py-1 text-[11px] text-amber-950">
                                            <strong>Buyer Feedback / Revision Note:</strong> {smp.buyer_feedback}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}

                    <form onSubmit={handleSampleSubmit} className="space-y-3 pt-1">
                        <div className="grid gap-3 sm:grid-cols-3">
                            <label className="block text-[11px] font-semibold text-[#072B27]">
                                Sample Proof Photo / PDF *
                                <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                                    onChange={(e) => setSampleFile(e.target.files?.[0] || null)}
                                    className="mt-1 block w-full text-xs file:mr-2 file:rounded-lg file:border-0 file:bg-[#072B27] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#0D3F39]"
                                />
                            </label>
                            <label className="block text-[11px] font-semibold text-[#072B27]">
                                Tracking ID (Optional)
                                <input
                                    type="text"
                                    value={sampleTracking}
                                    onChange={(e) => setSampleTracking(e.target.value)}
                                    placeholder="e.g., INDPOST-88412"
                                    className="mt-1 w-full rounded-lg border border-[#072B27]/20 bg-[#FAF8F3] px-2.5 py-1.5 text-xs focus:border-[#0F8B78] focus:bg-white focus:outline-none"
                                />
                            </label>
                            <label className="block text-[11px] font-semibold text-[#072B27]">
                                Notes (Optional)
                                <input
                                    type="text"
                                    value={sampleNotes}
                                    onChange={(e) => setSampleNotes(e.target.value)}
                                    placeholder="Finished sample ready for buyer inspection"
                                    className="mt-1 w-full rounded-lg border border-[#072B27]/20 bg-[#FAF8F3] px-2.5 py-1.5 text-xs focus:border-[#0F8B78] focus:bg-white focus:outline-none"
                                />
                            </label>
                        </div>

                        <div className="flex justify-end">
                            <button
                                type="submit"
                                disabled={submitting === 'sample'}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E59500] px-4 py-2 text-xs font-bold text-[#072B27] hover:bg-[#f5a623] disabled:opacity-60 transition"
                            >
                                {submitting === 'sample' ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                    <Camera className="h-3.5 w-3.5" />
                                )}
                                {submitting === 'sample'
                                    ? 'Uploading to Supabase...'
                                    : 'Upload Sample Proof Photo'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* ACTION 3: Dispatch Order */}
            {canDispatchOrder && (
                <form
                    onSubmit={handleDispatchSubmit}
                    className="rounded-xl border border-[#0F8B78]/35 bg-white p-4 space-y-3"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-[#072B27] flex items-center gap-1.5">
                            <Truck className="h-4 w-4 text-[#0F8B78]" />
                            Escrow Funded — Complete QC &amp; Dispatch Batch
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                            <ShieldCheck className="h-3 w-3" /> Raw Material Unlocked
                        </span>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                        <label className="block text-[11px] font-semibold text-[#072B27]">
                            Logistics Partner *
                            <input
                                type="text"
                                required
                                value={logisticsPartner}
                                onChange={(e) => setLogisticsPartner(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-[#072B27]/20 bg-[#FAF8F3] px-2.5 py-1.5 text-xs focus:border-[#0F8B78] focus:bg-white focus:outline-none"
                            />
                        </label>
                        <label className="block text-[11px] font-semibold text-[#072B27]">
                            Tracking Number *
                            <input
                                type="text"
                                required
                                value={trackingNumber}
                                onChange={(e) => setTrackingNumber(e.target.value)}
                                placeholder="e.g., TRK-KAMRUP-9021"
                                className="mt-1 w-full rounded-lg border border-[#072B27]/20 bg-[#FAF8F3] px-2.5 py-1.5 text-xs focus:border-[#0F8B78] focus:bg-white focus:outline-none"
                            />
                        </label>
                        <label className="block text-[11px] font-semibold text-[#072B27]">
                            QC Passed Units *
                            <input
                                type="number"
                                min="1"
                                required
                                value={qcPassedUnits}
                                onChange={(e) => setQcPassedUnits(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-[#072B27]/20 bg-[#FAF8F3] px-2.5 py-1.5 text-xs focus:border-[#0F8B78] focus:bg-white focus:outline-none tabular-nums"
                            />
                        </label>
                    </div>

                    <div className="flex justify-end">
                        <button
                            type="submit"
                            disabled={submitting === 'dispatch'}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#072B27] px-4 py-2 text-xs font-bold text-white hover:bg-[#0D3F39] disabled:opacity-60 transition"
                        >
                            {submitting === 'dispatch' ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <PackageCheck className="h-3.5 w-3.5 text-[#F5A623]" />
                            )}
                            {submitting === 'dispatch' ? 'Dispatching...' : 'Dispatch Order to Buyer'}
                        </button>
                    </div>
                </form>
            )}

            {/* Waiting on Escrow Banner */}
            {order.status === 'ESCROW_PENDING' && (
                <div className="rounded-xl border border-orange-200 bg-orange-50/70 px-3.5 py-2.5 text-xs font-medium text-orange-950">
                    Buyer approved the sample and is locking funds into RBI-authorised escrow. Raw materials &amp; dispatch unlock immediately once funded.
                </div>
            )}

            {/* Dispatched / Settled Info */}
            {delivery && ['DISPATCHED', 'DELIVERED', 'SETTLED', 'DISPUTED'].includes(order.status) && (
                <div className="rounded-xl border border-[#0F8B78]/25 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-[#072B27] flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <strong>Logistics:</strong> {delivery.logistics_partner || '—'} •{' '}
                        <span className="font-mono">{delivery.tracking_number || '—'}</span> • QC Passed:{' '}
                        <strong>{delivery.qc_passed_units}</strong> units
                    </div>
                    <span className="rounded-full bg-white border border-[#0F8B78]/30 px-2.5 py-0.5 font-semibold text-[#0F8B78]">
                        Sign-Off: {delivery.buyer_signoff_status}
                    </span>
                </div>
            )}
        </div>
    );
}

export default function IncomingBuyerRequestsPanel() {
    const { buyerRequests, refreshDashboard } = useGroupSync();
    const [refreshing, setRefreshing] = useState(false);

    const handleRefresh = async () => {
        setRefreshing(true);
        try {
            await refreshDashboard();
        } finally {
            setRefreshing(false);
        }
    };

    return (
        <section className="rounded-2xl border border-[#072B27]/12 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#072B27]/10 pb-3.5">
                <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#072B27] text-[#F5A623]">
                        <ShoppingBag className="h-4 w-4" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="font-serif text-lg font-bold text-[#072B27]">
                                Incoming Buyer Requests
                            </h2>
                            <span className="rounded-full bg-[#0F8B78] px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                                {buyerRequests.length}
                            </span>
                        </div>
                        <p className="text-xs text-[#072B27]/65">
                            Live bulk sourcing requests from verified buyers — auto-synced via real-time SSE
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={handleRefresh}
                    disabled={refreshing}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#072B27]/15 bg-[#FAF8F3] px-3 py-1.5 text-xs font-semibold text-[#072B27] hover:bg-white transition"
                >
                    <RefreshCw className={`h-3.5 w-3.5 text-[#0F8B78] ${refreshing ? 'animate-spin' : ''}`} />
                    Refresh Requests
                </button>
            </div>

            {buyerRequests.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#072B27]/20 bg-[#FAF8F3] p-6 text-center text-xs text-[#072B27]/70">
                    No incoming Buyer quote requests for your SHG yet. When a Buyer targets your SHG from the Buyer Portal, it will stream here immediately.
                </div>
            ) : (
                <div className="space-y-4">
                    {buyerRequests.map((req) => (
                        <BuyerRequestCard key={req.quote_id || req.id || req.order_id} request={req} />
                    ))}
                </div>
            )}
        </section>
    );
}

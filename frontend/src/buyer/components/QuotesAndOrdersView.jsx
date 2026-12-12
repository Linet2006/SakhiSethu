import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  IndianRupee,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  PackageCheck,
  Plus,
  Printer,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Truck,
  Upload,
  Users,
  Vote,
  X,
  XCircle,
} from 'lucide-react';

const ORDER_STATUS_BADGES = {
  OPEN_FOR_MATCH: 'bg-slate-100 text-slate-700 border-slate-200',
  QUOTED: 'bg-sky-50 text-sky-800 border-sky-200',
  SAMPLE_PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  SAMPLE_APPROVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  SHG_VOTING: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  ESCROW_PENDING: 'bg-orange-50 text-orange-800 border-orange-200',
  IN_PRODUCTION: 'bg-forest-50 text-forest-800 border-forest-200',
  QUALITY_GATE: 'bg-forest-100 text-forest-900 border-forest-300',
  DISPATCHED: 'bg-sky-100 text-sky-900 border-sky-300',
  DELIVERED: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  SETTLED: 'bg-emerald-600 text-white border-emerald-600',
  DISPUTED: 'bg-red-50 text-red-800 border-red-200',
};

function formatAddressLines(addr) {
  if (!addr) return '—';
  return [addr.street, addr.city, addr.district, addr.state, addr.pincode].filter(Boolean).join(', ');
}

const LIFECYCLE_MILESTONES = [
  { key: 1, label: '1. Quote Review' },
  { key: 2, label: '2. Sample Gate' },
  { key: 3, label: '3. SHG Vote & Escrow' },
  { key: 4, label: '4. Production, QC & Delivery Sign-Off' },
];

const QUOTE_STATUS_STYLES = {
  SENT: 'bg-sky-50 text-sky-800 border-sky-200',
  REVISED: 'bg-amber-50 text-amber-900 border-amber-200',
  ACCEPTED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
  EXPIRED: 'bg-slate-100 text-slate-500 border-slate-200',
};

const SAMPLE_STATUS_STYLES = {
  REQUESTED: 'bg-amber-50 text-amber-800 border-amber-200',
  DISPATCHED: 'bg-sky-50 text-sky-800 border-sky-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REVISION_NEEDED: 'bg-orange-50 text-orange-800 border-orange-200',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
};

function getLifecycleMilestoneIndex(orderStatus) {
  switch (orderStatus) {
    case 'SAMPLE_PENDING':
    case 'SAMPLE_APPROVED':
      return 2;
    case 'SHG_VOTING':
    case 'ESCROW_PENDING':
      return 3;
    case 'IN_PRODUCTION':
    case 'QUALITY_GATE':
    case 'DISPATCHED':
    case 'DELIVERED':
    case 'SETTLED':
    case 'DISPUTED':
      return 4;
    default:
      return 1;
  }
}

function getSampleStatus(sample) {
  return sample?.sample_status || sample?.status || 'REQUESTED';
}

function isImageUrl(url) {
  const s = String(url || '').toLowerCase();
  return /\.(png|jpe?g|webp|gif|svg)(\?|$)/.test(s) || s.includes('/samples/') || s.includes('/buyer-media/');
}

export default function QuotesAndOrdersView(props) {
  return (
    <QuotesAndOrdersViewInner
      key={props.activeOrder?.id || 'no-active-order'}
      {...props}
    />
  );
}

function QuotesAndOrdersViewInner({
  buyer,
  orders = [],
  activeOrder,
  shgProfiles = [],
  requestedQuotes,
  orderSamples = [],
  escrowTransactions = [],
  orderDeliveries = [],
  onSelectOrder,
  onNewOrder,
  onBrowseMatches,
  onGoToOrderDetails,
  onRequestQuoteRevision,
  onRejectQuote,
  onAcceptQuote,
  onSimulateSampleDispatch,
  onApproveSample,
  onRequestSampleRevision,
  onRejectSample,
  onApproveShgVote,
  onSimulateKycVerified,
  onLockEscrowFunds,
  onAdvanceToQualityGate,
  onDispatchOrder,
  onMarkDelivered,
  onSubmitDeliverySignOff,
}) {
  // Inline revision & feedback form state
  const [revisingQuoteId, setRevisingQuoteId] = useState(null);
  const [revisionNote, setRevisionNote] = useState('');
  const [quoteActionError, setQuoteActionError] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [sampleRevisionId, setSampleRevisionId] = useState(null);
  const [sampleFeedbackInput, setSampleFeedbackInput] = useState('');
  const [sampleActionError, setSampleActionError] = useState('');
  const [escrowError, setEscrowError] = useState('');
  const [deliveryError, setDeliveryError] = useState('');
  const [deliverySlipFile, setDeliverySlipFile] = useState(null);
  const [showReceipt, setShowReceipt] = useState(false);

  // Delivery sign-off inputs
  const activeDelivery = activeOrder
    ? orderDeliveries.find((d) => d.order_id === activeOrder.id) || null
    : null;
  const [acceptedUnitsOverride, setAcceptedUnitsOverride] = useState(null);
  const [deliveryRemarksInput, setDeliveryRemarksInput] = useState('');

  const acceptedUnitsInput =
    acceptedUnitsOverride ??
    (activeDelivery?.dispatched_units != null
      ? String(activeDelivery.dispatched_units)
      : activeOrder?.quantity != null
        ? String(activeOrder.quantity)
        : '');

  const orderQuotes = activeOrder
    ? requestedQuotes.filter((q) => q.order_id === activeOrder.id)
    : requestedQuotes;
  const acceptedQuote = orderQuotes.find((q) => q.quote_status === 'ACCEPTED') || null;
  const orderSamplesForActive = activeOrder
    ? orderSamples.filter((s) => s.order_id === activeOrder.id)
    : [];
  const approvedSample =
    [...orderSamplesForActive].reverse().find((s) => getSampleStatus(s) === 'APPROVED') || null;
  const latestSample =
    orderSamplesForActive.length > 0
      ? orderSamplesForActive[orderSamplesForActive.length - 1]
      : null;
  const activeEscrow = activeOrder
    ? escrowTransactions.find((tx) => tx.order_id === activeOrder.id) || null
    : null;
  const matchedShgProfile =
    shgProfiles.find(
      (s) => s.shg_id === (activeOrder?.assigned_shg_id || acceptedQuote?.shg_id)
    ) || null;
  const canPrintReceipt = Boolean(
    activeOrder &&
      (acceptedQuote ||
        activeEscrow?.escrow_status === 'FUNDED' ||
        activeEscrow?.escrow_status === 'SETTLED' ||
        activeOrder.status === 'SETTLED')
  );

  const currentMilestoneIdx = activeOrder ? getLifecycleMilestoneIndex(activeOrder.status) : 1;
  const isQuoteLocked = Boolean(
    activeOrder && activeOrder.assigned_shg_id && activeOrder.status !== 'OPEN_FOR_MATCH'
  );
  const buyerKycVerified = buyer?.kyc_status === 'VERIFIED';

  const handleAcceptQuoteClick = async (quoteId) => {
    setQuoteActionError('');
    setBusyAction(`accept-${quoteId}`);
    try {
      await onAcceptQuote(quoteId);
    } catch (err) {
      setQuoteActionError(err.message || 'Could not accept quote.');
    } finally {
      setBusyAction('');
    }
  };

  const handleRejectQuoteClick = async (quoteId) => {
    setQuoteActionError('');
    setBusyAction(`reject-${quoteId}`);
    try {
      await onRejectQuote(quoteId);
    } catch (err) {
      setQuoteActionError(err.message || 'Could not reject quote.');
    } finally {
      setBusyAction('');
    }
  };

  const handleRevisionSubmit = (quoteId) => {
    if (onRequestQuoteRevision) {
      onRequestQuoteRevision(quoteId, revisionNote);
    }
    setRevisingQuoteId(null);
    setRevisionNote('');
  };

  const handleApproveSampleClick = async (sampleId) => {
    setSampleActionError('');
    setBusyAction(`sample-approve-${sampleId}`);
    try {
      await onApproveSample(sampleId);
    } catch (err) {
      setSampleActionError(err.message || 'Could not approve sample.');
    } finally {
      setBusyAction('');
    }
  };

  const handleSampleRevisionSubmit = async (sampleId) => {
    if (!sampleFeedbackInput.trim()) {
      setSampleActionError('Please enter short revision feedback for the SHG before submitting.');
      return;
    }
    setSampleActionError('');
    setBusyAction(`sample-rev-${sampleId}`);
    try {
      await onRequestSampleRevision(sampleId, sampleFeedbackInput);
      setSampleRevisionId(null);
      setSampleFeedbackInput('');
    } catch (err) {
      setSampleActionError(err.message || 'Could not request sample revision.');
    } finally {
      setBusyAction('');
    }
  };

  const handleEscrowClick = async () => {
    setEscrowError('');
    setBusyAction('escrow');
    try {
      await onLockEscrowFunds();
    } catch (err) {
      setEscrowError(err.message || 'Escrow funding failed.');
    } finally {
      setBusyAction('');
    }
  };

  const handleDeliverySignOffClick = async (decision) => {
    setDeliveryError('');
    setBusyAction(`delivery-${decision}`);
    try {
      await onSubmitDeliverySignOff(
        decision,
        acceptedUnitsInput,
        deliveryRemarksInput,
        deliverySlipFile
      );
      setDeliverySlipFile(null);
    } catch (err) {
      setDeliveryError(err.message || 'Could not confirm delivery.');
    } finally {
      setBusyAction('');
    }
  };

  if (orders.length === 0) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-dashed border-earth-300 p-10 text-center space-y-4">
        <FileText className="w-9 h-9 text-saffron-500 mx-auto" />
        <div className="space-y-1.5">
          <h3 className="font-display text-xl font-semibold text-slate-900">
            No True-Cost Quotes Requested Yet
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {activeOrder
              ? 'Review your AI-matched SHGs in Step 2 and click "Request Quote" to compare True-Cost quotes, approve samples, lock escrow, and sign off delivery.'
              : 'Start by entering your bulk order details in Step 1 so the AI Matching Engine can rank SHGs for you.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={activeOrder ? onBrowseMatches : onGoToOrderDetails}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-sm font-semibold transition shadow-sm"
          >
            <Sparkles className="w-4 h-4 text-saffron-300" />
            {activeOrder ? 'Browse AI-Matched SHGs' : 'Go to Step 1: Order Details'}
            <ArrowRight className="w-4 h-4" />
          </button>
          {onNewOrder && (
            <button
              type="button"
              onClick={onNewOrder}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-earth-300 bg-white hover:bg-earth-50 text-slate-700 text-sm font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              New Bulk Order
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className={showReceipt ? 'space-y-5 print:hidden' : 'space-y-5'}>
        {/* Multi-Order Switcher Bar (when buyer has > 1 order) */}
        {orders.length > 1 && (
          <div className="bg-white rounded-2xl border border-earth-200 px-4 py-3 shadow-sm space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-600">
                My Orders ({orders.length})
              </div>
              {onNewOrder && (
                <button
                  type="button"
                  onClick={onNewOrder}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-saffron-600 hover:bg-saffron-700 text-white text-xs font-semibold transition shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Bulk Order
                </button>
              )}
            </div>
            <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
              {orders.map((ord) => {
                const isSelected = activeOrder?.id === ord.id;
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => onSelectOrder && onSelectOrder(ord.id)}
                    className={`min-w-[220px] max-w-[280px] text-left rounded-xl border px-3 py-2 transition shrink-0 ${
                      isSelected
                        ? 'bg-forest-900 text-white border-forest-900 shadow-sm'
                        : 'bg-earth-50/70 text-slate-800 border-earth-200 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[11px] font-mono font-bold ${
                          isSelected ? 'text-saffron-300' : 'text-forest-800'
                        }`}
                      >
                        {ord.order_code}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                          isSelected
                            ? 'bg-white/15 text-white border-white/20'
                            : ORDER_STATUS_BADGES[ord.status] || ORDER_STATUS_BADGES.OPEN_FOR_MATCH
                        }`}
                      >
                        {ord.status}
                      </span>
                    </div>
                    <div className="text-xs font-semibold truncate mt-1">{ord.title}</div>
                    <div
                      className={`text-[11px] mt-0.5 tabular-nums ${
                        isSelected ? 'text-forest-100' : 'text-slate-500'
                      }`}
                    >
                      {ord.total_buyer_payable != null
                        ? `Payable: ₹${Number(ord.total_buyer_payable).toLocaleString('en-IN')}`
                        : `${Number(ord.quantity || 0).toLocaleString()} units • Pending Quote`}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Top Contract Summary + 4-Stage Lifecycle Stepper */}
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-earth-100">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-forest-700" />
                  Step 3: Order Execution &amp; Escrow Lifecycle
                </h2>
                {activeOrder && (
                  <span className="px-2.5 py-0.5 rounded-full bg-forest-800 text-white text-[11px] font-mono font-semibold">
                    {activeOrder.order_code} • {activeOrder.status}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                5% buyer facilitation fee is added buyer-side and never deducted from artisan wages.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canPrintReceipt && (
                <button
                  type="button"
                  onClick={() => setShowReceipt(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-forest-800 hover:bg-forest-900 text-white text-xs font-semibold transition shadow-sm"
                >
                  <Printer className="w-3.5 h-3.5 text-saffron-300" />
                  Print / Save Receipt
                </button>
              )}
              {onNewOrder && orders.length <= 1 && (
                <button
                  type="button"
                  onClick={onNewOrder}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-saffron-600 hover:bg-saffron-700 text-white text-xs font-semibold transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Bulk Order
                </button>
              )}
              {activeOrder && (
                <button
                  type="button"
                  onClick={onBrowseMatches}
                  className="px-3 py-1.5 rounded-xl border border-earth-300 hover:bg-earth-50 text-xs font-semibold text-slate-700"
                >
                  ← Back to AI Matches
                </button>
              )}
            </div>
          </div>

        {/* Compact Order Lifecycle Stepper */}
        <div className="px-5 py-3 bg-earth-50/70 grid grid-cols-2 lg:grid-cols-4 gap-2">
          {LIFECYCLE_MILESTONES.map((ms) => {
            const isDone =
              activeOrder?.status === 'SETTLED' ||
              (ms.key < currentMilestoneIdx);
            const isCurrent =
              activeOrder?.status !== 'SETTLED' && ms.key === currentMilestoneIdx;
            return (
              <div
                key={ms.key}
                className={`rounded-xl px-3 py-2 border text-xs font-semibold flex items-center gap-2 ${
                  isCurrent
                    ? 'bg-forest-800 text-white border-forest-800 shadow-sm'
                    : isDone
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-white text-slate-500 border-earth-200'
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center shrink-0 ${
                      isCurrent ? 'bg-saffron-500 text-white' : 'bg-earth-200 text-slate-600'
                    }`}
                  >
                    {ms.key}
                  </span>
                )}
                <span className="truncate">{ms.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* STAGE A: True-Cost Quote Comparison, Revision & Acceptance (Table 7) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Stage A — True-Cost Quotes ({orderQuotes.length})
          </h3>
          {acceptedQuote && (
            <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
              Price Locked: ₹{Number(acceptedQuote.unit_price || 0)}/unit with {acceptedQuote.shg_name}
            </span>
          )}
        </div>

        {!buyerKycVerified && !isQuoteLocked && orderQuotes.length > 0 && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2 text-xs text-amber-950">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                <strong>KYC Verification Needed ({buyer?.kyc_status || 'PENDING'}):</strong> Accept Quote and Escrow Funding require VERIFIED buyer KYC status.
              </span>
            </div>
            <button
              type="button"
              onClick={onSimulateKycVerified}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-400 text-xs font-semibold text-amber-900"
            >
              Verify Buyer KYC (Demo)
            </button>
          </div>
        )}

        {quoteActionError && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
            {quoteActionError}
          </div>
        )}

        {orderQuotes.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-earth-300 p-8 text-center space-y-3">
            <FileText className="w-8 h-8 text-saffron-500 mx-auto" />
            <h4 className="font-display text-base font-semibold text-slate-900">
              No Quotes Requested Yet for {activeOrder?.order_code}
            </h4>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Switch to Step 2 for {activeOrder?.order_code} to shortlist SHGs and request True-Cost quotes.
            </p>
            <button
              type="button"
              onClick={onBrowseMatches}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-forest-800 hover:bg-forest-900 text-white text-xs font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5 text-saffron-300" />
              Browse AI Matches for {activeOrder?.order_code}
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {orderQuotes.map((q) => {
            const canActOnQuote =
              !isQuoteLocked &&
              (q.quote_status === 'SENT' || q.quote_status === 'REVISED');
            const isRevising = revisingQuoteId === q.id;
            const qty = Number(q.quantity ?? activeOrder?.quantity ?? 0);
            const matCost = Number(q.material_cost_per_unit || 0);
            const labCost = Number(q.labour_cost_per_unit || 0);
            const marginCost = Number(q.shg_margin_per_unit || 0);
            const unitPrice = Number(q.unit_price ?? (matCost + labCost + marginCost));
            const orderValue = Number(q.order_value_amount ?? (unitPrice * qty).toFixed(2));
            const feePct = Number(activeOrder?.buyer_fee_percent ?? 5);
            const buyerFeeAmount = Number(q.buyer_fee_amount ?? (orderValue * (feePct / 100)).toFixed(2));
            const totalBuyerPayable = Number(q.total_buyer_payable ?? (orderValue + buyerFeeAmount).toFixed(2));
            const blockName = q.block || q.block_name;
            const orderCode = q.order_code || activeOrder?.order_code || 'ORD';
            const deliveryDate = q.proposed_delivery_date
              ? String(q.proposed_delivery_date).slice(0, 10)
              : 'TBD';

            return (
              <div
                key={q.id}
                className={`bg-white rounded-2xl border shadow-sm p-5 space-y-3.5 flex flex-col justify-between ${
                  q.quote_status === 'ACCEPTED'
                    ? 'border-emerald-400 ring-2 ring-emerald-500/15'
                    : q.quote_status === 'EXPIRED' || q.quote_status === 'REJECTED'
                      ? 'border-earth-200 opacity-75'
                      : 'border-earth-200'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-1.5">
                        <span>{orderCode} • Proposed Delivery {deliveryDate}</span>
                        {q.gid && (
                          <span className="px-1.5 py-0.5 rounded bg-forest-50 text-forest-800 border border-forest-200 font-semibold text-[10px]">
                            Live {q.gid}
                          </span>
                        )}
                      </div>
                      <div className="font-display font-semibold text-base text-slate-900 mt-0.5">
                        {q.shg_name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {blockName ? `${blockName} Block, ` : ''}
                        {q.district}, {q.state}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold shrink-0 ${
                        QUOTE_STATUS_STYLES[q.quote_status] || QUOTE_STATUS_STYLES.SENT
                      }`}
                    >
                      {q.quote_status}
                    </span>
                  </div>

                  {/* 4-column True-Cost Breakdown */}
                  <div className="grid grid-cols-4 gap-2 text-center bg-earth-50/70 rounded-xl border border-earth-200 p-3 text-xs tabular-nums">
                    <div>
                      <div className="text-[10px] text-slate-500">Material</div>
                      <div className="font-semibold text-slate-800 mt-0.5">
                        ₹{matCost}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Labour</div>
                      <div className="font-semibold text-slate-800 mt-0.5">
                        ₹{labCost}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">SHG Margin</div>
                      <div className="font-semibold text-slate-800 mt-0.5">
                        ₹{marginCost}
                      </div>
                    </div>
                    <div className="border-l border-earth-300">
                      <div className="text-[10px] text-forest-700 font-semibold">Unit Price</div>
                      <div className="font-bold text-forest-900 mt-0.5">₹{unitPrice}</div>
                    </div>
                  </div>

                  {/* Transparent Fee Preview */}
                  <div className="rounded-xl bg-forest-50/50 border border-forest-200/70 px-3 py-2 text-xs tabular-nums space-y-1">
                    <div className="flex justify-between text-slate-600">
                      <span>Order Value ({qty.toLocaleString()} × ₹{unitPrice})</span>
                      <span className="font-medium text-slate-800">₹{orderValue.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>5% Buyer Facilitation Fee (never deducted from artisans)</span>
                      <span className="font-medium text-slate-800">₹{buyerFeeAmount.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between font-bold text-forest-900 pt-1 border-t border-forest-200/70">
                      <span>Total Buyer Payable</span>
                      <span>₹{totalBuyerPayable.toLocaleString()}</span>
                    </div>
                  </div>

                  {q.buyer_notes && (
                    <div className="rounded-lg bg-amber-50/80 border border-amber-200 px-3 py-2 text-[11px] text-amber-950 flex items-start gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                      <span>{q.buyer_notes}</span>
                    </div>
                  )}
                </div>

                {/* Quote Actions */}
                {canActOnQuote && (
                  <div className="pt-2 border-t border-earth-100 space-y-2.5">
                    {isRevising && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={revisionNote}
                          onChange={(e) => setRevisionNote(e.target.value)}
                          placeholder="e.g., Target ₹115/unit or faster dispatch..."
                          className="flex-1 px-3 py-1.5 rounded-lg border border-earth-300 text-xs focus:border-forest-600 focus:outline-none"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRevisionSubmit(q.id)}
                            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                          >
                            Send Revision
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRevisingQuoteId(null);
                              setRevisionNote('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-earth-200 text-xs text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={busyAction !== ''}
                        onClick={() => handleRejectQuoteClick(q.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-earth-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 disabled:opacity-60 text-xs font-semibold text-slate-600 flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>

                      {onRequestQuoteRevision && !q.gid && (
                        <button
                          type="button"
                          onClick={() => {
                            setRevisingQuoteId(q.id);
                            setRevisionNote('');
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-earth-300 hover:bg-earth-50 text-xs font-semibold text-slate-700 flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Request Revision
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyAction !== ''}
                        onClick={() => handleAcceptQuoteClick(q.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-saffron-600 hover:bg-saffron-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm"
                      >
                        {busyAction === `accept-${q.id}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        Accept Quote &amp; Lock Price
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        )}
      </section>

      {/* STAGE B: Pre-Escrow Sample Approval Gate (Table 8) */}
      {(activeOrder?.status === 'SAMPLE_PENDING' || orderSamplesForActive.length > 0) && (
        <section className="bg-white rounded-2xl border border-earth-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-earth-100">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <PackageCheck className="w-5 h-5 text-forest-700" />
                Stage B — Pre-Escrow Sample Approval Gate
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Physical sample must be approved before SHG majority vote and escrow funding.
              </p>
            </div>
            {latestSample && (
              <span
                className={`self-start sm:self-center px-2.5 py-1 rounded-full border text-xs font-semibold ${
                  SAMPLE_STATUS_STYLES[getSampleStatus(latestSample)] || SAMPLE_STATUS_STYLES.REQUESTED
                }`}
              >
                Sample v{latestSample.version_number} • {getSampleStatus(latestSample)}
              </span>
            )}
          </div>

          {orderSamplesForActive.length === 0 && activeOrder?.status === 'SAMPLE_PENDING' && (
            <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/50 p-4 text-xs text-amber-900">
              Waiting for the SHG Work Leader to upload physical sample photos &amp; courier proof for review.
            </div>
          )}

          <div className="space-y-3">
            {orderSamplesForActive.map((smp) => {
              const smpStatus = getSampleStatus(smp);
              const isCurrent = latestSample?.id === smp.id;
              return (
                <div
                  key={smp.id}
                  className={`rounded-xl border p-4 space-y-3 ${
                    isCurrent ? 'border-forest-300 bg-earth-50/40' : 'border-earth-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900">
                        Sample Round v{smp.version_number}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                          SAMPLE_STATUS_STYLES[smpStatus] || SAMPLE_STATUS_STYLES.REQUESTED
                        }`}
                      >
                        {smpStatus}
                      </span>
                    </div>
                    {smp.courier_tracking_id && (
                      <span className="text-xs font-mono text-slate-600 bg-white border border-earth-200 px-2.5 py-0.5 rounded-lg">
                        Courier Tracking: {smp.courier_tracking_id}
                      </span>
                    )}
                  </div>

                  {smp.sample_media_urls && smp.sample_media_urls.length > 0 && (
                    <div className="flex flex-wrap gap-2.5">
                      {smp.sample_media_urls.map((url) => {
                        const filename = String(url).split('/').pop()?.split('?')[0] || 'sample-proof';
                        return (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-earth-200 hover:border-forest-400 text-xs text-slate-700 transition"
                          >
                            {isImageUrl(url) ? (
                              <img
                                src={url}
                                alt={filename}
                                className="w-9 h-9 rounded object-cover border border-earth-200 shrink-0"
                              />
                            ) : (
                              <span className="w-7 h-7 rounded bg-forest-100 text-forest-800 flex items-center justify-center text-[10px] font-bold">
                                FILE
                              </span>
                            )}
                            <span className="font-mono text-[11px] max-w-[180px] truncate">{filename}</span>
                          </a>
                        );
                      })}
                    </div>
                  )}

                  {smp.buyer_feedback && (
                    <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      <strong>Feedback / Notes:</strong> {smp.buyer_feedback}
                    </div>
                  )}

                  {/* Actions for Active Sample Round */}
                  {isCurrent && activeOrder?.status === 'SAMPLE_PENDING' && (
                    <div className="space-y-2 pt-1">
                      {smpStatus === 'REQUESTED' && (
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-earth-200 rounded-xl p-3">
                          <span className="text-xs text-slate-600">
                            Waiting for SHG Work Leader to upload sample v{smp.version_number} proof…
                          </span>
                          {onSimulateSampleDispatch && !acceptedQuote?.gid && (
                            <button
                              type="button"
                              onClick={() => onSimulateSampleDispatch(smp.id)}
                              className="px-3.5 py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold"
                            >
                              Simulate SHG Sample Dispatch
                            </button>
                          )}
                        </div>
                      )}

                      {smpStatus === 'DISPATCHED' && (
                        <div className="space-y-2.5">
                          {sampleRevisionId === smp.id && (
                            <div className="space-y-2 bg-white border border-amber-200 rounded-xl p-3">
                              <label className="block text-xs font-semibold text-slate-700">
                                Sample Revision Feedback (Required)
                              </label>
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  value={sampleFeedbackInput}
                                  onChange={(e) => {
                                    setSampleFeedbackInput(e.target.value);
                                    setSampleActionError('');
                                  }}
                                  placeholder="e.g., Tighten edge stitching and use moisture-seal pouch"
                                  className="flex-1 px-3 py-1.5 rounded-lg border border-earth-300 text-xs focus:border-forest-600 focus:outline-none"
                                />
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleSampleRevisionSubmit(smp.id)}
                                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                                  >
                                    Submit Revision Request
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSampleRevisionId(null);
                                      setSampleActionError('');
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg border border-earth-200 text-xs text-slate-600"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                              {sampleActionError && (
                                <p className="text-xs text-red-700">{sampleActionError}</p>
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {onRejectSample && (
                              <button
                                type="button"
                                disabled={busyAction !== ''}
                                onClick={() => onRejectSample(smp.id)}
                                className="px-3 py-1.5 rounded-lg border border-earth-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-xs font-semibold text-slate-600"
                              >
                                Reject Sample
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSampleRevisionId(smp.id);
                                setSampleFeedbackInput('');
                                setSampleActionError('');
                              }}
                              className="px-3 py-1.5 rounded-lg border border-earth-300 hover:bg-earth-50 text-xs font-semibold text-slate-700"
                            >
                              Request Sample Revision
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== ''}
                              onClick={() => handleApproveSampleClick(smp.id)}
                              className="px-4 py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm"
                            >
                              {busyAction === `sample-approve-${smp.id}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              Approve Sample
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
        </section>
      )}

      {/* STAGE C: Democratic SHG Vote & RBI-Partner Escrow Lock (Table 9) */}
      {(activeOrder?.status === 'SHG_VOTING' ||
        activeOrder?.status === 'ESCROW_PENDING' ||
        activeEscrow) && (
        <section className="bg-white rounded-2xl border border-earth-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-earth-100">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Lock className="w-5 h-5 text-forest-700" />
                Stage C — Democratic SHG Vote &amp; Escrow Lock
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Group-level consent via App &amp; Keypad IVR followed by RBI-authorised escrow funding.
              </p>
            </div>
            {activeEscrow && (
              <span className="self-start sm:self-center px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                Escrow: {activeEscrow.escrow_status}
              </span>
            )}
          </div>

          {/* C1. Democratic Majority Vote */}
          <div className="rounded-xl border border-earth-200 bg-earth-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-forest-100 text-forest-800 flex items-center justify-center shrink-0">
                <Vote className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                  {activeOrder.status === 'SHG_VOTING'
                    ? `SHG Democratic Majority Vote in Progress via App & Keypad IVR`
                    : 'SHG Majority Commitment Confirmed (Aggregated Group Vote)'}
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-forest-700" />
                  <span>
                    {acceptedQuote?.active_members
                      ? `${acceptedQuote.active_members} active members`
                      : 'Active group quorum'}{' '}
                    • Group-level privacy enforced (no individual member phones or internal splits shown)
                  </span>
                </div>
              </div>
            </div>

            {activeOrder.status === 'SHG_VOTING' ? (
              <button
                type="button"
                onClick={onApproveShgVote}
                className="shrink-0 px-4 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold shadow-sm"
              >
                Simulate SHG Majority Approval (YES)
              </button>
            ) : (
              <span className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5" /> Majority YES Locked
              </span>
            )}
          </div>

          {/* C2. Escrow Checkout & KYC Guardrail */}
          {(activeOrder.status === 'ESCROW_PENDING' || activeEscrow) && (
            <div className="rounded-xl border border-forest-200 bg-forest-50/40 p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                <div>
                  <div className="text-[11px] text-slate-500">Order Value</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    ₹{Number((activeOrder.agreed_unit_price || 0) * activeOrder.quantity).toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">5% Facilitation Fee</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    ₹{Number(activeOrder.buyer_fee_amount || 0).toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-forest-800 font-semibold">Total Escrow Amount</div>
                  <div className="font-bold text-forest-900 text-sm mt-0.5">
                    ₹{Number(activeOrder.total_buyer_payable || 0).toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Payment Partner</div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    RBI-Authorised Escrow Partner
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-2 border-t border-forest-200/60">
                <span className="font-mono">
                  idempotency_key:{' '}
                  <strong>
                    {activeEscrow?.idempotency_key ||
                      `escrow-${activeOrder.order_code}-${String(activeOrder.assigned_shg_id || '').slice(0, 8)}`}
                  </strong>
                </span>
                {activeEscrow?.partner_escrow_ref && (
                  <span className="font-mono text-forest-800">
                    partner_escrow_ref: <strong>{activeEscrow.partner_escrow_ref}</strong>
                  </span>
                )}
              </div>

              {!buyerKycVerified && activeOrder.status === 'ESCROW_PENDING' && (
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2 text-xs text-amber-950">
                    <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      <strong>KYC Required ({buyer?.kyc_status}):</strong> Sample dispatch and escrow funding require <strong>VERIFIED</strong> KYC status before locking funds.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onSimulateKycVerified}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-400 text-xs font-semibold text-amber-900"
                  >
                    Simulate KYC Verification
                  </button>
                </div>
              )}

              {escrowError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {escrowError}
                </p>
              )}

              {activeOrder.status === 'ESCROW_PENDING' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!buyerKycVerified || busyAction !== ''}
                    onClick={handleEscrowClick}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                      buyerKycVerified
                        ? 'bg-saffron-600 hover:bg-saffron-700 disabled:opacity-60 text-white shadow-sm'
                        : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {busyAction === 'escrow' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    Lock Funds in Escrow (₹{Number(activeOrder.total_buyer_payable || 0).toLocaleString()})
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* STAGE D: Aggregated Batch Production, 10-Point QC, Dispatch & Final Sign-Off (Table 10) */}
      {['IN_PRODUCTION', 'QUALITY_GATE', 'DISPATCHED', 'DELIVERED', 'SETTLED', 'DISPUTED'].includes(
        activeOrder?.status
      ) && (
        <section className="bg-white rounded-2xl border border-earth-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-earth-100">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-forest-700" />
                Stage D — Batch Production, 10-Point QC &amp; Delivery Sign-Off
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Aggregated cluster batch tracking only (member phone numbers and internal work-sharing deductions remain private).
              </p>
            </div>
            <span className="self-start sm:self-center px-2.5 py-1 rounded-full bg-forest-50 border border-forest-200 text-forest-900 text-xs font-semibold">
              Status: {activeOrder.status}
            </span>
          </div>

          {/* Aggregated Production Progress */}
          <div className="rounded-xl border border-earth-200 bg-earth-50/50 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
              <span>
                Cluster Batch Progress:{' '}
                {activeOrder.status === 'IN_PRODUCTION'
                  ? '100% consolidated at Federation Hub'
                  : 'Production Consolidated & Verified'}
              </span>
              <span className="tabular-nums text-forest-800">
                {activeOrder.quantity.toLocaleString()} / {activeOrder.quantity.toLocaleString()} units
              </span>
            </div>
            <div className="h-2 bg-earth-200 rounded-full overflow-hidden">
              <div className="h-full bg-forest-700 rounded-full w-full" />
            </div>

            {activeOrder.status === 'IN_PRODUCTION' && !acceptedQuote?.gid && onAdvanceToQualityGate && (
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={onAdvanceToQualityGate}
                  className="px-4 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold"
                >
                  Advance to Pre-Dispatch 10-Point QC
                </button>
              </div>
            )}
          </div>

          {/* 10-Point QC & Dispatch Details */}
          {activeDelivery && (
            <div className="rounded-xl border border-earth-200 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg bg-forest-50/60 border border-forest-200 p-2.5">
                  <div className="text-[10px] font-semibold text-forest-800 uppercase">
                    10-Point QC Gate
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {Number(activeDelivery.qc_passed_units ?? 0).toLocaleString()} units passed
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                    Report: {activeDelivery.qc_report_id || 'QC-PASS'}
                  </div>
                </div>

                <div className="rounded-lg bg-earth-50/70 border border-earth-200 p-2.5">
                  <div className="text-[10px] font-semibold text-slate-500 uppercase">
                    Logistics &amp; Dispatch
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {activeDelivery.logistics_partner || 'Pending Assignment'}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                    {activeDelivery.tracking_number || 'Not dispatched yet'}
                  </div>
                </div>

                <div className="rounded-lg bg-earth-50/70 border border-earth-200 p-2.5">
                  <div className="text-[10px] font-semibold text-slate-500 uppercase">
                    Buyer Sign-Off &amp; Settlement
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {activeDelivery.buyer_signoff_status}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Escrow: {activeEscrow?.escrow_status || '—'}
                  </div>
                </div>
              </div>

              {activeOrder.status === 'QUALITY_GATE' && !acceptedQuote?.gid && onDispatchOrder && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-slate-600">
                    Digital Sakhi &amp; Master Artisan 10-point batch check passed.
                  </span>
                  <button
                    type="button"
                    onClick={onDispatchOrder}
                    className="px-4 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    Dispatch Order &amp; Assign Logistics
                  </button>
                </div>
              )}

              {(activeOrder.status === 'DISPATCHED' ||
                (activeOrder.status === 'DELIVERED' &&
                  (!activeDelivery.buyer_signoff_status ||
                    activeDelivery.buyer_signoff_status === 'PENDING'))) && (
                <div className="rounded-xl bg-earth-50 border border-earth-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-900">
                      Final Buyer Delivery Sign-Off ({Number(activeDelivery.dispatched_units ?? activeOrder.quantity ?? 0).toLocaleString()} units dispatched via {activeDelivery.logistics_partner || 'Logistics'})
                    </div>
                    {activeOrder.status === 'DISPATCHED' && onMarkDelivered && !acceptedQuote?.gid && (
                      <button
                        type="button"
                        onClick={onMarkDelivered}
                        className="px-3 py-1 rounded-lg border border-earth-300 bg-white text-[11px] font-semibold text-slate-700"
                      >
                        Mark Delivered Only
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Verified Accepted Units
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={activeDelivery.dispatched_units ?? activeOrder.quantity}
                        value={acceptedUnitsInput}
                        onChange={(e) => setAcceptedUnitsOverride(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-earth-300 bg-white text-xs tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Buyer Remarks (Optional)
                      </label>
                      <input
                        type="text"
                        value={deliveryRemarksInput}
                        onChange={(e) => setDeliveryRemarksInput(e.target.value)}
                        placeholder="e.g., Packaging intact, count verified at warehouse"
                        className="w-full px-3 py-1.5 rounded-lg border border-earth-300 bg-white text-xs"
                      />
                    </div>
                  </div>

                  {deliveryError && (
                    <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {deliveryError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-earth-300 bg-white hover:bg-earth-50 text-xs font-medium text-slate-700 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-forest-700" />
                      <span>
                        {deliverySlipFile
                          ? `Slip: ${deliverySlipFile.name}`
                          : 'Attach Signed Delivery Slip (Optional)'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                        onChange={(e) => setDeliverySlipFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyAction !== ''}
                        onClick={() => handleDeliverySignOffClick('PARTIAL_DISPUTE')}
                        className="px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-60 text-red-800 text-xs font-semibold"
                      >
                        Flag Partial Dispute
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== ''}
                        onClick={() => handleDeliverySignOffClick('ACCEPTED')}
                        className="px-4 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm"
                      >
                        {busyAction === 'delivery-ACCEPTED' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileCheck2 className="w-3.5 h-3.5" />
                        )}
                        Accept Delivery &amp; Trigger Settlement
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {(activeOrder.status === 'SETTLED' ||
                activeOrder.status === 'DISPUTED' ||
                (activeOrder.status === 'DELIVERED' &&
                  activeDelivery.buyer_signoff_status &&
                  activeDelivery.buyer_signoff_status !== 'PENDING')) && (
                <div
                  className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    activeDelivery.buyer_signoff_status === 'ACCEPTED' || activeOrder.status === 'SETTLED'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-amber-50 border-amber-300 text-amber-950'
                  }`}
                >
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold flex items-center gap-1.5">
                      {activeDelivery.buyer_signoff_status === 'ACCEPTED' || activeOrder.status === 'SETTLED' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-700" />
                      )}
                      {activeDelivery.buyer_signoff_status === 'ACCEPTED' || activeOrder.status === 'SETTLED'
                        ? 'Delivery Accepted & Escrow Settled'
                        : 'Partial Dispute Logged — Escrow Held Under Review'}
                    </div>
                    <div>
                      Accepted Units: <strong>{activeDelivery.accepted_units ?? activeDelivery.dispatched_units}</strong> /{' '}
                      {activeDelivery.dispatched_units ?? activeOrder.quantity} • Sign-Off:{' '}
                      <strong>{activeDelivery.buyer_signoff_status}</strong>
                      {activeDelivery.buyer_remarks ? ` • Remarks: ${activeDelivery.buyer_remarks}` : ''}
                    </div>
                    {(activeDelivery.signed_delivery_slip_url || activeDelivery.signed_slip_url) && (
                      <div className="font-mono text-[11px] opacity-90">
                        Signed Delivery Slip:{' '}
                        <a
                          href={activeDelivery.signed_delivery_slip_url || activeDelivery.signed_slip_url}
                          target="_blank"
                          rel="noreferrer"
                          className="underline hover:text-forest-800"
                        >
                          {activeDelivery.signed_delivery_slip_url || activeDelivery.signed_slip_url}
                        </a>
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white border border-current/20 text-xs font-bold">
                    <IndianRupee className="w-3.5 h-3.5" />
                    {activeEscrow?.escrow_status || 'SETTLED'}
                  </span>
                </div>
              )}
            </div>
          )}
        </section>
      )}
      </div>

      {/* Printable Commercial Summary Receipt */}
      {showReceipt && acceptedQuote && activeOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Printable Escrow and Order Receipt"
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-sm overflow-y-auto p-4 sm:p-6 flex items-start justify-center print:static print:inset-auto print:bg-white print:p-0 print:overflow-visible print:block"
        >
          <div className="bg-white rounded-2xl border border-earth-200 shadow-2xl max-w-3xl w-full overflow-hidden print:shadow-none print:border-0 print:max-w-none print:rounded-none">
            {/* Screen-only Action Header */}
            <div className="px-6 py-3.5 bg-earth-50 border-b border-earth-200 flex items-center justify-between gap-3 print:hidden">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  Commercial Escrow &amp; Order Receipt Preview
                </div>
                <div className="text-[11px] text-slate-500">
                  Formatted cleanly for PDF export or paper printing (navigation hidden automatically).
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => typeof window !== 'undefined' && window.print && window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-forest-800 hover:bg-forest-900 text-white text-xs font-semibold transition"
                >
                  <Printer className="w-3.5 h-3.5 text-saffron-300" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setShowReceipt(false)}
                  className="p-2 rounded-xl border border-earth-200 hover:bg-white text-slate-600"
                  aria-label="Close receipt preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Clean Printable Receipt Sheet */}
            <div className="p-6 sm:p-8 space-y-6 text-slate-900">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-earth-200">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-forest-700">
                    SakhiSetu B2B Ethical Sourcing Platform
                  </div>
                  <h2 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
                    Commercial Order &amp; Escrow Receipt
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {activeOrder.title} • {activeOrder.category} • Target Deadline:{' '}
                    {activeOrder.target_deadline}
                  </p>
                </div>
                <div className="sm:text-right">
                  <div className="inline-block px-3 py-1 rounded-lg bg-forest-900 text-white font-mono text-xs font-bold">
                    {activeOrder.order_code}
                  </div>
                  <div className="text-xs font-semibold text-slate-700 mt-1.5">
                    Order Status: <span className="font-mono">{activeOrder.status}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Generated {new Date().toLocaleDateString('en-IN')}
                  </div>
                </div>
              </div>

              {/* Buyer & Matched SHG Parties */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-earth-200 bg-earth-50/50 p-4 space-y-1.5 text-xs">
                  <div className="font-bold text-slate-700 uppercase tracking-wide text-[11px] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-forest-700" />
                    Buyer &amp; Delivery Destination
                  </div>
                  <div className="font-semibold text-slate-900 text-sm">
                    {buyer?.contact_name || '—'}
                  </div>
                  <div className="text-slate-600 font-mono">
                    {buyer?.phone || '—'} • KYC {buyer?.kyc_status || '—'}
                  </div>
                  <div className="pt-1 text-slate-700">
                    <span className="font-semibold">Shipping:</span>{' '}
                    {formatAddressLines(buyer?.shipping_address)}
                  </div>
                  <div className="text-slate-700">
                    <span className="font-semibold">Billing:</span>{' '}
                    {buyer?.billing_address
                      ? formatAddressLines(buyer.billing_address)
                      : 'Same as shipping address'}
                  </div>
                </div>

                <div className="rounded-xl border border-earth-200 bg-forest-50/40 p-4 space-y-1.5 text-xs">
                  <div className="font-bold text-forest-900 uppercase tracking-wide text-[11px] flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-forest-700" />
                    Matched Women SHG Producer
                  </div>
                  <div className="font-semibold text-slate-900 text-sm">
                    {matchedShgProfile?.shg_name || acceptedQuote.shg_name}
                  </div>
                  <div className="text-slate-700 font-mono">
                    NRLM SHG Code: {matchedShgProfile?.nrlm_shg_code || 'Verified Registry SHG'}
                  </div>
                  <div className="text-slate-700">
                    <span className="font-semibold">Location:</span>{' '}
                    {[
                      matchedShgProfile?.block || acceptedQuote.block
                        ? `${matchedShgProfile?.block || acceptedQuote.block} Block`
                        : null,
                      matchedShgProfile?.district || acceptedQuote.district,
                      matchedShgProfile?.state || acceptedQuote.state,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                  <div className="text-slate-700">
                    <span className="font-semibold">Cluster Federation (CLF):</span>{' '}
                    {matchedShgProfile?.cluster_federation_name ||
                      matchedShgProfile?.federation_name ||
                      'Assam NRLM Cluster Federation'}
                  </div>
                </div>
              </div>

              {/* True-Cost Pricing & Escrow Breakdown */}
              <div className="rounded-xl border border-earth-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-earth-50 border-b border-earth-200 text-xs font-bold uppercase tracking-wide text-slate-700">
                  True-Cost Breakdown &amp; Buyer-Side Escrow Summary
                </div>
                <div className="p-4 space-y-3 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center bg-earth-50/60 rounded-lg p-3 border border-earth-100 tabular-nums">
                    <div>
                      <div className="text-[11px] text-slate-500">Material / Unit</div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        ₹{acceptedQuote.material_cost_per_unit}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Artisan Labour / Unit</div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        ₹{acceptedQuote.labour_cost_per_unit}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">SHG Margin / Unit</div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        ₹{acceptedQuote.shg_margin_per_unit}
                      </div>
                    </div>
                    <div className="sm:border-l sm:border-earth-200">
                      <div className="text-[11px] font-semibold text-forest-800">Agreed Unit Price</div>
                      <div className="font-bold text-forest-900 text-sm mt-0.5">
                        ₹{activeOrder.agreed_unit_price ?? acceptedQuote.unit_price}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 tabular-nums pt-1">
                    <div className="flex justify-between text-slate-700">
                      <span>
                        Order Value ({Number(activeOrder.quantity || 0).toLocaleString('en-IN')} units × ₹
                        {activeOrder.agreed_unit_price ?? acceptedQuote.unit_price})
                      </span>
                      <span className="font-semibold text-slate-900">
                        ₹
                        {Number(
                          activeEscrow?.order_value_amount ??
                            acceptedQuote.order_value_amount ??
                            activeOrder.quantity * acceptedQuote.unit_price
                        ).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-700">
                      <span>
                        5% Buyer Facilitation Fee (buyer-side fee — 0% deducted from SHG artisan wages)
                      </span>
                      <span className="font-semibold text-slate-900">
                        ₹
                        {Number(
                          activeEscrow?.facilitation_fee_amount ??
                            activeOrder.buyer_fee_amount ??
                            acceptedQuote.buyer_fee_amount ??
                            (
                              Number(activeOrder.quantity || 0) *
                              Number(activeOrder.agreed_unit_price ?? acceptedQuote.unit_price ?? 0) *
                              ((Number(activeOrder.buyer_fee_percent ?? 5)) / 100)
                            ).toFixed(2)
                        ).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-forest-900 pt-2 border-t border-earth-200">
                      <span>Total Escrow Amount</span>
                      <span>
                        ₹
                        {Number(
                          activeEscrow?.total_locked_amount ??
                            activeOrder.total_buyer_payable ??
                            acceptedQuote.total_buyer_payable ??
                            (
                              Number(activeOrder.quantity || 0) *
                              Number(activeOrder.agreed_unit_price ?? acceptedQuote.unit_price ?? 0) *
                              (1 + Number(activeOrder.buyer_fee_percent ?? 5) / 100)
                            ).toFixed(2)
                        ).toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Verification, Sample, QC & Delivery References */}
              <div className="rounded-xl border border-earth-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block text-[11px]">Escrow Partner Reference</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {activeEscrow?.partner_escrow_ref || 'Pending Escrow Lock'}
                  </span>
                  {activeEscrow?.payment_partner && (
                    <span className="block text-[11px] text-slate-500">
                      {activeEscrow.payment_partner} ({activeEscrow.escrow_status})
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Escrow Idempotency Key</span>
                  <span className="font-mono font-semibold text-slate-900 break-all">
                    {activeEscrow?.idempotency_key || `escrow-${activeOrder.order_code}-pending`}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Pre-Escrow Sample Approval</span>
                  <span className="font-semibold text-slate-900">
                    {approvedSample
                      ? `Sample v${approvedSample.version_number} (${approvedSample.status})`
                      : latestSample
                        ? `Sample v${latestSample.version_number} (${latestSample.status})`
                        : activeOrder.sample_required
                          ? 'Sample Requested / In Progress'
                          : 'Not Required for Order'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">10-Point Batch QC Pass Count</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {activeDelivery?.qc_passed_units != null
                      ? `${Number(activeDelivery.qc_passed_units).toLocaleString('en-IN')} / ${Number(
                          activeOrder.quantity
                        ).toLocaleString('en-IN')} units (${activeDelivery.qc_report_id})`
                      : 'Pending Pre-Dispatch QC'}
                  </span>
                </div>
                {activeDelivery?.signed_slip_url && (
                  <div className="sm:col-span-2 pt-2 border-t border-earth-100">
                    <span className="text-slate-500 block text-[11px]">Signed Delivery Slip URL</span>
                    <span className="font-mono text-[11px] text-forest-800 break-all">
                      {activeDelivery.signed_slip_url}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

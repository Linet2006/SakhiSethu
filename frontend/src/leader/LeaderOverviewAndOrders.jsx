import { useMemo, useState } from 'react';
import {
    Activity,
    Users,
    Vote,
    Wallet,
    Share2,
    ShieldCheck,
    PhoneCall,
    Smartphone,
    Radio,
    Inbox,
    Calculator,
    PackageCheck,
    ClipboardCheck,
    CheckCircle2,
    AlertTriangle,
    ArrowRight,
    Scale,
} from 'lucide-react';
import { useGroupSync } from '../shared/context/GroupSyncContext';
import IncomingBuyerRequestsPanel from './IncomingBuyerRequestsPanel';

const ORDER_STAGES = [
    'Sample Sign-Off',
    'Majority Vote',
    'Material Dispatched',
    'In Production',
    '10-Point QC',
    'Dispatched',
    'Settled',
];

const QC_CHECKLIST_ITEMS = [
    'Raw Material Grade & Shade Match',
    'Stitching / Assembly Uniformity',
    'Dimension & Weight Tolerance',
    'Edge Finishing & Seam Strength',
    'Surface Cleanliness & Stain Check',
    'Colorfastness / Moisture Resistance',
    'SHG Label & Batch Tag Accuracy',
    'Unit Count Verification per Carton',
    'Protective Inner & Outer Packaging',
    'Dispatch Seal & Buyer Invoice Match',
];

function ChannelBadge({ channel }) {
    const normalized = channel || 'App';
    const styles = {
        App: 'bg-emerald-50 text-[#0F8B78] border-[#0F8B78]/25',
        'Voice Call': 'bg-amber-50 text-[#C84B11] border-[#E59500]/30',
        IVR: 'bg-[#072B27]/5 text-[#072B27] border-[#072B27]/20',
    };
    const Icon =
        normalized === 'Voice Call' ? PhoneCall : normalized === 'IVR' ? Radio : Smartphone;

    return (
        <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                styles[normalized] || styles.App
            }`}
        >
            <Icon className="h-3 w-3" />
            {normalized}
        </span>
    );
}

/* 1. LEADER OVERVIEW TAB */
export function LeaderOverview() {
    const { members, activeOrder, activeVote, sharedWork, payoutBatch } = useGroupSync();

    const kpis = [
        {
            label: 'Active Order Status',
            value: activeOrder?.stage || '—',
            sub: activeOrder?.totalValue
                ? `₹${Number(activeOrder.totalValue).toLocaleString('en-IN')} Order Value`
                : 'No active order synced',
            icon: Activity,
            accent: 'text-[#0F8B78]',
        },
        {
            label: 'Sakhis Active',
            value: String(members.length),
            sub: `${members.filter((m) => m.sharing).length} sharing work`,
            icon: Users,
            accent: 'text-[#072B27]',
        },
        {
            label: 'Ongoing Vote Tally',
            value: activeVote ? `${activeVote.yesCount} YES / ${activeVote.noCount} NO` : '—',
            sub: activeVote
                ? activeVote.majorityReached
                    ? 'Majority Reached'
                    : `${activeVote.pendingCount} pending`
                : 'No active vote',
            icon: Vote,
            accent: 'text-[#C84B11]',
        },
        {
            label: 'Pending Payout Pool',
            value:
                payoutBatch?.totalPool !== undefined && payoutBatch?.totalPool !== null
                    ? `₹${Number(payoutBatch.totalPool).toLocaleString('en-IN')}`
                    : '₹0',
            sub: payoutBatch?.status || 'Awaiting batch',
            icon: Wallet,
            accent: 'text-[#0F8B78]',
        },
    ];

    return (
        <div className="space-y-6">
            <div>
                <span className="text-xs font-bold uppercase tracking-widest text-[#C84B11]">
                    Group Operations Command
                </span>
                <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">Leader Overview</h1>
            </div>

            {/* KPI Summary Cards */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {kpis.map((kpi) => {
                    const Icon = kpi.icon;
                    return (
                        <div
                            key={kpi.label}
                            className="rounded-2xl border border-[#072B27]/12 bg-white p-5 shadow-sm"
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-[#072B27]/60">
                                    {kpi.label}
                                </span>
                                <Icon className={`h-4 w-4 ${kpi.accent}`} />
                            </div>
                            <p className="mt-2 font-serif text-2xl font-bold text-[#072B27]">
                                {kpi.value}
                            </p>
                            <p className="mt-1 text-xs text-[#072B27]/60">{kpi.sub}</p>
                        </div>
                    );
                })}
            </div>

            {/* Incoming Live Buyer Requests */}
            <IncomingBuyerRequestsPanel />

            {/* Live Sakhi Progress Table */}
            <section className="overflow-hidden rounded-2xl border border-[#072B27]/12 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#072B27]/10 px-5 py-4">
                    <div>
                        <h2 className="font-serif text-lg font-bold">Live Sakhi Progress</h2>
                        <p className="text-xs text-[#072B27]/65">
                            Real-time task completion synced across App, AI Voice Call, and Exotel IVR
                        </p>
                    </div>
                    <span className="rounded-full bg-[#FAF8F3] px-3 py-1 text-[11px] font-semibold text-[#072B27]/70">
                        {members.length} Members
                    </span>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-[#072B27] text-emerald-100">
                            <tr>
                                <th className="px-4 py-3 font-semibold">Sakhi (ID)</th>
                                <th className="px-4 py-3 font-semibold">Current Task</th>
                                <th className="px-4 py-3 font-semibold">Percent Completed</th>
                                <th className="px-4 py-3 font-semibold">Remaining Duration</th>
                                <th className="px-4 py-3 font-semibold">Sharing</th>
                                <th className="px-4 py-3 font-semibold">Last Update Channel</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#072B27]/10">
                            {members.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-10 text-center text-[#072B27]/60">
                                        <Inbox className="mx-auto mb-2 h-8 w-8 text-[#072B27]/30" />
                                        No Sakhi progress records synced yet. Live PostgreSQL/AI call updates will appear here.
                                    </td>
                                </tr>
                            ) : (
                                members.map((member) => {
                                    const pct = Math.min(100, Math.max(0, Number(member.percentCompleted) || 0));
                                    return (
                                        <tr key={member.id} className="hover:bg-[#FAF8F3]">
                                            <td className="px-4 py-3 font-semibold text-[#072B27]">
                                                {member.name}{' '}
                                                <span className="font-mono text-[11px] text-[#072B27]/60">
                                                    ({member.id})
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 font-mono">
                                                {member.currentTaskId || '—'}
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="flex items-center gap-2">
                                                    <div className="h-2 w-24 overflow-hidden rounded-full bg-[#072B27]/10">
                                                        <div
                                                            className="h-full rounded-full bg-[#0F8B78]"
                                                            style={{ width: `${pct}%` }}
                                                        />
                                                    </div>
                                                    <span className="font-bold text-[#0F8B78]">{pct}%</span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3">{member.remainingDuration || '—'}</td>
                                            <td className="px-4 py-3">
                                                <span
                                                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                                        member.sharing
                                                            ? 'bg-amber-100 text-[#C84B11]'
                                                            : 'bg-[#072B27]/5 text-[#072B27]/60'
                                                    }`}
                                                >
                                                    {member.sharing ? 'Active' : 'No'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <ChannelBadge channel={member.lastUpdateChannel} />
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            {/* Peer Work-Sharing Feed */}
            <section className="rounded-2xl border border-[#072B27]/12 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#072B27]/10 pb-3">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E59500]/15 text-[#C84B11]">
                            <Share2 className="h-4 w-4" />
                        </div>
                        <div>
                            <h2 className="font-serif text-lg font-bold">Peer Work-Sharing Feed</h2>
                            <p className="text-xs text-[#072B27]/65">
                                Live handoffs from the Sharing Table
                            </p>
                        </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0F8B78]/30 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-[#0F8B78]">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        ACID Ledger • Zero Drift
                    </span>
                </div>

                {sharedWork.length === 0 ? (
                    <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-[#072B27]/20 bg-[#FAF8F3] p-5 text-xs text-[#072B27]/65">
                        <Share2 className="h-4 w-4 shrink-0 text-[#0F8B78]" />
                        No peer work-sharing handoffs recorded yet. Verified transfers between Sakhis will stream here.
                    </div>
                ) : (
                    <div className="mt-4 space-y-2.5">
                        {sharedWork.map((item, idx) => (
                            <div
                                key={`${item.fromId}-${item.toId}-${item.sharedTaskId}-${idx}`}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#072B27]/10 bg-[#FAF8F3] px-4 py-3 text-xs"
                            >
                                <div className="flex items-center gap-2 font-semibold text-[#072B27]">
                                    <span>
                                        {item.fromName || item.fromId} ({item.fromId})
                                    </span>
                                    <ArrowRight className="h-3.5 w-3.5 text-[#C84B11]" />
                                    <span>
                                        {item.toName || item.toId} ({item.toId})
                                    </span>
                                    <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-[#072B27]/70">
                                        {item.sharedTaskId}
                                    </span>
                                </div>
                                <div className="flex items-center gap-4">
                                    <span className="text-[#072B27]/70">
                                        Units: <strong>{item.amountOfWorkShared}</strong>
                                    </span>
                                    <span className="font-bold text-[#0F8B78]">
                                        ₹{Number(item.moneyValueOfShare || 0).toLocaleString('en-IN')}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>
        </div>
    );
}

/* 2. ORDERS & QC TAB */
export function LeaderOrdersAndQC() {
    const {
        members,
        orders,
        activeOrder,
        activeVote,
        startVote,
        acceptBuyerOrder,
        confirmOrderPayment,
        createOrder,
        updateBuyerOrderStatus,
        allocateOrder,
        saveQcChecklist,
        triggerRawMaterials,
    } = useGroupSync();

    const serviceOrders = useMemo(
        () => (orders || []).filter((o) => o.order_type === 'service_booking'),
        [orders]
    );

    // True-Cost Quote Builder state
    const [materialCost, setMaterialCost] = useState('');
    const [labourCost, setLabourCost] = useState('');
    const [marginPct, setMarginPct] = useState('20');
    const [orderUnits, setOrderUnits] = useState('');

    // Buyer-facing stage controller state
    const [selectedStage, setSelectedStage] = useState(activeOrder?.stage || ORDER_STAGES[0]);
    const [statusNotice, setStatusNotice] = useState('');

    // 10-Point QC state: 'pending' | 'pass' | 'rework'
    const [qcResults, setQcResults] = useState(() =>
        QC_CHECKLIST_ITEMS.map((label, index) => ({
            id: index + 1,
            label,
            status: 'pending',
        }))
    );

    const perUnitQuote = useMemo(() => {
        const mat = Number(materialCost) || 0;
        const lab = Number(labourCost) || 0;
        const margin = Number(marginPct) || 0;
        const base = mat + lab;
        return base * (1 + margin / 100);
    }, [materialCost, labourCost, marginPct]);

    const totalOrderValue = useMemo(() => {
        const units = Number(orderUnits) || 0;
        return perUnitQuote * units;
    }, [perUnitQuote, orderUnits]);

    const passCount = qcResults.filter((q) => q.status === 'pass').length;
    const reworkCount = qcResults.filter((q) => q.status === 'rework').length;
    const allQcPassed = passCount === QC_CHECKLIST_ITEMS.length && reworkCount === 0;

    // Fair Auto-Split Allocator based on work & workDuration
    const allocations = useMemo(() => {
        const totalUnits = Number(orderUnits) || 0;
        if (members.length === 0 || totalUnits <= 0) return [];

        const weights = members.map((m) => Math.max(1, Number(m.workDuration) || 1));
        const totalWeight = weights.reduce((sum, w) => sum + w, 0);

        return members.map((m, idx) => {
            const share = Math.round((weights[idx] / totalWeight) * totalUnits);
            return {
                id: m.id,
                name: m.name,
                work: m.work || '—',
                workDuration: m.workDuration ?? '—',
                allocatedUnits: share,
            };
        });
    }, [members, orderUnits]);

    const handleCreateOrder = async () => {
        const qty = Number(orderUnits) || 0;
        if (qty <= 0) {
            setStatusNotice('Enter a positive Order Units count to create an order.');
            return;
        }
        try {
            const created = await createOrder({
                title: `SHG Bulk Order (${qty} units)`,
                taskType: 'Production',
                quantity: qty,
                materialCost: Number(materialCost) || 0,
                labourCost: Number(labourCost) || 0,
                marginPercent: Number(marginPct) || 20,
            });
            setStatusNotice(`Order ${created.order_id} created in PostgreSQL.`);
        } catch (err) {
            setStatusNotice(err.message || 'Failed to create order.');
        }
    };

    const handleAllocateUnits = async () => {
        if (!activeOrder?.orderId) {
            setStatusNotice('Create an order first before allocating units.');
            return;
        }
        try {
            await allocateOrder(activeOrder.orderId);
            setStatusNotice(`Allocated ${activeOrder.orderId} units across group Sakhis.`);
        } catch (err) {
            setStatusNotice(err.message || 'Failed to allocate units.');
        }
    };

    const handleUpdateBuyerStatus = async () => {
        if (selectedStage === 'Dispatched' && !allQcPassed) {
            setStatusNotice('Complete all 10 QC checkpoints as Passed before moving to Dispatched.');
            return;
        }
        try {
            await updateBuyerOrderStatus({
                orderId: activeOrder?.orderId,
                stage: selectedStage,
            });
            setStatusNotice(`Buyer-facing order status updated to "${selectedStage}".`);
        } catch (err) {
            setStatusNotice(err.message || 'Failed to update order status.');
        }
    };

    const handleTriggerRawMaterial = async () => {
        if (!activeVote?.majorityReached || !activeOrder?.orderId) return;
        try {
            await triggerRawMaterials(activeOrder.orderId);
            setSelectedStage('Material Dispatched');
            setStatusNotice('Consolidated raw material order triggered after majority approval.');
        } catch (err) {
            setStatusNotice(err.message || 'Failed to trigger raw material order.');
        }
    };

    const setQcItemStatus = async (id, nextStatus) => {
        const nextList = qcResults.map((item) =>
            item.id === id ? { ...item, status: nextStatus } : item
        );
        setQcResults(nextList);
        if (activeOrder?.orderId) {
            const passed =
                nextList.filter((q) => q.status === 'pass').length === QC_CHECKLIST_ITEMS.length &&
                nextList.filter((q) => q.status === 'rework').length === 0;
            try {
                await saveQcChecklist({
                    orderId: activeOrder.orderId,
                    qcChecklist: nextList,
                    qcPassed: passed,
                });
            } catch {
                // Keep local state if order not yet saved
            }
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <span className="text-xs font-bold uppercase tracking-widest text-[#0F8B78]">
                    Quote, Allocation &amp; Quality Gate
                </span>
                <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">Orders &amp; QC</h1>
            </div>

            {statusNotice && (
                <div className="flex items-center gap-2.5 rounded-xl border border-[#0F8B78]/30 bg-emerald-50 px-4 py-3 text-xs font-semibold text-[#072B27]">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F8B78]" />
                    {statusNotice}
                </div>
            )}

            {/* Incoming Live Buyer Requests (Bulk B2B Quotes, Samples, Dispatch) */}
            <IncomingBuyerRequestsPanel />

            {/* Incoming Direct SHG Service Bookings & Two-Stage UTR Verification */}
            <section className="rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="font-serif text-lg font-bold">
                            Incoming Service Booking Requests
                        </h2>
                        <p className="text-xs text-[#072B27]/65">
                            Launch Worker Vote → Accept Order &amp; Unlock Initial Payment → Verify UTR → Production &amp; Final Payment
                        </p>
                    </div>
                    <span className="rounded-full bg-[#FAF8F3] px-3 py-1 text-[11px] font-bold text-[#072B27]">
                        {serviceOrders.length} Service Bookings
                    </span>
                </div>

                {serviceOrders.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#072B27]/20 bg-[#FAF8F3] p-5 text-center text-xs text-[#072B27]/65">
                        No direct service bookings received yet. Bookings from the SHG Service Marketplace will appear here live.
                    </div>
                ) : (
                    <div className="space-y-3">
                        {serviceOrders.map((ord) => {
                            const orderRef = ord.order_id || ord.order_code || ord.id;
                            const canAccept =
                                ord.status === 'voting_in_progress' &&
                                (activeVote?.orderRef === orderRef || activeVote?.orderId === ord.id) &&
                                activeVote?.majorityReached;

                            return (
                                <div
                                    key={ord.id || orderRef}
                                    className="rounded-xl border border-[#072B27]/12 bg-[#FAF8F3] p-4 space-y-3 text-xs"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <span className="font-mono font-bold text-[#0F8B78]">
                                                {orderRef}
                                            </span>{' '}
                                            <span className="font-bold text-[#072B27]">{ord.title}</span>
                                            <p className="text-[11px] text-[#072B27]/65">
                                                Dates:{' '}
                                                {Array.isArray(ord.booked_dates) && ord.booked_dates.length > 0
                                                    ? ord.booked_dates.join(', ')
                                                    : '—'}{' '}
                                                • Workers: {ord.workers_booked} • Total: ₹
                                                {Number(ord.total_price || 0).toLocaleString('en-IN')}
                                            </p>
                                        </div>

                                        <div className="flex flex-wrap gap-2">
                                            <span className="rounded-full bg-[#072B27] px-3 py-1 text-[11px] font-bold text-white">
                                                {ord.status}
                                            </span>
                                            <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-[#C84B11]">
                                                Delivery: {ord.delivery_status}
                                            </span>
                                        </div>
                                    </div>

                                    {(ord.initial_payment_utr || ord.final_payment_utr) && (
                                        <div className="rounded-lg bg-white px-3 py-2 text-[11px] text-[#072B27]">
                                            {ord.initial_payment_utr && (
                                                <span>
                                                    Initial UTR:{' '}
                                                    <strong className="font-mono">{ord.initial_payment_utr}</strong> (
                                                    {ord.initial_payment_status}){' '}
                                                </span>
                                            )}
                                            {ord.final_payment_utr && (
                                                <span className="ml-2">
                                                    Final UTR:{' '}
                                                    <strong className="font-mono">{ord.final_payment_utr}</strong> (
                                                    {ord.final_payment_status})
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    <div className="flex flex-wrap gap-2">
                                        {ord.status === 'pending_leader_review' && (
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    try {
                                                        await startVote({
                                                            orderRef,
                                                            voteType: 'order_accept',
                                                            question: `Accept booking ${orderRef} (${ord.title})?`,
                                                            language: 'Hindi',
                                                        });
                                                        setStatusNotice(`Worker vote launched for ${orderRef}.`);
                                                    } catch (err) {
                                                        setStatusNotice(err.message);
                                                    }
                                                }}
                                                className="rounded-lg bg-[#E59500] px-3 py-2 font-bold text-[#072B27]"
                                            >
                                                Launch Worker Vote
                                            </button>
                                        )}

                                        {ord.status === 'voting_in_progress' && (
                                            <button
                                                type="button"
                                                disabled={!canAccept}
                                                onClick={async () => {
                                                    try {
                                                        await acceptBuyerOrder(orderRef);
                                                        setStatusNotice(
                                                            `Order ${orderRef} accepted & Buyer initial payment unlocked.`
                                                        );
                                                    } catch (err) {
                                                        setStatusNotice(err.message);
                                                    }
                                                }}
                                                className={`rounded-lg px-3 py-2 font-bold ${
                                                    canAccept
                                                        ? 'bg-[#0F8B78] text-white'
                                                        : 'cursor-not-allowed bg-white text-[#072B27]/40'
                                                }`}
                                            >
                                                Accept Order &amp; Unlock Buyer Initial Payment
                                            </button>
                                        )}

                                        {(ord.status === 'initial_payment_submitted' ||
                                            ord.status === 'awaiting_initial_payment') && (
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    try {
                                                        await confirmOrderPayment(orderRef, 'initial');
                                                        setStatusNotice(
                                                            `Initial payment verified for ${orderRef}. Order is now In Production & allocated to Sakhis.`
                                                        );
                                                    } catch (err) {
                                                        setStatusNotice(err.message);
                                                    }
                                                }}
                                                className="rounded-lg bg-[#0F8B78] px-3 py-2 font-bold text-white"
                                            >
                                                Verify &amp; Confirm Initial Payment
                                            </button>
                                        )}

                                        {ord.status === 'in_production' && (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        try {
                                                            await allocateOrder(orderRef);
                                                            setStatusNotice(`Allocated ${orderRef} to Sakhis.`);
                                                        } catch (err) {
                                                            setStatusNotice(err.message);
                                                        }
                                                    }}
                                                    className="rounded-lg bg-[#072B27] px-3 py-2 font-bold text-white"
                                                >
                                                    Allocate to Sakhis
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        try {
                                                            await updateBuyerOrderStatus({
                                                                orderId: orderRef,
                                                                stage: 'awaiting_final_payment',
                                                                deliveryStatus: 'completed',
                                                            });
                                                            setStatusNotice(
                                                                `${orderRef} marked Completed & Final Payment unlocked for Buyer.`
                                                            );
                                                        } catch (err) {
                                                            setStatusNotice(err.message);
                                                        }
                                                    }}
                                                    className="rounded-lg bg-[#E59500] px-3 py-2 font-bold text-[#072B27]"
                                                >
                                                    Mark Completed &amp; Unlock Final Payment
                                                </button>
                                            </>
                                        )}

                                        {(ord.status === 'final_payment_submitted' ||
                                            ord.status === 'awaiting_final_payment') && (
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    try {
                                                        await confirmOrderPayment(orderRef, 'final');
                                                        setStatusNotice(
                                                            `Final payment verified for ${orderRef}. Go to Payouts to distribute wages to Sakhis.`
                                                        );
                                                    } catch (err) {
                                                        setStatusNotice(err.message);
                                                    }
                                                }}
                                                className="rounded-lg bg-[#0F8B78] px-3 py-2 font-bold text-white"
                                            >
                                                Verify &amp; Confirm Final Payment
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
                {/* 1. True-Cost Quote Builder */}
                <section className="rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#072B27] text-[#F5A623]">
                            <Calculator className="h-4 w-4" />
                        </div>
                        <div>
                            <h2 className="font-serif text-lg font-bold">True-Cost Quote Builder</h2>
                            <p className="text-xs text-[#072B27]/65">
                                Transparent unit economics with fair SHG margin
                            </p>
                        </div>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-semibold text-[#072B27]">
                            Material (₹ / unit)
                            <input
                                type="number"
                                min="0"
                                value={materialCost}
                                onChange={(e) => setMaterialCost(e.target.value)}
                                placeholder="0"
                                className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                            />
                        </label>
                        <label className="block text-xs font-semibold text-[#072B27]">
                            Labour (₹ / unit)
                            <input
                                type="number"
                                min="0"
                                value={labourCost}
                                onChange={(e) => setLabourCost(e.target.value)}
                                placeholder="0"
                                className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                            />
                        </label>
                        <label className="block text-xs font-semibold text-[#072B27]">
                            Margin (%)
                            <input
                                type="number"
                                min="0"
                                value={marginPct}
                                onChange={(e) => setMarginPct(e.target.value)}
                                className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                            />
                        </label>
                        <label className="block text-xs font-semibold text-[#072B27]">
                            Order Units
                            <input
                                type="number"
                                min="0"
                                value={orderUnits}
                                onChange={(e) => setOrderUnits(e.target.value)}
                                placeholder="0"
                                className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                            />
                        </label>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#072B27] p-4 text-white">
                        <div>
                            <span className="text-[11px] uppercase tracking-wider text-emerald-200/75">
                                Fair Per-Unit Quote
                            </span>
                            <p className="mt-1 font-serif text-xl font-bold text-[#F5A623]">
                                ₹{perUnitQuote.toFixed(2)}
                            </p>
                        </div>
                        <div>
                            <span className="text-[11px] uppercase tracking-wider text-emerald-200/75">
                                Total Order Value
                            </span>
                            <p className="mt-1 font-serif text-xl font-bold text-white">
                                ₹{totalOrderValue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </p>
                        </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={handleCreateOrder}
                            className="flex-1 rounded-xl bg-[#E59500] px-4 py-2.5 text-xs font-bold text-[#072B27] transition hover:bg-[#f5a623]"
                        >
                            Create Order in Ledger
                        </button>
                        <button
                            type="button"
                            onClick={handleAllocateUnits}
                            className="flex-1 rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-4 py-2.5 text-xs font-bold text-[#072B27] transition hover:bg-[#072B27] hover:text-white"
                        >
                            Allocate Units to Sakhis
                        </button>
                    </div>
                </section>

                {/* 2. Buyer-Facing Order Status Controller */}
                <section className="flex flex-col justify-between rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm">
                    <div>
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="font-serif text-lg font-bold">
                                Buyer-Facing Order Status
                            </h2>
                            <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-[#0F8B78]">
                                Current: {activeOrder?.stage || 'Not Started'}
                            </span>
                        </div>
                        <p className="mt-1 text-xs text-[#072B27]/65">
                            Sync verified stage milestones directly to the Buyer portal.
                        </p>

                        <div className="mt-4 flex flex-wrap gap-2">
                            {ORDER_STAGES.map((stage) => (
                                <button
                                    key={stage}
                                    type="button"
                                    onClick={() => setSelectedStage(stage)}
                                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                                        selectedStage === stage
                                            ? 'border-[#072B27] bg-[#072B27] text-white'
                                            : 'border-[#072B27]/15 bg-[#FAF8F3] text-[#072B27] hover:border-[#0F8B78]'
                                    }`}
                                >
                                    {stage}
                                </button>
                            ))}
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={handleUpdateBuyerStatus}
                        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E59500] px-4 py-3 text-xs font-bold text-[#072B27] transition hover:bg-[#f5a623]"
                    >
                        Update Buyer Status
                    </button>
                </section>
            </div>

            {/* 3. Fair Auto-Split Allocator & Consolidated Raw Material Trigger */}
            <section className="rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E59500]/15 text-[#C84B11]">
                            <Scale className="h-4 w-4" />
                        </div>
                        <div>
                            <h2 className="font-serif text-lg font-bold">Fair Auto-Split Allocator</h2>
                            <p className="text-xs text-[#072B27]/65">
                                Distributes order units across members by skill (work) &amp; available workDuration
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        disabled={!activeVote?.majorityReached}
                        onClick={handleTriggerRawMaterial}
                        className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                            activeVote?.majorityReached
                                ? 'bg-[#0F8B78] text-white hover:bg-[#0d7767]'
                                : 'cursor-not-allowed border border-[#072B27]/15 bg-[#FAF8F3] text-[#072B27]/45'
                        }`}
                    >
                        <PackageCheck className="h-4 w-4" />
                        Trigger Consolidated Raw Material Order
                    </button>
                </div>

                {!activeVote?.majorityReached && (
                    <p className="mt-2 text-[11px] font-medium text-[#C84B11]">
                        Locked until Group Majority Vote passes in IVR Voting.
                    </p>
                )}

                {allocations.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-[#072B27]/20 bg-[#FAF8F3] p-5 text-center text-xs text-[#072B27]/65">
                        {members.length === 0
                            ? 'No group members loaded yet. Member allocations by work & workDuration will compute automatically once Sakhis are synced.'
                            : 'Enter Order Units in the Quote Builder above to preview fair unit allocation.'}
                    </div>
                ) : (
                    <div className="mt-4 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-[#072B27]/5 text-[#072B27]">
                                <tr>
                                    <th className="px-4 py-2.5 font-semibold">Sakhi (ID)</th>
                                    <th className="px-4 py-2.5 font-semibold">Work Skill</th>
                                    <th className="px-4 py-2.5 font-semibold">Work Duration</th>
                                    <th className="px-4 py-2.5 font-semibold">Allocated Units</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#072B27]/10">
                                {allocations.map((row) => (
                                    <tr key={row.id}>
                                        <td className="px-4 py-2.5 font-semibold">
                                            {row.name} ({row.id})
                                        </td>
                                        <td className="px-4 py-2.5">{row.work}</td>
                                        <td className="px-4 py-2.5">{row.workDuration}</td>
                                        <td className="px-4 py-2.5 font-bold text-[#0F8B78]">
                                            {row.allocatedUnits} units
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {/* 4. 10-Point Quality Gate Checklist */}
            <section className="rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#072B27]/10 pb-4">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#072B27] text-[#F5A623]">
                            <ClipboardCheck className="h-4 w-4" />
                        </div>
                        <div>
                            <h2 className="font-serif text-lg font-bold">10-Point Quality Gate Checklist</h2>
                            <p className="text-xs text-[#072B27]/65">
                                Pre-dispatch batch verification required before unlocking Dispatched status
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-bold">
                        <span className="rounded-full bg-emerald-50 px-3 py-1 text-[#0F8B78]">
                            Pass: {passCount}/10
                        </span>
                        <span className="rounded-full bg-rose-50 px-3 py-1 text-rose-700">
                            Rework: {reworkCount}
                        </span>
                    </div>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {qcResults.map((item) => (
                        <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-[#072B27]/10 bg-[#FAF8F3] px-3.5 py-3"
                        >
                            <span className="text-xs font-semibold text-[#072B27]">
                                {item.id}. {item.label}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setQcItemStatus(item.id, 'pass')}
                                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                                        item.status === 'pass'
                                            ? 'bg-[#0F8B78] text-white'
                                            : 'bg-white text-[#072B27]/70 hover:bg-emerald-50'
                                    }`}
                                >
                                    Pass
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setQcItemStatus(item.id, 'rework')}
                                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                                        item.status === 'rework'
                                            ? 'bg-[#C84B11] text-white'
                                            : 'bg-white text-[#072B27]/70 hover:bg-rose-50'
                                    }`}
                                >
                                    Rework
                                </button>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="mt-4 flex items-center gap-2 text-xs font-semibold">
                    {allQcPassed ? (
                        <span className="inline-flex items-center gap-1.5 text-[#0F8B78]">
                            <CheckCircle2 className="h-4 w-4" /> Quality Gate Passed — Ready for Dispatched status.
                        </span>
                    ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#C84B11]">
                            <AlertTriangle className="h-4 w-4" /> Dispatched status remains gated until all 10 checkpoints pass.
                        </span>
                    )}
                </div>
            </section>
        </div>
    );
}

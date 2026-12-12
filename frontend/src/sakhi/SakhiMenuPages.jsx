import { useState } from 'react';
import {
    User,
    Phone,
    Hash,
    Users,
    Briefcase,
    Clock,
    Star,
    Share2,
    Wallet,
    MapPin,
    Mail,
    CheckCircle2,
    Volume2,
} from 'lucide-react';
import { useGroupSync } from '../shared/context/GroupSyncContext';
import { useVoiceIO } from '../shared/hooks/useVoiceIO';

/* 1. ACCOUNT PAGE — Exact Columns from Workers(Sakhis) -> personal Data */
export function SakhiAccount() {
    const { personalData } = useGroupSync();

    const fields = [
        { label: 'ID (Personal ID)', value: personalData?.id, icon: Hash },
        { label: 'GID (Group ID)', value: personalData?.gid, icon: Users },
        { label: 'Name', value: personalData?.name, icon: User },
        { label: 'Phone Number', value: personalData?.phoneNumber, icon: Phone },
        { label: 'Work', value: personalData?.work, icon: Briefcase },
        { label: 'Work Duration', value: personalData?.workDuration, icon: Clock },
        { label: 'Happiness Score (Rating)', value: personalData?.happinessScore, icon: Star },
    ];

    return (
        <div className="space-y-6">
            {/* Profile Header Card */}
            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-[#072B27] p-6 text-white sm:flex-row sm:items-center">
                <div className="flex items-center gap-4">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#E59500] bg-[#0D3F39] text-[#F5A623]">
                        <User className="h-8 w-8" />
                    </div>
                    <div>
                        <span className="text-[11px] font-bold uppercase tracking-widest text-[#F5A623]">
                            Sakhi Account Details
                        </span>
                        <h1 className="mt-0.5 font-serif text-2xl font-bold">
                            {personalData?.name || 'Not Signed In Yet'}
                        </h1>
                        <p className="text-xs text-emerald-200/75">
                            ID: {personalData?.id || '—'} • Group ID: {personalData?.gid || '—'}
                        </p>
                    </div>
                </div>

                <div className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-center">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-200/75">
                        Happiness Score
                    </div>
                    <div className="mt-0.5 inline-flex items-center gap-1 font-serif text-xl font-bold text-[#F5A623]">
                        <Star className="h-4 w-4" /> {personalData?.happinessScore ?? '—'}
                    </div>
                </div>
            </div>

            {/* Personal Data Grid */}
            <div className="grid gap-4 sm:grid-cols-2">
                {fields.map((item) => {
                    const Icon = item.icon;
                    return (
                        <div
                            key={item.label}
                            className="flex items-start gap-3.5 rounded-2xl border border-[#072B27]/12 bg-white p-4 shadow-sm"
                        >
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#072B27]/5 text-[#0F8B78]">
                                <Icon className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#072B27]/60">
                                    {item.label}
                                </p>
                                <p className="mt-1 text-sm font-bold text-[#072B27]">
                                    {item.value ?? '—'}
                                </p>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

/* 2. SHARED WORK PAGE — Exact Columns from Sharing Table */
export function SakhiSharedWork() {
    const { sharedWork: sharedRecords } = useGroupSync();

    const totalShareValue = sharedRecords.reduce(
        (sum, item) => sum + (Number(item.moneyValueOfShare) || 0),
        0
    );

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <span className="text-xs font-bold uppercase tracking-widest text-[#C84B11]">
                        Peer Work-Sharing
                    </span>
                    <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">Shared Work</h1>
                </div>
                <div className="rounded-xl border border-[#072B27]/12 bg-white px-4 py-2.5 text-right shadow-sm">
                    <div className="text-[10px] font-semibold uppercase text-[#072B27]/60">
                        Expected Earnings from Shared Work
                    </div>
                    <div className="font-serif text-xl font-bold text-[#0F8B78]">
                        ₹{totalShareValue.toLocaleString('en-IN')}
                    </div>
                </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[#072B27]/12 bg-white shadow-sm">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-[#072B27] text-emerald-100">
                            <tr>
                                <th className="px-4 py-3 font-semibold">From ID</th>
                                <th className="px-4 py-3 font-semibold">From Name</th>
                                <th className="px-4 py-3 font-semibold">Shared Task ID</th>
                                <th className="px-4 py-3 font-semibold">Amount of Work Shared</th>
                                <th className="px-4 py-3 font-semibold">Money Value Of Share</th>
                                <th className="px-4 py-3 font-semibold">Percent Task Completed</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#072B27]/10">
                            {sharedRecords.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-10 text-center text-[#072B27]/60">
                                        <Share2 className="mx-auto mb-2 h-8 w-8 text-[#072B27]/30" />
                                        No shared work records yet.
                                    </td>
                                </tr>
                            ) : (
                                sharedRecords.map((row) => (
                                    <tr key={`${row.fromId}-${row.sharedTaskId}`} className="hover:bg-[#FAF8F3]">
                                        <td className="px-4 py-3 font-mono">{row.fromId}</td>
                                        <td className="px-4 py-3 font-semibold">{row.fromName}</td>
                                        <td className="px-4 py-3 font-mono">{row.sharedTaskId}</td>
                                        <td className="px-4 py-3">{row.amountOfWorkShared}</td>
                                        <td className="px-4 py-3 font-bold text-[#0F8B78]">₹{row.moneyValueOfShare}</td>
                                        <td className="px-4 py-3">{row.percentTaskCompleted}%</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

/* 3. TOTAL EARNINGS PAGE — Cumulative Amount + Audio Pay Slip + Receipt Confirmation */
export function SakhiTotalEarnings() {
    const {
        history: earningsHistory,
        payouts = [],
        totalEarnings: syncedTotal,
        confirmPayoutReceived,
    } = useGroupSync();
    const [confirmMsg, setConfirmMsg] = useState('');
    const { speak, speaking, stopSpeaking } = useVoiceIO('en-IN');

    const totalEarned =
        syncedTotal ||
        earningsHistory.reduce((sum, item) => sum + (Number(item.moneyEarned) || 0), 0);

    const handleListenPaySlip = () => {
        if (speaking) {
            stopSpeaking();
            return;
        }
        const pendingDisbursement = payouts.find((p) => p.disbursementStatus === 'sent_by_leader');
        const summary = pendingDisbursement
            ? `Your total earned amount is ${totalEarned} rupees. You have a new payout of ${pendingDisbursement.netPayable} rupees sent by your Leader for batch ${pendingDisbursement.batchId}. Please tap Mark Payment Received.`
            : `Your total verified earnings on SakhiSetu are ${totalEarned} rupees across ${earningsHistory.length} completed tasks.`;
        speak(summary);
    };

    const handleConfirmReceived = async (payoutId) => {
        setConfirmMsg('');
        try {
            const res = await confirmPayoutReceived(payoutId);
            setConfirmMsg(
                res.orderSettled
                    ? 'Payment receipt confirmed! All group Sakhis confirmed—order is now Settled.'
                    : 'Payment receipt confirmed and synced with your Leader.'
            );
        } catch (err) {
            setConfirmMsg(err.message || 'Failed to confirm receipt.');
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#072B27] p-6 text-white shadow-md">
                <div>
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#F5A623]">
                        <Wallet className="h-4 w-4" /> Total Earnings Until Today
                    </div>
                    <div className="mt-2 font-serif text-4xl font-bold">
                        ₹{totalEarned.toLocaleString('en-IN')}
                    </div>
                    <p className="mt-1 text-xs text-emerald-200/75">
                        Calculated directly from verified tasks in your History ledger
                    </p>
                </div>

                <button
                    type="button"
                    onClick={handleListenPaySlip}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#E59500] px-4 py-2.5 text-xs font-bold text-[#072B27] transition hover:bg-[#f5a623]"
                >
                    <Volume2 className="h-4 w-4" />
                    {speaking ? 'Stop Audio' : 'Listen to Pay Slip'}
                </button>
            </div>

            {confirmMsg && (
                <div className="flex items-center gap-2 rounded-xl border border-[#0F8B78]/30 bg-emerald-50 px-4 py-3 text-xs font-semibold text-[#072B27]">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F8B78]" />
                    {confirmMsg}
                </div>
            )}

            {payouts.length > 0 && (
                <div className="rounded-2xl border border-[#072B27]/12 bg-white p-5 shadow-sm space-y-3">
                    <h2 className="font-serif text-base font-bold text-[#072B27]">
                        Payout Disbursements from Leader
                    </h2>
                    {payouts.map((p) => (
                        <div
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#072B27]/10 bg-[#FAF8F3] px-4 py-3 text-xs"
                        >
                            <div>
                                <p className="font-bold text-[#072B27]">
                                    Batch {p.batchId} {p.orderId ? `• ${p.orderId}` : ''}
                                </p>
                                <p className="text-[#072B27]/70">
                                    Net Payable:{' '}
                                    <strong className="text-[#0F8B78]">
                                        ₹{p.netPayable.toLocaleString('en-IN')}
                                    </strong>
                                </p>
                            </div>

                            {p.disbursementStatus === 'sent_by_leader' ? (
                                <button
                                    type="button"
                                    onClick={() => handleConfirmReceived(p.id)}
                                    className="rounded-xl bg-[#E59500] px-4 py-2 text-xs font-bold text-[#072B27] transition hover:bg-[#f5a623]"
                                >
                                    Mark Payment Received
                                </button>
                            ) : (
                                <span
                                    className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                                        p.disbursementStatus === 'received_by_sakhi'
                                            ? 'bg-emerald-100 text-[#0F8B78]'
                                            : 'bg-white text-[#072B27]/60'
                                    }`}
                                >
                                    {p.disbursementStatus === 'received_by_sakhi'
                                        ? 'Received ✓'
                                        : 'Pending Leader Disbursement'}
                                </span>
                            )}
                        </div>
                    ))}
                </div>
            )}

            <div className="overflow-hidden rounded-2xl border border-[#072B27]/12 bg-white shadow-sm">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-[#072B27]/5 text-[#072B27]">
                            <tr>
                                <th className="px-4 py-3 font-semibold">Task ID</th>
                                <th className="px-4 py-3 font-semibold">Task Type</th>
                                <th className="px-4 py-3 font-semibold">Time Taken</th>
                                <th className="px-4 py-3 font-semibold">Money Earned</th>
                                <th className="px-4 py-3 font-semibold">Payment Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#072B27]/10">
                            {earningsHistory.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="px-4 py-10 text-center text-[#072B27]/60">
                                        No earnings recorded yet. Completed task payouts will appear here.
                                    </td>
                                </tr>
                            ) : (
                                earningsHistory.map((row) => (
                                    <tr key={row.taskId} className="hover:bg-[#FAF8F3]">
                                        <td className="px-4 py-3 font-mono font-semibold">{row.taskId}</td>
                                        <td className="px-4 py-3">{row.taskType}</td>
                                        <td className="px-4 py-3">{row.timeTaken}</td>
                                        <td className="px-4 py-3 font-bold text-[#0F8B78]">₹{row.moneyEarned}</td>
                                        <td className="px-4 py-3">{row.paymentStatus}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

/* 4. GROUP DETAILS PAGE — Synced from GroupSyncContext */
export function SakhiGroup() {
    const { groupInfo, members } = useGroupSync();

    const groupFields = [
        { label: 'Group Name', value: groupInfo?.groupName, icon: Users },
        { label: 'Group ID (GID)', value: groupInfo?.gid || groupInfo?.groupId, icon: Hash },
        { label: 'Work Group Can Do', value: groupInfo?.workGroupCanDo, icon: Briefcase },
        { label: 'Group Leader', value: groupInfo?.leaderName, icon: User },
        { label: 'Leader Phone', value: groupInfo?.phone, icon: Phone },
        { label: 'Leader Email', value: groupInfo?.email, icon: Mail },
        { label: 'Address', value: groupInfo?.address, icon: MapPin },
        { label: 'Active Members Synced', value: members.length > 0 ? String(members.length) : null, icon: Users },
    ];

    return (
        <div className="space-y-6">
            <div>
                <span className="text-xs font-bold uppercase tracking-widest text-[#0F8B78]">
                    Self-Help Group Directory
                </span>
                <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">
                    {groupInfo?.groupName || 'Connected Group'}
                </h1>
            </div>

            {!groupInfo && members.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#072B27]/20 bg-white p-10 text-center">
                    <Users className="mx-auto h-10 w-10 text-[#072B27]/30" />
                    <h2 className="mt-3 font-serif text-lg font-bold">No Group Loaded Yet</h2>
                    <p className="mt-1 text-xs text-[#072B27]/65">
                        Once your SHG Leader profile and group roster are synced from the backend, group details will appear here.
                    </p>
                </div>
            ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                    {groupFields.map((item) => {
                        const Icon = item.icon;
                        return (
                            <div
                                key={item.label}
                                className="flex items-start gap-3.5 rounded-2xl border border-[#072B27]/12 bg-white p-4 shadow-sm"
                            >
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#072B27]/5 text-[#0F8B78]">
                                    <Icon className="h-5 w-5" />
                                </div>
                                <div>
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#072B27]/60">
                                        {item.label}
                                    </p>
                                    <p className="mt-1 text-sm font-bold text-[#072B27]">
                                        {item.value ?? '—'}
                                    </p>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
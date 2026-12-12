import { useMemo, useState } from 'react';
import {
    Bot,
    ChevronDown,
    PhoneCall,
    Vote,
    CheckCircle2,
    XCircle,
    Clock,
    Inbox,
    Wallet,
    Lock,
    Unlock,
    ShieldCheck,
    MessageSquareText,
    Send,
    Mic,
    MicOff,
    Radio,
} from 'lucide-react';
import { apiRequest } from '../shared/api/client';
import { INDIAN_VOICE_LANGUAGES, useVoiceIO } from '../shared/hooks/useVoiceIO';
import { useGroupSync } from '../shared/context/GroupSyncContext';

const LANGUAGES = [
    'Hindi',
    'Marathi',
    'Tamil',
    'Telugu',
    'Bengali',
    'Gujarati',
    'Kannada',
    'Odia',
    'English',
];

const BROADCAST_TEMPLATES = {
    'Task Reminder': 'Reminder: Please update today’s completed unit count via App or Press 1 on the evening AI call.',
    'Material Arrival': 'Update: Consolidated raw material batch has arrived at the group hub for collection.',
    'Payout Approved': 'Good news: Group majority vote passed. UPI Escrow payout has been approved for settlement.',
};

/* 1. IVR VOTING TAB */
export function LeaderVoting() {
    const { members, activeVote, startVote, refreshDashboard } = useGroupSync();

    const [orderRef, setOrderRef] = useState('');
    const [question, setQuestion] = useState('');
    const [language, setLanguage] = useState('Hindi');
    const [launchMsg, setLaunchMsg] = useState('');

    // Free IVR Telephony Simulator Drawer state
    const [simOpen, setSimOpen] = useState(false);
    const [simSakhiId, setSimSakhiId] = useState('');
    const [simVoiceText, setSimVoiceText] = useState('');
    const [simResult, setSimResult] = useState('');
    const [simAttempt, setSimAttempt] = useState(1);

    const handleLaunch = async (e) => {
        e.preventDefault();
        if (!question.trim()) return;
        await startVote({
            orderRef,
            question,
            language,
            voteType: 'order_accept',
        });
        setLaunchMsg(`Automated IVR campaign launched in ${language}. Synced live to Sakhi Home.`);
    };

    const handleSimulateMissedCall = async () => {
        const targetId = simSakhiId || members[0]?.id;
        if (!activeVote?.id || !targetId) {
            setSimResult('Launch a vote and ensure at least one Sakhi is in the group.');
            return;
        }
        try {
            const res = await apiRequest(
                `/telephony/ivr/status-callback?voteId=${encodeURIComponent(
                    activeVote.id
                )}&userId=${encodeURIComponent(targetId)}&attempt=${simAttempt}`,
                {
                    method: 'POST',
                    body: { CallStatus: 'no-answer' },
                }
            );
            setSimAttempt((a) => (a >= 3 ? 1 : a + 1));
            setSimResult(`Simulated Missed Call (Attempt ${simAttempt}) for ${targetId} → ${res.nextStatus}`);
            await refreshDashboard();
        } catch (err) {
            setSimResult(err.message || 'Missed call simulation failed.');
        }
    };

    const handleSimulateDtmf = async (digits) => {
        const targetId = simSakhiId || members[0]?.id;
        if (!activeVote?.id || !targetId) {
            setSimResult('Launch a vote and ensure at least one Sakhi is in the group.');
            return;
        }
        try {
            const res = await apiRequest(
                `/telephony/ivr/dtmf?voteId=${encodeURIComponent(activeVote.id)}&userId=${encodeURIComponent(targetId)}`,
                {
                    method: 'POST',
                    headers: { Accept: 'application/json' },
                    body: { Digits: digits },
                }
            );
            setSimResult(`Simulated Press ${digits} (${res.choice}) for ${targetId}. Status: ${res.status}`);
            await refreshDashboard();
        } catch (err) {
            setSimResult(err.message || 'Simulator DTMF call failed.');
        }
    };

    const handleSimulateVoiceTurn = async (e) => {
        e.preventDefault();
        const targetId = simSakhiId || members[0]?.id;
        if (!targetId || !simVoiceText.trim()) return;
        try {
            const res = await apiRequest(
                `/telephony/ivr/voice-turn?userId=${encodeURIComponent(targetId)}`,
                {
                    method: 'POST',
                    headers: { Accept: 'application/json' },
                    body: { SpeechResult: simVoiceText.trim() },
                }
            );
            setSimResult(`Phone Voice Reply: "${res.reply}"`);
            setSimVoiceText('');
            await refreshDashboard();
        } catch (err) {
            setSimResult(err.message || 'Voice turn simulation failed.');
        }
    };

    const yesCount = activeVote?.yesCount || 0;
    const noCount = activeVote?.noCount || 0;
    const pendingCount = activeVote?.pendingCount || 0;
    const totalBase = Math.max(1, yesCount + noCount + pendingCount);
    const yesPct = Math.round((yesCount / totalBase) * 100);
    const noPct = Math.round((noCount / totalBase) * 100);

    return (
        <div className="space-y-6">
            <div>
                <span className="text-xs font-bold uppercase tracking-widest text-[#C84B11]">
                    Exotel Cloud IVR + App Governance
                </span>
                <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">IVR Voting</h1>
            </div>

            {launchMsg && (
                <div className="flex items-center gap-2 rounded-xl border border-[#0F8B78]/30 bg-emerald-50 px-4 py-3 text-xs font-semibold text-[#072B27]">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F8B78]" />
                    {launchMsg}
                </div>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
                {/* Campaign Initiation Form */}
                <form
                    onSubmit={handleLaunch}
                    className="rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm space-y-4"
                >
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#072B27] text-[#F5A623]">
                            <PhoneCall className="h-4 w-4" />
                        </div>
                        <div>
                            <h2 className="font-serif text-lg font-bold">
                                Launch IVR Voting Campaign
                            </h2>
                            <p className="text-xs text-[#072B27]/65">
                                Reaches keypad phones &amp; smartphones simultaneously
                            </p>
                        </div>
                    </div>

                    <label className="block text-xs font-semibold text-[#072B27]">
                        Order / Payout Reference
                        <input
                            type="text"
                            value={orderRef}
                            onChange={(e) => setOrderRef(e.target.value)}
                            placeholder="e.g. ORD-2026-041 or PAY-BATCH-1"
                            className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                        />
                    </label>

                    <label className="block text-xs font-semibold text-[#072B27]">
                        Voting Question
                        <textarea
                            rows={3}
                            required
                            value={question}
                            onChange={(e) => setQuestion(e.target.value)}
                            placeholder="Ask members to approve order terms, raw material quote, or payout release..."
                            className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                        />
                    </label>

                    <label className="block text-xs font-semibold text-[#072B27]">
                        IVR Voice Language
                        <select
                            value={language}
                            onChange={(e) => setLanguage(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                        >
                            {LANGUAGES.map((lang) => (
                                <option key={lang} value={lang}>
                                    {lang}
                                </option>
                            ))}
                        </select>
                    </label>

                    <button
                        type="submit"
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E59500] px-4 py-3 text-xs font-bold text-[#072B27] transition hover:bg-[#f5a623]"
                    >
                        <Radio className="h-4 w-4" />
                        Launch Automated IVR Calls (Press 1 Accept / Press 2 Reject)
                    </button>
                </form>

                {/* Live Majority Progress Bar */}
                <section className="flex flex-col justify-between rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm">
                    <div>
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E59500]/15 text-[#C84B11]">
                                    <Vote className="h-4 w-4" />
                                </div>
                                <h2 className="font-serif text-lg font-bold">Live Majority Tally</h2>
                            </div>
                            {activeVote && (
                                <span
                                    className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                                        activeVote.majorityReached
                                            ? 'bg-emerald-100 text-[#0F8B78]'
                                            : 'bg-amber-100 text-[#C84B11]'
                                    }`}
                                >
                                    {activeVote.majorityReached ? 'Majority Passed' : 'Vote Live'}
                                </span>
                            )}
                        </div>

                        {activeVote ? (
                            <div className="mt-5 space-y-4">
                                <div className="rounded-xl bg-[#FAF8F3] p-4">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#072B27]/60">
                                        {activeVote.orderRef || 'Active Resolution'} • {activeVote.language}
                                    </p>
                                    <p className="mt-1 text-sm font-semibold text-[#072B27]">
                                        {activeVote.title}
                                    </p>
                                </div>

                                {/* Progress Bar */}
                                <div>
                                    <div className="flex h-4 overflow-hidden rounded-full bg-[#072B27]/10">
                                        <div
                                            className="bg-[#0F8B78] transition-all"
                                            style={{ width: `${yesPct}%` }}
                                        />
                                        <div
                                            className="bg-[#C84B11] transition-all"
                                            style={{ width: `${noPct}%` }}
                                        />
                                    </div>

                                    <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                                        <div className="rounded-xl bg-emerald-50 p-2.5">
                                            <span className="inline-flex items-center gap-1 font-bold text-[#0F8B78]">
                                                <CheckCircle2 className="h-3.5 w-3.5" /> YES
                                            </span>
                                            <p className="mt-1 font-serif text-lg font-bold">{yesCount}</p>
                                        </div>
                                        <div className="rounded-xl bg-rose-50 p-2.5">
                                            <span className="inline-flex items-center gap-1 font-bold text-[#C84B11]">
                                                <XCircle className="h-3.5 w-3.5" /> NO
                                            </span>
                                            <p className="mt-1 font-serif text-lg font-bold">{noCount}</p>
                                        </div>
                                        <div className="rounded-xl bg-[#FAF8F3] p-2.5">
                                            <span className="inline-flex items-center gap-1 font-bold text-[#072B27]/70">
                                                <Clock className="h-3.5 w-3.5" /> Pending
                                            </span>
                                            <p className="mt-1 font-serif text-lg font-bold">{pendingCount}</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="mt-5 flex items-center gap-3 rounded-xl border border-dashed border-[#072B27]/20 bg-[#FAF8F3] p-5 text-xs text-[#072B27]/65">
                                <Inbox className="h-4 w-4 shrink-0 text-[#0F8B78]" />
                                No active IVR vote running. Launch a campaign to see real-time Sakhi responses.
                            </div>
                        )}
                    </div>
                </section>
            </div>

            {/* Per-Member Call Delivery Table */}
            <section className="overflow-hidden rounded-2xl border border-[#072B27]/12 bg-white shadow-sm">
                <div className="border-b border-[#072B27]/10 px-5 py-4">
                    <h2 className="font-serif text-lg font-bold">Per-Member Call Delivery &amp; Fallback</h2>
                    <p className="text-xs text-[#072B27]/65">
                        Tracks Answered, Auto-Retry 1/2, and Missed → Alert Digital Sakhi Buddy states
                    </p>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-[#072B27] text-emerald-100">
                            <tr>
                                <th className="px-4 py-3 font-semibold">Sakhi (ID)</th>
                                <th className="px-4 py-3 font-semibold">Phone</th>
                                <th className="px-4 py-3 font-semibold">Call Delivery Status</th>
                                <th className="px-4 py-3 font-semibold">Recorded Vote</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#072B27]/10">
                            {members.length === 0 ? (
                                <tr>
                                    <td colSpan={4} className="px-4 py-10 text-center text-[#072B27]/60">
                                        <PhoneCall className="mx-auto mb-2 h-8 w-8 text-[#072B27]/30" />
                                        No group members synced yet. Exotel call delivery logs per Sakhi will appear here.
                                    </td>
                                </tr>
                            ) : (
                                members.map((m) => {
                                    const resp = activeVote?.responses?.find((r) => r.user_id === m.id);
                                    const memberVote = resp?.choice || activeVote?.votesByMember?.[m.id];
                                    const rawCallStatus = resp?.call_status || (memberVote ? 'answered' : 'pending');
                                    const deliveryStatus =
                                        rawCallStatus === 'answered'
                                            ? 'Answered'
                                            : rawCallStatus === 'retry_1'
                                            ? 'Retry 1/2'
                                            : rawCallStatus === 'retry_2'
                                            ? 'Retry 2/2'
                                            : rawCallStatus === 'missed_alert_digital_sakhi'
                                            ? 'Missed • Buddy Alert'
                                            : 'Pending';
                                    return (
                                        <tr key={m.id} className="hover:bg-[#FAF8F3]">
                                            <td className="px-4 py-3 font-semibold">
                                                {m.name} ({m.id})
                                            </td>
                                            <td className="px-4 py-3 font-mono">{m.phoneNumber || '—'}</td>
                                            <td className="px-4 py-3">
                                                <span
                                                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                                        deliveryStatus === 'Answered'
                                                            ? 'bg-emerald-50 text-[#0F8B78]'
                                                            : deliveryStatus.startsWith('Missed')
                                                            ? 'bg-rose-50 text-[#C84B11]'
                                                            : 'bg-amber-50 text-[#C84B11]'
                                                    }`}
                                                >
                                                    {deliveryStatus}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 font-bold">
                                                {memberVote || 'Pending'}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            {/* Free Telephony / IVR Call Simulator Drawer */}
            <section className="rounded-2xl border border-[#072B27]/12 bg-white shadow-sm overflow-hidden">
                <button
                    type="button"
                    onClick={() => setSimOpen((prev) => !prev)}
                    className="flex w-full items-center justify-between px-5 py-3.5 text-left text-xs font-bold text-[#072B27] hover:bg-[#FAF8F3]"
                >
                    <span className="inline-flex items-center gap-2">
                        <Radio className="h-4 w-4 text-[#C84B11]" />
                        IVR Phone &amp; Missed-Call Simulator Drawer (Test DTMF 1/2, Auto-Retry &amp; Voice Turn)
                    </span>
                    <ChevronDown
                        className={`h-4 w-4 transition-transform ${simOpen ? 'rotate-180' : ''}`}
                    />
                </button>

                {simOpen && (
                    <div className="border-t border-[#072B27]/10 p-5 space-y-4 text-xs">
                        {simResult && (
                            <div className="rounded-xl border border-[#0F8B78]/30 bg-emerald-50 px-3.5 py-2.5 font-semibold text-[#072B27]">
                                {simResult}
                            </div>
                        )}

                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2 rounded-xl bg-[#FAF8F3] p-4">
                                <label className="block font-bold text-[#072B27]">
                                    Select Sakhi Caller
                                    <select
                                        value={simSakhiId || members[0]?.id || ''}
                                        onChange={(e) => setSimSakhiId(e.target.value)}
                                        className="mt-1 w-full rounded-lg border border-[#072B27]/20 bg-white px-3 py-2"
                                    >
                                        {members.length === 0 ? (
                                            <option value="">No Sakhis in group</option>
                                        ) : (
                                            members.map((m) => (
                                                <option key={m.id} value={m.id}>
                                                    {m.name} ({m.id})
                                                </option>
                                            ))
                                        )}
                                    </select>
                                </label>

                                <div className="flex gap-2 pt-1">
                                    <button
                                        type="button"
                                        onClick={() => handleSimulateDtmf('1')}
                                        className="flex-1 rounded-lg bg-[#0F8B78] py-2 font-bold text-white"
                                    >
                                        Press 1 (YES)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleSimulateDtmf('2')}
                                        className="flex-1 rounded-lg bg-[#C84B11] py-2 font-bold text-white"
                                    >
                                        Press 2 (NO)
                                    </button>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleSimulateMissedCall}
                                    className="w-full rounded-lg border border-[#C84B11]/30 bg-white py-2 font-bold text-[#C84B11] hover:bg-rose-50"
                                >
                                    Simulate Missed Call (Retry {simAttempt <= 2 ? `${simAttempt}/2` : 'Buddy Alert'})
                                </button>
                            </div>

                            <form onSubmit={handleSimulateVoiceTurn} className="space-y-2 rounded-xl bg-[#FAF8F3] p-4">
                                <p className="font-bold text-[#072B27]">Simulate Spoken Phone Update</p>
                                <input
                                    type="text"
                                    value={simVoiceText}
                                    onChange={(e) => setSimVoiceText(e.target.value)}
                                    placeholder='e.g. "Update my progress to 75%"'
                                    className="w-full rounded-lg border border-[#072B27]/20 bg-white px-3 py-2"
                                />
                                <button
                                    type="submit"
                                    className="w-full rounded-lg bg-[#072B27] py-2 font-bold text-white"
                                >
                                    Send to /ivr/voice-turn
                                </button>
                            </form>
                        </div>
                    </div>
                )}
            </section>
        </div>
    );
}

/* 2. PAYOUTS TAB */
export function LeaderPayouts() {
    const {
        members,
        sharedWork,
        activeVote,
        payoutBatch,
        requestPayoutVote,
        releaseUpiEscrowPayout,
        distributePayoutBatch,
    } = useGroupSync();

    const [splitPolicy, setSplitPolicy] = useState(payoutBatch?.splitPolicy || 'Piece-Rate');
    const [poolAmount, setPoolAmount] = useState(
        payoutBatch?.totalPool ? String(payoutBatch.totalPool) : ''
    );
    const [payoutNotice, setPayoutNotice] = useState('');

    const paySlips = useMemo(() => {
        if (Array.isArray(payoutBatch?.transactions) && payoutBatch.transactions.length > 0) {
            return payoutBatch.transactions.map((tx) => ({
                id: tx.user_id,
                name: tx.name || tx.user_id,
                grossCompleted: Number(tx.gross_amount) || 0,
                sharedOut: Number(tx.shared_out_deduction) || 0,
                sharedIn: Number(tx.shared_in_credit) || 0,
                netPayable: Number(tx.net_payable) || 0,
                disbursementStatus: tx.disbursement_status || 'pending',
            }));
        }

        if (members.length === 0) return [];
        const numericPool = Number(poolAmount) || 0;
        const totalPct = members.reduce((sum, m) => sum + (Number(m.percentCompleted) || 0), 0);

        return members.map((m) => {
            let grossCompleted = Number(m.grossCompleted) || 0;
            if (grossCompleted === 0 && numericPool > 0) {
                grossCompleted =
                    splitPolicy === 'Equal Split'
                        ? numericPool / members.length
                        : totalPct > 0
                        ? ((Number(m.percentCompleted) || 0) / totalPct) * numericPool
                        : 0;
            }

            const sharedOut = sharedWork
                .filter((s) => s.fromId === m.id)
                .reduce((sum, s) => sum + (Number(s.moneyValueOfShare) || 0), 0);

            const sharedIn = sharedWork
                .filter((s) => s.toId === m.id)
                .reduce((sum, s) => sum + (Number(s.moneyValueOfShare) || 0), 0);

            const netPayable = grossCompleted - sharedOut + sharedIn;

            return {
                id: m.id,
                name: m.name,
                grossCompleted,
                sharedOut,
                sharedIn,
                netPayable,
                disbursementStatus: 'pending',
            };
        });
    }, [members, sharedWork, splitPolicy, poolAmount, payoutBatch]);

    const computedPool =
        Number(poolAmount) ||
        paySlips.reduce((sum, row) => sum + Math.max(0, row.netPayable), 0);

    const isMajorityApproved = Boolean(activeVote?.majorityReached);

    const handleRequestVote = () => {
        requestPayoutVote({ splitPolicy, totalPool: computedPool });
        setPayoutNotice('Group Payout Vote sent to App + IVR.');
    };

    const handleReleaseEscrow = async () => {
        try {
            const released = await releaseUpiEscrowPayout();
            if (released) {
                setPayoutNotice('UPI Escrow Payout released cleanly with majority approval.');
            }
        } catch (err) {
            setPayoutNotice(err.message || 'Failed to release payout.');
        }
    };

    const handleDistributeToWorkers = async () => {
        if (!payoutBatch?.id) {
            setPayoutNotice('Calculate payout batch first.');
            return;
        }
        try {
            await distributePayoutBatch(payoutBatch.id);
            setPayoutNotice('Payouts marked Sent to Workers. Each Sakhi can now confirm receipt.');
        } catch (err) {
            setPayoutNotice(err.message || 'Failed to distribute payouts.');
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <span className="text-xs font-bold uppercase tracking-widest text-[#0F8B78]">
                        ACID Escrow Settlement
                    </span>
                    <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">Payouts</h1>
                </div>

                {/* Split Policy Toggle */}
                <div className="inline-flex rounded-xl border border-[#072B27]/15 bg-white p-1 shadow-sm">
                    {['Piece-Rate', 'Equal Split'].map((policy) => (
                        <button
                            key={policy}
                            type="button"
                            onClick={() => setSplitPolicy(policy)}
                            className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                                splitPolicy === policy
                                    ? 'bg-[#072B27] text-white'
                                    : 'text-[#072B27]/70 hover:text-[#072B27]'
                            }`}
                        >
                            {policy}
                        </button>
                    ))}
                </div>
            </div>

            {payoutNotice && (
                <div className="flex items-center gap-2 rounded-xl border border-[#0F8B78]/30 bg-emerald-50 px-4 py-3 text-xs font-semibold text-[#072B27]">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F8B78]" />
                    {payoutNotice}
                </div>
            )}

            {/* Pool & Governance Gate Card */}
            <div className="grid gap-4 rounded-2xl border border-[#072B27]/12 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4 sm:items-end">
                <label className="block text-xs font-semibold text-[#072B27]">
                    Escrow Payout Pool (₹)
                    <input
                        type="number"
                        min="0"
                        value={poolAmount}
                        onChange={(e) => setPoolAmount(e.target.value)}
                        placeholder="0"
                        className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                    />
                </label>

                <button
                    type="button"
                    onClick={handleRequestVote}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E59500] px-4 py-2.5 text-xs font-bold text-[#072B27] transition hover:bg-[#f5a623]"
                >
                    <Vote className="h-4 w-4" />
                    Request Group Payout Vote (App + IVR)
                </button>

                <button
                    type="button"
                    disabled={!isMajorityApproved || payoutBatch?.status === 'RELEASED'}
                    onClick={handleReleaseEscrow}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                        payoutBatch?.status === 'RELEASED'
                            ? 'bg-emerald-100 text-[#0F8B78]'
                            : isMajorityApproved
                            ? 'bg-[#0F8B78] text-white hover:bg-[#0d7767]'
                            : 'cursor-not-allowed border border-[#072B27]/15 bg-[#FAF8F3] text-[#072B27]/45'
                    }`}
                >
                    {isMajorityApproved ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                    {payoutBatch?.status === 'RELEASED'
                        ? 'UPI Escrow Released'
                        : 'Release UPI Escrow Payout'}
                </button>

                <button
                    type="button"
                    disabled={!payoutBatch?.id || payoutBatch?.status !== 'RELEASED'}
                    onClick={handleDistributeToWorkers}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                        payoutBatch?.id && payoutBatch?.status === 'RELEASED'
                            ? 'bg-[#072B27] text-[#F5A623] hover:bg-[#0D3F39]'
                            : 'cursor-not-allowed border border-[#072B27]/15 bg-[#FAF8F3] text-[#072B27]/45'
                    }`}
                >
                    <Send className="h-4 w-4" />
                    Distribute Payment to Workers
                </button>
            </div>

            {/* Member Pay Slip Table */}
            <section className="overflow-hidden rounded-2xl border border-[#072B27]/12 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#072B27]/10 px-5 py-4">
                    <div>
                        <h2 className="font-serif text-lg font-bold">Member Pay Slip Table</h2>
                        <p className="text-xs text-[#072B27]/65">
                            Formula: Gross Completed − Shared Out + Shared In = Net Payable ({splitPolicy})
                        </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F8B78]">
                        <ShieldCheck className="h-4 w-4" />
                        {isMajorityApproved ? 'Majority Approved' : 'Locked Pending Group Vote'}
                    </span>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-[#072B27] text-emerald-100">
                            <tr>
                                <th className="px-4 py-3 font-semibold">Sakhi (ID)</th>
                                <th className="px-4 py-3 font-semibold">Gross Completed</th>
                                <th className="px-4 py-3 font-semibold">Shared Out (−)</th>
                                <th className="px-4 py-3 font-semibold">Shared In (+)</th>
                                <th className="px-4 py-3 font-semibold">Net Payable</th>
                                <th className="px-4 py-3 font-semibold">Disbursement</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#072B27]/10">
                            {paySlips.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-10 text-center text-[#072B27]/60">
                                        <Wallet className="mx-auto mb-2 h-8 w-8 text-[#072B27]/30" />
                                        No Sakhi pay slips available yet. Synced group members and peer shares will calculate automatically here.
                                    </td>
                                </tr>
                            ) : (
                                paySlips.map((row) => (
                                    <tr key={row.id} className="hover:bg-[#FAF8F3]">
                                        <td className="px-4 py-3 font-semibold">
                                            {row.name} ({row.id})
                                        </td>
                                        <td className="px-4 py-3">
                                            ₹{row.grossCompleted.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                        </td>
                                        <td className="px-4 py-3 text-[#C84B11]">
                                            −₹{row.sharedOut.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                        </td>
                                        <td className="px-4 py-3 text-[#0F8B78]">
                                            +₹{row.sharedIn.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                        </td>
                                        <td className="px-4 py-3 font-bold text-[#072B27]">
                                            ₹{row.netPayable.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                        </td>
                                        <td className="px-4 py-3">
                                            <span
                                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                                    row.disbursementStatus === 'received_by_sakhi'
                                                        ? 'bg-emerald-100 text-[#0F8B78]'
                                                        : row.disbursementStatus === 'sent_by_leader'
                                                        ? 'bg-amber-100 text-[#C84B11]'
                                                        : 'bg-[#072B27]/5 text-[#072B27]/60'
                                                }`}
                                            >
                                                {row.disbursementStatus === 'received_by_sakhi'
                                                    ? 'Received by Sakhi ✓'
                                                    : row.disbursementStatus === 'sent_by_leader'
                                                    ? 'Sent'
                                                    : 'Pending'}
                                            </span>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}

/* 3. AI COMMS TAB */
export function LeaderComms() {
    const {
        members,
        announcements,
        spokenMinutes,
        broadcastMessage,
        addSpokenMinute,
        refreshDashboard,
    } = useGroupSync();

    const {
        language: voiceLang,
        setLanguage: setVoiceLang,
        listening: micListening,
        startListening,
        stopListening,
    } = useVoiceIO('hi-IN');

    // Broadcast state
    const [templateKey, setTemplateKey] = useState('Task Reminder');
    const [messageText, setMessageText] = useState(BROADCAST_TEMPLATES['Task Reminder']);
    const [selectedMemberIds, setSelectedMemberIds] = useState([]);
    const [broadcastNotice, setBroadcastNotice] = useState('');

    // Lyzr AI Leader Chat & Draft Helper state
    const [aiPrompt, setAiPrompt] = useState('');
    const [aiReply, setAiReply] = useState('');
    const [suggestedDraft, setSuggestedDraft] = useState('');
    const [aiLoading, setAiLoading] = useState(false);

    // Spoken Meeting Minutes state
    const [discardRawAudio, setDiscardRawAudio] = useState(true);
    const [transcript, setTranscript] = useState('');
    const [minutesNotice, setMinutesNotice] = useState('');
    const [parsingMinutes, setParsingMinutes] = useState(false);

    const handleTemplateSelect = (key) => {
        setTemplateKey(key);
        setMessageText(BROADCAST_TEMPLATES[key]);
    };

    const toggleTargetMember = (id) => {
        setSelectedMemberIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
    };

    const handleDispatchBroadcast = async (e) => {
        e.preventDefault();
        if (!messageText.trim()) return;
        try {
            await broadcastMessage({
                title: templateKey,
                message: messageText,
                channel: 'Lyzr AI SMS + Voice',
                targetIds: selectedMemberIds,
            });
            setBroadcastNotice(
                `Broadcast queued for ${
                    selectedMemberIds.length > 0 ? `${selectedMemberIds.length} selected Sakhis` : 'all group Sakhis'
                }.`
            );
        } catch (err) {
            setBroadcastNotice(err.message || 'Broadcast dispatch failed.');
        }
    };

    const handleAskLeaderAI = async (e) => {
        e.preventDefault();
        if (!aiPrompt.trim() || aiLoading) return;
        setAiLoading(true);
        setAiReply('');
        setSuggestedDraft('');
        try {
            const res = await apiRequest('/agents/leader/chat', {
                method: 'POST',
                body: { message: aiPrompt.trim(), language: voiceLang },
            });
            setAiReply(res.reply || '');
            setSuggestedDraft(res.suggestedBroadcast || '');
        } catch (err) {
            setAiReply(err.message || 'Leader AI unavailable.');
        } finally {
            setAiLoading(false);
        }
    };

    const handleUseDraftAndSend = async () => {
        if (!suggestedDraft.trim()) return;
        setMessageText(suggestedDraft);
        await broadcastMessage({
            title: 'Lyzr AI Draft Broadcast',
            message: suggestedDraft,
            channel: 'SMS + Voice',
            targetIds: [],
        });
        setBroadcastNotice('AI-drafted SMS dispatched to all group Sakhis.');
    };

    const handleToggleMinutesMic = () => {
        if (micListening) {
            stopListening();
            return;
        }
        startListening(
            (spokenText) => {
                setTranscript((prev) => (prev ? `${prev} ${spokenText}` : spokenText));
            },
            (errMsg) => setMinutesNotice(errMsg)
        );
    };

    const handleBroadcastMinutes = async () => {
        if (!transcript.trim() || parsingMinutes) return;
        setParsingMinutes(true);
        setMinutesNotice('');
        try {
            await apiRequest('/agents/leader/parse-minutes', {
                method: 'POST',
                body: { transcript: transcript.trim(), language: voiceLang },
            });
            setMinutesNotice('Minutes structured by Lyzr AI & dispatched via SMS & Voice Call ([1] Confirm / [2] Query).');
            setTranscript('');
            await refreshDashboard();
        } catch {
            // Fallback to direct /leader/comms/minutes if LYZR_LEADER_AGENT_ID is not yet configured
            await addSpokenMinute({
                transcript,
                discardRawAudio,
                language: voiceLang,
            });
            await broadcastMessage({
                title: 'Spoken Meeting Minutes',
                message: `${transcript.trim()} — Press [1] Confirm / [2] Query`,
                channel: 'SMS + Voice Call',
            });
            setMinutesNotice('Minutes logged & dispatched via SMS & Voice Call ([1] Confirm / [2] Query).');
            setTranscript('');
        } finally {
            setParsingMinutes(false);
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <span className="text-xs font-bold uppercase tracking-widest text-[#C84B11]">
                    Lyzr AI + Consented Governance
                </span>
                <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">AI Comms</h1>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                {/* 1. Lyzr AI Automated SMS / Voice Broadcast Panel */}
                <form
                    onSubmit={handleDispatchBroadcast}
                    className="rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm space-y-4"
                >
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#072B27] text-[#F5A623]">
                            <MessageSquareText className="h-4 w-4" />
                        </div>
                        <div>
                            <h2 className="font-serif text-lg font-bold">
                                Lyzr AI SMS / Voice Broadcast
                            </h2>
                            <p className="text-xs text-[#072B27]/65">
                                Automated DLT SMS &amp; native-voice call dispatch
                            </p>
                        </div>
                    </div>

                    {broadcastNotice && (
                        <div className="rounded-xl border border-[#0F8B78]/30 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-[#072B27]">
                            {broadcastNotice}
                        </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                        {Object.keys(BROADCAST_TEMPLATES).map((key) => (
                            <button
                                key={key}
                                type="button"
                                onClick={() => handleTemplateSelect(key)}
                                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                                    templateKey === key
                                        ? 'border-[#072B27] bg-[#072B27] text-white'
                                        : 'border-[#072B27]/15 bg-[#FAF8F3] text-[#072B27]'
                                }`}
                            >
                                {key}
                            </button>
                        ))}
                    </div>

                    <textarea
                        rows={3}
                        value={messageText}
                        onChange={(e) => setMessageText(e.target.value)}
                        placeholder="Compose message for group Sakhis..."
                        className="w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                    />

                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#072B27]/60">
                            Target Recipients ({selectedMemberIds.length === 0 ? 'All Sakhis' : `${selectedMemberIds.length} Selected`})
                        </p>
                        {members.length === 0 ? (
                            <p className="mt-1 text-xs text-[#072B27]/55">
                                Defaults to All Sakhis once group roster is synced.
                            </p>
                        ) : (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                                {members.map((m) => {
                                    const active = selectedMemberIds.includes(m.id);
                                    return (
                                        <button
                                            key={m.id}
                                            type="button"
                                            onClick={() => toggleTargetMember(m.id)}
                                            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                                                active
                                                    ? 'border-[#0F8B78] bg-[#0F8B78] text-white'
                                                    : 'border-[#072B27]/15 bg-[#FAF8F3] text-[#072B27]'
                                            }`}
                                        >
                                            {m.name}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <button
                        type="submit"
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E59500] px-4 py-3 text-xs font-bold text-[#072B27] transition hover:bg-[#f5a623]"
                    >
                        <Send className="h-4 w-4" />
                        Dispatch SMS &amp; Voice Broadcast
                    </button>
                </form>

                {/* 2. Consented Spoken Meeting Minutes */}
                <section className="rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm space-y-4">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E59500]/15 text-[#C84B11]">
                                <Mic className="h-4 w-4" />
                            </div>
                            <div>
                                <h2 className="font-serif text-lg font-bold">
                                    Consented Spoken Meeting Minutes
                                </h2>
                                <p className="text-xs text-[#072B27]/65">
                                    Bhashini speech-to-text summary for non-reader inclusion
                                </p>
                            </div>
                        </div>
                    </div>

                    {minutesNotice && (
                        <div className="rounded-xl border border-[#0F8B78]/30 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-[#072B27]">
                            {minutesNotice}
                        </div>
                    )}

                    {/* Zero-Surveillance Toggle */}
                    <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#072B27]/12 bg-[#FAF8F3] px-4 py-3">
                        <span className="flex items-center gap-2 text-xs font-semibold text-[#072B27]">
                            <ShieldCheck className="h-4 w-4 text-[#0F8B78]" />
                            Raw audio discarded after transcription
                        </span>
                        <input
                            type="checkbox"
                            checked={discardRawAudio}
                            onChange={(e) => setDiscardRawAudio(e.target.checked)}
                            className="h-4 w-4 accent-[#0F8B78]"
                        />
                    </label>

                    {/* Language & Mic Trigger UI */}
                    <div className="flex flex-wrap items-center gap-3">
                        <select
                            value={voiceLang}
                            onChange={(e) => setVoiceLang(e.target.value)}
                            aria-label="Spoken minutes language"
                            className="rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2 text-xs font-semibold"
                        >
                            {INDIAN_VOICE_LANGUAGES.map((l) => (
                                <option key={l.code} value={l.code}>
                                    {l.label}
                                </option>
                            ))}
                        </select>
                        <button
                            type="button"
                            onClick={handleToggleMinutesMic}
                            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                                micListening
                                    ? 'animate-pulse bg-[#C84B11] text-white'
                                    : 'bg-[#072B27] text-white hover:bg-[#0D3F39]'
                            }`}
                        >
                            {micListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4 text-[#F5A623]" />}
                            {micListening ? 'Stop Mic' : 'Speak Minutes'}
                        </button>
                        <span className="text-xs text-[#072B27]/60">
                            {micListening ? 'Listening for consented meeting summary...' : 'Tap mic or type transcript below'}
                        </span>
                    </div>

                    {/* Transcript Preview Box */}
                    <label className="block text-xs font-semibold text-[#072B27]">
                        Transcript Preview
                        <textarea
                            rows={3}
                            value={transcript}
                            onChange={(e) => setTranscript(e.target.value)}
                            placeholder="Transcribed meeting decisions will appear here for leader review before broadcast..."
                            className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                        />
                    </label>

                    <button
                        type="button"
                        onClick={handleBroadcastMinutes}
                        disabled={!transcript.trim() || parsingMinutes}
                        className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition ${
                            transcript.trim() && !parsingMinutes
                                ? 'bg-[#0F8B78] text-white hover:bg-[#0d7767]'
                                : 'cursor-not-allowed border border-[#072B27]/15 bg-[#FAF8F3] text-[#072B27]/45'
                        }`}
                    >
                        {parsingMinutes ? 'Structuring & Broadcasting...' : 'Transcribe & Broadcast Minutes ([1] Confirm / [2] Query)'}
                    </button>
                </section>
            </div>

            {/* Lyzr AI Assistant & Draft Helper */}
            <section className="rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#072B27] text-[#F5A623]">
                        <Bot className="h-4 w-4" />
                    </div>
                    <div>
                        <h2 className="font-serif text-lg font-bold">Lyzr AI Assistant &amp; Draft Helper</h2>
                        <p className="text-xs text-[#072B27]/65">
                            Ask about group bottlenecks, order status, or draft vernacular SMS alerts
                        </p>
                    </div>
                </div>

                <form onSubmit={handleAskLeaderAI} className="flex gap-2">
                    <input
                        type="text"
                        value={aiPrompt}
                        onChange={(e) => setAiPrompt(e.target.value)}
                        placeholder="e.g. Summarize today's bottlenecks or draft a Hindi reminder..."
                        className="flex-1 rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-4 py-2.5 text-sm outline-none focus:border-[#0F8B78] focus:bg-white"
                    />
                    <button
                        type="submit"
                        disabled={aiLoading}
                        className="rounded-xl bg-[#072B27] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0D3F39] disabled:opacity-60"
                    >
                        {aiLoading ? 'Thinking...' : 'Ask Lyzr AI'}
                    </button>
                </form>

                {aiReply && (
                    <div className="space-y-3 rounded-xl border border-[#072B27]/12 bg-[#FAF8F3] p-4 text-xs text-[#072B27]">
                        <p className="whitespace-pre-wrap leading-relaxed">{aiReply}</p>
                        {suggestedDraft && (
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#072B27]/10 pt-3">
                                <span className="font-mono text-[11px] text-[#0F8B78]">
                                    Draft: {suggestedDraft}
                                </span>
                                <button
                                    type="button"
                                    onClick={handleUseDraftAndSend}
                                    className="rounded-lg bg-[#E59500] px-3 py-1.5 text-xs font-bold text-[#072B27]"
                                >
                                    Use Draft &amp; Send SMS to All Sakhis
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </section>

            {/* Dispatch & Minutes Log */}
            <section className="rounded-2xl border border-[#072B27]/12 bg-white p-5 shadow-sm">
                <h2 className="font-serif text-lg font-bold">Recent Broadcasts &amp; Minutes</h2>
                {announcements.length === 0 && spokenMinutes.length === 0 ? (
                    <div className="mt-3 flex items-center gap-3 rounded-xl border border-dashed border-[#072B27]/20 bg-[#FAF8F3] p-5 text-xs text-[#072B27]/65">
                        <Inbox className="h-4 w-4 shrink-0 text-[#0F8B78]" />
                        No broadcasts or spoken minutes dispatched in this session yet.
                    </div>
                ) : (
                    <div className="mt-3 space-y-2.5">
                        {announcements.map((item) => (
                            <div
                                key={item.id}
                                className="rounded-xl border border-[#072B27]/10 bg-[#FAF8F3] px-4 py-3 text-xs"
                            >
                                <div className="flex items-center justify-between font-bold text-[#072B27]">
                                    <span>{item.title}</span>
                                    <span className="text-[11px] font-semibold text-[#0F8B78]">
                                        {item.channel}
                                    </span>
                                </div>
                                <p className="mt-1 text-[#072B27]/80">{item.message}</p>
                            </div>
                        ))}
                    </div>
                )}
            </section>
        </div>
    );
}

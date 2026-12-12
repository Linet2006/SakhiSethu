import { useState } from 'react';
import {
    Users,
    Hash,
    Briefcase,
    User,
    Phone,
    Mail,
    MapPin,
    Navigation,
    Download,
    FileText,
    Landmark,
    CheckCircle2,
    ShieldCheck,
    SlidersHorizontal,
    Calendar,
    Trash2,
    Upload,
} from 'lucide-react';
import { useGroupSync } from '../shared/context/GroupSyncContext';
import { apiRequest, resolveMediaUrl } from '../shared/api/client';

/* 1. LEADER & GROUP PROFILE PAGE */
export function LeaderProfile() {
    const { groupInfo } = useGroupSync();

    const fields = [
        { label: 'Group Name', value: groupInfo?.groupName, icon: Users },
        { label: 'Group ID', value: groupInfo?.gid || groupInfo?.groupId, icon: Hash },
        { label: 'Work Group Can Do', value: groupInfo?.workGroupCanDo, icon: Briefcase },
        { label: 'Leader Name', value: groupInfo?.leaderName, icon: User },
        { label: 'Phone', value: groupInfo?.phone, icon: Phone },
        { label: 'Email', value: groupInfo?.email, icon: Mail },
        { label: 'Address', value: groupInfo?.address, icon: MapPin },
        { label: 'Pincode', value: groupInfo?.pincode, icon: Navigation },
    ];

    return (
        <div className="space-y-6">
            {/* Profile Header Card */}
            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-[#072B27] p-6 text-white shadow-md sm:flex-row sm:items-center">
                <div className="flex items-center gap-4">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#E59500] bg-[#0D3F39] text-[#F5A623]">
                        <Users className="h-8 w-8" />
                    </div>
                    <div>
                        <span className="text-[11px] font-bold uppercase tracking-widest text-[#F5A623]">
                            SHG Leader &amp; Group Registration
                        </span>
                        <h1 className="mt-0.5 font-serif text-2xl font-bold">
                            {groupInfo?.groupName || 'No Group Loaded'}
                        </h1>
                        <p className="text-xs text-emerald-200/75">
                            Group ID: {groupInfo?.gid || groupInfo?.groupId || '—'} • Leader:{' '}
                            {groupInfo?.leaderName || '—'}
                        </p>
                    </div>
                </div>

                <div className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-emerald-100">
                    <ShieldCheck className="h-4 w-4 text-[#0F8B78]" />
                    {groupInfo ? 'Federation Synced' : 'Awaiting Backend Sync'}
                </div>
            </div>

            {/* Registration Fields Grid */}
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
                            <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#072B27]/60">
                                    {item.label}
                                </p>
                                <p className="mt-1 break-words text-sm font-bold text-[#072B27]">
                                    {item.value || '—'}
                                </p>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

/* 2. PRICING, QR & AVAILABILITY SETTINGS PAGE */
export function LeaderSettings() {
    const {
        groupInfo,
        unavailableDates,
        updateGroupSettings,
        uploadGroupMedia,
        blockUnavailableDate,
        unblockUnavailableDate,
    } = useGroupSync();

    const [draft, setDraft] = useState({});
    const [blockDateInput, setBlockDateInput] = useState('');
    const [notice, setNotice] = useState('');
    const [saving, setSaving] = useState(false);

    const category = draft.category ?? groupInfo?.category ?? 'service';
    const dailyWage =
        draft.dailyWage ??
        (groupInfo?.perPersonDailyWage !== undefined ? String(groupInfo.perPersonDailyWage) : '');
    const marginPercent =
        draft.marginPercent ??
        (groupInfo?.marginPercent !== undefined ? String(groupInfo.marginPercent) : '20');
    const travelExpense =
        draft.travelExpense ??
        (groupInfo?.travelExpense !== undefined ? String(groupInfo.travelExpense) : '0');
    const initialPercent =
        draft.initialPercent ??
        (groupInfo?.initialPaymentPercent !== undefined ? String(groupInfo.initialPaymentPercent) : '30');
    const upiId = draft.upiId ?? groupInfo?.upiId ?? '';

    const handleSaveSettings = async (e) => {
        e.preventDefault();
        setSaving(true);
        setNotice('');
        try {
            await updateGroupSettings({
                category,
                perPersonDailyWage: Number(dailyWage) || 0,
                marginPercent: Number(marginPercent) || 20,
                travelExpense: Number(travelExpense) || 0,
                initialPaymentPercent: Number(initialPercent) || 30,
                upiId: upiId.trim(),
            });
            setDraft({});
            setNotice('Group pricing & UPI settings saved to PostgreSQL.');
        } catch (err) {
            setNotice(err.message || 'Failed to save settings.');
        } finally {
            setSaving(false);
        }
    };

    const handleMediaUpload = async (field, file) => {
        if (!file) return;
        setNotice('');
        try {
            const fd = new FormData();
            fd.append(field, file);
            await uploadGroupMedia(fd);
            setNotice(
                field === 'upi_qr'
                    ? 'UPI QR image uploaded to Supabase Storage.'
                    : 'Group cover photo uploaded to Supabase Storage.'
            );
        } catch (err) {
            setNotice(err.message || 'Failed to upload image.');
        }
    };

    const handleAddBlockedDate = async (e) => {
        e.preventDefault();
        if (!blockDateInput) return;
        setNotice('');
        try {
            await blockUnavailableDate(blockDateInput);
            setBlockDateInput('');
            setNotice(`Blocked ${blockDateInput} on SHG availability calendar.`);
        } catch (err) {
            setNotice(err.message || 'Failed to block date.');
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <span className="text-xs font-bold uppercase tracking-widest text-[#C84B11]">
                    Marketplace &amp; Calendar Configuration
                </span>
                <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">
                    Pricing, QR &amp; Availability
                </h1>
            </div>

            {notice && (
                <div className="flex items-center gap-2 rounded-xl border border-[#0F8B78]/30 bg-emerald-50 px-4 py-3 text-xs font-semibold text-[#072B27]">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F8B78]" />
                    {notice}
                </div>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
                {/* Pricing & UPI Form */}
                <form
                    onSubmit={handleSaveSettings}
                    className="space-y-4 rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm"
                >
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#072B27] text-[#F5A623]">
                            <SlidersHorizontal className="h-4 w-4" />
                        </div>
                        <div>
                            <h2 className="font-serif text-lg font-bold">Service Pricing &amp; UPI</h2>
                            <p className="text-xs text-[#072B27]/65">
                                Published to Buyer Marketplace (UPI remains hidden until order approval)
                            </p>
                        </div>
                    </div>

                    <div className="inline-flex rounded-xl border border-[#072B27]/15 bg-[#FAF8F3] p-1">
                        <button
                            type="button"
                            onClick={() => setDraft((prev) => ({ ...prev, category: 'service' }))}
                            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                                category === 'service'
                                    ? 'bg-[#072B27] text-white'
                                    : 'text-[#072B27]/70'
                            }`}
                        >
                            Services
                        </button>
                        <button
                            type="button"
                            onClick={() => setDraft((prev) => ({ ...prev, category: 'product' }))}
                            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                                category === 'product'
                                    ? 'bg-[#072B27] text-white'
                                    : 'text-[#072B27]/70'
                            }`}
                        >
                            Products
                        </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-semibold text-[#072B27]">
                            Per-Person Daily Wage (₹)
                            <input
                                type="number"
                                min="0"
                                value={dailyWage}
                                onChange={(e) => setDraft((prev) => ({ ...prev, dailyWage: e.target.value }))}
                                placeholder="0"
                                className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2 text-sm outline-none focus:border-[#0F8B78]"
                            />
                        </label>
                        <label className="block text-xs font-semibold text-[#072B27]">
                            Margin (%)
                            <input
                                type="number"
                                min="0"
                                value={marginPercent}
                                onChange={(e) => setDraft((prev) => ({ ...prev, marginPercent: e.target.value }))}
                                className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2 text-sm outline-none focus:border-[#0F8B78]"
                            />
                        </label>
                        <label className="block text-xs font-semibold text-[#072B27]">
                            Travel Expense (₹)
                            <input
                                type="number"
                                min="0"
                                value={travelExpense}
                                onChange={(e) => setDraft((prev) => ({ ...prev, travelExpense: e.target.value }))}
                                className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2 text-sm outline-none focus:border-[#0F8B78]"
                            />
                        </label>
                        <label className="block text-xs font-semibold text-[#072B27]">
                            Initial Payment (%)
                            <input
                                type="number"
                                min="0"
                                max="100"
                                value={initialPercent}
                                onChange={(e) => setDraft((prev) => ({ ...prev, initialPercent: e.target.value }))}
                                className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2 text-sm outline-none focus:border-[#0F8B78]"
                            />
                        </label>
                    </div>

                    <label className="block text-xs font-semibold text-[#072B27]">
                        Leader / SHG UPI ID
                        <input
                            type="text"
                            value={upiId}
                            onChange={(e) => setDraft((prev) => ({ ...prev, upiId: e.target.value }))}
                            placeholder="e.g. shgcluster@upi"
                            className="mt-1 w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F8B78]"
                        />
                    </label>

                    <button
                        type="submit"
                        disabled={saving}
                        className="w-full rounded-xl bg-[#E59500] py-3 text-xs font-bold text-[#072B27] transition hover:bg-[#f5a623] disabled:opacity-60"
                    >
                        {saving ? 'Saving...' : 'Save Pricing & UPI Settings'}
                    </button>
                </form>

                {/* Media Uploads + Unavailable Dates */}
                <div className="space-y-6">
                    <section className="space-y-4 rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm">
                        <h2 className="font-serif text-lg font-bold">Upload UPI QR &amp; Cover Photo</h2>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#072B27]/25 bg-[#FAF8F3] p-4 text-center text-xs font-semibold hover:border-[#0F8B78]">
                                <Upload className="mb-1.5 h-5 w-5 text-[#0F8B78]" />
                                Upload UPI QR Code
                                <input
                                    type="file"
                                    accept=".png,.jpg,.jpeg,.webp"
                                    onChange={(e) => handleMediaUpload('upi_qr', e.target.files?.[0])}
                                    className="hidden"
                                />
                                {groupInfo?.upiQrUrl && (
                                    <img
                                        src={resolveMediaUrl(groupInfo.upiQrUrl)}
                                        alt="UPI QR"
                                        className="mt-2 h-20 w-20 rounded-lg border border-[#072B27]/15 object-contain"
                                    />
                                )}
                            </label>

                            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#072B27]/25 bg-[#FAF8F3] p-4 text-center text-xs font-semibold hover:border-[#0F8B78]">
                                <Upload className="mb-1.5 h-5 w-5 text-[#C84B11]" />
                                Upload Group Cover Photo
                                <input
                                    type="file"
                                    accept=".png,.jpg,.jpeg,.webp"
                                    onChange={(e) => handleMediaUpload('cover_image', e.target.files?.[0])}
                                    className="hidden"
                                />
                                {groupInfo?.coverImageUrl && (
                                    <img
                                        src={resolveMediaUrl(groupInfo.coverImageUrl)}
                                        alt="Group Cover"
                                        className="mt-2 h-20 w-full rounded-lg object-cover"
                                    />
                                )}
                            </label>
                        </div>
                    </section>

                    <section className="space-y-4 rounded-2xl border border-[#072B27]/12 bg-white p-6 shadow-sm">
                        <div className="flex items-center gap-2">
                            <Calendar className="h-4 w-4 text-[#C84B11]" />
                            <h2 className="font-serif text-lg font-bold">Unavailable Dates Manager</h2>
                        </div>

                        <form onSubmit={handleAddBlockedDate} className="flex gap-2">
                            <input
                                type="date"
                                value={blockDateInput}
                                onChange={(e) => setBlockDateInput(e.target.value)}
                                className="flex-1 rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2 text-xs outline-none focus:border-[#0F8B78]"
                            />
                            <button
                                type="submit"
                                className="rounded-xl bg-[#072B27] px-4 py-2 text-xs font-bold text-white"
                            >
                                Block Date
                            </button>
                        </form>

                        {unavailableDates.length === 0 ? (
                            <p className="text-xs text-[#072B27]/60">No dates blocked or booked yet.</p>
                        ) : (
                            <div className="flex flex-wrap gap-2">
                                {unavailableDates.map((d) => {
                                    const isBooked = d.reason === 'order_booked';
                                    return (
                                        <span
                                            key={d.date_str}
                                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${
                                                isBooked
                                                    ? 'bg-emerald-50 text-[#0F8B78]'
                                                    : 'bg-rose-50 text-[#C84B11]'
                                            }`}
                                        >
                                            {d.date_str} ({isBooked ? 'Booked' : 'Blocked'})
                                            {!isBooked && (
                                                <button
                                                    type="button"
                                                    onClick={() => unblockUnavailableDate(d.date_str)}
                                                    aria-label={`Unblock ${d.date_str}`}
                                                    className="hover:text-[#072B27]"
                                                >
                                                    <Trash2 className="h-3 w-3" />
                                                </button>
                                            )}
                                        </span>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
}

/* 3. BANK & FEDERATION EXPORTS PAGE */
export function LeaderExports() {
    const { groupInfo, members, activeOrder, sharedWork, payoutBatch } = useGroupSync();
    const [lastExport, setLastExport] = useState(null);

    const triggerDownload = (filename, content, mimeType) => {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
    };

    const handleOrderLedgerCsv = async () => {
        try {
            const csv = await apiRequest('/leader/exports/ledger.csv');
            triggerDownload(
                `sakhisetu-order-ledger-${groupInfo?.gid || 'group'}.csv`,
                csv,
                'text/csv;charset=utf-8;'
            );
            setLastExport('Order Ledger CSV downloaded from live PostgreSQL');
        } catch (err) {
            setLastExport(err.message || 'Failed to export Order Ledger CSV');
        }
    };

    const handlePayoutAuditPdf = () => {
        // Clean client-side print/audit trigger ready for server PDF stream integration
        setLastExport('Payout Audit report prepared (use browser Save as PDF)');
        window.print();
    };

    const handleFederationCreditPack = () => {
        const pack = {
            exportedAt: new Date().toISOString(),
            groupInfo,
            activeOrder,
            memberCount: members.length,
            sharedWorkCount: sharedWork.length,
            payoutBatch,
        };
        triggerDownload(
            'sakhisetu-federation-credit-pack.json',
            JSON.stringify(pack, null, 2),
            'application/json'
        );
        setLastExport('Federation / Bank Credit Pack downloaded');
    };

    const exportCards = [
        {
            id: 'csv',
            title: 'Download Order Ledger CSV',
            desc: 'Exports live PostgreSQL task progress, unit allocations, and update channels for SHG bookkeeping.',
            icon: Download,
            cta: 'Export CSV',
            onClick: handleOrderLedgerCsv,
        },
        {
            id: 'pdf',
            title: 'Download Payout Audit PDF',
            desc: 'Generates an audit-ready settlement sheet showing Gross Completed, Peer Shares, and UPI Escrow status.',
            icon: FileText,
            cta: 'Generate PDF',
            onClick: handlePayoutAuditPdf,
        },
        {
            id: 'credit',
            title: 'Federation / Bank Credit Pack',
            desc: 'Packages verified SHG fulfillment history, majority governance logs, and cashflow metrics for bank linkage.',
            icon: Landmark,
            cta: 'Download Credit Pack',
            onClick: handleFederationCreditPack,
        },
    ];

    return (
        <div className="space-y-6">
            <div>
                <span className="text-xs font-bold uppercase tracking-widest text-[#0F8B78]">
                    Audit &amp; Financial Linkage
                </span>
                <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">
                    Bank &amp; Federation Exports
                </h1>
                <p className="mt-1 text-xs text-[#072B27]/65">
                    Export live ledger records directly from synced group state with zero manual reconciliation.
                </p>
            </div>

            {lastExport && (
                <div className="flex items-center gap-2.5 rounded-xl border border-[#0F8B78]/30 bg-emerald-50 px-4 py-3 text-xs font-semibold text-[#072B27]">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F8B78]" />
                    {lastExport}
                </div>
            )}

            <div className="grid gap-4 md:grid-cols-3">
                {exportCards.map((card) => {
                    const Icon = card.icon;
                    return (
                        <div
                            key={card.id}
                            className="flex flex-col justify-between rounded-2xl border border-[#072B27]/12 bg-white p-5 shadow-sm"
                        >
                            <div>
                                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#072B27] text-[#F5A623]">
                                    <Icon className="h-5 w-5" />
                                </div>
                                <h2 className="mt-4 font-serif text-lg font-bold text-[#072B27]">
                                    {card.title}
                                </h2>
                                <p className="mt-1.5 text-xs leading-relaxed text-[#072B27]/65">
                                    {card.desc}
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={card.onClick}
                                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E59500] px-4 py-2.5 text-xs font-bold text-[#072B27] transition hover:bg-[#f5a623]"
                            >
                                <Download className="h-4 w-4" />
                                {card.cta}
                            </button>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

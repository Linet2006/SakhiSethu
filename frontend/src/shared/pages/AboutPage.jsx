import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowRight,
    CheckCircle2,
    Mic,
    PhoneCall,
    ShieldCheck,
    Users,
    Crown,
    ShoppingBag,
    Truck,
    Sparkles,
    RefreshCw,
} from 'lucide-react';
import Navbar from '../components/Navbar';

const HERO_COPY = {
    en: {
        tagline: 'Fair work. Clear accounts. Trusted delivery.',
        subtitle:
            "SakhiSetu is the digital backbone for India's rural Self-Help Groups taking bulk orders—uniting Vernacular Voice AI, Keypad IVR, and a shared ACID ledger.",
        cta: 'Get Started',
    },
    hi: {
        tagline: 'सही काम। साफ़ हिसाब। भरोसेमंद डिलीवरी।',
        subtitle:
            'सखीसेतु भारत के ग्रामीण स्वयं सहायता समूहों के थोक ऑर्डर का डिजिटल आधार है—आवाज़ AI, कीपैड IVR और पारदर्शी डिजिटल खाते के साथ।',
        cta: 'शुरू करें',
    },
    kn: {
        tagline: 'ನ್ಯಾಯಯುತ ಕೆಲಸ. ಸ್ಪಷ್ಟ ಲೆಕ್ಕ. ನಂಬಿಕಸ್ಥ ವಿತರಣೆ.',
        subtitle:
            'ಸಖಿಸೇತು ಭಾರತದ ಗ್ರಾಮೀಣ ಸ್ವಸಹಾಯ ಸಂಘಗಳ ಬೃಹತ್ ಆರ್ಡರ್‌ಗಳಿಗೆ ಡಿಜಿಟಲ್ ಬೆನ್ನೆಲುಬು—ಧ್ವನಿ AI, ಕೀಪ್ಯಾಡ್ IVR ಮತ್ತು ಪಾರದರ್ಶಕ ಖಾತೆಯೊಂದಿಗೆ.',
        cta: 'ಪ್ರಾರಂಭಿಸಿ',
    },
};

const METRICS = [
    { value: '90+ Lakh', label: 'SHGs under DAY-NRLM' },
    { value: '30–40%', label: 'Margin leakage restored' },
    { value: '22', label: 'Bhashini voice languages' },
    { value: '0%', label: 'Fee on artisan wages' },
];

const PORTALS = [
    {
        id: 'sakhi',
        name: 'Sakhi',
        tag: 'Voice & Keypad First',
        icon: Users,
        headline: 'Every member sees and hears her exact earnings.',
        desc: 'Receive audio/visual pay slips, hand off unfinished units to a teammate with zero penalty, and ask the JARVIS voice assistant anything in local dialect.',
        highlights: ['One-tap peer work-sharing', 'Press 1/2 keypad IVR voting', 'Instant UPI payout alerts'],
    },
    {
        id: 'leader',
        name: 'Leader',
        tag: 'Democratic Governance',
        icon: Crown,
        headline: 'Run bulk orders across 15 homes without notebook chaos.',
        desc: 'Create your SHG group, trigger majority votes, auto-split quotas by skill and speed, speak meeting decisions once to broadcast via SMS/IVR, and pass 10-point QC.',
        highlights: ['Consented spoken minutes', 'Skill-based auto-allocation', 'One-click bank & federation audit'],
    },
    {
        id: 'buyer',
        name: 'Buyer',
        tag: 'Institutional B2B',
        icon: ShoppingBag,
        headline: 'Single-window sourcing with escrow-backed reliability.',
        desc: 'Post garment, food, or handicraft specs once, sign off samples digitally, track live home-level completion before dispatch, and pay via RBI-licensed escrow.',
        highlights: ['Live pre-dispatch unit count', '10-point batch QC sign-off', 'Transparent 5% facilitation fee'],
    },
    {
        id: 'seller',
        name: 'Seller',
        tag: 'Auto-Consolidated Demand',
        icon: Truck,
        headline: 'Predictable bulk input orders triggered automatically.',
        desc: 'The moment an SHG majority votes YES on an order, SakhiSetu consolidates yarn, spice, or packaging demand and dispatches a verified purchase order.',
        highlights: ['Zero manual chasing', 'Direct SHG cluster linkage', '8–12% lower SHG input costs'],
    },
];

const PRINCIPLES = [
    {
        icon: PhoneCall,
        title: '2G & Feature-Phone Ready',
        desc: 'Exotel Cloud IVR (Press 1/2) and native-script DLT SMS include non-reading and keypad members equally.',
    },
    {
        icon: Mic,
        title: 'Zero-Surveillance Voice AI',
        desc: 'Private meetings stay unrecorded. Only consented spoken decisions are transcribed; raw audio is discarded.',
    },
    {
        icon: ShieldCheck,
        title: 'Licensed Escrow & ACID Ledger',
        desc: 'Funds sit with an RBI-authorised partner and release via UPI only after delivery check and majority vote.',
    },
];

export default function AboutPage() {
    const navigate = useNavigate();
    const [lang, setLang] = useState('en');
    const [pricingMode, setPricingMode] = useState('sakhisetu');
    const [sharedUnits, setSharedUnits] = useState(5);
    const [ivrApproved, setIvrApproved] = useState(false);
    const [activePortalId, setActivePortalId] = useState('sakhi');

    const copy = HERO_COPY[lang];
    const activePortal = PORTALS.find((p) => p.id === activePortalId);
    const ActiveIcon = activePortal.icon;

    // Interactive calculator state
    const baseUnits = 35;
    const wagePerUnit = pricingMode === 'sakhisetu' ? 80 : 50;
    const grossPay = baseUnits * wagePerUnit;
    const sharedDeduction = sharedUnits * wagePerUnit;
    const netPay = grossPay - sharedDeduction;

    return (
        <div className="min-h-screen bg-[#FAF8F3] text-[#072B27] antialiased">
            <Navbar lang={lang} setLang={setLang} />

            {/* 1. INTERACTIVE HERO SECTION */}
            <section className="relative overflow-hidden bg-[#072B27] text-white">
                <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                        background:
                            'radial-gradient(circle at 82% 18%, rgba(229,149,0,0.22), transparent 42%), radial-gradient(circle at 12% 85%, rgba(15,139,120,0.28), transparent 45%)',
                    }}
                />
                <div className="relative mx-auto grid max-w-6xl gap-10 px-6 py-14 lg:grid-cols-12 lg:items-center lg:py-20">
                    <div className="lg:col-span-6">
                        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-950/70 px-3 py-1 text-xs font-medium text-emerald-200">
                            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                            Garments • Food • Handicrafts • DAY-NRLM Ready
                        </div>

                        <h1 className="mt-4 font-serif text-4xl font-bold leading-[1.12] tracking-tight sm:text-5xl">
                            {copy.tagline}
                        </h1>

                        <p className="mt-4 max-w-lg text-base leading-relaxed text-emerald-100/80">
                            {copy.subtitle}
                        </p>

                        <div className="mt-7 flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={() => navigate('/auth')}
                                className="inline-flex items-center gap-2 rounded-xl bg-[#E59500] px-6 py-3 text-sm font-semibold text-[#072B27] shadow-lg shadow-amber-950/30 transition-all hover:-translate-y-0.5 hover:bg-[#f5a623]"
                            >
                                {copy.cta} <ArrowRight className="h-4 w-4" />
                            </button>
                            <a
                                href="#ecosystem"
                                className="rounded-xl border border-white/20 bg-white/5 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
                            >
                                Explore 4 Portals
                            </a>
                        </div>
                    </div>

                    {/* Right: Interactive True-Cost & IVR Calculator */}
                    <div className="lg:col-span-6">
                        <div className="rounded-2xl border border-emerald-400/25 bg-[#0B3530]/95 p-5 shadow-2xl backdrop-blur">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                                <div className="flex items-center gap-2">
                                    <Sparkles className="h-4 w-4 text-[#F5A623]" />
                                    <span className="font-serif text-base font-bold">True-Cost &amp; Work-Share Model</span>
                                </div>
                                <div className="inline-flex rounded-lg bg-[#072B27] p-0.5 text-[11px] font-semibold">
                                    <button
                                        type="button"
                                        onClick={() => setPricingMode('guesswork')}
                                        className={`rounded-md px-2.5 py-1 transition ${pricingMode === 'guesswork'
                                                ? 'bg-rose-500/80 text-white'
                                                : 'text-emerald-200/70 hover:text-white'
                                            }`}
                                    >
                                        Before (₹160)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPricingMode('sakhisetu')}
                                        className={`rounded-md px-2.5 py-1 transition ${pricingMode === 'sakhisetu'
                                                ? 'bg-[#0F8B78] text-white'
                                                : 'text-emerald-200/70 hover:text-white'
                                            }`}
                                    >
                                        SakhiSetu (₹250)
                                    </button>
                                </div>
                            </div>

                            <div className="mt-4">
                                <div className="flex justify-between text-xs">
                                    <span className="text-emerald-100/75">
                                        {pricingMode === 'sakhisetu' ? 'True-Cost Engine' : 'Verbal Guesswork (36% Loss)'}
                                    </span>
                                    <span className="font-bold text-white">
                                        {pricingMode === 'sakhisetu' ? '₹250 / piece' : '₹160 / piece'}
                                    </span>
                                </div>
                                <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-black/40">
                                    <div
                                        className="bg-[#0F8B78] transition-all duration-500"
                                        style={{ width: pricingMode === 'sakhisetu' ? '48%' : '68%' }}
                                    />
                                    <div
                                        className="bg-[#38BDF8] transition-all duration-500"
                                        style={{ width: '32%' }}
                                    />
                                    <div
                                        className="bg-[#F5A623] transition-all duration-500"
                                        style={{ width: pricingMode === 'sakhisetu' ? '20%' : '0%' }}
                                    />
                                </div>
                                <div className="mt-1.5 flex justify-between text-[11px] text-emerald-200/75">
                                    <span>Material ₹{pricingMode === 'sakhisetu' ? '120' : '110'}</span>
                                    <span>Wage ₹{wagePerUnit}</span>
                                    <span className={pricingMode === 'sakhisetu' ? 'text-[#F5A623]' : 'text-rose-400'}>
                                        Margin ₹{pricingMode === 'sakhisetu' ? '50 (20%)' : '0 (Lost)'}
                                    </span>
                                </div>
                            </div>

                            <div className="mt-4 rounded-xl border border-white/10 bg-[#072B27] p-4">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="font-semibold text-emerald-200">
                                        Peer Work-Sharing Simulator
                                    </span>
                                    <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] text-[#F5A623]">
                                        {sharedUnits} units shared
                                    </span>
                                </div>
                                <input
                                    type="range"
                                    min={0}
                                    max={15}
                                    value={sharedUnits}
                                    onChange={(e) => setSharedUnits(Number(e.target.value))}
                                    className="mt-2.5 h-1.5 w-full cursor-pointer accent-[#E59500]"
                                />
                                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-center text-xs">
                                    <div>
                                        <div className="text-[10px] text-emerald-100/60">Member Net</div>
                                        <div className="font-serif text-base font-bold text-[#F5A623]">
                                            ₹{netPay.toLocaleString('en-IN')}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-[10px] text-emerald-100/60">Peer Credited</div>
                                        <div className="font-serif text-base font-bold text-emerald-300">
                                            +₹{sharedDeduction.toLocaleString('en-IN')}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-[10px] text-emerald-100/60">ACID Drift</div>
                                        <div className="font-serif text-base font-bold text-white">₹0</div>
                                    </div>
                                </div>
                            </div>

                            <div className="mt-4 flex items-center justify-between gap-3">
                                <span className="text-[11px] text-emerald-100/75">
                                    {ivrApproved
                                        ? '✓ Group majority vote locked • UPI Escrow ready'
                                        : 'Keypad Phone Preview: Approve payout via IVR'}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setIvrApproved(!ivrApproved)}
                                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${ivrApproved
                                            ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                                            : 'bg-[#E59500] text-[#072B27] hover:bg-[#f5a623]'
                                        }`}
                                >
                                    {ivrApproved ? (
                                        <>
                                            <RefreshCw className="h-3.5 w-3.5" /> Reset Vote
                                        </>
                                    ) : (
                                        <>
                                            <PhoneCall className="h-3.5 w-3.5" /> Press 1 to Approve
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* 2. METRICS BAR */}
            <section className="border-b border-[#072B27]/10 bg-white">
                <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-6 py-7 md:grid-cols-4">
                    {METRICS.map((m) => (
                        <div key={m.label} className="border-l-2 border-[#E59500] pl-4">
                            <div className="font-serif text-2xl font-bold sm:text-3xl">{m.value}</div>
                            <div className="mt-0.5 text-xs text-[#072B27]/65">{m.label}</div>
                        </div>
                    ))}
                </div>
            </section>

            {/* 3. MISSION + INTERACTIVE 4-PORTAL SWITCHER */}
            <section id="mission" className="mx-auto max-w-6xl px-6 py-16">
                <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
                    <div className="lg:col-span-5">
                        <span className="text-xs font-bold uppercase tracking-widest text-[#C84B11]">
                            About SakhiSetu
                        </span>
                        <h2 className="mt-2 font-serif text-3xl font-bold leading-snug">
                            Built to turn rural SHG bulk orders into trusted enterprises.
                        </h2>
                        <p className="mt-3 text-sm leading-relaxed text-[#072B27]/75">
                            Across 18 lakh artisan SHGs, manual notebook accounting leaks 30–40% of earnings and
                            excludes non-reading members. SakhiSetu replaces guesswork with true-cost quoting,
                            voice-first inclusion, and democratic UPI payouts—at zero cost to artisans.
                        </p>
                        <div className="mt-5 rounded-xl border border-[#C84B11]/25 bg-[#C84B11]/5 px-4 py-3 text-xs font-semibold text-[#9A3412]">
                            Design Boundary: Every member sees and hears her own record. The group approves every payout.
                        </div>
                    </div>

                    <div id="ecosystem" className="lg:col-span-7">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {PORTALS.map((p) => {
                                const Icon = p.icon;
                                const active = p.id === activePortalId;
                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        onClick={() => setActivePortalId(p.id)}
                                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all ${active
                                                ? 'border-[#072B27] bg-[#072B27] text-white shadow-md'
                                                : 'border-[#072B27]/15 bg-white text-[#072B27]/80 hover:border-[#0F8B78]'
                                            }`}
                                    >
                                        <Icon className={`h-4 w-4 ${active ? 'text-[#F5A623]' : 'text-[#0F8B78]'}`} />
                                        {p.name}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="mt-3 rounded-2xl border border-[#072B27]/15 bg-white p-6 shadow-sm">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F8B78]">
                                        {activePortal.tag}
                                    </span>
                                    <h3 className="mt-1 font-serif text-xl font-bold text-[#072B27]">
                                        {activePortal.headline}
                                    </h3>
                                </div>
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#072B27]/5 text-[#072B27]">
                                    <ActiveIcon className="h-5 w-5" />
                                </div>
                            </div>

                            <p className="mt-2.5 text-sm leading-relaxed text-[#072B27]/75">{activePortal.desc}</p>

                            <div className="mt-4 flex flex-wrap gap-2">
                                {activePortal.highlights.map((h) => (
                                    <span
                                        key={h}
                                        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900"
                                    >
                                        <CheckCircle2 className="h-3.5 w-3.5 text-[#0F8B78]" />
                                        {h}
                                    </span>
                                ))}
                            </div>

                            {/* Direct Links to Sign In Modal AND Role Registration */}
                            <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-[#072B27]/10 pt-4">
                                <button
                                    type="button"
                                    onClick={() => navigate(`/auth?role=${activePortal.id}`)}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#072B27] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0D3F39]"
                                >
                                    Sign In as {activePortal.name} <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => navigate(`/register/${activePortal.id}`)}
                                    className="inline-flex items-center gap-1 text-xs font-bold text-[#C84B11] transition hover:underline"
                                >
                                    Register as {activePortal.name} →
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* 4. TRUST PRINCIPLES */}
            <section id="principles" className="border-t border-[#072B27]/10 bg-[#072B27]/[0.03] py-12">
                <div className="mx-auto grid max-w-6xl gap-6 px-6 md:grid-cols-3">
                    {PRINCIPLES.map((p) => {
                        const Icon = p.icon;
                        return (
                            <div key={p.title} className="flex gap-3.5">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#072B27] text-[#F5A623]">
                                    <Icon className="h-5 w-5" />
                                </div>
                                <div>
                                    <h3 className="font-serif text-base font-bold">{p.title}</h3>
                                    <p className="mt-1 text-xs leading-relaxed text-[#072B27]/70">{p.desc}</p>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </section>

            {/* 5. COMPACT FOOTER */}
            <footer className="bg-[#072B27] text-emerald-100/75">
                <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-7 text-xs sm:flex-row">
                    <div className="font-serif text-sm font-bold text-white">
                        Sakhi<span className="text-[#F5A623]">Setu</span> • Built for DAY-NRLM Clusters
                    </div>
                    <div className="flex items-center gap-6">
                        <span>© {new Date().getFullYear()} SakhiSetu</span>
                        <button
                            type="button"
                            onClick={() => navigate('/auth')}
                            className="font-semibold text-[#F5A623] hover:underline"
                        >
                            Sign In / Sign Up →
                        </button>
                    </div>
                </div>
            </footer>
        </div>
    );
}
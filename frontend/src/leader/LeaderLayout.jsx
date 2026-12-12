import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
    Menu,
    X,
    User,
    Users,
    Mic,
    PackageCheck,
    FileSpreadsheet,
    SlidersHorizontal,
    LayoutDashboard,
    ClipboardCheck,
    PhoneCall,
    Wallet,
    MessageSquareText,
    ChevronRight,
    LogOut,
} from 'lucide-react';

const BOTTOM_TABS = [
    { to: '/leader', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/leader/orders', label: 'Orders & QC', icon: ClipboardCheck },
    { to: '/leader/voting', label: 'IVR Voting', icon: PhoneCall },
    { to: '/leader/payouts', label: 'Payouts', icon: Wallet },
    { to: '/leader/comms', label: 'AI Comms', icon: MessageSquareText },
];

export default function LeaderLayout() {
    const [menuOpen, setMenuOpen] = useState(false);
    const navigate = useNavigate();

    const goTo = (path) => {
        setMenuOpen(false);
        navigate(path);
    };

    return (
        <div className="flex min-h-screen flex-col bg-[#FAF8F3] text-[#072B27] antialiased">
            {/* TOP NAVIGATION BAR */}
            <header className="sticky top-0 z-40 border-b border-white/10 bg-[#072B27] text-white shadow-md">
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
                    {/* Top-Left: 3-Bar Menu Button */}
                    <button
                        type="button"
                        onClick={() => setMenuOpen(true)}
                        aria-label="Open leader menu"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white transition hover:bg-white/15"
                    >
                        <Menu className="h-5 w-5" />
                    </button>

                    {/* Center: Brand */}
                    <div className="flex items-center gap-2">
                        <span className="h-2 w-5 rounded-full bg-[#E59500]" />
                        <span className="font-serif text-base font-bold tracking-tight sm:text-lg">
                            Sakhi<span className="text-[#F5A623]">Setu</span>
                            <span className="mx-1.5 text-emerald-200/50">•</span>
                            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-100 sm:text-sm">
                                Leader
                            </span>
                        </span>
                    </div>

                    {/* Top-Right: Round Profile Icon -> Leader Profile */}
                    <button
                        type="button"
                        onClick={() => goTo('/leader/profile')}
                        aria-label="Leader profile"
                        className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#E59500] bg-[#0D3F39] text-[#F5A623] shadow-sm transition hover:scale-105 hover:bg-[#E59500] hover:text-[#072B27]"
                    >
                        <User className="h-5 w-5" />
                    </button>
                </div>
            </header>

            {/* SLIDE-OVER SIDE MENU DRAWER */}
            {menuOpen && (
                <div
                    className="fixed inset-0 z-50 flex bg-[#072B27]/65 backdrop-blur-sm"
                    onClick={() => setMenuOpen(false)}
                >
                    <aside
                        className="flex h-full w-76 max-w-[84vw] flex-col justify-between bg-[#072B27] p-6 text-white shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div>
                            <div className="flex items-center justify-between border-b border-white/10 pb-4">
                                <div>
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-[#F5A623]">
                                        Leader Console
                                    </p>
                                    <h2 className="font-serif text-xl font-bold">Governance Menu</h2>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setMenuOpen(false)}
                                    aria-label="Close menu"
                                    className="rounded-lg p-1.5 text-emerald-100/75 hover:bg-white/10 hover:text-white"
                                >
                                    <X className="h-5 w-5" />
                                </button>
                            </div>

                            <nav className="mt-5 space-y-2">
                                <button
                                    type="button"
                                    onClick={() => goTo('/leader/profile')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <Users className="h-4 w-4 text-[#F5A623]" /> Group Profile
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => goTo('/leader/settings')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <SlidersHorizontal className="h-4 w-4 text-[#F5A623]" /> Pricing, QR &amp; Availability
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => goTo('/leader/comms')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <Mic className="h-4 w-4 text-[#F5A623]" /> Spoken Minutes
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => goTo('/leader/orders')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <PackageCheck className="h-4 w-4 text-[#F5A623]" /> Raw Material Orders
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => goTo('/leader/exports')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <FileSpreadsheet className="h-4 w-4 text-[#F5A623]" /> Bank &amp; Federation Exports
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>
                            </nav>
                        </div>

                        <button
                            type="button"
                            onClick={() => goTo('/auth')}
                            className="flex w-full items-center gap-2.5 rounded-xl border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-100/80 transition hover:bg-white/10 hover:text-white"
                        >
                            <LogOut className="h-4 w-4 text-[#F5A623]" /> Switch Account
                        </button>
                    </aside>
                </div>
            )}

            {/* MAIN CONTENT AREA */}
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-6 sm:px-6">
                <Outlet />
            </main>

            {/* BOTTOM 5-TAB NAVIGATION BAR */}
            <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#072B27]/12 bg-white/95 backdrop-blur-md">
                <div className="mx-auto grid max-w-6xl grid-cols-5">
                    {BOTTOM_TABS.map((tab) => {
                        const Icon = tab.icon;
                        return (
                            <NavLink
                                key={tab.to}
                                to={tab.to}
                                end={tab.end}
                                className={({ isActive }) =>
                                    `flex flex-col items-center justify-center gap-1 py-2.5 text-[10px] font-semibold transition sm:text-xs ${
                                        isActive
                                            ? 'border-t-2 border-[#E59500] bg-[#072B27]/[0.04] text-[#072B27]'
                                            : 'text-[#072B27]/55 hover:text-[#072B27]'
                                    }`
                                }
                            >
                                <Icon className="h-5 w-5" />
                                <span className="truncate px-1">{tab.label}</span>
                            </NavLink>
                        );
                    })}
                </div>
            </nav>
        </div>
    );
}

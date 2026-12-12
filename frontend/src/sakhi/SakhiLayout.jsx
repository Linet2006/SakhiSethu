import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
    Menu,
    X,
    User,
    Users,
    Share2,
    Wallet,
    Home,
    ClipboardList,
    History,
    Bot,
    ChevronRight,
    LogOut,
} from 'lucide-react';

const BOTTOM_TABS = [
    { to: '/sakhi', label: 'Home', icon: Home, end: true },
    { to: '/sakhi/current-order', label: 'Current Order', icon: ClipboardList },
    { to: '/sakhi/history', label: 'Order History', icon: History },
    { to: '/sakhi/assistant', label: 'AI Assistant', icon: Bot },
];

export default function SakhiLayout() {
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
                <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
                    {/* Top-Left: 3-Bar Menu Button */}
                    <button
                        type="button"
                        onClick={() => setMenuOpen(true)}
                        aria-label="Open menu"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white transition hover:bg-white/15"
                    >
                        <Menu className="h-5 w-5" />
                    </button>

                    {/* Center: Brand */}
                    <div className="flex items-center gap-2">
                        <span className="h-2 w-5 rounded-full bg-[#E59500]" />
                        <span className="font-serif text-lg font-bold tracking-tight">
                            Sakhi<span className="text-[#F5A623]">Setu</span>
                        </span>
                    </div>

                    {/* Top-Right: Round Profile Icon -> Opens Account Details */}
                    <button
                        type="button"
                        onClick={() => goTo('/sakhi/account')}
                        aria-label="Account details"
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
                        className="flex h-full w-72 max-w-[82vw] flex-col justify-between bg-[#072B27] p-6 text-white shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div>
                            <div className="flex items-center justify-between border-b border-white/10 pb-4">
                                <div>
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-[#F5A623]">
                                        Sakhi Portal
                                    </p>
                                    <h2 className="font-serif text-xl font-bold">Menu</h2>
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
                                {/* 1. Account */}
                                <button
                                    type="button"
                                    onClick={() => goTo('/sakhi/account')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <User className="h-4 w-4 text-[#F5A623]" /> Account
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>

                                {/* 2. Group */}
                                <button
                                    type="button"
                                    onClick={() => goTo('/sakhi/group')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <Users className="h-4 w-4 text-[#F5A623]" /> Group
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>

                                {/* 3. Shared Work */}
                                <button
                                    type="button"
                                    onClick={() => goTo('/sakhi/shared-work')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <Share2 className="h-4 w-4 text-[#F5A623]" /> Shared Work
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>

                                {/* 4. Total Earnings */}
                                <button
                                    type="button"
                                    onClick={() => goTo('/sakhi/earnings')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <Wallet className="h-4 w-4 text-[#F5A623]" /> Total Earnings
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
                            <LogOut className="h-4 w-4 text-[#F5A623]" /> Switch Account / Sign Out
                        </button>
                    </aside>
                </div>
            )}

            {/* MAIN CONTENT AREA */}
            <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-6 sm:px-6">
                <Outlet />
            </main>

            {/* BOTTOM 4-TAB NAVIGATION BAR */}
            <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#072B27]/12 bg-white/95 backdrop-blur-md">
                <div className="mx-auto grid max-w-5xl grid-cols-4">
                    {BOTTOM_TABS.map((tab) => {
                        const Icon = tab.icon;
                        return (
                            <NavLink
                                key={tab.to}
                                to={tab.to}
                                end={tab.end}
                                className={({ isActive }) =>
                                    `flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${isActive
                                        ? 'border-t-2 border-[#E59500] bg-[#072B27]/[0.04] text-[#072B27]'
                                        : 'text-[#072B27]/55 hover:text-[#072B27]'
                                    }`
                                }
                            >
                                <Icon className="h-5 w-5" />
                                <span className="truncate">{tab.label}</span>
                            </NavLink>
                        );
                    })}
                </div>
            </nav>
        </div>
    );
}
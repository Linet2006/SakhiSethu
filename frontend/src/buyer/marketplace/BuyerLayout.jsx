import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
    Menu,
    X,
    Home,
    Bot,
    User,
    ShoppingBag,
    CreditCard,
    ChevronRight,
    LogOut,
    Sparkles,
    Layers,
} from 'lucide-react';
import { clearStoredAuth, getStoredUser } from '../../shared/api/client';

const BOTTOM_TABS = [
    { to: '/buyer/marketplace', label: 'SHG Directory', icon: Home, end: true },
    { to: '/buyer/marketplace/assistant', label: 'AI Discovery', icon: Bot, end: false },
];

export default function BuyerLayout() {
    const [drawerOpen, setDrawerOpen] = useState(false);
    const navigate = useNavigate();
    const storedUser = getStoredUser();

    const handleLogout = () => {
        clearStoredAuth();
        navigate('/auth');
    };

    const goTo = (path) => {
        setDrawerOpen(false);
        navigate(path);
    };

    return (
        <div className="min-h-screen flex flex-col bg-[#FAF8F3] text-[#072B27] antialiased">
            {/* TOP NAVBAR */}
            <header className="sticky top-0 z-40 border-b border-white/10 bg-[#072B27] text-white shadow-sm">
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => setDrawerOpen(true)}
                            aria-label="Open navigation menu"
                            className="rounded-xl border border-white/15 bg-white/5 p-2 text-[#F5A623] transition hover:bg-white/15"
                        >
                            <Menu className="h-5 w-5" />
                        </button>
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="font-serif text-lg font-bold tracking-tight">
                                    SakhiSetu
                                </span>
                                <span className="rounded-full bg-[#E59500] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#072B27]">
                                    Service Marketplace
                                </span>
                            </div>
                            <p className="text-[11px] text-emerald-200/75">
                                {storedUser?.name || 'Verified Buyer'} • Direct SHG Booking &amp; UPI Settlement
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => navigate('/buyer')}
                            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#F5A623]/40 bg-[#F5A623]/15 px-3 py-1.5 text-xs font-bold text-[#F5A623] transition hover:bg-[#F5A623]/25"
                        >
                            <Layers className="h-3.5 w-3.5" /> Bulk RFQ &amp; AI Match
                        </button>
                        <button
                            type="button"
                            onClick={() => navigate('/buyer/marketplace/orders')}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-emerald-100 transition hover:bg-white/15"
                        >
                            <ShoppingBag className="h-3.5 w-3.5 text-[#F5A623]" />
                            <span className="hidden xs:inline">My Bookings</span>
                        </button>
                    </div>
                </div>
            </header>

            {/* SIDE DRAWER */}
            {drawerOpen && (
                <div
                    className="fixed inset-0 z-50 flex bg-black/50 backdrop-blur-xs"
                    onClick={() => setDrawerOpen(false)}
                >
                    <aside
                        className="flex h-full w-72 flex-col justify-between bg-[#072B27] p-5 text-white shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="space-y-6">
                            <div className="flex items-center justify-between border-b border-white/10 pb-4">
                                <div className="flex items-center gap-2.5">
                                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E59500] text-[#072B27]">
                                        <Sparkles className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <p className="font-serif text-base font-bold">Buyer Portal</p>
                                        <p className="text-[11px] text-emerald-200/75">
                                            Direct SHG Marketplace
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setDrawerOpen(false)}
                                    aria-label="Close menu"
                                    className="rounded-lg p-1.5 text-emerald-200 hover:bg-white/10"
                                >
                                    <X className="h-5 w-5" />
                                </button>
                            </div>

                            <nav className="space-y-1.5">
                                <button
                                    type="button"
                                    onClick={() => goTo('/buyer/marketplace/account')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <User className="h-4 w-4 text-[#F5A623]" /> Account
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => goTo('/buyer/marketplace/orders')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <ShoppingBag className="h-4 w-4 text-[#F5A623]" /> Orders
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => goTo('/buyer/marketplace/payments')}
                                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium text-emerald-50 transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <CreditCard className="h-4 w-4 text-[#F5A623]" /> Payments
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => goTo('/buyer')}
                                    className="flex w-full items-center justify-between rounded-xl border border-white/15 bg-white/5 px-3.5 py-3 text-sm font-semibold text-[#F5A623] transition hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-3">
                                        <Layers className="h-4 w-4" /> Bulk Sourcing &amp; Match
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-emerald-200/50" />
                                </button>
                            </nav>
                        </div>

                        <button
                            type="button"
                            onClick={handleLogout}
                            className="flex w-full items-center gap-2.5 rounded-xl border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-100/80 transition hover:bg-white/10 hover:text-white"
                        >
                            <LogOut className="h-4 w-4 text-[#F5A623]" /> Logout
                        </button>
                    </aside>
                </div>
            )}

            {/* MAIN CONTENT */}
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-6 sm:px-6">
                <Outlet />
            </main>

            {/* BOTTOM 2-TAB NAVIGATION BAR */}
            <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#072B27]/12 bg-white/95 backdrop-blur-md">
                <div className="mx-auto grid max-w-6xl grid-cols-2">
                    {BOTTOM_TABS.map((tab) => {
                        const Icon = tab.icon;
                        return (
                            <NavLink
                                key={tab.to}
                                to={tab.to}
                                end={tab.end}
                                className={({ isActive }) =>
                                    `flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-semibold transition ${
                                        isActive
                                            ? 'border-t-2 border-[#E59500] bg-[#072B27]/[0.04] text-[#072B27]'
                                            : 'text-[#072B27]/55 hover:text-[#072B27]'
                                    }`
                                }
                            >
                                <Icon className="h-5 w-5" />
                                <span>{tab.label}</span>
                            </NavLink>
                        );
                    })}
                </div>
            </nav>
        </div>
    );
}

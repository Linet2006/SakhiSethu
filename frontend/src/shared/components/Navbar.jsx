import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Globe } from 'lucide-react';

const LANG_OPTIONS = [
    { code: 'en', label: 'English' },
    { code: 'hi', label: 'हिन्दी' },
    { code: 'kn', label: 'ಕನ್ನಡ' },
];

export default function Navbar({ lang = 'en', setLang }) {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const isHome = pathname === '/';

    const handleSectionClick = (sectionId) => {
        if (isHome) {
            document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
        } else {
            navigate('/');
            setTimeout(() => {
                document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
            }, 100);
        }
    };

    return (
        <header className="sticky top-0 z-50 border-b border-white/10 bg-[#072B27]/90 backdrop-blur-xl">
            <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
                {/* Top-Left: Company Name */}
                <Link to="/" className="group flex items-center gap-2.5">
                    <span className="h-2 w-6 rounded-full bg-[#E59500] transition-all duration-300 group-hover:w-8" />
                    <span className="font-serif text-xl font-bold tracking-tight text-white">
                        Sakhi<span className="text-[#F5A623]">Setu</span>
                    </span>
                </Link>

                {/* Center Navigation (works from About, Auth, and Register pages) */}
                <nav className="hidden items-center gap-8 text-sm font-medium text-emerald-100/75 md:flex">
                    <button type="button" onClick={() => handleSectionClick('mission')} className="transition hover:text-white">
                        Mission
                    </button>
                    <button type="button" onClick={() => handleSectionClick('ecosystem')} className="transition hover:text-white">
                        4 Portals
                    </button>
                    <button type="button" onClick={() => handleSectionClick('principles')} className="transition hover:text-white">
                        Trust
                    </button>
                </nav>

                {/* Top-Right: Direct Portal Links + Live Language Switcher + Sign In / Sign Up */}
                <div className="flex items-center gap-2.5">
                    <div className="hidden lg:flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-1 text-xs font-semibold">
                        <Link
                            to="/buyer"
                            className="rounded-full px-2.5 py-1 text-emerald-100/85 hover:bg-white/15 hover:text-white transition"
                        >
                            Buyer
                        </Link>
                        <Link
                            to="/leader"
                            className="rounded-full px-2.5 py-1 text-emerald-100/85 hover:bg-white/15 hover:text-white transition"
                        >
                            Leader
                        </Link>
                        <Link
                            to="/sakhi"
                            className="rounded-full px-2.5 py-1 text-emerald-100/85 hover:bg-white/15 hover:text-white transition"
                        >
                            Sakhi
                        </Link>
                    </div>
                    {setLang && (
                        <div className="hidden items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-emerald-100 sm:flex">
                            <Globe className="h-3.5 w-3.5 text-[#F5A623]" />
                            <select
                                aria-label="Language"
                                value={lang}
                                onChange={(e) => setLang(e.target.value)}
                                className="cursor-pointer bg-transparent font-medium text-emerald-100 focus:outline-none"
                            >
                                {LANG_OPTIONS.map((opt) => (
                                    <option key={opt.code} value={opt.code} className="bg-[#072B27] text-white">
                                        {opt.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {isHome && (
                        <button
                            type="button"
                            onClick={() => navigate('/auth')}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E59500] px-4 py-2 text-sm font-semibold text-[#072B27] shadow-md shadow-amber-950/30 transition-all hover:-translate-y-0.5 hover:bg-[#f5a623] active:translate-y-0"
                        >
                            Sign In / Sign Up
                            <ArrowRight className="h-4 w-4" />
                        </button>
                    )}
                </div>
            </div>
        </header>
    );
}
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    Search,
    Users,
    Star,
    MapPin,
    Sparkles,
    ArrowRight,
    Inbox,
    AlertCircle,
    Layers,
} from 'lucide-react';
import { apiRequest, getStoredToken, resolveMediaUrl } from '../../shared/api/client';

export default function BuyerHome() {
    const navigate = useNavigate();
    const [groups, setGroups] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('');
    const [pincode, setPincode] = useState('');

    useEffect(() => {
        let active = true;
        async function loadGroups() {
            if (!getStoredToken()) {
                if (active) {
                    setLoading(false);
                    setError('Please sign in via the Buyer Portal (/buyer) or Auth (/auth) to browse SHG schedules and book services.');
                }
                return;
            }
            setLoading(true);
            setError('');
            try {
                const params = new URLSearchParams();
                if (search.trim()) params.set('search', search.trim());
                if (category) params.set('category', category);
                if (pincode.trim()) params.set('pincode', pincode.trim());
                const query = params.toString() ? `?${params.toString()}` : '';
                const data = await apiRequest(`/buyer/groups${query}`);
                if (active) setGroups(data.groups || []);
            } catch (err) {
                if (active) setError(err.message || 'Failed to load Self-Help Groups.');
            } finally {
                if (active) setLoading(false);
            }
        }
        loadGroups();
        return () => {
            active = false;
        };
    }, [search, category, pincode]);

    return (
        <div className="space-y-6">
            {/* Header Banner */}
            <div className="flex flex-col gap-4 rounded-2xl bg-[#072B27] p-6 text-white shadow-md sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <span className="text-[11px] font-bold uppercase tracking-widest text-[#F5A623]">
                        Verified Assam &amp; Pan-India SHGs
                    </span>
                    <h1 className="mt-1 font-serif text-2xl font-bold sm:text-3xl">
                        Direct SHG Service Marketplace
                    </h1>
                    <p className="mt-1 text-xs text-emerald-100/80">
                        Book verified Sakhi teams by date &amp; worker count, or switch to the 60-SHG Bulk Sourcing Engine.
                    </p>
                </div>
                <Link
                    to="/buyer"
                    className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#E59500] px-4 py-2.5 text-xs font-bold text-[#072B27] transition hover:bg-[#f5a623]"
                >
                    <Layers className="h-4 w-4" />
                    60-SHG AI Matching &amp; RFQ
                </Link>
            </div>

            {/* Search & Filters */}
            <div className="grid gap-3 rounded-2xl border border-[#072B27]/12 bg-white p-4 shadow-sm sm:grid-cols-3">
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#072B27]/45" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search by group name or craft..."
                        className="w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] py-2.5 pl-9 pr-3 text-xs outline-none focus:border-[#0F8B78] focus:bg-white"
                    />
                </div>

                <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    aria-label="Filter by category"
                    className="rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2.5 text-xs font-semibold outline-none focus:border-[#0F8B78] focus:bg-white"
                >
                    <option value="">All Service &amp; Craft Teams</option>
                    <option value="service">SHG Service Teams</option>
                    <option value="product">Manufactured Goods</option>
                </select>

                <input
                    type="text"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    placeholder="Filter by Pincode (e.g. 781131)"
                    className="rounded-xl border border-[#072B27]/20 bg-[#FAF8F3] px-3 py-2.5 text-xs outline-none focus:border-[#0F8B78] focus:bg-white"
                />
            </div>

            {error && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                    <span className="flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        {error}
                    </span>
                    <Link
                        to="/buyer"
                        className="rounded-lg bg-[#072B27] px-3 py-1.5 text-white hover:bg-[#0D3F39]"
                    >
                        Sign In at Buyer Portal
                    </Link>
                </div>
            )}

            {/* SHG Cards Grid */}
            {loading ? (
                <div className="rounded-2xl border border-[#072B27]/10 bg-white p-10 text-center text-xs text-[#072B27]/60">
                    Loading registered Self-Help Groups...
                </div>
            ) : groups.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#072B27]/20 bg-white p-12 text-center">
                    <Inbox className="mx-auto h-10 w-10 text-[#072B27]/30" />
                    <h2 className="mt-3 font-serif text-lg font-bold">No SHG Groups Available</h2>
                    <p className="mt-1 text-xs text-[#072B27]/65">
                        Registered Self-Help Groups matching your search will appear here once synced.
                    </p>
                </div>
            ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {groups.map((grp) => (
                        <button
                            key={grp.gid}
                            type="button"
                            onClick={() => navigate(`/buyer/marketplace/group/${grp.gid}`)}
                            className="group flex flex-col overflow-hidden rounded-2xl border border-[#072B27]/12 bg-white text-left shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-[#E59500] hover:shadow-xl"
                        >
                            {/* Cover Image / Clean Fallback Emblem */}
                            <div className="relative h-40 w-full overflow-hidden bg-[#072B27]">
                                {grp.cover_image_url ? (
                                    <img
                                        src={resolveMediaUrl(grp.cover_image_url)}
                                        alt={grp.group_name}
                                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                    />
                                ) : (
                                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#072B27] to-[#0D3F39] text-[#F5A623]">
                                        <Sparkles className="h-9 w-9" />
                                        <span className="mt-1.5 text-[10px] font-bold uppercase tracking-widest text-emerald-100/80">
                                            SakhiSetu Verified SHG
                                        </span>
                                    </div>
                                )}

                                <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-[#072B27]/90 px-2.5 py-1 text-[11px] font-bold text-[#F5A623] backdrop-blur-sm">
                                    <Star className="h-3 w-3 fill-[#F5A623]" />
                                    {Number(grp.happiness_score || 0).toFixed(1)}
                                </span>
                            </div>

                            <div className="flex flex-1 flex-col justify-between p-5">
                                <div>
                                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#0F8B78]">
                                        <span className="inline-flex items-center gap-1">
                                            <Users className="h-3.5 w-3.5" /> {grp.member_count} Sakhis
                                        </span>
                                        <span className="inline-flex items-center gap-1 text-[#072B27]/60">
                                            <MapPin className="h-3.5 w-3.5" /> {grp.pincode}
                                        </span>
                                    </div>

                                    <h2 className="mt-2 font-serif text-lg font-bold text-[#072B27]">
                                        {grp.group_name}
                                    </h2>
                                    <p className="mt-1 line-clamp-2 text-xs text-[#072B27]/70">
                                        {grp.group_work}
                                    </p>
                                </div>

                                <div className="mt-4 flex items-center justify-between border-t border-[#072B27]/10 pt-3">
                                    <div>
                                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#072B27]/55">
                                            Daily Wage / Sakhi
                                        </span>
                                        <p className="font-serif text-base font-bold text-[#0F8B78]">
                                            ₹{Number(grp.per_person_daily_wage || 0).toLocaleString('en-IN')}
                                        </p>
                                    </div>
                                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#C84B11] transition group-hover:translate-x-0.5">
                                        View &amp; Book <ArrowRight className="h-3.5 w-3.5" />
                                    </span>
                                </div>
                            </div>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

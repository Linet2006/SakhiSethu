import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
    ArrowLeft,
    Users,
    Crown,
    ShoppingBag,
    Truck,
    FileSpreadsheet,
    Link2,
    CheckCircle2,
    AlertCircle,
    Sparkles,
    Copy,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { apiRequest } from '../api/client';

const ROLE_CONFIG = {
    sakhi: {
        title: 'Sakhi Registration',
        subtitle: 'Join your Self-Help Group on SakhiSetu',
        icon: Users,
        bannerText: null,
        fields: [
            { name: 'name', label: 'Name', type: 'text', placeholder: 'Enter full name', required: true },
            { name: 'phoneNumber', label: 'Phone Number', type: 'tel', placeholder: '10-digit mobile number', required: true },
            { name: 'groupId', label: 'Group ID', type: 'text', placeholder: 'Enter your SHG Group ID', required: true },
            { name: 'workCanDo', label: 'Work You Can Do', type: 'text', placeholder: 'e.g., Tailoring, Embroidery, Spice Packaging', required: true },
            { name: 'weeklyDuration', label: 'Duration You Can Work in a Week', type: 'text', placeholder: 'e.g., 20 hours / week or 5 days / week', required: true },
            { name: 'address', label: 'Address', type: 'textarea', placeholder: 'Village / Street, Taluk, District', required: true },
            { name: 'pincode', label: 'Pincode', type: 'text', placeholder: '6-digit pincode', required: true },
            { name: 'password', label: 'Create Password', type: 'password', placeholder: 'Minimum 6 characters', required: true },
        ],
    },
    leader: {
        title: 'Leader Registration',
        subtitle: 'Register as an SHG Head / Secretary',
        icon: Crown,
        bannerText: 'Creates a group',
        fields: [
            { name: 'groupName', label: 'Group Name', type: 'text', placeholder: 'Enter your SHG group name', required: true },
            { name: 'groupWork', label: 'Work Group Can Do', type: 'text', placeholder: 'e.g., Garments, Food Processing, Handicrafts', required: true },
            { name: 'leaderName', label: 'Leader Name', type: 'text', placeholder: 'Enter leader full name', required: true },
            { name: 'phoneNumber', label: 'Phone Number', type: 'tel', placeholder: '10-digit mobile number', required: true },
            { name: 'emailId', label: 'Email ID', type: 'email', placeholder: 'Enter email address', required: true },
            { name: 'address', label: 'Address', type: 'textarea', placeholder: 'Village / Street, Taluk, District', required: true },
            { name: 'pincode', label: 'Pincode', type: 'text', placeholder: '6-digit pincode', required: true },
            { name: 'password', label: 'Create Password', type: 'password', placeholder: 'Minimum 6 characters', required: true },
        ],
    },
    buyer: {
        title: 'Buyer Registration',
        subtitle: 'Source bulk orders directly from verified SHGs',
        icon: ShoppingBag,
        bannerText: null,
        fields: [
            { name: 'name', label: 'Name', type: 'text', placeholder: 'Enter buyer or organization name', required: true },
            { name: 'phoneNumber', label: 'Phone Number', type: 'tel', placeholder: '10-digit mobile number', required: true },
            { name: 'address', label: 'Address', type: 'textarea', placeholder: 'Full business / delivery address', required: true },
            { name: 'pincode', label: 'Pincode', type: 'text', placeholder: '6-digit pincode', required: true },
            { name: 'password', label: 'Create Password', type: 'password', placeholder: 'Minimum 6 characters', required: true },
        ],
    },
    seller: {
        title: 'Seller Registration',
        subtitle: 'Supply raw materials to rural SHG clusters',
        icon: Truck,
        bannerText: null,
        hasMaterialsSheet: true,
        fields: [
            { name: 'name', label: 'Name', type: 'text', placeholder: 'Enter seller or shop name', required: true },
            { name: 'phoneNumber', label: 'Phone Number', type: 'tel', placeholder: '10-digit mobile number', required: true },
            { name: 'address', label: 'Address', type: 'textarea', placeholder: 'Full store / warehouse address', required: true },
            { name: 'pincode', label: 'Pincode', type: 'text', placeholder: '6-digit pincode', required: true },
            { name: 'password', label: 'Create Password', type: 'password', placeholder: 'Minimum 6 characters', required: true },
        ],
    },
};

const EXCEL_REGEX = /\.(xlsx|xls)$/i;
const GOOGLE_SHEET_REGEX = /^https:\/\/docs\.google\.com\/spreadsheets\/.+/i;

export default function RegisterPage() {
    const { role } = useParams();
    const navigate = useNavigate();
    const config = ROLE_CONFIG[role];

    const [formData, setFormData] = useState({});
    const [materialsMode, setMaterialsMode] = useState('excel'); // 'excel' | 'gsheet'
    const [excelFile, setExcelFile] = useState(null);
    const [googleSheetUrl, setGoogleSheetUrl] = useState('');
    const [error, setError] = useState('');
    const [submittedMsg, setSubmittedMsg] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [createdAccount, setCreatedAccount] = useState(null);
    const [copiedField, setCopiedField] = useState('');

    if (!config) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF8F3] px-6 text-center text-[#072B27]">
                <h1 className="font-serif text-3xl font-bold">Invalid Interface Selected</h1>
                <p className="mt-2 text-sm text-[#072B27]/75">
                    Please choose Sakhi, Leader, Buyer, or Seller to register.
                </p>
                <Link
                    to="/auth"
                    className="mt-6 rounded-xl bg-[#072B27] px-5 py-2.5 text-sm font-semibold text-white"
                >
                    Back to Portal Selection
                </Link>
            </div>
        );
    }

    const RoleIcon = config.icon;

    const handleFieldChange = (name, value) => {
        setFormData((prev) => ({ ...prev, [name]: value }));
        setError('');
    };

    const handleExcelChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) {
            setExcelFile(null);
            return;
        }
        if (!EXCEL_REGEX.test(file.name)) {
            setExcelFile(null);
            setError('Only Excel files (.xlsx or .xls) are allowed for Materials They Sell.');
            e.target.value = '';
            return;
        }
        setError('');
        setExcelFile(file);
    };

    const handleCopy = async (label, value) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopiedField(label);
            setTimeout(() => setCopiedField(''), 2000);
        } catch {
            // Clipboard unavailable
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setSubmittedMsg('');
        setCreatedAccount(null);

        // Validate phone number (10 digits) and pincode (6 digits)
        if (!/^\d{10}$/.test((formData.phoneNumber || '').trim())) {
            setError('Please enter a valid 10-digit phone number.');
            return;
        }
        if (!/^\d{6}$/.test((formData.pincode || '').trim())) {
            setError('Please enter a valid 6-digit pincode.');
            return;
        }

        // Strict validation for Seller's Materials field (Excel or Google Sheet only)
        if (config.hasMaterialsSheet) {
            if (materialsMode === 'excel' && !excelFile) {
                setError('Please upload an Excel file (.xlsx or .xls) listing the materials you sell.');
                return;
            }
            if (materialsMode === 'gsheet' && !GOOGLE_SHEET_REGEX.test(googleSheetUrl.trim())) {
                setError(
                    'Please enter a valid Google Sheets URL starting with https://docs.google.com/spreadsheets/'
                );
                return;
            }
        }

        setSubmitting(true);
        try {
            let body;
            if (role === 'seller' && materialsMode === 'excel' && excelFile) {
                const fd = new FormData();
                Object.entries(formData).forEach(([k, v]) => fd.append(k, v));
                fd.append('materialsFile', excelFile);
                body = fd;
            } else {
                body = {
                    ...formData,
                    ...(config.hasMaterialsSheet && materialsMode === 'gsheet'
                        ? { googleSheetUrl: googleSheetUrl.trim() }
                        : {}),
                };
            }

            const result = await apiRequest(`/auth/register/${role}`, {
                method: 'POST',
                body,
            });
            setCreatedAccount(result);
            setSubmittedMsg(`${config.title} completed! Save your generated ID below to sign in.`);
        } catch (err) {
            setError(err.message || 'Registration failed.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#FAF8F3] text-[#072B27] antialiased">
            <Navbar />

            <main className="mx-auto max-w-2xl px-6 py-10">
                <button
                    type="button"
                    onClick={() => navigate('/auth')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#072B27]/70 transition hover:text-[#072B27]"
                >
                    <ArrowLeft className="h-4 w-4" /> Back to Interface Selection
                </button>

                <div className="mt-4 overflow-hidden rounded-2xl border border-[#072B27]/12 bg-white shadow-xl">
                    {/* Card Header */}
                    <div className="bg-[#072B27] px-6 py-6 text-white sm:px-8">
                        <div className="flex items-center gap-3.5">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#E59500] text-[#072B27]">
                                <RoleIcon className="h-6 w-6" />
                            </div>
                            <div>
                                <h1 className="font-serif text-2xl font-bold sm:text-3xl">{config.title}</h1>
                                <p className="mt-0.5 text-xs text-emerald-100/80 sm:text-sm">{config.subtitle}</p>
                            </div>
                        </div>

                        {/* Leader-specific text box ("Creates a group") — Display text, NOT an input field */}
                        {config.bannerText && (
                            <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#F5A623]/40 bg-[#F5A623]/15 px-3.5 py-2 text-xs font-semibold text-[#F5A623]">
                                <Sparkles className="h-4 w-4" />
                                {config.bannerText}
                            </div>
                        )}
                    </div>

                    {/* Registration Form */}
                    <form onSubmit={handleSubmit} className="space-y-5 p-6 sm:p-8">
                        <div className="grid gap-5 sm:grid-cols-2">
                            {config.fields.map((field) => {
                                const isFullWidth = field.type === 'textarea' || field.name === 'password';
                                return (
                                    <div key={field.name} className={isFullWidth ? 'sm:col-span-2' : ''}>
                                        <label
                                            htmlFor={field.name}
                                            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#072B27]/80"
                                        >
                                            {field.label}
                                        </label>
                                        {field.type === 'textarea' ? (
                                            <textarea
                                                id={field.name}
                                                rows={3}
                                                required={field.required}
                                                value={formData[field.name] || ''}
                                                onChange={(e) => handleFieldChange(field.name, e.target.value)}
                                                placeholder={field.placeholder}
                                                className="w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3]/60 px-4 py-2.5 text-sm text-[#072B27] outline-none transition focus:border-[#0F8B78] focus:bg-white focus:ring-2 focus:ring-[#0F8B78]/20"
                                            />
                                        ) : (
                                            <input
                                                id={field.name}
                                                type={field.type}
                                                required={field.required}
                                                value={formData[field.name] || ''}
                                                onChange={(e) => handleFieldChange(field.name, e.target.value)}
                                                placeholder={field.placeholder}
                                                className="w-full rounded-xl border border-[#072B27]/20 bg-[#FAF8F3]/60 px-4 py-2.5 text-sm text-[#072B27] outline-none transition focus:border-[#0F8B78] focus:bg-white focus:ring-2 focus:ring-[#0F8B78]/20"
                                            />
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {/* Seller-only: Materials They Sell (Excel or Google Sheet ONLY) */}
                        {config.hasMaterialsSheet && (
                            <div className="rounded-xl border border-[#072B27]/15 bg-[#FAF8F3] p-4">
                                <label className="block text-xs font-semibold uppercase tracking-wider text-[#072B27]/85">
                                    Materials You Sell (Excel or Google Sheet Only)
                                </label>

                                <div className="mt-2.5 inline-flex rounded-lg bg-[#072B27]/10 p-1 text-xs font-semibold">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setMaterialsMode('excel');
                                            setError('');
                                        }}
                                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${materialsMode === 'excel'
                                                ? 'bg-[#072B27] text-white'
                                                : 'text-[#072B27]/75 hover:text-[#072B27]'
                                            }`}
                                    >
                                        <FileSpreadsheet className="h-3.5 w-3.5" /> Excel File (.xlsx / .xls)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setMaterialsMode('gsheet');
                                            setError('');
                                        }}
                                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${materialsMode === 'gsheet'
                                                ? 'bg-[#072B27] text-white'
                                                : 'text-[#072B27]/75 hover:text-[#072B27]'
                                            }`}
                                    >
                                        <Link2 className="h-3.5 w-3.5" /> Google Sheet Link
                                    </button>
                                </div>

                                {materialsMode === 'excel' ? (
                                    <div className="mt-3">
                                        <input
                                            type="file"
                                            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                                            onChange={handleExcelChange}
                                            className="block w-full cursor-pointer rounded-lg border border-dashed border-[#072B27]/30 bg-white px-3 py-2.5 text-xs text-[#072B27] file:mr-3 file:rounded-md file:border-0 file:bg-[#072B27] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#0D3F39]"
                                        />
                                        {excelFile && (
                                            <p className="mt-1.5 text-xs font-medium text-[#0F8B78]">
                                                Selected: {excelFile.name}
                                            </p>
                                        )}
                                    </div>
                                ) : (
                                    <div className="mt-3">
                                        <input
                                            type="url"
                                            value={googleSheetUrl}
                                            onChange={(e) => {
                                                setGoogleSheetUrl(e.target.value);
                                                setError('');
                                            }}
                                            placeholder="https://docs.google.com/spreadsheets/d/..."
                                            className="w-full rounded-xl border border-[#072B27]/20 bg-white px-4 py-2.5 text-sm text-[#072B27] outline-none transition focus:border-[#0F8B78] focus:ring-2 focus:ring-[#0F8B78]/20"
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        {error && (
                            <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        {submittedMsg && (
                            <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs font-medium text-emerald-900">
                                <div className="flex items-start gap-2">
                                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F8B78]" />
                                    <span>{submittedMsg}</span>
                                </div>

                                {createdAccount && (
                                    <div className="space-y-2 rounded-xl border border-[#0F8B78]/25 bg-white p-3.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <div>
                                                <span className="text-[10px] font-bold uppercase tracking-wider text-[#072B27]/60">
                                                    Your Login ID
                                                </span>
                                                <p className="font-mono text-base font-bold text-[#072B27]">
                                                    {createdAccount.userId}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleCopy('userId', createdAccount.userId)}
                                                className="inline-flex items-center gap-1 rounded-lg border border-[#072B27]/20 px-2.5 py-1.5 text-[11px] font-bold text-[#072B27] hover:bg-[#FAF8F3]"
                                            >
                                                <Copy className="h-3.5 w-3.5" />
                                                {copiedField === 'userId' ? 'Copied' : 'Copy'}
                                            </button>
                                        </div>

                                        {createdAccount.gid && (
                                            <div className="flex items-center justify-between gap-2 border-t border-[#072B27]/10 pt-2">
                                                <div>
                                                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#C84B11]">
                                                        Group ID (Share with Sakhis)
                                                    </span>
                                                    <p className="font-mono text-base font-bold text-[#072B27]">
                                                        {createdAccount.gid}
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => handleCopy('gid', createdAccount.gid)}
                                                    className="inline-flex items-center gap-1 rounded-lg border border-[#072B27]/20 px-2.5 py-1.5 text-[11px] font-bold text-[#072B27] hover:bg-[#FAF8F3]"
                                                >
                                                    <Copy className="h-3.5 w-3.5" />
                                                    {copiedField === 'gid' ? 'Copied' : 'Copy'}
                                                </button>
                                            </div>
                                        )}

                                        <button
                                            type="button"
                                            onClick={() => navigate(`/auth?role=${role}`)}
                                            className="mt-2 w-full rounded-xl bg-[#072B27] py-2.5 text-xs font-bold text-white transition hover:bg-[#0D3F39]"
                                        >
                                            Proceed to Sign In
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={submitting}
                            className="w-full rounded-xl bg-[#E59500] py-3.5 text-sm font-bold text-[#072B27] shadow-md transition hover:bg-[#f5a623] disabled:opacity-60"
                        >
                            {submitting
                                ? 'Registering...'
                                : `Register as ${role.charAt(0).toUpperCase() + role.slice(1)}`}
                        </button>

                        <p className="text-center text-xs text-[#072B27]/70">
                            Already have an account?{' '}
                            <Link
                                to={`/auth?role=${role}`}
                                className="font-bold text-[#0F8B78] hover:underline"
                            >
                                Sign In
                            </Link>
                        </p>
                    </form>
                </div>
            </main>
        </div>
    );
}
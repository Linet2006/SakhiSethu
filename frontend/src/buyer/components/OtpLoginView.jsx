import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Home,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { CITY_COORDINATES } from '../data/mockDatabase';
import {
  requestBuyerOtp,
  updateBuyerProfile,
  verifyBuyerOtp,
} from '../api/buyerApi';

function formatPhoneDisplay(raw) {
  const digits = raw.replace(/\D/g, '').slice(-10);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

export default function OtpLoginView({ buyers, onLoginSuccess }) {
  const [step, setStep] = useState('PHONE'); // 'PHONE' | 'OTP' | 'ONBOARD'
  const [phoneInput, setPhoneInput] = useState('9864011223');
  const [generatedOtp, setGeneratedOtp] = useState('');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [resendTimer, setResendTimer] = useState(0);
  const [error, setError] = useState('');
  const [matchedBuyer, setMatchedBuyer] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Onboarding state for new buyers (Table 1: buyers — lean schema)
  const [contactName, setContactName] = useState('');
  const [street, setStreet] = useState('');
  const [selectedCityIndex, setSelectedCityIndex] = useState(0);
  const [pincode, setPincode] = useState(CITY_COORDINATES[0].pincode);
  const [hasSeparateBilling, setHasSeparateBilling] = useState(false);
  const [billingStreet, setBillingStreet] = useState('');

  const otpRefs = useRef([]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const id = setTimeout(() => setResendTimer((t) => t - 1), 1000);
    return () => clearTimeout(id);
  }, [resendTimer]);

  const issueOtp = async (targetDigits) => {
    const cleanDigits = targetDigits.replace(/\D/g, '');
    if (cleanDigits.length !== 10) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    setIsSubmitting(true);
    setError('');
    try {
      const res = await requestBuyerOtp(cleanDigits);
      const apiBuyer = res?.buyer || null;
      const isOnboarded = Boolean(
        apiBuyer &&
          apiBuyer.shipping_address?.street &&
          !/^Buyer \d{4}$/.test(apiBuyer.contact_name || '')
      );
      setMatchedBuyer(isOnboarded ? apiBuyer : null);
      setGeneratedOtp(String(res?.demoOtp || '123456'));
      setOtpDigits(['', '', '', '', '', '']);
      setResendTimer(30);
      setStep('OTP');
      setTimeout(() => otpRefs.current[0]?.focus(), 50);
    } catch (err) {
      setError(err.message || 'Could not reach server to send OTP.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePhoneSubmit = (e) => {
    e.preventDefault();
    issueOtp(phoneInput);
  };

  const handleOtpChange = (idx, value) => {
    const digit = value.replace(/\D/g, '').slice(-1);
    const next = [...otpDigits];
    next[idx] = digit;
    setOtpDigits(next);
    setError('');
    if (digit && idx < 5) {
      otpRefs.current[idx + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (idx, e) => {
    if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
      otpRefs.current[idx - 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length === 6) {
      setOtpDigits(pasted.split(''));
      otpRefs.current[5]?.focus();
      e.preventDefault();
    }
  };

  const fillDemoOtp = () => {
    setOtpDigits(generatedOtp.split(''));
    setError('');
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const entered = otpDigits.join('');
    if (entered.length !== 6) {
      setError('Enter the complete 6-digit OTP.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      const res = await verifyBuyerOtp(phoneInput, entered);
      const verifiedBuyer = res?.buyer;
      const hasProfile =
        matchedBuyer ||
        Boolean(
          verifiedBuyer?.shipping_address?.street &&
            !/^Buyer \d{4}$/.test(verifiedBuyer?.contact_name || '')
        );

      if (hasProfile && verifiedBuyer) {
        onLoginSuccess(verifiedBuyer, false, res?.token || null);
      } else {
        setStep('ONBOARD');
      }
    } catch (err) {
      setError(err.message || 'Invalid OTP. Please check the demo OTP (123456) and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOnboardSubmit = async (e) => {
    e.preventDefault();
    if (!contactName.trim() || !street.trim() || !pincode.trim()) {
      setError('Please complete your contact name, street address, and pincode.');
      return;
    }
    const cityObj = CITY_COORDINATES[selectedCityIndex];
    const shippingAddress = {
      street: street.trim(),
      city: cityObj.city,
      district: cityObj.district,
      state: cityObj.state,
      pincode: pincode.trim(),
      lat: cityObj.lat,
      lng: cityObj.lng,
    };
    const billingAddress =
      hasSeparateBilling && billingStreet.trim()
        ? {
            street: billingStreet.trim(),
            city: cityObj.city,
            district: cityObj.district,
            state: cityObj.state,
            pincode: pincode.trim(),
          }
        : null;

    setIsSubmitting(true);
    setError('');
    try {
      const res = await updateBuyerProfile({
        contact_name: contactName.trim(),
        shipping_address: shippingAddress,
        billing_address: billingAddress,
      });
      onLoginSuccess(res.buyer, true);
    } catch (err) {
      setError(err.message || 'Could not save buyer profile.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-earth-50 flex flex-col lg:flex-row">
      {/* Left Brand & Value Column */}
      <div className="lg:w-5/12 bg-forest-900 text-earth-50 p-8 lg:p-12 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-forest-800/60 blur-2xl pointer-events-none" />
        <div className="absolute -left-16 bottom-12 w-64 h-64 rounded-full bg-saffron-600/15 blur-2xl pointer-events-none" />

        <div className="relative z-10">
          <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-forest-800 border border-forest-700 text-xs font-medium tracking-wide text-earth-100 mb-8">
            <Sparkles className="w-3.5 h-3.5 text-saffron-400" />
            SakhiSetu Buyer Portal • v2 Schema
          </div>

          <h1 className="font-display text-3xl lg:text-4xl font-semibold leading-tight text-white">
            Direct, AI-Matched Bulk Sourcing from Women’s Self-Help Groups.
          </h1>
          <p className="mt-4 text-forest-200 text-sm lg:text-base leading-relaxed max-w-md">
            Sign in with just your phone number and OTP. No rigid buyer-type forms — our AI Order Intelligence classifies every order dynamically across location, quality, cost, deadline, and scale.
          </p>
        </div>

        <div className="relative z-10 mt-10 space-y-4">
          <div className="rounded-xl bg-forest-800/70 border border-forest-700/80 p-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-saffron-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-white">Lean OTP Account & Per-Order Intent</p>
                <p className="text-xs text-forest-200 mt-1">
                  Only contact name, verified phone, and shipping coordinates are stored on your buyer profile. Every order gets its own AI matching model.
                </p>
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-forest-800/70 border border-forest-700/80 p-4">
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-saffron-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-white">PostGIS Spatial Filtering + Tweak Bar</p>
                <p className="text-xs text-forest-200 mt-1">
                  Transparent km distance, transit days, explainable match reasons, and instant weight overrides if you ever want to tune the ranking.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Auth Card */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md mb-4 flex items-center justify-between gap-2 text-xs">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-earth-200 text-slate-600 hover:text-slate-900 hover:border-earth-300 font-medium transition"
          >
            <Home className="w-3.5 h-3.5 text-forest-700" />
            Home
          </Link>
          <Link
            to="/auth"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-earth-200 text-slate-600 hover:text-slate-900 hover:border-earth-300 font-medium transition"
          >
            Switch Portal
          </Link>
        </div>
        <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-earth-200 p-7 sm:p-8">
          {step === 'PHONE' && (
            <form onSubmit={handlePhoneSubmit} className="space-y-6">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-forest-700">
                  Step 1 of 2 • Mobile Verification
                </span>
                <h2 className="font-display text-2xl font-semibold text-slate-900 mt-1">
                  Buyer Login via OTP
                </h2>
                <p className="text-sm text-slate-600 mt-1.5">
                  Enter your mobile number to receive a 6-digit verification code.
                </p>
              </div>

              <div>
                <label htmlFor="buyer-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mobile Number
                </label>
                <div className="flex items-center rounded-xl border border-earth-300 bg-earth-50/40 focus-within:border-forest-600 focus-within:ring-2 focus-within:ring-forest-600/15 transition">
                  <span className="px-3.5 py-3 text-sm font-semibold text-slate-600 border-r border-earth-200 flex items-center gap-1.5">
                    <Phone className="w-4 h-4 text-forest-700" />
                    +91
                  </span>
                  <input
                    id="buyer-phone"
                    type="tel"
                    inputMode="numeric"
                    maxLength={12}
                    value={formatPhoneDisplay(phoneInput)}
                    onChange={(e) => {
                      setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10));
                      setError('');
                    }}
                    placeholder="98640 11223"
                    className="w-full px-3.5 py-3 bg-transparent text-base font-medium text-slate-900 focus:outline-none tabular-nums"
                  />
                </div>
              </div>

              {/* Quick Demo Accounts */}
              <div className="rounded-xl bg-earth-50 border border-earth-200 p-3.5 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-earth-700">
                  Quick-Fill Demo Buyers (or type any new 10-digit number)
                </p>
                <div className="flex flex-wrap gap-2">
                  {buyers.map((b) => {
                    const tenDigits = b.phone.replace('+91', '');
                    const isSelected = phoneInput === tenDigits;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setPhoneInput(tenDigits);
                          setError('');
                        }}
                        className={`text-left px-3 py-1.5 rounded-lg border text-xs transition ${
                          isSelected
                            ? 'bg-forest-700 text-white border-forest-700'
                            : 'bg-white text-slate-700 border-earth-200 hover:border-forest-500'
                        }`}
                      >
                        <div className="font-semibold">{b.contact_name}</div>
                        <div className={`text-[11px] ${isSelected ? 'text-forest-100' : 'text-slate-500'}`}>
                          {b.shipping_address.city} • {b.kyc_status}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 px-4 rounded-xl bg-forest-700 hover:bg-forest-800 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-sm"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {isSubmitting ? 'Requesting OTP...' : 'Send 6-Digit OTP'}
                {!isSubmitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          )}

          {step === 'OTP' && (
            <form onSubmit={handleVerifyOtp} className="space-y-5">
              <div>
                <button
                  type="button"
                  onClick={() => setStep('PHONE')}
                  className="text-xs font-semibold text-forest-700 hover:underline mb-2 inline-block"
                >
                  ← Change number
                </button>
                <h2 className="font-display text-2xl font-semibold text-slate-900">
                  Verify OTP
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Sent to <span className="font-semibold text-slate-900 tabular-nums">+91 {formatPhoneDisplay(phoneInput)}</span>
                  {matchedBuyer ? (
                    <span className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-forest-700 bg-forest-50 px-2 py-0.5 rounded-full">
                      <UserCheck className="w-3 h-3" /> {matchedBuyer.contact_name}
                    </span>
                  ) : (
                    <span className="ml-2 inline-flex items-center text-xs font-medium text-saffron-700 bg-saffron-50 px-2 py-0.5 rounded-full">
                      New Buyer
                    </span>
                  )}
                </p>
              </div>

              {/* Simulated SMS Toast Banner */}
              <div className="rounded-xl bg-saffron-50 border border-saffron-200 p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-saffron-800">
                    Demo SMS OTP Ready
                  </p>
                  <p className="text-sm text-saffron-900 mt-0.5">
                    Your SakhiSetu OTP is{' '}
                    <span className="font-mono font-bold text-base tracking-widest">{generatedOtp || '123456'}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fillDemoOtp}
                  className="px-3 py-1.5 rounded-lg bg-white border border-saffron-300 text-xs font-semibold text-saffron-800 hover:bg-saffron-100 shrink-0"
                >
                  Auto-fill
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Enter 6-Digit Code
                </label>
                <div className="grid grid-cols-6 gap-2" onPaste={handleOtpPaste}>
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      className="h-12 text-center font-mono text-lg font-bold rounded-xl border border-earth-300 bg-earth-50/40 focus:border-forest-600 focus:ring-2 focus:ring-forest-600/15 focus:outline-none"
                    />
                  ))}
                </div>
              </div>

              {error && (
                <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 px-4 rounded-xl bg-forest-700 hover:bg-forest-800 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-sm"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                {isSubmitting
                  ? 'Verifying OTP...'
                  : matchedBuyer
                    ? 'Verify & Enter Buyer Portal'
                    : 'Verify & Complete Delivery Profile'}
              </button>

              <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                <span>Didn’t receive the code?</span>
                {resendTimer > 0 ? (
                  <span className="tabular-nums">Resend in {resendTimer}s</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => issueOtp(phoneInput)}
                    className="inline-flex items-center gap-1 font-semibold text-forest-700 hover:underline"
                  >
                    <RefreshCw className="w-3 h-3" /> Resend OTP
                  </button>
                )}
              </div>
            </form>
          )}

          {step === 'ONBOARD' && (
            <form onSubmit={handleOnboardSubmit} className="space-y-4">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-forest-700">
                  Step 2 of 2 • Lean Buyer Profile
                </span>
                <h2 className="font-display text-2xl font-semibold text-slate-900 mt-1">
                  Set Delivery Address
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Used for PostGIS distance calculation and SHG matching. No company GSTIN or buyer-type required upfront.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contact Name *
                </label>
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="e.g., Priya Kulkarni"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-earth-300 text-sm focus:border-forest-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    City / Delivery Hub *
                  </label>
                  <select
                    value={selectedCityIndex}
                    onChange={(e) => {
                      const idx = Number(e.target.value);
                      setSelectedCityIndex(idx);
                      setPincode(CITY_COORDINATES[idx].pincode);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-earth-300 text-sm bg-white focus:border-forest-600 focus:outline-none"
                  >
                    {CITY_COORDINATES.map((c, idx) => (
                      <option key={c.city} value={idx}>
                        {c.city} ({c.state})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pincode *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-earth-300 text-sm tabular-nums focus:border-forest-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Street / Warehouse Address *
                </label>
                <input
                  type="text"
                  required
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  placeholder="Building, street, industrial estate"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-earth-300 text-sm focus:border-forest-600 focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={hasSeparateBilling}
                  onChange={(e) => setHasSeparateBilling(e.target.checked)}
                  className="rounded border-earth-300 text-forest-700"
                />
                Add optional separate billing address
              </label>

              {hasSeparateBilling && (
                <div>
                  <input
                    type="text"
                    value={billingStreet}
                    onChange={(e) => setBillingStreet(e.target.value)}
                    placeholder="Billing street address"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-earth-300 text-sm focus:border-forest-600 focus:outline-none"
                  />
                </div>
              )}

              {error && (
                <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 px-4 rounded-xl bg-forest-700 hover:bg-forest-800 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {isSubmitting ? 'Saving Profile...' : 'Save Lean Profile & Continue'}
                {!isSubmitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

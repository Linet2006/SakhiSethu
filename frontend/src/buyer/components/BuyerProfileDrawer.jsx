import { useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  Phone,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';

function normalizeAddress(addr) {
  return {
    street: addr?.street || '',
    city: addr?.city || '',
    district: addr?.district || '',
    state: addr?.state || '',
    pincode: addr?.pincode || '',
  };
}

export default function BuyerProfileDrawer({
  isOpen,
  onClose,
  buyer,
  onSaveProfile,
  onVerifyKyc,
  onResetDemo,
}) {
  if (!isOpen || !buyer) return null;

  const formKey = `${buyer.id || 'buyer'}-${buyer.updated_at || ''}-${buyer.kyc_status || ''}`;
  return (
    <BuyerProfileDrawerForm
      key={formKey}
      buyer={buyer}
      onClose={onClose}
      onSaveProfile={onSaveProfile}
      onVerifyKyc={onVerifyKyc}
      onResetDemo={onResetDemo}
    />
  );
}

function BuyerProfileDrawerForm({
  buyer,
  onClose,
  onSaveProfile,
  onVerifyKyc,
  onResetDemo,
}) {
  const initialShipping = normalizeAddress(buyer.shipping_address);
  const hasCustomBilling = Boolean(buyer.billing_address);
  const [contactName, setContactName] = useState(buyer.contact_name || '');
  const [shippingAddress, setShippingAddress] = useState(initialShipping);
  const [sameAsShipping, setSameAsShipping] = useState(!hasCustomBilling);
  const [billingAddress, setBillingAddress] = useState(
    hasCustomBilling ? normalizeAddress(buyer.billing_address) : initialShipping
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const isVerified = buyer.kyc_status === 'VERIFIED';

  const handleToggleSameAsShipping = (checked) => {
    setSameAsShipping(checked);
    if (!checked && !billingAddress.street && !billingAddress.city) {
      setBillingAddress({ ...shippingAddress });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!contactName.trim()) return;
    setSaveError('');
    setIsSaving(true);
    try {
      const updatedBuyer = {
        ...buyer,
        contact_name: contactName.trim(),
        shipping_address: normalizeAddress(shippingAddress),
        billing_address: sameAsShipping ? null : normalizeAddress(billingAddress),
      };
      await onSaveProfile(updatedBuyer);
      setSavedNotice(true);
    } catch (err) {
      setSaveError(err.message || 'Failed to save buyer profile.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-sm print:hidden">
      <div className="w-full max-w-md bg-white h-full shadow-2xl border-l border-earth-200 flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-forest-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-forest-800 border border-forest-700 flex items-center justify-center">
              <User className="w-4 h-4 text-saffron-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">Buyer Profile &amp; Addresses</h2>
              <p className="text-[11px] text-forest-200">Schema v2 Table 1 (buyers)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-forest-200 hover:text-white hover:bg-forest-800 transition"
            aria-label="Close buyer profile drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* KYC Status Card */}
          <div
            className={`rounded-xl border p-4 ${
              isVerified ? 'bg-forest-50 border-forest-200' : 'bg-amber-50 border-amber-200'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                {isVerified ? (
                  <ShieldCheck className="w-5 h-5 text-forest-700 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-earth-900">
                      KYC Status
                    </p>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                        isVerified
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-amber-100 text-amber-800 border-amber-300'
                      }`}
                    >
                      {buyer.kyc_status}
                    </span>
                  </div>
                  <p className="text-xs text-earth-600 mt-1">
                    {isVerified
                      ? 'Verified for pre-escrow sample dispatch and RBI-partner escrow locking.'
                      : 'Drafting and AI SHG matching are unlocked. Complete KYC to fund escrow.'}
                  </p>
                </div>
              </div>
            </div>
            {!isVerified && (
              <button
                type="button"
                onClick={onVerifyKyc}
                className="mt-3 w-full px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition"
              >
                Complete KYC Verification (Demo)
              </button>
            )}
          </div>

          {/* Read-only phone + Editable contact name */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-earth-700 mb-1">
                Verified Mobile Number (phone)
              </label>
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-earth-200 bg-earth-50 text-xs text-earth-700">
                <Phone className="w-3.5 h-3.5 text-forest-700 shrink-0" />
                <span className="font-mono font-semibold">{buyer.phone}</span>
                <span className="ml-auto text-[10px] font-medium text-forest-700 bg-forest-100 px-2 py-0.5 rounded-full">
                  OTP Verified
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="profile-contact-name" className="block text-xs font-semibold text-earth-700 mb-1">
                Contact Name (contact_name)
              </label>
              <input
                id="profile-contact-name"
                type="text"
                required
                value={contactName}
                onChange={(e) => {
                  setContactName(e.target.value);
                  setSavedNotice(false);
                }}
                className="w-full px-3 py-2 text-xs rounded-lg border border-earth-200 focus:border-forest-600 focus:outline-none"
                placeholder="Buyer contact person name"
              />
            </div>
          </div>

          {/* Shipping Address */}
          <div className="pt-2 border-t border-earth-100 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-earth-800">
              <MapPin className="w-3.5 h-3.5 text-forest-700" />
              <span>Shipping Address</span>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-earth-600 mb-1">Street / Hub</label>
              <input
                type="text"
                value={shippingAddress.street}
                onChange={(e) => {
                  setShippingAddress({ ...shippingAddress, street: e.target.value });
                  setSavedNotice(false);
                }}
                className="w-full px-3 py-2 text-xs rounded-lg border border-earth-200 focus:border-forest-600 focus:outline-none"
                placeholder="Street, industrial estate, or warehouse"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-earth-600 mb-1">City</label>
                <input
                  type="text"
                  value={shippingAddress.city}
                  onChange={(e) => {
                    setShippingAddress({ ...shippingAddress, city: e.target.value });
                    setSavedNotice(false);
                  }}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-earth-200 focus:border-forest-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-earth-600 mb-1">District</label>
                <input
                  type="text"
                  value={shippingAddress.district}
                  onChange={(e) => {
                    setShippingAddress({ ...shippingAddress, district: e.target.value });
                    setSavedNotice(false);
                  }}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-earth-200 focus:border-forest-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-earth-600 mb-1">State</label>
                <input
                  type="text"
                  value={shippingAddress.state}
                  onChange={(e) => {
                    setShippingAddress({ ...shippingAddress, state: e.target.value });
                    setSavedNotice(false);
                  }}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-earth-200 focus:border-forest-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-earth-600 mb-1">Pincode</label>
                <input
                  type="text"
                  value={shippingAddress.pincode}
                  onChange={(e) => {
                    setShippingAddress({ ...shippingAddress, pincode: e.target.value });
                    setSavedNotice(false);
                  }}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-earth-200 focus:border-forest-600 focus:outline-none font-mono"
                />
              </div>
            </div>
          </div>

          {/* Billing Address */}
          <div className="pt-2 border-t border-earth-100 space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-medium text-earth-800 cursor-pointer">
              <input
                type="checkbox"
                checked={sameAsShipping}
                onChange={(e) => {
                  handleToggleSameAsShipping(e.target.checked);
                  setSavedNotice(false);
                }}
                className="rounded border-earth-300 text-forest-700 focus:ring-forest-600"
              />
              <span>Same as shipping address (billing_address: null)</span>
            </label>

            {!sameAsShipping && (
              <div className="space-y-2.5 pl-2 border-l-2 border-earth-200">
                <div>
                  <label className="block text-[11px] font-medium text-earth-600 mb-1">
                    Billing Street / Registered Office
                  </label>
                  <input
                    type="text"
                    value={billingAddress.street}
                    onChange={(e) => {
                      setBillingAddress({ ...billingAddress, street: e.target.value });
                      setSavedNotice(false);
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-earth-200 focus:border-forest-600 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-earth-600 mb-1">City</label>
                    <input
                      type="text"
                      value={billingAddress.city}
                      onChange={(e) => {
                        setBillingAddress({ ...billingAddress, city: e.target.value });
                        setSavedNotice(false);
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-earth-200 focus:border-forest-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-earth-600 mb-1">District</label>
                    <input
                      type="text"
                      value={billingAddress.district}
                      onChange={(e) => {
                        setBillingAddress({ ...billingAddress, district: e.target.value });
                        setSavedNotice(false);
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-earth-200 focus:border-forest-600 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-earth-600 mb-1">State</label>
                    <input
                      type="text"
                      value={billingAddress.state}
                      onChange={(e) => {
                        setBillingAddress({ ...billingAddress, state: e.target.value });
                        setSavedNotice(false);
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-earth-200 focus:border-forest-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-earth-600 mb-1">Pincode</label>
                    <input
                      type="text"
                      value={billingAddress.pincode}
                      onChange={(e) => {
                        setBillingAddress({ ...billingAddress, pincode: e.target.value });
                        setSavedNotice(false);
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-earth-200 focus:border-forest-600 focus:outline-none font-mono"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {saveError && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {saveError}
            </div>
          )}

          {savedNotice && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Buyer profile &amp; Supabase record updated.</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="w-full px-4 py-2.5 rounded-xl bg-forest-800 hover:bg-forest-900 disabled:opacity-60 text-white text-xs font-semibold transition"
          >
            {isSaving ? 'Saving Profile...' : 'Save Profile & Addresses'}
          </button>
        </form>

        {/* Footer with Reset Demo */}
        <div className="px-5 py-3.5 border-t border-earth-200 bg-earth-50 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-earth-500">
            Session saved automatically in browser storage
          </span>
          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold transition shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Demo</span>
          </button>
        </div>
      </div>
    </div>
  );
}

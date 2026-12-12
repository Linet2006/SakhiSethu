import { KAMRUP_SHG_PROFILES } from './kamrupShgProfiles.js';

export function formatShgDisplayName(rawName) {
  if (!rawName) return '';
  return String(rawName)
    .trim()
    .replace(/^(?:Mr\/Ms|M\/S)\s+/i, '')
    .replace(/\bShg\b/gi, 'SHG')
    .replace(/\bClf\b/gi, 'CLF')
    .replace(/\bVo\b/gi, 'VO')
    .replace(/\bAsg\b/gi, 'ASG')
    .replace(/\bAsrlm\b/gi, 'ASRLM');
}

export const CITY_COORDINATES = [
  { city: 'Guwahati', district: 'Kamrup', state: 'Assam', pincode: '781001', lat: 26.1445, lng: 91.7362 },
  { city: 'Shillong', district: 'East Khasi Hills', state: 'Meghalaya', pincode: '793001', lat: 25.5788, lng: 91.8933 },
  { city: 'Jorhat', district: 'Jorhat', state: 'Assam', pincode: '785001', lat: 26.7509, lng: 94.2037 },
  { city: 'Siliguri', district: 'Darjeeling', state: 'West Bengal', pincode: '734001', lat: 26.7271, lng: 88.3953 },
  { city: 'Kolkata', district: 'Kolkata', state: 'West Bengal', pincode: '700001', lat: 22.5726, lng: 88.3639 },
  { city: 'Mumbai', district: 'Mumbai Suburban', state: 'Maharashtra', pincode: '400001', lat: 19.076, lng: 72.8777 },
  { city: 'Pune', district: 'Pune', state: 'Maharashtra', pincode: '411001', lat: 18.5204, lng: 73.8567 },
  { city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka', pincode: '560001', lat: 12.9716, lng: 77.5946 },
  { city: 'Hyderabad', district: 'Hyderabad', state: 'Telangana', pincode: '500001', lat: 17.385, lng: 78.4867 },
  { city: 'Chennai', district: 'Chennai', state: 'Tamil Nadu', pincode: '600001', lat: 13.0827, lng: 80.2707 },
  { city: 'Jaipur', district: 'Jaipur', state: 'Rajasthan', pincode: '302001', lat: 26.9124, lng: 75.7873 },
  { city: 'Delhi', district: 'New Delhi', state: 'Delhi', pincode: '110001', lat: 28.6139, lng: 77.209 },
  { city: 'Ahmedabad', district: 'Ahmedabad', state: 'Gujarat', pincode: '380001', lat: 23.0225, lng: 72.5714 },
  { city: 'Lucknow', district: 'Lucknow', state: 'Uttar Pradesh', pincode: '226001', lat: 26.8467, lng: 80.9462 },
  { city: 'Surat', district: 'Surat', state: 'Gujarat', pincode: '395003', lat: 21.1702, lng: 72.8311 },
  { city: 'Varanasi', district: 'Varanasi', state: 'Uttar Pradesh', pincode: '221001', lat: 25.3176, lng: 82.9739 },
  { city: 'Coimbatore', district: 'Coimbatore', state: 'Tamil Nadu', pincode: '641001', lat: 11.0168, lng: 76.9558 },
  { city: 'Kochi', district: 'Ernakulam', state: 'Kerala', pincode: '682001', lat: 9.9312, lng: 76.2673 },
  { city: 'Bhubaneswar', district: 'Khordha', state: 'Odisha', pincode: '751001', lat: 20.2961, lng: 85.8245 },
  { city: 'Indore', district: 'Indore', state: 'Madhya Pradesh', pincode: '452001', lat: 22.7196, lng: 75.8577 },
];

export const INITIAL_BUYERS = [
  {
    id: 'b1000000-0000-4000-8000-000000000003',
    contact_name: 'Ananya Borah',
    phone: '+919864011223',
    shipping_address: {
      street: '28 GS Road, Dispur',
      city: 'Guwahati',
      district: 'Kamrup',
      state: 'Assam',
      pincode: '781006',
      lat: 26.1445,
      lng: 91.7362,
    },
    billing_address: null,
    kyc_status: 'VERIFIED',
    created_at: '2026-10-08T10:15:00Z',
    updated_at: '2026-12-01T09:00:00Z',
  },
  {
    id: 'b1000000-0000-4000-8000-000000000001',
    contact_name: 'Meera Deshmukh',
    phone: '+919820144510',
    shipping_address: {
      street: '14 Lotus Chambers, Lower Parel',
      city: 'Mumbai',
      district: 'Mumbai Suburban',
      state: 'Maharashtra',
      pincode: '400013',
      lat: 19.076,
      lng: 72.8777,
    },
    billing_address: null,
    kyc_status: 'VERIFIED',
    created_at: '2026-09-12T09:30:00Z',
    updated_at: '2026-11-18T11:15:00Z',
  },
  {
    id: 'b1000000-0000-4000-8000-000000000002',
    contact_name: 'Aarav Rathore',
    phone: '+919811077234',
    shipping_address: {
      street: '42 Johari Bazaar Road',
      city: 'Jaipur',
      district: 'Jaipur',
      state: 'Rajasthan',
      pincode: '302003',
      lat: 26.9124,
      lng: 75.7873,
    },
    billing_address: {
      street: '42 Johari Bazaar Road',
      city: 'Jaipur',
      district: 'Jaipur',
      state: 'Rajasthan',
      pincode: '302003',
    },
    kyc_status: 'PENDING',
    created_at: '2026-11-04T14:20:00Z',
    updated_at: '2026-11-04T14:20:00Z',
  },
];

// Active Buyer Portal pool: 60 sanitized DAY-NRLM Kamrup SHG profiles
// Normalized display names (SHG, CLF, VO, ASG) while preserving nrlm_shg_code intact
export const SHG_MATCHING_PROFILES = KAMRUP_SHG_PROFILES.map((shg) => {
  const cleanClf = formatShgDisplayName(shg.cluster_federation_name || shg.federation_name || 'Assam NRLM Cluster');
  return {
    ...shg,
    shg_name: formatShgDisplayName(shg.shg_name),
    vo_name: formatShgDisplayName(shg.vo_name),
    cluster_federation_name: cleanClf,
    federation_name: cleanClf,
  };
});

export { KAMRUP_SHG_PROFILES };

export const ORDER_TEMPLATES = [
  {
    label: 'Perishable Local Food (Guwahati)',
    title: 'Assam Millet Pitha & Roasted Snack Corporate Hampers',
    category: 'FOOD',
    quantity: 800,
    daysFromNow: 12,
    sample_required: true,
    target_max_unit_price: 150,
    deliveryCity: 'Guwahati',
    description:
      'Fresh batch roasted millet snacks and Assam pitha mix with FSSAI batch code, 45-day shelf life, moisture-barrier pouch.',
  },
  {
    label: 'High-Volume Garments (Mumbai)',
    title: 'Bulk Cotton School Uniforms (1,800 Units)',
    category: 'GARMENTS',
    quantity: 1800,
    daysFromNow: 30,
    sample_required: true,
    target_max_unit_price: 230,
    deliveryCity: 'Mumbai',
    description:
      'Double-stitched seams, 180 GSM breathable cotton tailoring, size-sorted bundles of 25 units.',
  },
  {
    label: 'Artisanal Heritage Crafts (Guwahati)',
    title: 'Hajo Brass, Terracotta & Bamboo Festive Gift Boxes',
    category: 'HANDICRAFTS',
    quantity: 600,
    daysFromNow: 25,
    sample_required: true,
    target_max_unit_price: '',
    deliveryCity: 'Guwahati',
    description:
      'Artisanal heritage finish with Craftmark or GI-certified provenance tag, 3-ply corrugated dividers + honeycomb wrap.',
  },
];

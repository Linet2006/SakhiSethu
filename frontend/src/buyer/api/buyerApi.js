/**
 * Live Buyer API & Server-Sent Events (SSE) client for SakhiSetu.
 * Targets the Express + Supabase PostgreSQL + Supabase Storage backend (/api/buyer/* & /api/sync/*).
 */

export const BUYER_TOKEN_KEY = 'sakhisetu_buyer_token';

const BUYER_SSE_EVENTS = [
  'CONNECTED',
  'ORDER_CREATED',
  'QUOTE_SUBMITTED',
  'QUOTE_ACCEPTED',
  'QUOTE_REJECTED',
  'SAMPLE_SUBMITTED',
  'SAMPLE_REVIEWED',
  'ESCROW_FUNDED',
  'ORDER_DISPATCHED',
  'DELIVERY_CONFIRMED',
];

export function getBuyerApiOrigin() {
  const raw = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
  return raw.replace(/\/+$/, '').replace(/\/api$/, '');
}

export function getBuyerToken() {
  if (typeof window === 'undefined') return null;
  try {
    const direct = window.localStorage.getItem(BUYER_TOKEN_KEY);
    if (direct) return direct;
    const rawUser = window.localStorage.getItem('sakhisetu_user');
    const parsedUser = rawUser ? JSON.parse(rawUser) : null;
    if (parsedUser?.role === 'buyer') {
      return window.localStorage.getItem('sakhisetu_token');
    }
    return null;
  } catch {
    return null;
  }
}

export function setBuyerToken(token) {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(BUYER_TOKEN_KEY, token);
      window.localStorage.setItem('sakhisetu_token', token);
    } else {
      window.localStorage.removeItem(BUYER_TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export function clearBuyerToken() {
  setBuyerToken(null);
  if (typeof window === 'undefined') return;
  try {
    const rawUser = window.localStorage.getItem('sakhisetu_user');
    const parsedUser = rawUser ? JSON.parse(rawUser) : null;
    if (parsedUser?.role === 'buyer') {
      window.localStorage.removeItem('sakhisetu_token');
      window.localStorage.removeItem('sakhisetu_user');
    }
  } catch {
    // Ignore
  }
}

async function buyerRequest(path, options = {}) {
  const url = `${getBuyerApiOrigin()}${path}`;
  const token = options.token ?? getBuyerToken();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body
      ? isFormData
        ? options.body
        : typeof options.body === 'string'
          ? options.body
          : JSON.stringify(options.body)
      : undefined,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => ({}))
    : { raw: await response.text().catch(() => '') };

  if (!response.ok) {
    const err = new Error(data.error || data.message || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export function requestBuyerOtp(phone) {
  return buyerRequest('/api/buyer/auth/request-otp', {
    method: 'POST',
    body: { phone },
    token: null,
  });
}

export async function verifyBuyerOtp(phone, otp) {
  const result = await buyerRequest('/api/buyer/auth/verify-otp', {
    method: 'POST',
    body: { phone, otp },
    token: null,
  });
  if (result?.token) {
    setBuyerToken(result.token);
    if (typeof window !== 'undefined' && result?.buyer) {
      try {
        window.localStorage.setItem(
          'sakhisetu_user',
          JSON.stringify({
            id: result.buyer.user_id || result.buyer.id,
            buyerId: result.buyer.id,
            role: 'buyer',
            name: result.buyer.contact_name,
          })
        );
      } catch {
        // Ignore storage errors
      }
    }
  }
  return result;
}

export function getBuyerProfile() {
  return buyerRequest('/api/buyer/me');
}

export function updateBuyerProfile(payload) {
  return buyerRequest('/api/buyer/profile', {
    method: 'PATCH',
    body: payload,
  });
}

export function uploadBuyerMedia(file) {
  const formData = new FormData();
  formData.append('file', file);
  return buyerRequest('/api/buyer/uploads', {
    method: 'POST',
    body: formData,
  });
}

export function fetchLiveShgs() {
  return buyerRequest('/api/buyer/shgs');
}

export function matchLiveShgs(payload) {
  return buyerRequest('/api/buyer/match', {
    method: 'POST',
    body: payload,
  });
}

export function createBuyerOrder(payload) {
  return buyerRequest('/api/buyer/orders', {
    method: 'POST',
    body: payload,
  });
}

export function fetchBuyerOrders() {
  return buyerRequest('/api/buyer/orders');
}

export function acceptBuyerQuote(orderId, quoteId) {
  return buyerRequest(`/api/buyer/orders/${encodeURIComponent(orderId)}/quotes/${encodeURIComponent(quoteId)}/accept`, {
    method: 'POST',
  });
}

export function rejectBuyerQuote(orderId, quoteId) {
  return buyerRequest(`/api/buyer/orders/${encodeURIComponent(orderId)}/quotes/${encodeURIComponent(quoteId)}/reject`, {
    method: 'POST',
  });
}

export function reviewBuyerSample(orderId, sampleId, { decision, feedback }) {
  return buyerRequest(`/api/buyer/orders/${encodeURIComponent(orderId)}/samples/${encodeURIComponent(sampleId)}/review`, {
    method: 'POST',
    body: { decision, feedback },
  });
}

export function fundBuyerEscrow(orderId, { idempotencyKey, paymentMethod }) {
  return buyerRequest(`/api/buyer/orders/${encodeURIComponent(orderId)}/escrow/fund`, {
    method: 'POST',
    body: { idempotencyKey, paymentMethod },
  });
}

export function confirmBuyerDelivery(orderId, { signoffStatus, acceptedUnits, file, signedSlipUrl, notes }) {
  const decision = signoffStatus || 'ACCEPTED';
  if (file) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('decision', decision);
    if (acceptedUnits != null && acceptedUnits !== '') {
      formData.append('accepted_units', String(acceptedUnits));
    }
    if (notes) {
      formData.append('buyer_remarks', notes);
    }
    if (signedSlipUrl) {
      formData.append('signed_delivery_slip_url', signedSlipUrl);
    }
    return buyerRequest(`/api/buyer/orders/${encodeURIComponent(orderId)}/delivery/confirm`, {
      method: 'POST',
      body: formData,
    });
  }

  return buyerRequest(`/api/buyer/orders/${encodeURIComponent(orderId)}/delivery/confirm`, {
    method: 'POST',
    body: {
      decision,
      accepted_units: acceptedUnits != null && acceptedUnits !== '' ? Number(acceptedUnits) : undefined,
      buyer_remarks: notes || undefined,
      signed_delivery_slip_url: signedSlipUrl || undefined,
    },
  });
}

/**
 * Subscribe to real-time Buyer SSE updates using native EventSource with ?token=<jwt>.
 */
export function subscribeBuyerEvents(token, onEvent) {
  if (!token || typeof EventSource === 'undefined') {
    return () => {};
  }

  const streamUrl = `${getBuyerApiOrigin()}/api/sync/buyer/stream?token=${encodeURIComponent(token)}`;
  const source = new EventSource(streamUrl);

  const dispatchEvent = (eventType, rawData) => {
    if (typeof onEvent !== 'function') return;
    let payload;
    try {
      payload = rawData ? JSON.parse(rawData) : {};
    } catch {
      payload = { raw: rawData };
    }
    onEvent(eventType, payload);
  };

  BUYER_SSE_EVENTS.forEach((eventName) => {
    source.addEventListener(eventName, (event) => {
      dispatchEvent(eventName, event.data);
    });
  });

  source.onmessage = (event) => {
    dispatchEvent('MESSAGE', event.data);
  };

  source.onerror = () => {
    // EventSource handles exponential reconnect automatically.
  };

  return () => {
    source.close();
  };
}

const TOKEN_KEY = 'sakhisetu_token';
const USER_KEY = 'sakhisetu_user';

export function getApiOrigin() {
    const raw = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || 'http://localhost:5000';
    return raw.replace(/\/+$/, '').replace(/\/api$/, '');
}

export function getApiBaseUrl() {
    return `${getApiOrigin()}/api`;
}

export function resolveMediaUrl(url) {
    const clean = String(url || '').trim();
    if (!clean) return '';
    if (/^(https?:\/\/|data:|blob:)/i.test(clean)) return clean;
    return `${getApiOrigin()}${clean.startsWith('/') ? clean : `/${clean}`}`;
}

export function getStoredToken() {
    return localStorage.getItem(TOKEN_KEY) || localStorage.getItem('sakhisetu_buyer_token');
}

export function getStoredUser() {
    try {
        const raw = localStorage.getItem(USER_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

export function setStoredAuth(token, user) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('sakhisetu-auth-changed'));
    }
}

export function clearStoredAuth() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem('sakhisetu_buyer_token');
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('sakhisetu-auth-changed'));
    }
}

export async function apiRequest(path, options = {}) {
    const url = `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
    const token = getStoredToken();
    const isFormData = options.body instanceof FormData;

    const headers = {
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...(options.headers || {}),
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(url, {
        ...options,
        headers,
        body:
            options.body && !isFormData && typeof options.body !== 'string'
                ? JSON.stringify(options.body)
                : options.body,
    });

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/csv')) {
        if (!response.ok) {
            throw new Error('Export failed.');
        }
        return response.text();
    }

    const data = contentType.includes('application/json') ? await response.json() : null;
    if (!response.ok) {
        throw new Error(data?.error || `Request failed with status ${response.status}`);
    }
    return data;
}

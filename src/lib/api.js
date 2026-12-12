// Centralized API client for MAFTH
// Handles credentials: 'include', Bearer accessToken, single in-flight 401 refresh, and normalized errors.

let accessToken = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('mafth_at') : null;
let refreshPromise = null;
let onUnauthorized = null;

export function setAccessToken(token) {
  accessToken = token || null;
  if (typeof sessionStorage !== 'undefined') {
    if (token) sessionStorage.setItem('mafth_at', token);
    else sessionStorage.removeItem('mafth_at');
  }
}

export function getAccessToken() {
  return accessToken;
}

export function setOnUnauthorized(cb) {
  onUnauthorized = cb;
}

export class ApiError extends Error {
  constructor(status, message, code = 'API_ERROR', details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// Single-flight: every caller (app bootstrap, 401 retries, parallel requests) shares ONE refresh request.
// Refresh tokens rotate, so two parallel refreshes with the same cookie would make one of them fail and log the user out.
export async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        setAccessToken(null);
        if (onUnauthorized) onUnauthorized();
        throw new ApiError(res.status, 'Session expired', 'REFRESH_INVALID');
      }
      const data = await res.json();
      setAccessToken(data.accessToken);
      return data;
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

export async function apiFetch(path, options = {}, { retry = true } = {}) {
  const url = path.startsWith('/api') ? path : `/api${path.startsWith('/') ? '' : '/'}${path}`;
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };
  const usedToken = accessToken;
  if (accessToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (res.status === 401 && retry && !url.includes('/api/auth/login') && !url.includes('/api/auth/refresh') && !url.includes('/api/auth/register')) {
    try {
      // If another request already refreshed the token while this one was in flight, just retry with the new token.
      if (!(accessToken && accessToken !== usedToken)) await refreshAccessToken();
      return apiFetch(path, options, { retry: false });
    } catch (err) {
      throw err;
    }
  }

  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  } else {
    data = await res.text().catch(() => null);
  }

  if (!res.ok) {
    const msg = (data && (data.error || data.message)) || res.statusText || 'Request failed';
    const code = (data && data.code) || 'API_ERROR';
    throw new ApiError(res.status, msg, code, data);
  }

  return data;
}

export const api = {
  get: (path, opts) => apiFetch(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => apiFetch(path, { ...opts, method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body ?? {}) }),
  patch: (path, body, opts) => apiFetch(path, { ...opts, method: 'PATCH', body: JSON.stringify(body ?? {}) }),
  put: (path, body, opts) => apiFetch(path, { ...opts, method: 'PUT', body: JSON.stringify(body ?? {}) }),
  delete: (path, opts) => apiFetch(path, { ...opts, method: 'DELETE' }),
};

export function normalizeStatus(status) {
  if (!status) return '';
  const map = {
    PLACED: 'Placed',
    PACKED: 'Packed',
    SHIPPED: 'Shipped',
    DELIVERED: 'Delivered',
    CANCELLED: 'Cancelled',
    RETURN_REQUESTED: 'Return Requested',
    RETURNED: 'Returned',
    PENDING: 'Pending',
    APPROVED: 'Approved',
    REJECTED: 'Rejected',
    PAID: 'Paid',
    ACTIVE: 'Active',
    SUSPENDED: 'Suspended',
    BLOCKED: 'Blocked',
    OPEN: 'Open',
    CLOSED: 'Closed',
    RESOLVED: 'Resolved',
    RECEIVED: 'Received',
    REFUNDED: 'Refunded',
    FAILED: 'Failed',
  };
  const key = String(status).toUpperCase();
  if (map[key]) return map[key];
  return String(status)
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function normalizeProduct(p) {
  if (!p) return p;
  return {
    ...p,
    price: p.price ?? Math.round((p.pricePaise || 0) / 100),
    mrp: p.mrp ?? Math.round((p.mrpPaise || 0) / 100),
    vendorId: p.vendorSlug || p.vendorId,
    category: p.category || p.department?.slug || (typeof p.department === 'string' ? p.department : '') || '',
  };
}

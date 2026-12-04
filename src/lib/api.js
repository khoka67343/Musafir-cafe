// Browser side of the order API. No secrets here — only public settings,
// the customer's own order and its tracking token.

export class ApiError extends Error {
  constructor(status, message, fields) { super(message); this.status = status; this.fields = fields ?? {}; }
}

async function request(path, { method = 'GET', body, headers = {} } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'We could not reach the restaurant. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || 'Something went wrong. Please try again.', data.fields);
  return data;
}

export const fetchSettings = () => request('/api/settings');

export const placeOrder = (payload, idempotencyKey) =>
  request('/api/orders', { method: 'POST', body: payload, headers: { 'Idempotency-Key': idempotencyKey } });

export const fetchOrder = (number, token) => request(`/api/orders/${encodeURIComponent(number)}`, { headers: { 'X-Order-Token': token } });

export const retryOrderPayment = (number, token, method) =>
  request(`/api/orders/${encodeURIComponent(number)}/payments`, { method: 'POST', body: { method }, headers: { 'X-Order-Token': token } });

// ── tracking tokens kept on this device ─────────────────────────────────────
const KEY = 'musafir:orders:v1';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') ?? {}; } catch { return {}; } };

export function rememberOrder(number, token) {
  const all = read();
  all[number] = { token, savedAt: Date.now() };
  // Keep the 20 most recent.
  const keep = Object.entries(all).sort((a, b) => b[1].savedAt - a[1].savedAt).slice(0, 20);
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep))); } catch { /* storage blocked */ }
}
export const tokenFor = (number) => read()[number]?.token ?? null;
export const latestOrderNumber = () => Object.entries(read()).sort((a, b) => b[1].savedAt - a[1].savedAt)[0]?.[0] ?? null;
export const savedOrders = () => Object.entries(read()).sort((a, b) => b[1].savedAt - a[1].savedAt).map(([number, v]) => ({ number, savedAt: v.savedAt }));

// Shareable tracking link (token lives in the #fragment, which browsers never send to servers).
export const trackingLink = (number, token) => `${window.location.origin}${window.location.pathname}#order/${number}/${token}`;

export const newIdempotencyKey = () =>
  (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9-]/g, '');

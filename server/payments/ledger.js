// The ONLY place payment statuses change. Every change:
//   - happens inside a transaction together with the order's payment_status,
//   - only moves a payment out of PENDING (a verified PAID can never be undone by a
//     late/replayed callback; REFUNDED is set by staff tooling only),
//   - is written to payment_events (sanitised — no card data, PINs or credentials).
import { getDb, now, transaction, uuid } from '../db.js';
import { randomBytes } from 'node:crypto';

const SAFE_KEYS = new Set([
  'status', 'transactionStatus', 'verificationStatus', 'statusCode', 'statusMessage', 'externalCode', 'errorMessageEn',
  'trxId', 'paymentId', 'amount', 'currency', 'tran_id', 'val_id', 'bank_tran_id', 'card_type', 'risk_level',
  'reason', 'outcome', 'source', 'httpStatus',
]);

// Keep only short, non-sensitive scalar fields for the log.
export function sanitize(detail) {
  if (!detail || typeof detail !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(detail)) {
    if (SAFE_KEYS.has(k) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) out[k] = String(v).slice(0, 120);
  }
  return out;
}

export function logEvent(paymentId, type, detail) {
  getDb().prepare('INSERT INTO payment_events (payment_id, type, detail, created_at) VALUES (?, ?, ?, ?)')
    .run(paymentId, type, detail ? JSON.stringify(sanitize(detail)) : null, now());
}

export function newPaymentReference() {
  // Short, unique, gateway-safe (SSLCOMMERZ tran_id ≤ 30 chars; bKash invoice ≤ 255).
  return `MCP${Date.now().toString(36).toUpperCase()}${randomBytes(5).toString('hex').toUpperCase()}`;
}

export function insertPayment(conn, { orderId, method, provider, amount }) {
  const t = now();
  const payment = { id: uuid(), reference: newPaymentReference(), orderId, method, provider, amount };
  conn.prepare(`INSERT INTO payments (id, order_id, reference, method, provider, status, amount, currency, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'PENDING', ?, 'BDT', ?, ?)`)
    .run(payment.id, orderId, payment.reference, method, provider, amount, t, t);
  conn.prepare('INSERT INTO payment_events (payment_id, type, detail, created_at) VALUES (?, ?, ?, ?)')
    .run(payment.id, 'created', JSON.stringify({ source: provider }), t);
  return payment;
}

export const getPayment = (id) => getDb().prepare('SELECT * FROM payments WHERE id = ?').get(id);
export const getPaymentByReference = (ref) => getDb().prepare('SELECT * FROM payments WHERE reference = ?').get(String(ref ?? ''));
export const getPaymentByProviderId = (provider, pid) =>
  getDb().prepare('SELECT * FROM payments WHERE provider = ? AND provider_payment_id = ?').get(provider, String(pid ?? ''));
export const getOrderById = (id) => getDb().prepare('SELECT * FROM orders WHERE id = ?').get(id);

export function attachGatewaySession(paymentId, { providerPaymentId, redirectUrl }) {
  getDb().prepare('UPDATE payments SET provider_payment_id = ?, redirect_url = ?, updated_at = ? WHERE id = ? AND status = \'PENDING\'')
    .run(providerPaymentId ?? null, redirectUrl ?? null, now(), paymentId);
  logEvent(paymentId, 'session_created', { paymentId: providerPaymentId });
}

// Move a PENDING payment to a final status. Returns true if this call changed it.
function settle(paymentId, status, { trxId = null, reason = null, detail = null } = {}) {
  return transaction((conn) => {
    const p = conn.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId);
    if (!p || p.status !== 'PENDING') return false;
    const t = now();
    conn.prepare(`UPDATE payments SET status = ?, provider_trx_id = COALESCE(?, provider_trx_id), failure_reason = ?,
                  verified_at = CASE WHEN ? = 'PAID' THEN ? ELSE verified_at END, updated_at = ? WHERE id = ?`)
      .run(status, trxId, reason, status, t, t, paymentId);
    // The order mirrors its latest payment attempt.
    const latest = conn.prepare('SELECT id FROM payments WHERE order_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(p.order_id);
    if (latest?.id === paymentId) {
      conn.prepare('UPDATE orders SET payment_status = ?, updated_at = ? WHERE id = ?').run(status, t, p.order_id);
    }
    conn.prepare('INSERT INTO payment_events (payment_id, type, detail, created_at) VALUES (?, ?, ?, ?)')
      .run(paymentId, status.toLowerCase(), JSON.stringify(sanitize({ ...(detail ?? {}), reason, trxId })), t);
    return true;
  });
}

// PAID only after the provider itself confirmed the payment AND the amount and
// currency match what this order owes. Callers must have done that verification.
export function markPaidVerified(payment, { trxId, amount, currency, detail }) {
  if (Number(amount) !== payment.amount || String(currency).toUpperCase() !== 'BDT') {
    logEvent(payment.id, 'verification_mismatch', { amount, currency, reason: 'amount or currency does not match the order' });
    return settle(payment.id, 'FAILED', { reason: 'Payment amount did not match the order.', detail });
  }
  return settle(payment.id, 'PAID', { trxId, detail });
}
export const markFailed = (payment, reason, detail) => settle(payment.id, 'FAILED', { reason, detail });
export const markCancelled = (payment, detail) => settle(payment.id, 'CANCELLED', { reason: 'Cancelled by the customer.', detail });

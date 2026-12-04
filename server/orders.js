// Order creation, lookup, payment retry and status changes.
import { randomBytes } from 'node:crypto';
import { hashMatches, sha256, signedToken } from './secrets.js';
import { getDb, now, transaction, uuid } from './db.js';
import { getSettings } from './settings.js';
import { quoteOrder } from '../src/lib/orderPricing.js';
import { validateCheckout } from '../src/lib/checkoutValidation.js';
import { ORDER_STATUSES } from '../src/config/restaurant.js';
import { providerFor } from './payments/index.js';
import { insertPayment, logEvent, markFailed } from './payments/ledger.js';
import { ensureCatalog } from './menuStore.js';
import { markOccupied, resolveTableToken } from './tables.js';
import { audit } from './auth.js';

import { HttpError } from './errors.js';
export { HttpError };

// ── tracking tokens ───────────────────────────────────────────────────────────
// Each order gets an unguessable token (HMAC of its id). Only its sha256 is stored.
// Order pages need number + token, so order numbers alone reveal nothing.
const tokenFor = (orderId) => signedToken('order', orderId);
const tokenMatches = (order, token) => hashMatches(token, order.access_token_hash);

// ── order numbers ─────────────────────────────────────────────────────────────
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
function orderNumber() {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: '2-digit', month: '2-digit', day: '2-digit' }).format(new Date()).replaceAll('-', '');
  const bytes = randomBytes(5);
  return `MC-${d}-${[...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('')}`;
}

// Stable JSON so the same request always hashes the same.
const stable = (v) => (Array.isArray(v) ? `[${v.map(stable).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
  : JSON.stringify(v));

// ── create ────────────────────────────────────────────────────────────────────
export async function createOrder(body, idempotencyKey) {
  if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(idempotencyKey)) {
    throw new HttpError(400, 'Missing or invalid Idempotency-Key header.');
  }
  ensureCatalog();
  const settings = effectiveSettings();
  const customer = body?.customer && typeof body.customer === 'object' ? { ...body.customer } : body?.customer;

  // QR table orders: the table comes from the signed QR token, never from what was typed,
  // and such an order can only be dine-in at that table.
  let qrTable = null;
  if (body?.tableToken !== undefined && body?.tableToken !== null) {
    qrTable = resolveTableToken(body.tableToken);
    if (!qrTable) throw new HttpError(422, 'This table code is not valid any more. Please scan the QR code on your table again, or ask a member of staff.', { fields: { table: 'Table code not valid.' }, code: 'TABLE_TOKEN_INVALID' });
    if (customer?.orderType !== 'DINE_IN') throw new HttpError(422, 'An order from a table QR code is a dine-in order for that table.', { fields: { orderType: 'Table orders are dine-in.' } });
    customer.tableNumber = String(qrTable.number);
  }
  const { value: form, errors } = validateCheckout(customer, settings);
  const quote = quoteOrder(body?.items, settings, form.orderType);
  if (quote.errors.length) errors.items = quote.errors[0];
  let provider = null;
  if (form.paymentMethod) {
    provider = providerFor(form.paymentMethod);
    if (!provider) errors.paymentMethod = 'That payment method is not available right now.';
  }
  if (Object.keys(errors).length) throw new HttpError(422, 'Please check the highlighted details.', { fields: errors });

  // Hash of the trusted, cleaned request — never of client-sent prices.
  const requestHash = sha256(stable({ form, table: qrTable?.id ?? null, lines: quote.lines.map((l) => [l.configurationKey, l.quantity]) }));

  const created = transaction((conn) => {
    const existing = conn.prepare('SELECT * FROM orders WHERE idempotency_key = ?').get(idempotencyKey);
    if (existing) {
      if (existing.request_hash !== requestHash) throw new HttpError(409, 'This checkout was already submitted with different details. Please reload the page.');
      return { order: existing, duplicate: true };
    }
    const t = now();
    conn.prepare(`INSERT INTO customers (id, name, phone, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
                  ON CONFLICT(phone) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`)
      .run(uuid(), form.name, form.phone, t, t);
    const customerId = conn.prepare('SELECT id FROM customers WHERE phone = ?').get(form.phone).id;

    const id = uuid();
    let number;
    for (let i = 0; i < 5 && !number; i++) {
      const n = orderNumber();
      if (!conn.prepare('SELECT 1 FROM orders WHERE order_number = ?').get(n)) number = n;
    }
    if (!number) throw new Error('Could not allocate an order number.');

    // A typed table number is linked to that table for staff, but marked as not verified.
    const tableRow = qrTable ?? (form.orderType === 'DINE_IN'
      ? conn.prepare('SELECT * FROM restaurant_tables WHERE number = ? AND active = 1 AND archived_at IS NULL').get(Number(form.tableNumber)) ?? null
      : null);
    conn.prepare(`INSERT INTO orders (id, order_number, access_token_hash, idempotency_key, request_hash, customer_id, order_type,
        table_number, table_id, table_verified, pickup_time, delivery_address, delivery_area, instructions, subtotal, delivery_fee, vat, service_charge, total,
        currency, payment_method, payment_status, order_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BDT', ?, 'PENDING', 'RECEIVED', ?, ?)`)
      .run(id, number, sha256(tokenFor(id)), idempotencyKey, requestHash, customerId, form.orderType,
        form.tableNumber ?? null, tableRow?.id ?? null, qrTable ? 1 : 0, form.pickupTime ?? null, form.address ?? null, form.area ?? null, form.instructions ?? null,
        quote.subtotal, quote.deliveryFee, quote.vat, quote.serviceCharge, quote.total, form.paymentMethod, t, t);
    if (qrTable) markOccupied(conn, qrTable.id);

    const insItem = conn.prepare(`INSERT INTO order_items (id, order_id, position, product_id, product_name, configuration_key, unit_price, quantity, line_total)
                                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insOpt = conn.prepare(`INSERT INTO order_item_options (id, order_item_id, group_id, group_name, option_id, option_name, price)
                                 VALUES (?, ?, ?, ?, ?, ?, ?)`);
    quote.lines.forEach((l, i) => {
      const itemId = uuid();
      insItem.run(itemId, id, i, l.productId, l.productName, l.configurationKey, l.unitPrice, l.quantity, l.lineTotal);
      for (const o of l.options) insOpt.run(uuid(), itemId, o.groupId, o.groupName, o.optionId, o.optionName, o.price);
    });
    conn.prepare('INSERT INTO order_status_history (order_id, status, note, created_at) VALUES (?, \'RECEIVED\', NULL, ?)').run(id, t);
    insertPayment(conn, { orderId: id, method: form.paymentMethod, provider: provider.id, amount: quote.total });
    return { order: conn.prepare('SELECT * FROM orders WHERE id = ?').get(id), duplicate: false };
  });

  const next = created.duplicate ? resumePayment(created.order) : await startPayment(created.order, provider);
  return { order: publicOrder(created.order.id), token: tokenFor(created.order.id), duplicate: created.duplicate, next };
}

const latestPayment = (orderId) =>
  getDb().prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(orderId);

// Online methods: create the gateway session on the server and send the customer there.
async function startPayment(order, provider) {
  const payment = latestPayment(order.id);
  if (!provider.initiate) return { type: 'confirmation' };
  try {
    const { redirectUrl } = await provider.initiate({ order, payment });
    return { type: 'redirect', url: redirectUrl };
  } catch (err) {
    logEvent(payment.id, 'initiate_error', { reason: err.message });
    markFailed(payment, 'The payment could not be started.');
    return { type: 'payment_failed' };
  }
}

// A retried checkout (same Idempotency-Key) gets the same order back, and the same
// gateway page if that payment is still open — never a second charge attempt.
function resumePayment(order) {
  const p = latestPayment(order.id);
  if (p?.status === 'PENDING' && p.redirect_url) return { type: 'redirect', url: p.redirect_url };
  return { type: 'confirmation' };
}

// ── read ──────────────────────────────────────────────────────────────────────
function findOrderForCustomer(number, token) {
  if (typeof number !== 'string' || !/^MC-\d{6}-[A-Z0-9]{5}$/.test(number)) return null;
  const order = getDb().prepare('SELECT * FROM orders WHERE order_number = ?').get(number);
  return order && tokenMatches(order, token) ? order : null;
}

export function getOrderForCustomer(number, token) {
  const order = findOrderForCustomer(number, token);
  if (!order) throw new HttpError(404, 'Order not found. Check the link you were given.');
  return publicOrder(order.id);
}

const maskPhone = (p) => `${p.slice(0, 3)}••••${p.slice(-4)}`;

export function publicOrder(orderId) {
  const db = getDb();
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  const c = db.prepare('SELECT name, phone FROM customers WHERE id = ?').get(o.customer_id);
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY position').all(o.id).map((it) => ({
    productId: it.product_id,
    productName: it.product_name,
    quantity: it.quantity,
    unitPrice: it.unit_price,
    lineTotal: it.line_total,
    options: db.prepare('SELECT group_name, option_name, price FROM order_item_options WHERE order_item_id = ? ORDER BY rowid').all(it.id)
      .map((op) => ({ groupName: op.group_name, optionName: op.option_name, price: op.price })),
  }));
  const history = db.prepare('SELECT status, created_at FROM order_status_history WHERE order_id = ? ORDER BY id').all(o.id)
    .map((h) => ({ status: h.status, at: h.created_at }));
  const pay = latestPayment(o.id);
  const settings = getSettings();
  const prep = settings.prepTimeMinutes;
  const canRetryPayment = ['FAILED', 'CANCELLED'].includes(o.payment_status) && !['CANCELLED', 'COMPLETED'].includes(o.order_status);
  return {
    orderNumber: o.order_number,
    createdAt: o.created_at,
    updatedAt: o.updated_at,
    orderType: o.order_type,
    tableNumber: o.table_number,
    tableVerified: o.table_verified === 1,
    pickupTime: o.pickup_time,
    deliveryAddress: o.delivery_address,
    deliveryArea: o.delivery_area,
    instructions: o.instructions,
    customer: { name: c.name, phone: maskPhone(c.phone) },
    items,
    totals: { subtotal: o.subtotal, deliveryFee: o.delivery_fee, vat: o.vat, serviceCharge: o.service_charge, total: o.total },
    currency: o.currency,
    paymentMethod: o.payment_method,
    paymentStatus: o.payment_status,
    paymentTestMode: pay?.provider === 'test',
    paymentFailureReason: ['FAILED', 'CANCELLED'].includes(o.payment_status) ? pay?.failure_reason ?? null : null,
    canRetryPayment,
    orderStatus: o.order_status,
    statusHistory: history,
    estimatedReadyAt: Number.isFinite(prep) && prep > 0 && !['COMPLETED', 'CANCELLED'].includes(o.order_status)
      ? new Date(Date.parse(o.created_at) + prep * 60000).toISOString() : null,
    contact: settings.contact,
  };
}

// ── retry payment ─────────────────────────────────────────────────────────────
export async function retryPayment(number, token, method) {
  const order = findOrderForCustomer(number, token);
  if (!order) throw new HttpError(404, 'Order not found. Check the link you were given.');
  const settings = getSettings();
  if (!settings.payments?.[method]?.enabled) throw new HttpError(422, 'That payment method is not available.');
  const provider = providerFor(method);
  if (!provider) throw new HttpError(422, 'That payment method is not available right now.');

  const fresh = transaction((conn) => {
    const o = conn.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
    if (!['FAILED', 'CANCELLED'].includes(o.payment_status) || ['CANCELLED', 'COMPLETED'].includes(o.order_status)) {
      throw new HttpError(409, o.payment_status === 'PAID' ? 'This order is already paid.' : 'A payment for this order is already in progress.');
    }
    const t = now();
    conn.prepare('UPDATE orders SET payment_method = ?, payment_status = \'PENDING\', updated_at = ? WHERE id = ?').run(method, t, o.id);
    insertPayment(conn, { orderId: o.id, method, provider: provider.id, amount: o.total });
    return conn.prepare('SELECT * FROM orders WHERE id = ?').get(o.id);
  });
  const next = await startPayment(fresh, provider);
  return { order: publicOrder(order.id), next };
}

// ── staff actions (dashboard, kitchen and CLI) ──────────────────────────────
const FLOW = ['RECEIVED', 'CONFIRMED', 'PREPARING', 'READY', 'COMPLETED'];

// Settings as the checkout sees them: when tables exist, dine-in table numbers come from them.
export function effectiveSettings() {
  const s = getSettings();
  const numbers = getDb().prepare('SELECT number FROM restaurant_tables WHERE active = 1 AND archived_at IS NULL ORDER BY number').all().map((r) => String(r.number));
  if (numbers.length) s.orderTypes.DINE_IN.tables = numbers;
  return s;
}

// Forward-only status changes, recorded with who made them. Cancelling needs a reason.
// COMPLETED needs a settled payment, so a finished order is never left unpaid by accident.
export function setOrderStatus(number, status, note = null, actor = null) {
  if (!ORDER_STATUSES.includes(status)) throw new HttpError(400, `Unknown status ${status}.`);
  const cleanNote = typeof note === 'string' ? note.trim().replace(/\s+/g, ' ').slice(0, 200) : null;
  if (status === 'CANCELLED' && (!cleanNote || cleanNote.length < 3)) throw new HttpError(422, 'Give a reason for cancelling (at least 3 characters).', { fields: { reason: 'Required.' } });
  return transaction((conn) => {
    const o = conn.prepare('SELECT * FROM orders WHERE order_number = ?').get(number);
    if (!o) throw new HttpError(404, 'Order not found.');
    if (['COMPLETED', 'CANCELLED'].includes(o.order_status)) throw new HttpError(409, `Order is already ${o.order_status.toLowerCase()}.`);
    if (status !== 'CANCELLED' && FLOW.indexOf(status) <= FLOW.indexOf(o.order_status)) throw new HttpError(409, `Cannot move from ${o.order_status} back to ${status}.`);
    if (status === 'COMPLETED' && o.payment_status !== 'PAID') {
      throw new HttpError(409, o.payment_method === 'CASH' ? 'Record the cash payment before completing this order.' : 'This order is not paid yet, so it cannot be completed.');
    }
    const t = now();
    conn.prepare('UPDATE orders SET order_status = ?, cancel_reason = CASE WHEN ? = \'CANCELLED\' THEN ? ELSE cancel_reason END, updated_at = ? WHERE id = ?').run(status, status, cleanNote, t, o.id);
    conn.prepare('INSERT INTO order_status_history (order_id, status, note, created_at, actor_user_id) VALUES (?, ?, ?, ?, ?)').run(o.id, status, cleanNote, t, actor?.id ?? null);
    if (status === 'CANCELLED') {
      // An unpaid cash payment is void with the order. Online payments are left to the
      // provider's own result (a completed online payment then needs a refund).
      const p = conn.prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(o.id);
      if (p?.method === 'CASH' && p.status === 'PENDING') {
        conn.prepare('UPDATE payments SET status = \'CANCELLED\', failure_reason = ?, updated_at = ? WHERE id = ?').run('Order cancelled.', t, p.id);
        conn.prepare('UPDATE orders SET payment_status = \'CANCELLED\' WHERE id = ?').run(o.id);
        conn.prepare('INSERT INTO payment_events (payment_id, type, detail, created_at) VALUES (?, \'cancelled\', ?, ?)').run(p.id, JSON.stringify({ source: 'order-cancelled' }), t);
      }
    }
    audit(actor, `order.${status.toLowerCase()}`, 'order', o.id, cleanNote ? { reason: cleanNote } : null, conn);
    return status;
  });
}

// Staff confirm that cash was received. Cash is never marked paid automatically.
export function recordCashReceived(number, actor = null) {
  return transaction((conn) => {
    const o = conn.prepare('SELECT * FROM orders WHERE order_number = ?').get(number);
    if (!o) throw new HttpError(404, 'Order not found.');
    if (o.order_status === 'CANCELLED') throw new HttpError(409, 'This order was cancelled.');
    const p = conn.prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(o.id);
    if (p.method !== 'CASH' || p.status !== 'PENDING') throw new HttpError(409, 'Latest payment is not a pending cash payment.');
    const t = now();
    conn.prepare('UPDATE payments SET status = \'PAID\', verified_at = ?, updated_at = ? WHERE id = ?').run(t, t, p.id);
    conn.prepare('UPDATE orders SET payment_status = \'PAID\', updated_at = ? WHERE id = ?').run(t, o.id);
    conn.prepare('INSERT INTO payment_events (payment_id, type, detail, created_at) VALUES (?, \'paid\', ?, ?)').run(p.id, JSON.stringify({ source: 'staff-cash' }), t);
    audit(actor, 'payment.cash_received', 'payment', p.id, { amount: p.amount }, conn);
  });
}

// Owner records that a PAID payment was refunded (through the provider's own panel, or cash
// handed back). This never moves money itself; it keeps the records honest.
export function recordRefund(reference, reason, actor) {
  const why = typeof reason === 'string' ? reason.trim().replace(/\s+/g, ' ').slice(0, 200) : '';
  if (why.length < 3) throw new HttpError(422, 'Say how and why it was refunded.', { fields: { reason: 'Required.' } });
  return transaction((conn) => {
    const p = conn.prepare('SELECT * FROM payments WHERE reference = ?').get(String(reference));
    if (!p) throw new HttpError(404, 'Payment not found.');
    if (p.status !== 'PAID') throw new HttpError(409, 'Only a paid payment can be recorded as refunded.');
    const t = now();
    conn.prepare('UPDATE payments SET status = \'REFUNDED\', updated_at = ? WHERE id = ?').run(t, p.id);
    const latest = conn.prepare('SELECT id FROM payments WHERE order_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(p.order_id);
    if (latest?.id === p.id) conn.prepare('UPDATE orders SET payment_status = \'REFUNDED\', updated_at = ? WHERE id = ?').run(t, p.order_id);
    conn.prepare('INSERT INTO payment_events (payment_id, type, detail, created_at) VALUES (?, \'refunded\', ?, ?)').run(p.id, JSON.stringify({ source: 'staff-record', reason: why.slice(0, 120) }), t);
    audit(actor, 'payment.refund_recorded', 'payment', p.id, { reason: why }, conn);
  });
}

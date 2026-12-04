// Read models for the dashboard and kitchen display. Every number comes from the
// database; nothing here is estimated or invented.
import { getDb } from './db.js';
import { can } from './auth.js';
import { HttpError } from './errors.js';
import { getSettings, setSetting, clearSetting } from './settings.js';
import { audit } from './auth.js';
import { listTables, openAssistance } from './tables.js';
import { ORDER_STATUSES, PAYMENT_METHODS, PAYMENT_STATUSES, ORDER_TYPES } from '../src/config/restaurant.js';

const ACTIVE = ['CONFIRMED', 'PREPARING', 'READY'];

// Midnight in Dhaka (UTC+6, no daylight saving), as a UTC ISO string comparable with created_at.
export function dhakaDayStart(daysAgo = 0) {
  const d = new Date(Date.now() + 6 * 3600e3);
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() - 6 * 3600e3 - daysAgo * 86400e3).toISOString();
}

function itemsFor(db, orderId) {
  return db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY position').all(orderId).map((it) => ({
    productId: it.product_id, name: it.product_name, quantity: it.quantity, unitPrice: it.unit_price, lineTotal: it.line_total,
    options: db.prepare('SELECT group_name, option_name, price FROM order_item_options WHERE order_item_id = ? ORDER BY rowid').all(it.id)
      .map((o) => ({ group: o.group_name, name: o.option_name, price: o.price })),
  }));
}

const rowToListItem = (db, o) => {
  const items = db.prepare('SELECT product_name, quantity FROM order_items WHERE order_id = ? ORDER BY position').all(o.id);
  return {
    number: o.order_number, createdAt: o.created_at, updatedAt: o.updated_at,
    customer: { name: o.customer_name, phone: o.customer_phone },
    orderType: o.order_type, table: o.table_number ? { number: o.table_number, verified: o.table_verified === 1 } : null,
    itemCount: items.reduce((s, i) => s + i.quantity, 0),
    itemSummary: items.map((i) => `${i.quantity}× ${i.product_name}`).join(', '),
    total: o.total, paymentMethod: o.payment_method, paymentStatus: o.payment_status, orderStatus: o.order_status,
  };
};

// ── overview ──────────────────────────────────────────────────────────────────
export function overview(user) {
  const db = getDb();
  const today = dhakaDayStart();
  const count = (where, ...args) => db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE ${where}`).get(...args).n;
  const out = {
    generatedAt: new Date().toISOString(),
    counts: {
      today: count('created_at >= ?', today),
      pending: count("order_status = 'RECEIVED'"),
      active: count(`order_status IN (${ACTIVE.map(() => '?').join(',')})`, ...ACTIVE),
      completedToday: count("order_status = 'COMPLETED' AND updated_at >= ?", today),
      cancelledToday: count("order_status = 'CANCELLED' AND updated_at >= ?", today),
    },
    recentOrders: db.prepare(`SELECT o.*, c.name AS customer_name, c.phone AS customer_phone FROM orders o JOIN customers c ON c.id = o.customer_id
                              ORDER BY o.created_at DESC LIMIT 8`).all().map((o) => rowToListItem(db, o)),
    tables: listTables().map((t) => ({ id: t.id, name: t.name, label: t.label, active: t.active, state: t.state, activeOrders: t.activeOrders.length, assistanceSince: t.assistanceSince, qr: t.qr.status })),
    assistance: openAssistance(),
  };
  if (can(user, 'reports.view')) {
    out.sales = {
      // Value of today's orders that were not cancelled (what the kitchen is making today).
      orderValueToday: db.prepare("SELECT COALESCE(SUM(total), 0) AS v FROM orders WHERE created_at >= ? AND order_status <> 'CANCELLED'").get(today).v,
      // Money actually received today: verified payments (cash recorded by staff, or provider-verified).
      paidToday: db.prepare("SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE status = 'PAID' AND verified_at >= ?").get(today).v,
      refundedToday: db.prepare("SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE status = 'REFUNDED' AND updated_at >= ?").get(today).v,
    };
    out.payments = db.prepare(`SELECT method, status, COUNT(*) AS n, COALESCE(SUM(amount), 0) AS amount FROM payments WHERE created_at >= ? GROUP BY method, status`).all(today)
      .map((r) => ({ method: r.method, status: r.status, count: r.n, amount: r.amount }));
    out.popular = db.prepare(`SELECT i.product_id, i.product_name, SUM(i.quantity) AS qty, SUM(i.line_total) AS revenue FROM order_items i JOIN orders o ON o.id = i.order_id
                              WHERE o.created_at >= ? AND o.order_status <> 'CANCELLED' GROUP BY i.product_id ORDER BY qty DESC, revenue DESC LIMIT 6`).all(dhakaDayStart(29))
      .map((r) => ({ productId: r.product_id, name: r.product_name, quantity: r.qty, revenue: r.revenue }));
    out.last14 = db.prepare(`SELECT substr(datetime(created_at, '+6 hours'), 1, 10) AS day, COUNT(*) AS orders, COALESCE(SUM(CASE WHEN order_status <> 'CANCELLED' THEN total END), 0) AS value
                             FROM orders WHERE created_at >= ? GROUP BY day ORDER BY day`).all(dhakaDayStart(13));
  }
  return out;
}

// ── orders ────────────────────────────────────────────────────────────────────
export function listOrders(q) {
  const db = getDb();
  const where = [];
  const args = [];
  const status = String(q.get('status') ?? '');
  if (status === 'OPEN') where.push("o.order_status NOT IN ('COMPLETED', 'CANCELLED')");
  else if (ORDER_STATUSES.includes(status)) { where.push('o.order_status = ?'); args.push(status); }
  const pay = String(q.get('payment') ?? '');
  if (PAYMENT_STATUSES.includes(pay)) { where.push('o.payment_status = ?'); args.push(pay); }
  const method = String(q.get('method') ?? '');
  if (PAYMENT_METHODS.includes(method)) { where.push('o.payment_method = ?'); args.push(method); }
  const type = String(q.get('type') ?? '');
  if (ORDER_TYPES.includes(type)) { where.push('o.order_type = ?'); args.push(type); }
  const range = String(q.get('range') ?? '');
  if (range === 'today') { where.push('o.created_at >= ?'); args.push(dhakaDayStart()); }
  else if (range === '7d') { where.push('o.created_at >= ?'); args.push(dhakaDayStart(6)); }
  else if (range === '30d') { where.push('o.created_at >= ?'); args.push(dhakaDayStart(29)); }
  const search = String(q.get('q') ?? '').trim().slice(0, 40);
  if (search) {
    const digits = search.replace(/\D/g, '');
    const parts = ['o.order_number LIKE ?', 'c.name LIKE ?'];
    args.push(`%${search.toUpperCase()}%`, `%${search}%`);
    if (digits.length >= 3) { parts.push('c.phone LIKE ?'); args.push(`%${digits.replace(/^880/, '0')}%`); }
    if (/^\d{1,3}$/.test(search)) { parts.push('o.table_number = ?'); args.push(search); }
    where.push(`(${parts.join(' OR ')})`);
  }
  const limit = Math.min(100, Math.max(1, Number(q.get('limit')) || 30));
  const offset = Math.max(0, Number(q.get('offset')) || 0);
  const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM orders o JOIN customers c ON c.id = o.customer_id ${sqlWhere}`).get(...args).n;
  const rows = db.prepare(`SELECT o.*, c.name AS customer_name, c.phone AS customer_phone FROM orders o JOIN customers c ON c.id = o.customer_id
                           ${sqlWhere} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`).all(...args, limit, offset);
  return { total, limit, offset, orders: rows.map((o) => rowToListItem(db, o)) };
}

export function orderDetail(number, user) {
  const db = getDb();
  const o = db.prepare(`SELECT o.*, c.name AS customer_name, c.phone AS customer_phone FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.order_number = ?`).get(String(number));
  if (!o) throw new HttpError(404, 'Order not found.');
  const users = new Map(db.prepare('SELECT id, name, role FROM user_profiles').all().map((u) => [u.id, u]));
  const who = (id) => (id ? users.get(id)?.name ?? 'Former staff' : null);
  const table = o.table_id ? db.prepare('SELECT * FROM restaurant_tables WHERE id = ?').get(o.table_id) : null;
  return {
    ...rowToListItem(db, o),
    table: o.table_number ? { number: o.table_number, verified: o.table_verified === 1, label: table?.label ?? null, id: table?.id ?? null } : null,
    pickupTime: o.pickup_time, deliveryAddress: o.delivery_address, deliveryArea: o.delivery_area, instructions: o.instructions,
    cancelReason: o.cancel_reason,
    items: itemsFor(db, o.id),
    totals: { subtotal: o.subtotal, deliveryFee: o.delivery_fee, vat: o.vat, serviceCharge: o.service_charge, total: o.total },
    payments: db.prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at, rowid').all(o.id).map((p) => ({
      reference: p.reference, method: p.method, provider: p.provider, status: p.status, amount: p.amount,
      transactionId: p.provider_trx_id, failureReason: p.failure_reason, createdAt: p.created_at, verifiedAt: p.verified_at, updatedAt: p.updated_at,
      events: db.prepare('SELECT type, created_at FROM payment_events WHERE payment_id = ? ORDER BY id').all(p.id).map((e) => ({ type: e.type, at: e.created_at })),
    })),
    history: db.prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id').all(o.id)
      .map((h) => ({ status: h.status, note: h.note, at: h.created_at, by: who(h.actor_user_id) ?? (h.status === 'RECEIVED' ? 'Customer' : null) })),
    audit: can(user, 'audit.view') || can(user, 'orders.cancel')
      ? db.prepare(`SELECT a.* FROM audit_log a WHERE (a.entity = 'order' AND a.entity_id = ?) OR (a.entity = 'payment' AND a.entity_id IN (SELECT id FROM payments WHERE order_id = ?)) ORDER BY a.id`).all(o.id, o.id)
        .map((a) => ({ action: a.action, at: a.created_at, by: who(a.actor_user_id), detail: a.detail ? JSON.parse(a.detail) : null }))
      : [],
  };
}

// ── kitchen ───────────────────────────────────────────────────────────────────
export function kitchenFeed() {
  const db = getDb();
  const recent = new Date(Date.now() - 15 * 60e3).toISOString();
  const rows = db.prepare(`SELECT o.*, c.name AS customer_name FROM orders o JOIN customers c ON c.id = o.customer_id
                           WHERE o.order_status IN ('RECEIVED', 'CONFIRMED', 'PREPARING', 'READY')
                              OR (o.order_status IN ('COMPLETED', 'CANCELLED') AND o.updated_at >= ?)
                           ORDER BY o.created_at`).all(recent);
  return {
    serverTime: new Date().toISOString(),
    orders: rows.map((o) => ({
      number: o.order_number, createdAt: o.created_at, updatedAt: o.updated_at, status: o.order_status,
      orderType: o.order_type, table: o.table_number ? { number: o.table_number, verified: o.table_verified === 1 } : null,
      pickupTime: o.pickup_time, customerName: o.customer_name, instructions: o.instructions,
      paymentMethod: o.payment_method, paymentStatus: o.payment_status, cancelReason: o.cancel_reason,
      items: itemsFor(db, o.id).map((i) => ({ name: i.name, quantity: i.quantity, options: i.options.map((op) => ({ group: op.group, name: op.name })) })),
    })),
    assistance: openAssistance(),
  };
}

// ── payments ──────────────────────────────────────────────────────────────────
export function listPayments(q) {
  const db = getDb();
  const where = [];
  const args = [];
  const status = String(q.get('status') ?? '');
  if (PAYMENT_STATUSES.includes(status)) { where.push('p.status = ?'); args.push(status); }
  const method = String(q.get('method') ?? '');
  if (PAYMENT_METHODS.includes(method)) { where.push('p.method = ?'); args.push(method); }
  const range = String(q.get('range') ?? '');
  if (range === 'today') { where.push('p.created_at >= ?'); args.push(dhakaDayStart()); }
  else if (range === '7d') { where.push('p.created_at >= ?'); args.push(dhakaDayStart(6)); }
  else if (range === '30d') { where.push('p.created_at >= ?'); args.push(dhakaDayStart(29)); }
  const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const summary = db.prepare(`SELECT p.method, p.status, COUNT(*) AS n, COALESCE(SUM(p.amount), 0) AS amount FROM payments p ${sqlWhere} GROUP BY p.method, p.status`).all(...args)
    .map((r) => ({ method: r.method, status: r.status, count: r.n, amount: r.amount }));
  const rows = db.prepare(`SELECT p.*, o.order_number FROM payments p JOIN orders o ON o.id = p.order_id ${sqlWhere} ORDER BY p.created_at DESC LIMIT 200`).all(...args);
  return {
    summary,
    payments: rows.map((p) => ({
      reference: p.reference, orderNumber: p.order_number, method: p.method, provider: p.provider, status: p.status, amount: p.amount,
      transactionId: p.provider_trx_id, failureReason: p.failure_reason, createdAt: p.created_at, verifiedAt: p.verified_at, updatedAt: p.updated_at,
      testMode: p.provider === 'test',
    })),
  };
}

// ── settings (owner) ──────────────────────────────────────────────────────────
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const nullableText = (v, max, field) => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string' || v.trim().length > max || /[<>]/.test(v)) throw new HttpError(422, `Check ${field}.`, { fields: { [field]: `Up to ${max} characters, without < or >.` } });
  return v.trim();
};
const rate = (v, field) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 0.5) throw new HttpError(422, 'Use a rate between 0 and 50%.', { fields: { [field]: 'Use 0–50%.' } });
  return Math.round(n * 10000) / 10000;
};

export function saveSettings(input, actor) {
  const s = input ?? {};
  const changes = [];
  if (s.contact) {
    changes.push(['contact', {
      phone: nullableText(s.contact.phone, 30, 'phone'),
      email: nullableText(s.contact.email, 120, 'email'),
      address: nullableText(s.contact.address, 200, 'address'),
    }]);
  }
  if (s.prepTimeMinutes !== undefined) {
    const v = s.prepTimeMinutes;
    if (v !== null && (!Number.isInteger(v) || v < 5 || v > 240)) throw new HttpError(422, 'Preparation time must be 5–240 minutes, or empty.', { fields: { prepTimeMinutes: 'Use 5–240.' } });
    changes.push(['prepTimeMinutes', v]);
  }
  if (s.hours !== undefined) {
    if (s.hours === null) changes.push(['hours', null]);
    else {
      const out = {};
      for (let d = 0; d < 7; d++) {
        const day = s.hours[d] ?? s.hours[String(d)];
        if (day === null || day === undefined) continue;
        if (!Array.isArray(day) || day.length !== 2 || !TIME.test(day[0]) || !TIME.test(day[1]) || day[0] === day[1]) throw new HttpError(422, 'Opening hours must be HH:MM pairs.', { fields: { hours: 'Use HH:MM.' } });
        out[d] = day;
      }
      changes.push(['hours', Object.keys(out).length ? out : null]);
    }
  }
  if (s.delivery) {
    const d = s.delivery;
    const fee = d.fee === null || d.fee === '' || d.fee === undefined ? null : d.fee;
    if (fee !== null && (!Number.isInteger(fee) || fee < 0 || fee > 5000)) throw new HttpError(422, 'Delivery fee must be a whole number of taka (0–5000).', { fields: { deliveryFee: 'Use 0–5000.' } });
    if (d.enabled && fee === null) throw new HttpError(422, 'Set a delivery fee before turning delivery on.', { fields: { deliveryFee: 'Required to offer delivery.' } });
    const areas = Array.isArray(d.areas) ? [...new Set(d.areas.map((a) => String(a).trim()).filter(Boolean))] : [];
    if (areas.length > 40 || areas.some((a) => a.length > 60 || /[<>]/.test(a))) throw new HttpError(422, 'Check the delivery areas.', { fields: { deliveryAreas: 'Up to 40 areas, 60 characters each.' } });
    const min = d.minimumOrder === null || d.minimumOrder === '' || d.minimumOrder === undefined ? null : d.minimumOrder;
    if (min !== null && (!Number.isInteger(min) || min < 0 || min > 100000)) throw new HttpError(422, 'Minimum order must be a whole number of taka.', { fields: { deliveryMinimum: 'Whole taka.' } });
    changes.push(['orderTypes.DELIVERY', { enabled: !!d.enabled, fee, areas, minimumOrder: min }]);
  }
  if (s.dineInEnabled !== undefined) changes.push(['orderTypes.DINE_IN.enabled', !!s.dineInEnabled]);
  if (s.takeawayEnabled !== undefined) changes.push(['orderTypes.TAKEAWAY.enabled', !!s.takeawayEnabled]);
  if (s.vatRate !== undefined) changes.push(['charges.vat.rate', rate(s.vatRate, 'vatRate')]);
  if (s.serviceChargeRate !== undefined) changes.push(['charges.serviceCharge.rate', rate(s.serviceChargeRate, 'serviceChargeRate')]);
  if (s.payments) {
    for (const m of PAYMENT_METHODS) if (s.payments[m] !== undefined) changes.push([`payments.${m}.enabled`, !!s.payments[m]]);
  }
  const before = getSettings();
  for (const [key, value] of changes) setSetting(key, value);
  audit(actor, 'settings.update', 'settings', null, { keys: changes.map(([k]) => k), wasDeliveryEnabled: before.orderTypes.DELIVERY.enabled });
  return getSettings();
}
export { clearSetting };

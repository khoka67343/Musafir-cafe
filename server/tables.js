// Restaurant tables, their QR codes and table service state.
//
// A QR code opens  <PUBLIC_BASE_URL>/menu?table=<token>. The token is an HMAC of a
// random id (unguessable, 43 chars); only its sha256 is stored. Regenerating a code
// revokes the old one immediately. The table NUMBER is never accepted as proof of
// where a customer is sitting — only a valid token is.
import { env } from './env.js';
import { getDb, now, transaction, uuid } from './db.js';
import { audit } from './auth.js';
import { HttpError } from './errors.js';
import { sha256, signedToken } from './secrets.js';
import { qrPng, qrSvg } from './qr.js';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const UNRESOLVED = "order_status NOT IN ('COMPLETED', 'CANCELLED')";

const tokenFor = (qrId) => signedToken('table', qrId);
export const tableUrl = (token) => `${env.publicBaseUrl.replace(/\/$/, '')}/menu?table=${token}`;
export const tableName = (t) => `Table ${String(t.number).padStart(2, '0')}`;

function issueToken(conn, tableId, actor) {
  const qrId = uuid();
  conn.prepare('INSERT INTO table_qr_tokens (id, table_id, token_hash, created_at, created_by) VALUES (?, ?, ?, ?, ?)')
    .run(qrId, tableId, sha256(tokenFor(qrId)), now(), actor?.id ?? null);
}
const activeQr = (conn, tableId) => conn.prepare('SELECT * FROM table_qr_tokens WHERE table_id = ? AND revoked_at IS NULL').get(tableId);

// ── customer side ─────────────────────────────────────────────────────────────
// The table a QR token belongs to, or null (unknown, revoked, disabled or archived).
export function resolveTableToken(token, conn = getDb()) {
  if (typeof token !== 'string' || !TOKEN.test(token)) return null;
  return conn.prepare(`SELECT t.* FROM table_qr_tokens q JOIN restaurant_tables t ON t.id = q.table_id
                       WHERE q.token_hash = ? AND q.revoked_at IS NULL AND t.active = 1 AND t.archived_at IS NULL`).get(sha256(token)) ?? null;
}

export function publicTable(t) {
  return { number: t.number, name: tableName(t), label: t.label ?? null };
}

// Called inside the order transaction for a verified QR order.
export function markOccupied(conn, tableId) {
  conn.prepare("UPDATE restaurant_tables SET service_state = 'OCCUPIED', occupied_since = COALESCE(occupied_since, ?), updated_at = ? WHERE id = ?").run(now(), now(), tableId);
}

// "Call staff": one open request per table at a time (repeat taps are not duplicated).
export function requestAssistance(token) {
  return transaction((conn) => {
    const table = resolveTableToken(token, conn);
    if (!table) throw new HttpError(404, 'This table code is not valid any more. Please wave to a member of staff.');
    const open = conn.prepare('SELECT * FROM assistance_requests WHERE table_id = ? AND resolved_at IS NULL').get(table.id);
    if (open) return { requestedAt: open.created_at, alreadyOpen: true };
    const t = now();
    conn.prepare('INSERT INTO assistance_requests (table_id, created_at) VALUES (?, ?)').run(table.id, t);
    return { requestedAt: t, alreadyOpen: false };
  });
}

export function openAssistance() {
  return getDb().prepare(`SELECT a.id, a.created_at, t.number, t.label FROM assistance_requests a JOIN restaurant_tables t ON t.id = a.table_id
                          WHERE a.resolved_at IS NULL ORDER BY a.created_at`).all()
    .map((r) => ({ id: r.id, createdAt: r.created_at, table: tableName(r), label: r.label }));
}

export function resolveAssistance(id, actor) {
  transaction((conn) => {
    const r = conn.prepare('SELECT * FROM assistance_requests WHERE id = ?').get(Number(id));
    if (!r) throw new HttpError(404, 'Request not found.');
    if (r.resolved_at) return;
    conn.prepare('UPDATE assistance_requests SET resolved_at = ?, resolved_by = ? WHERE id = ?').run(now(), actor.id, r.id);
    audit(actor, 'table.assist.resolve', 'table', r.table_id, null, conn);
  });
}

// ── admin side ────────────────────────────────────────────────────────────────
export function listTables({ includeArchived = false } = {}) {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM restaurant_tables ${includeArchived ? '' : 'WHERE archived_at IS NULL'} ORDER BY archived_at IS NOT NULL, number`).all();
  return rows.map((t) => tableSummary(db, t));
}

function tableSummary(db, t) {
  const qr = activeQr(db, t.id);
  const active = db.prepare(`SELECT order_number, order_status, payment_status, total, created_at FROM orders WHERE table_id = ? AND ${UNRESOLVED} ORDER BY created_at`).all(t.id);
  const last = db.prepare('SELECT order_number, created_at FROM orders WHERE table_id = ? ORDER BY created_at DESC LIMIT 1').get(t.id);
  const assist = db.prepare('SELECT created_at FROM assistance_requests WHERE table_id = ? AND resolved_at IS NULL').get(t.id);
  return {
    id: t.id, number: t.number, name: tableName(t), label: t.label, seats: t.seats,
    active: t.active === 1, archived: !!t.archived_at,
    // A table with unresolved orders is never shown as free, whatever its stored state.
    state: active.length ? 'OCCUPIED' : t.service_state, occupiedSince: t.occupied_since,
    qr: qr ? { status: 'ACTIVE', createdAt: qr.created_at } : { status: 'NONE' },
    activeOrders: active.map((o) => ({ number: o.order_number, status: o.order_status, paymentStatus: o.payment_status, total: o.total, createdAt: o.created_at })),
    lastOrder: last ? { number: last.order_number, createdAt: last.created_at } : null,
    assistanceSince: assist?.created_at ?? null,
  };
}

const getTable = (conn, id) => {
  const t = conn.prepare('SELECT * FROM restaurant_tables WHERE id = ?').get(String(id));
  if (!t) throw new HttpError(404, 'Table not found.');
  return t;
};

function cleanTableInput(input, { partial = false } = {}) {
  const out = {};
  if (!partial || input.number !== undefined) {
    if (!Number.isInteger(input.number) || input.number < 1 || input.number > 999) throw new HttpError(422, 'Table number must be 1–999.', { fields: { number: 'Use 1–999.' } });
    out.number = input.number;
  }
  if (!partial || input.label !== undefined) {
    const label = typeof input.label === 'string' ? input.label.trim().replace(/\s+/g, ' ') : '';
    if (label.length > 40 || /[<>]/.test(label)) throw new HttpError(422, 'Keep the label under 40 characters.', { fields: { label: 'Too long.' } });
    out.label = label || null;
  }
  if (!partial || input.seats !== undefined) {
    if (input.seats !== null && input.seats !== undefined && input.seats !== '' && (!Number.isInteger(input.seats) || input.seats < 1 || input.seats > 50)) {
      throw new HttpError(422, 'Seats must be 1–50.', { fields: { seats: 'Use 1–50.' } });
    }
    out.seats = Number.isInteger(input.seats) ? input.seats : null;
  }
  return out;
}

const numberTaken = (conn, number, exceptId = '') =>
  conn.prepare('SELECT 1 FROM restaurant_tables WHERE number = ? AND archived_at IS NULL AND id <> ?').get(number, exceptId);

export function createTable(input, actor) {
  const v = cleanTableInput(input ?? {});
  return transaction((conn) => {
    if (numberTaken(conn, v.number)) throw new HttpError(409, `Table ${v.number} already exists.`, { fields: { number: 'Already exists.' } });
    const id = uuid();
    const t = now();
    conn.prepare('INSERT INTO restaurant_tables (id, number, label, seats, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)').run(id, v.number, v.label, v.seats, t, t);
    issueToken(conn, id, actor);
    audit(actor, 'table.create', 'table', id, { number: v.number }, conn);
    return tableSummary(conn, getTable(conn, id));
  });
}

export function updateTable(id, input, actor) {
  const v = cleanTableInput(input ?? {}, { partial: true });
  return transaction((conn) => {
    const t = getTable(conn, id);
    if (t.archived_at) throw new HttpError(409, 'This table is archived.');
    if (v.number !== undefined && numberTaken(conn, v.number, t.id)) throw new HttpError(409, `Table ${v.number} already exists.`, { fields: { number: 'Already exists.' } });
    let active = t.active;
    if (input.active !== undefined) active = input.active ? 1 : 0;
    conn.prepare('UPDATE restaurant_tables SET number = ?, label = ?, seats = ?, active = ?, updated_at = ? WHERE id = ?')
      .run(v.number ?? t.number, v.label !== undefined ? v.label : t.label, v.seats !== undefined ? v.seats : t.seats, active, now(), t.id);
    audit(actor, 'table.update', 'table', t.id, { ...v, active: active !== t.active ? !!active : undefined }, conn);
    return tableSummary(conn, getTable(conn, t.id));
  });
}

export function regenerateQr(id, actor) {
  return transaction((conn) => {
    const t = getTable(conn, id);
    if (t.archived_at) throw new HttpError(409, 'This table is archived.');
    conn.prepare('UPDATE table_qr_tokens SET revoked_at = ?, revoked_by = ? WHERE table_id = ? AND revoked_at IS NULL').run(now(), actor.id, t.id);
    issueToken(conn, t.id, actor);
    audit(actor, 'table.qr.regenerate', 'table', t.id, null, conn);
    return tableSummary(conn, t);
  });
}

export function revokeQr(id, actor) {
  return transaction((conn) => {
    const t = getTable(conn, id);
    conn.prepare('UPDATE table_qr_tokens SET revoked_at = ?, revoked_by = ? WHERE table_id = ? AND revoked_at IS NULL').run(now(), actor.id, t.id);
    audit(actor, 'table.qr.revoke', 'table', t.id, null, conn);
    return tableSummary(conn, t);
  });
}

// Safe delete: a table with order history is archived (and its code revoked) instead.
export function deleteTable(id, actor) {
  return transaction((conn) => {
    const t = getTable(conn, id);
    if (conn.prepare(`SELECT 1 FROM orders WHERE table_id = ? AND ${UNRESOLVED}`).get(t.id)) throw new HttpError(409, 'This table has orders that are not finished yet.');
    const hasHistory = conn.prepare('SELECT 1 FROM orders WHERE table_id = ? LIMIT 1').get(t.id);
    if (hasHistory) {
      conn.prepare('UPDATE table_qr_tokens SET revoked_at = ?, revoked_by = ? WHERE table_id = ? AND revoked_at IS NULL').run(now(), actor.id, t.id);
      conn.prepare('UPDATE restaurant_tables SET archived_at = ?, active = 0, updated_at = ? WHERE id = ?').run(now(), now(), t.id);
      audit(actor, 'table.archive', 'table', t.id, { number: t.number }, conn);
      return { archived: true };
    }
    conn.prepare('DELETE FROM restaurant_tables WHERE id = ?').run(t.id);
    audit(actor, 'table.delete', 'table', t.id, { number: t.number }, conn);
    return { deleted: true };
  });
}

// Staff free the table once service is over; never while an order is unresolved.
export function releaseTable(id, actor) {
  return transaction((conn) => {
    const t = getTable(conn, id);
    const open = conn.prepare(`SELECT order_number, order_status FROM orders WHERE table_id = ? AND ${UNRESOLVED}`).all(t.id);
    if (open.length) throw new HttpError(409, `Finish or cancel these orders first: ${open.map((o) => `${o.order_number} (${o.order_status.toLowerCase()})`).join(', ')}.`);
    conn.prepare("UPDATE restaurant_tables SET service_state = 'FREE', occupied_since = NULL, updated_at = ? WHERE id = ?").run(now(), t.id);
    conn.prepare('UPDATE assistance_requests SET resolved_at = ?, resolved_by = ? WHERE table_id = ? AND resolved_at IS NULL').run(now(), actor.id, t.id);
    audit(actor, 'table.release', 'table', t.id, null, conn);
    return tableSummary(conn, getTable(conn, t.id));
  });
}

export function tableOrders(id) {
  const db = getDb();
  getTable(db, id);
  return db.prepare(`SELECT o.order_number, o.created_at, o.order_status, o.payment_status, o.payment_method, o.total, o.table_verified, c.name
                     FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.table_id = ? ORDER BY o.created_at DESC LIMIT 100`).all(id)
    .map((o) => ({ number: o.order_number, createdAt: o.created_at, status: o.order_status, paymentStatus: o.payment_status, paymentMethod: o.payment_method, total: o.total, verified: o.table_verified === 1, customer: o.name }));
}

// The live QR link for a table (only staff with table access ever see it).
export function tableQr(id, format = 'svg', { scale } = {}) {
  const db = getDb();
  const t = getTable(db, id);
  const qr = activeQr(db, t.id);
  if (!qr || t.archived_at) throw new HttpError(409, 'This table has no active QR code. Generate one first.');
  const url = tableUrl(tokenFor(qr.id));
  if (format === 'png') return { url, body: qrPng(url, { scale: Math.min(24, Math.max(4, Number(scale) || 16)) }), table: t };
  return { url, body: qrSvg(url, { title: `${tableName(t)} — scan to order` }), table: t };
}

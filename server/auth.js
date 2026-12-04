// Staff accounts, sessions and role permissions. Every admin/kitchen API checks
// permissions HERE, on the server; the dashboard only hides buttons for convenience.
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { env } from './env.js';
import { getDb, now, transaction, uuid } from './db.js';
import { HttpError } from './errors.js';
import { sha256 } from './secrets.js';

const scrypt = promisify(scryptCb);

// ── roles ─────────────────────────────────────────────────────────────────────
export const ROLES = ['OWNER', 'MANAGER', 'STAFF'];
const STAFF_PERMS = ['orders.view', 'orders.update', 'payments.cash', 'kitchen', 'tables.view', 'tables.release', 'assist.resolve'];
const MANAGER_PERMS = [...STAFF_PERMS, 'orders.cancel', 'payments.view', 'payments.verify', 'tables.manage', 'menu.manage', 'reports.view'];
const OWNER_PERMS = [...MANAGER_PERMS, 'menu.pricing', 'staff.manage', 'settings.manage', 'payments.refund', 'audit.view'];
export const PERMISSIONS = { OWNER: OWNER_PERMS, MANAGER: MANAGER_PERMS, STAFF: STAFF_PERMS };
export const can = (user, perm) => !!user && user.active === 1 && PERMISSIONS[user.role]?.includes(perm);

// ── passwords ─────────────────────────────────────────────────────────────────
const N = 16384, R = 8, P = 1, KEYLEN = 64;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, salt, hash] = parts;
  const expected = Buffer.from(hash, 'base64url');
  const key = await scrypt(String(password), Buffer.from(salt, 'base64url'), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
  return timingSafeEqual(key, expected);
}

const COMMON = new Set(['password', 'password1', 'password123', '1234567890', '12345678910', 'qwertyuiop', 'musafircafe', 'musafir123', 'admin12345', 'iloveyou12']);
export function passwordProblem(password, email = '') {
  const pw = String(password ?? '');
  if (pw.length < 10) return 'Use at least 10 characters.';
  if (pw.length > 128) return 'Use at most 128 characters.';
  if (/^(.)\1+$/.test(pw)) return 'Do not repeat one character.';
  if (COMMON.has(pw.toLowerCase())) return 'That password is too common.';
  const local = String(email).split('@')[0].toLowerCase();
  if (local.length >= 3 && pw.toLowerCase().includes(local)) return 'Do not include your e-mail name in the password.';
  return null;
}

// Readable one-time password, e.g. "kq7m-x2pd-9hvt-r4nc" (shown once, must be changed at first sign-in).
export function temporaryPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = randomBytes(16);
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

// ── accounts ──────────────────────────────────────────────────────────────────
export const normalizeEmail = (e) => String(e ?? '').trim().toLowerCase();
const EMAIL = /^[^\s@<>]{1,64}@[^\s@<>]{1,100}\.[a-z]{2,}$/i;
const cleanName = (n) => String(n ?? '').trim().replace(/\s+/g, ' ');

export function publicUser(u) {
  return u && {
    id: u.id, email: u.email, name: u.name, role: u.role, active: u.active === 1,
    mustChangePassword: u.must_change_password === 1, lastLoginAt: u.last_login_at, createdAt: u.created_at,
    permissions: PERMISSIONS[u.role] ?? [],
  };
}

export async function createUser({ email, name, role }, actor = null) {
  const e = normalizeEmail(email);
  const n = cleanName(name);
  if (!EMAIL.test(e)) throw new HttpError(422, 'Enter a valid e-mail address.', { fields: { email: 'Enter a valid e-mail address.' } });
  if (n.length < 2 || n.length > 60) throw new HttpError(422, 'Enter a name (2–60 characters).', { fields: { name: 'Enter a name (2–60 characters).' } });
  if (!ROLES.includes(role)) throw new HttpError(422, 'Choose a role.', { fields: { role: 'Choose a role.' } });
  const temp = temporaryPassword();
  const hash = await hashPassword(temp);
  const id = uuid();
  transaction((conn) => {
    if (conn.prepare('SELECT 1 FROM user_profiles WHERE email = ?').get(e)) throw new HttpError(409, 'An account with that e-mail already exists.', { fields: { email: 'Already in use.' } });
    const t = now();
    conn.prepare(`INSERT INTO user_profiles (id, email, name, role, password_hash, must_change_password, active, created_by, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?, ?)`).run(id, e, n, role, hash, actor?.id ?? null, t, t);
    audit(actor, 'staff.create', 'user', id, { email: e, role }, conn);
  });
  return { user: publicUser(getUser(id)), temporaryPassword: temp };
}

export const getUser = (id) => getDb().prepare('SELECT * FROM user_profiles WHERE id = ?').get(id);
export const listUsers = () => getDb().prepare('SELECT * FROM user_profiles ORDER BY active DESC, role, name').all().map(publicUser);

const activeOwners = (conn) => conn.prepare("SELECT COUNT(*) AS n FROM user_profiles WHERE role = 'OWNER' AND active = 1").get().n;

export function updateUser(id, patch, actor) {
  return transaction((conn) => {
    const u = conn.prepare('SELECT * FROM user_profiles WHERE id = ?').get(id);
    if (!u) throw new HttpError(404, 'Account not found.');
    const next = { name: u.name, role: u.role, active: u.active };
    if (patch.name !== undefined) {
      const n = cleanName(patch.name);
      if (n.length < 2 || n.length > 60) throw new HttpError(422, 'Enter a name (2–60 characters).');
      next.name = n;
    }
    if (patch.role !== undefined) {
      if (!ROLES.includes(patch.role)) throw new HttpError(422, 'Choose a role.');
      next.role = patch.role;
    }
    if (patch.active !== undefined) next.active = patch.active ? 1 : 0;
    if (u.id === actor.id && (next.role !== u.role || next.active !== 1)) throw new HttpError(409, 'You cannot change your own role or deactivate yourself.');
    if (u.role === 'OWNER' && u.active === 1 && (next.role !== 'OWNER' || next.active !== 1) && activeOwners(conn) <= 1) {
      throw new HttpError(409, 'There must always be at least one active owner.');
    }
    conn.prepare('UPDATE user_profiles SET name = ?, role = ?, active = ?, updated_at = ? WHERE id = ?').run(next.name, next.role, next.active, now(), id);
    if (next.active !== 1 || next.role !== u.role) conn.prepare('DELETE FROM admin_sessions WHERE user_id = ?').run(id); // sign out everywhere
    audit(actor, 'staff.update', 'user', id, { name: next.name !== u.name ? next.name : undefined, role: next.role !== u.role ? next.role : undefined, active: next.active !== u.active ? !!next.active : undefined }, conn);
    return publicUser(conn.prepare('SELECT * FROM user_profiles WHERE id = ?').get(id));
  });
}

export async function resetPassword(id, actor) {
  const u = getUser(id);
  if (!u) throw new HttpError(404, 'Account not found.');
  const temp = temporaryPassword();
  const hash = await hashPassword(temp);
  transaction((conn) => {
    conn.prepare('UPDATE user_profiles SET password_hash = ?, must_change_password = 1, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?').run(hash, now(), id);
    conn.prepare('DELETE FROM admin_sessions WHERE user_id = ?').run(id);
    audit(actor, 'staff.reset_password', 'user', id, null, conn);
  });
  return { temporaryPassword: temp };
}

export async function changePassword(user, current, next) {
  const fresh = getUser(user.id);
  if (!(await verifyPassword(current, fresh.password_hash))) throw new HttpError(422, 'Your current password is not right.', { fields: { current: 'Not right.' } });
  const problem = passwordProblem(next, fresh.email);
  if (problem) throw new HttpError(422, problem, { fields: { next: problem } });
  if (await verifyPassword(next, fresh.password_hash)) throw new HttpError(422, 'Choose a new password, not the current one.', { fields: { next: 'Choose a different password.' } });
  const hash = await hashPassword(next);
  transaction((conn) => {
    conn.prepare('UPDATE user_profiles SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?').run(hash, now(), user.id);
    audit(fresh, 'staff.change_password', 'user', user.id, null, conn);
  });
}

// ── login + sessions ──────────────────────────────────────────────────────────
const IDLE_MS = 12 * 60 * 60 * 1000;      // signed out after 12 hours without activity
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;
const COOKIE = 'mc_admin';
let dummyHash;

export async function login(email, password) {
  const e = normalizeEmail(email);
  const u = EMAIL.test(e) ? getDb().prepare('SELECT * FROM user_profiles WHERE email = ?').get(e) : null;
  const generic = new HttpError(401, 'E-mail or password is not right.');
  if (!u) {
    dummyHash ??= await hashPassword('not-a-real-password'); // same work either way
    await verifyPassword(String(password ?? ''), dummyHash);
    throw generic;
  }
  if (u.locked_until && Date.parse(u.locked_until) > Date.now()) {
    throw new HttpError(429, 'Too many wrong attempts. Try again in 15 minutes, or ask the owner to reset your password.');
  }
  const ok = await verifyPassword(String(password ?? ''), u.password_hash);
  if (!ok || u.active !== 1) {
    if (!ok) {
      const fails = u.failed_logins + 1;
      getDb().prepare('UPDATE user_profiles SET failed_logins = ?, locked_until = ? WHERE id = ?')
        .run(fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MS).toISOString() : null, u.id);
      if (fails >= MAX_FAILS) audit(null, 'staff.locked', 'user', u.id, { reason: 'too many failed sign-ins' });
    }
    throw generic;
  }
  const token = randomBytes(32).toString('base64url');
  const t = now();
  transaction((conn) => {
    conn.prepare('UPDATE user_profiles SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?').run(t, u.id);
    conn.prepare('INSERT INTO admin_sessions (id, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)')
      .run(sha256(token), u.id, t, new Date(Date.now() + IDLE_MS).toISOString(), t);
    conn.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').run(t);
    audit(u, 'staff.login', 'user', u.id, null, conn);
  });
  return { token, user: publicUser(getUser(u.id)) };
}

export function sessionCookie(token) {
  const parts = [`${COOKIE}=${token}`, 'Path=/api', 'HttpOnly', 'SameSite=Strict', `Max-Age=${IDLE_MS / 1000}`];
  if (env.production) parts.push('Secure');
  return parts.join('; ');
}
export const clearCookie = () => `${COOKIE}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${env.production ? '; Secure' : ''}`;

function cookieToken(req) {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return null;
}

export function sessionUser(req) {
  const token = cookieToken(req);
  if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const db = getDb();
  const id = sha256(token);
  const row = db.prepare(`SELECT s.id AS sid, s.expires_at, u.* FROM admin_sessions s JOIN user_profiles u ON u.id = s.user_id WHERE s.id = ?`).get(id);
  if (!row) return null;
  if (Date.parse(row.expires_at) < Date.now() || row.active !== 1) {
    db.prepare('DELETE FROM admin_sessions WHERE id = ?').run(id);
    return null;
  }
  // Sliding expiry, written at most once a minute.
  const t = Date.now();
  if (Date.parse(row.expires_at) - (t + IDLE_MS) < -60_000) {
    db.prepare('UPDATE admin_sessions SET expires_at = ?, last_seen_at = ? WHERE id = ?').run(new Date(t + IDLE_MS).toISOString(), new Date(t).toISOString(), id);
  }
  return { ...row, sessionId: id };
}

export function logout(req) {
  const token = cookieToken(req);
  if (token) getDb().prepare('DELETE FROM admin_sessions WHERE id = ?').run(sha256(token));
}

// Gate for every admin request. `perm` null = any signed-in, active account.
export function requireUser(req, perm = null, { allowPasswordChange = false } = {}) {
  const user = sessionUser(req);
  if (!user) throw new HttpError(401, 'Please sign in.');
  if (user.must_change_password === 1 && !allowPasswordChange) throw new HttpError(403, 'Choose a new password first.', { code: 'PASSWORD_CHANGE_REQUIRED' });
  if (perm && !can(user, perm)) throw new HttpError(403, 'Your role does not allow this.');
  return user;
}

// Changes must come from our own pages: custom header (not sendable cross-site
// without CORS, which we never grant) + matching Origin when the browser sends one.
export function assertSameOrigin(req) {
  if (req.headers['x-musafir-admin'] !== '1') throw new HttpError(403, 'Request blocked.');
  const origin = req.headers.origin;
  if (origin) {
    let host;
    try { host = new URL(origin).host; } catch { throw new HttpError(403, 'Request blocked.'); }
    const allowed = new Set([req.headers.host, req.headers['x-forwarded-host'], (() => { try { return new URL(env.publicBaseUrl).host; } catch { return null; } })()].filter(Boolean));
    if (!allowed.has(host)) throw new HttpError(403, 'Request blocked.');
  }
}

// ── audit ─────────────────────────────────────────────────────────────────────
export function audit(actor, action, entity, entityId, detail = null, conn = getDb()) {
  const clean = detail && Object.fromEntries(Object.entries(detail).filter(([, v]) => v !== undefined));
  conn.prepare('INSERT INTO audit_log (actor_user_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(actor?.id ?? null, action, entity, entityId ?? null, clean && Object.keys(clean).length ? JSON.stringify(clean) : null, now());
}

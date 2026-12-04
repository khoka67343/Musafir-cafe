// SQLite database via Node's built-in node:sqlite (no extra dependency).
// Migrations in server/migrations run once each, in order, and are recorded.
// Nothing here ever drops or resets existing data.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ROOT, env } from './env.js';

let db;

export function openDb(file = env.dbPath) {
  if (db) return db;
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  migrate(db);
  return db;
}

export const getDb = () => db ?? openDb();

function migrate(conn) {
  conn.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set(conn.prepare('SELECT name FROM schema_migrations').all().map((r) => r.name));
  const dir = path.join(ROOT, 'server', 'migrations');
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    const sql = readFileSync(path.join(dir, name), 'utf8');
    transaction(() => {
      conn.exec(sql);
      conn.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(name, now());
    }, conn);
  }
}

// Run fn inside BEGIN IMMEDIATE … COMMIT; rolls back on any error.
// IMMEDIATE takes the write lock up front, so two identical checkout requests
// arriving together are serialised and the second one sees the first one's order.
export function transaction(fn, conn = getDb()) {
  conn.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(conn);
    conn.exec('COMMIT');
    return result;
  } catch (err) {
    conn.exec('ROLLBACK');
    throw err;
  }
}

export const now = () => new Date().toISOString();
export const uuid = () => randomUUID();

export function closeDb() {
  db?.close();
  db = undefined;
}

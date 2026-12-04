// One server secret signs every unguessable link the server hands out
// (order tracking tokens, table QR tokens). Only sha256 hashes of tokens are stored.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { env } from './env.js';

let secret;
function appSecret() {
  if (secret) return secret;
  if (process.env.ORDER_TOKEN_SECRET) return (secret = process.env.ORDER_TOKEN_SECRET);
  if (env.production) throw new Error('ORDER_TOKEN_SECRET must be set in production.');
  // Development: a random secret kept next to the database (git-ignored data/ folder).
  const file = path.join(path.dirname(env.dbPath), '.order-token-secret');
  if (!existsSync(file)) { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 }); }
  return (secret = readFileSync(file, 'utf8').trim());
}

// 43-character base64url token bound to a purpose and an id.
export const signedToken = (purpose, id) => createHmac('sha256', appSecret()).update(`${purpose}:${id}`).digest('base64url');
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function hashMatches(token, storedHash) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100 || typeof storedHash !== 'string') return false;
  const a = Buffer.from(sha256(token), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

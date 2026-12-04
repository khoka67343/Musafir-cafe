// Effective restaurant settings = src/config/restaurant.js defaults + owner overrides
// stored in the restaurant_settings table (dotted path → JSON value).
import { restaurantDefaults } from '../src/config/restaurant.js';
import { getDb, now } from './db.js';

const clone = (v) => JSON.parse(JSON.stringify(v));

function setPath(obj, dotted, value) {
  const keys = dotted.split('.');
  let cur = obj;
  for (const k of keys.slice(0, -1)) {
    if (typeof cur[k] !== 'object' || cur[k] === null) cur[k] = {};
    cur = cur[k];
  }
  cur[keys.at(-1)] = value;
}

export function getSettings() {
  const settings = clone(restaurantDefaults);
  for (const row of getDb().prepare('SELECT key, value FROM restaurant_settings ORDER BY key').all()) {
    try { setPath(settings, row.key, JSON.parse(row.value)); } catch { /* ignore a malformed override */ }
  }
  return settings;
}

const ALLOWED = /^(contact|hours|prepTimeMinutes|orderTypes|charges|payments)(\.[A-Za-z0-9_]+)*$/;

export function setSetting(dotted, value) {
  if (!ALLOWED.test(dotted)) throw new Error(`Unknown setting: ${dotted}`);
  getDb().prepare(
    'INSERT INTO restaurant_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  ).run(dotted, JSON.stringify(value), now());
}

export function clearSetting(dotted) {
  getDb().prepare('DELETE FROM restaurant_settings WHERE key = ?').run(dotted);
}

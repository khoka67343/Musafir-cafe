// MUsafir CAfe order server — Node built-ins only (node:http, node:sqlite, node:crypto).
//   npm run server        start the API on PORT (default 8787)
//   npm run dev           Vite + this server together (Vite proxies /api here)
//   npm start             production: serves dist/ and the API from one process
import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { assertSafeConfig, env, ROOT } from './env.js';
import { openDb } from './db.js';
import { getSettings } from './settings.js';
import { paymentMethodsStatus } from './payments/index.js';
import { bkash } from './payments/bkash.js';
import { nagad } from './payments/nagad.js';
import { sslcommerz } from './payments/sslcommerz.js';
import { completeTestPayment, renderTestPage } from './payments/testGateway.js';
import { createOrder, getOrderForCustomer, HttpError, retryPayment } from './orders.js';

const MAX_BODY = 32 * 1024;

// ── helpers ───────────────────────────────────────────────────────────────────
function send(res, status, body, headers = {}) {
  const json = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(json);
}

// After a gateway: send the customer back to their order page. The tracking token
// is kept in their browser (localStorage), so it never appears in this URL.
function redirectToOrder(res, order) {
  // Unknown payment (or an error): the website opens the newest order saved on this device.
  const target = `${env.publicBaseUrl}/#order/${order ? order.order_number : 'latest'}`;
  res.writeHead(303, { Location: target, 'Cache-Control': 'no-store' });
  res.end();
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Request too large.');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  const type = req.headers['content-type'] ?? '';
  if (!raw) return {};
  if (type.includes('application/json')) {
    try { return JSON.parse(raw); } catch { throw new HttpError(400, 'Invalid JSON.'); }
  }
  if (type.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw));
  throw new HttpError(415, 'Unsupported content type.');
}

const clientIp = (req) => (env.trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() : '') || req.socket.remoteAddress || '?';

// Small in-memory rate limiter (per IP + bucket). Use a shared store if you run several instances.
const hits = new Map();
// RATE_LIMIT_SCALE raises every limit (automated tests use a large value).
const SCALE = Math.max(1, Number(process.env.RATE_LIMIT_SCALE) || 1);
function rateLimit(req, bucket, max, windowMs = 60_000) {
  max *= SCALE;
  const key = `${bucket}:${clientIp(req)}`;
  const t = Date.now();
  const list = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
  list.push(t);
  hits.set(key, list);
  if (list.length > max) throw new HttpError(429, 'Too many requests. Please wait a minute and try again.');
}
setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (v.every((x) => t - x > 120_000)) hits.delete(k); }, 60_000).unref();

// ── routes ────────────────────────────────────────────────────────────────────
async function route(req, res, url) {
  const { pathname } = url;
  const m = (re) => pathname.match(re);
  let match;

  if (req.method === 'GET' && pathname === '/api/health') return send(res, 200, { ok: true });

  if (req.method === 'GET' && pathname === '/api/settings') {
    rateLimit(req, 'read', 240);
    const s = getSettings();
    return send(res, 200, {
      name: s.name, currency: s.currency, timezone: s.timezone, contact: s.contact, hours: s.hours, prepTimeMinutes: s.prepTimeMinutes,
      orderTypes: s.orderTypes, charges: s.charges, payments: s.payments,
      paymentMethods: paymentMethodsStatus(s),
      testMode: env.paymentTestMode && !env.production,
    });
  }

  if (req.method === 'POST' && pathname === '/api/orders') {
    rateLimit(req, 'create', 12);
    const body = await readBody(req);
    const result = await createOrder(body, req.headers['idempotency-key']);
    return send(res, result.duplicate ? 200 : 201, result);
  }

  if (req.method === 'GET' && (match = m(/^\/api\/orders\/([A-Z0-9-]{1,32})$/))) {
    rateLimit(req, 'read', 240);
    return send(res, 200, { order: getOrderForCustomer(match[1], req.headers['x-order-token']) });
  }

  if (req.method === 'POST' && (match = m(/^\/api\/orders\/([A-Z0-9-]{1,32})\/payments$/))) {
    rateLimit(req, 'pay', 10);
    const body = await readBody(req);
    return send(res, 200, await retryPayment(match[1], req.headers['x-order-token'], body?.method));
  }

  // bKash returns the customer here with ?paymentID=…&status=success|failure|cancel
  if (req.method === 'GET' && pathname === '/api/payments/bkash/callback') {
    rateLimit(req, 'callback', 60);
    const { order } = await bkash.handleCallback(Object.fromEntries(url.searchParams));
    return redirectToOrder(res, order);
  }

  if (req.method === 'GET' && pathname === '/api/payments/nagad/callback') {
    const { order } = await nagad.handleCallback(Object.fromEntries(url.searchParams));
    return redirectToOrder(res, order);
  }

  if (req.method === 'POST' && (match = m(/^\/api\/payments\/sslcommerz\/return\/(success|fail|cancel)$/))) {
    rateLimit(req, 'callback', 60);
    const { order } = await sslcommerz.handleReturn(match[1], await readBody(req));
    return redirectToOrder(res, order);
  }

  if (req.method === 'POST' && pathname === '/api/payments/sslcommerz/ipn') {
    rateLimit(req, 'callback', 120);
    await sslcommerz.handleReturn('ipn', await readBody(req));
    return send(res, 200, { received: true });
  }

  // Simulated gateway (PAYMENT_TEST_MODE only).
  if ((match = m(/^\/api\/payments\/test\/pay\/([A-Z0-9]{8,40})$/)) && env.paymentTestMode && !env.production) {
    if (req.method === 'GET') {
      const html = renderTestPage(match[1]);
      return html ? send(res, 200, html, { 'X-Robots-Tag': 'noindex' }) : send(res, 404, { error: 'Not found.' });
    }
    if (req.method === 'POST') {
      const body = await readBody(req);
      const { order } = completeTestPayment(match[1], body.outcome);
      return redirectToOrder(res, order);
    }
  }

  if (pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found.' });

  // Production: serve the built website.
  if (env.production && (req.method === 'GET' || req.method === 'HEAD')) return serveStatic(res, pathname);
  return send(res, 404, { error: 'Not found.' });
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.txt': 'text/plain' };
function serveStatic(res, pathname) {
  const dist = path.join(ROOT, 'dist');
  let file = path.normalize(path.join(dist, decodeURIComponent(pathname)));
  if (!file.startsWith(dist)) return send(res, 400, { error: 'Bad path.' });
  if (!existsSync(file) || statSync(file).isDirectory()) file = path.join(dist, 'index.html');
  const immutable = file.includes(`${path.sep}assets${path.sep}`);
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' });
  createReadStream(file).pipe(res);
}

// ── server ────────────────────────────────────────────────────────────────────
export function createServer() {
  return http.createServer(async (req, res) => {
    const started = Date.now();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
      await route(req, res, url);
    } catch (err) {
      const gatewayReturn = /^\/api\/payments\/(bkash|nagad)\/callback$|^\/api\/payments\/sslcommerz\/return\//.test(url?.pathname ?? '');
      if (gatewayReturn && !res.headersSent) {
        // A customer coming back from a gateway always lands on their order, never on raw JSON.
        // The payment stays PENDING and can be re-checked with `npm run admin -- verify`.
        console.error(`[gateway] ${url.pathname}:`, err.message);
        redirectToOrder(res, null);
      } else if (err instanceof HttpError) send(res, err.status, { error: err.message, ...(err.extra ?? {}) });
      else {
        // Log the error itself, never request bodies (they hold names, phones, addresses).
        console.error(`[error] ${req.method} ${url?.pathname ?? '?'}:`, err.message);
        if (!res.headersSent) send(res, 500, { error: 'Something went wrong on our side. Please try again.' });
      }
    } finally {
      // Path only: query strings can carry gateway ids.
      if (!env.production || res.statusCode >= 400) console.log(`${req.method} ${url?.pathname ?? '?'} ${res.statusCode} ${Date.now() - started}ms`);
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(ROOT, 'server', 'index.js')) {
  assertSafeConfig();
  openDb();
  createServer().listen(env.port, () => {
    console.log(`MUsafir CAfe order server on http://localhost:${env.port}${env.paymentTestMode ? '  [PAYMENT TEST MODE: simulated gateway, no real money]' : ''}`);
  });
}

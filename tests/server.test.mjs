// End-to-end API tests against a throwaway database and the SIMULATED test gateway.
// Run: npm test      (no real payment credentials are used or needed)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = mkdtempSync(path.join(tmpdir(), 'musafir-test-'));
Object.assign(process.env, {
  MUSAFIR_SKIP_DOTENV: '1', NODE_ENV: 'test', PAYMENT_TEST_MODE: 'true',
  DB_PATH: path.join(dir, 'test.db'), ORDER_TOKEN_SECRET: 'test-secret-for-automated-tests-only',
  PUBLIC_BASE_URL: 'http://localhost:5173', RATE_LIMIT_SCALE: '100',
});

let server, base, db, settingsMod, ordersMod;
before(async () => {
  db = await import('../server/db.js');
  db.openDb();
  settingsMod = await import('../server/settings.js');
  ordersMod = await import('../server/orders.js');
  const { createServer } = await import('../server/index.js');
  server = createServer();
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
after(() => { server?.close(); db?.closeDb(); rmSync(dir, { recursive: true, force: true }); });

let n = 0;
const key = () => `test-key-${Date.now()}-${++n}-abcdef`;
const margherita = { productId: 'pz-margherita', quantity: 2, selectedOptions: { size: ['large'], crust: ['cheese-burst'], sauce: ['bbq'], toppings: ['mushroom', 'chicken'] } };
const customer = (over = {}) => ({ name: 'Test Customer', phone: '01712 345678', orderType: 'DINE_IN', tableNumber: '7', paymentMethod: 'CASH', instructions: '', ...over });

async function post(p, body, headers = {}) {
  const res = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), redirect: 'manual' });
  return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
}
const order = (body, k = key()) => post('/api/orders', body, { 'Idempotency-Key': k });
const getOrder = async (num, token) => {
  const res = await fetch(`${base}/api/orders/${num}`, { headers: token ? { 'X-Order-Token': token } : {} });
  return { status: res.status, body: await res.json() };
};
const testPay = (url, outcome) => fetch(url.replace('http://localhost:5173', base), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `outcome=${outcome}`, redirect: 'manual' });

test('settings expose methods but no secrets; delivery off by default', async () => {
  const res = await fetch(`${base}/api/settings`);
  const s = await res.json();
  assert.equal(s.orderTypes.DELIVERY.enabled, false);
  assert.equal(s.orderTypes.DELIVERY.fee, null);
  assert.deepEqual(s.paymentMethods.map((m) => m.method), ['CASH', 'BKASH', 'NAGAD', 'ONLINE']);
  assert.ok(s.paymentMethods.find((m) => m.method === 'BKASH').testMode, 'bKash is the labelled test gateway without credentials');
  assert.doesNotMatch(JSON.stringify(s), /app_secret|password|store_passwd|PRIVATE/i);
});

test('empty cart is rejected', async () => {
  const r = await order({ customer: customer(), items: [] });
  assert.equal(r.status, 422);
  assert.match(r.body.fields.items, /empty/);
});

test('invalid phone and missing fields are rejected with field messages', async () => {
  const r = await order({ customer: customer({ phone: '12345', name: '', tableNumber: '' }), items: [margherita] });
  assert.equal(r.status, 422);
  assert.match(r.body.fields.phone, /Bangladesh mobile/);
  assert.match(r.body.fields.name, /Enter your name/);
  assert.match(r.body.fields.tableNumber, /table/);
});

test('missing Idempotency-Key is rejected', async () => {
  const r = await post('/api/orders', { customer: customer(), items: [margherita] });
  assert.equal(r.status, 400);
});

test('dine-in cash order: server prices it, ignores client totals, PENDING + RECEIVED', async () => {
  const tampered = { ...margherita, unitPrice: 1, totalPrice: 2 };
  const r = await order({ customer: customer(), items: [tampered], totals: { total: 1 } });
  assert.equal(r.status, 201);
  const o = r.body.order;
  // 449 + Large 300 + Cheese Burst 120 + BBQ 30 + Mushroom 40 + Chicken 80 = 1019, × 2
  assert.equal(o.items[0].unitPrice, 1019);
  assert.equal(o.totals.subtotal, 2038);
  assert.equal(o.totals.total, 2038); // VAT / service charge not configured
  assert.equal(o.paymentMethod, 'CASH');
  assert.equal(o.paymentStatus, 'PENDING');
  assert.equal(o.orderStatus, 'RECEIVED');
  assert.equal(o.tableNumber, '7');
  assert.equal(o.customer.phone, '017••••5678');
  assert.equal(r.body.next.type, 'confirmation');
  assert.match(o.orderNumber, /^MC-\d{6}-[A-Z0-9]{5}$/);
});

test('unknown option, sold-out item and bad quantity are rejected', async () => {
  let r = await order({ customer: customer(), items: [{ ...margherita, selectedOptions: { ...margherita.selectedOptions, toppings: ['gold-leaf'] } }] });
  assert.equal(r.status, 422);
  r = await order({ customer: customer(), items: [{ productId: 'ck-roast', quantity: 1, selectedOptions: {} }] });
  assert.match(r.body.fields.items, /sold out/);
  r = await order({ customer: customer(), items: [{ ...margherita, quantity: 21 }] });
  assert.equal(r.status, 422);
  r = await order({ customer: customer(), items: [{ ...margherita, selectedOptions: { ...margherita.selectedOptions, crust: [] } }] });
  assert.match(r.body.fields.items, /crust/i);
});

test('takeaway: pickup time validated; ASAP accepted', async () => {
  let r = await order({ customer: customer({ orderType: 'TAKEAWAY', pickupTime: new Date(Date.now() + 60_000).toISOString() }), items: [margherita] });
  assert.equal(r.status, 422);
  assert.match(r.body.fields.pickupTime, /at least 15 minutes/);
  r = await order({ customer: customer({ orderType: 'TAKEAWAY', pickupTime: 'ASAP' }), items: [margherita] });
  assert.equal(r.status, 201);
  const later = new Date(Date.now() + 45 * 60_000).toISOString();
  r = await order({ customer: customer({ orderType: 'TAKEAWAY', pickupTime: later }), items: [margherita] });
  assert.equal(r.status, 201);
  assert.equal(r.body.order.pickupTime, later);
});

test('delivery is refused until configured, then charges the configured fee', async () => {
  const body = { customer: customer({ orderType: 'DELIVERY', address: 'House 12, Road 5, near the mosque', area: 'Dhanmondi' }), items: [margherita] };
  let r = await order(body);
  assert.equal(r.status, 422);
  assert.match(r.body.fields.orderType, /Delivery is not available/);
  settingsMod.setSetting('orderTypes.DELIVERY.enabled', true);
  settingsMod.setSetting('orderTypes.DELIVERY.fee', 70);
  try {
    r = await order(body);
    assert.equal(r.status, 201);
    assert.equal(r.body.order.totals.deliveryFee, 70);
    assert.equal(r.body.order.totals.total, 2038 + 70);
  } finally {
    settingsMod.clearSetting('orderTypes.DELIVERY.enabled');
    settingsMod.clearSetting('orderTypes.DELIVERY.fee');
  }
});

test('VAT / service charge apply only when configured', async () => {
  settingsMod.setSetting('charges.vat.rate', 0.05);
  try {
    const r = await order({ customer: customer(), items: [margherita] });
    assert.equal(r.body.order.totals.vat, Math.round(2038 * 0.05));
    assert.equal(r.body.order.totals.total, 2038 + Math.round(2038 * 0.05));
  } finally { settingsMod.clearSetting('charges.vat.rate'); }
});

test('duplicate checkout (refresh / retry) returns the same order once', async () => {
  const k = key();
  const body = { customer: customer(), items: [margherita] };
  const a = await order(body, k);
  const [b, c] = await Promise.all([order(body, k), order(body, k)]);
  assert.equal(a.status, 201);
  assert.equal(b.status, 200);
  assert.equal(c.status, 200);
  assert.equal(b.body.order.orderNumber, a.body.order.orderNumber);
  assert.equal(c.body.order.orderNumber, a.body.order.orderNumber);
  assert.equal(b.body.token, a.body.token);
  const count = db.getDb().prepare('SELECT COUNT(*) AS n FROM orders WHERE idempotency_key = ?').get(k).n;
  assert.equal(count, 1);
  const changed = await order({ ...body, customer: customer({ tableNumber: '9' }) }, k);
  assert.equal(changed.status, 409);
});

test('order lookup needs the token; wrong token looks like "not found"', async () => {
  const r = await order({ customer: customer(), items: [margherita] });
  const num = r.body.order.orderNumber;
  assert.equal((await getOrder(num)).status, 404);
  assert.equal((await getOrder(num, 'x'.repeat(43))).status, 404);
  const ok = await getOrder(num, r.body.token);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.order.orderNumber, num);
});

test('online payment: PENDING until the (test) gateway confirms; then PAID', async () => {
  const r = await order({ customer: customer({ paymentMethod: 'BKASH' }), items: [margherita] });
  assert.equal(r.status, 201);
  assert.equal(r.body.order.paymentStatus, 'PENDING');
  assert.equal(r.body.next.type, 'redirect');
  assert.match(r.body.next.url, /\/api\/payments\/test\/pay\//);
  // A retried checkout gets the same gateway page, not a second payment.
  const page = await fetch(r.body.next.url.replace('http://localhost:5173', base));
  assert.match(await page.text(), /TEST MODE · no real money/);
  const res = await testPay(r.body.next.url, 'paid');
  assert.equal(res.status, 303);
  assert.match(res.headers.get('location'), new RegExp(`#order/${r.body.order.orderNumber}$`));
  const o = (await getOrder(r.body.order.orderNumber, r.body.token)).body.order;
  assert.equal(o.paymentStatus, 'PAID');
  assert.equal(o.orderStatus, 'RECEIVED', 'paying never advances the kitchen status');
  // Replaying a "fail" afterwards cannot undo a verified payment.
  await testPay(r.body.next.url, 'fail');
  assert.equal((await getOrder(r.body.order.orderNumber, r.body.token)).body.order.paymentStatus, 'PAID');
});

test('payment failure and cancel; retry with cash; paid orders cannot be retried', async () => {
  const r = await order({ customer: customer({ paymentMethod: 'ONLINE' }), items: [margherita] });
  await testPay(r.body.next.url, 'fail');
  let o = (await getOrder(r.body.order.orderNumber, r.body.token)).body.order;
  assert.equal(o.paymentStatus, 'FAILED');
  assert.equal(o.canRetryPayment, true);

  const retry = await post(`/api/orders/${o.orderNumber}/payments`, { method: 'NAGAD' }, { 'X-Order-Token': r.body.token });
  assert.equal(retry.status, 200);
  await testPay(retry.body.next.url, 'cancel');
  o = (await getOrder(o.orderNumber, r.body.token)).body.order;
  assert.equal(o.paymentStatus, 'CANCELLED');

  const cash = await post(`/api/orders/${o.orderNumber}/payments`, { method: 'CASH' }, { 'X-Order-Token': r.body.token });
  assert.equal(cash.body.order.paymentMethod, 'CASH');
  assert.equal(cash.body.order.paymentStatus, 'PENDING');
  const again = await post(`/api/orders/${o.orderNumber}/payments`, { method: 'CASH' }, { 'X-Order-Token': r.body.token });
  assert.equal(again.status, 409);
  const noToken = await post(`/api/orders/${o.orderNumber}/payments`, { method: 'CASH' });
  assert.equal(noToken.status, 404);
});

test('forged gateway callbacks change nothing', async () => {
  const res = await fetch(`${base}/api/payments/bkash/callback?paymentID=FORGED123&status=success`, { redirect: 'manual' });
  assert.equal(res.status, 303);
  assert.match(res.headers.get('location'), /#order\/latest$/);
  const ssl = await fetch(`${base}/api/payments/sslcommerz/ipn`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'tran_id=NOPE&status=VALID&val_id=x&amount=1' });
  assert.equal(ssl.status, 200);
  const paid = db.getDb().prepare("SELECT COUNT(*) AS n FROM payments WHERE status = 'PAID' AND provider <> 'test'").get().n;
  assert.equal(paid, 0);
});

test('order status moves forward only; tracking shows backend history', async () => {
  const r = await order({ customer: customer(), items: [margherita] });
  const num = r.body.order.orderNumber;
  ordersMod.setOrderStatus(num, 'CONFIRMED');
  ordersMod.setOrderStatus(num, 'PREPARING');
  assert.throws(() => ordersMod.setOrderStatus(num, 'RECEIVED'), /Cannot move/);
  const o = (await getOrder(num, r.body.token)).body.order;
  assert.equal(o.orderStatus, 'PREPARING');
  assert.deepEqual(o.statusHistory.map((h) => h.status), ['RECEIVED', 'CONFIRMED', 'PREPARING']);
  ordersMod.recordCashReceived(num);
  assert.equal((await getOrder(num, r.body.token)).body.order.paymentStatus, 'PAID');
});

test('database constraints hold even if application checks were bypassed', () => {
  const conn = db.getDb();
  assert.throws(() => conn.prepare("UPDATE orders SET total = total + 1 WHERE rowid = (SELECT MIN(rowid) FROM orders)").run(), /CHECK/);
  assert.throws(() => conn.prepare("UPDATE orders SET payment_status = 'MAYBE' WHERE rowid = (SELECT MIN(rowid) FROM orders)").run(), /CHECK/);
});

test('oversized and malformed bodies are refused safely', async () => {
  const big = await fetch(`${base}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key() }, body: 'x'.repeat(40_000) });
  assert.equal(big.status, 413);
  const bad = await fetch(`${base}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key() }, body: '{nope' });
  assert.equal(bad.status, 400);
});

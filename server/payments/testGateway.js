// SIMULATED PAYMENT GATEWAY — local development and automated tests only.
//
// Enabled only with PAYMENT_TEST_MODE=true, refused when NODE_ENV=production, and
// only stands in for a method whose real gateway is not configured. Every screen it
// shows says TEST MODE and that no real money moves. It exists so the pending /
// paid / failed / cancelled paths can be exercised end to end without real credentials.
import { env } from '../env.js';
import { getOrderById, getPaymentByReference, logEvent, markCancelled, markFailed, markPaidVerified } from './ledger.js';
import { attachGatewaySession } from './ledger.js';
import { randomBytes } from 'node:crypto';

const names = { BKASH: 'bKash', NAGAD: 'Nagad', ONLINE: 'Online payment' };

export function testGatewayFor(method) {
  return {
    id: 'test',
    method,
    label: `${names[method]} (test mode)`,
    testMode: true,
    ready: () => ({ ok: env.paymentTestMode && !env.production }),
    async initiate({ payment }) {
      const url = `${env.publicBaseUrl}/api/payments/test/pay/${payment.reference}`;
      attachGatewaySession(payment.id, { providerPaymentId: `TEST-${payment.reference}`, redirectUrl: url });
      return { redirectUrl: url };
    },
    async reconcile() {},
  };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function renderTestPage(reference) {
  const payment = getPaymentByReference(reference);
  if (!payment || payment.provider !== 'test') return null;
  const order = getOrderById(payment.order_id);
  const done = payment.status !== 'PENDING';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TEST MODE · simulated payment</title><meta name="robots" content="noindex">
<style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#140d09;color:#f1e4cc;display:grid;place-items:center;min-height:100vh;padding:20px}
main{max-width:420px;width:100%;border:2px dashed #e8963a;border-radius:14px;padding:24px;background:#23150e}
.badge{display:inline-block;background:#e8963a;color:#140d09;font-weight:700;padding:4px 10px;border-radius:999px;font-size:13px}
h1{font-size:22px;margin:14px 0 6px}p{color:#bfae93;margin:0 0 14px}dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:0 0 20px}dt{color:#bfae93}dd{margin:0;text-align:right;font-weight:600}
form{display:grid;gap:10px}button{font:inherit;font-weight:600;padding:12px;border-radius:999px;border:1px solid #3a251a;cursor:pointer}
.ok{background:#e8963a;color:#140d09;border:0}.bad{background:transparent;color:#f1e4cc}</style></head>
<body><main><span class="badge">TEST MODE · no real money</span>
<h1>Simulated ${esc(names[payment.method])} payment</h1>
<p>This page stands in for the real payment gateway during development. Nothing is charged.</p>
<dl><dt>Order</dt><dd>${esc(order.order_number)}</dd><dt>Amount</dt><dd>${payment.amount} BDT</dd><dt>Status</dt><dd>${esc(payment.status)}</dd></dl>
${done ? `<p>This test payment is already ${esc(payment.status.toLowerCase())}.</p><a href="${esc(`${env.publicBaseUrl}/#order/${order.order_number}`)}" style="color:#e8963a">Back to your order</a>` : `
<form method="post" action="/api/payments/test/pay/${esc(reference)}">
<button class="ok" name="outcome" value="paid">Simulate successful payment</button>
<button class="bad" name="outcome" value="fail">Simulate failed payment</button>
<button class="bad" name="outcome" value="cancel">Simulate cancel</button>
<button class="bad" name="outcome" value="leave">Leave it pending</button></form>`}
</main></body></html>`;
}

// The "provider confirmation" for the simulated gateway is its own server-side record.
export function completeTestPayment(reference, outcome) {
  const payment = getPaymentByReference(reference);
  if (!payment || payment.provider !== 'test') return { order: null };
  const order = getOrderById(payment.order_id);
  if (payment.status !== 'PENDING') return { order };
  logEvent(payment.id, 'test_outcome', { outcome });
  if (outcome === 'paid') markPaidVerified(payment, { trxId: `TEST${randomBytes(5).toString('hex').toUpperCase()}`, amount: payment.amount, currency: 'BDT', detail: { source: 'test-gateway' } });
  else if (outcome === 'fail') markFailed(payment, 'Simulated failure (test mode).', { source: 'test-gateway' });
  else if (outcome === 'cancel') markCancelled(payment, { source: 'test-gateway' });
  return { order };
}

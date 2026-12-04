// SSLCOMMERZ hosted payment page (cards, mobile banking, net banking) — "Online payment".
// Contract from the official docs, developer.sslcommerz.com/doc/v4 (read 2026-12-04):
//   Session:     POST {host}/gwprocess/v4/api.php            → status 'SUCCESS', GatewayPageURL, sessionkey
//   Validation:  GET  {host}/validator/api/validationserverAPI.php?val_id&store_id&store_passwd&format=json
//                → status 'VALID' | 'VALIDATED' (success) | 'INVALID_TRANSACTION' …, tran_id, amount, currency
//   Query:       GET  {host}/validator/api/merchantTransIDvalidationAPI.php?tran_id&store_id&store_passwd
//   IPN:         POST to ipn_url with status, tran_id, val_id, amount, currency …
// Hosts: sandbox.sslcommerz.com (sandbox) / securepay.sslcommerz.com (live).
//
// The customer's browser POSTs to our success/fail/cancel URLs. Those posts are NOT
// trusted: we always call the Validation (or Query) API before changing anything.
// Card details are entered on SSLCOMMERZ's page and never reach this server.
import { env } from '../env.js';
import { attachGatewaySession, getOrderById, getPaymentByReference, logEvent, markCancelled, markFailed, markPaidVerified } from './ledger.js';
import { getDb } from '../db.js';

const cfg = env.sslcommerz;
const host = () => (cfg.sandbox ? 'https://sandbox.sslcommerz.com' : 'https://securepay.sslcommerz.com');
const TIMEOUT = 30_000;

export const sslcommerz = {
  id: 'sslcommerz',
  method: 'ONLINE',
  label: 'SSLCOMMERZ',
  testMode: false,
  ready() {
    if (!cfg.storeId || !cfg.storePassword) return { ok: false, reason: 'Online payment gateway credentials are not configured yet.' };
    if (!cfg.fallbackEmail || !cfg.fallbackAddress) return { ok: false, reason: 'SSLCOMMERZ contact fields (SSLCZ_FALLBACK_EMAIL / _ADDRESS) are not set.' };
    return { ok: true };
  },

  async initiate({ order, payment }) {
    const customer = getDb().prepare('SELECT name, phone FROM customers WHERE id = ?').get(order.customer_id);
    const base = `${env.publicBaseUrl}/api/payments/sslcommerz`;
    const form = new URLSearchParams({
      store_id: cfg.storeId,
      store_passwd: cfg.storePassword,
      total_amount: payment.amount.toFixed(2),
      currency: 'BDT',
      tran_id: payment.reference,
      success_url: `${base}/return/success`,
      fail_url: `${base}/return/fail`,
      cancel_url: `${base}/return/cancel`,
      ipn_url: `${base}/ipn`,
      cus_name: customer.name,
      cus_email: cfg.fallbackEmail,
      cus_add1: order.delivery_address ?? cfg.fallbackAddress,
      cus_city: cfg.fallbackCity,
      cus_postcode: cfg.fallbackPostcode,
      cus_country: 'Bangladesh',
      cus_phone: customer.phone,
      shipping_method: 'NO',
      product_name: `MUsafir CAfe order ${order.order_number}`.slice(0, 255),
      product_category: 'Food',
      product_profile: 'general',
    });
    const res = await fetch(`${host()}/gwprocess/v4/api.php`, { method: 'POST', body: form, signal: AbortSignal.timeout(TIMEOUT) });
    const data = await res.json().catch(() => ({}));
    if (data.status !== 'SUCCESS' || !data.GatewayPageURL) {
      logEvent(payment.id, 'create_failed', { status: data.status, reason: data.failedreason });
      throw new Error('Online payment session could not be created.');
    }
    attachGatewaySession(payment.id, { providerPaymentId: data.sessionkey, redirectUrl: data.GatewayPageURL });
    return { redirectUrl: data.GatewayPageURL };
  },

  // POST /api/payments/sslcommerz/return/:result   and   POST /api/payments/sslcommerz/ipn
  async handleReturn(result, body) {
    const payment = getPaymentByReference(body?.tran_id);
    if (!payment || payment.provider !== 'sslcommerz') return { order: null };
    const order = getOrderById(payment.order_id);
    if (payment.status !== 'PENDING') return { order };
    logEvent(payment.id, result === 'ipn' ? 'ipn' : `return_${result}`, { status: body.status, tran_id: body.tran_id });

    // Find a val_id to validate: the posted one, or — when the customer came back via
    // fail/cancel — any successful one the gateway knows for our tran_id.
    let valId = typeof body.val_id === 'string' ? body.val_id : null;
    if (!valId) {
      try {
        const q = await getJson(`${host()}/validator/api/merchantTransIDvalidationAPI.php`, { tran_id: payment.reference, format: 'json' });
        valId = (q.element ?? []).find((e) => e.status === 'VALID' || e.status === 'VALIDATED')?.val_id ?? null;
      } catch (err) { logEvent(payment.id, 'query_error', { reason: err.message }); return { order }; }
    }

    if (valId) {
      let v;
      try {
        v = await getJson(`${host()}/validator/api/validationserverAPI.php`, { val_id: valId, format: 'json' });
      } catch (err) { logEvent(payment.id, 'validation_error', { reason: err.message }); return { order }; }
      if ((v.status === 'VALID' || v.status === 'VALIDATED') && v.tran_id === payment.reference) {
        markPaidVerified(payment, { trxId: v.bank_tran_id || valId, amount: v.amount, currency: v.currency_type || v.currency, detail: v });
        return { order };
      }
      logEvent(payment.id, 'validation_rejected', { status: v.status });
    }

    if (result === 'cancel' || body.status === 'CANCELLED') markCancelled(payment, { source: 'sslcommerz' });
    else if (result === 'fail' || ['FAILED', 'EXPIRED', 'INVALID_TRANSACTION'].includes(body.status)) markFailed(payment, 'The online payment was not completed.', { status: body.status });
    // success return without a valid validation: stays PENDING for staff to reconcile.
    return { order };
  },

  async reconcile(payment) {
    await this.handleReturn('reconcile', { tran_id: payment.reference });
  },
};

async function getJson(url, params) {
  const qs = new URLSearchParams({ ...params, store_id: cfg.storeId, store_passwd: cfg.storePassword });
  const res = await fetch(`${url}?${qs}`, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`SSLCOMMERZ HTTP ${res.status}`);
  return res.json();
}

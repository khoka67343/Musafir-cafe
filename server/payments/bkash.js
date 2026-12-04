// bKash Tokenized Checkout (v2) — one-time payment ("without agreement").
// Contract taken from the official developer portal, developer.bka.sh, read 2026-12-04:
//   POST {base}/auth/grant-token     headers: username, password      body: app_key, app_secret
//   POST {base}/payment/create       headers: Authorization (id_token), X-App-Key
//        body: payerReference, callbackURL, amount, currency 'BDT', intent 'sale', merchantInvoiceNumber
//        → paymentId, bKashURL (redirect the customer), transactionStatus 'Initiated'
//   callback: {callbackURL}?paymentID=…&status=success|failure|cancel&signature=…
//   POST {base}/payment/execute      body: paymentId → transactionStatus 'Completed', trxId, amount, currency
//   POST {base}/query/payment        body: paymentId → transactionStatus, trxId, amount …
// Sandbox base: https://tokenized.sandbox.bka.sh/v2/tokenized-checkout
// The PRODUCTION base URL is issued by bKash at go-live; set BKASH_BASE_URL. Not guessed here.
//
// A payment is marked PAID only when Execute (or Query) returns transactionStatus
// 'Completed' for OUR paymentId with the exact amount, currency and invoice number.
import { env } from '../env.js';
import {
  attachGatewaySession, getOrderById, getPaymentByProviderId, logEvent, markCancelled, markFailed, markPaidVerified,
} from './ledger.js';

const cfg = env.bkash;
const TIMEOUT = 30_000; // bKash: if Execute does not answer in 30 s, use Query Payment

export const bkash = {
  id: 'bkash',
  method: 'BKASH',
  label: 'bKash',
  testMode: false,
  ready() {
    const ok = cfg.username && cfg.password && cfg.appKey && cfg.appSecret && cfg.baseUrl;
    return ok ? { ok: true } : { ok: false, reason: 'bKash merchant credentials are not configured yet.' };
  },

  async initiate({ order, payment }) {
    const res = await call('/payment/create', {
      payerReference: order.order_number,
      callbackURL: `${env.publicBaseUrl}/api/payments/bkash/callback`,
      amount: payment.amount.toFixed(2),
      currency: 'BDT',
      intent: 'sale',
      merchantInvoiceNumber: payment.reference,
    });
    const paymentId = res.paymentId ?? res.paymentID;
    const url = res.bKashURL ?? res.bkashURL;
    if (!paymentId || !url) {
      logEvent(payment.id, 'create_failed', res);
      throw new Error('bKash did not create the payment.');
    }
    attachGatewaySession(payment.id, { providerPaymentId: paymentId, redirectUrl: url });
    return { redirectUrl: url };
  },

  // GET /api/payments/bkash/callback?paymentID=…&status=…
  async handleCallback(query) {
    const payment = getPaymentByProviderId('bkash', query.paymentID);
    if (!payment) return { order: null };
    const order = getOrderById(payment.order_id);
    if (payment.status !== 'PENDING') return { order };
    logEvent(payment.id, 'callback', { status: query.status });

    if (query.status === 'cancel') { markCancelled(payment, { source: 'bkash-callback' }); return { order }; }
    if (query.status !== 'success') { markFailed(payment, 'bKash reported the payment as failed.', { source: 'bkash-callback', status: query.status }); return { order }; }

    // Success callback: confirm with bKash itself.
    let result;
    try {
      result = await call('/payment/execute', { paymentId: payment.provider_payment_id });
    } catch (err) {
      logEvent(payment.id, 'execute_error', { reason: err.message });
    }
    if (!result || result.transactionStatus !== 'Completed') {
      // Execute timed out, errored or was already completed: ask bKash for the truth.
      try { result = await call('/query/payment', { paymentId: payment.provider_payment_id }); } catch (err) {
        logEvent(payment.id, 'query_error', { reason: err.message });
        return { order }; // stays PENDING; staff can reconcile with `npm run admin -- verify`
      }
    }
    await settleFrom(payment, result);
    return { order };
  },

  // Re-check a PENDING payment with bKash (used by the admin "verify" command).
  async reconcile(payment) {
    if (!payment.provider_payment_id) return;
    const result = await call('/query/payment', { paymentId: payment.provider_payment_id });
    await settleFrom(payment, result);
  },
};

async function settleFrom(payment, result) {
  const status = result?.transactionStatus;
  const invoiceOk = (result?.merchantInvoiceNumber ?? result?.merchantInvoice) === payment.reference;
  if (status === 'Completed' && invoiceOk && (result.paymentId ?? result.paymentID) === payment.provider_payment_id) {
    markPaidVerified(payment, { trxId: result.trxId, amount: result.amount, currency: result.currency, detail: result });
  } else if (status === 'Completed') {
    logEvent(payment.id, 'verification_mismatch', { ...result, reason: 'invoice or paymentId mismatch' });
    markFailed(payment, 'Payment could not be verified.', result);
  } else if (status === 'Initiated' || result?.externalCode) {
    markFailed(payment, 'The bKash payment was not completed.', result);
  }
  // Any other status (e.g. still processing) leaves the payment PENDING.
}

// ── token handling ────────────────────────────────────────────────────────────
// bKash allows at most 2 grant/refresh calls per hour, so the id_token is cached
// until shortly before it expires (expires_in defaults to 3600 s).
let token = null;

async function idToken() {
  if (token && token.expiresAt > Date.now()) return token.value;
  const res = await post('/auth/grant-token', { app_key: cfg.appKey, app_secret: cfg.appSecret }, {
    username: cfg.username, password: cfg.password,
  });
  if (res.statusCode !== '0000' || !res.id_token) throw new Error(`bKash token grant failed (${res.statusCode ?? 'no status'}).`);
  const ttl = Number(res.expires_in) || 3600;
  token = { value: res.id_token, expiresAt: Date.now() + (ttl - 300) * 1000 };
  return token.value;
}

async function call(path, body) {
  return post(path, body, { Authorization: await idToken(), 'X-App-Key': cfg.appKey });
}

async function post(path, body, headers) {
  const res = await fetch(cfg.baseUrl + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !data.externalCode && !data.statusCode) throw new Error(`bKash HTTP ${res.status}`);
  return data;
}

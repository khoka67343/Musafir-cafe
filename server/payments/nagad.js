// Nagad merchant payment — INTEGRATION SCAFFOLD, NOT ACTIVE.
//
// Nagad does not publish its merchant API documentation openly; it is provided to
// merchants during onboarding (with the sandbox URL, merchant ID, RSA key pair and
// Nagad's public key). Because that official kit was not available while building
// this, the API calls below are intentionally NOT implemented — writing them from
// third-party blog posts would risk an integration that silently misbehaves with money.
//
// What is ready:
//   - configuration (NAGAD_MERCHANT_ID, NAGAD_BASE_URL, NAGAD_MERCHANT_PRIVATE_KEY, NAGAD_PUBLIC_KEY)
//   - the provider shape used by every gateway (ready / initiate / handleCallback / reconcile)
//   - the callback route  GET /api/payments/nagad/callback
//   - the ledger rules: only a server-side verification may mark a payment PAID
//
// To activate: implement initiate(), handleCallback() and reconcile() from the official
// Nagad merchant API document (initialise → complete → redirect → verify), verify each
// step in the Nagad sandbox, then set NAGAD_IMPLEMENTED = true.
import { env } from '../env.js';

const NAGAD_IMPLEMENTED = false;

export const nagad = {
  id: 'nagad',
  method: 'NAGAD',
  label: 'Nagad',
  testMode: false,
  ready() {
    if (!NAGAD_IMPLEMENTED) return { ok: false, reason: 'Nagad is not connected yet (waiting for the official merchant API kit).' };
    const c = env.nagad;
    if (!c.merchantId || !c.baseUrl || !c.merchantPrivateKey || !c.nagadPublicKey) return { ok: false, reason: 'Nagad merchant credentials are not configured yet.' };
    return { ok: true };
  },
  async initiate() { throw new Error('Nagad integration is not implemented.'); },
  async handleCallback() { return { order: null }; },
  async reconcile() {},
};

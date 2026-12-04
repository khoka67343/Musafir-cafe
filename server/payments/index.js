// Payment provider registry.
//
// Every provider implements the same interface, so adding a gateway (e.g. another
// online payment provider) means writing one file and listing it here:
//   id, method, label, testMode
//   ready()                       → { ok, reason? }   credentials present & integration complete
//   initiate({ order, payment })  → { redirectUrl }   server-side session creation (online methods)
//   reconcile(payment)            → re-check a PENDING payment with the provider
// Callback/return handlers are wired in server/index.js.
import { env } from '../env.js';
import { paymentMethodLabels } from '../../src/config/restaurant.js';
import { bkash } from './bkash.js';
import { nagad } from './nagad.js';
import { sslcommerz } from './sslcommerz.js';
import { testGatewayFor } from './testGateway.js';

const cash = {
  id: 'cash', method: 'CASH', label: 'Cash', testMode: false,
  ready: () => ({ ok: true }),
  // No gateway: the payment stays PENDING until staff record that the cash was received.
};

const real = { CASH: cash, BKASH: bkash, NAGAD: nagad, ONLINE: sslcommerz };
export const providersById = { cash, bkash, nagad, sslcommerz };

// The provider that will handle a method right now, or null when it is unavailable.
export function providerFor(method) {
  const p = real[method];
  if (!p) return null;
  if (p.ready().ok) return p;
  if (method !== 'CASH' && env.paymentTestMode && !env.production) return testGatewayFor(method);
  return null;
}

// Public status of every method, for the checkout page. Never includes secrets.
export function paymentMethodsStatus(settings) {
  return Object.keys(real).map((method) => {
    const enabled = !!settings.payments?.[method]?.enabled;
    const provider = enabled ? providerFor(method) : null;
    return {
      method,
      label: paymentMethodLabels[method],
      available: !!provider,
      testMode: !!provider?.testMode,
      reason: !enabled ? 'Not offered by the restaurant.' : provider ? null : real[method].ready().reason,
    };
  });
}

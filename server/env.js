// Server configuration from environment variables (.env in development).
// Secrets are read ONLY here, on the server. Nothing in this file is sent to browsers.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile) && !process.env.MUSAFIR_SKIP_DOTENV) process.loadEnvFile(envFile);

const str = (k, d = '') => (process.env[k] ?? d).trim();
const bool = (k) => /^(1|true|yes)$/i.test(str(k));

export const env = {
  production: str('NODE_ENV') === 'production',
  port: Number(str('PORT', '8787')) || 8787,
  // Public URL customers reach the site on — used to build gateway callback URLs.
  publicBaseUrl: str('PUBLIC_BASE_URL', 'http://localhost:5173').replace(/\/$/, ''),
  dbPath: path.resolve(ROOT, str('DB_PATH', 'data/musafir.db')),
  trustProxy: bool('TRUST_PROXY'),

  // Simulated gateway for local testing. Clearly labelled; refused in production.
  paymentTestMode: bool('PAYMENT_TEST_MODE'),

  bkash: {
    baseUrl: str('BKASH_BASE_URL', 'https://tokenized.sandbox.bka.sh/v2/tokenized-checkout').replace(/\/$/, ''),
    username: str('BKASH_USERNAME'),
    password: str('BKASH_PASSWORD'),
    appKey: str('BKASH_APP_KEY'),
    appSecret: str('BKASH_APP_SECRET'),
  },
  sslcommerz: {
    sandbox: str('SSLCZ_MODE', 'sandbox') !== 'live',
    storeId: str('SSLCZ_STORE_ID'),
    storePassword: str('SSLCZ_STORE_PASSWORD'),
    // SSLCOMMERZ requires customer e-mail/address fields; we do not collect e-mail,
    // so the merchant's own contact is sent instead (see docs/PHASE3_SETUP.md).
    fallbackEmail: str('SSLCZ_FALLBACK_EMAIL'),
    fallbackAddress: str('SSLCZ_FALLBACK_ADDRESS'),
    fallbackCity: str('SSLCZ_FALLBACK_CITY', 'Dhaka'),
    fallbackPostcode: str('SSLCZ_FALLBACK_POSTCODE', '1000'),
  },
  nagad: {
    merchantId: str('NAGAD_MERCHANT_ID'),
    baseUrl: str('NAGAD_BASE_URL'),
    merchantPrivateKey: str('NAGAD_MERCHANT_PRIVATE_KEY'),
    nagadPublicKey: str('NAGAD_PUBLIC_KEY'),
  },
};

export function assertSafeConfig() {
  if (env.production && env.paymentTestMode) {
    throw new Error('PAYMENT_TEST_MODE must not be enabled when NODE_ENV=production.');
  }
  if (env.production && !env.publicBaseUrl.startsWith('https://')) {
    throw new Error('PUBLIC_BASE_URL must be https:// in production (payment callbacks).');
  }
}

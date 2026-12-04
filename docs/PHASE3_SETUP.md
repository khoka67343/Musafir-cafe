# MUsafir CAfe — Phase 3: checkout, payments and order tracking

This guide covers how the ordering system is put together, how to run it locally, and
what has to happen before any payment method takes real money.

> **Status:** no payment gateway is live. bKash and SSLCOMMERZ are implemented against
> their published sandbox APIs but have **not** been exercised with real merchant
> credentials. Nagad is a disabled placeholder. Cash orders work end to end.

---

## 1. How it fits together

```
Browser (Vite + React)                 Order server (Node 22, no extra packages)
──────────────────────                 ─────────────────────────────────────────
#checkout  ── POST /api/orders ──────▶ validate → re-price every line from the menu
            (Idempotency-Key header)   → one SQLite transaction: customer, order,
                                         items, options, payment (PENDING), history
           ◀── order number + token ── → start payment with the provider
#order/NUM ── GET /api/orders/NUM ───▶ needs the X-Order-Token header (404 otherwise)
                                       
Gateway ──── callback / IPN ─────────▶ server asks the provider to verify the payment
                                       → PAID only if provider confirms + amount and
                                         currency match exactly
```

* **Prices are always recalculated on the server** (`src/lib/orderPricing.js`, shared with
  the browser for display only). Totals sent by the browser are ignored.
* **Duplicate protection:** the browser keeps one Idempotency-Key per checkout attempt.
  Re-submitting the same order (refresh, double tap, network retry) returns the original
  order; reusing a key with a different cart is refused (409).
* **Order access:** every order has an unguessable tracking token (HMAC of the order id;
  only its SHA-256 is stored). Order numbers alone reveal nothing.
* **Statuses** are only changed by staff (see the admin tool) or by verified provider
  responses. Nothing is advanced automatically and the tracking page shows the real
  status, re-checked every 20 seconds while open.

### Files

| Area | Files |
|---|---|
| Restaurant configuration | `src/config/restaurant.js` |
| Pricing and validation (shared) | `src/lib/orderPricing.js`, `src/lib/checkoutValidation.js`, `src/lib/pricing.js` |
| Server | `server/index.js`, `server/orders.js`, `server/db.js`, `server/settings.js`, `server/env.js` |
| Payments | `server/payments/{index,ledger,bkash,sslcommerz,nagad,testGateway}.js` (cash needs no provider; it is recorded in the ledger) |
| Database schema | `server/migrations/001_init.sql` |
| Website | `src/components/order/{Checkout,OrderPage,TotalsList}.jsx`, `src/lib/api.js`, `src/styles/checkout.css` |
| Tools and tests | `scripts/admin.mjs`, `scripts/dev.mjs`, `tests/*.test.mjs` |

---

## 2. Database

The project had no existing database (no Supabase), so Phase 3 uses **SQLite through
Node's built-in `node:sqlite`** — no new dependency, one file at `data/musafir.db`
(git-ignored). Migrations run automatically at start-up and are recorded in
`schema_migrations`; they only ever add, never drop or reset.

Tables: `customers`, `orders`, `order_items`, `order_item_options`, `payments`,
`payment_events`, `order_status_history`, `restaurant_settings`.

Integrity is enforced by the database itself, not just the code: CHECK constraints on
every status and type, `total = subtotal + delivery + VAT + service`, `line_total =
unit_price × quantity`, Bangladeshi phone format, dine-in requires a table, delivery
requires an address; UNIQUE order numbers, idempotency keys, payment references and
provider transaction ids.

**Moving to Postgres / Supabase later:** the SQL is deliberately portable (TEXT ids,
integer taka amounts, CHECK constraints, no SQLite-only types). Port the migration,
swap `server/db.js` for a Postgres client and keep the server as the only writer —
do not let the browser write to order tables directly.

**Back-ups:** copy `data/musafir.db` (with the server stopped, or use `sqlite3 .backup`).

---

## 3. Environment variables

Copy `.env.example` to `.env` and fill it in. Everything is read by the server only;
nothing here reaches the website bundle.

| Variable | Needed for | Notes |
|---|---|---|
| `NODE_ENV` | all | `production` on the live server |
| `PORT` | all | API port (default 8787) |
| `PUBLIC_BASE_URL` | gateways | Public https address; gateways send customers back here |
| `DB_PATH` | all | Default `data/musafir.db` |
| `ORDER_TOKEN_SECRET` | production | 32+ random bytes. In development a secret is generated into `data/.order-token-secret` |
| `TRUST_PROXY` | behind a proxy | Only if a proxy you control sets X-Forwarded-For |
| `PAYMENT_TEST_MODE` | local testing | `true` = simulated gateway, clearly labelled. **Refused in production** |
| `BKASH_*` | bKash | Base URL, username, password, app key, app secret |
| `SSLCZ_*` | Online payment | Mode, store id, store password, fallback contact fields |
| `NAGAD_*` | (future) | Not used until Nagad is implemented |

The server refuses to start in production without an https `PUBLIC_BASE_URL`, and with
`PAYMENT_TEST_MODE=true`.

---

## 4. Restaurant settings (owner-editable)

Defaults live in `src/config/restaurant.js`. Real details that were not provided are
left empty on purpose (`null`), and the site hides anything that is not configured:

* **Contact phone, e-mail, address, opening hours** — empty → the order page shows a
  "contact the café" placeholder.
* **Preparation time** — empty → no ready-time estimate is shown.
* **Delivery** — disabled until a fee and delivery areas are set.
* **VAT / service charge** — 0 → not shown.

Change them without editing code (stored in the `restaurant_settings` table):

```powershell
npm run admin -- settings
npm run admin -- settings set contact.phone '"01XXXXXXXXX"'
npm run admin -- settings set prepTimeMinutes 25
npm run admin -- settings set orderTypes.DELIVERY '{"enabled":true,"fee":60,"areas":["Area A","Area B"],"minimumOrder":null}'
npm run admin -- settings set charges.vat '{"rate":0.05,"label":"VAT"}'
npm run admin -- settings unset orderTypes.DELIVERY
```

Values are JSON. Use only the café's real figures.

---

## 5. Payment providers

### Cash
Always available. The order starts as payment **PENDING**; staff record the money with
`npm run admin -- cash-received <ORDER>`.

### bKash (Tokenized Checkout v2)
1. Apply for a bKash merchant account and Tokenized Checkout access through bKash.
2. bKash issues **sandbox** credentials: username, password, app key, app secret. Put them
   in `.env` with the sandbox `BKASH_BASE_URL` shown in `.env.example`.
3. Set `PUBLIC_BASE_URL` to an address bKash can redirect to; the callback is
   `<PUBLIC_BASE_URL>/api/payments/bkash/callback`.
4. Test success, failure, cancel and insufficient balance with bKash's sandbox wallets.
5. Complete bKash's go-live review; they issue **production** credentials and the
   production base URL (the production URL is not hard-coded here — use the one bKash gives you).

Flow: grant token (cached, bKash limits grant calls) → create payment → customer approves in
bKash → callback → server **executes**, falls back to **query** if execute is ambiguous → PAID
only when bKash reports `Completed` for our invoice number and the exact amount.
`npm run admin -- verify <ORDER>` re-queries a payment stuck in PENDING.

### SSLCOMMERZ ("Online payment": cards, mobile banking, internet banking)
1. Register a sandbox store at SSLCOMMERZ's developer portal; set `SSLCZ_MODE=sandbox`,
   store id and store password.
2. Set the fallback e-mail/address (SSLCOMMERZ requires them; customers are not asked for e-mail).
3. In the merchant panel, set the **IPN URL** to `<PUBLIC_BASE_URL>/api/payments/sslcommerz/ipn`.
4. Test with SSLCOMMERZ's sandbox cards.
5. After SSLCOMMERZ approves the live store, set `SSLCZ_MODE=live` and the live credentials.

Flow: session init → customer pays on SSLCOMMERZ's page (card data never touches this
server) → success/fail/cancel return and IPN → server calls the **validation API**; PAID only
if it returns VALID/VALIDATED for our transaction id with matching amount and currency.

### Nagad
**Not implemented.** Nagad's merchant API requires an official kit (RSA key exchange with
keys Nagad issues) that was not available. The option appears on checkout as
"not connected yet" and cannot be selected. To implement: obtain the merchant kit, fill in
`server/payments/nagad.js` following the provider interface documented in
`server/payments/index.js`, and set `NAGAD_IMPLEMENTED` to true.

### Test mode (local only)
With `PAYMENT_TEST_MODE=true`, any method without real credentials uses a simulated gateway
page labelled **TEST MODE · no real money**, where you choose paid / failed / cancelled. It
exercises the same callback, ledger and status code as a real provider.

---

## 6. Running and testing locally

```powershell
npm install
```
```powershell
npm run dev
```
Opens the website on http://localhost:5173 and the order server on 8787.

```powershell
npm test
```
25 automated tests: server-side re-pricing (client totals ignored), empty cart, invalid
phone, missing fields, each order type, delivery off until configured, VAT/service charge,
duplicate submissions, token access, payment success/failure/cancel/retry, forged gateway
callbacks, forward-only status changes, database constraints, oversized/malformed requests.

Staff tools:

```powershell
npm run admin -- list
```
```powershell
npm run admin -- show MC-XXXXXX-XXXXX
```
```powershell
npm run admin -- status MC-XXXXXX-XXXXX CONFIRMED
```
```powershell
npm run admin -- cash-received MC-XXXXXX-XXXXX
```

Order statuses only move forward (RECEIVED → CONFIRMED → PREPARING → READY → COMPLETED) or
to CANCELLED.

### Production
```powershell
npm run build
```
```powershell
npm start
```
`npm start` serves the built site and the API from one Node process. Put it behind
https (a reverse proxy or host that terminates TLS).

---

## 7. Deferred to Phase 4

* Staff dashboard (replaces the command-line admin tool), notifications to the kitchen
* Nagad integration (needs the merchant kit)
* Refunds (status exists; no refund flow or UI yet)
* SMS / e-mail order confirmations
* QR table ordering, scheduled opening hours editor
* Hosting, back-ups and monitoring for the production server

-- MUsafir CAfe — orders and payments schema (SQLite, via Node's built-in node:sqlite).
-- Money is stored as INTEGER taka. All timestamps are ISO-8601 UTC strings.
-- The same tables port directly to PostgreSQL / Supabase (see docs/PHASE3_SETUP.md).

CREATE TABLE customers (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  phone       TEXT NOT NULL UNIQUE CHECK (phone GLOB '01[3-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE orders (
  id                 TEXT PRIMARY KEY,
  order_number       TEXT NOT NULL UNIQUE,
  access_token_hash  TEXT NOT NULL,                -- sha256 of the customer's tracking token
  idempotency_key    TEXT NOT NULL UNIQUE,         -- one order per checkout attempt
  request_hash       TEXT NOT NULL,                -- detects a reused key with different contents
  customer_id        TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  order_type         TEXT NOT NULL CHECK (order_type IN ('DINE_IN', 'TAKEAWAY', 'DELIVERY')),
  table_number       TEXT,
  pickup_time        TEXT,                         -- ISO time, or NULL for "as soon as possible"
  delivery_address   TEXT,
  delivery_area      TEXT,
  instructions       TEXT,
  subtotal           INTEGER NOT NULL CHECK (subtotal > 0),
  delivery_fee       INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  vat                INTEGER NOT NULL DEFAULT 0 CHECK (vat >= 0),
  service_charge     INTEGER NOT NULL DEFAULT 0 CHECK (service_charge >= 0),
  total              INTEGER NOT NULL CHECK (total = subtotal + delivery_fee + vat + service_charge),
  currency           TEXT NOT NULL DEFAULT 'BDT' CHECK (currency = 'BDT'),
  payment_method     TEXT NOT NULL CHECK (payment_method IN ('CASH', 'BKASH', 'NAGAD', 'ONLINE')),
  payment_status     TEXT NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED')),
  order_status       TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (order_status IN ('RECEIVED', 'CONFIRMED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED')),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  CHECK (order_type <> 'DINE_IN'  OR table_number IS NOT NULL),
  CHECK (order_type <> 'DELIVERY' OR delivery_address IS NOT NULL)
);
CREATE INDEX idx_orders_created   ON orders (created_at);
CREATE INDEX idx_orders_status    ON orders (order_status, created_at);
CREATE INDEX idx_orders_customer  ON orders (customer_id);

CREATE TABLE order_items (
  id                 TEXT PRIMARY KEY,
  order_id           TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  position           INTEGER NOT NULL,
  product_id         TEXT NOT NULL,
  product_name       TEXT NOT NULL,               -- snapshot: menu edits never change past orders
  configuration_key  TEXT NOT NULL,
  unit_price         INTEGER NOT NULL CHECK (unit_price > 0),
  quantity           INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  line_total         INTEGER NOT NULL CHECK (line_total = unit_price * quantity),
  UNIQUE (order_id, configuration_key)
);
CREATE INDEX idx_order_items_order ON order_items (order_id);

CREATE TABLE order_item_options (
  id             TEXT PRIMARY KEY,
  order_item_id  TEXT NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  group_id       TEXT NOT NULL,
  group_name     TEXT NOT NULL,
  option_id      TEXT NOT NULL,
  option_name    TEXT NOT NULL,
  price          INTEGER NOT NULL CHECK (price >= 0)
);
CREATE INDEX idx_order_item_options_item ON order_item_options (order_item_id);

-- One row per payment attempt. Only the server's provider verification sets PAID.
CREATE TABLE payments (
  id                   TEXT PRIMARY KEY,
  order_id             TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  reference            TEXT NOT NULL UNIQUE,        -- our id sent to the gateway (invoice / tran_id)
  method               TEXT NOT NULL CHECK (method IN ('CASH', 'BKASH', 'NAGAD', 'ONLINE')),
  provider             TEXT NOT NULL,               -- cash | bkash | nagad | sslcommerz | test
  status               TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED')),
  amount               INTEGER NOT NULL CHECK (amount > 0),
  currency             TEXT NOT NULL DEFAULT 'BDT',
  provider_payment_id  TEXT,                        -- e.g. bKash paymentId, SSLCOMMERZ sessionkey
  provider_trx_id      TEXT,                        -- verified transaction id (bKash trxId, SSLCOMMERZ val_id/bank_tran_id)
  redirect_url         TEXT,
  failure_reason       TEXT,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  verified_at          TEXT,
  UNIQUE (provider, provider_payment_id)
);
CREATE INDEX idx_payments_order ON payments (order_id, created_at);
CREATE UNIQUE INDEX idx_payments_trx ON payments (provider, provider_trx_id) WHERE provider_trx_id IS NOT NULL;

-- Append-only log of payment events. Never holds card data, PINs or credentials.
CREATE TABLE payment_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id  TEXT NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  detail      TEXT,                                 -- small sanitised JSON
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_payment_events_payment ON payment_events (payment_id);

CREATE TABLE order_status_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id    TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status      TEXT NOT NULL,
  note        TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_order_status_history_order ON order_status_history (order_id);

-- Owner-editable overrides of src/config/restaurant.js (key = dotted path, value = JSON).
CREATE TABLE restaurant_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

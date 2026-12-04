-- MUsafir CAfe — Phase 4: staff accounts, tables + QR codes, menu in the database, audit history.
-- Additive only: new tables and new nullable/defaulted columns. Existing rows are untouched.
-- SQLite has no row-level security; every access rule is enforced by the server
-- (server/auth.js), and the database file is never reachable from the internet.

-- ── staff ────────────────────────────────────────────────────────────────────
CREATE TABLE staff_roles (
  role         TEXT PRIMARY KEY CHECK (role IN ('OWNER', 'MANAGER', 'STAFF')),
  label        TEXT NOT NULL,
  description  TEXT NOT NULL
);
INSERT INTO staff_roles (role, label, description) VALUES
  ('OWNER',   'Owner',   'Everything, including staff accounts, prices and restaurant settings.'),
  ('MANAGER', 'Manager', 'Menu, tables, orders, kitchen and reports.'),
  ('STAFF',   'Staff',   'Orders, kitchen statuses and table information.');

CREATE TABLE user_profiles (
  id                    TEXT PRIMARY KEY,
  email                 TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(email) BETWEEN 5 AND 120 AND email LIKE '%_@_%._%'),
  name                  TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  role                  TEXT NOT NULL REFERENCES staff_roles(role),
  password_hash         TEXT NOT NULL,             -- scrypt$N$r$p$salt$hash — never a plain password
  must_change_password  INTEGER NOT NULL DEFAULT 1 CHECK (must_change_password IN (0, 1)),
  active                INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  failed_logins         INTEGER NOT NULL DEFAULT 0,
  locked_until          TEXT,
  last_login_at         TEXT,
  created_by            TEXT REFERENCES user_profiles(id),
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);

-- Session id = sha256 of the cookie value; the cookie itself is never stored.
CREATE TABLE admin_sessions (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL,
  last_seen_at  TEXT NOT NULL
);
CREATE INDEX idx_admin_sessions_user ON admin_sessions (user_id);

-- Who did what. Append-only from the application.
CREATE TABLE audit_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id  TEXT REFERENCES user_profiles(id),
  action         TEXT NOT NULL,
  entity         TEXT NOT NULL,
  entity_id      TEXT,
  detail         TEXT,                               -- small JSON, never passwords, tokens or payment data
  created_at     TEXT NOT NULL
);
CREATE INDEX idx_audit_entity ON audit_log (entity, entity_id, created_at);
CREATE INDEX idx_audit_created ON audit_log (created_at);

-- ── tables + QR codes ────────────────────────────────────────────────────────
CREATE TABLE restaurant_tables (
  id              TEXT PRIMARY KEY,
  number          INTEGER NOT NULL CHECK (number BETWEEN 1 AND 999),
  label           TEXT CHECK (label IS NULL OR length(label) BETWEEN 1 AND 40),
  seats           INTEGER CHECK (seats IS NULL OR seats BETWEEN 1 AND 50),
  active          INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  service_state   TEXT NOT NULL DEFAULT 'FREE' CHECK (service_state IN ('FREE', 'OCCUPIED')),
  occupied_since  TEXT,
  archived_at     TEXT,                               -- kept (not deleted) once it has order history
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_tables_number ON restaurant_tables (number) WHERE archived_at IS NULL;

-- The QR token itself is never stored: token = HMAC(secret, 'table:' || id); we keep its sha256.
CREATE TABLE table_qr_tokens (
  id          TEXT PRIMARY KEY,
  table_id    TEXT NOT NULL REFERENCES restaurant_tables(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  created_at  TEXT NOT NULL,
  created_by  TEXT REFERENCES user_profiles(id),
  revoked_at  TEXT,
  revoked_by  TEXT REFERENCES user_profiles(id)
);
CREATE UNIQUE INDEX ux_table_active_token ON table_qr_tokens (table_id) WHERE revoked_at IS NULL;

CREATE TABLE assistance_requests (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  table_id     TEXT NOT NULL REFERENCES restaurant_tables(id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL,
  resolved_at  TEXT,
  resolved_by  TEXT REFERENCES user_profiles(id)
);
CREATE INDEX idx_assist_open ON assistance_requests (resolved_at, created_at);

-- Orders: verified table link, cancellation reason, who changed a status.
ALTER TABLE orders ADD COLUMN table_id TEXT REFERENCES restaurant_tables(id);
ALTER TABLE orders ADD COLUMN table_verified INTEGER NOT NULL DEFAULT 0 CHECK (table_verified IN (0, 1));
ALTER TABLE orders ADD COLUMN cancel_reason TEXT;
CREATE INDEX idx_orders_table ON orders (table_id, order_status);
CREATE INDEX idx_orders_payment ON orders (payment_status, created_at);
ALTER TABLE order_status_history ADD COLUMN actor_user_id TEXT REFERENCES user_profiles(id);
CREATE INDEX idx_payments_status ON payments (status, method, created_at);

-- ── menu (single source of truth for the flipbook, the cart and server pricing) ──
CREATE TABLE menu_categories (
  id             TEXT PRIMARY KEY CHECK (length(id) BETWEEN 2 AND 40 AND id NOT GLOB '*[^a-z0-9-]*'),
  title          TEXT NOT NULL CHECK (length(title) BETWEEN 2 AND 60),
  intro          TEXT CHECK (intro IS NULL OR length(intro) <= 160),
  left_heading   TEXT CHECK (left_heading IS NULL OR length(left_heading) <= 40),
  right_heading  TEXT CHECK (right_heading IS NULL OR length(right_heading) <= 40),
  sort_order     INTEGER NOT NULL DEFAULT 0,
  archived_at    TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE TABLE menu_products (
  id            TEXT PRIMARY KEY CHECK (length(id) BETWEEN 2 AND 60 AND id NOT GLOB '*[^a-z0-9-]*'),
  category_id   TEXT NOT NULL REFERENCES menu_categories(id) ON DELETE RESTRICT,
  name          TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  description   TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  price         INTEGER NOT NULL CHECK (price BETWEEN 1 AND 100000),
  available     INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1)),
  badge         TEXT CHECK (badge IS NULL OR badge IN ('new', 'limited')),
  tags          TEXT NOT NULL DEFAULT '[]',
  photo_source  TEXT NOT NULL CHECK (photo_source IN ('unsplash', 'upload')),
  photo_ref     TEXT NOT NULL,
  photo_alt     TEXT NOT NULL DEFAULT '' CHECK (length(photo_alt) <= 160),
  sort_order    INTEGER NOT NULL DEFAULT 0,
  archived_at   TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX idx_menu_products_category ON menu_products (category_id, sort_order);

CREATE TABLE customization_groups (
  id          TEXT PRIMARY KEY,
  product_id  TEXT NOT NULL REFERENCES menu_products(id) ON DELETE CASCADE,
  key         TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 40 AND key NOT GLOB '*[^a-z0-9-]*'),
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  type        TEXT NOT NULL CHECK (type IN ('single', 'multiple')),
  required    INTEGER NOT NULL DEFAULT 0 CHECK (required IN (0, 1)),
  max_select  INTEGER CHECK (max_select IS NULL OR max_select BETWEEN 1 AND 20),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (product_id, key),
  CHECK (type = 'multiple' OR max_select IS NULL),
  CHECK (type = 'single' OR required = 0)
);

CREATE TABLE customization_options (
  id                   TEXT PRIMARY KEY,
  group_id             TEXT NOT NULL REFERENCES customization_groups(id) ON DELETE CASCADE,
  key                  TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 40 AND key NOT GLOB '*[^a-z0-9-]*'),
  name                 TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  price                INTEGER NOT NULL DEFAULT 0 CHECK (price BETWEEN 0 AND 100000),
  selected_by_default  INTEGER NOT NULL DEFAULT 0 CHECK (selected_by_default IN (0, 1)),
  available            INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1)),
  sort_order           INTEGER NOT NULL DEFAULT 0,
  UNIQUE (group_id, key)
);
CREATE INDEX idx_options_group ON customization_options (group_id, sort_order);

-- Photos uploaded by staff. Only real photographs of the café's food, confirmed at upload.
CREATE TABLE menu_uploads (
  id                 TEXT PRIMARY KEY,
  file_name          TEXT NOT NULL UNIQUE,
  mime               TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes              INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 5242880),
  sha256             TEXT NOT NULL,
  genuine_confirmed  INTEGER NOT NULL CHECK (genuine_confirmed = 1),
  credit             TEXT CHECK (credit IS NULL OR length(credit) <= 120),
  uploaded_by        TEXT NOT NULL REFERENCES user_profiles(id),
  created_at         TEXT NOT NULL
);

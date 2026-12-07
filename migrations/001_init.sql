-- GameLink 初始 schema
-- 金額與積分一律 INTEGER；時間一律 UTC ISO 8601 字串（例如 2026-12-07T03:41:00.000Z）；
-- local_date 為 Asia/Taipei 日期 YYYY-MM-DD。所有主鍵為 INTEGER。

CREATE TABLE users (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  email               TEXT    NOT NULL UNIQUE CHECK (email = lower(trim(email)) AND length(email) BETWEEN 3 AND 254),
  password_hash       TEXT    NOT NULL,
  display_name        TEXT    NOT NULL CHECK (length(display_name) BETWEEN 1 AND 40),
  role                TEXT    NOT NULL DEFAULT 'PLAYER' CHECK (role IN ('PLAYER', 'ADMIN')),
  created_at          TEXT    NOT NULL,
  last_login_at       TEXT,
  points              INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  xp                  INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  vip_expires_at      TEXT,
  preference_category TEXT    CHECK (preference_category IS NULL OR preference_category IN ('WEAPON_SKIN', 'CHARACTER_SKIN', 'BADGE')),
  wallet_address      TEXT    UNIQUE CHECK (wallet_address IS NULL OR (wallet_address = lower(wallet_address) AND length(wallet_address) = 42))
);
CREATE INDEX idx_users_role_created ON users (role, created_at);
CREATE INDEX idx_users_last_login ON users (last_login_at);

CREATE TABLE sessions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash  TEXT    NOT NULL UNIQUE,
  user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at  TEXT    NOT NULL,
  created_at  TEXT    NOT NULL,
  revoked_at  TEXT
);
CREATE INDEX idx_sessions_user ON sessions (user_id);

CREATE TABLE login_attempts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  email       TEXT    NOT NULL,
  ip          TEXT    NOT NULL,
  success     INTEGER NOT NULL CHECK (success IN (0, 1)),
  created_at  TEXT    NOT NULL
);
CREATE INDEX idx_login_attempts_email ON login_attempts (email, created_at);
CREATE INDEX idx_login_attempts_ip ON login_attempts (ip, created_at);

CREATE TABLE daily_activity (
  user_id       INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  local_date    TEXT    NOT NULL CHECK (local_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  first_seen_at TEXT    NOT NULL,
  UNIQUE (user_id, local_date)
);
CREATE INDEX idx_daily_activity_date ON daily_activity (local_date);

CREATE TABLE tasks (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT    NOT NULL UNIQUE,
  name          TEXT    NOT NULL,
  description   TEXT    NOT NULL,
  points_reward INTEGER NOT NULL CHECK (points_reward >= 0),
  xp_reward     INTEGER NOT NULL CHECK (xp_reward >= 0),
  frequency     TEXT    NOT NULL CHECK (frequency IN ('DAILY', 'ONCE')),
  active        INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  sort_order    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE task_progress (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  task_id      INTEGER NOT NULL REFERENCES tasks (id),
  period_key   TEXT    NOT NULL,
  completed_at TEXT    NOT NULL,
  UNIQUE (user_id, task_id, period_key)
);

CREATE TABLE task_claims (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  task_id    INTEGER NOT NULL REFERENCES tasks (id),
  period_key TEXT    NOT NULL,
  claimed_at TEXT    NOT NULL,
  UNIQUE (user_id, task_id, period_key)
);
CREATE INDEX idx_task_claims_user ON task_claims (user_id, claimed_at);

CREATE TABLE products (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  sku             TEXT    NOT NULL UNIQUE,
  title           TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  description     TEXT    NOT NULL,
  category        TEXT    NOT NULL CHECK (category IN ('WEAPON_SKIN', 'CHARACTER_SKIN', 'BADGE')),
  rarity          TEXT    NOT NULL CHECK (rarity IN ('COMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC')),
  image_path      TEXT    NOT NULL,
  price_type      TEXT    NOT NULL CHECK (price_type IN ('POINTS', 'TWD')),
  price_amount    INTEGER NOT NULL CHECK (price_amount > 0),
  stock_remaining INTEGER NOT NULL CHECK (stock_remaining >= 0),
  initial_supply  INTEGER NOT NULL CHECK (initial_supply >= 0),
  min_level       TEXT    NOT NULL DEFAULT 'BRONZE' CHECK (min_level IN ('BRONZE', 'SILVER', 'GOLD', 'DIAMOND')),
  vip_only        INTEGER NOT NULL DEFAULT 0 CHECK (vip_only IN (0, 1)),
  active          INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL,
  CHECK (stock_remaining <= initial_supply)
);

CREATE TABLE campaigns (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  title           TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  message         TEXT    NOT NULL CHECK (length(message) BETWEEN 1 AND 500),
  segment         TEXT    NOT NULL CHECK (segment IN ('ALL', 'NEW', 'ACTIVE', 'HIGH_VALUE', 'AT_RISK', 'VIP')),
  coupon_enabled  INTEGER NOT NULL DEFAULT 0 CHECK (coupon_enabled IN (0, 1)),
  expires_at      TEXT    NOT NULL,
  status          TEXT    NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SENT')),
  recipient_count INTEGER NOT NULL DEFAULT 0 CHECK (recipient_count >= 0),
  created_by      INTEGER NOT NULL REFERENCES users (id),
  created_at      TEXT    NOT NULL,
  sent_at         TEXT
);
CREATE INDEX idx_campaigns_created ON campaigns (created_at);

-- 一則站內通知＝一位收件者；若活動附券，這一列同時代表該會員的一次性九折券。
CREATE TABLE campaign_recipients (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id    INTEGER NOT NULL REFERENCES campaigns (id),
  user_id        INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  delivered_at   TEXT    NOT NULL,
  read_at        TEXT,
  clicked_at     TEXT,
  coupon_used_at TEXT,
  order_id       INTEGER REFERENCES orders (id),
  UNIQUE (campaign_id, user_id)
);
CREATE INDEX idx_campaign_recipients_user ON campaign_recipients (user_id, delivered_at);

CREATE TABLE orders (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users (id),
  product_id      INTEGER REFERENCES products (id),
  kind            TEXT    NOT NULL CHECK (kind IN ('PRODUCT', 'VIP')),
  item_title      TEXT    NOT NULL,
  item_sku        TEXT,
  item_category   TEXT,
  price_type      TEXT    NOT NULL CHECK (price_type IN ('POINTS', 'TWD')),
  list_amount     INTEGER NOT NULL CHECK (list_amount >= 0),
  discount_amount INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  paid_amount     INTEGER NOT NULL CHECK (paid_amount >= 0),
  discount_type   TEXT    CHECK (discount_type IS NULL OR discount_type IN ('VIP', 'COUPON')),
  points_awarded  INTEGER NOT NULL DEFAULT 0 CHECK (points_awarded >= 0),
  xp_awarded      INTEGER NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0),
  status          TEXT    NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'CANCELLED', 'REFUNDED')),
  is_simulated    INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated = 1),
  idempotency_key TEXT    NOT NULL,
  coupon_id       INTEGER REFERENCES campaign_recipients (id),
  vip_expires_after TEXT,
  created_at      TEXT    NOT NULL,
  UNIQUE (user_id, idempotency_key),
  CHECK (paid_amount = list_amount - discount_amount),
  CHECK ((kind = 'PRODUCT' AND product_id IS NOT NULL) OR (kind = 'VIP' AND product_id IS NULL AND price_type = 'TWD')),
  CHECK (price_type = 'TWD' OR (discount_amount = 0 AND points_awarded = 0 AND xp_awarded = 0))
);
CREATE INDEX idx_orders_user_created ON orders (user_id, created_at);
CREATE INDEX idx_orders_status_created ON orders (status, created_at);
CREATE INDEX idx_orders_product ON orders (product_id);
CREATE UNIQUE INDEX idx_orders_coupon_once ON orders (coupon_id) WHERE coupon_id IS NOT NULL;

CREATE TABLE points_ledger (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  delta         INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  xp_delta      INTEGER NOT NULL DEFAULT 0 CHECK (xp_delta >= 0),
  xp_after      INTEGER NOT NULL CHECK (xp_after >= 0),
  reason        TEXT    NOT NULL CHECK (reason IN ('TASK_REWARD', 'POINTS_REDEMPTION', 'PURCHASE_REWARD')),
  source_type   TEXT    NOT NULL CHECK (source_type IN ('TASK_CLAIM', 'ORDER')),
  source_id     TEXT    NOT NULL,
  description   TEXT    NOT NULL,
  created_at    TEXT    NOT NULL,
  UNIQUE (user_id, source_type, source_id, reason)
);
CREATE INDEX idx_points_ledger_user ON points_ledger (user_id, created_at);

CREATE TABLE assets (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES users (id),
  asset_key        TEXT    NOT NULL,
  kind             TEXT    NOT NULL CHECK (kind IN ('MEMBERSHIP', 'BADGE', 'ITEM')),
  title            TEXT    NOT NULL,
  rarity           TEXT    NOT NULL CHECK (rarity IN ('COMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC')),
  category         TEXT    CHECK (category IS NULL OR category IN ('WEAPON_SKIN', 'CHARACTER_SKIN', 'BADGE')),
  image_path       TEXT    NOT NULL,
  product_id       INTEGER REFERENCES products (id),
  source_type      TEXT    NOT NULL CHECK (source_type IN ('REGISTRATION', 'TASK', 'ORDER')),
  source_order_id  INTEGER REFERENCES orders (id),
  mock_id          TEXT    UNIQUE,
  claim_id         TEXT    UNIQUE,
  status           TEXT    NOT NULL CHECK (status IN ('MOCK_ISSUED', 'ELIGIBLE', 'PENDING', 'CONFIRMED', 'FAILED')),
  chain_id         INTEGER,
  contract_address TEXT,
  token_id         TEXT,
  tx_hash          TEXT    UNIQUE,
  mint_wallet      TEXT,
  metadata_uri     TEXT,
  last_error       TEXT,
  created_at       TEXT    NOT NULL,
  confirmed_at     TEXT,
  UNIQUE (user_id, asset_key),
  UNIQUE (chain_id, contract_address, token_id),
  CHECK (status <> 'CONFIRMED' OR (token_id IS NOT NULL AND tx_hash IS NOT NULL AND contract_address IS NOT NULL AND chain_id IS NOT NULL))
);
CREATE INDEX idx_assets_user ON assets (user_id, created_at);
CREATE INDEX idx_assets_status ON assets (status);

CREATE TABLE wallet_nonces (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  nonce_hash       TEXT    NOT NULL UNIQUE,
  user_id          INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expected_address TEXT    NOT NULL,
  chain_id         INTEGER NOT NULL,
  message          TEXT    NOT NULL,
  expires_at       TEXT    NOT NULL,
  used_at          TEXT,
  created_at       TEXT    NOT NULL
);
CREATE INDEX idx_wallet_nonces_user ON wallet_nonces (user_id, created_at);

CREATE TABLE mint_attempts (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id         INTEGER NOT NULL REFERENCES assets (id),
  chain_id         INTEGER NOT NULL,
  contract_address TEXT    NOT NULL,
  tx_hash          TEXT    UNIQUE,
  status           TEXT    NOT NULL CHECK (status IN ('SUBMITTING', 'PENDING', 'CONFIRMED', 'FAILED', 'RECONCILED')),
  error            TEXT,
  created_at       TEXT    NOT NULL,
  updated_at       TEXT    NOT NULL
);
CREATE INDEX idx_mint_attempts_asset ON mint_attempts (asset_id, created_at);

CREATE TABLE audit_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id    INTEGER REFERENCES users (id),
  action      TEXT    NOT NULL,
  target_type TEXT    NOT NULL,
  target_id   TEXT,
  metadata    TEXT,
  created_at  TEXT    NOT NULL
);
CREATE INDEX idx_audit_logs_created ON audit_logs (created_at);

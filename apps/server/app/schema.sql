PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS staff_users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('front_desk','manager')),
  active        INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS staff_sessions (
  jti         TEXT PRIMARY KEY,
  staff_id    INTEGER NOT NULL REFERENCES staff_users(id),
  role        TEXT NOT NULL CHECK (role IN ('front_desk','manager')),
  issued_at   TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  revoked_at  TEXT,
  user_agent  TEXT
);
CREATE INDEX IF NOT EXISTS idx_staff_sessions_staff ON staff_sessions(staff_id, expires_at);

CREATE TABLE IF NOT EXISTS room_types (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  code              TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  english_name      TEXT NOT NULL,
  tagline           TEXT NOT NULL,
  description       TEXT NOT NULL,
  capacity_adults   INTEGER NOT NULL CHECK (capacity_adults BETWEEN 1 AND 6),
  capacity_children INTEGER NOT NULL DEFAULT 0 CHECK (capacity_children BETWEEN 0 AND 4),
  bed_type          TEXT NOT NULL,
  size_sqm          INTEGER NOT NULL,
  base_price_cents  INTEGER NOT NULL CHECK (base_price_cents > 0),
  amenities         TEXT NOT NULL,
  images            TEXT NOT NULL,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  active            INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);

CREATE TABLE IF NOT EXISTS rooms (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  room_no      TEXT NOT NULL UNIQUE,
  room_type_id INTEGER NOT NULL REFERENCES room_types(id),
  floor        INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'available'
                 CHECK (status IN ('available','occupied','cleaning','maintenance')),
  note         TEXT,
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_rooms_type ON rooms(room_type_id);

CREATE TABLE IF NOT EXISTS room_rates (
  room_type_id INTEGER NOT NULL REFERENCES room_types(id),
  stay_date    TEXT NOT NULL,
  price_cents  INTEGER NOT NULL CHECK (price_cents BETWEEN 10000 AND 1000000),
  stop_sell    INTEGER NOT NULL DEFAULT 0 CHECK (stop_sell IN (0,1)),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by   INTEGER REFERENCES staff_users(id),
  PRIMARY KEY (room_type_id, stay_date)
);

CREATE TABLE IF NOT EXISTS orders (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no         TEXT NOT NULL UNIQUE,
  status           TEXT NOT NULL CHECK (status IN
                     ('confirmed','checked_in','checked_out','cancelled','no_show')),
  source           TEXT NOT NULL CHECK (source IN ('web','walk_in','phone')),
  guest_name       TEXT NOT NULL,
  phone            TEXT NOT NULL,
  email            TEXT,
  room_type_id     INTEGER NOT NULL REFERENCES room_types(id),
  check_in         TEXT NOT NULL,
  check_out        TEXT NOT NULL,
  room_count       INTEGER NOT NULL CHECK (room_count BETWEEN 1 AND 3),
  adult_count      INTEGER NOT NULL CHECK (adult_count BETWEEN 1 AND 6),
  child_count      INTEGER NOT NULL DEFAULT 0 CHECK (child_count BETWEEN 0 AND 4),
  nightly_prices   TEXT NOT NULL,
  total_cents      INTEGER NOT NULL CHECK (total_cents >= 0),
  special_requests TEXT,
  arrival_time     TEXT,
  guest_id_type    TEXT CHECK (guest_id_type IN ('id_card','passport','other')),
  guest_id_no_enc  TEXT,
  guest_id_no_mask TEXT,
  idempotency_key  TEXT UNIQUE,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now')),
  confirmed_at     TEXT,
  checked_in_at    TEXT,
  checked_out_at   TEXT,
  cancelled_at     TEXT,
  cancel_reason    TEXT,
  no_show_at       TEXT,
  created_by       INTEGER REFERENCES staff_users(id),
  version          INTEGER NOT NULL DEFAULT 1,
  CHECK (check_out > check_in)
);
CREATE INDEX IF NOT EXISTS idx_orders_status   ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_phone    ON orders(phone);
CREATE INDEX IF NOT EXISTS idx_orders_dates    ON orders(check_in, check_out);
CREATE INDEX IF NOT EXISTS idx_orders_created  ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_type     ON orders(room_type_id, check_in, check_out);

CREATE TABLE IF NOT EXISTS order_rooms (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  room_id     INTEGER NOT NULL REFERENCES rooms(id),
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  released_at TEXT,
  UNIQUE (order_id, room_id)
);
CREATE INDEX IF NOT EXISTS idx_order_rooms_room ON order_rooms(room_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_order_rooms_active ON order_rooms(room_id) WHERE released_at IS NULL;

CREATE TABLE IF NOT EXISTS payments (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id     INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('deposit','final')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents BETWEEN -1000000 AND 2000000),
  method       TEXT NOT NULL CHECK (method IN ('cash','card','wechat','alipay')),
  note         TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  created_by   INTEGER REFERENCES staff_users(id)
);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_created ON payments(created_at);

CREATE TABLE IF NOT EXISTS order_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN
               ('order_created','order_cancelled','checked_in','checked_out',
                'no_show','room_assigned','payment_recorded','note')),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('guest','staff','system')),
  actor_id   INTEGER,
  actor_name TEXT,
  note       TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id, id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  action      TEXT NOT NULL,
  actor_type  TEXT NOT NULL CHECK (actor_type IN ('guest','staff','system')),
  actor_id    INTEGER,
  actor_name  TEXT,
  target_type TEXT,
  target_id   TEXT,
  detail      TEXT,
  request_id  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_actor   ON audit_logs(actor_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_target  ON audit_logs(target_type, target_id);

CREATE TABLE IF NOT EXISTS daily_order_seq (
  day      TEXT PRIMARY KEY,
  next_seq INTEGER NOT NULL
);

-- 宾客手机号验证码：只保存 HMAC 摘要，成功下单后标记一次性消费。
CREATE TABLE IF NOT EXISTS guest_verifications (
  phone       TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  consumed_at TEXT
);

-- 宾客登录会话：数据库只保存随机令牌的 SHA-256 摘要。
CREATE TABLE IF NOT EXISTS guest_sessions (
  token_hash TEXT PRIMARY KEY,
  phone      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_guest_sessions_phone ON guest_sessions(phone, created_at);
CREATE INDEX IF NOT EXISTS idx_guest_sessions_expires ON guest_sessions(expires_at);

PRAGMA user_version = 3;

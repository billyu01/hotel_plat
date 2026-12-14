# 屿居酒店管理系统 · 数据模型与存储设计

> 版本：v1.0 ｜ 冻结日期：2026-12-14 ｜ 数据库：SQLite 3（Python 标准库 `sqlite3`）
> 相关：`docs/03-design/API-CONTRACT.md`、`packages/contract/src/index.ts`

## 1. 存储选型

- 单文件 SQLite，开启 WAL、`foreign_keys=ON`、`busy_timeout=5000`、`synchronous=NORMAL`；Python 单连接 + 可重入线程锁。
- 数据文件：`${DATA_DIR}/hotel.db`；备份目录：`${DATA_DIR}/backups/`。
- 选择理由：单店 30 间房、单机部署、读多写少；无需独立数据库进程，内存与运维成本最低；事务可满足不超卖要求。
- 已知限制：单写者模型，写并发上限约数百 TPS，满足本系统；多进程水平扩展需改用 PostgreSQL（不在本期范围）。

## 2. 实体关系

```text
staff_users 1──n audit_logs
room_types  1──n rooms
room_types  1──n room_rates
room_types  1──n orders
rooms       1──n order_rooms n──1 orders
orders      1──n payments
orders      1──n order_events
orders      1──n order_rooms
daily_order_seq（按日编号）
```

## 3. 表结构（权威 DDL）

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS staff_users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,                       -- scrypt$N$r$p$salt$hash
  display_name  TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('front_desk','manager')),
  active        INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS staff_sessions (
  jti        TEXT PRIMARY KEY,
  staff_id   INTEGER NOT NULL REFERENCES staff_users(id),
  role       TEXT NOT NULL CHECK (role IN ('front_desk','manager')),
  issued_at  TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_staff ON staff_sessions(staff_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON staff_sessions(expires_at);

CREATE TABLE IF NOT EXISTS guest_verifications (
  phone       TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  consumed_at TEXT
);

CREATE TABLE IF NOT EXISTS guest_sessions (
  token_hash TEXT PRIMARY KEY,
  phone      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_guest_sessions_phone ON guest_sessions(phone, created_at);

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
  amenities         TEXT NOT NULL,                   -- JSON string[]
  images            TEXT NOT NULL,                   -- JSON {src,alt}[]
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
  stay_date    TEXT NOT NULL,                        -- YYYY-MM-DD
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
  check_in         TEXT NOT NULL,                    -- YYYY-MM-DD
  check_out        TEXT NOT NULL,                    -- YYYY-MM-DD，离店日不占房
  room_count       INTEGER NOT NULL CHECK (room_count BETWEEN 1 AND 3),
  adult_count      INTEGER NOT NULL CHECK (adult_count BETWEEN 1 AND 6),
  child_count      INTEGER NOT NULL DEFAULT 0 CHECK (child_count BETWEEN 0 AND 4),
  nightly_prices   TEXT NOT NULL,                    -- JSON [{date,priceCents}]
  total_cents      INTEGER NOT NULL CHECK (total_cents >= 0),
  special_requests TEXT,
  arrival_time     TEXT,
  guest_id_type    TEXT CHECK (guest_id_type IN ('id_card','passport','other')),
  guest_id_no_enc  TEXT,                             -- AES-256-GCM，仅存档，不对外返回
  guest_id_no_mask TEXT,                             -- 1101**********1234
  idempotency_key  TEXT UNIQUE,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now')),
  confirmed_at     TEXT,
  checked_in_at    TEXT,
  checked_out_at   TEXT,
  cancelled_at     TEXT,
  cancel_reason    TEXT,
  no_show_at       TEXT,
  created_by       INTEGER REFERENCES staff_users(id), -- NULL 表示宾客自助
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
-- 同一房间同时只能有一个未释放的入住分配（数据库级防重复入住）
CREATE UNIQUE INDEX IF NOT EXISTS uq_order_rooms_active
  ON order_rooms(room_id) WHERE released_at IS NULL;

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
  detail      TEXT,                                  -- JSON，禁止含手机号/证件号明文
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

PRAGMA user_version = 3;
```

## 4. 不变量（必须由服务层事务保证）

1. **不超卖**：任一晚 `Σ(room_count)`（状态 `confirmed`/`checked_in` 且区间覆盖该晚）≤ 该房型非维修房数量。下单与散客入住在同一写事务内校验。
2. **不重复入住**：同一房间同一时间只能属于一个 `checked_in` 订单；`order_rooms.released_at IS NULL` 且订单 `checked_in` 为占用的判据。
3. **状态合法**：只允许 `confirmed→checked_in→checked_out`、`confirmed→cancelled`、`confirmed→no_show`；其余拒绝。
4. **金额闭合**：`total_cents = Σ(nightly_prices.priceCents) × room_count`；`nightly_prices` 覆盖 `[check_in, check_out)` 每一晚且与订单区间一致。
5. **人数容量**：`adult_count ≤ room_count × capacity_adults`，`child_count ≤ room_count × capacity_children`。
6. **日期合法**：`today ≤ check_in < check_out`，晚数 1–30，`check_out ≤ today + BOOKING_WINDOW_DAYS`。
7. **房间不售维修**：`status='maintenance'` 的房间不计入可售库存，不可被分配。
8. **审计必达**：所有写操作（宾客/员工/系统）均产生 `order_events`（订单相关，类型必须在固定集合内）与 `audit_logs`（管理动作）；同一事务提交。
9. **幂等**：相同 `idempotency_key` 的下单请求返回同一订单；唯一索引兜底。
10. **编号唯一**：`order_no = 'YJ' + yyyymmdd + 6 位序号`，`daily_order_seq` 原子自增（在写事务内）。
11. **预定鉴权**：登录宾客下单必须与会话手机号一致，无需验证码；无会话的兼容 API 调用仍必须消费一个有效、未过期、未使用的验证码。验证码单次使用，库存失败时随事务回滚不消费；验证码只存哈希。
12. **宾客会话**：登录成功后创建 30 天会话（Cookie `yuju_guest`，HttpOnly/SameSite=Strict）；数据库只存 token 的 SHA-256 哈希；登出/过期即失效；订单列表与详情只允许会话手机号本人访问。
13. **入住唯一**：`order_rooms` 的部分唯一索引保证同一房间最多一个未释放分配；入住时房间状态条件更新 `WHERE status='available'` 必须成功。
14. **会话可撤销**：每次员工请求校验 `staff_sessions.jti` 存在、未过期、未撤销；登出写入 `revoked_at`。

## 5. 关键查询

### 5.1 可订库存（服务层按每个入住夜计算）

```sql
-- 房型可售房量（维修房除外）
SELECT COUNT(*) AS sellable FROM rooms
WHERE room_type_id = ? AND status <> 'maintenance';

-- 入住日为今天时，当天可售量还要排除待清洁房：
SELECT COUNT(*) AS sellable_today FROM rooms
WHERE room_type_id = ? AND status NOT IN ('maintenance', 'cleaning');

-- 区间内相关订单（用于逐夜聚合）
SELECT id, room_count, check_in, check_out
FROM orders
WHERE room_type_id = ?
  AND status IN ('confirmed','checked_in')
  AND check_in < ?   -- 查询 checkOut
  AND check_out > ?; -- 查询 checkIn
```

逐夜占用 = 所有覆盖该夜的订单 `room_count` 之和；整段可订量 = 各夜剩余量的最小值。入住日为今天时，当天可售量 = 房间数 − 维修房 − 待清洁房；未来夜晚 cleaning 不影响可售（多晚订单取各夜剩余最小值）。

### 5.2 价格（逐夜）

```sql
SELECT stay_date, price_cents, stop_sell
FROM room_rates
WHERE room_type_id = ? AND stay_date >= ? AND stay_date < ?;
```

缺失日期回退：`base_price_cents`，周五/周六（该夜）上浮 15%，四舍五入到元（`Math.round(x/100)*100` 分）。

### 5.3 可分配房间

```sql
SELECT r.* FROM rooms r
WHERE r.room_type_id = ?
  AND r.status = 'available'
  AND NOT EXISTS (
    SELECT 1 FROM order_rooms orr
    JOIN orders o ON o.id = orr.order_id
    WHERE orr.room_id = r.id AND orr.released_at IS NULL AND o.status = 'checked_in'
  )
ORDER BY r.floor, r.room_no
LIMIT ?;
```

### 5.4 订单号

```sql
INSERT INTO daily_order_seq(day, next_seq) VALUES (?, 1)
ON CONFLICT(day) DO UPDATE SET next_seq = next_seq + 1
RETURNING next_seq;
```

## 6. 种子数据（首次启动，`SEED_DEMO=true`）

- 员工：`frontdesk / Frontdesk@2026`（前台，显示名「沈知夏」）、`manager / Manager@2026`（店长，显示名「周屿」）。密码取环境变量，首次建库写入；已存在则跳过。
- 房型 4 个：
  | code | 名称 | 容量（成人/儿童） | 床型 | 面积 | 基准价 | 房间数 |
  |---|---|---|---|---|---|---|
  | woodland_king | 栖木大床房 | 2/1 | 1.8m 大床 | 32㎡ | ¥688 | 10 |
  | harbor_twin | 听涛双床房 | 2/1 | 1.2m 双床 | 36㎡ | ¥788 | 8 |
  | cloud_suite | 云屿套房 | 3/1 | 2.0m 大床 + 沙发床 | 58㎡ | ¥1288 | 6 |
  | courtyard_family | 庭院家庭房 | 2/2 | 1.8m 大床 + 双层床 | 48㎡ | ¥1088 | 6 |
  - 合计 30 间。房间号：栖木 301–310、听涛 201–208、云屿 501–506、庭院 101–106（楼层与房号首数字一致，便于记忆）。
- 价格日历：今天起 400 天，逐日写入；周五/周六 +15%，法定节假日（元旦、春节、清明、劳动节、端午、中秋、国庆，2026–2027）按基准 +30%；写入 `room_rates`。种子行的 `updated_by` 保持 NULL，因此 `isCustomized=false`；只有店长手工改价的行 `updated_by` 非空。
- 演示订单（相对今天生成，覆盖所有状态与看板）：
  1. 今日到店、待入住（2 间，栖木）；
  2. 今日到店、在住（听涛，分配 201）；
  3. 今日离店、在住（云屿，分配 501）；
  4. 明日到店、已确认；
  5. 三天后到店、已确认；
  6. 昨日已退房（庭院，历史支付）；
  7. 已取消（后日，取消原因「行程变更」）；
  8. 未到店（昨日，电话未接通）；
  9. 今日散客在住（庭院，分配 102）；
  10. 三天后满房压力数据：把某房型某 2 晚的可售量压到只剩 1–2 间，便于演示售罄与并发。
- 房间状态：默认 `available`，为在住订单占用房间置 `occupied`，另置 1 间 `maintenance`（如 506，备注「空调检修」）、2 间 `cleaning`。
- 支付记录：为在住/已退房订单写押金与尾款，金额与订单金额自洽。
- 种子过程幂等：仅当 `staff_users` 为空时执行。

## 7. 迁移策略

- 启动时执行 `schema.sql`（全部 `CREATE ... IF NOT EXISTS`），读取 `PRAGMA user_version`。
- 本期 `user_version=3`（v2 新增 `staff_sessions` 与 `uq_order_rooms_active`，v3 新增 `guest_verifications`、`guest_sessions`）；未来结构变更在 `apps/server/app/migrations/` 增加 `003_xxx.sql`，启动时按版本顺序事务执行并更新版本号。
- 禁止在业务代码中隐式改表；所有结构变更集中到迁移文件。

## 8. 备份与恢复

- `scripts/backup.sh`：`sqlite3 hotel.db ".backup 'backups/hotel-YYYYmmdd-HHMMSS.db'"`，保留最近 7 份。
- 恢复：停止服务 → 用备份文件覆盖 `data/hotel.db`（同时删除 `-wal`、`-shm`）→ 启动。
- 演示/测试数据库可随时删除重建（会重新种子）。

## 9. 数据保留与隐私

- 证件号：仅存 AES-256-GCM 密文 + 脱敏文本；密钥由 `PII_KEY`（缺省从 `SESSION_SECRET` 派生）提供，不写日志、不返回明文。
- 文件权限：`data/` 目录 0700，`data/backups/` 0700，`hotel.db`、备份文件与 `.env` 0600；启动脚本、备份脚本与数据层负责设置。
- 手机号：业务必需，明文存储；接口列表与公开视图脱敏；日志与审计不记录。
- 邮箱：可选，仅员工视图返回。
- 审计日志保留 365 天；订单数据保留 3 年（由运维脚本按需清理，本期只提供说明）。
- 员工登出/过期会话行可定期清理（保留 30 天用于审计）。

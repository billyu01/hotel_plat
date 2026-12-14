# 屿居酒店管理系统 · 详细设计（Python 后端 + 前端架构）

> 版本：v1.1（后端切换为 Python/FastAPI）｜ 日期：2026-12-14 ｜ 状态：已通过复审（4 个 P0、14 个 P1 关闭；剩余 P2 见 REVIEW-DETAILED-DESIGN-RECHECK.md）
> 上游：`docs/02-architecture/architecture.html`、`docs/03-design/API-CONTRACT.md`、`docs/03-design/DATA-MODEL.md`、`docs/03-design/ADR.md`、`docs/03-design/UI-DESIGN-SYSTEM.md`
> 本文回答「每个模块怎么实现、事务在哪、失败怎么办、怎么测」，是开发的直接依据。

## 1. 模块总览

```text
apps/server
├── requirements.txt            运行与开发依赖（锁版本）
├── pyproject.toml              pytest / ruff / coverage 配置
├── app/
│   ├── __init__.py
│   ├── main.py                 create_app()、lifespan、静态资源、启动入口
│   ├── config.py               环境变量解析与校验（pydantic-settings 或纯标准库）
│   ├── db.py                   Database 类：连接、WAL、线程锁、事务、迁移
│   ├── schema.sql              DDL（见数据模型文档）
│   ├── seed.py                 演示数据
│   ├── errors.py               AppError 与错误码
│   ├── schemas.py              Pydantic 请求/响应模型（camelCase 别名）
│   ├── security.py             scrypt 密码、HMAC 会话令牌、PII 加密/脱敏
│   ├── dependencies.py         鉴权依赖、角色校验、限流依赖
│   ├── dates.py                日期解析、加减、逐夜、周末、窗口、时区
│   ├── pricing.py              逐夜报价、默认价、停售判断
│   ├── availability.py         可售量计算（纯函数）
│   ├── order_state.py          订单状态机与可执行操作
│   ├── identity.py             订单号、幂等键
│   ├── metrics.py              prometheus_client 指标与中间件
│   ├── logging_setup.py        结构化 JSON 日志与请求 ID
│   ├── services/
│   │   ├── auth.py             登录/会话/员工查询
│   │   ├── catalog.py          房型与可订查询
│   │   ├── orders.py           创建/查单/宾客取消
│   │   ├── staff_orders.py     列表/详情/入住/退房/未到店/员工取消/散客
│   │   ├── rooms.py            房态看板与状态变更
│   │   ├── rates.py            价格日历读改
│   │   ├── dashboard.py        看板
│   │   ├── reports.py          日报
│   │   └── audit.py            订单事件与审计
│   └── routers/
│       ├── auth.py
│       ├── public.py
│       ├── staff.py
│       └── ops.py
└── tests/
    ├── conftest.py             临时数据库、固定时钟、TestClient 工厂
    ├── test_dates.py
    ├── test_pricing.py
    ├── test_availability.py
    ├── test_order_state.py
    ├── test_security.py
    ├── test_api_public.py
    ├── test_api_auth.py
    ├── test_api_staff.py
    ├── test_api_rates_reports.py
    └── test_concurrency.py
```

前端：

```text
apps/web/src
├── main.tsx / App.tsx       路由与全局 Provider
├── styles.css               Tailwind 4 令牌与全局样式
├── lib/api.ts               统一 fetch、错误解析、401 处理
├── lib/format.ts            金额/日期/状态文案
├── lib/auth.ts              /me 会话查询与守卫
├── components/ui/*          Button/Field/Dialog/Toast/Skeleton 等
├── components/site/*        官网 Header/Footer/BookingBar/RoomCard
├── components/staff/*       后台 Shell/KPI/OrderTable/DetailDrawer 等
├── pages/site/*             官网页面
└── pages/staff/*            后台页面
```

依赖方向硬约束：`routers → services → availability/pricing/dates/db`；纯领域模块不导入 FastAPI 与数据库；`security` 不依赖服务层；前端页面不直接拼 URL，统一走 `lib/api.ts`。

## 2. 配置模块（config.py）

- 使用 `os.environ` + 手写校验函数（不额外引入 pydantic-settings），返回冻结的 `Config` dataclass。
- 字段：`env`、`host`、`port`、`data_dir`、`log_level`、`session_secret`（≥32 字符）、`session_ttl_hours`（1–72，默认 12）、`metrics_token`（≥16）、`seed_demo`、`booking_window_days`（1–365）、`seed_front_desk_password`、`seed_manager_password`、`pii_key`、`web_dist`、`cookie_secure`、`trust_proxy`。
- 派生：`db_path = data_dir / "hotel.db"`、`web_dist` 默认 `<repo>/apps/web/dist`、`version` 读根 `package.json` 或常量。
- 生产保护：`APP_ENV=production` 时若 `SESSION_SECRET` 仍为示例值或过短、`METRICS_TOKEN` 为空，拒绝启动并打印明确提示。
- 路径基准：`Path(__file__).resolve().parents[3]` 定位仓库根，避免从不同目录启动导致数据路径漂移。

## 3. 数据库模块（db.py）

- `Database(path)`：
  - `sqlite3.connect(path, check_same_thread=False, isolation_level=None)`，`row_factory=sqlite3.Row`；
  - 执行 `PRAGMA journal_mode=WAL; foreign_keys=ON; busy_timeout=5000; synchronous=NORMAL;`；
  - 持有 `threading.RLock`，所有读写通过 `query_one`、`query_all`、`execute` 加锁执行；
  - `transaction()` 上下文管理器：加锁 → `BEGIN IMMEDIATE` → yield → `COMMIT`；异常 `ROLLBACK`；禁止嵌套（线程本地标志检测，嵌套抛 `RuntimeError`）。
- `migrate()`：执行 `schema.sql`；读取 `PRAGMA user_version`；未来迁移放 `migrations/002_*.sql` 顺序执行。
- `close()`：`PRAGMA wal_checkpoint(TRUNCATE)` 后关闭。
- 测试：使用临时文件数据库（每测试独立实例），避免 `:memory:` 多连接不共享；禁用种子或使用固定夹具。
- 参数化 SQL 必须使用 `?` 占位符；动态筛选只允许字段白名单拼接。
- `order_rooms` 使用部分唯一索引 `uq_order_rooms_active(room_id) WHERE released_at IS NULL`，数据库级防止同一房间重复入住。
- 启动时设置 `data/` 0700、`data/backups/` 0700、数据库与备份文件 0600。
- 性能保护：单连接 + RLock 先满足功能；压测 p95 超过 120ms 时改为「每请求独立读连接（WAL）+ 写事务全局锁」，不改变事务语义。

## 4. 领域模块

### 4.1 日期（dates.py）

统一使用「日历日字符串 + Asia/Shanghai」：

| 函数 | 行为 |
|---|---|
| `is_valid_date(s)` | 严格 `YYYY-MM-DD` 且 `date.fromisoformat` 回读一致 |
| `today_shanghai(now)` | `now.astimezone(ZoneInfo("Asia/Shanghai")).date()` |
| `add_days(date, n)` | `date + timedelta(days=n)` |
| `nights_between(check_in, check_out)` | 天数差 |
| `each_night(check_in, check_out)` | `[check_in, check_out)` 的日期列表 |
| `is_weekend_night(date)` | 周五、周六为 true |
| `local_day_start_utc(date)` / `local_day_end_utc(date)` | 酒店本地 00:00 / 次日 00:00 转 UTC ISO |
| `validate_stay_range(check_in, check_out, today, window_days)` | 返回 `(date, date)` 或抛 `DATE_OUT_OF_RANGE` |
| `is_same_day_shanghai(iso, date)` | 时间戳转酒店日期比较 |
| `iso_now(clock)` | UTC ISO 毫秒 + `Z` |

边界：`check_in >= today`；`check_out > check_in`；最多 30 晚；`check_out <= today + window_days`；过去日期非法。

### 4.2 价格（pricing.py）

- `round_yuan(cents)`：`round(cents / 100) * 100`（整数运算：`(cents + 50) // 100 * 100`）。
- `default_price(base_cents, night)`：周末夜 `round_yuan(base * 115 // 100)`，否则 `base`。
- `quote_stay(nights, rate_rows, base_cents, room_count)`：
  - 每晚优先 `rate_rows[night].price_cents`，否则默认价；
  - `stop_sell = any(row.stop_sell)`；
  - `nightly_rates = [{date, priceCents}]`；
  - `night_total = sum(...)`；`total = night_total * room_count`；
  - 返回 `{nightly_rates, night_total_cents, total_cents, stop_sell}`。
- 金额全整数分；价格含税，无服务费。

### 4.3 可订库存（availability.py）

输入：`sellable_rooms`、`overlapping_orders`（`room_count`,`check_in`,`check_out`）、`rate_rows`、`base_cents`、请求参数、房型容量。

纯函数 `evaluate_availability(...)`：
1. 容量：`rooms * capacity_adults < adults` 或 `rooms * capacity_children < children` → `CAPACITY_EXCEEDED`。
2. 停售：任一晚 `stop_sell` → `STOP_SELL`。
3. 逐夜占用：`occupied[night] += room_count`；`max_occupied = max(occupied.values(), default=0)`；`available_rooms = sellable - max_occupied`。对 `checked_in` 且 `check_out <= today` 的逾期在住订单，按 `max(check_out, today+1)` 参与占用，退房后释放（防止房间仍住人但今日可售）。
4. `available_rooms < room_count` → `SOLD_OUT`。
5. 否则 `available=True`。
6. 返回 `{available, available_rooms, reason, quote}`。

`catalog.get_availability()` 负责查数据、组装 DTO；纯函数不碰数据库。

### 4.4 订单状态机（order_state.py）

```text
confirmed ──check_in──▶ checked_in ──check_out──▶ checked_out
    │
    ├──cancel──▶ cancelled
    └──no_show─▶ no_show
```

- `can_transition(status, action)`；`assert_transition(status, action)` 抛 `INVALID_STATE`。
- `guest_cancel_allowed(order, today)`：`status == confirmed and today < check_in`。
- `staff_cancel_allowed(status, check_in, today)`：`status == confirmed and today < check_in`；入住日当天及以后不允许员工取消（与 `order_state.py` 实际签名一致）。
- 状态更新 SQL 必须带 `WHERE id=? AND status=?` 并检查 `rowcount == 1`，否则回滚抛 `INVALID_STATE`。

### 4.5 订单号（identity.py）

- `next_order_no(db, day)`：事务内 `INSERT INTO daily_order_seq(day, next_seq) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET next_seq=next_seq+1 RETURNING next_seq`；格式 `YJ` + `YYYYMMDD` + 6 位。
- `normalize_order_no`：去空格、转大写。
- `normalize_idempotency_key`：8–64 位 `[A-Za-z0-9_-]`，空为 None。

### 4.6 脱敏与加密（security.py）

- `mask_phone`：前 3 + `****` + 后 4。
- `mask_id_no`：前 4 + 中间 `*` + 后 4；短号按比例处理。
- `encrypt_id_no(plain, key)`：AES-256-GCM（`cryptography` 或纯标准库无 AES 实现；使用 `cryptography` 依赖），随机 12 字节 IV，输出 `v1.<iv>.<tag>.<cipher>` base64url；密钥 = `hashlib.scrypt(PII_KEY or SESSION_SECRET, salt=b"yuju-pii-v1", n=16384, r=8, p=1, dklen=32)`。
- 解密函数仅用于测试/合规导出，接口不返回明文。

> 依赖决策：标准库没有 AES；引入 `cryptography`（成熟、预编译轮子）。若安装受限，降级为「只存脱敏 + SHA-256 指纹」，并在部署文档声明。

## 4.7 宾客验证码（services/guest_verification.py）

- `request_guest_code(phone)`：限流（5 次/分钟/IP）→ 校验手机号 → 生成 6 位码（demo 固定 123456）→ 写 `guest_verifications`（HMAC 哈希、300 秒有效、attempts=0）→ `SmsSender.send_code`（demo 不发送）→ 返回 `{expiresInSec,demoCode}`。
- `assert_and_consume_code(db, phone, code)`：在订单写事务内调用；不存在/过期/已使用/错误/尝试过多均 400；成功写 `consumed_at`；库存失败回滚不消费。
- 验证码不写日志；同 `Idempotency-Key` 重放不要求新码。

## 5. 服务模块

### 5.1 认证（services/auth.py + security.py）

- 密码：`hashlib.scrypt(password, salt, n=16384, r=8, p=1, dklen=64)`，格式 `scrypt$16384$8$1$<saltB64>$<hashB64>`；`hmac.compare_digest` 校验。
- 会话令牌：`base64url(JSON({sub,jti,role,name,iat,exp})) + '.' + base64url(HMAC-SHA256(payload, SESSION_SECRET))`；校验签名与 exp。
- 会话表：登录时写 `staff_sessions(jti, staff_id, issued_at, expires_at)`；`require_staff` 校验签名、exp、`revoked_at IS NULL`，并按 `staff_id` 读数据库确认员工 active 与当前 role；登出/停用写 `revoked_at`。
- Cookie：`yuju_session`，`httponly=True, samesite="strict", path="/", max_age=TTL, secure=COOKIE_SECURE`。
- 登录：限流 → 查用户（不存在时用固定假哈希做一次校验，避免时序枚举）→ 校验 → 停用 403 → 写 last_login_at、审计 → 签发令牌并写会话表。
- 令牌角色不作为权限唯一依据；每次请求以数据库中的当前角色为准（角色变更即时生效）。
- `require_staff(roles=None)`：FastAPI 依赖；解析 Cookie → 验签 → 查库确认 active → 返回 `StaffContext`；失败 401/403。
- 登出清 Cookie；`/api/auth/me` 返回当前员工。

### 5.2 房型与可订（services/catalog.py）

- `list_room_types()`：active 房型 + 房量；解析 `amenities`/`images` JSON；按 `sort_order`。
- `get_room_type(id)`：不存在 404。
- `get_availability(params, today)`：校验窗口/人数 → 逐夜 → 批量查价格与重叠订单 → 对每个房型调用纯函数 → 返回包含不可订房型的 DTO。**入住日 == 今天时，可售房数要减去 `cleaning` 房间数**（当天只能售卖可直接入住的 available 房）；多晚取各晚最小值；未来日期不排除 cleaning。

### 5.3 订单创建/查单/取消（services/orders.py）

创建关键事务：

```text
validate input
if idempotency_key: existing? return it
with db.transaction():
    rates = load rates
    sellable = count non-maintenance rooms
    overlapping = active orders overlap
    eval = evaluate_availability(...)
    if not available: raise 409
    order_no = next_order_no(db, today)
    INSERT orders(confirmed, nightly_prices, total_cents, idempotency_key, confirmed_at)
    INSERT order_events(order_created, guest)
    INSERT audit_logs(order_created, guest)
return public_detail
```

- 唯一索引冲突：幂等键冲突回滚后查已有订单返回（HTTP 200 + `Idempotent-Replay: true`）；订单号冲突重试一次。首次创建返回 201。
- 不做「先查后插」两段式；库存校验与插入同事务。
- 公开详情：`phone=None`、`phoneMasked`、`payments` 为空、公开时间线。
- 查单：订单不存在或手机号不匹配统一 404 `ORDER_NOT_FOUND`。
- 宾客取消：事务内重读 → 手机号校验 → `guest_cancel_allowed` → 条件更新 → 事件 + 审计。

### 5.4 员工订单（services/staff_orders.py）

- `list_orders(filters)`：动态 SQL 白名单；关键词 `order_no/guest_name/phone`；总数 + 分页；手机号脱敏。
- `get_order_detail(order_no)`：房型/房间/支付/事件；员工视图明文手机号、证件脱敏、`canCancel`。
- `check_in(order_no, input, staff)`：事务内校验状态、日期、房间（同房型/available/无在住占用）；条件更新订单；房间 occupied；`order_rooms`；押金；事件/审计；`rowcount != 1` 回滚。
- `check_out`：仅 checked_in 且 today ≥ check_in；允许提前与逾期退房；房间 cleaning；释放；尾款（非 0）；事件/审计。逾期在住期间可订库存按「占用今天」处理（见 4.3）。
- `mark_no_show`：仅 confirmed 且 today == check_in；其他日期 409（避免追溯改写历史间夜）。
- `staff_cancel`：仅 confirmed 且 today < check_in；原因必填；入住日当天及以后 409。
- `walk_in`：事务内建单（source=walk_in）→ 自动选房 → checked_in → 押金 → 事件/审计；复用可订评估，失败整体回滚。

### 5.5 房态（services/rooms.py）

- `get_board()`：房间 + 房型 + 在住订单；汇总各状态数量。
- `update_status(room_id, status, note, staff)`：拒绝 occupied 入参；占用中或被在住订单占用 → 409；改为 `maintenance` 时在同一事务内执行 `assert_maintenance_safe`：对 `[today, today+365]` 的每一晚计算 `sold(night)` 与变更后的 `sellable(night)`，任一晚 `sold > sellable` 则 409 `INVALID_STATE`（details: date/sold/sellableAfter），不做任何写入。`maintenance → available` 不需要守卫。
- 维修房不计可售；待清洁房计入未来可售但当天不可分配。

### 5.6 价格日历（services/rates.py）

- `get_calendar(from,to,room_type_id)`：逐日返回自定义价或默认价、停售、周末、是否自定义；跨度 ≤92 天。
- `update_rates(input, staff)`：店长权限；范围校验；事务内逐日 upsert；审计；返回影响天数。
- 改价不影响历史订单（价格快照）。

### 5.7 看板与日报（dashboard.py / reports.py）

- 看板按契约查询；时间戳按本地日边界过滤；无数据返回 0。`arrivals.expected` 含今天应到店的 confirmed/checked_in/checked_out；`checkedIn` 按今天实际入住计数；`departures.expected` 含今天应离店的 checked_in/checked_out；`checkedOut` 按今天实际退房计数；预计数不得小于已处理数。
- 日报逐日：`roomsSold`、`roomRevenueCents`、`sellableRooms`、`occupancyRate`、事件计数；入住率 = `roomsSold / sellableRooms`（可售房 = 全部 − 维修）；`arrivals` 按订单 `check_in`、`departures` 按订单 `check_out`、`cancellations/noShows` 按事件本地日期。
- 性能：日报区间 ≤92 天，按订单一次拉取后在 Python 中聚合，避免 N+1。

### 5.8 审计（services/audit.py）

- `record_order_event(db, order_id, type, actor, note)`；
- `record_audit(db, {action, actor, target_type, target_id, detail, request_id})`；`detail` JSON 字符串，禁止 PII 明文；
- 必须在业务事务内调用。

## 6. HTTP 层（main.py + errors.py + dependencies.py）

- `create_app(config, db, clock)`：FastAPI（`docs_url` 生产关闭或仅内网）→ 中间件（请求 ID、日志、安全头、Origin 校验、指标、限流）→ 异常处理器 → 路由 → 静态资源与 SPA 回落。
- 健康端点：`/api/health` 聚合、`/api/health/live` 存活、`/api/health/ready` 就绪（检查数据库）。
- 请求体上限 256KB（中间件读取 `content-length` 并拒绝）；仅接受 `application/json`（写接口）。
- 请求 ID：`X-Request-Id`（校验 ≤64 安全字符）或生成 `req_<随机>`；响应头回写；日志与错误体携带。
- 错误映射：
  - `AppError` → `{error:{code,message,details},requestId}`；
  - `RequestValidationError` → 400 `VALIDATION_ERROR`，`details` 字段名转 camelCase；
  - 其他未捕获 → 500，日志记录堆栈，响应通用文案。
- 响应压缩：`GZipMiddleware`（最小 500 字节）压缩 JS/CSS/JSON/SVG 等文本响应，静态资源与 API 均生效；图片由 WebP/JPEG 自身压缩。
- 安全头：CSP（`default-src 'self'; img-src 'self' data:; font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; frame-ancestors 'none'`）、X-Frame-Options、nosniff、Referrer-Policy、Permissions-Policy。
- Origin 校验：非 GET/HEAD 且带 Origin 时 host 必须等于请求 Host，否则 403。
- 限流：内存固定窗口，线程安全；按路由桶 + IP（可配 `TRUST_PROXY`）；429 + `Retry-After`。
- 静态：`/assets`、`/images` 由 `StaticFiles` 提供；`/{full_path:path}` 对非 `/api` GET 返回文件或 `index.html`；未知 `/api/*` 返回 JSON 404。
- 优雅停机：lifespan 关闭时 `db.close()`；Uvicorn 处理 SIGTERM。

## 7. 可观测性（metrics.py / logging_setup.py）

- `prometheus_client`：`Counter`、`Histogram`、`Gauge`；标签 `method/route/status`；路由使用模板路径避免基数爆炸。
- 指标名与标签见 API 契约 5.1；`/api/metrics` 校验 Bearer Token 后返回 `generate_latest()` 与 `CONTENT_TYPE_LATEST`。
- 业务计数：下单、入住、退房、取消；Gauge：活跃订单、房态数量；DB 大小、进程 RSS 用自定义 Gauge 采集。
- 日志：`logging` + JSON Formatter，字段 `ts,level,msg,requestId,method,route,status,durationMs,staffId`；错误含异常类型与堆栈；不记录请求体、Cookie、手机号、证件号。
- 访问日志与错误日志同格式；`LOG_LEVEL` 控制级别。

## 8. 启动与种子（main.py / seed.py）

- 顺序：load_config → Database → migrate → seed_if_empty（`SEED_DEMO` 或员工为空）→ create_app → uvicorn。
- 种子：员工（固定账号，密码取 env）、4 房型、30 房间、400 天价格日历、10 张演示订单（相对今天）、支付与事件；仅当员工表为空。
- 种子整体事务，失败回滚并退出，避免半初始化。
- 测试可调用 `seed_fixtures(db, today)` 写入最小数据。

## 9. 前端架构

- **路由**：`createBrowserRouter`；官网与员工布局分离；`/staff/*` 守卫调用 `/api/auth/me`，失败跳登录并带 `next`；`/staff/rates`、`/staff/reports` 仅店长。
- **数据层**：`apiFetch<T>` 统一 `credentials:"include"`、JSON、错误解析、请求 ID、401 事件；TanStack Query key 按契约；mutation 成功后 invalidate。
- **表单**：zod 与服务端规则一致；错误映射到字段；幂等键 `crypto.randomUUID()`。
- **URL 状态**：查询条件同步 URL；成功页只用路由 state 传订单对象，刷新后提示重新输入手机号查单，不把手机号写入 sessionStorage/localStorage。
- **样式**：Tailwind 4 `@theme` 令牌；响应式；动效统一；尊重 `prefers-reduced-motion`。
- **可访问性**：Dialog/Drawer 焦点陷阱、Esc、焦点归还；Toast `aria-live`；表单 `aria-describedby`；图片 alt；状态文字徽章。
- **性能**：路由级 lazy；首屏图 `fetchpriority=high`；不引入图表/动画/日期库；构建后检查 gzip。
- **测试锚点**：`data-testid` 清单见 UI 规范。

## 10. 关键失败路径与处理

| 场景 | 处理 |
|---|---|
| 并发抢最后一间房 | 写事务 + 区间重算 + 条件插入；失败方 409，无脏数据 |
| 重复点击预定 | 前端禁用 + 幂等键；同键返回原订单 |
| 并发入住同一订单 | 条件更新 `WHERE status='confirmed'`；仅一个成功 |
| 入住时房间被占/维修 | 事务内校验失败 → `ROOM_UNAVAILABLE`，全量回滚 |
| 数据库锁超时 | 503；日志记录；备份恢复 |
| 会话过期 | 401 → 前端跳登录，保留 next |
| 改价与下单并发 | 下单事务内读价快照；提交后新单才用新价 |
| 静态资源缺失 | 404 回落 index；API 路径不回落 HTML |
| 日志含敏感信息 | 过滤 + 审计白名单；评审 grep 抽查 |

## 11. 测试设计接口

- 纯领域：pytest 直接调用，覆盖日期/价格/库存/状态机边界。
- 服务：临时 SQLite + 固定时钟，验证事务回滚与副作用。
- 路由：FastAPI `TestClient`，覆盖鉴权/角色/校验/错误码。
- 并发：`ThreadPoolExecutor` 50 并发创建订单；真实服务黑盒另测。
- 会话：登出/撤销后旧 Cookie 401；角色变更即时生效；篡改/过期令牌 401。
- 库存：改维修守卫、逾期在住占用、部分唯一索引重复入住。
- 覆盖率：`pytest --cov=app --cov-report=term-missing`；领域/服务行 ≥80%，分支 ≥75%。
- 性能：autocannon 打真实 Uvicorn 进程；资源采样 `ps`/`resource`。

## 12. 模块评审检查表

- [ ] 每个模块职责单一，依赖方向无环。
- [ ] 所有写操作用 `transaction()`，状态更新带条件；事件与审计同事务。
- [ ] 金额/日期/时区/边界与业务规则一致。
- [ ] 错误码与契约一致，无内部信息泄漏。
- [ ] 鉴权覆盖所有员工路由，角色校验有测试。
- [ ] 输入校验完整（Pydantic + 业务校验）。
- [ ] 日志/指标/脱敏满足可观测性与安全要求。
- [ ] 每个模块至少 3 个测试切入点，关键算法有边界用例。

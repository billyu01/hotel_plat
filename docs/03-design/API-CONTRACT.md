# 屿居酒店管理系统 · 接口契约（API Contract）

> 版本：v1.0 ｜ 冻结日期：2026-12-14 ｜ 状态：**已冻结**，后端与前端唯一对接依据
> 共享类型：`packages/contract/src/index.ts`；数据模型：`docs/03-design/DATA-MODEL.md`；业务规则：`docs/01-requirements/business-rules.md`
> 任何字段、状态、错误码变更：先改本文件与共享类型，再同步实现与测试。

## 1. 通用约定

- 基底路径：`/api`；生产环境前后端同源，无跨域。开发环境 Vite 将 `/api` 代理到 `http://127.0.0.1:8080`。
- 编码：请求与响应均为 `application/json; charset=utf-8`。
- 时间：日期字段 `YYYY-MM-DD`（酒店本地日历日，Asia/Shanghai）；时间戳字段 ISO 8601 UTC（如 `2026-12-14T03:20:00.000Z`）。
- 金额：整数「分」(`priceCents`、`totalCents`)，人民币，前端除以 100 展示。禁止浮点。
- 分页：`page` 从 1 开始，`pageSize` 1–50（默认 20）；响应 `{ items, page, pageSize, total, totalPages }`。
- 请求 ID：服务端生成或透传 `X-Request-Id`，响应头回写，响应体错误含 `requestId`；日志与审计均带。
- 员工鉴权：登录后服务端种 `HttpOnly` Cookie `yuju_session`（`SameSite=Strict`、`Path=/`、`Max-Age=43200`，HTTPS 下加 `Secure`）。前端不读取令牌，只依赖 `/api/auth/me`。
- 防跨站请求伪造：所有非 GET 请求若带 `Origin`，其主机必须与请求 `Host` 一致，否则 403 `FORBIDDEN`。
- 安全响应头：`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: strict-origin-when-cross-origin`、`Content-Security-Policy`（见架构文档）、`Permissions-Policy`。
- 缓存：公开目录接口 `Cache-Control: public, max-age=60`；员工接口与订单查询 `no-store`。
- 输入：除登录外所有 JSON 字段做白名单校验；未知字段忽略；字符串 trim；拒绝超出上限的请求体（256KB）。

### 1.1 错误响应

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "手机号格式不正确",
    "details": [{ "field": "phone", "message": "请输入 11 位手机号" }]
  },
  "requestId": "req_01HX..."
}
```

| HTTP | code | 场景 |
|---|---|---|
| 400 | `VALIDATION_ERROR` | 参数缺失/格式错误/业务参数越界 |
| 400 | `DATE_OUT_OF_RANGE` | 日期早于今天、超过 365 天、离店不晚于入住、超过 30 晚 |
| 400 | `CAPACITY_EXCEEDED` | 人数超过所选房型可住上限 |
| 401 | `UNAUTHORIZED` | 未登录、会话过期、账号密码错误（对外统一文案） |
| 403 | `FORBIDDEN` | 角色不足、来源校验失败 |
| 404 | `NOT_FOUND` | 资源不存在（房型、房间、订单等） |
| 404 | `ORDER_NOT_FOUND` | 订单查询不匹配（订单号或手机号错误，防枚举统一文案） |
| 409 | `SOLD_OUT` | 所选日期房型无库存 |
| 409 | `STOP_SELL` | 日期被停售 |
| 409 | `INVALID_STATE` | 订单状态不允许该操作；改维修导致已售超可售 |
| 409 | `ROOM_UNAVAILABLE` | 入住选房时房间不可用 |
| 429 | `RATE_LIMITED` | 触发限流，响应头含 `Retry-After`（秒） |
| 500 | `INTERNAL_ERROR` | 未预期异常，不暴露堆栈 |
| 503 | `SERVICE_UNAVAILABLE` | 数据库不可用/启动未完成 |

### 1.2 限流（按客户端 IP，内存固定窗口）

| 接口 | 限制 |
|---|---|
| `POST /api/auth/login` | 5 次/分钟/IP，5 次/分钟/用户名 |
| `POST /api/auth/guest/code` | 5 次/分钟/IP |
| `POST /api/auth/guest/login` | 5 次/分钟/IP |
| `POST /api/orders` | 10 次/分钟/IP |
| `POST /api/orders/lookup` | 15 次/分钟/IP |
| `POST /api/orders/:orderNo/cancel` | 10 次/分钟/IP |
| 员工写操作 | 120 次/分钟/IP |
| 其它接口 | 300 次/分钟/IP |

## 2. 公开接口（宾客，无需登录）

### 2.1 健康检查
- `GET /api/health`：聚合状态，返回 `HealthResponse`；数据库正常 200，异常 503 且 `status:"degraded"`。
- `GET /api/health/live`：存活探针，进程可响应即 200（不检查数据库）。
- `GET /api/health/ready`：就绪探针，数据库可用 200，否则 503（结构同 HealthResponse）。
- 均无需鉴权，不返回敏感信息。

### 2.2 `GET /api/room-types`
返回全部启用房型（含房量），按 `sortOrder`：

```json
{
  "items": [
    {
      "id": 1, "code": "woodland_king", "name": "栖木大床房", "englishName": "Woodland King",
      "tagline": "把树影与晨光一起住进来",
      "description": "……", "capacityAdults": 2, "capacityChildren": 1,
      "bedType": "1.8m 大床", "sizeSqm": 32, "basePriceCents": 68800,
      "images": [{ "src": "/images/rooms/woodland-1.jpg", "alt": "栖木大床房" }],
      "amenities": ["独立浴缸", "落地窗", "手冲咖啡"],
      "roomCount": 10
    }
  ]
}
```

### 2.3 `GET /api/room-types/:id`
单个房型（`RoomTypeDetail`）；不存在 404 `NOT_FOUND`。

### 2.4 `GET /api/availability`
查询参数：`checkIn`、`checkOut`、`adultCount`（默认 2）、`childCount`（默认 0）、`roomCount`（默认 1）。

- 校验：日期合法且 `today <= checkIn < checkOut <= today+365`；`1 <= nights <= 30`；`1 <= roomCount <= 3`；`1 <= adultCount <= 6`；`0 <= childCount <= 4`；`adultCount + childCount <= 8`。
- 返回所有启用房型（含不可订的），便于前端展示「售罄/停售/人数不符」。
- `available` 判定：日期区间内每一晚 `bookableRooms - occupiedRooms >= roomCount`，且无停售，且人数不超过 `roomCount × 房型容量`。
- `totalCents = sum(nightlyRates.priceCents) × roomCount`。
- 停售只影响对应晚；只要有一晚停售，整段不可订，`reason = "STOP_SELL"`（优先于 SOLD_OUT 展示）。
- 待清洁房计入未来可售，但**入住日为今天时不计入当天可售**（当天只能售卖可直接入住的 available 房）；多晚订单按各晚可售量最小值计算。入住日 > 今天时 cleaning 不影响可售。
- 没有价格记录时按 `basePriceCents` + 周末（周五、周六入住夜）+15% 取整到元；种子数据会写入完整价格日历。

```json
{
  "checkIn": "2026-12-20", "checkOut": "2026-12-22", "nights": 2,
  "roomCount": 1, "adultCount": 2, "childCount": 0, "currency": "CNY",
  "items": [
    {
      "roomType": { "id": 1, "name": "栖木大床房", "…": "其余同 RoomTypeDetail" },
      "available": true, "availableRooms": 6, "reason": null,
      "nightlyRates": [
        { "date": "2026-12-20", "priceCents": 68800 },
        { "date": "2026-12-21", "priceCents": 68800 }
      ],
      "totalCents": 137600
    }
  ]
}
```

### 2.5 `POST /api/orders`（创建预定）
请求头可选 `Idempotency-Key: <uuid>`（前端必须发送；同键重复请求永远返回第一次创建的订单）。首次创建返回 201；同一键重放返回 **200** + 响应头 `Idempotent-Replay: true` + 同一 `{order}`。

```json
{
  "roomTypeId": 1, "checkIn": "2026-12-20", "checkOut": "2026-12-22",
  "roomCount": 1, "adultCount": 2, "childCount": 0,
  "guestName": "林晚", "phone": "13800138000",
  "verificationCode": "123456",
  "email": "lin@example.com", "specialRequests": "希望安静楼层，预计 20:00 到店",
  "arrivalTime": "20:00"
}
```

校验：`guestName` 2–30 字符（中英文、空格、·）；`phone` 匹配 `^1[3-9]\d{9}$`；`email` 可选合法邮箱 ≤120；`specialRequests` ≤300；`arrivalTime` `HH:mm`（08:00–23:59）可选。

- 成功：`201 { "order": OrderDetail }`，公开视图：`phone` 为 null、`phoneMasked` 有值；`payments` 返回（演示支付记录，如无则为空数组）；`timeline` 含「预定已提交」。
- 库存校验在数据库写事务内完成，冲突返回 `409 SOLD_OUT` / `STOP_SELL`。
- 下单成功即 `confirmed`（到店支付），库存占用；无自动过期。
- 同订单号格式：`YJ` + `YYYYMMDD` + 6 位当日序号，例 `YJ20261214000001`。
- 失败不产生订单、不产生库存占用。

### 2.6 `POST /api/orders/lookup`（宾客查单）
请求：`{ "orderNo": "YJ20261214000001", "phone": "13800138000" }`
- 成功 200 `{ "order": OrderDetail }`（公开视图）。
- 订单不存在、手机号不匹配、格式错误一律 404 `ORDER_NOT_FOUND`，文案「订单号或手机号不匹配」，防枚举。
- 无鉴权但有频率限制；响应 `Cache-Control: no-store`。

### 2.7 `POST /api/orders/:orderNo/cancel`（宾客取消）
请求：`{ "phone": "13800138000", "reason": "行程变更" }`（phone 必填，reason ≤100 可选）
- 前置：订单存在且手机号匹配；状态 `confirmed`；**酒店本地日期 < checkIn**。
- 成功 200 `{ "order": OrderDetail }`，状态 `cancelled`，释放库存，写事件与审计。
- 当天及之后 409 `INVALID_STATE`，文案「入住当天起请联系酒店前台取消」。
- 在住/已退房/已取消/未到店 409 `INVALID_STATE`。

### 2.8 `POST /api/auth/guest/code`（宾客手机号验证码）
请求：`{ "phone": "13800138000" }`
- 校验手机号格式；限流 5 次/分钟/IP；同手机号重发会覆盖旧码并重置尝试次数。
- 成功 200 `{ "expiresInSec": 300, "demoCode": "123456" }`。当前 `SMS_PROVIDER=demo`，演示码固定 `123456` 且返回给前端展示；接入真实短信后 `demoCode` 返回 null，验证码只通过短信发送。
- 验证码 6 位数字、5 分钟内有效、只能使用一次；连续错误 5 次后必须重新获取。
- 验证码不明文入库；日志不记录验证码。
- 该接口不创建会话，只用于预定前的手机号归属验证。

### 2.9 `POST /api/auth/guest/login`（宾客登录）
请求：`{ "phone": "13800138000", "verificationCode": "123456" }`
- 验证码必须先通过 2.8 获取且未过期、未使用；登录成功一次性消费。
- 成功 200 `{ "user": { "phone": "13800138000", "phoneMasked": "138****8000" } }`，并种 HttpOnly Cookie `yuju_guest`（`SameSite=Strict`、`Path=/`、`Max-Age=2592000`，HTTPS 下 `Secure`），有效期 30 天。
- 验证码错误/过期/已使用 400 `VALIDATION_ERROR`；手机号格式错误 400；限流 5 次/分钟/IP。
- 登录态可撤销；登出/过期后旧 Cookie 访问受保护接口返回 401。

### 2.10 `GET /api/auth/guest/me`
- 已登录 200 `{ "user": GuestUser }`；未登录/过期 401 `UNAUTHORIZED`。

### 2.11 `POST /api/auth/guest/logout`
- 撤销当前宾客会话、清除 `yuju_guest`，204；未登录也返回 204。

## 3. 员工认证

### 3.1 `POST /api/auth/login`
请求：`{ "username": "frontdesk", "password": "..." }`
- 成功 200 `{ "user": StaffUser }` + `Set-Cookie: yuju_session=...; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`。
- 失败 401 `UNAUTHORIZED`，统一文案「用户名或密码不正确」，不区分账号是否存在。
- 账号停用 403 `FORBIDDEN`。
- 登录成功写 `last_login_at`，审计 `staff_login`。

### 3.2 `POST /api/auth/logout`
- 服务端把当前会话 `jti` 标记为已撤销（`staff_sessions.revoked_at`），清除 Cookie，204。无需登录也返回 204（幂等）。
- 撤销后旧 Cookie 再访问任何员工接口（含 `/api/auth/me`）返回 401。

### 3.3 `GET /api/auth/me`
- 已登录 200 `{ "user": StaffUser }`；未登录 401 `UNAUTHORIZED`。
- 令牌有效期 12 小时，过期即失效；每次请求校验 `jti` 未撤销，并从数据库读取员工当前角色与启停状态（角色变更即时生效）；前端收到 401 自动回登录页。

## 4. 员工接口

权限：`front_desk` 与 `manager` 均可访问第 4.1–4.9；`manager` 额外可访问 4.10–4.11；具体见每节标注。

### 4.1 `GET /api/staff/dashboard`
今日经营看板（酒店本地日期）。返回 `DashboardData`：

```json
{
  "date": "2026-12-14",
  "arrivals": { "expected": 3, "checkedIn": 1, "list": [DashboardOrderRef] },
  "departures": { "expected": 2, "checkedOut": 0, "list": [DashboardOrderRef] },
  "inHouse": { "roomCount": 8, "guestCount": 12, "list": [DashboardOrderRef] },
  "occupancy": { "occupiedRooms": 8, "sellableRooms": 29, "rate": 0.276 },
  "revenueTodayCents": 560000,
  "bookingsToday": 4,
  "cancellationsToday": 1,
  "noShowsToday": 0,
  "roomStatus": { "available": 18, "occupied": 8, "cleaning": 3, "maintenance": 1 },
  "trend": [{ "date": "2026-12-08", "occupancyRate": 0.4, "revenueCents": 420000 }]
}
```

- `arrivals.expected`：`check_in = today` 且状态属于 `confirmed`/`checked_in`/`checked_out`（今天应到店的全部客人，含已到店）；`checkedIn`：`check_in = today` 且 `checked_in_at` 的酒店本地日期为今天。
- `departures.expected`：`check_out = today` 且状态属于 `checked_in`/`checked_out`；`checkedOut`：`check_out = today` 且 `checked_out_at` 的酒店本地日期为今天。
- `inHouse`：状态 `checked_in` 的订单房间数与住客数。
- `occupancy`：当前 `occupied` 房间 / 可售房（非维修房）。
- `revenueTodayCents`：今日新增支付流水合计（押金+尾款，不含退款）。
- `trend`：截至今日最近 7 天，按日计算入住率与当日新增支付。

### 4.2 `GET /api/staff/orders`
查询参数：`status`（可选，`all` 或单个状态）、`keyword`（订单号/姓名/手机号，≤50）、`checkInFrom`、`checkInTo`、`page`、`pageSize`、`sort`（`createdAt_desc` 默认 / `checkIn_asc` / `checkOut_asc`）。
- 返回 `Paginated<OrderSummary>`；员工列表手机号脱敏。
- 日期筛选作用于 `check_in`；非法日期 400。

### 4.3 `GET /api/staff/orders/:orderNo`
返回 `200 { "order": OrderDetail }`（员工视图）：`phone` 为明文、`idNoMasked` 脱敏（如 `1101**********1234`），`payments`、`timeline`、`canCancel` 完整。订单不存在 404。

### 4.4 `POST /api/staff/orders/:orderNo/check-in`（办理入住）
```json
{
  "roomIds": [3], "idType": "id_card", "idNo": "110101199001011234",
  "depositAmountCents": 20000, "depositMethod": "wechat", "note": "客人要求加床"
}
```
- 前置：状态 `confirmed`；`checkIn <= today < checkOut`；`roomIds.length == roomCount`；房间均属该房型、状态 `available`、且未被其它在住订单占用。
- `idNo` 6–30 位字母数字（身份证 18 位校验最后一位 X 大小写）；`depositAmountCents` 为**本次所有房间的押金合计**，0–1000000；押金 >0 时写 `payments(kind=deposit)`。前端按「元/间 × 间数」换算后提交。
- 副作用（单事务）：订单 → `checked_in`、`checked_in_at`、写证件脱敏存储、房间 → `occupied`、写 `order_rooms`、事件 `checked_in`/`room_assigned`/`payment_recorded`、审计。
- 成功 200 `{ "order": OrderDetail }`。
- 状态不符 409 `INVALID_STATE`；房间被占 409 `ROOM_UNAVAILABLE`；房型不符/数量不符 400 `VALIDATION_ERROR`。
- 重复点击：第二次因状态已变返回 409，前端需提示「该订单已办理入住」。

### 4.5 `POST /api/staff/orders/:orderNo/check-out`（办理退房）
```json
{ "finalPaymentAmountCents": 117600, "finalPaymentMethod": "card", "note": "押金抵扣后刷卡" }
```
- 前置：状态 `checked_in` 且 `today >= checkIn`；允许提前退房，也允许超过 `checkOut` 的逾期退房。逾期退房后订单按 `[checkIn, checkOut)` 保留历史间夜。
- 结算金额 = 订单总额 - 已收押金，允许差异（多退少补），`note` 记录差异原因；金额范围 -1000000～2000000。
- 副作用：订单 → `checked_out`、`checked_out_at`、写 `payments(kind=final)`（金额非 0 时）、房间 → `cleaning`、释放 `order_rooms.released_at`、事件、审计。
- 成功 200 `{ "order": OrderDetail }`；状态不符 409。

### 4.6 `POST /api/staff/orders/:orderNo/no-show`（未到店）
请求：`{ "note": "电话未接通" }`（可选）
- 前置：状态 `confirmed` 且 `today == checkIn`（仅入住日当天）；其他日期 409 `INVALID_STATE`。
- 订单 → `no_show`、释放库存；事件 + 审计。重复操作 409。

### 4.7 `POST /api/staff/orders/:orderNo/cancel`（员工取消）
请求：`{ "reason": "客人电话取消" }`（必填 2–200 字符）
- 前置：状态 `confirmed` 且 `today < checkIn`（入住日当天及以后不可取消；须走未到店或入住/退房流程）。
- 订单 → `cancelled`；释放库存；事件 + 审计。409 状态不符。

### 4.8 `POST /api/staff/walk-in`（散客入住）
请求：`WalkInInput` = 创建订单字段 + 入住字段（`roomIds` 由服务端自动选房，不传）。
- 校验同创建订单 + 入住；`checkIn` 必须等于今天，`checkOut` 晚于今天。
- 单事务：创建 `source=walk_in` 订单 → 自动分配该房型可用房间 → `checked_in` → 收押金 → 返回 201 `{ "order": OrderDetail }`。
- 无房 409 `SOLD_OUT`；房间不足 409 `ROOM_UNAVAILABLE`。

### 4.9 `GET /api/staff/rooms` / `PATCH /api/staff/rooms/:roomId/status`
- GET 返回 `RoomBoardResponse`，含当前在住订单摘要；按楼层与房号排序。
- PATCH 请求 `{ "status": "available" | "cleaning" | "maintenance", "note": "..." }`；`occupied` 不允许手工设置（409）。
- 占用中的房间不允许改为其它状态（409），必须先退房。
- 变更写审计 `room_status_changed`；成功返回更新后的 `RoomBoardItem`。
- 维修房不计入可售房，不能分配入住。
- **改维修守卫**：把房间改为 `maintenance` 时，服务端在事务内检查该房型未来 `[今天, 今天+365]` 每一晚；若变更后出现「已售间数 > 新可售房数」，返回 409 `INVALID_STATE`（`details` 含 `date`、`sold`、`sellableAfter`），房态与订单均不改变。`maintenance → available` 不需要守卫。

### 4.10 `GET /api/staff/rates`（店长）
查询：`from`、`to`（必填，跨度 ≤ 92 天）、`roomTypeId`（可选）。
- 返回区间内每个房型×日期的价格；`isCustomized=true` 仅表示店长手工改过该行（`updated_by` 非空）；种子行与按规则计算的默认价均为 false。
- 非店长 403 `FORBIDDEN`。

### 4.11 `PUT /api/staff/rates`（店长，批量改价/停售）
```json
{ "roomTypeId": 1, "from": "2026-12-20", "to": "2026-12-31", "priceCents": 72800, "stopSell": false }
```
- `priceCents` 与 `stopSell` 至少提供一个；`priceCents` 10000–1000000；日期范围在今天～今天+365 且 ≤92 天。
- 逐日 upsert，写入 `room_rates`；`updated_by` 为当前员工；写审计 `rates_updated`（含范围与原值摘要）。
- 返回 `{ "updated": 12 }`；不存在的房型 404。

### 4.12 `GET /api/staff/reports/daily`（店长）
查询：`from`、`to`（必填，跨度 ≤ 92 天，允许过去日期）。
- 返回 `DailyReportResponse`（逐日与合计都含 `sellableRooms`）。
- 计算口径：`roomsSold` = 当日每个订单的 `room_count`（状态 `confirmed`/`checked_in`/`checked_out`，按 `[check_in, check_out)` 覆盖该日）；`roomRevenueCents` = 当日快照房价 × 间数；`occupancyRate = roomsSold / sellableRooms`（可售房 = 全部房间 − 维修房）；`arrivals` 按订单 `check_in = 日期` 计数，`departures` 按订单 `check_out = 日期` 计数，`cancellations`/`noShows` 按事件发生日期（酒店本地日）计数。
- 非店长 403。

### 4.13 宾客订单（登录态，无需订单号）
以下接口均要求 `yuju_guest` 会话；只允许访问会话手机号自己的订单，否则 404。响应均为公开视图（手机号脱敏、员工备注/支付备注隐藏）。

- `GET /api/guest/orders?status=&page=&pageSize=` → `Paginated<OrderSummary>`；`status` 可选 `confirmed/checked_in/checked_out/cancelled/no_show`；按创建时间倒序。
- `GET /api/guest/orders/:orderNo` → `{ "order": OrderDetail }`。
- `POST /api/guest/orders/:orderNo/cancel` body `{ "reason": "行程变更" }`（reason ≤100 可选）→ `{ "order": OrderDetail }`；仅 `confirmed` 且入住日前可取消。
- `PATCH /api/guest/orders/:orderNo` body `{ "checkIn"?: "YYYY-MM-DD", "checkOut"?: "YYYY-MM-DD", "roomCount"?: 1..3 }`：
  - 仅 `confirmed` 且酒店本地日期 < 原入住日；至少提供一项；
  - 新日期/间数必须满足窗口、1–30 晚、1–3 间、人数容量、停售与库存；
  - 库存校验排除当前订单自身（同日期同间数允许原样提交但不产生空调整）；
  - 重算逐夜价格快照与 `totalCents`；写 `note` 事件与 `audit_logs(action=order_adjusted)`；
  - 成功 200 `{ "order": OrderDetail }`；非法 400/`INVALID_STATE`/`SOLD_OUT` 409；失败回滚。

## 5. 运维接口

### 5.1 `GET /api/metrics`
- 需要 `Authorization: Bearer <METRICS_TOKEN>`；失败 401。
- Prometheus 文本格式（`text/plain; version=0.0.4`）。指标：
  - `yuju_http_requests_total{method,route,status}`
  - `yuju_http_request_duration_seconds_bucket{le,method,route}` + `_sum` + `_count`
  - `yuju_orders_created_total{source}`
  - `yuju_checkins_total`、`yuju_checkouts_total`、`yuju_cancellations_total{actor}`
  - `yuju_active_orders`、`yuju_rooms{status}`
  - `yuju_db_size_bytes`、`yuju_process_resident_memory_bytes`、`yuju_process_uptime_seconds`
  - `yuju_http_errors_total{code}`

### 5.2 静态资源与单页回落
- 生产：`/` 与所有非 `/api/*` GET 请求回落 `apps/web/dist/index.html`。
- 静态资源带内容哈希，长缓存；`index.html` 不缓存；文本资源（JS/CSS/JSON/SVG）经 gzip 压缩传输。
- 未匹配的 `/api/*` 返回 404 JSON；路径存在但方法不允许返回 405 JSON。

## 6. 订单状态与可用操作

| 当前状态 | 宾客取消 | 员工取消 | 办理入住 | 办理退房 | 未到店登记 |
|---|---|---|---|---|---|
| `confirmed` | 入住日前可 | 入住日前可 | 入住日当天起可 | 否 | 仅入住日当天可 |
| `checked_in` | 否 | 否 | 否 | 可 | 否 |
| `checked_out` | 否 | 否 | 否 | 否 | 否 |
| `cancelled` | 否 | 否 | 否 | 否 | 否 |
| `no_show` | 否 | 否 | 否 | 否 | 否 |

- 状态流转只能通过上表操作发生，禁止跳步。
- 每次流转必须写 `order_events` 与 `audit_logs`（宾客操作 actor_type=guest，员工=staff，系统=system）。
- 并发操作：同一订单的入住/退房/取消通过数据库事务 + 状态条件更新（`UPDATE ... WHERE status=?`）保证只成功一次。

## 7. 数据脱敏

| 字段 | 公开/列表视图 | 员工详情视图 | 日志/审计 |
|---|---|---|---|
| 手机号 | `138****8000` | 明文 | 不记录 |
| 证件号 | 不返回 | `1101**********1234` | 不记录 |
| 姓名 | 全名（宾客凭手机号验证后可见；员工列表/详情也可见） | 明文 | 不记录 |
| 邮箱 | 不返回 | 明文 | 不记录 |

## 8. 前端调用约定

- 所有请求 `credentials: "include"`；JSON 头；统一错误解析为 `ApiErrorBody`。
- 收到 401：清空登录态并跳转 `/staff/login?next=...`。
- 列表与查询使用 TanStack Query，key 规范：`["availability", params]`、`["orders", filters]`、`["order", orderNo]`、`["dashboard"]`、`["rooms"]`、`["rates", range]`、`["reports", range]`。
- 预定提交按钮：提交中禁用 + 客户端生成幂等键；成功后跳转 `/booking/success/:orderNo`；成功页只用路由 state 传订单对象，刷新后提示重新输入手机号查单，**不把手机号写入 sessionStorage/localStorage**。
- 时间展示统一 Asia/Shanghai；金额统一 `¥1,234.00`；日期展示 `2026年12月20日 周日`。

## 9. 评审补充约定（2026-12-14）

- 日报响应 `days[]` 与 `totals` 必须包含 `sellableRooms`（整数）；入住率分母不得写死 30。
- 事件类型固定集合：`order_created`、`order_cancelled`、`checked_in`、`checked_out`、`no_show`、`room_assigned`、`payment_recorded`、`note`。
- 价格缺失回退默认价；不存在「缺价格返回 500」。
- 幂等键永久唯一；同键重放返回 200 + `Idempotent-Replay: true`。
- 请求体上限 256KB。
- 预定页路由 `/book/:roomTypeId`；订单查询页 `/orders`。
- 员工会话由 `staff_sessions` 表记录并可撤销；登录、登出、鉴权均需读写该表。
- 逾期在住（`checked_in` 且 `check_out <= today`）在可订计算中视为占用今天（effectiveCheckOut = today+1），退房后释放。

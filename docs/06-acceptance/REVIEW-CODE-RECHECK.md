# 屿居酒店管理系统 · 代码评审复核报告（REVIEW-CODE-RECHECK）

> 复核对象：初审 `docs/06-acceptance/REVIEW-CODE.md` 的 P0-01、P1-01～P1-03，以及本轮新增的 cleaning 可售、幂等重放、gzip/首屏优化
> 复核快照：2026-12-14 14:17（Asia/Shanghai）
> 复核方式：只读复核；未修改源码与既有文档；未启动 8080 服务；以当前工作区、临时库/TestClient、现有测试和真实演示库为准
> 初审报告：`docs/06-acceptance/REVIEW-CODE.md`

## 0. 复核结论

### 0.1 结论：PASS（P0/P1 全部关闭；剩余 P2 不阻断验收）

初审的 4 个阻断/严重问题均已关闭：

- **P0-01 多间房押金**：已改为「单间金额 × 间数」，CheckinPage、WalkIn 都传 `roomCount`；前端 38 条测试通过；真实 2 间房订单 `YJ20261214000032` 的数据库押金为 **40000 分**，分配房间 301、303 均为 occupied。
- **P1-01 负数退款**：`yuanToCents(input, { signed: true })` 已覆盖退房输入、比较和回填；-488、-0.01、-10000、20000 均有单测，前端 38 条测试通过。
- **P1-02 看板 expected**：实现、`API-CONTRACT`、`CANONICAL-FACTS`、PRD、SRS、DETAILED-DESIGN、TEST-PLAN 已统一为「今天应到店的 confirmed/checked_in/checked_out」；前端卡片文案改为「已入住 / 应到店」。
- **P1-03 备份权限**：`backup.sh` 已把 `data` 和 `data/backups` 收紧到 0700，备份文件和历史备份均为 0600；实测 `data/backups` 为 `drwx------`，三份备份均为 `-rw-------`。

**是否可进入最终验收：可以。** P0/P1 没有剩余阻断；剩余 15 项 P2 属于非阻断改进，建议在验收期间或验收后清理。

### 0.2 数量

- P0：**0**（初审 1 项已关闭）
- P1：**0**（初审 3 项已关闭）
- P2：**15** 项仍开放或部分开放（详见第 4 节）
  - 其中 P2-01、P2-08 为「部分关闭」：原问题的一部分已修复，剩余部分仍在清单中。

### 0.3 复核范围与限制

- 已重跑：pytest、覆盖率、ruff、mypy、前端 typecheck、前端 vitest。
- 已核对：当前源码、真实演示库 `data/hotel.db`、测试断言、契约与设计文档、备份目录/文件权限、gzip 响应头、LCP 证据文件。
- 未重跑：8080 真实浏览器 E2E、ApacheBench 50 并发、Lighthouse、生产构建；这些使用现有 `docs/04-testing/evidence/` 证据核对，不在本次复核中重新判定数值。

## 1. P0/P1 逐项关闭证据

### 1.1 P0-01 多间房押金：已关闭

**代码位置与行为**

- `apps/web/src/lib/validation.ts:144-170`：`validateCheckinForm(values, roomCount = 1)` 先算 `perRoomCents`，再乘 `rooms`；合计超过 1000000 分时报「押金合计需在 0–10,000 元之间」。
- `apps/web/src/pages/staff/CheckinPage.tsx:311-320`：办理入住调用 `validateCheckinForm(..., selectedOrder.roomCount)`。
- `apps/web/src/pages/staff/CheckinPage.tsx:527-536`：提交前再次用 `selectedOrder.roomCount` 校验。
- `apps/web/src/pages/staff/CheckinPage.tsx:895`：页面提示仍按「每间 × 间数」展示合计。
- 散客路径：`validation.ts:227-258` 用 `values.roomCount`；`CheckinPage.tsx:455-477` 把 `parsed.data.roomCount` 与合计押金一起提交。
- 后端 `apps/server/app/services/staff_orders.py:232-247` 把收到的 `deposit_amount_cents` 原样写入 `payments(kind='deposit')`，前端现在传入的是合计，语义一致。

**测试与真实数据证据**

- 前端测试：
  - `apps/web/src/lib/validation.test.ts:112-124`：2 间房、200 元/间 → `depositCents=40000`；2 间房 6000 元 → 合计 12000 元超上限。
  - `apps/web/src/lib/validation.test.ts:159-169`：散客 2 间房 200 元/间 → `depositCents=40000`。
- 前端整体：`pnpm --filter @hotel/web test` → **38 passed**（4 个测试文件）。
- 真实演示库只读查询：

```text
order YJ20261214000032:
  status=checked_in, room_count=2, total_cents=137600
  payments=[{kind:'deposit', amount_cents:40000}]
  rooms=[{room_no:'301', status:'occupied'}, {room_no:'303', status:'occupied'}]
```

这与「2 间 × 200 元/间 = 40000 分」一致，P0-01 关闭。

### 1.2 P1-01 负数退款：已关闭

**代码位置与行为**

- `apps/web/src/lib/format.ts:29-44`：`yuanToCents(input, { signed = false })`；`signed: true` 时允许前导 `-`，`-0.00` 归一为 0，`-488.001`、`--488`、无 `signed` 的 `-488` 仍返回 `null`。
- `apps/web/src/pages/staff/StaffOrdersPage.tsx:233-235`：退房提交使用 `yuanToCents(finalAmount, { signed: true })`，再按 -1000000～2000000 分校验。
- `apps/web/src/pages/staff/StaffOrdersPage.tsx:300-303`：参考尾款、差异判断、备注必填判断都使用签名金额。
- `apps/web/src/pages/staff/StaffOrdersPage.tsx:886-903`：输入框提示「负数表示退款」，错误文案与签名金额一致。

**测试证据**

- `apps/web/src/lib/format.test.ts:39-50`：覆盖 -488、-0.01、-10000、20000、-0.00、-488.001、--488、无 signed 的 -488、`formatSignedMoney`。
- 前端 38 条测试全部通过；退房输入、比较、回填都用同一签名解析，P1-01 关闭。

### 1.3 P1-02 看板 expected 口径：已关闭

**代码与文档已统一**

- 实现：`apps/server/app/services/dashboard.py:105-110` 到店列表包含 `confirmed`/`checked_in`/`checked_out`，离店列表包含 `checked_in`/`checked_out`；`:146-155` 的 `expected` 取列表长度，`checkedIn`/`checkedOut` 按今天实际发生时间计数。
- API 契约：`docs/03-design/API-CONTRACT.md:195-196` 已改为「今天应到店的全部客人，含已到店」「今天应离店的 checked_in/checked_out」。
- 权威事实表：`docs/00-brief/CANONICAL-FACTS.md:72` 同步。
- PRD：`docs/01-requirements/PRD.md:448-449` 同步。
- SRS：`docs/01-requirements/SRS.md:431` 同步。
- 详细设计：`docs/03-design/DETAILED-DESIGN.md:246` 同步。
- 测试计划：`docs/04-testing/TEST-PLAN.md:213` 同步。
- 前端文案：`apps/web/src/pages/staff/DashboardPage.tsx:312` 改为「已入住 / 应到店」，「预计数不得小于已处理数」的口径已有测试覆盖。

**测试证据**

- `apps/server/tests/test_review_fixes.py:473-500`：今日订单入住后仍计入 expected，退房后 expected 仍为 1，checkedIn 为 1。
- `apps/server/tests/test_api_staff.py:350-353`：`expected=2`、`checkedIn=1`，符合「今天应到店（含已到店）」。
- 后端 232 条测试全部通过。

**保留说明**：前端 `DashboardPage.tsx:344` 仍写「预计 X 间」，但 `expected` 是订单数；这是 P2-05 的文案单位问题，不影响 P1-02 的契约口径结论。

### 1.4 P1-03 备份权限：已关闭

**代码与实测**

- `scripts/backup.sh:11-19`：
  - `chmod 700` 数据目录与 backups 目录；
  - 新备份文件 `chmod 600`；
  - `find ... -exec chmod 600` 收紧历史备份；
  - 删除 `-wal`/`-shm` 残留。
- 实测权限：

```text
drwx------ data
drwx------ data/backups
-rw------- data/hotel.db
-rw------- data/backups/hotel-20261214-135811.db
-rw------- data/backups/hotel-20261214-135818.db
-rw------- data/backups/hotel-20261214-135908.db
```

P1-03 关闭。

## 2. 本轮新增/修复项复核

### 2.1 当天 cleaning 不计入可售：实现正确

- `apps/server/app/availability.py:47-54`：只在 `night == today` 时从 `sellable_rooms` 中扣除 `cleaning_rooms`，未来夜晚仍按全部非维修房计算。
- `apps/server/app/services/catalog.py:178-183` 新增 `cleaning_rooms()`；`evaluate_room_type()` 与 `get_availability()` 都传入 `cleaning_rooms` 和 `today`。
- 测试：`apps/server/tests/test_availability.py:115-145` 覆盖「今天全 cleaning → 0」「未来不扣」「今天部分扣」「多晚取最小值」；`apps/server/tests/test_review_fixes.py:158-209` 覆盖退房后 cleaning 当天仍不可分配、清理后恢复。
- 判定：**通过**。

### 2.2 幂等重放 200 + `Idempotent-Replay`：实现正确

- `apps/server/app/services/orders.py:259-275`：首次查键和事务内复查都返回 `replayed=True`；`:348-354` 唯一索引冲突也回查已有订单并标记重放。
- `apps/server/app/routers/public.py:121-124`：`replayed` 时把状态码改为 200，并设置 `Idempotent-Replay: true`。
- `apps/server/tests/test_api_public.py:201-215`：首次 201、第二/三次 200，重放头为 true，三次订单号相同，数据库只有 1 条订单。
- `apps/server/tests/test_concurrency.py:118-124`：20 并发同键全部成功返回同一订单（重放语义），订单数仍为 1。
- `scripts/blackbox.py:180`：真实 HTTP 黑盒断言「幂等重放 200 且同一订单」；现有 `blackbox.txt` 显示 50/50 通过。
- 判定：**通过**。文档已同步为 200 + `Idempotent-Replay`；但 PRD/SRS 仍保留不可达的 409 `DUPLICATE_REQUEST`，列入 P2-14。

### 2.3 gzip 与首屏 4G LCP：代码与证据均存在

- `apps/server/app/main.py:337` 增加 `GZipMiddleware(minimum_size=500)`；临时 TestClient 请求 `/api/room-types` 带 `Accept-Encoding: gzip` 返回 `Content-Encoding: gzip`。
- 首页改为 WebP 响应式图：`apps/web/src/pages/public/HomePage.tsx:96-111`，`srcSet` 含 900w/1600w WebP，并用原 JPG 回退。
- 4G LCP 证据：`docs/04-testing/evidence/lcp-4g.json` 三次 1472/1468/1500ms，中位数 1472ms（1.47s）；测试报告第 146 行说明从 4.5s 优化到 1.47s。
- 判定：**通过（代码与证据层面）**。真实浏览器数值本次未重跑，沿用现有证据；若要最终签字，建议验收人员按同一 4G 配置再采一次。

## 3. 重跑结果

```text
$ cd apps/server && ../../.venv/bin/python -m pytest -q -o addopts=""
232 passed, 1 warning in 11.08s

$ cd apps/server && ../../.venv/bin/python -m pytest --cov=app --cov-report=term-missing -q
TOTAL 2028 statements, 153 missed, 564 branches, 94 partial, 90%
（测试报告证据：行 92.46%、分支 83.33%）

$ cd apps/server && ../../.venv/bin/ruff check app tests
All checks passed!

$ cd apps/server && ../../.venv/bin/mypy app
Success: no issues found in 33 source files

$ pnpm --filter @hotel/web typecheck
tsc --noEmit（退出码 0）

$ pnpm --filter @hotel/web test
4 test files passed, 38 tests passed
```

说明：pytest 的 1 条 warning 是 Starlette TestClient 对 httpx 的弃用提示，属于上游依赖，不影响功能。

## 4. 剩余 P2 清单（15 项，均不阻断）

| 编号 | 状态 | 剩余问题与位置 | 影响 | 建议 |
|---|---|---|---|---|
| P2-01 | 部分关闭 | 前端仍是 4 个 lib 测试文件、38 条测试，没有页面/组件级测试；`apps/server/pyproject.toml:15` 仍把 `app/main.py`、`app/seed.py` 排除在覆盖率外。覆盖率声明已修正为行 92.46%/分支 83.33%，这部分已关闭。 | 金额、焦点、重复提交等页面行为仍只能靠人工 E2E；`main.py` 的安全/静态逻辑没有覆盖率数字。 | 增加 CheckinPage 两间房押金、StaffOrdersPage 退款、SearchBar 空日期的 RTL 测试；若保留 omit，在报告中说明原因。 |
| P2-02 | 开放 | `apps/server/app/main.py:171-173` 兜底路由仍只注册 GET/HEAD；POST/PUT/DELETE 未知 `/api/*` 实测返回 **405** `VALIDATION_ERROR`，不是契约要求的 404 JSON。`test_static.py` 只测了 GET。 | 外部探针/客户端统一错误处理会看到不一致状态码。 | 为 `/api/{path:path}` 增加所有方法的兜底，或在 `/api` 前缀下把 405 统一映射为 404 JSON；补 POST 负例。 |
| P2-03 | 开放 | `apps/server/app/main.py:166-169` 挂载 `/images`，但 `:313-315` 仍只给 `/assets/` 设置长缓存。 | 房型图、首页图重复请求，影响首屏与带宽。 | 对 `/images/` 也设置 `public, max-age=31536000, immutable`（或按哈希命名）。 |
| P2-04 | 开放 | `apps/server/app/seed.py:514-529`：订单 `check_in=today-1`，但 `no_show_day=today`，事件也写今天；违反「无到店仅入住日当天」。 | 演示库出现不可能状态，看板 `noShowsToday` 与日报事件日期被今天计入。 | 改为 `no_show_day=check_in`，或把演示订单改成今日入住日；补种子日期一致性测试。 |
| P2-05 | 开放 | `apps/web/src/pages/staff/DashboardPage.tsx:344` 仍写「预计 {expected} 间」，而 expected 是订单数；`:312` 的卡片 hint 已改为「已入住 / 应到店」。 | 一笔 2 间房订单只算 1，前台看到的「间」与真实房量不符。 | 文案改成「单/位」或后端新增按 `room_count` 汇总的 `expectedRooms`。 |
| P2-06 | 开放 | `apps/server/app/dependencies.py:131-139` 每次登录尝试都消耗限流次数；`routers/auth.py:30` 在认证前调用。 | 5 次失败后，第 6 次正确密码也会 429；与「登录失败仅限流」的措辞不完全一致。 | 只在认证失败后记失败次数，或把契约改成「登录尝试限流」。 |
| P2-07 | 开放 | `.env:2` 为 production、`.env:16` `COOKIE_SECURE=false`；`apps/server/app/main.py:48-57` 安全头没有 HSTS；`scripts/perf.py:26,69` 直接压 8080，而普通接口 300 次/分钟限流会污染 50 并发 30 秒的结果。 | 非 localhost 部署时 Cookie 可能走明文；压测结果可能被 429 污染。 | HTTPS 下开启 `COOKIE_SECURE` 和 HSTS；压测使用 development/test 独立实例并显式关闭限流，或调整压测脚本。 |
| P2-08 | 部分关闭 | `staff_sessions.role` 和 `order_events.type` 的 CHECK 已补进 schema/DATA-MODEL；仍残留 `apps/web/src/lib/endpoints.ts:141-147` 注释称契约直接返回 OrderDetail（实际是 `{order}`），以及 `DATA-MODEL.md` 提到但仓库不存在的 `apps/server/app/migrations/` 路径。 | 注释误导前端；迁移路径无法执行。 | 修正注释；建立 migrations 目录或删除文档路径。 |
| P2-09 | 开放 | `apps/server/app/services/staff_orders.py:228`、`:595` 直接 INSERT `order_rooms`；只有 `orders.py:348` 捕获唯一索引 `IntegrityError`，入住/散客没有映射为 409 `ROOM_UNAVAILABLE`。 | 遗留脏数据或并发异常时会返回 500，而不是契约规定的 409。 | 在入住/散客事务内捕获 `IntegrityError` 并映射 `ROOM_UNAVAILABLE`，补负例测试。 |
| P2-10 | 开放 | `apps/server/app/services/orders.py:124/140` 把 `order_events.note` 返回给公开视图；`staff_orders.py:259` 的入住备注是员工自由文本；`audit.py:70-81` 只清洗审计 detail，不清洗事件 note。 | 员工在备注里写手机号/证件号时，宾客凭手机号查单可见，和 PII 边界不一致。 | 公共时间线不返回 note，或拆成公开备注/内部备注；写入前做 PII 清洗。 |
| P2-11 | 开放 | `apps/web/src/components/search/SearchBar.tsx:30-36` 在入住日期为空时仍调用 `addDaysISO('',1)`；`apps/web/src/lib/dates.ts:210-217` 到店时间只生成到 23:30，契约 `API-CONTRACT.md:134` 允许 23:59。 | 清空日期可能产生 NaN 日期；23:31～23:59 无法从下拉框选择。 | 空日期先分支处理；到店时间补到 23:59，或把契约收紧到 23:30。 |
| P2-12 | 开放 | `scripts/backup.sh:9` 仍依赖 `sqlite3` CLI；`scripts/start.sh:34` 缺前端产物时直接调 pnpm，没有先 `require_pnpm`；`scripts/stop.sh:13`/`lib.sh:59-65` 只按 PID 存活判断；`dashboard.py:44/56/140`、`reports.py:93` 仍全表扫事件/支付/订单。 | 干净机器备份失败、pnpm 缺失报错模糊、PID 复用可能误杀；历史增长后看板/日报变慢。 | 备份改用 Python `sqlite3.Connection.backup()`；start 加 `require_pnpm`；PID 校验命令行；看板/日报用时间范围 SQL 过滤。 |
| P2-13 | 开放 | `packages/contract/src/index.ts` 的 `RateCell` 仍无 `isHoliday`，`StaffRatesPage.tsx:345-358` 只区分 `isWeekend`/`isCustomized`；种子把节假日写成普通 rate 行。 | 价格日历无法区分节假日，UI 规范中的节假日标识做不出来。 | 增加 `isHoliday`/`holidayName` 并写入种子；或明确本期只显示周末/自定义。 |
| P2-14 | 开放 | `docs/01-requirements/PRD.md:346`、`SRS.md:141/291`、`business-rules.md:187` 仍写「原请求未完成返回 409 `DUPLICATE_REQUEST`」；`apps/server/app/errors.py:81-82` 有错误码定义，但没有任何路径使用；API-CONTRACT 的错误表已删除该项，文档之间不一致。 | 测试若照 PRD 构造 409 用例会失败；单进程 RLock 下该分支也不可达。 | 删除 409 表述与错误码，或实现 `idempotency_records(state)` 支持 in-progress；推荐删除并注明单进程串行化。 |
| P2-15 | 开放 | `apps/server/app/services/rooms.py:104-126` 的改维修守卫用 `sellable_rooms`（含 cleaning）计算 `sellableAfter`，没有同步本轮「当天 cleaning 不计入可售」的口径；`availability.py:47-54` 已扣 cleaning。 | 今天有 cleaning 房且已售接近可售房时，改维修守卫可能允许变更，但当天可分配房不足；属于可订/分配口径不一致。 | 守卫对 `night == today` 也扣除 cleaning，或把当天可分配房统一抽成一个函数；补一条「cleaning + 改维修」测试。 |

## 5. 结论与限制

### 5.1 最终判定

- **P0：0**
- **P1：0**
- **P2：15（其中 2 项部分关闭）**
- **结论：PASS。** 初审的 P0-01、P1-01、P1-02、P1-03 均已关闭；新增的 cleaning、幂等重放、gzip/LCP 修改没有发现新的 P0/P1 回归。

### 5.2 复核限制

- 未重新启动 8080 服务，未重跑真实浏览器 E2E、Lighthouse 和 ApacheBench；性能/浏览器结论沿用 `docs/04-testing/evidence/` 的现有证据。
- 前端仍有页面级测试缺口（P2-01），因此本轮对 CheckinPage/StaffOrdersPage 的确认是「代码 + 单测 + 真实数据库证据」，不是组件交互测试。
- 本报告只写复核结论，未修改任何源码或既有文档。

## 6. 附：本轮实际命令与结果

```text
$ cd apps/server && ../../.venv/bin/python -m pytest -q -o addopts=""
232 passed, 1 warning

$ cd apps/server && ../../.venv/bin/python -m pytest --cov=app --cov-report=term-missing -q
TOTAL 2028 153 564 94 90%
（测试报告：行 92.46%，分支 83.33%）

$ cd apps/server && ../../.venv/bin/ruff check app tests
All checks passed!

$ cd apps/server && ../../.venv/bin/mypy app
Success: no issues found in 33 source files

$ pnpm --filter @hotel/web typecheck
tsc --noEmit（退出码 0）

$ pnpm --filter @hotel/web test
38 passed
```

真实演示库只读复核：

```text
YJ20261214000032:
  room_count=2, status=checked_in, total_cents=137600
  payments: deposit 40000 分
  rooms: 301 occupied, 303 occupied
```

备份权限复核：

```text
data/backups        drwx------  0700
hotel-*.db          -rw-------  0600（3 份）
data/hotel.db       -rw-------  0600
```

**最终意见**：可以进入最终验收；P2 清单建议按优先级在验收期间处理，尤其是 P2-02（未知 API 405）、P2-10（公共备注 PII）、P2-15（维修守卫与 cleaning 口径）和 P2-14（409 文档残留）。

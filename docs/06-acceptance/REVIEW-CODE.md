# 屿居酒店管理系统 · 代码评审报告（REVIEW-CODE）

> 评审对象：当前工作区 `apps/server`、`apps/web`、`scripts`、`packages/contract` 与相关配置
> 评审快照：2026-12-14 14:02（Asia/Shanghai）
> 评审方式：只读代码评审；未修改任何源码或既有文档；未启动 8080 服务；后端用临时库/TestClient 复核
> 评审依据：`CANONICAL-FACTS.md`、`API-CONTRACT.md`、`DATA-MODEL.md`、`DETAILED-DESIGN.md`、`UI-DESIGN-SYSTEM.md`、`REVIEW-DETAILED-DESIGN.md`

## 0. 结论

### 0.1 结论：CONDITIONAL PASS（有条件通过）

**当前不能签字进入最终验收。** 核心的库存、事务、会话与权限链路整体扎实，没有发现 SQL 注入、鉴权绕过或可直接复现的超卖路径；但入住押金存在一个会写错金额的 P0，退房退款、看板契约口径、备份权限各有一个 P1。关闭 P0 与 P1 后，建议做一次针对性复核，不必全量重审。

- P0 阻断：**1** 项
- P1 严重：**3** 项
- P2 一般：**13** 项
- 是否可进入最终验收：**否，先关闭 P0-01 与 P1-01～P1-03**

### 0.2 一句话判断

「房间与订单的硬约束做得比多数同类项目扎实，问题主要集中在“钱”的口径和冻结契约的细节，而不是安全或库存失控。」

### 0.3 评审期间工作区有并发修复

评审从 13:55 开始，期间工作区出现并发修改：`scripts/backup.sh`、`scripts/blackbox.sh`、`scripts/restore.sh`、`apps/server/app/seed.py`、`apps/web/src/pages/staff/StaffRatesPage.tsx`。本报告已按 14:01 最后一次重跑的结果复核；如果这些文件继续变化，相关条目需要以最终快照重新确认。

## 1. 评审范围与方法

### 1.1 已覆盖

- 后端：`apps/server/app/**` 全部模块、`apps/server/tests/**` 全部测试、`schema.sql`
- 前端：`apps/web/src/**` 全部页面、组件、hooks、请求层、校验与样式令牌
- 契约：`packages/contract/src/index.ts` 与 `API-CONTRACT.md` 逐字段对照
- 运维：`scripts/*.sh`、`scripts/*.py`、`.env.example`、`requirements.txt`、`pyproject.toml`、`package.json`
- 实际运行：pytest、pytest-cov、ruff、mypy、前端 tsc、前端 vitest
- 额外复核：用临时 SQLite 与 TestClient 复现「多间房押金」和「未知 `/api` 非 GET」两个行为

### 1.2 未覆盖

- 未启动 8080 服务，未做真实浏览器 E2E、Lighthouse、50 并发压测；性能结论只做代码与脚本可执行性判断
- 未重新执行 `pnpm build`，避免覆盖正在验收的 `apps/web/dist`
- 未验证真实代理、HTTPS、反向代理和跨机部署；这些只做配置层检查
- 前端页面没有自动化测试，页面行为以静态阅读为主

## 2. 问题清单

### 2.1 P0 阻断（1 项）

#### P0-01 多间房入住押金按「每间」填写，却按「合计」入账

- **位置**
  - `apps/web/src/pages/staff/CheckinPage.tsx:876` 标签「押金（元 / 每间）」
  - `apps/web/src/pages/staff/CheckinPage.tsx:888-890` 提示「本次共 = 每间金额 × 间数」
  - `apps/web/src/pages/staff/CheckinPage.tsx:331` 把 `parsed.data.depositCents` 原样提交
  - `apps/web/src/lib/validation.ts:151-164` 只把输入元转成分，没有乘以 `roomCount`
  - 散客路径同样：`CheckinPage.tsx:1221`（每间标签）、`CheckinPage.tsx:473`（原样提交）、`validation.ts:227-251`
  - 后端把收到的金额直接记为押金：`apps/server/app/services/staff_orders.py:232-247`
  - 权威口径：`CANONICAL-FACTS.md:53`「页面默认建议 20000 分/间」
- **证据**
  - 临时 TestClient 复现：2 间房订单，`check-in` 传 `depositAmountCents=20000`，返回 `payments=[('deposit', 20000)]`；页面按「200 元/间 × 2 间」显示「本次共 ¥400.00」，实际只入账 ¥200.00。
  - 现有测试只覆盖 1 间房：`apps/server/tests/test_api_staff.py:71-104`，没有多间房押金断言。
- **影响**
  - 所有 2～3 间房订单的默认押金少记一半或三分之二，支付流水与前端提示不一致。
  - 退房时「参考尾款 = 订单总额 − 已收押金」随之偏大，前台可能向客人多收尾款；押金与尾款的拆分、报表、审计都会错。
  - 这是资金记录错误，不是显示问题，验收场景只要覆盖多间房就会暴露。
- **修复建议**
  - 二选一，但必须让「输入含义」与「接口含义」一致：
    1. 前端保持「每间」输入，提交前乘 `roomCount`，并校验合计不超过 1000000 分；
    2. 或把标签改成「押金合计（元）」，提示和默认值改为每间 200 元 × 间数。
  - 同时修正散客入住路径，补两条测试：2 间房默认押金应记录 40000 分；3 间房手输 300 元/间应记录 90000 分。
  - 建议在前端校验里区分「每间金额」和「合计金额」两个字段，避免下次再把两者混用。

### 2.2 P1 严重（3 项）

#### P1-01 退房「多退少补」中的退款金额无法输入

- **位置**
  - `apps/web/src/lib/format.ts:30-35` `yuanToCents` 的正则只接受非负数
  - `apps/web/src/pages/staff/StaffOrdersPage.tsx:233-235` 退房提交前调用 `yuanToCents(finalAmount)`
  - `apps/web/src/pages/staff/StaffOrdersPage.tsx:896-903` 输入框提示「负数表示退款」
  - `apps/web/src/lib/format.ts:23-27` `centsToYuanInput` 对负数会生成 `-200` 这类预填值
  - 契约允许负数：`API-CONTRACT.md:229`「金额范围 -1000000～2000000」
- **证据**
  - `yuanToCents('-200')` 返回 `null`，因为 `^\d+(\.\d{1,2})?$` 不接受前导负号。
  - 当押金大于订单总额时，`openCheckout` 会把参考尾款预填成负数；点击提交立即报「金额需在 -10,000 至 20,000 元之间」，退款流程无法完成。
- **影响**
  - 押金高于房费的退房场景无法在系统内记录退款；前台只能手工处理，支付记录与订单金额不闭合。
  - 这是契约明确允许的结算分支，属于功能缺失，不是极端输入。
- **修复建议**
  - 让 `yuanToCents` 接受 `^-?\d+(\.\d{1,2})?$`，或为退房单独提供 `refundToCents`，不要把负数混进普通金额解析。
  - 输入框增加「退款」和「补款」的明确状态提示；提交前仍然按 -1000000～2000000 分校验。
  - 补一条前端单测：押金 300 元、房费 200 元时，退房应记录 -10000 分，而不是报错。

#### P1-02 看板「今日到店/离店」的 expected 与冻结契约不一致，测试把实现错误固化了

- **位置**
  - `apps/server/app/services/dashboard.py:105-110` 到店列表包含 `confirmed`、`checked_in`、`checked_out`；离店列表包含 `checked_in`、`checked_out`
  - `apps/server/app/services/dashboard.py:146-155` `expected` 直接取列表长度
  - 契约：`API-CONTRACT.md:195-196` `arrivals.expected` 仅 `check_in = today` 且状态 `confirmed`；`departures.expected` 仅 `check_in` 当天 `checked_in`
  - 测试：`apps/server/tests/test_review_fixes.py:468-495` 明确断言「expected 包含 checked_in 和 same-day checkout」；`apps/server/tests/test_api_staff.py:350-352` 断言 `expected == 2`
- **证据**
  - 当前实现下，一位今日到店但已办理入住的客人仍被算进 `expected`；一位今日已退房的客人也仍被算进离店 `expected`。
  - 测试不是「测实现是否满足契约」，而是把当前实现的行为写成了期望值；按冻结契约复核时，这条测试会与契约冲突。
- **影响**
  - 看板 KPI 的「已入住 / 预计到店」「已退房 / 预计离店」分母含义不明确，验收人员按契约断言会失败。
  - 后续日报、趋势、运营口径容易被同一个错误定义带偏；测试报告会给出「通过」的假信心。
- **修复建议**
  - 先做产品裁决：如果「expected」表示今日全部应到/应离店（含已完成），就修改 `API-CONTRACT.md` 第 195～196 行和 `DashboardData` 注释，并给字段补 `arrived`/`departed` 的清晰定义；如果坚持契约，就修 `dashboard.py`，让 `expected` 只统计 `confirmed`/`checked_in`，列表仍可包含已完成项。
  - 同步修改 `test_review_fixes.py:468-495` 与 `test_api_staff.py:337-363`，至少覆盖「今日订单已入住」和「今日订单已退房」两种状态的 expected/checkedIn/checkedOut 组合。
  - 前端 `DashboardPage.tsx:311-318` 的文案要和最终定义一致。

#### P1-03 备份目录与历史备份文件权限仍可能泄露 PII

- **位置**
  - `scripts/backup.sh:11` 只 `mkdir -p .../backups`，没有设置 0700
  - `scripts/backup.sh:15` 新文件已补 `chmod 600`（并发修复后）
  - 现有目录与文件：`data/backups` 为 `drwxr-xr-x`（755），`data/backups/hotel-20261214-135811.db` 为 `-rw-r--r--`（644）
  - 现有权限测试只覆盖数据库与父目录：`apps/server/tests/test_review_fixes.py:314-322`
- **证据**
  - 备份包含订单、手机号、证件密文等完整业务数据；755 目录和 644 文件意味着同机其他用户可读取。
  - 代码已给新备份文件 chmod 600，但没有处理备份目录权限，也没有修复历史遗留文件；`backup.sh` 也没有 `umask 077`。
- **影响**
  - 违反数据模型「备份文件 0600、data 目录 0700」的隐私要求；一次备份就可能把整库 PII 复制成可读文件。
  - 备份被复制到别处时也会带着宽松权限，属于运维安全缺口。
- **修复建议**
  - 在 `scripts/backup.sh` 开头加 `umask 077`，创建目录时用 `install -d -m 700`，或 `mkdir -p` 后 `chmod 700`。
  - 对已有备份目录和文件执行一次性收紧；`restore.sh` 复制/保留副本后同样 `chmod 600`（当前已做）。
  - 补测试：`test_review_fixes.py` 增加 `backups` 目录 0700、备份文件 0600 的断言。

### 2.3 P2 一般（13 项）

#### P2-01 前端页面级自动化测试缺失，覆盖率声明也不准确

- **位置**：`apps/web/src/lib/*.test.ts` 只有 4 个文件、33 条测试；`apps/web/package.json:test` 只跑 vitest；`apps/server/pyproject.toml:15` 把 `app/main.py`、`app/seed.py` 排除在覆盖率外；`docs/04-testing/TEST-REPORT.md` 第 3.2 节写「合计 89%（行/分支）」
- **证据**：实际覆盖率为行 92.4%、分支 78.9%（`coverage json`）；页面、hooks、对话框、金额表单没有组件测试。
- **影响**：P0-01、P1-01 这类金额问题无法被现有前端测试发现；覆盖率数字容易被误读为「行和分支都是 89%」。
- **修复建议**：加 `CheckinPage` 多间房押金、`StaffOrdersPage` 负数退款、`SearchBar` 空日期等 RTL 测试；把 `TEST-REPORT.md` 的覆盖率改成「行 92.4% / 分支 78.9%」；若确实要排除 `main.py`/`seed.py`，在报告中写明原因，不要把排除后的数字当全量。

#### P2-02 未知 `/api/*` 的非 GET 请求返回 405，不是契约要求的 404 JSON

- **位置**：`apps/server/app/main.py:170-173` 兜底路由只注册 GET/HEAD；`apps/server/app/main.py:207-227` 把 405 映射为 `VALIDATION_ERROR`；契约 `API-CONTRACT.md:292`「未匹配的 `/api/*` 返回 404 JSON」；测试只测 GET：`apps/server/tests/test_static.py:50-52`
- **证据**：临时 TestClient 请求 `POST /api/x` 返回 405 `{"error":{"code":"VALIDATION_ERROR","message":"请求方法不允许"}}`，`GET /api/x` 返回 404。
- **影响**：外部探针、客户端统一错误处理会看到不一致的状态码；契约冻结后这属于可观测的接口偏差。
- **修复建议**：给 `/api/{path:path}` 增加一个所有方法的兜底路由，或把 405 在 `/api` 前缀下映射成 404 JSON；补一条 POST 负例测试。

#### P2-03 静态图片没有长缓存

- **位置**：`apps/server/app/main.py:166-168` 挂载 `/images`；`apps/server/app/main.py:312-313` 只给 `/assets/` 设置 `Cache-Control`；契约 `API-CONTRACT.md:291` 要求静态资源长缓存
- **影响**：房型图、首页图每次刷新都重新请求，增加带宽与首屏耗时，和性能目标不一致。
- **修复建议**：对 `/images/` 也设置 `public, max-age=31536000, immutable`（或按文件名哈希策略），`index.html` 保持 `no-cache`。

#### P2-04 种子数据的无到店事件日期违反「仅入住日当天」规则

- **位置**：`apps/server/app/seed.py:514-529` 订单 `check_in = today - 1`，但 `no_show_day = today`，事件 `created_at` 也写今天；`CANONICAL-FACTS.md:50` 要求无到店仅 `today == checkIn`；`DATA-MODEL.md:288` 的演示说明写「无到店（昨日）」
- **影响**：演示库里出现一笔「昨天入住日、今天才登记无到店」的不可能状态；看板 `noShowsToday=1`、日报按事件日期统计也会把无到店算到今天，演示数据与业务规则自相矛盾。
- **修复建议**：把 `no_show_day` 和事件时间改为 `add_days(today, -1)`，或把该演示订单改成「今日入住日」并调整注释；补一条种子校验，断言 `no_show_at` 的本地日期等于 `check_in`。

#### P2-05 看板「预计 X 间」实际统计的是订单数，不是房间数

- **位置**：`apps/web/src/pages/staff/DashboardPage.tsx:344` 文案「预计 {expected} 间」；`DashboardPage.tsx:311-318` 显示「已入住 / 预计到店」；后端 `expected` 在 `dashboard.py:147` 取列表长度
- **影响**：一笔 2 间房订单在 KPI 里只算 1，前台看到的「间」与真实房量不符；如果产品要的是房量，应传房间数合计。
- **修复建议**：要么把文案改成「单」，要么在后端按 `room_count` 汇总一个 `expectedRooms`；同时和 P1-02 的 expected 定义一起裁决。

#### P2-06 登录限流把成功登录也计入次数，第 6 次正常登录会被 429

- **位置**：`apps/server/app/dependencies.py:131-138` 每次登录尝试都 `limiter.hit`；`apps/server/app/routers/auth.py:30` 在认证前调用；测试 `apps/server/tests/test_api_auth.py:126-139` 和 `test_review_fixes.py:543-557` 已证明「5 次失败后，正确密码也返回 429」
- **影响**：前台连续登录、退出、换班时可能被自己的限流挡住；契约 `CANONICAL-FACTS.md:61` 写的是「登录失败仅限流」，实现语义更接近「所有尝试都限流」。
- **修复建议**：只在认证失败后记失败次数，或明确把契约改成「登录尝试限流」并调整文案；如果保留现状，至少让测试名称和报告描述与真实语义一致。

#### P2-07 生产配置下 Cookie 不带 Secure，且没有 HSTS；压测脚本又会被 300 次/分钟限流挡住

- **位置**：`.env:2` `APP_ENV=production`，`.env:16` `COOKIE_SECURE=false`；`apps/server/app/main.py:47-57` 安全头没有 HSTS；`scripts/perf.py:26,69` 直接对 8080 压测；`apps/server/app/main.py:104-117` 普通接口 300 次/分钟
- **影响**：如果服务不是只跑在 127.0.0.1，Cookie 可能在明文 HTTP 上传输；50 并发 30 秒的可订查询会很快超过 300 次/分钟，压测结果会被 429 污染，而生产环境又不允许关闭限流。
- **修复建议**：HTTPS 部署时把 `COOKIE_SECURE=true` 并增加 HSTS；压测用 `APP_ENV=development` + `RATE_LIMIT_DISABLED=true` 的独立实例，或在 `perf.py` 里显式提示并检查限流开关；文档写清「生产不能关闭限流，压测必须在测试环境」。

#### P2-08 契约、共享类型与数据模型存在少量漂移

- **位置**
  - `apps/web/src/lib/endpoints.ts:141-147` 注释称契约直接返回 `OrderDetail`，但契约 `API-CONTRACT.md:208` 写的是 `{order: OrderDetail}`；代码做了兼容，注释误导
  - `apps/server/app/schema.sql:15-23` 的 `staff_sessions` 有 `role` 列，`DATA-MODEL.md:44-51` 的 DDL 没有
  - `DATA-MODEL.md:298` 提到 `apps/server/app/migrations/`，仓库没有该目录
  - `schema.sql:131-140` 的 `order_events.type` 没有 CHECK，服务层 `ORDER_EVENT_TYPES` 是唯一约束
- **影响**：新同学按文档建库会少列，按共享类型写前端会多包一层；事件类型只靠应用层校验，脚本直接写库时可能写入非法值。
- **修复建议**：修正 `getStaffOrder` 注释；把 `staff_sessions.role` 补进 DATA-MODEL；建立 migrations 目录或删除文档中的路径；在 schema 中补 `order_events.type` 的 CHECK（或迁移到统一枚举表）。

#### P2-09 入住/散客写入 `order_rooms` 时没有把唯一索引冲突映射为 409

- **位置**：`apps/server/app/services/staff_orders.py:227-230` 与 `:594-597` 直接 INSERT；`apps/server/app/services/orders.py:335-340` 只处理幂等键冲突
- **影响**：正常情况下应用层已检查房间状态和占用，但若遇到并发/遗留脏数据，部分唯一索引 `uq_order_rooms_active` 抛 `sqlite3.IntegrityError`，会被全局异常处理成 500，而不是契约要求的 409 `ROOM_UNAVAILABLE`。
- **修复建议**：在入住/散客事务里捕获 `IntegrityError`，映射为 `ROOM_UNAVAILABLE`；补一条「已存在 active 分配时再次入住」的负例。

#### P2-10 公共订单时间线会原样返回员工自由文本备注

- **位置**：`apps/server/app/services/orders.py:125-136` 把 `order_events.note` 返回给公开视图；`apps/server/app/services/staff_orders.py:259` 入住备注写入 `checked_in` 事件；`apps/server/app/services/audit.py:70-81` 只清洗审计 detail，不清洗事件 note
- **影响**：员工在入住备注里写手机号、证件号或内部沟通内容时，宾客凭手机号查单就能看到；与「日志/审计不记录 PII」的边界不一致。
- **修复建议**：公共时间线不要返回 `note`，或只返回白名单事件类型；员工备注进入审计时做 PII 清洗；如果需要展示，拆成「公开备注」和「内部备注」两个字段。

#### P2-11 搜索表单清空日期会产生非法日期，到店时间选项上限与契约不一致

- **位置**：`apps/web/src/components/search/SearchBar.tsx:30-36` 在 `checkIn` 为空时调用 `addDaysISO('', 1)`；`apps/web/src/lib/dates.ts:210-217` 只生成到 23:30；契约 `API-CONTRACT.md:134` 允许 23:59
- **影响**：用户清空入住日期后，`checkOut` 可能变成 `NaN-NaN-NaN`，页面状态异常；需要 23:31～23:59 到店的客人无法从下拉框选择。
- **修复建议**：`update` 里先判断空值，清空日期时不要计算次日；到店时间选项补到 23:59，或把契约收紧到 23:30 并保持两端一致。

#### P2-12 运维脚本与历史数据扫描的性能/可移植性

- **位置**
  - `scripts/backup.sh:9` 依赖 `sqlite3` 命令行，干净机器可能没有
  - `scripts/start.sh:32-34` 在缺前端产物时直接调 `pnpm`，没有先调用 `scripts/lib.sh:40-42` 的 `require_pnpm`
  - `scripts/stop.sh:12-17` + `scripts/lib.sh:59-65` 只校验 PID 是否存在，PID 被复用时可能误杀其它进程
  - `apps/server/app/services/dashboard.py:42-65,139-142` 每次看板都扫全表 `order_events`/`payments`/`orders`
  - `apps/server/app/services/reports.py:91-94` 日报也先扫全表事件再在 Python 里过滤
- **影响**：备份在干净机器上直接失败；启动时 pnpm 缺失报错不明确；长期运行后看板/日报随历史数据线性变慢。
- **修复建议**：备份改用 Python 标准库 `sqlite3.Connection.backup()`；`start.sh` 增加 `require_pnpm`；PID 文件同时记录命令行或启动时间，`stop.sh` 校验后再 kill；看板/日报用时间范围条件在 SQL 里过滤，避免全表拉取。

#### P2-13 价格日历无法区分节假日和周末/自定义价

- **位置**：`packages/contract/src/index.ts:93-102` 的 `RateCell` 只有 `isWeekend`；`apps/web/src/pages/staff/StaffRatesPage.tsx:345-358` 只根据 `isCustomized` 和 `isWeekend` 展示；种子在 `apps/server/app/seed.py:208-232` 把节假日写成普通 rate 行
- **影响**：UI 设计规范要求周末、节假日用不同标识，店长无法快速核对节假日加价；验收时「节假日」这一项只能靠记忆。
- **修复建议**：在 `RateCell` 增加 `isHoliday`（和可选 `holidayName`），种子写入节假日标记；或者明确本期不做节假日标识，删除 UI 规范中的这一要求。

## 3. 高风险路径走查

| 路径 | 判定 | 依据与说明 |
|---|---|---|
| 宾客下单 | **PASS** | `services/orders.py:260-340` 在 `BEGIN IMMEDIATE` 事务内重算库存、分配单号、写订单/事件/审计；幂等键先查后插且事务内复查；50 并发最后一间房测试通过（`test_concurrency.py:56-87`）。唯一小风险是订单号唯一冲突没有重试，但单进程下几乎不可达。 |
| 办理入住 | **FAIL（P0-01）** | 事务、状态条件更新、房间条件更新、`order_rooms` 部分唯一索引、押金/事件/审计同事务都正确（`staff_orders.py:173-276`）；但前端多间房押金少记（P0-01），导致资金记录错误。50 并发同订单入住仅 1 成功测试通过。 |
| 办理退房 | **CONDITIONAL（P1-01）** | 状态条件更新、房间转 cleaning、释放 `order_rooms`、尾款/事件/审计同事务（`staff_orders.py:297-362`）；但退款金额无法输入（P1-01），「多退少补」的退款分支不可用。 |
| 取消订单 | **PASS** | 宾客取消 `orders.py:357-408`、员工取消 `staff_orders.py:410-454` 都在事务内重读、校验日期、条件更新并检查 `rowcount`，事件与审计同事务；当天取消 409 文案正确。 |
| 无到店 | **PASS（代码）/ P2-04（种子）** | 服务只允许 `today == check_in`（`order_state.py:68-69`、`staff_orders.py:365-407`）；种子演示订单却把事件写到了今天，属于演示数据问题，不影响真实接口。 |
| 改价/停售 | **PASS（有 P2-13）** | 店长权限、范围 ≤92 天、未来日期、价格 10000～1000000、事务内逐日 upsert、审计齐全（`services/rates.py:102-165`）；历史订单用快照，不受影响。审计只记录新值，没有原值摘要，建议补。 |
| 改维修房 | **PASS** | `services/rooms.py:104-178` 在事务内对 `[today, today+365]` 逐夜检查 `sold > sellableAfter`，失败返回 `INVALID_STATE` 且不写入；测试 `test_review_fixes.py:108-152` 覆盖 available→maintenance、cleaning→maintenance 和库存充足三种情况。 |
| 员工登出 | **PASS** | `routers/auth.py:58-76` 校验令牌后把 `staff_sessions.revoked_at` 置位并删 Cookie；旧 Cookie 再访问返回 401（`test_review_fixes.py:57-66`）；`require_staff` 每次读数据库确认 active 和当前 role。 |
| 静态回落 | **PARTIAL** | GET `/api/*` 未知路径返回 404 JSON，SPA 深链接返回 index，`/assets` 长缓存（`main.py:160-187`、`test_static.py:24-52`）；但非 GET 未知 `/api` 返回 405（P2-02），`/images` 没有长缓存（P2-03）。 |
| 逾期在住 | **PASS（按契约）** | `catalog.py:112-116` 把 `checked_in` 且 `check_out <= today` 的订单按 `today+1` 占用今天，退房后释放；`test_review_fixes.py:158-204` 覆盖。注意契约只保证「今天」占用，明天的可订仍可能把逾期客人视为空房，这是已知口径。 |
| 并发防超卖 | **PASS** | 写事务 + RLock + `BEGIN IMMEDIATE`，库存重算与插入同事务；50 并发最后一间房、同幂等键 20 并发、同订单 50 并发入住测试均通过。 |

## 4. 前端逐页检查表

| 路由 | 真实接口 | 加载/空/错误/成功 | 权限 | 可访问性 | 判定 |
|---|---|---|---|---|---|
| `/` 首页 | `GET /api/room-types` | 加载时有内容占位，无空态（房型为空时只是不显示卡片）；错误通过全局页面处理较弱 | 公开 | 图片 alt、首屏 `fetchpriority`、跳过导航、焦点环齐全 | 通过（首页房型空态可补） |
| `/rooms` 房型列表 | `GET /api/availability` | 骨架、错误重试、全不可订提示、空列表状态齐全 | 公开 | 日期 label、错误 `aria-describedby`、状态文字徽章 | 通过 |
| `/rooms/:id` 房型详情 | `GET /api/room-types/:id` + availability | 骨架、错误重试、不可订原因、价格明细齐全 | 公开 | 图集 alt、粘性面板 label、按钮 loading | 通过 |
| `/book/:roomTypeId` 填写预定 | `POST /api/orders`，`Idempotency-Key` | 骨架、错误、不可订、提交中禁用、成功跳转 | 公开 | 字段 label/错误/焦点、`data-testid=booking-form` | 通过 |
| `/booking/success/:orderNo` | 只用路由 state，不读本地存储 | 刷新后提示重新查单；订单号格式错误有独立状态 | 公开 | 标题层级、复制按钮、打印按钮 | 通过（符合 P2-12 修复方向） |
| `/orders` 查单/取消 | `POST /api/orders/lookup`、`POST /api/orders/:no/cancel` | 查询骨架、统一 404 文案、取消确认、成功 Toast | 公开 | 表单 label、确认对话框焦点陷阱、时间线语义 | 通过 |
| `/staff/login` | `GET /api/auth/me`、`POST /api/auth/login` | 登录中禁用、401/403/429 文案、`next` 回跳 | 公开 | label、密码显隐按钮 `aria-label`、错误提示 | 通过（限流语义见 P2-06） |
| `/staff` 看板 | `GET /api/staff/dashboard`、`GET /api/staff/rooms` | 骨架、错误重试、部分房态失败提示 | 前台/店长 | 图表 `role=img` + `aria-label`、状态徽章、楼层导航 | 通过（expected 定义见 P1-02/P2-05） |
| `/staff/orders` 订单管理 | `GET /api/staff/orders`、详情/退房/取消/无到店 | 骨架、空态、错误、详情抽屉、确认对话框 | 前台/店长 | 表格 scope、抽屉焦点陷阱、移动端卡片 | 通过（退款见 P1-01） |
| `/staff/checkin` 办理入住 | 到店列表、房态、`check-in`、`walk-in` | 三步指示、房间选择、成功卡片、错误映射 | 前台/店长 | 房间按钮 `aria-label`、可用/不可用文字说明、表单 label | 通过（押金见 P0-01） |
| `/staff/rooms` 房态看板 | `GET /api/staff/rooms`、`PATCH /api/staff/rooms/:id/status` | 骨架、错误、空筛选、维修确认、失败提示 | 前台/店长 | `aria-pressed` 筛选、状态文字、维修斜纹不只靠颜色 | 通过 |
| `/staff/rates` 价格日历 | `GET/PUT /api/staff/rates` | 骨架、错误、无数据单元格、保存 Toast | **仅店长**（前端守卫 + 后端 403） | 日期按钮 `aria-label`、键盘可选、图例 | 通过（节假日见 P2-13） |
| `/staff/reports` 日报 | `GET /api/staff/reports/daily` | 骨架、错误、无数据文案、区间校验 | **仅店长** | 表格 scope、KPI 标签、图表 aria-label | 通过 |
| `*` 404 / 403 | 无 | 品牌化空态、返回入口 | 公开/角色 | 标题、返回按钮 | 通过 |

**前端总体结论**：没有发现 mock 数据、`dangerouslySetInnerHTML`、`localStorage/sessionStorage` 存 PII；所有页面走真实接口；401 统一事件、403 页面提示、重复提交禁用、焦点陷阱和错误四态基本齐全。主要问题集中在金额表单（P0-01、P1-01）和测试缺口（P2-01）。

## 5. 测试有效性抽查

| # | 测试 | 判定 | 说明 |
|---|---|---|---|
| 1 | `test_concurrency.py:56` 最后一间房 50 并发 | **有效** | Barrier + 50 线程，断言 1 成功/49 SOLD_OUT、订单数 1、可售 0；直接打事务核心。 |
| 2 | `test_concurrency.py:90` 同幂等键 20 并发 | **有效** | 断言只有 1 单、订单号唯一；覆盖事务内二次查键。 |
| 3 | `test_concurrency.py:117` 同订单 50 并发入住 | **有效** | 断言 1 成功/49 INVALID_STATE、1 条 active 分配、房间 occupied。 |
| 4 | `test_review_fixes.py:108` 改维修被库存守卫拒绝 | **有效** | 断言 409、`details.date/sold/sellableAfter`、房态未变；不是只断言状态码。 |
| 5 | `test_review_fixes.py:57` 登出撤销旧 Cookie | **有效** | 断言旧 Cookie 401、`revoked_at` 落库；覆盖 P0-03 的验收点。 |
| 6 | `test_review_fixes.py:158` 逾期在住占今天、退房释放 | **有效** | 构造逾期订单、入住、检查可订 9→10、房间转 cleaning；覆盖库存口径。 |
| 7 | `test_review_fixes.py:347` UTC 跨日统计 | **有效** | 用 `2026-12-14T16:30:00.000Z`（上海 12-15 00:30）断言看板和日报落到 15 日。 |
| 8 | `test_api_staff.py:71` 入住成功与 PII | **弱** | 断言了加密、脱敏、房间、事件，但只测 1 间房，漏掉 P0-01 的多间房押金倍数。 |
| 9 | `test_review_fixes.py:468` expected 包含 checked_in 和 same-day checkout | **假阳性（与实现同错）** | 测试名和断言直接把实现行为固定下来，与冻结契约 `API-CONTRACT.md:195-196` 冲突；不能作为验收依据。 |
| 10 | `test_api_staff.py:337` 看板 shape/counts | **弱/同错** | 断言 `expected == 2`（含已入住），没有覆盖「expected 应只算 confirmed」的契约口径；`occupancy` 只测一个场景。 |
| 11 | `test_api_public.py:210` 下单参数校验 | **弱** | 每个用例接受 `{400, 404}` 和三种错误码的集合，不能证明具体字段返回了正确码。 |
| 12 | `test_api_staff.py:454` 改价校验 | **弱** | 所有非法用例都接受 `{400, 404}`，跨度过长、过去日期、非法价格没有分别断言。 |
| 13 | `test_review_fixes.py:285` 种子事件类型穷举 | **弱** | 断言 `types <= ORDER_EVENT_TYPES`，只保证子集，不保证 8 种事件都出现；名字叫 exhaustive，实际不 exhaustive。 |
| 14 | `test_review_fixes.py:401` 日报 arrivals 按入住日 | **弱** | 只测 arrivals，没有同时测 departures、取消/无到店按事件日期；口径覆盖不完整。 |
| 15 | `test_static.py:50` 未知 API 404 | **弱** | 只测 GET；非 GET 实际返回 405（P2-02），没有测试覆盖。 |
| 16 | `test_api_staff.py:505` 审计无 PII | **有效（范围有限）** | 断言手机号和证件号不在审计 detail；没有覆盖员工自由文本备注进入公共时间线的情况（P2-10）。 |
| 17 | `test_review_fixes.py:543` 生产不可关闭限流 | **有效但暴露语义** | 证明 5 次失败后正确密码也 429；测试通过，但和「登录失败仅限流」的文案需要对齐（P2-06）。 |
| 18 | `test_api_public.py:404` metrics 需要令牌 | **有效** | 401 + 正确 Bearer 200，检查关键指标名；覆盖了运维接口鉴权。 |

**测试质量结论**：后端事务、并发、会话、UTC 边界这几块测试是有效的，不是只断言 200。主要盲区是前端页面、金额倍数/退款、看板契约、静态回落非 GET，以及「测试团队按实现写期望」的问题。TestClient 与真实 HTTP 的差距主要在网络/代理/浏览器 Cookie 行为；真实 HTTP 另有 `scripts/blackbox.sh` 证据，但它不在 pytest 里，不能替代前端页面测试。

## 6. 做得好的 3 点

1. **事务和库存不变量是认真做过的**
   - `Database.transaction()` 用 `BEGIN IMMEDIATE` + `RLock`，状态更新带 `WHERE status=?` 并检查 `rowcount`；下单、入住、退房、取消、无到店、改维修都在同一事务内写订单、房间、事件、审计。
   - `order_rooms` 的部分唯一索引 `WHERE released_at IS NULL` 是数据库级兜底，不是只靠应用锁；50 并发测试有实际断言。
2. **安全基线完整，且不是表面功夫**
   - scrypt 密码、HMAC 会话、`staff_sessions` 撤销、HttpOnly/SameSite Cookie、登录统一文案、Origin 校验、CSP/安全头、PII AES-GCM、审计字段白名单都落地了。
   - 角色每次从数据库读取，登出旧 Cookie 真的 401；这比「只清 Cookie」的设计可靠得多。
3. **领域与前端工程质量高于一般演示项目**
   - 可订、定价、状态机是纯函数，边界和价格（周末 +15%、节假日 +30%、整数分、365 天/30 晚）与权威事实表一致；日报带 `sellableRooms` 且页面注明「按当前可售房口径」。
   - 前端无 mock、无 `dangerouslySetInnerHTML`、无本地存 PII；对话框有焦点陷阱、Esc、焦点归还；对比度令牌、`prefers-reduced-motion`、图表 `aria-label`、`data-testid` 都考虑到了。

## 7. 必须修复清单（按优先级）

1. **P0-01**：多间房押金按合计入账（前端乘 `roomCount`，散客路径同步），补 2 间/3 间房测试。
2. **P1-01**：退房退款支持负数金额，补退款结算测试。
3. **P1-02**：裁决看板 `expected` 口径，统一契约、实现、测试和前端文案。
4. **P1-03**：备份目录 0700、历史备份 0600，`backup.sh` 加 `umask 077`。
5. **P2-01/P2-02/P2-03**：补前端页面测试；未知 `/api` 非 GET 统一 404；静态图片长缓存。
6. **P2-04～P2-13**：种子无到店日期、看板单位、登录限流语义、生产 Cookie/HSTS、契约/DDL 漂移、IntegrityError 映射、公共备注 PII、空日期/到店时间、运维脚本、日报/看板全表扫描、节假日标识。
7. 修复后重跑：pytest、coverage、ruff、mypy、前端 tsc、vitest，并补一条多间房入住 + 退款的真实 HTTP 黑盒用例。

## 8. 附录：实际运行的命令与结果

### 8.1 后端测试

```text
$ cd apps/server && ../../.venv/bin/python -m pytest -q
........................................................................ [ 96%]
........                                                                 [100%]
224 passed, 1 warning
```

warning 是 Starlette TestClient 对 httpx 的弃用提示，属于上游依赖，不影响功能。

### 8.2 后端覆盖率

```text
$ cd apps/server && ../../.venv/bin/python -m pytest --cov=app --cov-report=term-missing -q
TOTAL 2010 statements, 153 missed, 558 branches, 94 partial, Cover 89%
```

用 `coverage json` 拆分后：**行 92.4%（1857/2010），分支 78.9%（440/558）**。`pyproject.toml:15` 排除了 `app/seed.py` 和 `app/main.py`。测试报告写「89%（行/分支）」，实际应写「行 92.4% / 分支 78.9%」。

### 8.3 静态检查与前端

```text
$ cd apps/server && ../../.venv/bin/ruff check app tests
All checks passed!

$ cd apps/server && ../../.venv/bin/mypy app
Success: no issues found in 33 source files

$ pnpm --filter @hotel/web typecheck
tsc --noEmit（退出码 0）

$ pnpm --filter @hotel/web test
4 test files passed, 33 tests passed
```

### 8.4 临时库复现

```text
临时 SQLite + TestClient（未启动 8080）：
- 2 间房订单，办理入住时 depositAmountCents=20000
- 返回 payments = [('deposit', 20000)]
- 页面提示按 200 元/间 × 2 间应为 400 元 → 少记 200 元
- POST /api/x → 405 {"error":{"code":"VALIDATION_ERROR","message":"请求方法不允许"}}
- GET  /api/x → 404 NOT_FOUND
```

### 8.5 未运行项

- 未执行 `pnpm build`，避免覆盖正在验收的 `apps/web/dist`。
- 未启动 8080 服务，未做真实浏览器 E2E、Lighthouse、ApacheBench 50 并发；因此本报告不重新判定 NFR 数值，只判定「代码与脚本是否支持这些验证」。
- 已观察 `dist/assets` 共 20 个 JS 文件，gzip 合计约 **219.3KB**，低于首屏 JS ≤300KB 的目标；但这是现有产物，不是本次重新构建的结果。

### 8.6 评审期间并发修改说明

评审快照 13:55 开始，14:02 结束。期间以下文件被并发修改并被本报告按最新内容复核：`apps/server/app/seed.py`、`apps/web/src/pages/staff/StaffRatesPage.tsx`、`scripts/backup.sh`、`scripts/blackbox.sh`、`scripts/restore.sh`。其中 `backup.sh` 已为新备份文件补 `chmod 600`，`blackbox.sh`/`restore.sh` 已补上测试报告引用的脚本；但备份目录权限和历史 644 文件仍未收紧（P1-03 仍成立）。如果评审后继续修改，请以最终工作区重新确认对应行号与结论。

---

**最终意见**：先修 P0-01 与 P1-01～P1-03，再做一次针对性复核；P2 可与验收并行清理。当前不建议直接签字进入最终验收。

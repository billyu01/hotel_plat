# 屿居酒店管理系统 · 独立测试评审与验收证据核验

> 评审对象：`docs/04-testing/TEST-PLAN.md`、`apps/server/tests/**`、`apps/web/src/**/*.test.*`、`docs/assets/screenshots/**`、`docs/04-testing/evidence/**`、当前运行中的 `http://127.0.0.1:8080`。
> 评审角色：独立测试架构师 / 质量验收专家。只做只读检查与只读重跑；除本文件外未修改代码、测试、文档或 `.env`。
> 评审时间：2026-12-14 13:55–14:05（Asia/Shanghai）。结论以该时点快照为准。
> 判定口径：**覆盖** = 有对应自动化测试且关键断言可复现；**部分** = 有测试或截图，但缺关键断言、只覆盖正常流、或证据不可复核；**缺失** = 没有对应测试，只有目标、口头说明或单张截图。

## 0. 结论

### 0.1 总判定：FAIL（测试不足以支撑验收）

后端自动化测试的基础是扎实的：我重跑得到 **224 项全部通过**，行覆盖 **92.39%**、分支覆盖 **78.85%**，前端 33 项全部通过；会话撤销、角色即时生效、维修库存守卫、逾期退房、UTC 本地日边界、CSP 等高风险点确实有专项测试。

但这份证据链仍不足以支撑验收，原因不是“测试数量少”，而是以下四类问题同时存在：

1. **存在一个已复现的 P0 级库存/可分配房不一致缺陷。** 可订查询把“待清洁”房计入今日可售，导致 `availableRooms > 0`、下单 201 成功，但入住时没有任何 `available` 房可分配。当前运行中的 8080 上，黑盒脚本实测 **48/49 通过，散客入住返回 409 `ROOM_UNAVAILABLE`**；隔离全新数据库上同一脚本 **50/50 通过**，说明现有黑盒用例没有覆盖“住满后退房、全房型待清洁”的真实状态。我在受控测试中复现：10 间全部 `cleaning` 时，`/api/availability` 仍返回 `available=true, availableRooms=10`，下单 201，随后入住 409。
2. **幂等契约与实现/测试不一致。** 同一幂等键第二次请求实际返回 **201**，没有 `Idempotent-Replay: true`；契约要求返回 200 或原请求未完成时 409 `DUPLICATE_REQUEST`。现有测试把 201 写成了期望值，等于把缺陷固化成“通过”。
3. **非功能证据互相矛盾且多项只有目标没有实测。** 三份性能证据分别显示：`ab` 的 p95 为 53ms、0 失败；同一时间窗的 JSON 压测 p95 为 62.84ms 但错误率 48.86%；另一份 JSON 压测 p95 为 412.35ms、0 错误。没有任何一份能完整证明 NFR-01 的“50 并发、持续 30 秒、普通接口 p95 ≤100ms、错误率 <0.1%”。LCP、空闲 CPU、10 分钟 RSS、Safari、768px、键盘可访问性、日志轮转、7 份备份保留均没有可复核证据。
4. **E2E 与测试报告没有形成可复核的验收记录。** `TEST-PLAN.md` 自身状态仍是“待执行”，其引用的 `docs/04-testing/TEST-REPORT.md` 不存在；26 张截图是真实浏览器截图，但没有逐条用例编号、执行时间、重复 3 次的记录，也没有覆盖“入住日当天取消、未到店、员工取消、散客、店长改价后宾客侧可见、键盘操作、XSS”等 Test Plan 自己列出的旅程。多张截图还能看到测试数据污染（“黑盒测试”“散客测试”订单）和截图与文档描述不一致（25 号名为移动端底部，实际是 1200×797 的桌面图）。

### 0.2 覆盖数量

- **FR-01～FR-20：覆盖 3 项、部分 16 项、缺失 1 项（共 20 项）。**
  - 覆盖：FR-03 可订查询、FR-07 员工认证与会话、FR-14 房态管理。
  - 缺失：FR-20 响应式与可访问性（没有自动化测试，只有截图）。
- **NFR-01～NFR-11：覆盖 1 项、部分 9 项、缺失 1 项（共 11 项）。**
  - 覆盖：NFR-11 覆盖率/类型/契约。
  - 缺失：NFR-10 可访问性。
- **合计：覆盖 4 项、部分 25 项、缺失 2 项（共 31 项）。**

### 0.3 最关键的 3 个测试缺口

1. **库存与可分配房一致性没有测试。** 现有“50 并发抢最后一间”只验证按房型聚合的库存数，没有验证“库存数对应的物理房是否真的可分”；`cleaning` 计入可售但当天不可分配，正是这个缺口的直接后果。这是 P0，必须先修再补测。
2. **幂等重放和并发幂等没有被按契约验证。** 顺序同键只测“同一订单号”，没有断言 200/`Idempotent-Replay`、没有断言原请求未完成时 409 `DUPLICATE_REQUEST`，也没有测试“不同键相同请求体”与“改房型沿用旧键”的边界。
3. **非功能与 E2E 证据链不成立。** 性能三份证据互相矛盾；LCP、CPU、Safari、768px、键盘、日志轮转均缺测；E2E 没有自动化、没有重复执行、没有测试报告，无法支撑 M-01、M-02、M-08、M-09、M-10。

## 1. 评审范围、方法与证据时点

### 1.1 实际检查范围

- 需求与设计：`docs/01-requirements/PRD.md`、`SRS.md`、`business-rules.md`；`docs/00-brief/PRODUCT-BRIEF.md`、`CANONICAL-FACTS.md`；`docs/03-design/API-CONTRACT.md`；`docs/02-architecture/architecture.html` 的相关章节。
- 测试：`apps/server/tests/` 全部 16 个测试文件、`conftest.py`、`helpers.py`；`apps/web/src/lib/*.test.ts` 4 个文件。
- 证据：`docs/04-testing/evidence/` 现有 7 个文件；`docs/assets/screenshots/` 26 张图。
- 运行态：`http://127.0.0.1:8080` 的健康、指标、CSP、日志、真实黑盒；未停止、未修改 8080 服务，未改 `.env`。

### 1.2 证据时点问题（必须先说明）

评审期间项目仍在被并行写入，证据不是冻结快照：

- `02-rooms.png`、`15-rates.png`、`17-reports.png`、`24-permission.png`、`26-404.png` 的修改时间是 **13:55**；`16-rates-saved.png` 是 **13:58**；`docs/04-testing/evidence/` 里 `blackbox.txt`、`frontend-tests.txt`、`ops-backup-restore.txt`、`pytest-coverage.txt` 是 **13:57–13:59** 才出现的。
- 13:59 的备份/恢复证据显示 8080 被停过一次并重启，当前 `/api/health` 的 `uptimeSec` 只有几十秒。
- 仓库当前 `git` 没有任何提交（`fatal: your current branch 'master' does not have any commits yet`），截图、证据、代码都无法用提交号固定。

因此，本报告只对 14:00 左右的快照负责；如果要作为正式验收记录，必须先冻结证据（记录文件哈希、服务启动时间、数据库快照、命令行），否则“同一份证据”无法被第三方复现。

## 2. 需求追溯矩阵

### 2.1 FR-01～FR-20

| FR | 关键 AC | 现有测试 / 证据 | 判定 | 主要缺口 |
|---|---|---|---|---|
| FR-01 首页 | AC-01、AC-02 | 前端仅 `dates.test.ts`、`validation.test.ts` 的纯函数；截图 `01-home-desktop.png`、`18-home-mobile.png` | 部分 | 没有首页组件/页面测试；没有验证 AC-02“离店≤入住不跳转、不发 `/api/availability`”；没有网络面板无 4xx/5xx 的证据 |
| FR-02 房型列表与详情 | AC-03、AC-04 | 后端 `test_room_types_list`、`test_room_type_detail_and_404`；截图 `02-rooms.png`、`03-room-detail.png` | 部分 | 02 只露出第一张卡片上半部，不能证明 4 张卡片齐全；没有验证图片 `alt`、排序、停售按钮禁用、详情 404 页面 |
| FR-03 可订查询 | AC-05、AC-06、AC-07 | `test_availability_*`、`test_dates.py`、`test_pricing.py`；`test_availability_success_and_weekend_price` 精确断言 79100/158200 | 覆盖 | 365 天边界、30/31 晚边界的 HTTP 级用例不足；没有断言查询“不写库”；多房型容量组合只覆盖部分 |
| FR-04 创建预定 | AC-08～AC-12 | `test_create_order_*`、`test_create_order_idempotency`、`test_concurrency.py`；截图 `04`、`05` | 部分 | AC-08 示例是 12-18/19、总额 158200，测试用 12-20/21、总额 137600，未按 AC 示例验证；AC-11 只测顺序同键且把 201 当期望；AC-12 是服务层而非 HTTP；没有验证客户端传 `totalCents/status` 被忽略 |
| FR-05 订单查询 | AC-13、AC-14 | `test_lookup_order_success_and_masking`、`test_lookup_order_failures_are_uniform`、`test_lookup_normalizes_order_no`；截图 `06`、`19` | 部分 | 没有测 15 次/分钟/IP 的 429；没有测响应耗时差异；没有验证响应不含邮箱/证件号（只测了手机号与姓名） |
| FR-06 宾客取消 | AC-15～AC-17 | `test_guest_cancel_before_check_in_releases_inventory`、`test_guest_cannot_cancel_on_check_in_day`、`test_guest_cancel_failures`；截图 `19`–`21` | 部分 | 没有按 23:59:59/00:00:00 的可控时钟测边界；没有逐一覆盖 `checked_in`/`cancelled`/`no_show` 的 409 与“不重复释放”；没有并发取消 |
| FR-07 员工登录、会话、权限 | AC-18、AC-19、AC-45 | `test_api_auth.py` 全套；`test_review_fixes.py` 的会话撤销、角色变更、停用；截图 `07`、`23`、`24` | 覆盖 | 无 HTTPS 下 `Secure` 的线上抓包（单测有配置级覆盖）；无“1 分钟后恢复登录”的时钟测试；无所有员工接口的权限矩阵逐行测试 |
| FR-08 今日看板 | AC-20 | `test_dashboard_shape_and_counts`；`test_dashboard_and_report_denominator_excludes_maintenance`；UTC 边界测试；截图 `08` | 部分 | 没有按 AC-20 的 27.6%、560000、3/1、8 间 12 人、房态 18/8/3/1、7 个趋势点断言；没有验证负数退款被排除；截图 08 出现“3 / 2（已入住 / 预计到店）”，逻辑上已入住数大于预计数 |
| FR-09 订单检索与详情 | AC-21、AC-22 | `test_orders_list_filters_and_masking`、`test_staff_order_detail_has_plaintext_phone`；截图 `09`、`12` | 部分 | 没有验证 `checkIn_asc`/`checkOut_asc` 排序；没有真实验证页码越界空列表；没有构造负数 `final` 的详情；没有断言时间线顺序与支付金额合计 |
| FR-10 办理入住 | AC-23～AC-25 | `test_check_in_*`、`test_concurrency.py::test_concurrent_check_in_only_one_succeeds`；截图 `10`、`11` | 部分 | 没有测 `cleaning` 房、被其他在住订单占用的房；没有测“两间房中一间不可用”的整体回滚；没有 HTTP 级并发入住；没有断言押金流水只有 1 条 |
| FR-11 办理退房 | AC-26、AC-27、AC-44 | `test_check_out_success`、`test_check_out_requires_checked_in`、`test_overdue_check_in_occupies_today_and_checkout_releases`；截图 `12`、`13` | 部分 | 没有 AC-27 的负数退款 `-41800`、押金等于总额时 `final=0` 不写流水；没有提前退房；没有断言总额不变；没有尾款备注规则 |
| FR-12 未到店与员工取消 | AC-28、AC-29 | `test_no_show_rules`、`test_staff_cancel_rules`、`test_no_show_only_on_check_in_day`、`test_staff_cancel_on_arrival_day_rejected` | 部分 | 没有断言未到店/取消后的库存释放与营收 0；没有 201 字原因的边界；没有 `checked_in` 取消 409；没有审计操作者/原因字段断言 |
| FR-13 散客入住 | AC-30 | `test_walk_in_success`、`test_walk_in_requires_today`；截图 `09`、`11` | 部分 | 没有断言总额 78800、库存减少、`order_created`/`room_assigned`/`checked_in`/`payment_recorded` 事件；没有“无可用房 409 + 整体回滚”；没有并发散客；真实 8080 黑盒已失败 |
| FR-14 房态管理 | AC-31、AC-32、AC-46 | `test_room_board_and_status_updates`；`test_review_fixes.py` 维修守卫三例；截图 `14` | 覆盖 | AC-46 用 8/8 听涛代替 9/10 栖木，等价但未按原数字；没有单独测“维修房不计可售”的查询值；正常日 30 间总数已测 |
| FR-15 价格日历与停售 | AC-33、AC-34 | `test_rate_calendar_and_update`、`test_rate_stop_sell_affects_availability`、`test_rate_validation`、`test_seed_rate_rows_are_not_customized`；截图 `15`、`16` | 部分 | 没有按 AC-33 验证“旧订单 158200 不变、新订单 266400”；没有精确 92/93 天边界；没有恢复停售后的可订；没有“前台 403”在价格接口上的独立断言；截图 16 没有宾客侧新价 |
| FR-16 日报 | AC-35 | `test_daily_report_shape_and_totals`、`test_daily_report_validation_and_past`、`test_dashboard_and_report_denominator_excludes_maintenance`、`test_utc_boundary_counts_next_local_day`、`test_report_arrivals_follow_check_in_date`；截图 `17` | 部分 | 没有按 AC-35 断言 18/29/62.1%/1548400/到店 5/离店 3/取消 1/未到店 0；只断言 `>0`；没有验证逐日合计=合计、取消/未到店按事件日 |
| FR-17 审计与事件 | AC-36 | 多个测试检查事件类型、审计存在、PII 不入审计；`test_seed_event_types_are_exhaustive`、`test_event_payload_is_json_serializable` | 部分 | 没有验证“事件/审计与业务同事务失败回滚”；没有验证无修改/删除入口；没有验证备份包含事件与审计；没有逐写操作至少一条审计的完整矩阵 |
| FR-18 可观测 | AC-37 | `test_health_reports_ok`、`test_health_degrades_when_database_closed`、`test_health_live_and_ready`、`test_metrics_*`、`test_csp_contains_required_directives`；真实 8080 的 health/metrics/CSP | 部分 | 没有自动验证 JSON 日志字段、无 PII、请求 ID 可串联；没有测未捕获异常 500；没有测 SIGTERM 优雅停机；日志无轮转实现（FR-18.7） |
| FR-19 演示数据与一键部署 | AC-38 | `test_seed_*`、`test_database_file_and_directory_permissions`；`ops-backup-restore.txt`；`start/stop/status/backup/restore` 脚本 | 部分 | 没有冷启动 180 秒证据；没有 `SEED_DEMO=false` 测试；没有 7 份保留、0600 权限的自动断言；第一次备份实际为 0644 |
| FR-20 响应式与可访问性 | AC-39 | 截图 `18`、`22`、`23`；没有自动化 | 缺失 | 只有 390px 截图，不是 375px；没有 768/1280 矩阵；没有键盘、焦点、Esc、对比度、`prefers-reduced-motion`、`alt`、`aria-describedby`、44×44 触控目标；没有 Safari |

### 2.2 NFR-01～NFR-11

| NFR | 指标 | 现有证据 | 判定 | 说明 |
|---|---|---|---|---|
| NFR-01 | 可订 p95 ≤150ms（50 并发 30s）；普通接口 p95 ≤100ms；错误率 <0.1% | `perf-ab-availability-50c.txt`、两份 `perf-*.json` | 部分 | 证据互相矛盾：ab p95 53ms/0 失败但只跑 13.97 秒；JSON 1 错误率 48.86%（429/502）；JSON 2 p95 412.35ms。没有普通接口 20 并发 30 秒数据 |
| NFR-02 | LCP ≤2.5s；首屏 JS gzip ≤300KB | 我现场计算 gzip：全部 JS 219.3KB，入口+同步 vendor 165.6KB；没有 Lighthouse/Performance 证据 | 部分 | JS 体积达标；LCP 完全没有实测 |
| NFR-03 | 50 并发抢最后 1 间，仅 1 单成功，库存非负，无脏数据；10 轮 | `test_concurrency.py::test_fifty_threads_compete_for_last_room`；我重跑通过 | 部分 | 服务层线程测试，不是 HTTP；只跑 1 轮；同一 `Database` 连接 + `RLock` 串行化，不能代表 Uvicorn/真实 SQLite 文件下的并发 |
| NFR-04 | RSS ≤200MB；空闲 CPU ≤3%；数据 ≤50MB | JSON 2 一次 RSS 82.6MB；真实 8080 指标 RSS 76.2MB；`data` 2.4MB；没有 CPU 采样 | 部分 | RSS 单点达标，但没有 10 分钟、每秒采样的 5 分钟均值；CPU 没有数据；DB 大小 335872 字节达标 |
| NFR-05 | scrypt、Cookie、鉴权、角色、登录限流、输入校验、PII 脱敏、安全头 | `test_security.py`、`test_api_auth.py`、`test_review_fixes.py`、CSP/Origin 测试；截图 `24` | 部分 | 密码、Cookie、401/403、登录/下单限流、CSP 有覆盖；查单/取消/员工写限流没有测；日志无 PII 没有自动测试；没有 XSS 浏览器验证 |
| NFR-06 | 健康区分正常/降级；异常不崩溃；优雅停机 | `test_health_degrades_when_database_closed`、`test_health_live_and_ready`；`ops` 停止 1.03 秒 | 部分 | 503 degraded 有覆盖；没有未捕获异常 500 的测试；没有 SIGTERM 等待在途请求、端口释放的自动/手工证据 |
| NFR-07 | JSON 日志含 requestId/耗时/状态码；指标覆盖业务；审计可查 | 我检查真实 `logs/server.log`：字段齐全、未发现已知手机号/证件号；`/api/metrics` 含请求/延迟/房间/DB/RSS | 部分 | 没有自动测试日志字段与 PII；没有验证 `checkins/checkouts/cancellations` 指标随业务增加；日志 6.4MB 无轮转，FR-18.7 未实现 |
| NFR-08 | SQLite WAL；事务一致；备份/恢复可用 | 我执行 `PRAGMA journal_mode` 得到 `wal`；`ops-backup-restore.txt` 37 单备份/恢复/健康通过 | 部分 | 没有自动化测试 WAL/事务/备份恢复；没有 7 份保留、损坏备份拒绝、恢复后事件/审计一致；第一次备份 0644 |
| NFR-09 | Chromium、Safari；1280+/768/375 可用 | 截图只有 1200×797 桌面与 390×844 移动；Chrome 浏览器截图 | 部分 | 没有 Safari；没有 768；没有 375（390 不是 375）；没有横向滚动检查 |
| NFR-10 | 表单标签、焦点、对比度、减少动效、alt | 无自动化，无截图 | 缺失 | 没有键盘走查、对比度工具、媒体查询、alt/aria 检查 |
| NFR-11 | TS strict；Python 类型与 Pydantic；领域覆盖率行 ≥80%、分支 ≥75%；契约 | `pytest --cov` 行 92.39%、分支 78.85%；`ruff`/`mypy` 通过；`tsconfig` strict=true；API-CONTRACT 存在 | 覆盖 | 覆盖率口径排除了 `app/main.py` 与 `app/seed.py`；`logging_setup` 只有 55%；分支 78.85% 是“刚刚过线”，关键失败路径仍有盲区 |

## 3. 测试分层与“是否真实执行”

| 层级 | 实际做法 | 可复现性 | 结论 |
|---|---|---|---|
| 单元 | pytest 纯函数：日期、价格、库存、状态机、脱敏、令牌、订单号、配置 | 强；224 项全过 | 真实、质量较好；但只覆盖纯函数，不能替代接口/UI |
| 集成 | FastAPI `TestClient` + 内存 SQLite + 真实服务层 | 强；fixture 固定时钟、独立内存库 | 真实，不依赖 mock；但不是真实 HTTP 进程 |
| 黑盒 | 真实进程 + HTTP；`scripts/blackbox.py` | 中；隔离 18081/我另起 18084 均 50/50；对 8080 实测 48/49 | 脚本真实，但状态敏感；现有证据只覆盖全新库，不覆盖“待清洁房占满”的真实状态 |
| 白盒 | `pytest --cov=app --cov-report=term-missing`，分支 | 强；原始输出已归档 | 真实；但 `main.py`/`seed.py` 被 omit，`logging_setup` 55%，关键路径覆盖不等于断言充分 |
| 并发 | `ThreadPoolExecutor` + 同一 `Database` 对象 + `RLock` + `BEGIN IMMEDIATE` | 中；可重复通过 | 不是 HTTP 级、不是多进程、不是文件型 WAL 数据库；只跑 1 轮，不能代替 NFR-03 的 10 轮 |
| E2E | ego 浏览器人工/AI 操作 + 26 张截图 | 弱；无脚本、无用例编号、无重复 3 次 | 截图是真实的，但不是自动化 E2E，也没有测试报告；不能支撑 M-01 |
| 性能 | `scripts/perf.py` + `ab` | 弱/矛盾；同一路径三份结果不一致 | 环境、限流开关、运行时长均未记录；不能判定 NFR-01 |
| 安全 | pytest 集成 + 手工/黑盒 | 中；关键项有覆盖 | 强项是 Cookie/会话/角色/CSP；弱项是限流覆盖面、日志 PII、XSS 浏览器验证 |
| 可访问性 | 无 | 无 | 没有可执行的检查；只有移动端外观截图 |

## 4. 证据核验表

| 证据 | 数值 / 文件 | 可信度 | 核验结论 |
|---|---|---|---|
| 后端 pytest | `224 passed, 1 warning in 12.41s`（我重跑，`-o addopts=''`） | 强 | 与 `pytest-coverage.txt` 的 224 passed 一致；可复现 |
| 后端覆盖率 | 2010 statements / 153 miss / 558 branches / 118 miss；行 92.39%、分支 78.85% | 强 | 数字可复现；但 omit `main.py`、`seed.py`，`logging_setup` 55%；覆盖率高不等于关键分支断言充分 |
| 前端 Vitest | 4 文件、33 项通过，约 0.4 秒 | 强 | 可复现；只测 `lib` 纯函数，没有组件/页面/接口集成 |
| 黑盒（隔离库） | `blackbox.txt`：18081，50/50；我在 18084 另起全新库重跑 50/50 | 中强 | 可复现，证明全新种子下主流程通；不能证明累积状态/待清洁房场景 |
| 黑盒（真实 8080） | 我 13:56 运行：48/49；散客入住 409 `ROOM_UNAVAILABLE`，requestId `req_49fc32893649484082fa3274` | 强（作为失败证据） | 失败不是脚本异常，而是库存与可分配房不一致；随后 13:59 服务被恢复/重启，该具体订单状态已不可复核 |
| 并发测试 | `test_concurrency.py` 3 项通过；50 线程最后 1 间、20 线程同键、50 线程同订单入住 | 中 | 服务层，不是 HTTP；1 轮；同一进程 `RLock` 串行，不能替代真实 Web 并发 |
| `ab` 压测 | 18080；20000 请求 / 13.973 秒；50 并发；p95 53ms；Failed 0；1431 rps | 中 | 数字本身合理，但不是 30 秒、没有普通接口、没有 RSS/CPU、没有环境/限流开关说明；与 JSON 压测不一致 |
| `perf-20261214-134844.json` | 8080；31372 请求；200 仅 258；429 15785；502 234；状态 0 15095；errorRate 0.4886；p95 62.84ms | 弱 | 限流/超时/网关错误占主导，不能作为性能结论；反而说明 50 并发 30 秒在默认限流下不可执行 |
| `perf-20261214-135338.json` | 18080；12816 请求 / 30.05 秒；p95 412.35ms；p99 768.78ms；0 错误；RSS 82.6MB；db 4096 | 弱 | 时长与并发符合，但 p95 超 150ms；RSS 只有单点；db 4096 说明可能不是演示库；与 ab 53ms 直接矛盾 |
| 截图 | 26 张，桌面 1200×797，移动 390×844 | 中 | 真实浏览器画面，但有测试数据污染、页面截断、编号/描述不一致、缺关键旅程；没有用例编号/时间/重复记录 |
| 备份/恢复 | `ops-backup-restore.txt`：328K；37 单；stop 1.03s；start 1.12s；health ok；恢复后 37 单 | 中 | 备份/恢复链路真实跑过；但只是 warm start，不是冷启动 180 秒；只看到 3 份备份，没有 7 份保留测试；第一份备份权限 0644 |
| 资源 | RSS 76.2MB（8080 指标）/82.6MB（JSON 2）；data 2.4MB；DB 335872 字节 | 中 | RSS/DB 单点达标；CPU 没有采样；没有 10 分钟数据 |
| JS gzip | 全部 JS 219.3KB；入口+同步 vendor 165.6KB（我现场 gzip 统计） | 中 | 达标（≤300KB）；没有 LCP/Lighthouse 证据 |
| 日志 | `logs/server.log` 6.4MB；JSON 字段 `ts/level/msg/requestId/staffId/logger/method/route/status/durationMs`；未发现已知手机号/证件号/密码 | 中弱 | 字段结构真实；没有自动 PII 断言；没有轮转（与 FR-18.7 不符）；grep 到的 11 位串多为 requestId 子串，不能当作 PII 证据 |
| 健康/指标/CSP | 8080 `/api/health` 200；`/api/metrics` 无 token 401、有 token 200；CSP 含 `default-src 'self'`、`script-src 'self'`、`frame-ancestors 'none'` | 强 | 现场可复核；但指标只验证了“有”，没有验证业务计数增长 |
| 静态检查 | `ruff check app tests` 通过；`mypy app` 33 个文件通过；`tsconfig` strict=true | 强 | 可复现；这是 NFR-11 的加分项，但不能弥补测试断言缺口 |

## 5. 关键风险是否被证明

| 风险 | 现有测试/证据 | 判定 | 说明 |
|---|---|---|---|
| 50 并发抢最后一间 | `test_fifty_threads_compete_for_last_room` 1 轮通过 | 部分 | 服务层、单连接串行；没有 HTTP、没有 10 轮、没有真实 WAL 文件；不能证明“任何并发下不超卖” |
| 同订单并发入住 | `test_concurrent_check_in_only_one_succeeds` 50 线程、1 成功 | 部分 | 服务层；没有验证押金流水只有 1 条、事件只有 1 组、HTTP 级 409；没有跨进程 |
| 幂等 | 顺序同键测试；并发同键 20 线程测试 | 部分/有缺陷 | 第二次实际 201、无 `Idempotent-Replay`；没有 `DUPLICATE_REQUEST` 路径；测试把错误状态固化为期望 |
| 会话撤销 | `test_logout_revokes_old_cookie`、`test_token_without_session_row_rejected`、`test_role_change_takes_effect_immediately`、`test_disabled_staff_session_rejected` | 强 | 真实覆盖了 FR-07 的关键安全要求；实现每次请求读库、按 jti 撤销，测试与实现一致 |
| 维修守卫 | `test_maintenance_guard_rejects_when_future_sold_out`、`test_cleaning_to_maintenance_also_guarded`、`test_maintenance_allowed_when_inventory_sufficient` | 强（数值等价） | 守卫逻辑真实，details 含 date/sold/sellableAfter；用 8/8 听涛替代 AC-46 的 9/10 栖木，结论等价但未按原示例 |
| 逾期退房 | `test_overdue_check_in_occupies_today_and_checkout_releases` | 强 | 验证了逾期占用今天、退房释放、房间 cleaning；没有验证总额不变与事件/审计 |
| 入住日取消边界 | `test_guest_cannot_cancel_on_check_in_day`、`test_staff_cancel_on_arrival_day_rejected`、`test_order_state` 日期判定 | 部分 | 只按日期，不按 23:59:59/00:00:00 时刻；没有在可控时钟下测 23:59:59 成功、00:00:00 失败 |
| UTC/本地日 | `test_utc_boundary_counts_next_local_day`、`test_dates.py` 边界 | 强 | 用一个 16:30Z 的事件验证上海次日计数；方向正确 |
| PII 脱敏 | 公开手机号 `138****8000`、员工明文手机号、证件掩码、审计无手机号/证件号 | 强（API/审计） | 日志没有自动 PII 测试；`mask_phone`/`mask_id_no` 单测也齐全 |
| CSP/安全头 | `test_health_reports_ok`、`test_security_headers_on_login`、`test_csp_contains_required_directives`、真实 8080 | 强 | `script-src 'self'`、`frame-ancestors 'none'`、`nosniff`、`DENY` 均存在 |
| 限流 | 登录、下单限流有测试；真实 8080 的 429 | 部分 | 查单 15/min、取消 10/min、员工写 120/min、普通 300/min 没有逐项测试；性能压测还因限流产生大量 429 |
| 日志无 PII | 我用已知手机号/证件号/密码 grep 真实日志，未命中；审计测试覆盖 detail | 部分/弱 | 没有自动化测试；日志无轮转；错误日志的 `stack` 可能含内部信息；不能仅凭一次 grep 证明所有路径 |
| 可售库存 vs 可分配房 | 没有测试 | 未证明/有缺陷 | 受控复现：10 间全 `cleaning` 时 `available=true、availableRooms=10`，下单 201，入住 409；真实 8080 黑盒 48/49 复现 |

## 6. 覆盖率与盲区

### 6.1 实测结果

```text
$ cd apps/server && ../../.venv/bin/python -m pytest -o addopts='' -q
224 passed, 1 warning in 12.41s

$ cd apps/server && ../../.venv/bin/python -m pytest --cov=app --cov-report=term-missing -q
TOTAL  2010 statements  153 miss  558 branches  118 miss  89%
行覆盖率 92.39%（1857/2010）
分支覆盖率 78.85%（440/558）
```

覆盖率达标（行 ≥80%、分支 ≥75%），但这是“语句被跑到”的覆盖，不等于关键断言存在。最需要关注的是：

- `app/main.py` 和 `app/seed.py` 被 `pyproject.toml` 的 `omit` 排除；中间件、异常处理、限流、CSP、静态回落大量逻辑没有计入覆盖率。
- `app/logging_setup.py` 只有 **55%**；`JsonFormatter` 的异常路径、`TextFormatter`、日志字段过滤都没有充分测试，而 FR-18 的日志要求正好落在这里。
- `app/services/staff_orders.py` 85%；未覆盖行包括 `538`（散客容量）、`540`（散客停售）、`542`（散客售罄）、`545`（散客无可用房 `ROOM_UNAVAILABLE`）。**P0 现场失败正好走的是 545 行附近。**
- `app/services/orders.py` 87%；未覆盖 `336-340`（幂等唯一冲突的 `IntegrityError` 回退）、`389`（取消条件更新失败）、`407`（取消后订单消失）。这些是幂等/取消的关键失败路径。
- `app/security.py` 80%；未覆盖 `105-106`、`108`、`114`、`116`、`118`（畸形令牌负载分支）、`125-128`（`require_token`），令牌校验的异常输入覆盖不完整。
- `app/services/reports.py` 89%、`app/services/dashboard.py` 89%；区间校验、`_arrived_today`/`_departed_today` 的回退分支未测。
- `app/services/rooms.py` 94%、`app/dependencies.py` 84%；限流清理、部分参数校验未测。

结论：覆盖率数字漂亮，但没有覆盖“待清洁房 + 今日入住”“幂等冲突”“日志异常/轮转”“散客无房”这些真实高风险路径；覆盖率不能替代缺陷发现。

## 7. E2E 截图逐张核验

> 全部为真实浏览器画面，不是设计稿；但截图没有用例编号、执行时间、执行人和重复次数。以下“判定”同时看内容真实性与是否覆盖对应 AC。

| # | 文件 | 内容/问题 | 判定 |
|---|---|---|---|
| 01 | `01-home-desktop.png` | 品牌、主张、查询表单、政策可见；没有网络面板，不能证明无 4xx/5xx；没有 3 个房型推荐（首屏未露出） | 部分 |
| 02 | `02-rooms.png` | 1200×797；只露出第一张房型卡片上半部，不能证明 4 张卡片、价格、可订标记齐全；13:55 被重写过 | 弱 |
| 03 | `03-room-detail.png` | 图集只看到第 1 张（1/3），右侧逐夜价与总额正确；没有停售/不可订状态 | 部分 |
| 04 | `04-booking-form.png` | 空表单，只有占位符；没有字段错误、没有填写后的提交态、没有“提交中禁用” | 部分 |
| 05 | `05-booking-success.png` | 订单 `YJ20261214000012`、¥688、待入住、手机号掩码；是真实成功页；但只有 1 晚，不是 AC-08 的 2 晚 158200 | 部分 |
| 06 | `06-order-lookup.png` | 已查到订单的详情，不是查单输入页；手机号掩码、时间线可见 | 部分 |
| 07 | `07-staff-login.png` | 真实登录页；右下角残留“已退出登录”提示；没有 401/429 状态 | 部分 |
| 08 | `08-dashboard.png` | 真实看板；13.8%（4/29）、今日营收 ¥1,288、今日到店 3/2；与 AC-20 的 27.6%/560000/3-1 不同；“3 / 2（已入住 / 预计到店）”逻辑上已入住数大于预计数；两个 toast 叠加 | 弱 |
| 09 | `09-orders.png` | 真实列表，但含“黑盒测试”“散客测试”等测试数据；没有展示筛选结果/分页/排序断言 | 弱 |
| 10 | `10-checkin.png` | 选房前状态，确认按钮禁用；没有展示实际选房/证件/押金提交 | 部分 |
| 11 | `11-checkin-success.png` | 订单 12、房 305、押金 ¥200、入住成功；真实 | 强 |
| 12 | `12-order-detail.png` | 员工详情，手机号明文、证件 `1101**********1234`；时间线/支付在折叠下方未露出 | 部分 |
| 13 | `13-checkout.png` | 状态已退房、退房时间 13:10、房 305；总额被截断；没有尾款金额 | 部分 |
| 14 | `14-rooms-board.png` | 30 间、20 可用/4 占用/5 待清洁/1 维修；与种子“1 维修、2 待清洁”不一致，是测试污染后的状态 | 部分 |
| 15 | `15-rates.png` | 价格日历；14/21 显示“自定义”；没有保存动作/92 天限制验证；13:55 被重写过 | 部分 |
| 16 | `16-rates-saved.png` | toast“价格已保存，已更新 2 天”；批量面板显示“尚未选择日期”；没有宾客侧看到新价的证据 | 弱 |
| 17 | `17-reports.png` | 7 天日报，14 间夜/¥11,858/6.9%/到店 12/离店 2/取消 10/未到店 4；与 AC-35 的 18/1548400/62.1% 不同；数据被测试污染 | 弱 |
| 18 | `18-home-mobile.png` | 390×844；首屏上部，底部查询条未露出；不是 375；没有横向滚动检查 | 部分 |
| 19 | `19-order-lookup-cancel-ready.png` | 可取消状态，取消按钮在底部被截断；没有用例编号 | 部分 |
| 20 | `20-cancel-confirm.png` | 二次确认弹窗，写明不可恢复、库存释放；真实 | 强 |
| 21 | `21-order-cancelled.png` | 订单 13 已取消、时间线“订单已取消”、自动释放提示；真实 | 强 |
| 22 | `22-booking-mobile.png` | 390×844；底部固定提交条可见；表单为空 | 部分 |
| 23 | `23-staff-login-mobile.png` | 390×844；登录页完整 | 强 |
| 24 | `24-permission.png` | 403 页面，文案说明只对店长开放；真实 | 强 |
| 25 | `25-booking-mobile-bottom.png` | 名为“移动端底部”，实际是 **1200×797 桌面**宽度的预订页底部；不是移动端证据 | 弱/误标 |
| 26 | `26-404.png` | 404 页面；真实；但使用手册未引用，未说明验证的是哪个路由 | 部分 |

### 7.1 截图未覆盖的关键旅程

Test Plan 的 TC-E2E-03/06/07/08/11/12 没有对应截图或执行记录：

- 入住日当天取消被拒（应提示联系前台，状态不变）；
- 未到店、员工取消、散客入住的完整页面；
- 店长改价/停售后宾客侧价格变化（16 号只有保存 toast，没有宾客侧新价）；
- 日报与看板对账（17 号只有日报数字，没有看板/订单对照）；
- XSS 姓名 `<script>` 只按文本渲染；
- 键盘 Tab、焦点可见、Esc 关闭、对比度、减少动效。

### 7.2 截图与文档描述不一致

- 使用手册 6 节把 18/22/23 当移动端证据，但这三张都是 390px，不是 375px；25 号被命名为“移动端底部”，实际是桌面宽度。
- 使用手册 4.2 说看板“今日营收按支付流水”，截图 08 的 ¥1,288 与 AC-20 的 560000 不是同一场景，无法用 AC-20 判定。
- `PRODUCT-BRIEF.md` 5.5 写“订单号/姓名/手机号后四位”，PRD FR-09 写“手机号包含/完整匹配，不主动限制为后四位”；测试按完整手机号搜索。这是需求文档之间的口径冲突，测试无法同时满足，需先在 PRD/基线中统一。
- 使用手册 5.2 价格日历说“一次最多 92 天”，截图 15 只展示一个月，没有 92 天边界证据。

## 8. 问题清单

### P0（阻断）

#### P0-1 可售库存与可分配房不一致，confirmed 订单无法入住

- **位置**：`apps/server/app/services/catalog.py` 的 `sellable_rooms` / `assess_stay`；`apps/server/app/services/staff_orders.py:538-545`；`apps/server/app/availability.py`。
- **现象**：
  - 受控测试：把栖木 10 间房全部设为 `cleaning`，`GET /api/availability?checkIn=今天&checkOut=明天` 返回 `available=true、availableRooms=10`；`POST /api/orders` 返回 **201**；随后 `POST /api/staff/orders/:no/check-in` 返回 **409 `ROOM_UNAVAILABLE`**。
  - 真实 8080：黑盒脚本 48/49，散客入住返回 409 `ROOM_UNAVAILABLE`；当时栖木 `availableRooms=4`，但物理房状态是 `cleaning=7 + occupied=3`，`available=0`。
- **影响**：宾客/前台拿到 confirmed 订单，到店却没有可分房间；违反“不超卖、可分配、订单与房态同步”，是发布标准 R-03/R-07 的阻断项。现有 50 并发测试只按 `sellable` 聚合，无法发现此问题。
- **建议**：
  1. 今日可售计算必须使用“今天可分配”的 `available` 房，或明确“cleaning 房可在 14:00 前清洁”的规则并做时间窗校验；
  2. 下单/散客入住前校验物理可分配房，不足返回 `SOLD_OUT`/`ROOM_UNAVAILABLE`，不得先建 confirmed 单；
  3. 补“全房型 cleaning”“部分 cleaning + 部分 occupied”“散客自动选房失败回滚”三类测试，并在真实 HTTP 黑盒中重跑。
- **优先级**：P0，修复前不应验收。

### P1（严重）

#### P1-1 幂等重放不符合契约，测试把错误结果当期望

- **位置**：`apps/server/app/services/orders.py:252-254` 的 replay 分支；`apps/server/app/routers/public.py` 的 `@router.post("/orders", status_code=201)`；`apps/server/tests/test_api_public.py:201-207`。
- **现象**：同一 `Idempotency-Key` 第二次返回 **201**，没有 `Idempotent-Replay: true`；`DUPLICATE_REQUEST` 只在 `errors.py:82` 定义，没有任何路径使用。
- **影响**：PRD AC-11/SRS FR-04.4/API-CONTRACT 的 200+重放头、409 `DUPLICATE_REQUEST` 均未实现；前端无法区分“新订单”和“重放”，测试还会把 201 当成正确行为。
- **建议**：第一次创建返回 201；重放返回 200 + `Idempotent-Replay: true`；原请求未完成返回 409；补顺序、同键并发、原请求未完成、不同键相同请求体、改房型沿用旧键五类用例。

#### P1-2 NFR-01 性能结论不成立，三份证据互相矛盾

- **位置**：`docs/04-testing/evidence/perf-ab-availability-50c.txt`、`perf-20261214-134844.json`、`perf-20261214-135338.json`；`scripts/perf.py`。
- **现象**：
  - ab：18080，20000 请求/13.973 秒，p95 53ms，0 失败；不是 30 秒，没有普通接口，没有 CPU/RSS/环境信息。
  - JSON 1：8080，errorRate 0.4886，429/502/状态 0 大量；测试被限流和客户端错误主导。
  - JSON 2：18080，30.05 秒，p95 **412.35ms**，0 错误；超过 150ms 门槛。
- **影响**：无法证明 M-02/AC-40/NFR-01；如果按 412ms 判，性能不达标；如果按 53ms 判，证据不完整。架构文档自己也把 p95 描述为“100–150ms 边缘”，与 ab 的 53ms 不可比。
- **建议**：固定环境（生产构建、演示数据、单 worker、预热 60 秒），明确限流是否禁用及原因；50 并发 30 秒 + 普通接口 20 并发 30 秒；记录 p50/p95/p99、错误率、CPU/RSS、Python/OS 版本；至少 3 次取中位数；把原始输出和命令一起归档。

#### P1-3 测试报告缺失，E2E 没有可复核的执行记录

- **位置**：`docs/04-testing/TEST-PLAN.md:3`（状态“待执行”）、`:5` 和 `:339` 引用的 `docs/04-testing/TEST-REPORT.md`；截图目录。
- **现象**：`TEST-REPORT.md` 不存在；没有逐条用例执行表、失败复现、修复记录、缺陷清单；26 张截图没有用例编号/时间/重复 3 次。
- **影响**：M-01、R-02、R-03、R-09 无法判定；验收人员只能相信汇报，不能复核。
- **建议**：建 TEST-REPORT，按 TC-ID 记录命令、环境、结果、截图、执行人、时间；E2E 7 条核心流程各 3 次；失败必须附 requestId/日志/DB 快照。

#### P1-4 日志无轮转、无 PII 自动断言，FR-18.7 未实现

- **位置**：`apps/server/app/logging_setup.py`；`scripts/start.sh` 重定向到 `logs/server.log`；`logs/server.log` 当前 6.4MB。
- **现象**：代码只用 `StreamHandler`，没有 `RotatingFileHandler`/`TimedRotatingFileHandler`；`grep` 未发现已知手机号/证件号，但没有自动测试；`logging_setup.py` 覆盖率 55%。
- **影响**：长期运行日志会无限增长；不能证明所有错误/访问路径都不泄露 PII；FR-18.7“按天/大小滚动、保留 7 天”不成立。
- **建议**：加轮转与 0600 权限；补“下单/查单/入住/退房/500”全路径日志 PII 断言；日志字段与 requestId 串联测试；记录轮转配置。

#### P1-5 并发测试不是 HTTP/多进程，未达到 NFR-03 的“10 轮”

- **位置**：`apps/server/tests/test_concurrency.py:56-87`、`:117-157`。
- **现象**：所有线程共享同一 `Database` 实例；`Database` 用 `RLock` 串行化，50 个线程实际排队执行；只跑 1 轮；没有 Uvicorn、没有 WAL 文件、没有多进程。
- **影响**：能证明“条件更新 + 唯一索引”逻辑，但不能证明真实 Web 并发下 50 请求只 1 成功；NFR-03 要求 10 轮稳定。
- **建议**：用真实 HTTP 进程 + 文件型 SQLite/WAL + 50 并发，至少 10 轮；每轮核对 201/409、订单数、已售=可售、库存非负、无 500；补“同订单并发入住/退房/取消”HTTP 版本。

#### P1-6 关键 AC 的精确数字没有断言

- **位置**：`test_create_order_success`（AC-08 示例不符）、`test_dashboard_shape_and_counts`（AC-20 不精确）、`test_daily_report_shape_and_totals`（AC-35 只断 >0）、退房/退款测试。
- **现象**：AC-08 的 79100×2/158200、AC-20 的 27.6%/560000、AC-35 的 18/29/62.1%/1548400、AC-27 的 `final=-41800`、AC-33 的旧单 158200/新单 266400 都没有按原示例断言。
- **影响**：价格、报表、营收口径错了也可能通过；这正是“断言 200 即通过”的典型。
- **建议**：按 AC 的 Given 构造固定种子/固定时钟，逐字段断言金额、计数、状态、事件、审计；对每个 AC 至少一个精确断言。

#### P1-7 可访问性、Safari、768px 完全缺测

- **位置**：FR-20、NFR-09、NFR-10；`tc-e2e-10/12`、`tc-a11y-01~04`。
- **现象**：只有 390px 的 3 张移动截图；没有 375、768、1280 矩阵；没有键盘、焦点、Esc、对比度、减少动效、alt/aria、44×44；没有 Safari。
- **影响**：FR-20/NFR-09/NFR-10 不能判定；移动端“能看”不等于“可用/可访问”。
- **建议**：用 Playwright 或 ego 做 375/768/1280 三宽度、键盘全流程、焦点可见、弹窗 Esc、对比度工具、`prefers-reduced-motion`、alt/aria 检查；Safari 至少抽查官网 + 员工登录 + 下单。

#### P1-8 备份权限/保留策略未证明，第一次备份为 0644

- **位置**：`scripts/backup.sh`；`data/backups/hotel-20261214-135811.db`；`ops-backup-restore.txt`。
- **现象**：第一次备份文件权限 `-rw-r--r--`（0644），后续为 0600；`backup.sh` 本身没有 `chmod 600`；只看到 3 份备份，没有 7 份保留测试；没有损坏备份拒绝测试。
- **影响**：FR-19.5 的“备份权限 0600、保留 7 份”不成立；敏感数据库可能被同机其他用户读取。
- **建议**：备份完成后 `chmod 600`；补 8 次备份只保留 7 份、文件权限、损坏备份 `integrity_check` 拒绝、恢复后事件/审计一致。

### P2（一般）

1. **种子“2 间待清洁”被测试放宽为 `>=3`**：`test_seed.py:89` 断言 `cleaning >= 3`，而 PRD FR-19/CANONICAL 写“1 间维修、2 间待清洁”；我实测全新种子是 3 间 cleaning（303/304 + 退房产生的 1 间）。测试没有暴露这个数字偏差。
2. **截图 25 误标为移动端**：1200×797 桌面图；使用手册未引用；应重命名或重拍 390×844 移动端底部。
3. **截图 08 的“3 / 2（已入住 / 预计到店）”**：已入住数大于预计数，逻辑矛盾；需要用接口数据解释或修正 UI/统计。
4. **截图 02 截断**：只露出第一张卡片；应补全 4 张卡片与排序/售罄状态的整页截图。
5. **截图 09/14/17 被测试数据污染**：出现“黑盒测试”“散客测试”订单，报表取消 10/未到店 4；应使用干净种子或标注数据来源。
6. **`TEST-PLAN` 的 TC-AVAIL-09 允许两种结果**：“200 中 available=false 或 400 由端点统一；以契约实现为准，测试记录实际”——这等于没有稳定断言；应固定为一种契约。
7. **`test_rate_validation` 只断言 `{400,404}`**：没有区分 `DATE_OUT_OF_RANGE`/`VALIDATION_ERROR`，错误码写错也会通过。
8. **`test_create_order_validation` 的 14 个 case 只断言状态集合与错误码集合**：没有逐 case 的字段/错误码；删除任何一个分支仍可能通过。
9. **`test_walk_in_success` 没有断言总额/库存/事件**：`totalCents=78800`、库存 -1、`order_created/room_assigned/checked_in/payment_recorded` 事件都没有断言。
10. **`test_daily_report_shape_and_totals` 只断言 `>0`**：日报口径错、金额错、取消/未到店计数错都可能通过。
11. **`test_guest_cancel_failures` 没有断言失败后的状态/库存/事件不变**：只测了 404/400/409 状态。
12. **`test_no_show_rules`/`test_staff_cancel_rules` 没有断言库存释放、营收 0、审计字段**。
13. **`test_check_in_room_validation` 没有断言失败后订单仍 confirmed、房间状态不变、无押金/事件**。
14. **`test_check_out_success` 没有断言 final 金额、事件、营收影响**；AC-27 的退款完全没测。
15. **前端只有 `lib` 纯函数测试**：没有组件/页面/路由/接口集成；加载/空/错误/成功四态没有测试；`@testing-library/react` 已装但未使用。
16. **没有缺陷清单与修复验证记录**：`git` 无提交；`test_review_fixes.py` 是唯一回归线索，但没有 bug ID、状态、影响版本、回归证据。
17. **`blackbox.py` 对 8080 会写真实数据**：创建/入住/退房/未到店/散客，清理只取消 confirmed；当天订单无法取消，会污染演示库和后续截图/报表。新加的 `blackbox.sh` 已隔离到 18081，但 `blackbox.py` 仍可被直接对 8080 执行。
18. **没有 `SEED_DEMO=false`、端口占用、冷启动 180 秒、SIGTERM 在途请求的测试**。

### 8.1 TEST-PLAN 与实现/契约的偏差（按用户指定口径）

| 项目 | TEST-PLAN 写法 | 实现/契约现状 | 结论 |
|---|---|---|---|
| 日期规则 | TC-CANCEL-02“T 入住订单，T 取消”只到天；没有 23:59:59/00:00:00 的时钟用例 | 实现按日期严格早于入住日；`test_order_state` 只按日期 | 规则方向一致，边界未按时刻验证 |
| 30/31 晚、365 天 | TC-AVAIL-07/08 要求 366/31 晚 | 单测覆盖 31 晚与 365 天边界；HTTP 只测了 31 晚/超窗的一部分 | 基本一致，缺 HTTP 精确边界 |
| 订单状态/事件 | TC-ORDER-01 写“事件「预定已提交」” | 实际事件类型 `order_created`，标签“预定已提交” | 标签与类型混写；测试按类型断言，文档需明确 |
| 幂等 | TC-ORDER-10“两次返回同一订单号；仅 1 条订单” | 实际第二次 201、无 `Idempotent-Replay`；契约要求 200/409 | 文档与契约不一致，测试没有按契约断言 |
| 退房负数尾款 | TC-STAY-04 要求负金额+备注 | 没有测试；`test_check_out_success` 只测正数 | 未覆盖 |
| 92/93 天价格 | TC-RATE-07/08 要求精确 92/93 天 | 测试只测 93/97 天；没有 92 天通过用例 | 未覆盖精确边界 |
| 日报 | TC-REPORT-01/02/05 要求逐日与合计、事件日计数 | 测试只断 `>0` 与 roomsSold=6；UTC 事件日有专项 | 口径方向对，精确断言不足 |
| 健康端点 | TC-OPS-01 只写 `/api/health` | API-CONTRACT 还有 `/api/health/live`、`/ready`；实现与测试已覆盖 | 计划未同步，测试已补 |
| 指标 | TC-OPS-03 要求下单/入住后计数增加 | 只测 `orders_created`；没有测 checkins/checkouts/cancellations | 未覆盖 |
| 优雅停机 | TC-OPS-10 要求 SIGTERM 无错误日志 | 没有自动/手工证据；`ops` 只测 stop 1.03 秒 | 未覆盖 |
| E2E | 12 条旅程 | 只有 26 张截图；TC-E2E-03/06/07/08/11/12 没有对应记录 | 未覆盖 |
| 可访问性 | TC-A11Y-01~04 | 没有测试 | 未覆盖 |
| 种子房态 | 文档写 1 维修、2 待清洁 | `test_seed` 断言 `cleaning >= 3`；全新种子实测 3 间 cleaning | 测试放宽了基线，需统一 |
| 报告 | 引用 `TEST-REPORT.md` | 文件不存在；TEST-PLAN 状态“待执行” | 文档链断裂 |

## 9. 弱测试 / 假阳性清单（至少 8 条，逐条说明为什么弱）

| # | 位置 | 弱在哪里 | 可能漏掉什么 |
|---|---|---|---|
| 1 | `apps/server/tests/test_api_public.py:201-207` `test_create_order_idempotency` | 断言两次都 201、订单号相同；没有检查 `Idempotent-Replay`，没有检查第二次的 HTTP 语义 | 契约要求 200+重放头；当前实现把重放也当 201，测试会“通过”但需求不满足 |
| 2 | `apps/server/tests/test_api_public.py:210-233` `test_create_order_validation` | 14 个不同输入只断言 `status_code in {400,404}` 与 `code in {VALIDATION_ERROR, DATE_OUT_OF_RANGE, NOT_FOUND}`；没有逐 case 字段/错误码 | 手机号、姓名、特殊需求、到店时间、日期、容量的错误码被写错/串位仍可能通过 |
| 3 | `apps/server/tests/test_api_staff.py:454-470` `test_rate_validation` | 7 个不同非法输入只断言 `{400,404}`；没有区分 92/93 天、过去日期、9999、1000001 | 价格跨度、日期窗口、价格范围的错误码退化不会被发现；AC-34 的精确边界未验证 |
| 4 | `apps/server/tests/test_api_staff.py:473-489` `test_daily_report_shape_and_totals` | 只断言 `totals.roomsSold == 6`、`roomRevenueCents > 0`、`occupancyRate > 0`、前两天 roomsSold | AC-35 的 18/29/62.1%/1548400/到店 5/离店 3/取消 1/未到店 0 全部没有断言；营收口径错也会通过 |
| 5 | `apps/server/tests/test_concurrency.py:56-87` `test_fifty_threads_compete_for_last_room` | 同一 `Database` 连接 + `RLock`，50 线程被串行化；只跑 1 轮；不是 HTTP/多进程 | 真实 Uvicorn + 文件 WAL 下的锁等待、`database is locked`、HTTP 503、10 轮稳定性未测 |
| 6 | `apps/server/tests/test_concurrency.py:117-157` `test_concurrent_check_in_only_one_succeeds` | 只断言 order_rooms 1 条、房间 occupied；没有断言只有 1 条押金、1 组事件、1 条审计 | “第二次入住”可能重复写支付/事件但测试仍通过；没有 HTTP 409 语义 |
| 7 | `apps/server/tests/test_api_staff.py:127-148` `test_check_in_room_validation` | 多个非法输入只断言 400；没有断言订单仍 confirmed、房间状态未变、无押金/事件/审计 | 失败入住可能留下半边状态；AC-24 的“订单保持 confirmed、房态不变”没有验证 |
| 8 | `apps/server/tests/test_api_staff.py:238-266` `test_walk_in_success` | 只断言 201/checked_in/walk_in/押金；没有断言 `totalCents=78800`、库存 -1、4 类事件、事务完整性 | 散客金额、库存、事件、失败回滚都可能错；真实 8080 已出现 409 无房 |
| 9 | `apps/server/tests/test_api_staff.py:337-363` `test_dashboard_shape_and_counts` | 只断言 1 间在住、30 可售、20000 营收、2 新增；没有断言 27.6%、560000、7 天趋势值、退款排除、错误态 | 看板口径错误仍通过；截图 08 已出现 3/2 逻辑矛盾 |
| 10 | `apps/server/tests/test_api_staff.py:198-235` `test_no_show_rules` / `test_staff_cancel_rules` | 只断言状态与 409/400；没有断言库存释放、营收 0、事件/审计操作者/原因 | 取消/未到店可能“状态变了但库存没释放”，测试仍过 |
| 11 | `apps/server/tests/test_api_staff.py:161-184` `test_check_out_success` | 只断言支付 kind 顺序；没有断言 final 金额、总额不变、事件/审计、营收 | 退款金额错、支付重复、营收口径错都可能通过；AC-27 完全没测 |
| 12 | `apps/server/tests/test_seed.py:87-90` `test_seed_room_status_distribution` | `cleaning >= 3` 比 PRD 的“2 间待清洁”更宽松；没有断言 3 间 cleaning 的来源 | 种子与 PRD 不一致被测试掩盖；我实测全新种子就是 3 间 cleaning |
| 13 | `apps/web/src/lib/*.test.ts` 全部 33 项 | 只测日期/金额/状态/表单纯函数；没有 React 组件、路由、请求、四态 | 页面级错误、加载/空态、按钮禁用、权限跳转、可访问性都没有测试 |
| 14 | `test_api_public.py:119-128` `test_availability_reason_sold_out` | 只断言目标房型 `availableRooms=0`/`SOLD_OUT`；没有断言订单/库存/审计不变 | 查询可能写库或产生副作用，测试不会发现 |

## 10. 必须补测清单（按优先级）

### P0（修复前必须完成）

1. **今日可售 vs 物理可分配房一致性**
   - 输入：某房型 10 间房，今天全部 `cleaning`；`GET /api/availability?checkIn=今天&checkOut=明天`。
   - 期望：`available=false` 或 `availableRooms=0`，`reason=SOLD_OUT`；不得返回 10。
   - 输入：`POST /api/orders` 同日 1 间；期望：409 `SOLD_OUT`，订单数 0，库存/事件/审计不变。
   - 输入：散客入住同日 1 间；期望：409 `SOLD_OUT`/`ROOM_UNAVAILABLE`，整体回滚。
   - 对照：已有 confirmed 订单在入住时选不到房，必须能在下单阶段被拒绝，而不是到店才失败。
2. **真实 HTTP 50 并发抢最后 1 间，10 轮**
   - 环境：Uvicorn 单 worker + 文件型 SQLite/WAL + 演示数据；预热 60 秒。
   - 期望：每轮 1 个 201、49 个 409 `SOLD_OUT`；订单 +1；已售=可售；库存非负；无 500/`database is locked`；10 轮一致。
   - 同时核对 `Σ room_count` 与可售房数，记录 DB 快照。
3. **幂等重放契约**
   - 同键顺序两次：第一次 201；第二次 200，`Idempotent-Replay: true`，同一订单号，库存只 -1。
   - 原请求未完成时同键：409 `DUPLICATE_REQUEST`，不重复扣库存。
   - 不同键相同请求体：两笔订单、库存 -2；改房型沿用旧键：返回旧订单，不新建。
4. **同订单并发退房/取消/未到店（HTTP，各 20 并发）**
   - 期望：仅 1 个成功；其余 409；押金/尾款/事件/审计各 1 条；房间状态只变一次。

### P1

5. **日志 PII 与轮转**
   - 用已知手机号/姓名/身份证/密码发请求；grep 日志不得出现完整手机号、证件号、密码、令牌；审计 `detail` 同样不得出现。
   - 触发未捕获异常，验证 500 返回 `requestId`、日志有 `stack` 但不含请求体；验证日志按天/大小轮转、保留 7 天。
6. **限流全覆盖**
   - 查单第 16 次/分钟 429、取消第 11 次/分钟 429、员工写第 121 次/分钟 429、普通接口第 301 次/分钟 429；均带 `Retry-After`；等待窗口恢复。
7. **AC-20/AC-35 精确对账**
   - 用固定种子构造 8 间在住/1 间维修/29 可售/560000 支付；断言看板 27.6%、¥5,600.00、房态四数合计 30、趋势 7 点。
   - 构造 18 间夜/29 可售/1548400/到店 5/离店 3/取消 1/未到店 0；断言逐日与合计、`sellableRooms`、营收口径；空区间为 0 不出现 NaN。
8. **AC-27 退款与 AC-33 快照**
   - 总额 158200、押金 200000，退房 `final=-41800` + 备注；支付流水含 -41800；押金=总额时 `final=0` 不写流水。
   - 旧订单 158200 在改价 88800/晚后不变；新订单 266400；审计 `rates_updated` 含范围/原值。
9. **AC-46 精确维修守卫**
   - 栖木 10 间、某夜已售 9；一次改 2 间维修 → 409，两间仍 available，订单/库存不变；改 1 间 → 200，sellable=9；审计 1 条。
10. **取消/未到店边界与库存**
    - 用可控时钟测入住日前 23:59:59 可取消、入住日 00:00:00 返回 409；`checked_in`/`cancelled`/`no_show` 均 409；每次失败后库存、事件、审计不变。
11. **可访问性与响应式**
    - 375/768/1280 三宽度无横向滚动；键盘 Tab 完成查房→下单→查单；焦点可见；弹窗 Esc 关闭并归还焦点；正文对比度 ≥4.5:1；`prefers-reduced-motion` 无位移；图片 alt、表单 label、错误 `aria-describedby`；触控目标 ≥44×44；Safari 抽查。
12. **备份/恢复与部署**
    - 连续 8 次备份只保留 7 份、权限 0600；损坏备份 `integrity_check` 拒绝；恢复后订单/库存/事件/审计一致；`SEED_DEMO=false` 只写房型/房间/员工/价格；冷启动 180 秒、端口占用非 0 退出、SIGTERM 等待在途请求并释放端口。
13. **E2E 7 条核心流程各 3 次**
    - 宾客预定→查单→取消；宾客当天取消被拒；前台登录→看板→入住→退房；未到店/员工取消/散客；店长改价→宾客侧可见；店长停售→不可订；权限 403/401。每条记录 3 次结果、截图、requestId。
14. **前端页面测试**
    - 用 React Testing Library + MSW 覆盖首页查询、列表/详情不可订、预定提交禁用/幂等键、查单失败、取消二次确认、登录 401/429、权限 403、看板/日报错误态；不要让 4 个 `lib` 测试代表整个前端。

### P2

15. 补 92/93 天价格区间、过去日期、恢复停售、`isCustomized` 的精确断言。
16. 补订单列表 `checkIn_asc`/`checkOut_asc`、越界页、非法 pageSize/sort、关键词边界。
17. 补 `SEED_DEMO=false` 与种子幂等/房间状态精确数量（2 间 cleaning）。
18. 补 `blackbox.py` 的“只读模式/隔离模式”开关，禁止默认对 8080 写数据；清理当天订单需走未到店或前台流程。

## 11. 做得好的 3 点

1. **后端单元/集成测试的基础扎实，且不是“只测 happy path”。** 224 项测试覆盖日期/闰年/周末价、半开区间、停售优先、容量、状态机全矩阵、订单号原子自增、密码 scrypt、令牌篡改/过期、证件加密回环、CSP、Origin、请求体上限等；固定时钟 + 内存库 + 真实服务层，测试设计是专业的。
2. **几个高风险点确实有专项回归，而不是口号。** 会话撤销/角色即时生效/停用账号、维修库存守卫（含 `cleaning→maintenance`）、逾期退房仍占今天、UTC 16:30Z 计入上海次日、公开视图手机号掩码与员工详情证件掩码，都有可读的测试与实现对应；`test_review_fixes.py` 的存在说明团队在用回归测试修缺陷。
3. **证据的形式与可复现性在改善。** 新增的 `scripts/blackbox.sh` 把黑盒放到 18081 隔离端口 + 全新数据库，`restore.sh` 做了完整性校验、停服、恢复、健康检查，`pytest-coverage.txt`/`frontend-tests.txt` 保留了原始输出；这些做法比“只给结论”更可信，值得保留并扩展到性能、E2E、可访问性。

## 12. 发布标准对照（摘要）

| 发布条件 | 现状 | 判定 |
|---|---|---|
| R-01 一键启动/停止/健康 | `ops-backup-restore.txt` 有 stop 1.03s/start 1.12s/health ok；不是冷启动 | 部分 |
| R-02 7 条 E2E ×3 | 26 张截图，无重复记录、无 7 条完整覆盖 | 不通过 |
| R-03 FR/AC 有实现与测试证据 | FR 覆盖 3/20，部分 16，缺失 1；P0-1 未修 | 不通过 |
| R-04 NFR 有测量数据且达标 | NFR-01 矛盾且 p95 412ms；NFR-10 缺失；LCP/CPU/Safari 无 | 不通过 |
| R-05 单元/接口/黑盒通过、覆盖率达标 | 224/33 通过；覆盖率 92.39/78.85；8080 黑盒 48/49 | 部分（黑盒失败） |
| R-06 50 并发 1 成功、对账 0 | 服务层 1 轮通过；无 HTTP/10 轮/对账输出 | 部分 |
| R-07 无 P0/P1 | P0-1、P1-1～P1-8 存在 | 不通过 |
| R-08 文档齐全且数字一致 | 缺 TEST-REPORT；种子 cleaning 数量与 PRD 不一致；截图/手册有偏差 | 部分 |
| R-09 架构/代码/测试三轮评审 | 已有架构/详设评审，测试评审即本报告；无最终闭环记录 | 部分 |
| R-10 备份恢复演练 | 37 单备份/恢复/健康通过；权限/7 份保留/事件审计一致性未证 | 部分 |

## 13. 附录：实际命令与结果

### 13.1 后端测试与覆盖率

```text
$ cd apps/server && ../../.venv/bin/python -m pytest -o addopts='' -q
........................................................................ [ 32%]
........................................................................ [ 64%]
........................................................................ [ 96%]
........                                                                 [100%]
224 passed, 1 warning in 12.41s

$ cd apps/server && ../../.venv/bin/python -m pytest --cov=app --cov-report=term-missing -q
TOTAL  2010  153  558  118  89%
行 92.39%（1857/2010）；分支 78.85%（440/558）
```

说明：`pytest -q` 默认 `addopts=-q` 不打印汇总；我用 `-o addopts=''` 取得 `224 passed`。覆盖率输出与 `docs/04-testing/evidence/pytest-coverage.txt` 一致（该文件记录 12.65s）。

### 13.2 前端测试

```text
$ pnpm --filter @hotel/web test
 ✓ src/lib/status.test.ts (5 tests)
 ✓ src/lib/format.test.ts (4 tests)
 ✓ src/lib/dates.test.ts (8 tests)
 ✓ src/lib/validation.test.ts (16 tests)
 Test Files  4 passed (4)
      Tests  33 passed (33)
   Duration  435ms
```

### 13.3 静态检查

```text
$ cd apps/server && ../../.venv/bin/ruff check app tests
All checks passed!
$ cd apps/server && ../../.venv/bin/mypy app
Success: no issues found in 33 source files
```

### 13.4 黑盒（真实 8080）

```text
$ .venv/bin/python scripts/blackbox.py http://127.0.0.1:8080
...
PASS  无到店 200
FAIL  散客入住 201  409 {'error': {'code': 'ROOM_UNAVAILABLE', 'message': '当前没有足够的可用房间'}, 'requestId': 'req_49fc32893649484082fa3274'}
结果：48/49 通过，1 失败
```

失败不是脚本异常，是业务返回 409；当时真实 8080 上栖木 `availableRooms=4`，物理状态为 `cleaning=7 + occupied=3`，`available=0`。

### 13.5 黑盒（隔离全新库，18084）

```text
$ 手动启动临时服务（18084，临时 DATA_DIR，SEED_DEMO=true）
$ .venv/bin/python scripts/blackbox.py http://127.0.0.1:18084
结果：50/50 通过，0 失败
```

与归档 `docs/04-testing/evidence/blackbox.txt` 的 18081、50/50 结果一致。说明隔离新库主流程通过，但不能覆盖累积状态/待清洁房场景。

### 13.6 受控复现（P0）

```text
$ cd apps/server && ../../.venv/bin/python - <<'PY' ... PY
availability: {'available': True, 'availableRooms': 10, 'reason': None}
create order: 201 YJ20261214000001 confirmed
idempotent replay: 201 Idempotent-Replay= None same= True
check-in with cleaning room: 409 ROOM_UNAVAILABLE
```

场景：栖木 10 间全部 `cleaning`，查询今天 1 晚；结果仍显示可订 10 间、下单 201、入住 409。同键重放也复现 201/无重放头。

### 13.7 性能证据

```text
perf-ab-availability-50c.txt:
  Port 18080; Concurrency 50; 20000 requests; 13.973s; p95 53ms; Failed 0; 1431 rps

perf-20261214-134844.json:
  baseUrl 8080; 31372 requests; 200=258; 429=15785; 502=234; status0=15095; errorRate=0.4886; p95=62.84ms

perf-20261214-135338.json:
  baseUrl 18080; 12816 requests; 30.05s; p95=412.35ms; p99=768.78ms; errorRate=0; RSS=82.6MB; db=4096
```

### 13.8 资源与前端体积

```text
$ du -sh data
2.4M data
$ sqlite3 data/hotel.db 'PRAGMA integrity_check; PRAGMA journal_mode;'
ok
wal
$ 现场 gzip 统计
全部 JS 219.3KB；入口+同步 vendor 165.6KB
```

### 13.9 日志与健康

```text
GET /api/health -> 200 {"status":"ok","db":"ok",...}
GET /api/health/live -> 200
GET /api/health/ready -> 200
GET /api/metrics -> 401（无 token）；带 token -> 200
logs/server.log -> 6.4MB；JSON 字段 ts/level/msg/requestId/staffId/logger/method/route/status/durationMs
已知手机号/证件号/密码 grep -> 0 命中
无 RotatingFileHandler/TimedRotatingFileHandler
```

### 13.10 证据时点

```text
screenshots: 02/15/17/24/26 mtime 13:55；16 mtime 13:58
evidence: blackbox.txt/frontend-tests.txt/ops-backup-restore.txt/pytest-coverage.txt mtime 13:57–13:59
git: fatal: your current branch 'master' does not have any commits yet
```

## 14. 复审建议

1. 先修 P0-1，并补“待清洁房/今日可分配房”回归；修完后在真实 8080 上重跑黑盒，必须 50/50。
2. 修 P1-1 幂等，补 200/`Idempotent-Replay`/409 `DUPLICATE_REQUEST` 用例。
3. 冻结证据：记录 `git` 提交（当前无提交，需先提交）、数据库快照、服务启动时间、证据文件哈希；把 TEST-REPORT 建起来。
4. 重新做一次：真实 HTTP 50 并发 10 轮、30 秒性能（限流策略写清）、LCP/CPU/RSS 10 分钟、Safari/375/768/1280、键盘与对比度、日志 PII/轮转、备份 7 份 0600 + 恢复后事件审计一致。
5. 上述完成后，若 P0/P1 清零且证据可复核，可复审为 **CONDITIONAL**；当前状态不建议给 PASS。

---

**最终结论：FAIL。** 现有测试证明了“很多功能在正常路径下能跑通”，但没有证明“库存与可分配房一致”“幂等契约正确”“性能达标”“E2E/可访问性/日志/备份完整”。其中 P0-1 已在真实 8080 与受控测试中复现，必须修复并补测后才能进入验收。

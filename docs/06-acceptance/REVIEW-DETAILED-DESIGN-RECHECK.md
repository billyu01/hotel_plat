# 屿居酒店管理系统 · 详细设计复核报告（RECHECK）

> 复核对象：`docs/03-design/DETAILED-DESIGN.md`（v1.1）及 `docs/06-acceptance/REVIEW-DETAILED-DESIGN.md` 中 4 个 P0、14 个 P1 的关闭情况  
> 复核日期：2026-12-14 13:59 CST  
> 复核方式：实际阅读 `apps/server/app` 源码与 `apps/server/tests` 测试，运行 pytest（TestClient，不启动 8080 服务），交叉核对 PRD/SRS/API-CONTRACT/TEST-PLAN/TEST-REPORT 与前端代码。未修改任何代码或其它文档；本文件是唯一新增产物。  
> 原评审报告：[REVIEW-DETAILED-DESIGN.md](./REVIEW-DETAILED-DESIGN.md)

---

## 0. 复核结论

### 0.1 结论：PASS（详细设计评审通过，可进入验收）

- **4 个 P0 全部关闭**：入住率分母、维修房库存守卫、会话撤销、日期边界均有实现、文档和有效测试三方证据。
- **原 14 个 P1 全部关闭或降级为 P2 文档同步项**：P1-01~05、P1-07、P1-08、P1-13、P1-14 逐项验证通过；P1-06 性能实测 p95 53ms；P1-11 文件权限、P1-12 日报分母已落实；P1-09 路由与 P1-10 对比度在功能上已达标，只剩设计文档未同步，降为 P2。
- **无剩余 P0、无剩余 P1**；剩余 **7 项 P2**，均为测试精确度、文档口径或历史时间格式问题，不阻断进入验收。
- **后端测试**：`224 passed, 1 warning in 10.92s`；其中 `tests/test_review_fixes.py` 的 30 项评审回归全部通过。
- **性能**：ApacheBench 50 并发 20,000 请求 0 失败，p95 53ms、p99 72ms，满足 NFR-01；证据见 `docs/04-testing/evidence/perf-ab-availability-50c.txt` 第 51 行。
- **未启动 8080 服务**：本次只运行 pytest 的 TestClient 与静态命令，未启动 Uvicorn、未占用 8080。

### 0.2 数量汇总

| 级别 | 原报告数量 | 本次关闭 | 剩余 |
|---|---:|---:|---:|
| P0 阻断 | 4 | 4 | 0 |
| P1 严重 | 14 | 14（其中 2 项降为 P2 文档残留） | 0 |
| P2 一般 | 14 | 部分 | 7 项（含新增） |

**判定：可以判定“详细设计评审通过”，可以进入验收阶段。**

---

## 1. P0 逐项关闭证据

### P0-01 入住率分母统一为 29 / 27.6% —— 关闭

| 证据类型 | 内容 |
|---|---|
| 需求文档 | PRD 第 461 行“占用 8、可售 29（30 间减 1 间维修）”，第 463 行“入住率 27.6%（8÷29）”；PRD 第 993 行 AC-20 索引改为 27.6%；SRS 第 441~442 行“维修 1 时应为 8/29=27.6%”；TEST-PLAN 第 213 行 TC-DASH-03 断言 `sellableRooms=29`、`rate≈0.276` |
| 接口契约 | API-CONTRACT 第 185 行看板示例 `occupiedRooms: 8, sellableRooms: 29, rate: 0.276`；第 198 行“可售房 = 非维修房” |
| 实现 | `apps/server/app/services/dashboard.py:161-164`：`sellableRooms` 取 `COUNT(*) WHERE status <> 'maintenance'`，`rate = occupied / sellable`；`apps/server/app/services/reports.py:48` 与 `:110-111`：日报 `sellable` 同样排除维修房，逐日与合计都返回 `sellableRooms` |
| 测试 | `apps/server/tests/test_review_fixes.py:231` `test_dashboard_and_report_denominator_excludes_maintenance`：把云屿 1 间改维修后，断言看板 `sellableRooms==29`、日报 `totals.sellableRooms==29` 且每一天都是 29 |
| 结果 | 文档、契约、实现、测试一致，AC-20 可执行。**关闭。** |

### P0-02 维修房库存守卫 —— 关闭

| 证据类型 | 内容 |
|---|---|
| 实现 | `apps/server/app/services/rooms.py:104-126` `_maintenance_conflict`：对 `[今天, 今天+365]` 每一晚计算 `sold` 与 `sellable_after = sellable_rooms - 1`；`sold > sellable_after` 时返回冲突详情（`date`、`sold`、`sellableAfter`）。`rooms.py:144` 整个变更在 `db.transaction()` 内；`rooms.py:159-164` 仅在 `available/cleaning → maintenance` 时执行守卫；`rooms.py:165-168` 更新状态与审计 |
| 测试 | `apps/server/tests/test_review_fixes.py:108` `test_maintenance_guard_rejects_when_future_sold_out`：栖木/听涛场景中先卖满 8 间，再改 1 间维修，断言 409 `INVALID_STATE`、`details[0].date=="2026-12-20"`、`sold==8`、`sellableAfter==7`，房间仍为 `available`；`:128` `test_cleaning_to_maintenance_also_guarded` 覆盖 `cleaning→maintenance`；`:142` `test_maintenance_allowed_when_inventory_sufficient` 覆盖库存足够时允许改维修 |
| 结果 | 409 且状态不变，守卫在事务内，测试有效。**关闭。** |

### P0-03 会话撤销与每次请求读库角色 —— 关闭

| 证据类型 | 内容 |
|---|---|
| 数据模型 | `apps/server/app/schema.sql:15-24` 新增 `staff_sessions(jti PRIMARY KEY, staff_id, role, issued_at, expires_at, revoked_at, user_agent)` 与 `idx_staff_sessions_staff` |
| 实现 | `apps/server/app/services/auth.py:66-101` 登录签发 jti 并写入会话行；`:104-109` `revoke_session` 写 `revoked_at`；`:112-117` `session_is_active` 校验未撤销且未过期；`apps/server/app/dependencies.py:101-126` `require_staff` 每次请求校验签名、jti 会话、`get_active_staff` 并从数据库读取当前 role；`apps/server/app/routers/auth.py:58-76` 登出时撤销当前 jti 并清 Cookie |
| 测试 | `tests/test_review_fixes.py:57` `test_logout_revokes_old_cookie`：登录后保存旧 Cookie，登出后用旧 Cookie 访问 `/api/auth/me` 返回 401，数据库 `revoked_at` 非空；`:69` `test_token_without_session_row_rejected` 无会话行的合法签名令牌返回 401；`:77` `test_role_change_takes_effect_immediately` 数据库改角色后旧 Cookie 权限立即变化；`:84` `test_disabled_staff_session_rejected` 停用员工后 401 |
| 结果 | 旧 Cookie 401、角色即时生效、停用即时生效；无状态令牌改为“签名 + 会话行”双校验。**关闭。** |

### P0-04 日期边界：取消、无到店、逾期退房 —— 关闭

| 证据类型 | 内容 |
|---|---|
| 状态规则 | `apps/server/app/order_state.py:56-57` `staff_cancel_allowed` 要求 `status=="confirmed"` 且 `today < check_in`；`:68-69` `no_show_allowed` 要求 `today == check_in`；`:64-65` `check_out_allowed` 要求 `status=="checked_in"` 且 `today >= check_in`，因此允许逾期退房 |
| 实现 | `services/staff_orders.py:279-303` 退房只校验 `today >= check_in`，不因超过 `check_out` 拒绝；`:365-407` 无到店统一走 `no_show_allowed`；`:410-454` 员工取消统一走 `staff_cancel_allowed`；`services/catalog.py:112-139` 对 `checked_in` 且 `check_out <= today` 的订单使用 `effective_check_out = today+1`，即逾期在住仍占今天，退房后不再计入 |
| 文档 | PRD 第 210 行、第 526 行、第 546 行、第 933 行；API-CONTRACT 第 228 行（允许逾期退房）、第 334 行（逾期在住视为占今天）；DETAILED-DESIGN 第 141 行、第 227 行；TEST-PLAN 第 170~171 行 TC-STAY-13/14 |
| 测试 | `tests/test_review_fixes.py:158` `test_overdue_check_in_occupies_today_and_checkout_releases`：12-11 入住、12-13 离店，12-14 查询今天可售为 9（逾期占今天），退房后恢复 10；`:207` `test_no_show_only_on_check_in_day`：当天可登记、未来日期 409；`:219` `test_staff_cancel_on_arrival_day_rejected`：入住日当天取消 409 |
| 结果 | 三个边界均有代码、文档、测试，逾期占用今天在可订库存中生效。**关闭。** |

> 观察项（P2，不阻断）：日报/趋势的 `roomsSold` 仍按订单原始 `[check_in, check_out)` 统计，不把逾期在住间夜计入今天的 `roomsSold`；看板 `occupancy` 用房间 `occupied` 数，因此两者在逾期场景会出现口径差异。PRD 日报定义本身按订单快照，未要求统计逾期；若后续要求日报反映实际占用，需要另定口径。见第 3 节 P2-05。

---

## 2. P1 逐项关闭证据

### P1-01 AC-35 可复算 —— 关闭（测试精确度留 P2）

| 证据 | 内容 |
|---|---|
| 文档 | PRD 第 667~669 行给出逐房型明细：栖木 8×68800=550400、听涛 5×78800=394000、云屿 3×128800=386400、庭院 2×108800=217600；合计 1,548,400，18/29=62.1%；PRD 第 1010 行 AC 索引同步；SRS 第 698 行同步 |
| 实现 | `services/reports.py:52-66` 按订单 `nightly_prices` 逐夜 × `room_count` 累加；`:109-110` 返回 `roomRevenueCents` 与 `roomsSold` |
| 测试 | `tests/test_api_staff.py:473` `test_daily_report_shape_and_totals` 验证逐日与合计、`roomsSold` 和 `roomRevenueCents>0`；但**没有**精确断言 AC-35 的 `1,548,400`，见 P2-01 |
| 结论 | 数字可复算、公式正确；精确自动化断言缺失列入 P2。**关闭。** |

### P1-02 日报到店/离店按订单日期 —— 关闭

- `services/reports.py:68-89`：`arrivals_by_day` 按 `orders.check_in` 分组，`departures_by_day` 按 `orders.check_out` 分组，状态限定为 `confirmed/checked_in/checked_out` 与 `checked_in/checked_out`；`:112-113` 写入逐日结果。
- API-CONTRACT 第 273 行已改为“arrivals 按 check_in、departures 按 check_out，cancellations/noShows 按事件日期”。
- `tests/test_review_fixes.py:401` `test_report_arrivals_follow_check_in_date`：12-14 到店订单在当天日报 `arrivals==1`、`departures==0`。**关闭。**

### P1-03 缺价回退默认价 —— 关闭

- `apps/server/app/pricing.py:39-58`：`default_price` 处理周末价；`quote_stay` 对 `rate_rows` 缺键使用 `default_price(base_price_cents, night)`，不再抛 500。
- `apps/server/app/availability.py:37` 调用 `quote_stay`；`tests/test_review_fixes.py:411` `test_missing_rate_falls_back_without_error`：删除 2026-12-18 的价格行后查询仍 200，逐夜价回退为 79100。**关闭。**

### P1-04 事件类型统一为 `order_created`/`order_cancelled` —— 关闭（枚举断言留 P2）

- `apps/server/app/services/audit.py:11-23` 的 `ORDER_EVENT_TYPES` 只包含 `order_created`、`order_cancelled`、`checked_in`、`checked_out`、`no_show`、`room_assigned`、`payment_recorded`、`note`；`record_order_event` 对非枚举值抛 `ValueError`。
- `services/orders.py:310-311` 创建订单写 `order_created`；`services/staff_orders.py:441` 员工取消写 `order_cancelled`；PRD 第 676~677 行、SRS 第 719 行、API-CONTRACT 第 328 行已统一。
- `tests/test_review_fixes.py:285` `test_seed_event_types_are_exhaustive` 验证种子事件类型是 `ORDER_EVENT_TYPES` 子集；没有逐类型/接口时间线的穷举断言，见 P2-07。**关闭。**

### P1-05 姓名全名、手机号脱敏 —— 关闭

- `services/orders.py:149-153`：员工视图 `phone` 明文、`email` 明文、`idNoMasked` 脱敏；公开视图 `phone=None`、`email=None`、`idType=None`、`idNoMasked=None`，姓名始终使用 `guest_name` 全名。
- API-CONTRACT 第 309 行脱敏表已将姓名改为“全名（宾客凭手机号验证后可见；员工列表/详情也可见）”。
- `tests/test_review_fixes.py:425` `test_names_are_not_masked`：员工详情与宾客查单都返回“欧阳娜娜”全名。**关闭。**

### P1-06 单连接 p95 性能 —— 关闭

- 实测证据：`docs/04-testing/evidence/perf-ab-availability-50c.txt` 第 51 行 `95% 53`；`docs/04-testing/TEST-REPORT.md` 第 17 行与第 129 行记录 20,000 请求、0 失败、RPS 1,369、p95 53ms、p99 72ms，满足 ≤150ms。
- 结论：原评审担心的“单连接串行读 p95 边缘”没有发生，当前容量下达标。**关闭。**

### P1-07 部分唯一索引防一房两单 —— 关闭

- `apps/server/app/schema.sql:116`：`CREATE UNIQUE INDEX uq_order_rooms_active ON order_rooms(room_id) WHERE released_at IS NULL`。
- `services/staff_orders.py:220-230`：先条件更新房间 `available→occupied`（`rowcount==1`），再插入 `order_rooms`；退房时 `:318-323` 置 `released_at`。
- `tests/test_review_fixes.py:250` `test_active_order_room_unique_index`：两条订单先后插入同一房间的 active `order_rooms`，第二次抛 `sqlite3.IntegrityError`。**关闭。**

### P1-08 UTC 时间戳与本地日统计 —— 关闭（DDL 默认值留 P2）

- `apps/server/app/dates.py:110-136`：`parse_timestamp` 同时兼容 ISO 8601 与 SQLite `datetime('now')` 空格格式；`to_local_date` 统一转 Asia/Shanghai 日期；`iso_now` 输出带 `Z` 的毫秒 ISO。
- `tests/test_review_fixes.py:347` `test_utc_boundary_counts_next_local_day`：UTC 2026-12-14T16:30Z（上海 12-15 00:30）的下单/取消/支付只计入 12-15 日报，12-14 为 0；`:380` `test_timestamps_are_iso_utc_with_z` 验证 `createdAt`、`checkedInAt`、支付和事件时间均以 `Z` 结尾。**关闭。**
- 残留：`schema.sql` 中 `staff_users/rooms/room_rates/orders/order_events/audit_logs` 的默认值仍是 `datetime('now')`；新业务写入显式 ISO，但 `record_audit` 仍走默认值，审计表内部时间格式不统一。见 P2-06。

### P1-09 预定页路由 —— 功能关闭，文档残留降为 P2

- `apps/web/src/App.tsx:57-79`：主路由为 `/book/:roomTypeId`，同时提供 `/booking`、`/booking/:roomTypeId` 的 `LegacyBookingRedirect` 重定向到 `/book/...`，成功页 `/booking/success/:orderNo` 保持可用；旧链接不死链。
- 但 PRD A-10 第 96 行、PRD 页面表第 135 行仍写 `/booking`，UI-DESIGN-SYSTEM 第 94 行写 `/book/:roomTypeId`；文档未统一，见 P2-03。**功能关闭，文档 P2。**

### P1-10 对比度令牌 —— 功能关闭，设计规范未同步降为 P2

- `apps/web/src/index.css:16-22` 新增正文/状态专用深色令牌：`--color-subtle #6a665e`、`--color-brass-text #7a5c33`、`--color-warning-text #845615`、`--color-bluegray-text #4f6472`。
- 复算对比度：`brass-text/paper 5.82:1`、`subtle/paper 5.39:1`、`warning-text/paper 5.96:1`、`bluegray-text/paper 5.83:1`，正文均 ≥4.5；`text-brass` 主要保留给图标/装饰，`text-muted/70` 仅用于占位符/禁用态。
- 但 UI-DESIGN-SYSTEM 第 20~34 行仍只列旧令牌，没有 `subtle/brass-text/warning-text`，见 P2-04。**功能关闭，文档 P2。**

### P1-11 数据库与备份权限 —— 关闭

- `apps/server/app/db.py:25-31`：创建父目录 `mode=0o700`，创建数据库后 `chmod 0o600`。
- `tests/test_review_fixes.py:314` `test_database_file_and_directory_permissions`：临时库父目录权限 0700、数据库文件 0600。**关闭。**
- 备份脚本权限另行由 `scripts/backup.sh` 处理，测试报告 `ops-backup-restore.txt` 有恢复记录；本项核心“数据库/目录权限”已达标。

### P1-12 日报 `sellableRooms` 字段 —— 关闭

- `services/reports.py:111` 每日返回 `sellableRooms`，`:130` 合计返回 `sellableRooms`；`apps/server/app/schemas.py` 与 `packages/contract` 的 `DailyReportDay`/`DailyReportResponse` 已包含该字段；API-CONTRACT 第 272 行、第 327 行明确“逐日与合计都含 `sellableRooms`，入住率分母不得写死 30”。
- `tests/test_review_fixes.py:231` 验证看板与日报在 1 间维修时 `sellableRooms==29`。**关闭。**

### P1-13 幂等永久唯一 —— 核心关闭，文档 409 分支降为 P2

- PRD 第 321 行、SRS 第 139 行、BR 第 187 行已改为“永久唯一，不设 24 小时过期”；`schema.sql:88` `idempotency_key TEXT UNIQUE`；`services/orders.py:249-255` 先查同键订单，`:260-264` 事务内再查一次，`:335-340` 捕获唯一冲突后返回已有订单。
- `tests/test_api_public.py:201` `test_create_order_idempotency`、`tests/test_concurrency.py:90` `test_same_idempotency_key_twenty_threads_one_order` 覆盖同键与 20 并发。
- 残留：PRD 第 346 行、SRS 第 141/291 行、BR 第 187 行、API-CONTRACT 第 47 行仍保留“原请求尚未完成返回 409 `DUPLICATE_REQUEST`”；单连接 + RLock 下该分支实际不可达，代码也没有该分支。见 P2-02。**核心关闭，文档 P2。**

### P1-14 `isCustomized` 语义 —— 关闭

- `services/rates.py:70-77` 读取 `updated_by`，`:85-96` 令 `isCustomized = updated_by is not None`；种子 `seed.py:227-235` 写 `updated_by=NULL`，店长改价 `rates.py:139-147` 写当前员工 id。
- `tests/test_review_fixes.py:292` `test_seed_rate_rows_are_not_customized`：种子行 2026-12-18 价格 79100、`isCustomized=False`；PUT 改价 72800 后变为 `True`。**关闭。**

---

## 3. 剩余 P2 清单（不阻断验收）

| 编号 | 位置 | 问题 | 影响 | 建议 |
|---|---|---|---|---|
| P2-01 | `tests/test_api_staff.py:473` 与 AC-35 | 日报测试只验证“逐日/合计 > 0”，没有精确断言 AC-35 的 `1,548,400` 与 18 间夜分布 | 文档可复算，但自动化证据链不完整；后续改价/改公式时可能悄悄回归 | 新增 `test_report_ac35_exact`：按 8/5/3/2 间夜构造订单，断言 `roomsSold==18`、`roomRevenueCents==1548400`、`occupancyRate==0.621` |
| P2-02 | PRD:346、SRS:141/291、BR:187、API-CONTRACT:47 | 仍写“原请求尚未完成返回 409 `DUPLICATE_REQUEST`”，代码没有该分支；单连接 RLock 下也不可达 | 契约与实现不完全一致，测试若照文档构造会失败 | 删除该 409 分支与错误码，或实现 `idempotency_records(state)` 支持 in-progress；推荐删除并注明“单进程串行化，不存在未完成并发” |
| P2-03 | PRD:96/135 vs UI-DESIGN-SYSTEM:94 vs `App.tsx:57-79` | PRD 仍写 `/booking`，UI 规范写 `/book/:roomTypeId`；前端已用旧地址重定向兼容 | 页面清单与实现路径不一致，文档读者会误判 | 统一文档：主路径写 `/book/:roomTypeId`，旧 `/booking` 标注“兼容重定向”；同步 A-10、页面表、AC-08 |
| P2-04 | UI-DESIGN-SYSTEM:20-34 vs `apps/web/src/index.css:16-22` | 设计规范未列新增的 `subtle/brass-text/warning-text/bluegray-text` 文字令牌；仍把 `muted/brass` 列在令牌表里，未说明“仅装饰/占位” | 后续开发按旧规范可能继续用低对比度 `text-muted` 做正文；当前代码实际用的是新令牌 | 把 4 个文字令牌补进规范，标注用途与对比度；`text-muted/70` 仅保留给占位符或禁用态 |
| P2-05 | `services/reports.py:52-66`、`services/dashboard.py:68-82` | 日报/趋势 `roomsSold` 只按订单原始 `[check_in, check_out)` 统计，逾期在住间夜不计入今天；可订库存却按 `effectiveCheckOut=today+1` 占今天 | 逾期场景下“库存占用”和“日报售出间夜”口径不同；若产品要求日报反映实占，会少算 | 在 PRD 明确日报是否统计逾期在住；若统计，`roomsSold` 与 `revenue` 需使用 `effective_check_out`，并补 AC-44 的报表断言 |
| P2-06 | `schema.sql:11/52/61/89/90/125/139/153` | 多张表 `created_at` 默认仍是 `datetime('now')` 空格 UTC；`record_audit` 未显式传时间，审计表会写空格格式；业务事件/订单/支付已显式 ISO | API 不暴露审计时间时无直接影响；一旦导出审计或做时间比较，会与 ISO 混用 | 把 DDL 默认改为 `strftime('%Y-%m-%dT%H:%M:%fZ','now')`，或 `record_audit` 统一传 `iso_now`；加一条“审计时间带 Z”的测试 |
| P2-07 | `tests/test_review_fixes.py:285` | `test_seed_event_types_are_exhaustive` 只断言种子事件类型是 `ORDER_EVENT_TYPES` 子集，没有逐类型创建/时间线断言 | 事件命名回归时只能发现种子覆盖到的部分 | 增加参数化测试覆盖 8 种 `ORDER_EVENT_TYPES`，并断言订单详情 `timeline[].type` 与接口返回一致 |

**剩余问题总数：7 项 P2，0 项 P0，0 项 P1。**

---

## 4. 测试与核查命令

### 4.1 后端全量 pytest

```bash
$ cd apps/server
$ ../../.venv/bin/python -m pytest -o addopts="" --disable-warnings
...
tests/test_review_fixes.py ..............................                [ 91%]
tests/test_security.py ...........                                       [ 96%]
tests/test_seed.py .....                                                 [ 98%]
tests/test_static.py ...                                                 [100%]

======================= 224 passed, 1 warning in 10.92s ========================
```

- 结果：**224 passed，0 failed，1 warning**（Starlette TestClient 的 httpx 弃用提示，不影响功能）。
- 未启动 8080：本次只使用 TestClient 与 pytest，不启动 Uvicorn。
- 原 `TEST-REPORT.md` 第 11 行同样记录 `224 passed`；覆盖率 89%（该报告第 11 行），本次未重复生成覆盖率。

### 4.2 评审回归专项

`tests/test_review_fixes.py` 共 30 项，覆盖：

```text
test_logout_revokes_old_cookie
test_token_without_session_row_rejected
test_role_change_takes_effect_immediately
test_disabled_staff_session_rejected
test_maintenance_guard_rejects_when_future_sold_out
test_cleaning_to_maintenance_also_guarded
test_maintenance_allowed_when_inventory_sufficient
test_overdue_check_in_occupies_today_and_checkout_releases
test_no_show_only_on_check_in_day
test_staff_cancel_on_arrival_day_rejected
test_dashboard_and_report_denominator_excludes_maintenance
test_active_order_room_unique_index
test_seed_event_types_are_exhaustive
test_seed_rate_rows_are_not_customized
test_database_file_and_directory_permissions
test_health_live_and_ready
test_login_input_length_limits
test_utc_boundary_counts_next_local_day
test_timestamps_are_iso_utc_with_z
test_report_arrivals_follow_check_in_date
test_missing_rate_falls_back_without_error
test_names_are_not_masked
test_event_payload_is_json_serializable
test_health_degrades_when_database_closed
test_secure_cookie_when_configured
test_dashboard_arrivals_expected_includes_checked_in_and_same_day_checkout
test_rate_calendar_allows_past_view_with_default_price
test_rate_limit_disabled_in_development
test_rate_limit_cannot_be_disabled_in_production
test_csp_contains_required_directives
```

### 4.3 性能与前端证据（引用既有报告，未重复运行）

- 可订查询 50 并发 20,000 请求：p95 **53ms**、p99 72ms、0 失败，见 `docs/04-testing/evidence/perf-ab-availability-50c.txt:51` 与 `TEST-REPORT.md:17`、`:129`。
- 前端 Vitest 33 passed、类型检查与构建通过，见 `TEST-REPORT.md` 第 13 行与 `frontend-tests.txt`；本次复核未重新执行前端测试，只静态核对路由与设计令牌。
- 前端路由：`App.tsx:57-79` 已提供 `/booking` 旧地址重定向。

### 4.4 复核限制

- 未启动真实 Uvicorn/8080，未做新的浏览器 E2E、Lighthouse、并发黑盒；性能与 E2E 结论引用 `TEST-REPORT.md` 及证据文件，不是本次新测。
- 未修改任何代码、配置或其它文档；本报告只新增一个文件。
- 文档仍在并行维护，行号以 2026-12-14 13:59 快照为准；若后续改动，以章节标题和引用文字定位。

---

## 5. 最终判定

| 项目 | 结论 |
|---|---|
| 4 个 P0 | 全部关闭 |
| 原 14 个 P1 | 全部关闭（P1-09/P1-10 仅剩文档同步，降为 P2） |
| 剩余问题 | 7 项 P2，无 P0/P1 |
| 后端测试 | 224 passed，0 failed |
| 性能 | p95 53ms，满足 ≤150ms |
| 详细设计评审 | **PASS** |
| 是否可进入验收 | **可以**；P2 作为已知文档/测试精确度项登记，在验收报告中说明 |

**结论：详细设计评审通过，可进入验收。** 7 项 P2 不构成阻断，建议在验收前顺手修 P2-01（AC-35 精确断言）、P2-02（删除不可达的 409 分支）、P2-03/P2-04（文档同步），其余可列入验收后的维护项。

---

## 6. 签署

| 项目 | 内容 |
|---|---|
| 复核结论 | PASS |
| P0 关闭 | 4 / 4 |
| P1 关闭 | 14 / 14 |
| 剩余 P2 | 7 |
| 复核人 | 独立高级系统架构师 / 技术评审 |
| 日期 | 2026-12-14 |

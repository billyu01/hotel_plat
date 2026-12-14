# 屿居酒店管理系统 · 测试阻断项修复复评

> 复评对象：`docs/04-testing/TEST-PLAN.md`（已改为“已执行”）、`docs/04-testing/TEST-REPORT.md`（新增）、`docs/04-testing/evidence/**`（新增性能/LCP/备份证据）、`apps/server/tests/**`（新增库存与幂等用例）、当前 `http://127.0.0.1:8080`。
> 复评时间：2026-12-14 14:11–14:20（Asia/Shanghai）。
> 范围：只复评上次报告中的 P0/P1 阻断项及其直接证据；不修改代码、测试、其它文档、`.env`。本文件是唯一新增文件。

## 0. 复评结论

### 0.1 总判定：仍有验收阻断，不能给 PASS；建议 CONDITIONAL

上次报告的两个核心功能阻断已经真实关闭：

- **P0-1 库存与可分配房不一致**：已修复。全 cleaning 时 `available=false / availableRooms=0 / reason=SOLD_OUT`，下单返回 409；恢复 3 间 `available` 后返回 `available=true / availableRooms=3` 且可下单；未来日期不受影响（仍为 10 间可售）。我在受控测试和真实 8080 黑盒上都复验通过。
- **P1-1 幂等重放**：已修复。首次 201，重放 200 且带 `Idempotent-Replay: true`，订单号相同；同一幂等键 20 并发只产生 1 单（1 个非重放、19 个重放）。测试不再把 201 当重放期望。

但**不能因此给 PASS**。剩余问题不再是这两个功能缺陷，而是仍然存在的 P1 级验收缺口：

1. **FR-20/NFR-10 可访问性仍没有可执行测试**：38 个前端测试仍只覆盖 `lib` 纯函数；没有组件/页面测试；没有键盘全流程、焦点可见、对比度、减少动效、`alt`/`aria-describedby`、44×44 触控目标、768px、Safari。E2E-12 只有“首个可聚焦元素有 2px 焦点环”的文字描述，没有截图或脚本。
2. **FR-18.7 日志轮转仍未实现**：`grep RotatingFileHandler/TimedRotatingFileHandler` 仍无结果；`logs/server.log` 已 6.2MB；没有自动 PII 日志测试，只有一次人工 grep。
3. **NFR-04 的 10 分钟资源采样仍缺证据**：`docs/04-testing/evidence/resource-sample.json` 不存在；`logs/resource.log` 为 0 字节；TEST-REPORT 里的“空闲 RSS 34.1MB / CPU 0.2%”注明是 **5 秒采样**，不满足 NFR-04 的 10 分钟采样要求。
4. **NFR-03 并发仍只是服务层、1 轮**：50 线程测试共享同一个 `Database` + `RLock`，不是 Uvicorn/HTTP/文件型 WAL；没有 10 轮。能证明条件更新逻辑，但不能完整证明真实 Web 并发。
5. **M-01/E2E 仍没有“每条旅程 3 次”的记录**：TEST-REPORT 记录了 12 条旅程各一次；27 张截图是单次画面；没有逐条执行命令、时间、重复 3 次与失败重跑记录。
6. **NFR-09 仍缺 Safari 与 768px**：新增了 375px（27 号）和修正后的 390px（25 号），但仍没有 768px 矩阵、Safari 抽查、横向滚动检查记录。
7. **精确 AC 数字仍未按示例断言**：AC-08 的 158200（测试仍是 137600）、AC-20 的 27.6%/560000（测试未精确断言）、AC-35 的 18/29/62.1%/1548400（测试只断 `>0`）、AC-27 的 `-41800`、AC-33 的旧单 158200/新单 266400 仍没有对应用例。
8. **TEST-REPORT 的分支覆盖率数字错误**：报告写 **83.33%**，实际 `coverage.py` 输出为 **79.08%**（446/564；94 个 partial branch）。83.33 是 `(564−94)/564` 的算法，把 partial branch 当成已覆盖。79.08% 仍高于 75% 门槛，所以不是功能阻断，但报告数字必须修正。
9. **TEST-PLAN 仍留有旧数字**：第 317 行仍写“行 92.39%、分支 78.85%”，与本次实测 92.46%/79.08% 不一致；状态已改“已执行”，但这一行未同步。
10. **黑盒脚本存在“静默跳过”**：真实 8080 本次输出 **49/49**，比归档的 50/50 少一条“无到店 200”；原因是无到店订单创建失败时脚本直接 `if no:` 跳过，不判失败。脚本仍可能用更少的断言报告“全部通过”。

### 0.2 覆盖数量（本次更新）

- **FR-01～FR-20**：覆盖 4、部分 15、缺失 1（共 20）。
  - 新升级：**FR-04 创建预定**从“部分”升为“覆盖”（P0/P1 已修，关键路径有回归；仅 AC-08 示例数字与 HTTP 并发仍有 P2 缺口）。
  - 仍缺失：FR-20 响应式与可访问性。
- **NFR-01～NFR-11**：覆盖 2、部分 8、缺失 1（共 11）。
  - 新升级：**NFR-02** 从“部分”升为“覆盖”（LCP 1.47s、JS gzip 219.4KB，均达标）。
  - 仍缺失：NFR-10 可访问性。
- **合计：覆盖 6、部分 23、缺失 2（共 31）。** 相比上次 4/25/2，有 2 项从“部分”升为“覆盖”；但 23 项仍为部分，2 项缺失，不足以给 PASS。

## 1. 关闭项与复验证据

### 1.1 P0-1 库存与可分配房一致性（关闭）

**实现变更**

- `apps/server/app/availability.py` 的 `assess_stay` 新增 `cleaning_rooms` 与 `today`：仅当某一夜等于今天时，从该夜可售量中扣除 cleaning 房，再与订单占用取逐夜最小值。
- `apps/server/app/services/catalog.py` 新增 `cleaning_rooms()`，并把它传入 `evaluate_room_type` 与 `get_availability`。
- 未来夜仍按“cleaning 计入未来可售”处理；今天才扣减，符合 BR-10/BR-36。

**我重跑的受控结果**

```text
all cleaning today:            available=False  availableRooms=0  reason=SOLD_OUT
create today while all cleaning: HTTP 409 SOLD_OUT
future date all cleaning:      available=True   availableRooms=10 reason=None
3 available restored today:    available=True   availableRooms=3  reason=None
create with 3 available:       HTTP 201 confirmed
```

**新增测试**

- `apps/server/tests/test_availability.py`：`test_cleaning_rooms_block_today_only`、`test_cleaning_rooms_do_not_block_future_dates`、`test_cleaning_rooms_partially_reduce_today`、`test_cleaning_rooms_today_is_bottleneck_for_multi_night`。
- `apps/server/tests/test_api_public.py`：`test_availability_today_excludes_cleaning_rooms`（全 cleaning → false/0/409；恢复 3 间 → true/3；未来 → true/10）、`test_availability_cleaning_does_not_change_dashboard_denominator`（cleaning 不改变看板可售分母）。

**真实 8080 黑盒**

```text
结果：49/49 通过，0 失败
[5] 办理入住与退房：创建当日订单 201、存在可分配房间、入住 200、押金流水、重复入住 409、退房 200、房间待清洁
[6] 员工取消、无到店、散客入住：员工取消 200、散客入住 201、散客来源 walk_in
```

上次的散客入住 409 已不再出现。**但**本次 49/49 比归档 50/50 少一条“无到店 200”，见 4.1 的静默跳过问题；这不是库存修复的失败，而是黑盒脚本的断言缺口。

### 1.2 P1-1 幂等重放（关闭）

**实现变更**

- `apps/server/app/services/orders.py` 增加 `CreateOrderResult(order, replayed)`；查重时返回 `replayed=True`。
- `apps/server/app/routers/public.py` 在 `replayed=True` 时把响应改为 **200**，并设置 `Idempotent-Replay: true`；首次仍为 201。

**新增测试**

- `apps/server/tests/test_api_public.py::test_create_order_idempotency_replay`：首次 201 且无重放头；第二/第三次 200 且 `Idempotent-Replay: true`；三次订单号相同；订单表只有 1 条。
- `apps/server/tests/test_concurrency.py::test_same_idempotency_key_twenty_threads_one_order`：20 并发全部成功返回，1 个 `replayed=False`、19 个 `replayed=True`，订单号唯一，订单表 1 条。

**我重跑的受控结果**

```text
create with 3 available: 201
replay status/header/same: 200 true True
orders count: 1
```

**剩余小缺口（不列为本次阻断）**：`DUPLICATE_REQUEST` 仍只在 `app/errors.py` 定义，没有路径使用；契约里的“原请求未完成时 409”仍没有实现/测试。当前单进程锁会把并发请求串行化后返回重放 200，这在单机部署下可接受，但与 API-CONTRACT 的罕见 409 分支不一致，建议后续补一条并明确取舍。

### 1.3 P1-2 性能（可用性查询关闭；普通接口部分关闭）

**新的 ApacheBench 证据** `docs/04-testing/evidence/perf-ab-availability-50c-30s.txt`：

```text
Port 18080；Concurrency 50；Time taken 30.001s；Complete 36224；Failed 0
p95 78ms；p99 129ms；RPS 1207.43
```

- 这次是真正的 30 秒、50 并发、0 失败；相对上次 13.97 秒的 ab 和 48.86% 错误的 JSON，可信度明显提高。
- TEST-REPORT 说明压测实例使用 `APP_ENV=development + RATE_LIMIT_DISABLED=true`，测完停止并清理；这个说明必要，否则 50 并发 30 秒会被 300 次/分钟限流打成 429。
- **普通接口 p95**：我用隔离实例、20 并发、15 秒补测 `/api/room-types`：31,630 请求、0 失败、p95 **11ms**、p99 18ms，达标；但仓库没有归档这次 30 秒原始输出，TEST-REPORT 的“<5ms”也没有原始文件。建议补一份 20 并发 30 秒的普通接口 ab 输出。
- **LCP**：`lcp-4g.json` 三次 1472/1468/1500ms，中位数 1.47s，≤2.5s；但文件只有 `runs/note`，没有 URL、浏览器版本、构建版本、命令；可信度中等。
- **JS gzip**：当前 dist 实测全部 JS 219.5KB，入口+同步 vendor 137.2KB；≤300KB，达标。`bundle-size.txt` 与 `frontend-build.txt` 的入口文件名不同（`index-BYxR0M-r.js` vs `index-DwbZCv3u.js`），说明证据来自不同构建；当前 dist 的实测值仍达标，但证据与构建的对应关系需要固定。

### 1.4 TEST-REPORT / TEST-PLAN（部分关闭）

- `docs/04-testing/TEST-REPORT.md` 已存在，包含执行摘要、分层结果、E2E 12 条旅程、非功能、缺陷修复 D-01～D-16、已知限制、证据索引。
- `TEST-PLAN.md` 状态已改为“已执行（结果见 TEST-REPORT.md）”，白盒检查点路径已改为 Python 文件，`availability.py` 已加入“当天 cleaning 排除”。
- 我重跑后端 **232 passed**、前端 **38 passed**，与 TEST-REPORT 的数字一致；`pytest` 12.69 秒的记录也与我重跑的 11.81 秒同量级。

**但仍有两个文档准确性问题**：

1. TEST-REPORT 的分支覆盖率 **83.33% 是错误口径**；实际 79.08%（见 3.2）。
2. TEST-PLAN 第 317 行仍写“行 92.39%、分支 78.85%”，没有同步到 92.46%/79.08%。

### 1.5 备份权限（关闭）

- `scripts/backup.sh` 现在把 `data/` 和 `data/backups/` 设为 700，对输出文件 `chmod 600`，并清理 `-wal/-shm`；历史备份也统一 `chmod 600`。
- 当前 `data/backups/*.db` 全部为 `-rw-------`。上次报告指出的 0644 第一份备份已经修正。
- 仍有 P2：只看到 3 份备份，没有“连续 8 次只保留 7 份”的实测；代码有 `tail -n +8` 保留逻辑，但没有运行证据。

## 2. 剩余真实缺口（不是已修复项）

### P1（影响验收结论）

| # | 缺口 | 证据/现状 | 影响 | 建议 |
|---|---|---|---|---|
| R-01 | **FR-20/NFR-10 可访问性仍缺测** | 38 个前端测试全是 `lib` 纯函数；没有组件/页面测试；没有键盘全流程、焦点截图、对比度、减少动效、`alt`/`aria`、44×44；没有 768px；没有 Safari。TEST-REPORT E2E-12 只有一句“2px 焦点环” | FR-20/NFR-09/NFR-10 不能判定；这是 P1 需求 | 用 Playwright/ego 做 375/768/1280 三宽度 + 键盘 + 对比度 + 减少动效 + 弹窗 Esc；补组件测试；Safari 抽查 |
| R-02 | **FR-18.7 日志轮转未实现** | `grep RotatingFileHandler/TimedRotatingFileHandler` 无结果；`logs/server.log` 6.2MB；无自动 PII 日志测试 | 长期运行日志无限增长；不能证明所有路径无 PII；FR-18.7 不成立 | 加按天/大小轮转、保留 7 天、0600；补下单/查单/入住/退房/500 的日志 PII 断言 |
| R-03 | **NFR-04 资源采样缺失** | `resource-sample.json` 不存在；`logs/resource.log` 0B；TEST-REPORT 的 34.1MB/0.2% 是 **5 秒采样** | 不能证明 RSS ≤200MB、空闲 CPU ≤3% 的 10 分钟均值 | 生成 10 分钟、每秒采样、5 分钟均值的 JSON；记录 CPU/RSS/DB |
| R-04 | **NFR-03 并发不是 HTTP/10 轮** | `test_concurrency.py` 共享同一 `Database` + `RLock`；只 1 轮 | 不能完整证明真实 Uvicorn + SQLite 文件 + 50 并发 10 轮稳定 | 真实 HTTP 50 并发 10 轮；核对 201/409、已售=可售、无 500/锁错误 |
| R-05 | **M-01/E2E 没有每条旅程 3 次** | TEST-REPORT 12 条各一次；27 张截图单次；无逐条命令/时间/重复记录 | M-01“7 条核心流程各 3 次”未满足 | 按 TC-E2E 逐条执行 3 次，记录结果、截图、requestId；失败重跑记录 |
| R-06 | **NFR-09 仍缺 Safari/768** | 新增 375px（27 号）、390px（25 号），仍无 768/Safari/滚动检查 | NFR-09 不能判定 | 补 768 矩阵与 Safari 抽查；记录无横向滚动 |
| R-07 | **精确 AC 数字仍未断言** | AC-08 测试仍是 137600；AC-20 测试未断 27.6%/560000；AC-35 只断 `>0`；AC-27/AC-33 无对应用例 | 价格/报表/退款口径错了也可能通过 | 按 AC Given 构造固定种子，逐字段断言金额、计数、事件、状态 |
| R-08 | **TEST-REPORT 分支覆盖率错误** | 报告 83.33%，实际 79.08%（446/564；94 partial） | 数字不可信；但 79.08 仍 ≥75，不影响门槛 | 改为 79.08%，写清覆盖率公式与 `partial` 含义 |
| R-09 | **TEST-PLAN 旧数字** | 第 317 行 92.39/78.85；状态已“已执行” | 文档自相矛盾 | 同步为 92.46/79.08，并注明分支口径 |

### P2（建议本轮或下一轮修）

| # | 缺口 | 现状 | 建议 |
|---|---|---|---|
| R-10 | 黑盒静默跳过 | 真实 8080 本次 49/49，缺“无到店 200”；`if no:` 在订单未创建时直接跳过，不判失败 | 设置前置订单创建失败即 `FAIL`；断言总检查数；输出 SKIP 原因 |
| R-11 | `DUPLICATE_REQUEST` 未实现 | `errors.py` 有定义，无调用；原请求未完成时不会 409 | 明确“单进程串行即重放 200”的取舍并写契约，或实现 409 |
| R-12 | 普通接口 30 秒原始证据缺失 | 我补测 20c/15s p95 11ms；仓库无 30s 输出 | 归档 20c/30s ab 原始输出 |
| R-13 | 备份 7 份保留未实测 | 仅 3 份；代码有保留逻辑 | 连续 8 次备份，验证只留 7 份、权限 600 |
| R-14 | 日志 PII 无自动测试 | 人工 grep 未命中；无自动断言 | 加日志 PII 测试，覆盖错误/500/员工操作 |
| R-15 | LCP 证据缺上下文 | `lcp-4g.json` 无 URL/浏览器/构建/命令 | 补字段或附采集脚本/截图 |
| R-16 | `bundle-size.txt` 与当前构建文件名不一致 | `index-BYxR0M-r.js` vs `index-DwbZCv3u.js`；总量仍达标 | 用同一构建重新采集，写入构建时间/哈希 |
| R-17 | TEST-REPORT “无 P0/P1”表述过强 | FR-20/NFR-10/日志轮转仍是 P1 需求缺口 | 改为“无已修复的 P0/P1 功能缺陷；仍有 P1 验收证据缺口” |
| R-18 | `test_walk_in_success` 仍缺总额/库存/事件 | 只断状态/来源/押金/房号 | 补 `totalCents=78800`、库存 -1、4 类事件、无房回滚 |
| R-19 | `test_check_out` 仍缺退款 | AC-27 的 `final=-41800` 没有测试 | 补退款/0 尾款/备注/总额不变 |
| R-20 | `test_no_show`/`test_staff_cancel` 仍缺库存/审计 | 只断状态/409/400 | 补库存释放、营收 0、事件/审计操作者/原因 |

## 3. 覆盖率复评

### 3.1 实测数字

```text
$ cd apps/server && ../../.venv/bin/python -m pytest -o addopts='' -q
232 passed, 1 warning in 11.81s

$ cd apps/server && ../../.venv/bin/python -m pytest --cov=app --cov-report=term-missing -q
TOTAL 2028 153 564 94 90%

行覆盖率：1875 / 2028 = 92.46%
分支覆盖率：446 / 564 = 79.08%（94 个 partial branch）
```

### 3.2 83.33% 的来源与问题

TEST-REPORT 写“分支 83.33%”，但 coverage.py 的 JSON 明确给出：

```text
covered_branches 446
num_branches 564
missing_branches 118
percent_branches_covered 79.07801418439716
```

83.33% 等于 `(564−94)/564`，即把 94 个 `partial` 分支也当成“已覆盖”；coverage.py 的 `percent_branches_covered` 不这样算。**79.08% 仍然达到 ≥75% 的门槛**，所以不是功能阻断，但 TEST-REPORT 的数字必须修正，否则验收记录不真实。

### 3.3 FR/NFR 矩阵更新

| FR | 判定 | 变化/理由 |
|---|---|---|
| FR-01 首页 | 部分 | 无页面/组件测试；截图 01/18/27 |
| FR-02 房型列表/详情 | 部分 | 02 仍只露出首张卡片；无 alt/排序/停售按钮断言 |
| FR-03 可订查询 | 覆盖 | 单元/集成完整；新增 cleaning 规则 |
| FR-04 创建预定 | **覆盖（升级）** | P0/P1 修复；AC-11 重放/并发已测；AC-08 示例数字/HTTP 并发仍有 P2 |
| FR-05 订单查询 | 部分 | 查单限流 15/min、耗时差异未测 |
| FR-06 宾客取消 | 部分 | 23:59:59/00:00:00 时刻、全状态矩阵、并发取消未测 |
| FR-07 员工登录/会话 | 覆盖 | 会话撤销/角色/停用/限流有专项 |
| FR-08 看板 | 部分 | 08 截图已修正为 27.6%/29，但自动化仍未按 AC-20 精确断言 |
| FR-09 订单检索/详情 | 部分 | 排序/越界页/负数 final/时间线顺序未测 |
| FR-10 办理入住 | 部分 | cleaning/occupied 房、两间回滚、HTTP 并发未测 |
| FR-11 办理退房 | 部分 | AC-27 退款/0 尾款/提前退房未测 |
| FR-12 未到店/员工取消 | 部分 | 库存释放、审计字段、201 字边界未测 |
| FR-13 散客入住 | 部分 | 总额/库存/事件/无房回滚未测 |
| FR-14 房态管理 | 覆盖 | 维修守卫三例 + 房态看板 |
| FR-15 价格日历/停售 | 部分 | AC-33 旧单快照/新单 266400、92 天精确边界未测 |
| FR-16 日报 | 部分 | AC-35 精确数字、逐日合计未测 |
| FR-17 审计/事件 | 部分 | 同事务回滚、无修改/删除入口、备份含事件未测 |
| FR-18 可观测 | 部分 | 日志轮转/PII/500/优雅停机缺 |
| FR-19 演示数据/部署 | 部分 | 冷启动 180s、SEED_DEMO=false、7 份保留未测 |
| FR-20 响应式/可访问 | 缺失 | 只有截图，无自动化/键盘/对比度/Safari |

| NFR | 判定 | 变化/理由 |
|---|---|---|
| NFR-01 | 部分（接近覆盖） | 可订 30s/50c p95 78ms 强；普通接口仅我 15s 补测 p95 11ms，仓库无 30s 原始输出 |
| NFR-02 | **覆盖（升级）** | LCP 1.47s（3 次）、JS gzip 219.4KB；LCP 证据缺 URL/构建上下文 |
| NFR-03 | 部分 | 服务层 1 轮，不是 HTTP/10 轮 |
| NFR-04 | 部分 | resource-sample.json 缺失，只有 5 秒采样 |
| NFR-05 | 部分 | 安全项较强；查单/取消/员工写限流、日志 PII 未测 |
| NFR-06 | 部分 | 503 degraded 有；SIGTERM/500 未测 |
| NFR-07 | 部分 | 指标/日志有；业务计数、日志轮转未测 |
| NFR-08 | 部分 | WAL/备份恢复有；7 份保留、损坏备份拒绝未测 |
| NFR-09 | 部分 | 375/390 有；768/Safari 无 |
| NFR-10 | 缺失 | 无可访问性测试 |
| NFR-11 | 覆盖 | 行 92.46%、分支 79.08%（报告误写 83.33%），均 ≥门槛；TS strict/mypy/ruff 通过 |

**数量：FR 4/15/1；NFR 2/8/1；合计 6/23/2。** 相比上次 4/25/2，FR-04 与 NFR-02 升级，但整体仍未达到“全部关键 FR/NFR 可支撑 PASS”的程度。

## 4. 证据核验更新

| 证据 | 本次数值/文件 | 可信度 | 核验结论 |
|---|---|---|---|
| pytest | 232 passed，11.81s（我重跑） | 强 | 与 `pytest-coverage.txt` 的 232 passed 一致 |
| 覆盖率 | 行 92.46%、分支 79.08%（446/564） | 强 | 数字可复现；TEST-REPORT 的 83.33% 错误 |
| 前端 Vitest | 38 passed，4 文件，约 0.4s | 强 | 仍只测 `lib` 纯函数 |
| 黑盒（归档隔离库） | 50/50 | 中强 | 全新库主流程通过；但脚本有静默跳过风险 |
| 黑盒（真实 8080） | 49/49，0 失败 | 中强 | 上次的散客 409 已消失；少一条“无到店 200”（静默跳过） |
| 库存受控复验 | 全 cleaning：false/0/409；3 available：true/3/201；未来：true/10 | 强 | P0-1 关闭 |
| 幂等受控复验 | 201 → 200+`Idempotent-Replay: true`，同单，1 条 | 强 | P1-1 关闭 |
| `perf-ab-availability-50c-30s.txt` | 30.001s、50c、36,224 请求、0 失败、p95 78ms、p99 129ms、1,207 RPS | 强 | NFR-01 可用性查询达标 |
| 普通接口补测（我） | 20c/15s、31,630 请求、0 失败、p95 11ms | 中强 | 达标；仓库无 30s 原始输出 |
| `lcp-4g.json` | 1,472 / 1,468 / 1,500ms，中位数 1.47s | 中 | 达标；缺 URL/浏览器/构建/命令 |
| `frontend-build.txt` / `bundle-size.txt` | JS gzip 219.4/219.5KB；CSS 10.9KB | 中强 | 体积达标；两文件入口文件名不同，需固定同一构建 |
| `resource-sample.json` | **不存在**；`resource.log` 0B | 弱 | NFR-04 未证明；TEST-REPORT 的 34.1MB/0.2% 是 5 秒数据 |
| `ops-backup-restore.txt` | 328KB、37 单、stop 1.03s、start 1.12s、health ok | 中 | 备份恢复链路真实；7 份保留未测 |
| 备份权限 | 所有 `data/backups/*.db` 为 600 | 强 | 上次 0644 已修 |
| `setup.log` | 依赖已缓存时 7.52s；构建 1.27s | 中 | 可复现 warm 安装；不是冷启动 180s 证据 |
| 日志 | `server.log` 6.2MB；JSON 字段齐全；无已知手机号/证件号 | 中弱 | 无自动 PII 断言；无轮转 |
| 截图 | 27 张；08/25/27 已重拍/新增 | 中 | 08 已改为 8/29=27.6%、13/11 到店；25 改为 390 移动端；27 为 375px；仍无键盘/768/Safari |

## 5. 弱测试 / 假阳性（更新）

1. **`scripts/blackbox.py` 的静默跳过**：`made = make_order(...); if no:` 在订单创建失败时直接跳过检查，不 `check()`、不失败。真实 8080 本次 49/49，就是少了一条“无到店 200”。这会系统性高估通过率。
2. **`test_dashboard_shape_and_counts`**：仍只断 1 间在住、30 可售、20000 营收；AC-20 的 27.6%/560000/8 间 12 人/房态 18/8/3/1/7 趋势点没有自动断言。截图 08 虽已改为 27.6%，但截图不是测试。
3. **`test_daily_report_shape_and_totals`**：仍只断 `totals.roomsSold == 6`、营收和入住率 `>0`；AC-35 的 18/29/62.1%/1548400/到店 5/离店 3/取消 1/未到店 0 没有断言。
4. **`test_rate_validation`**：7 个非法输入仍只断 `{400,404}`，没有区分 `DATE_OUT_OF_RANGE`/`VALIDATION_ERROR`；92/93 天精确边界仍未覆盖。
5. **`test_create_order_validation`**：14 个输入仍只断状态集合与错误码集合；错误码串位、字段错误仍可能通过。
6. **`test_concurrency.py`**：仍是同一 `Database` + `RLock` 的服务层测试，不是 HTTP/多进程/文件型 WAL；只 1 轮，不满足 NFR-03 的 10 轮。
7. **`test_walk_in_success`**：仍没有断言 `totalCents=78800`、库存 -1、`order_created/room_assigned/checked_in/payment_recorded` 事件；无房回滚没有直接用例。
8. **`test_check_out_success`**：仍只断言支付 kind 顺序；AC-27 的 `final=-41800`、押金=总额时 0 尾款、总额不变均未测。
9. **`test_no_show_rules` / `test_staff_cancel_rules`**：仍只断状态/409/400；库存释放、营收 0、审计操作者/原因没有断言。
10. **前端 38 个测试**：仍全部是 `lib` 纯函数；没有组件/页面/接口/四态/可访问性；`@testing-library/react` 仍未用于页面测试。
11. **`test_availability_today_excludes_cleaning_rooms` 末尾**：`dashboard = api.get("/api/staff/dashboard"); assert 401` 只验证未登录，不是本用例核心；可删或改为登录后的口径断言。
12. **`test_create_order_idempotency_replay`**：已修正 201→200，但仍没有“原请求未完成时 409 `DUPLICATE_REQUEST`”的用例；契约的罕见分支仍未验证。

## 6. 验收建议

1. **不要现在给 PASS。** 建议状态 **CONDITIONAL**：P0-1 与 P1-1 功能阻断已关闭，但 FR-20/NFR-10、FR-18.7、NFR-04、NFR-03、NFR-09、E2E 3 次这几项仍是 P1 验收缺口。
2. 先修正 TEST-REPORT 的分支覆盖率（79.08%）与 TEST-PLAN 第 317 行旧数字；把“无 P0/P1”改为“无已修复的 P0/P1 功能缺陷；仍有 P1 验收证据缺口”。
3. 补 10 分钟资源采样 `resource-sample.json`、日志轮转 + PII 自动测试、真实 HTTP 50 并发 10 轮、普通接口 20c/30s ab、375/768/1280 键盘与对比度、Safari 抽查、E2E 每条 3 次。
4. 补 AC-08/AC-20/AC-35/AC-27/AC-33 的精确数字断言；补黑盒“创建失败即 FAIL”，禁止静默跳过。
5. 上述完成后，若 P0/P1 功能缺陷为 0 且剩余证据可复核，可复审为 **PASS**；当前仍应 **CONDITIONAL / 不放行**。

## 7. 附录：本次实际命令与结果

```text
# 后端
cd apps/server && ../../.venv/bin/python -m pytest -o addopts='' -q
232 passed, 1 warning in 11.81s

cd apps/server && ../../.venv/bin/python -m pytest --cov=app --cov-report=term-missing -q
TOTAL 2028 153 564 94 90%
行 92.46%（1875/2028）；分支 79.08%（446/564；94 partial）

# 前端
pnpm --filter @hotel/web test
38 passed (4 files)
pnpm --filter @hotel/web typecheck
tsc --noEmit 通过

# 真实 8080 黑盒
.venv/bin/python scripts/blackbox.py http://127.0.0.1:8080
49/49 通过，0 失败
（少一条“无到店 200”，脚本静默跳过）

# 库存受控复验
all cleaning today: False 0 SOLD_OUT
create today while all cleaning: 409 SOLD_OUT
future date all cleaning: True 10 None
3 available restored today: True 3 None
create with 3 available: 201 confirmed

# 幂等受控复验
create with 3 available: 201
replay status/header/same: 200 true True
orders count: 1

# 普通接口补测（隔离 18085，20c/15s）
Complete requests: 31630；Failed 0；p95 11ms；p99 18ms

# 归档性能/LCP
perf-ab-availability-50c-30s.txt：36224 请求，30.001s，0 失败，p95 78ms，p99 129ms，1207 RPS
lcp-4g.json：1472 / 1468 / 1500ms，中位数 1.47s

# 关键证据缺失/问题
docs/04-testing/evidence/resource-sample.json：不存在
logs/resource.log：0B
logs/server.log：6.2MB；无 RotatingFileHandler/TimedRotatingFileHandler
TEST-REPORT 分支覆盖率：写 83.33%，实际 79.08%
TEST-PLAN line 317：仍写 92.39%/78.85%
```

**报告路径：`docs/06-acceptance/REVIEW-TESTS-RECHECK.md`**

# 屿居酒店管理系统 · 详细设计评审报告

> 评审对象：`docs/03-design/DETAILED-DESIGN.md`（v1.1，Python/FastAPI）及其上下游需求、接口、数据模型、前端规范、架构、测试计划与工程配置  
> 评审人：独立高级系统架构师 / 技术评审（后端、前端、安全、数据一致性）  
> 评审日期：2026-12-14  
> 评审快照：2026-12-14 11:31 CST。此时 SRS 已补齐到 796 行、覆盖 FR-01~FR-20 共 61 个子需求；architecture.html 已生成到约 3480 行、包含第 1~13 章。评审开始阶段这两份文档仍在生成中，本报告以最终快照为准。  
> 方法：文档交叉核对、数字复算、静态代码/配置核查、命令抽查。未启动服务、未安装依赖、未修改任何文档或代码；本文件是唯一新增产物。  
> 行号说明：文档仍在并行修订，行号用于定位评审快照；若后续行号漂移，以章节标题和引用文字为准。

---

## 0. 评审结论

### 0.1 结论：CONDITIONAL PASS（有条件通过，暂不得无修改进入开发）

这份设计**方向正确、骨架完整、具备开工基础**：权威数字有单独事实表，PRD 的 FR/AC 矩阵、API 契约、共享 TypeScript 类型、数据模型约束、测试分层和 UI 令牌都已成形。问题不在“有没有设计”，而在**若干关键口径互相打架，且库存、退房边界、会话撤销这三处存在会直接造成脏数据或验收不通过的设计漏洞**。

因此结论不是 PASS，也不是推倒重来的 FAIL，而是：

- **可以开工的部分**：官网展示、房型列表/详情、只读可订查询、设计令牌与通用组件、种子数据框架、脚本骨架。这些在修复 P1 中的接口/字段问题后可先行。
- **P0 未关闭前不得开工的部分**：创建订单与库存扣减、房态维修变更、入住/退房/未到店/员工取消、员工会话与登出。
- **进入开发的前置条件**：按第 4 节顺序完成 P0-01~P0-04 与 P1-01~P1-05 的文档修订，并补上对应验收用例；修订完成后做一次“P0/P1 差异复核”即可，不必全量重审。

### 0.2 问题数量

| 级别 | 数量 | 含义 |
|---|---:|---|
| P0 阻断 | 4 | 不修复会导致验收无法通过、库存/历史数据错误或安全要求无法满足 |
| P1 严重 | 14 | 会导致主要功能错误、口径不一致、性能/可访问性/运维目标无法验证 |
| P2 一般 | 14 | 文档残留、版本漂移、边缘体验与工程一致性问题 |
| 合计 | 32 | — |

### 0.3 一句话判断

**架构可以落地，但不能拿现在这份文档直接开工写订单和库存。** 先把“数字自洽、边界自洽、会话可撤销、时间口径统一”四件事定死，再进入编码。

---

## 1. 问题清单

### P0 阻断（4 项）

#### P0-01 入住率分母自相矛盾：AC-20 的 8/30 与 1 间维修房冲突

- **位置**：PRD FR-08 第 446 行与 AC-20 第 456~458 行、SRS FR-08.2 第 441~442 行、API-CONTRACT §4.1 示例第 181~186 行、TEST-PLAN TC-DASH-03 第 209 行。
- **问题**：AC-20 同时给出“房态 18/8/3/1”和“占用 8、可售 30、入住率 26.7%”。房态合计 30 间，其中 1 间是维修，按 BR-10/FR-08.2 的 `sellableRooms = 30 − maintenance` 应为 29，入住率应为 `8 ÷ 29 = 27.6%`，不是 26.7%。AC-35 又使用了“可售 29”，说明作者知道分母要排除维修，但 AC-20 和 API 示例写错了。TEST-PLAN 一边写“占用 8/可售 30”，一边写“分母排除维修房”，自身也矛盾。
- **影响**：AC-20 是 P0 验收场景，按当前数字无法同时满足“房态 1 间维修”和“可售 30”；开发按公式算 27.6%，测试按 AC 期望 26.7%，会被判缺陷；后续趋势、日报分母跟着错。属于验收基线阻断项。
- **建议修改**：统一改为 `sellableRooms = 29`、`rate = 8/29 = 0.276`（展示 27.6%），或在 AC-20 中把维修房数改成 0 并删除“房态 1 间维修”的设定；API 示例、PRD、SRS、TEST-PLAN 同步。补一条“有维修房时的入住率”单测，断言分母排除 maintenance。

#### P0-02 维修房状态变更没有库存守卫，可能造成“已售 > 可售”

- **位置**：CANONICAL-FACTS §3（第 35 行“维修房不计入可售”）、PRD FR-14（第 594~597 行）与 AC-31（第 601~604 行）、API-CONTRACT §4.9（第 245~250 行）、DETAILED-DESIGN §5.5（第 230~231 行）。
- **问题**：可售房数定义为“房型房间数 − maintenance 房间数”。设计允许员工在任何时候把 `available` 或 `cleaning` 改成 `maintenance`，但没有规定：**改完后该房型未来任一晚的已售间数不得超过新的可售房数**。例如栖木 10 间，某晚已售 9 间，再把 2 间改成维修，新的可售为 8，已售 9 > 可售 8，系统进入不可履约状态。当前 AC-31 只验证“没有订单时把 305 改维修，可售从 10 变 9”，完全没有覆盖这个场景。
- **影响**：已确认订单到店后无房可排；库存不变量被破坏；如果后续查询把负数截断为 0，问题会被掩盖而不会报错；严重时构成实际超卖/无法入住。属于数据一致性阻断项。
- **建议修改**：在 `services/rooms.py` 的 `update_status` 事务内增加守卫函数 `assert_maintenance_safe(room_type_id, exclude_room_id, from_date, to_date)`：
  1. 对 `[今天, 今天+365]` 内每一晚，计算 `sold(d) = Σ(room_count of confirmed/checked_in orders covering d)`；
  2. 计算 `sellable_after(d) = 房间数 − 变更后的 maintenance 数`；
  3. 若存在 `sold(d) > sellable_after(d)`，返回 409 `INVALID_STATE`，`details` 至少包含 `date`、`sold`、`sellableAfter`；
  4. `maintenance → available` 不需要守卫；`cleaning → maintenance` 同样需要守卫。
  在 API-CONTRACT 第 1.1 节补上这个场景的错误码说明（可复用 `INVALID_STATE`，不新增错误码），并新增 AC-31b：满房附近改维修被拒绝，订单与房态不变。对账脚本增加“逐日 `sold <= sellable`”断言。

#### P0-03 登出只清 Cookie，旧令牌仍然有效，AC-18 与安全验收无法通过

- **位置**：ADR-04（第 32~34 行“无状态 HMAC 令牌……登出清 Cookie”“无法即时吊销”）、DETAILED-DESIGN §5.1（第 178~183 行）、PRD FR-07（第 416~420 行）与 AC-18（第 430 行）、API-CONTRACT §3.2（第 161~162 行）、TEST-PLAN TC-AUTH-10（第 130 行）。
- **问题**：设计采用无状态 HMAC 令牌，服务端不保存会话。登出只清浏览器 Cookie，但已经泄露或复制出去的旧 Cookie 在 12 小时内仍然能通过签名和 `exp` 校验。PRD AC-18 和 TEST-PLAN TC-AUTH-10 都要求“退出后旧 Cookie 访问 `/api/auth/me` 返回 401”，这在当前设计下**不可能实现**。ADR-04 已经承认“无法即时吊销”，但没有把这条限制写进验收标准，属于“设计知道、验收不知道”的典型冲突。
- **影响**：安全验收必然失败；共用前台电脑或令牌被窃时，登出不能真正终止访问；员工角色调整也不能即时生效（只能等 12 小时过期）。这是 NFR-05 的阻断项。
- **建议修改**：增加 `staff_sessions` 表（字段：`jti TEXT PRIMARY KEY`、`staff_id`、`issued_at`、`expires_at`、`revoked_at`、`user_agent` 可选），登录时写入，`require_staff` 每次校验 `jti` 未撤销且未过期，登出时把当前 `jti` 的 `revoked_at` 置为当前时间。如果坚持无状态，则必须把 AC-18/TC-AUTH-10 改为“登出清除 Cookie，但旧令牌在 12 小时内仍有效”，并在 PRD 风险表登记为已知限制；**不能一边写“无状态不可撤销”，一边要求旧 Cookie 返回 401**。建议选会话表，因为单机 SQLite 的写入成本可以忽略。

#### P0-04 退房、未到店、员工取消缺少“有效日期边界”，会污染库存与历史日报

- **位置**：CANONICAL-FACTS §4（第 50~52 行“员工取消无日期限制”“未到店今天 ≥ 入住日”“退房今天 ≥ 入住日”）、PRD FR-11（第 521~527 行）、FR-12（第 546~551 行）、SRS FR-11.1（第 533 行）、FR-12.1（第 565 行）、FR-12.2（第 575 行）、DETAILED-DESIGN §5.4（第 222~224 行）、API-CONTRACT §4.4~4.7（第 224~237 行）。
- **问题**：三个动作的日期条件都只有下界，没有处理“今天已经晚于入住日/离店日”的情况：
  1. **退房**：条件只有 `today >= checkIn`。如果客人过了 `checkOut` 还没退房，订单仍是 `checked_in`，但库存占用区间 `[checkIn, checkOut)` 已经结束，系统会把离店日之后的夜晚重新算作可售；房间物理上却仍被占用，新订单确认后在入住分房时才会发现“没有可用房”。API-CONTRACT 第 224 行又写成 `[checkIn, checkOut]` 闭区间，与 CANONICAL-FACTS/PRD/SRS 的 `today >= checkIn` 不一致。
  2. **未到店**：条件只有 `today >= checkIn`。一个 3 天前入住、一直 `confirmed` 的订单，今天仍可登记未到店，系统把 3 天前的间夜也“释放”，日报中这些已经发生的间夜会从“售出”变成 0，历史数据被追溯改写。
  3. **员工取消**：`confirmed` 无日期限制。客人没到店、订单已过入住日时，员工取消会把包括已过间夜在内的全部间夜释放，同样让历史日报回溯变化。
- **影响**：库存与日报出现“已经卖出的间夜被抹掉”或“房间被占用但库存可售”的脏数据；对账（M-07/AC-43）可能通过，因为两边都用同一套错误口径，但业务数字已经不可信。
- **建议修改**：在 PRD/BR 中补一张“动作 × 今天位置”的边界表，并给出唯一规则。建议采用：
  - **退房**：正常窗口 `checkIn <= today <= checkOut`；`today > checkOut` 时不允许静默退房，返回 409 `INVALID_STATE`，提示走“逾期退房”人工处理；如需支持，则必须同时延长库存占用和房间占用到实际退房日，不能只改状态。
  - **未到店**：只允许 `today == checkIn` 登记；如果确实允许 `today > checkIn`，则释放区间从 `max(today, checkIn)` 开始，已过间夜保留在日报中，并增加 `release_from` 字段或在事件 detail 中记录释放起点。
  - **员工取消**：`today < checkIn` 释放全部；`checkIn <= today < checkOut` 只释放 `[today, checkOut)`，已过间夜保留；`today >= checkOut` 不允许取消，引导走退房/逾期处理。
  - 在 API-CONTRACT 第 224 行统一退房窗口写法；在 SRS/PRD 各补一条“边界：今天晚于离店日”的验收用例；在日报查询中使用释放起点而不是简单按状态排除。

---

### P1 严重（14 项）

#### P1-01 日报营收示例缺少逐夜价格明细，按种子默认价不可复算

- **位置**：PRD §9 FR-16 AC-35（第 651~654 行）、PRD §14.1 AC-35 索引（第 992 行）、SRS §4.16 FR-16.1（第 698 行）、TEST-PLAN §5.9（日报用例）。
- **问题**：AC-35 给定“售出 18 间夜、可售 29、房费营收 516800”，但没有给出逐夜房价和间数。按种子默认价（最低 68800 分/间夜）计算，18 间夜应得 `18 × 68800 = 1,238,400` 分；516800 分对应平均 `516800 ÷ 18 = 28,711` 分/间夜，只有店长把价格改到 10000~1000000 区间的自定义价时才可能出现。AC 没有说明这是“默认价场景”还是“自定义价场景”，验收人员无法从种子数据复算。
- **影响**：这不是数学上不可能，而是**验收不可复现**：按默认种子跑会得到 1,238,400，按 516800 断言会失败；如果临时改价，又没有在用例中记录改了哪些日期、改成多少。属于测试基线不完整，会影响 R-03/R-05 的证据链。
- **建议修改**：在 AC-35 中补一张逐夜价格与间数明细，例如“68800×10 + 79100×8 = 1,320,800”，让期望值可以由输入直接算出；如果坚持 516800，则明确写“店长已将 2026-12-14 的栖木房价改为 28,711 分”或给出等价的自定义价明细。同步 PRD、SRS、TEST-PLAN、AC 索引，并注明该用例使用的是种子价还是自定义价。

#### P1-02 日报“到店/离店”计数口径冲突：订单日期还是事件日期

- **位置**：PRD FR-16 第 643~644 行“到店/离店按订单日期计数”、SRS FR-16.2 第 704~707 行、API-CONTRACT §4.12 第 268 行“arrivals/departures/cancellations/noShows 按对应事件发生日期计数”。
- **问题**：PRD 与 SRS 要求到店按 `check_in`、离店按 `check_out`；API 契约却把四个指标全部写成“按事件发生日期”。如果按事件日期，今日到店可能因为客人提前办理入住而落到昨天，今日离店可能因为实际退房时间跨日而落到次日，与“当日到店/离店”的业务含义不同。
- **影响**：看板/日报与订单列表对不上；同一数据在不同页面显示不同；验收时无法判断哪个正确。
- **建议修改**：明确写成：`arrivals` 按 `orders.check_in = 日期` 计数；`departures` 按 `orders.check_out = 日期` 计数；`cancellations`/`noShows` 按事件发生日期计数。更新 API-CONTRACT 第 268 行和 SRS FR-16.2，测试用例分别构造“提前入住、延后退房”验证。

#### P1-03 价格缺失处理冲突：回退默认价还是 500

- **位置**：API-CONTRACT §2.4 第 98 行“没有价格记录时按 basePrice + 周末规则回退”、PRD §8.1 第 177 行“缺失时按默认价回退”、SRS FR-03.2 第 229 行“某夜缺价格 → 500 INTERNAL_ERROR「价格数据缺失」”。
- **问题**：同一场景三种说法。API 和 PRD 允许回退，SRS 要求 500。种子会写满 400 天，正常情况下不会触发，但只要价格日历出现缺口（手工删行、迁移失败、范围外日期），行为就不确定。
- **影响**：开发无法决定 `pricing.quote_stay` 在缺行时返回默认价还是抛错；测试无法写稳定断言；店长改价与历史订单的边界也会受影响。
- **建议修改**：以事实表“缺失时按上述默认价回退”为准，SRS FR-03.2 改为“缺行回退默认价；仅当 `room_rates` 行存在但价格为空/越界/非法时才返回 500”。在 `pricing.py` 中明确 `rate_rows` 缺键 → `default_price`；行存在但 `price_cents ∉ [10000,1000000]` → 抛内部数据错误。补两条单测。

#### P1-04 订单事件类型枚举冲突：`created`/`cancelled` 对 `order_created`/`order_cancelled`

- **位置**：PRD FR-17 第 661 行、SRS FR-17.1 第 719 行使用 `created`、`cancelled`；`packages/contract/src/index.ts` 第 22~23 行使用 `order_created`、`order_cancelled`；DETAILED-DESIGN §5.3 第 206 行插入 `order_created`；SRS FR-13.3 第 618 行又写 `created`。
- **问题**：同一张 `order_events.type` 有两套命名。前端时间线、测试断言、种子数据、审计查询会各写各的，最终数据库里会同时出现两种值，或被 `CHECK` 约束拒绝。
- **影响**：时间线标签映射失败；测试用例按 PRD 写 `created` 但接口返回 `order_created`；审计与事件统计口径分裂。
- **建议修改**：统一采用 `order_created`/`order_cancelled`（与共享类型和 DETAILED 已有实现一致），修改 PRD FR-17、SRS FR-17.1/FR-13.3、种子数据和测试；在 DATA-MODEL 的 `order_events.type` 上增加 `CHECK` 或至少在服务层用常量白名单。补一条“事件类型穷举”测试。

#### P1-05 姓名脱敏规则冲突：API 写“姓氏 + *”，事实表禁止

- **位置**：API-CONTRACT §7 第 309 行“公开/列表视图 姓名 = 姓氏 + `*`（宾客查单本人可见全名）”；CANONICAL-FACTS §8 第 102 行明确禁止“姓氏 + *”；PRD A-08 第 94 行、BR-30 第 947 行要求本人凭手机号验证后可看全名；PRD FR-09 第 467 行员工列表字段是“姓名”，未要求掩码。
- **问题**：API 的脱敏表与权威事实表直接冲突。按 API 实现，宾客查单成功也只能看到“林*”，违反 A-08；员工订单列表也会被掩码，违反前台核对姓名的需求。
- **影响**：查单验收失败；前台在订单列表无法确认客人；与“禁止出现错误口径”清单冲突，属于评审重点。
- **建议修改**：删除“姓氏 + *”规则，改成明确的视图表：
  - 公开查单（订单号+手机号校验通过）：姓名全名、手机号 `138****8000`、邮箱不返回、证件号不返回；
  - 员工列表/详情：姓名全名、员工详情手机号明文、证件号 `1101**********1234`；
  - 公开未验证场景：不返回订单数据，而不是返回掩码姓名。
  同步 PRD A-08、BR-30、API-CONTRACT §7。

#### P1-06 单连接串行化读路径，NFR-01 的 p95 预算处于超标边缘

- **位置**：architecture.html 第 1035 行“所有数据库调用取同一把连接锁”、第 1336 行“线程池 48”、第 1678 行“50 并发最坏排队约 100–150ms，落在 p95 预算边缘”、第 2797 行“p95 预算 ≤150ms”；DETAILED-DESIGN §3 第 91 行“所有读写通过 RLock 加锁执行”；DATA-MODEL §1 第 8 行“Python 单连接 + 可重入线程锁”。
- **问题**：所有读也串行化，50 个并发可订查询在单连接上排队。架构自己估算“最坏 100–150ms”，再加上 HTTP 接入、Pydantic 校验、JSON 序列化和网络开销，p95 很容易超过 150ms。设计把“压测不达标再评估只读连接池”作为演进项，但 NFR-01 是硬验收指标，不能等压测失败后才临时改架构。
- **影响**：性能验收可能直接失败；如果为了达标临时改连接模型，会破坏“单连接 + RLock”的事务简化假设，回归风险高。
- **建议修改**：在开发前做一次 50 并发、30 秒的 spike（只读可订查询，演示数据），记录 p50/p95/p99；如果 p95 > 120ms，本期直接采用“写连接 + 只读线程本地连接池”（WAL 支持多读一写），并明确读连接不参与写事务、读到的快照允许轻微滞后。把选择结果写回 DETAILED §3 和 architecture §5.3.3，不要让“压测后再说”留在设计里。

#### P1-07 房间分配缺少数据库级唯一约束，重复入住只靠应用锁

- **位置**：DATA-MODEL §3 `order_rooms` 第 125~133 行只有 `UNIQUE(order_id, room_id)`；§4 不变量 2 第 187 行声称“同一房间同一时间只能属于一个 checked_in 订单”。
- **问题**：`UNIQUE(order_id, room_id)` 只能防止同一订单重复选同一房间，不能防止两个不同订单同时占用同一房间。当前只依赖单进程 RLock + 房间状态条件更新；一旦有脚本、备份恢复、未来多进程或代码绕过服务层，数据库不会阻止重复分配。`rooms.status='occupied'` 是另一个判据，但状态与 `order_rooms` 之间没有约束保证一致。
- **影响**：重复入住/一房两卖；数据修复困难；不变量只停留在文档。
- **建议修改**：增加部分唯一索引：`CREATE UNIQUE INDEX IF NOT EXISTS ux_order_rooms_active ON order_rooms(room_id) WHERE released_at IS NULL;`（SQLite 3.42 支持部分索引）。入住时先条件更新房间 `available → occupied`，影响行数必须为 1，再插入 `order_rooms`；退房时置 `released_at`。补 20 并发同房间入住测试，断言只有 1 条 active 记录。

#### P1-08 时间戳存储格式与“酒店本地日”统计不匹配

- **位置**：DATA-MODEL §3 所有 `created_at`/`updated_at`/`assigned_at` 默认值 `datetime('now')`（第 40、70、79、107、108、129、142、156、170 行）；API-CONTRACT §1 第 11 行要求 ISO 8601 UTC（如 `2026-12-14T03:20:00.000Z`）；DETAILED-DESIGN §5.7 第 241 行“时间戳按本地日边界过滤”；`dates.py` 第 112 行 `local_day_start_utc` 返回 UTC ISO。
- **问题**：SQLite `datetime('now')` 实际返回 `2026-12-14 03:29:46`（UTC、空格分隔、无 `T`、无 `Z`），而本地日边界是 `2026-12-13T16:00:00.000Z` 这类 ISO 字符串。直接做字符串比较时，同一天内空格 `' '` 小于 `'T'`，会导致边界附近的时间被错误包含/排除；看板的“今日新增预定/取消/未到店/支付”和日报的事件计数都会偏 8 小时。
- **影响**：每天 00:00–08:00（上海）的统计错位；验收时“今日支付 560000”可能对不上；审计时间线排序和展示格式不统一。
- **建议修改**：二选一，但必须全库统一：
  1. 所有时间戳改为整数毫秒（`INTEGER`，应用写入 `int(time.time()*1000)`），查询用毫秒区间比较；
  2. 所有时间戳用 `strftime('%Y-%m-%dT%H:%M:%fZ','now')` 存储为 ISO UTC 字符串，应用层统一用 ISO 解析/比较。
  并在 `dates.py` 增加 `local_day_range_utc(date)` 返回与存储格式一致的两个边界；看板/日报查询一律用范围条件，不用 `date(created_at) = ?`。补 23:59:59 与 00:00:00 的上海边界测试。

#### P1-09 预定页路由冲突：PRD 的 `/booking` 与 UI 的 `/book/:roomTypeId`

- **位置**：PRD §7.2 第 135 行、A-10 第 96 行、FR-04 第 310 行使用 `/booking`；UI-DESIGN-SYSTEM §4.1 第 94 行使用 `/book/:roomTypeId`；成功页 `/booking/success/:orderNo` 两者一致。
- **问题**：两个路由都自称预定页。PRD A-10 还特别写明“`/booking` 为 FR-04 的必要页面”，但 UI 规范的实际路径是 `/book/:roomTypeId`。前端按 UI 实现后，PRD 的页面清单、AC-08 的“宾客在 `/booking`”以及导航链接都会对不上。
- **影响**：E2E 用例定位失败；从房型详情跳转、成功页返回、深链接分享的路径不一致；验收无法判断哪个是规范。
- **建议修改**：选一个并全库替换。建议采用 `/booking?roomTypeId=...&checkIn=...&checkOut=...&adultCount=...&childCount=...&roomCount=...`，与 PRD A-10 和首页/列表的查询参数风格一致；同步 UI §4.1、SRS FR-04.1、页面清单、E2E 用例。若采用 `/book/:roomTypeId`，则改 PRD A-10 和所有 AC 路径。

#### P1-10 设计令牌对比度不满足自身验收标准

- **位置**：UI-DESIGN-SYSTEM §2 第 20~34 行令牌；§8 第 227 行“正文对比度 ≥4.5:1”；NFR-10 第 122 行。
- **问题**：按 WCAG 相对亮度公式复算（见附录），若这些颜色用于文字或焦点环，多项不达标：
  - `--color-brass #b08d57` 对 `--color-paper #fbf8f2`：**2.92:1**，低于非文字组件 3:1 和正文 4.5:1；
  - `--color-muted #8a857b` 对 paper：**3.46:1**，低于正文 4.5:1；
  - `--color-clay #c4704f` 对 paper：**3.43:1**，低于 4.5:1；
  - `--color-warning #a97622` 对 paper：**3.74:1**，低于 4.5:1；
  - `--color-moss #5f7264` 对 paper：4.86:1，达标。
  规范没有说明哪些令牌只做背景/装饰、哪些做文字，开发很可能直接把 brass 当链接色、把 muted 当说明文字，验收时大面积不达标。
- **影响**：AC-39/NFR-10 失败；焦点环不可见；低视力用户体验受损。
- **建议修改**：明确“文字令牌”和“装饰令牌”两组：文字用 `--color-ink`/`--color-moss`/加深后的 muted；brass 只用于 ≥3:1 的图形元素（并适当加深到 3:1 以上）；clay/warning 做浅底 + 深色文字，不直接做小字号文字。补一张“令牌 × 用途 × 对比度”表，前端验收用 axe 或脚本逐项检查。

#### P1-11 数据库、备份、数据目录的 0600/0700 权限没有落实

- **位置**：PRD FR-19 第 706 行“备份权限 0600”；SRS §2.4 第 68 行、FR-19.2 第 770 行；architecture.html 第 1655 行 `${DATA_DIR}/logs/ 0700/0600`；`scripts/backup.sh`、`scripts/setup.sh`、`scripts/start.sh` 均无 `umask` 或 `chmod`。
- **问题**：`sqlite3 .backup` 生成的文件按进程 umask 创建，通常是 0644；`data/` 由 `mkdir -p` 创建，通常是 0755；数据库文件也没有显式 `chmod 600`。这与“数据库/备份 0600、数据目录 0700”的要求不符，本机其他用户可以读取客人手机号、证件密文和审计记录。
- **影响**：NFR-05 隐私要求不达标；安全评审会被指出；备份文件复制到别处也会带着宽松权限。
- **建议修改**：在 `scripts/lib.sh` 的入口加 `umask 077`；`setup.sh`/`start.sh` 创建 `data`、`logs`、`data/backups` 后 `chmod 700`；`backup.sh` 生成后 `chmod 600` 并校验；数据库首次创建后 `chmod 600`。补验收命令：`stat -f '%Lp' data/hotel.db data/backups/*.db` 应为 600，目录为 700。

#### P1-12 日报响应缺少 `sellableRooms`，页面无法显示验收要求的分母

- **位置**：PRD AC-35 第 654 行要求显示“可售 29”；UI §5.11 第 192 行 KPI 含入住率；API-CONTRACT §4.12 第 265~269 行只列 `roomsSold`、`roomRevenueCents`、`occupancyRate` 等；`packages/contract/src/index.ts` 的 `DailyReportDay` 同样没有 `sellableRooms`。
- **问题**：前端要显示“售出/可售”与“按当前可售房口径”，但接口只返回比率，不返回分母；前端无法从其他接口可靠推导历史日期的可售房数（维修状态是当前值，不是历史值）。
- **影响**：日报页面要么显示不出“可售 29”，要么前端硬编码 30 或在客户端猜；AC-35 的展示断言无法通过。
- **建议修改**：在 `DailyReportDay` 增加 `sellableRooms`（当日按当前房态计算的非维修房数）和可选 `maintenanceRooms`；在 `totals` 增加 `sellableRoomNights`，并明确 `totals.occupancyRate = ΣroomsSold ÷ ΣsellableRoomNights`，不是每日比率的简单平均。同步 API-CONTRACT、类型和 UI。

#### P1-13 幂等键的“24 小时有效”与“永久唯一索引”冲突，“原请求未完成返回 409”无法实现

- **位置**：SRS §3.6 第 138~142 行“有效期 24 小时”“原请求尚未完成返回 409 DUPLICATE_REQUEST”；DATA-MODEL 第 106 行 `idempotency_key TEXT UNIQUE`（永久唯一）；DETAILED-DESIGN §5.3 第 197、211 行“先查、再插、冲突回滚后查已有订单”；PRD AC-11 第 346 行。
- **问题**：唯一索引永久生效，24 小时后同键仍会命中旧订单，所谓“有效期 24 小时”没有实现；单连接 + RLock 会让第二个同键请求排队，等第一个事务结束后直接看到已提交订单，因此“原请求尚未完成 → 409”这个分支在单进程架构下几乎不可达。设计与验收对同一行为的描述不一致。
- **影响**：幂等测试（TC-ORDER-13、TC-CONC-03）期望不稳定；24 小时后复用键的行为无法预测；如果未来多进程，唯一索引会直接抛冲突而不是返回原订单。
- **建议修改**：二选一：
  1. 简化：取消“24 小时”表述，明确“同键永久返回第一次订单”，并删除 `DUPLICATE_REQUEST` 分支（或仅在显式检测到同键不同请求体时返回 409）；
  2. 完整实现：新增 `idempotency_records(key, request_hash, state, order_no, created_at, expires_at)`，登录/下单时先占位 `in_progress`，完成写 `completed`；同键不同 `request_hash` 返回 409，过期记录定期清理。单进程下仍可用内存集合标记 in-progress。
  同步 PRD AC-11、SRS §3.6、TEST-PLAN。

#### P1-14 `isCustomized` 语义被 400 天种子数据破坏

- **位置**：DATA-MODEL §6 第 261 行“今天起 400 天，逐日写入 `room_rates`”；API-CONTRACT §4.10 第 254 行“无自定义记录时返回默认价，`isCustomized=false`”；SRS FR-15.1 第 665 行“`isCustomized=false` 表示无 `room_rates` 记录”。
- **问题**：种子每天都写入 `room_rates`，因此所有日期都有记录，`isCustomized` 永远为 true。界面无法区分“种子默认价/周末价/节假日价”和“店长手工改价”，审计也无法只展示手工变更；这与“无自定义记录时 false”的定义矛盾。
- **影响**：价格日历的“默认/自定义”标识失真；店长改价审计与原值摘要难以核对；AC-33 中“原值摘要”可能把种子价当成自定义价。
- **建议修改**：给 `room_rates` 增加 `source TEXT NOT NULL DEFAULT 'seed' CHECK (source IN ('seed','manual'))`，种子写 `seed`，店长改价写 `manual`；`isCustomized = (source='manual')`。或者不写默认价行，只在节假日/店长改价时写行，但这会让 400 天价格覆盖依赖回退逻辑。建议前者，改动小且语义清楚。

---

### P2 一般（14 项）

#### P2-01 `CAPACITY_EXCEEDED` 的 HTTP 语义在 200/400 之间摇摆

- **位置**：API-CONTRACT §2.4 第 95~97 行（可订查询返回 200，逐项 `reason=CAPACITY_EXCEEDED`）；SRS FR-03.3 第 239 行；PRD AC-06 第 303 行（提交越界返回 `CAPACITY_EXCEEDED`）；TEST-PLAN TC-AVAIL-09 第 74 行“200 中 available=false 或 400 由端点统一；以契约实现为准，测试记录实际”。
- **问题**：同一个错误码在“可订查询”里是 200 响应中的逐项原因，在“创建订单”里是 400。测试用例又允许两种结果，等于没有断言。
- **影响**：前端要根据端点分别处理；测试无法稳定复现；验收记录可能出现“实际结果与期望不一致但被解释为允许”。
- **建议修改**：明确：`GET /api/availability` 永远 200，容量不足只体现在 `available=false` + `reason=CAPACITY_EXCEEDED`；`POST /api/orders` 与 `/api/staff/walk-in` 在容量不足时返回 400 `CAPACITY_EXCEEDED`。删除 TEST-PLAN 的“或 400”，改为按端点分别断言。

#### P2-02 运行时版本文档与实际检查不一致

- **位置**：PRD FR-19 第 702 行/NFR-11 第 1055 行要求 Python 3.12；`apps/server/requirements.txt` 第 2 行写“Python 3.11+”；`apps/server/pyproject.toml` 第 5 行 `requires-python = ">=3.11"`、第 31 行 `python_version = "3.11"`；`scripts/lib.sh` 第 19~23 行只检查 minor ≥ 11；README 第 9 行写 Python 3.11+；DEPLOYMENT §2 写 3.11+（开发验证 3.12）。Node 方面 architecture C-05 第 443 行写“Node.js ≥24”，`package.json` 第 9 行是 `>=20.19.0`，`scripts/lib.sh` 第 32~36 行只检查 major ≥ 20。
- **问题**：一台 Python 3.11 机器可以通过脚本检查并启动，但 PRD 要求 3.12；Node 20.0 也能通过 major 检查，但 package.json 要 20.19。版本口径没有单一来源。
- **影响**：部署验收的环境声明与实际门槛不一致；在 3.11 上使用 3.12 语法/库行为可能出问题；Node 小版本不足时构建失败但脚本不报明确原因。
- **建议修改**：以 PRD 的 Python 3.12、Node 20.19+ 为准，统一 requirements 注释、pyproject、README、DEPLOYMENT、lib.sh；`require_python` 检查 `major==3 and minor>=12`，`require_node` 解析 `20.19` 或使用 `node -p` 比较完整版本。若确实要兼容 3.11，则改 PRD 和 NFR-11，不要两套口径。

#### P2-03 请求体上限三处不一致：256KB 对 1MB

- **位置**：DETAILED-DESIGN §6 第 254 行“请求体上限 256KB”；SRS §3.1 第 79 行“JSON 请求体 ≤1MB，超过 413”；architecture.html 第 1732、2636、3067 行均写 1MB；TEST-PLAN TC-ORDER-14 第 98 行“>256KB 期望 413/400”。
- **问题**：同一个安全限制三个数字/两个期望状态。
- **影响**：中间件实现和测试断言不一致；超限时可能返回 413 也可能返回 400，验收标准模糊。
- **建议修改**：统一为 1MB（与 SRS/架构一致），DETAILED 改 256KB 为 1MB；超限固定返回 413 `VALIDATION_ERROR` 或专门的 `PAYLOAD_TOO_LARGE`（需在契约补错误码），测试只断言一个状态码。

#### P2-04 日志位置与轮转策略不一致

- **位置**：PRD FR-18 第 688 行“按天/大小滚动，保留最近 7 天”；architecture.html 第 1652 行 `${DATA_DIR}/logs/`“按大小轮转，保留 3 份”、第 3011 行“由启动脚本重定向到 data/logs/server.log”；`scripts/lib.sh` 第 10 行 `LOG_FILE="$ROOT/logs/server.log"`；DEPLOYMENT §7.3 第 143 行“位置：logs/server.log”。
- **问题**：日志到底在 `data/logs` 还是仓库根 `logs/`、保留 3 份还是 7 天，三份文档三种说法。`start.sh` 只做 stdout 重定向，没有轮转逻辑；如果应用 logging 也写文件，会出现双写。
- **影响**：运维按文档找不到日志；长期运行日志无限增长；备份/清理脚本漏掉日志目录。
- **建议修改**：确定一个位置（建议 `DATA_DIR/logs/server.log`，符合“运行数据外置”），由应用内的 `RotatingFileHandler` 负责轮转，保留 7 份或 7 天；`start.sh` 只重定向 stderr 或不再重定向；同步 PRD/架构/部署/脚本。补“日志轮转后仍可写”的运维用例。

#### P2-05 SRS 版本与上位文档引用过期

- **位置**：SRS 头部第 3~4 行“文档版本 v1.0”“上位依据 PRD v1.0”；PRD 当前是 v1.1（第 3 行），且 PRD 已按 CANONICAL-FACTS 修订。SRS 状态写“定稿”，但评审发现多处 P0/P1。
- **问题**：版本号没有跟随 PRD 升级，读者无法判断 SRS 是否包含 v1.1 的口径修订；状态“定稿”与实际待修问题不符。
- **影响**：文档追溯失真；后续变更不知道以哪版为准。
- **建议修改**：SRS 升到 v1.1，头部改为“上位依据 PRD v1.1、CANONICAL-FACTS v1.0”，增加修订记录，状态改为“待修订/评审中”，本报告关闭 P0 后再改“定稿”。

#### P2-06 “已入住”标签仍散落在多份文档

- **位置**：PRODUCT-BRIEF §5.3 第 62 行“订单变「已入住」”；API-CONTRACT §2.7 第 150 行“已入住/已退房/已取消/无到店”；DATA-MODEL §6 第 264、271 行“已入住”；UI-DESIGN-SYSTEM §5.6 第 154 行“已入住显示徽章”；TEST-PLAN 第 113、169 行用例名。
- **问题**：CANONICAL-FACTS §4 第 43 行和 §8 第 101 行明确要求 `checked_in` 统一显示“在住”，文档中不写“已入住”。这些残留会让前端文案、测试断言和产品基线继续传播错误标签。
- **影响**：违反权威事实表的禁止口径；验收时状态文案不统一。
- **建议修改**：全库替换为“在住”；如果是描述动作，用“已办理入住”而不是状态标签。PRODUCT-BRIEF 是冻结文档，需按第 9 节变更流程记录本次文字修订。

#### P2-07 测试计划的白盒检查点仍是 Node/TypeScript 路径，且引用了不存在的脚本

- **位置**：TEST-PLAN §7 第 302~307 行 `domain/date.ts`、`domain/pricing.ts`、`domain/availability.ts`、`domain/order-state.ts`、`lib/auth.ts`、`lib/pii.ts`；§3 第 42 行 `node scripts/blackbox.mjs`；第 44 行 `scripts/concurrency.sh`；第 46 行 `scripts/perf.sh`；第 275 行 `node scripts/...`。
- **问题**：后端已切换为 Python，白盒检查点却还写 TypeScript 文件；`scripts/blackbox.mjs`、`scripts/concurrency.sh` 在评审快照中不存在（`scripts/perf.sh` 已出现，但内容未核对）。测试计划无法按现有工程结构执行。
- **影响**：测试人员找不到被测文件；白盒覆盖率、黑盒、并发、性能四类测试无法落地；R-05/R-06 证据链断裂。
- **建议修改**：改成 Python 路径（`apps/server/app/dates.py`、`pricing.py`、`availability.py`、`order_state.py`、`security.py` 及 `tests/test_*.py`）；把脚本清单改成实际存在的文件，或明确“待创建”的负责人和验收命令；E2E 的 `data-testid` 与 UI 规范第 9 节对齐。

#### P2-08 价格日历的节假日无法从接口识别

- **位置**：UI-DESIGN-SYSTEM §5.10 第 186 行“周末、节假日（服务端返回 isWeekend）用底色区分”；`packages/contract/src/index.ts` 的 `RateCell` 只有 `isWeekend`；DATA-MODEL §6 第 261 行种子对节假日按基准 +30% 写价。
- **问题**：种子把节假日价格写成普通 `room_rates` 行，接口没有 `isHoliday`/`holidayName`，前端无法区分“周末”“节假日”“店长自定义”，只能都按 `isCustomized` 显示。UI 括号里的“服务端返回 isWeekend”也明显是笔误（节假日不等于周末）。
- **影响**：价格日历的节假日标识做不出来；店长无法快速核对节假日价格；UI 验收缺一项。
- **建议修改**：在 `RateCell` 增加 `isHoliday: boolean` 和可选 `holidayName`（种子维护节假日表或在 seed 中写入标记），API-CONTRACT §4.10 补字段；或者删除 UI 的节假日底色要求，明确本期只区分周末/自定义。

#### P2-09 创建订单成功响应声称返回 `payments`，新订单不应有支付流水

- **位置**：API-CONTRACT §2.5 第 133 行“`payments` 返回（演示支付记录，如无则为空数组）”；PRD FR-04 第 323 行“成功 201 `{order}`；公开视图 `phone=null`、`phoneMasked` 有值”；`OrderDetail` 类型包含 `payments`。
- **问题**：新建订单是到店支付，尚未收押金，`payments` 应为空数组；“演示支付记录”这个说法会让实现者误以为要伪造支付流水。成功页若渲染支付记录，会出现无来源的金额。
- **影响**：成功页金额明细可能多出不存在流水；支付/营收口径混乱；演示数据与真实下单混淆。
- **建议修改**：删除“演示支付记录”表述，明确新建订单 `payments=[]`；公开视图不返回支付明细（或只返回空数组）；支付记录只在入住/退房后出现。补一条“新订单 payments 为空”的集成测试。

#### P2-10 健康检查没有区分“存活”和“就绪”

- **位置**：NFR-06 第 118 行“健康检查可区分存活/就绪”；PRD FR-18 第 682 行只有 `/api/health`；API-CONTRACT §2.1 第 65~66 行只有 200 `ok`/503 `degraded`；SRS FR-18.1 第 738 行同。
- **问题**：只有一个端点和一个 `status`，无法同时表达“进程活着但数据库不可用”和“进程本身挂了”。运维无法据此区分重启进程还是等待数据库恢复。
- **影响**：NFR-06 验收缺一项；监控告警策略无法设计。
- **建议修改**：增加 `/api/health/live`（只检查进程，恒 200）与 `/api/health/ready`（检查数据库，200/503），保留 `/api/health` 作为聚合别名；或明确 `/api/health` 200=ready、503=degraded，另用进程存活探针（systemd/脚本）表达 liveness，并在 PRD 写清。推荐前一种，改动小。

#### P2-11 令牌中的角色不会随数据库角色变更而失效，密码长度也没有上限

- **位置**：DETAILED-DESIGN §5.1 第 179 行令牌载荷含 `role`；第 182 行 `require_staff` 只“查库确认 active”，没有重新读取 role；ADR-04 第 34 行承认停用需重启/版本号。
- **问题**：员工从 `manager` 降为 `front_desk` 后，旧令牌里的 `role=manager` 仍可用满 12 小时，权限没有即时收回；`staff_users.active` 会在每次请求检查，说明“停用需重启”已经过时，但角色问题仍在。另外登录密码没有最大长度限制，超长密码进入 scrypt 会造成 CPU 消耗。
- **影响**：权限回收不及时；登录接口可能被超长密码拖慢。
- **建议修改**：`require_staff` 从数据库读取当前 `role`，或令牌加 `session_version` 并在角色变更时递增；密码校验前限制 `len(password) <= 128`，超长直接 400 `VALIDATION_ERROR`。补“角色变更后旧令牌权限立即变化”的测试。

#### P2-12 成功页把手机号放进 `sessionStorage`，与 PII 要求冲突

- **位置**：DETAILED-DESIGN §9 第 286 行“成功页订单号 + sessionStorage 手机号用于刷新后查单”；SRS FR-04.6 第 313 行“不得在 URL/标题/日志写完整手机号”；API-CONTRACT §7 第 309 行手机号脱敏。
- **问题**：`sessionStorage` 可被同源脚本读取，XSS 一旦发生就能拿到完整手机号；这比“只存在内存”更持久，也超出“页面展示脱敏”的要求。
- **影响**：XSS 场景下 PII 泄露；与 NFR-05 的 PII 保护目标不符。
- **建议修改**：成功页刷新后不要依赖本地保存的手机号；改为提示“请凭订单号与手机号查询”，或由服务端签发一次性查询令牌（短时效、HttpOnly Cookie）；至少不要把完整手机号写入 `sessionStorage`/`localStorage`。同步 SRS FR-04.6。

#### P2-13 运维脚本的依赖与前置检查不完整

- **位置**：`scripts/backup.sh` 第 9 行 `command -v sqlite3`；PRD DEP-03 第 1091 行“标准库 sqlite3”；`scripts/start.sh` 第 6~21 行只检查 Python/venv、`.env`、`main.py` 与前端产物，没有 `require_pnpm`，也没有在启动前检查端口；`scripts/lib.sh` 的 `is_running` 只 `kill -0`，不校验命令行；DATA-MODEL §6 第 275 行“仅当 staff_users 为空时执行种子”。
- **问题**：`setup.sh` 不安装 `sqlite3` 命令行，干净机器上 `backup.sh` 可能直接失败；`pnpm` 缺失时 `start.sh` 的构建会报模糊错误；端口被占用时要等 60 秒健康检查超时才失败；PID 被复用可能误杀别的进程；种子只看员工表，半初始化数据库不会补房型/价格。
- **影响**：一键部署/备份验收不稳定；故障排查成本高；部分初始化的数据库状态不一致。
- **建议修改**：备份改用 Python 标准库 `sqlite3.Connection.backup()`，不依赖命令行；`start.sh` 先 `require_pnpm`、用 `lsof -iTCP:$PORT -sTCP:LISTEN` 检查端口；PID 文件同时记录启动命令行或启动时间，`stop.sh` 校验后再 kill；种子增加“逐表检查缺失并补齐”的幂等逻辑，或明确只允许空库启动。

#### P2-14 文档残留：迁移路径、CSP、ADR 指标名不一致

- **位置**：
  - DATA-MODEL §7 第 280 行 `apps/server/src/db/migrations/`，但 DETAILED 的目录是 `apps/server/app/`（`schema.sql` 在 app 下），工程里没有 `apps/server/src/db/` 这一层；
  - architecture.html 第 2652 行 CSP 为 `style-src 'self'`，DETAILED §6 第 260 行是 `style-src 'self' 'unsafe-inline'`；
  - architecture.html §9.1 FR-16 映射写“间夜、入住率、营收、ADR、取消/未到店”，但 PRD/术语表没有把 ADR 列入本期必填指标（术语表写“本期不作为必填指标”）；
  - UI-DESIGN-SYSTEM §5.11 第 191 行“日期区间选择（默认最近 7 天）+ 导出？本期不做导出，只展示”保留了问号式待定。
- **问题**：迁移脚本会放错目录；CSP 一个允许内联样式、一个不允许，React 内联 `style` 会被拦截；ADR 在架构映射里像必填指标，与需求文档不一致；UI 的“导出？”让开发不确定是否要做。
- **影响**：部署时找不到迁移文件；页面样式被 CSP 拦截；验收指标范围不清；导出功能可能被误做或漏做。
- **建议修改**：统一迁移目录为 `apps/server/app/migrations/`；CSP 二选一（建议允许 `style-src 'self' 'unsafe-inline'`，因为进度环/图表会用行内样式，或改为 CSS 变量+类名并保持严格 CSP）；FR-16 映射删掉 ADR 或明确“可选展示，不计入验收”；UI 删除“导出？”问号，明确写“本期不提供导出”。

---

## 2. 需求追溯抽查表

抽取 27 条（20 条 FR + 7 条 NFR），按“需求 → 设计/契约位置 → 验收方式 → 判定”核对。判定为“覆盖”表示设计、接口、验收三者齐全且口径一致；“部分”表示有设计但存在上述缺口；“缺失”表示没有可执行设计或验收。

| 编号 | 需求摘要 | 设计/契约位置 | 验收方式 | 判定 | 主要缺口 |
|---|---|---|---|---|---|
| FR-01 | 首页品牌、查询入口、设施 | PRD §7.2/FR-01；SRS FR-01.1~01.3；UI §5.1 | AC-01、AC-02；E2E TC-E2E-01 | 覆盖 | 移动端固定条与 375px 需在 UI 实现时验证 |
| FR-02 | 房型列表/详情 | PRD FR-02；API §2.2/2.3；UI §5.2/5.3 | AC-03、AC-04 | 覆盖 | 图片 alt、不可订原因已有 |
| FR-03 | 按日期查可订、逐夜价 | PRD FR-03；API §2.4；DETAILED §4.3 | AC-05~AC-07；TC-AVAIL-04~14 | 部分 | 缺价回退与 500 冲突；容量 200/400 歧义；p95 风险 |
| FR-04 | 创建订单、快照、幂等 | PRD FR-04；API §2.5；DETAILED §5.3 | AC-08~AC-12；TC-ORDER-01~15 | 部分 | 24 小时幂等与永久唯一冲突；创建响应 payments 表述错误 |
| FR-05 | 订单查询、防枚举 | PRD FR-05；API §2.6；SRS FR-05.1~05.3 | AC-13、AC-14 | 部分 | 姓名脱敏规则与事实表冲突 |
| FR-06 | 宾客取消 | PRD FR-06；API §2.7；DETAILED §5.3 | AC-15~AC-17 | 覆盖 | 需补“跨日/事件时间”边界测试 |
| FR-07 | 员工登录/会话/权限 | PRD FR-07；API §3；DETAILED §5.1；ADR-04 | AC-18、AC-19；TC-AUTH-01~12 | 部分 | 登出不可撤销；令牌角色过期问题 |
| FR-08 | 今日看板 | PRD FR-08；API §4.1；SRS FR-08.1~08.3 | AC-20；TC-DASH-01~05 | 部分 | 入住率分母 8/30 错；UTC 时间戳导致今日计数错 |
| FR-09 | 订单检索/详情 | PRD FR-09；API §4.2/4.3 | AC-21、AC-22；TC-STAFF-01~05 | 部分 | 列表姓名脱敏冲突 |
| FR-10 | 办理入住/分房 | PRD FR-10；API §4.4；DETAILED §5.4 | AC-23~AC-25；TC-CHECKIN-01~13 | 部分 | 缺 active 房间唯一约束；维修守卫缺失 |
| FR-11 | 办理退房/结算 | PRD FR-11；API §4.5；DETAILED §5.4 | AC-26、AC-27；TC-STAY-01~04 | 部分 | 退房上界冲突；逾期退房/提前退房报表边界未定 |
| FR-12 | 未到店/员工取消 | PRD FR-12；API §4.6/4.7；DETAILED §5.4 | AC-28、AC-29；TC-STAY-05~09 | 部分 | 无上界导致历史间夜被释放；事件类型命名冲突 |
| FR-13 | 散客入住 | PRD FR-13；API §4.8；SRS FR-13.1~13.3 | AC-30；TC-STAY-10~12 | 覆盖 | 自动选房与库存校验已明确，需补错误码统一 |
| FR-14 | 房态管理 | PRD FR-14；API §4.9；DETAILED §5.5 | AC-31、AC-32；TC-ROOM-01~08 | 部分 | 维修变更可造成已售>可售 |
| FR-15 | 价格日历/停售 | PRD FR-15；API §4.10/4.11；SRS FR-15.1~15.3 | AC-33、AC-34；TC-RATE-01~11 | 部分 | isCustomized 被种子破坏；缺 isHoliday |
| FR-16 | 日报 | PRD FR-16；API §4.12；SRS FR-16.1~16.2 | AC-35；TC-REPORT-01~05 | 部分 | 营收示例缺逐夜价明细、按种子默认价不可复算；缺 sellableRooms；到店/离店口径冲突 |
| FR-17 | 审计与事件 | PRD FR-17；DATA-MODEL §3；SRS FR-17.1~17.2 | AC-36 | 部分 | 事件类型枚举冲突；无 DB CHECK；保留 365 天无清理任务 |
| FR-18 | 可观测 | PRD FR-18；API §5；DETAILED §7 | AC-37；TC-OPS-01~10 | 部分 | 日志位置/轮转不一致；缺 liveness/readiness |
| FR-19 | 演示数据/一键部署 | PRD FR-19；SRS FR-19.1~19.2；脚本 | AC-38；TC-OPS-05~07 | 部分 | 备份 0600 未落实；sqlite3 CLI 依赖；版本检查不严 |
| FR-20 | 响应式/可访问性 | PRD FR-20；UI §7/§8；SRS FR-20.1~20.2 | AC-39；TC-A11Y-01~04 | 部分 | 令牌对比度不达标 |
| NFR-01 | 可订 p95≤150ms、普通≤100ms | architecture §5.3.3/§9.2；DETAILED §3 | AC-40；TC-PERF-01/02 | 部分 | 单连接串行读，p95 处于超标边缘，无已定降级方案 |
| NFR-03 | 最后一间 50 并发仅 1 成功 | PRD NFR-03；DATA-MODEL §4；DETAILED §5.3 | AC-12；TC-CONC-01 | 部分 | 写路径方案可，但房态维修/入住分房仍可能破坏可售量 |
| NFR-05 | 密码/Cookie/鉴权/脱敏/安全头 | PRD NFR-05；ADR-04/12；architecture §9.3 | AC-42；TC-SEC-01~10 | 部分 | 会话不可撤销；文件权限未落实；CSP 版本不一致 |
| NFR-06 | 存活/就绪可区分、异常不崩、优雅停机 | PRD NFR-06；API §2.1；SRS FR-18.1 | AC-43；TC-OPS-10 | 缺失 | 只有单一健康端点，没有存活/就绪区分 |
| NFR-08 | WAL、事务一致、备份恢复 | PRD NFR-08；DATA-MODEL §1/§8；脚本 | AC-43；TC-OPS-07 | 部分 | 备份/恢复流程有，但权限、时间格式、对账断言需补 |
| NFR-10 | 标签/焦点/对比度/减少动效/alt | PRD NFR-10；UI §8；SRS FR-20.2 | AC-39；TC-A11Y-01~04 | 部分 | 对比度令牌不达标 |
| NFR-11 | 类型/严格模式/覆盖率/契约 | PRD NFR-11；pyproject；package.json | M-06；覆盖率报告 | 覆盖 | 需把 Python 3.12 与 mypy/ruff 版本口径统一 |

**追溯结论**：FR-01~FR-20 均有设计落点和至少一个 AC，没有完全孤立的需求；27 条抽查中 5 条“覆盖”（FR-01、FR-02、FR-06、FR-13、NFR-11），21 条“部分”，1 条“缺失”（NFR-06）。问题主要不是缺页面，而是“同一件事有两种口径”或“验收数字不可构造”。

---

## 3. 做得好的 3 点

1. **权威数字集中管理，追溯链完整**  
   `CANONICAL-FACTS.md` 把房型、房价、房间数、日期窗口、状态、押金、限流、报表跨度集中到一张表，并列出“禁止出现的错误口径”；PRD 的 FR→AC 矩阵、SRS 的 FR-xx.y 子需求、TEST-PLAN 的 TC 编号能一路对上。这种做法让评审可以快速定位数字冲突，而不是在十几份文档里猜。后续修订应继续以这张表为唯一数字源。

2. **接口契约、共享类型、数据模型三件套比较扎实**  
   `API-CONTRACT.md` 给出统一错误结构、错误码表、限流表、脱敏表、状态可用操作矩阵和前端调用约定；`packages/contract/src/index.ts` 把请求/响应类型写成 TypeScript 契约；`DATA-MODEL.md` 给出可执行 DDL、索引、CHECK、不变量和关键查询。对开发来说，这比“只有文字描述”的详细设计更可直接落地，前后端联调成本会低很多。

3. **单机部署与可观测性设计有工程意识**  
   单进程 + SQLite WAL + 单连接 RLock + `BEGIN IMMEDIATE` 的事务模型简单、资源可控；启动/停止/状态/备份脚本、健康检查、Prometheus 指标、JSON 日志、请求 ID、审计表、优雅停机都有设计。UI 规范也把设计令牌、页面状态、键盘焦点、减少动效、`data-testid` 写到了可执行程度。这些是这套文档明显高于“学生项目”的地方。

---

## 4. 进入开发前必须修复的清单（按顺序）

> 原则：先改文档口径，再改代码；每项都要有“完成定义”和验收证据，避免修一处漏一处。

1. **修 P0-01 入住率分母与验收基线**  
   把 AC-20、API 示例、TEST-PLAN 的 `sellableRooms` 统一为 29、入住率统一为 27.6%（或把维修房数改为 0），同步 PRD、SRS、AC 索引；补一条“有维修房时的入住率”单测。完成定义：房态四项合计 30、`occupied ÷ (30 − maintenance)` 的计算结果在文档和测试里只有一种。

2. **定稿库存与时间边界规则（P0-02、P0-04）**  
   写清维修变更守卫、退房上界、未到店/员工取消的有效释放起点；补 AC-31b、AC-25b、AC-28b、AC-29b；给出对账 SQL 断言“逐日 sold ≤ sellable”。完成定义：边界表覆盖“今天早于/等于/晚于入住日、等于/晚于离店日”六种位置。

3. **定稿会话撤销方案（P0-03）**  
   增加 `staff_sessions` 表或 `session_version`；登出写撤销；`require_staff` 校验；同步 ADR-04、PRD FR-07/AC-18、TEST-PLAN TC-AUTH-10。完成定义：旧 Cookie 重放返回 401，角色变更后旧令牌权限立即变化。

4. **统一状态、事件、脱敏、报表口径（P1-01~P1-05）**  
   一次改完：入住率分母 29/27.6%、日报到店/离店按订单日期、缺价回退默认价、事件统一 `order_created`/`order_cancelled`、姓名全名规则。完成定义：`grep` 不到两种写法，AC 索引与契约类型同步。

5. **统一时间存储与本地日统计（P1-08）**  
   选毫秒整数或 ISO UTC 字符串，改 DDL 默认值与所有查询；补 23:59:59/00:00:00 边界测试。完成定义：看板今日计数在跨日时刻与订单/支付表一致。

6. **补数据库约束与条件更新（P1-07）**  
   加 `order_rooms` 部分唯一索引；入住时房间条件更新影响行数必须为 1；补 20 并发同房间入住测试。完成定义：数据库层能拒绝一房两单。

7. **性能方案定稿（P1-06）**  
   开发前跑 50 并发只读查询 spike；若 p95 >120ms，本期加只读连接池或缓存；把选择写回 DETAILED §3 与 architecture §5.3.3。完成定义：有原始 p50/p95/p99 数据，且方案与 NFR-01 对齐。

8. **前端与验收补齐（P1-09、P1-10、P1-12）**  
   确定 `/booking` 路由；令牌对比度调整并出对照表；日报响应补 `sellableRooms`；补 UI 验收脚本。完成定义：AC-08 路径可访问，axe 对比度检查通过，日报能显示分母。

9. **安全与运维收尾（P1-11、P1-13、P1-14、P2-13）**  
   落实 0600/0700 权限；幂等策略二选一；`isCustomized` 加 `source`；备份改 Python、启动前置检查。完成定义：`stat` 权限正确，重复提交/备份恢复/种子重建三类测试通过。

10. **最后统一文档残留（P2 全部）**  
    版本号、日志位置、请求体上限、“已入住”、测试脚本路径、CSP、迁移目录、节假日字段。完成定义：`grep` 关键数字/路径/标签只出现一种口径，链接检查为 0 失效。

---

## 5. 附录：核查命令与结果

> 以下命令均在仓库根目录 `/Users/yuwenbiao/Documents/code/hotel_plat` 执行；未启动服务、未安装依赖、未修改代码。命令输出为评审时点结果。

### 5.1 环境与依赖

```bash
$ python3 --version
Python 3.12.0

$ .venv/bin/python --version
Python 3.12.0

$ node --version
v25.8.2

$ pnpm --version
9.12.0

$ sqlite3 --version
3.54.0 2026-04-09 ...

$ .venv/bin/python -m pip check
No broken requirements found.
# 附带提示：pip 缓存目录属主/权限告警，不影响本次检查

$ .venv/bin/python - <<'PY'
for m in ('fastapi','uvicorn','pydantic','prometheus_client','cryptography','pytest','httpx'):
    try:
        mod=__import__(m); print(m, getattr(mod,'__version__','?'))
    except Exception as e: print(m,'MISSING',type(e).__name__)
PY
fastapi 0.168.0
uvicorn 0.56.0
pydantic 2.14.4
prometheus_client ?
cryptography 46.0.7
pytest 8.4.2
httpx 0.29.0
```

**结论**：本机 Python 3.12 与依赖可满足设计；`prometheus_client` 无 `__version__` 属性，不代表缺失。`requirements.txt` 与 `pyproject.toml` 的 `>=3.11` 与 PRD 的 3.12 不一致（P2-02）。

### 5.2 时间格式与 SQLite 行为

```bash
$ .venv/bin/python - <<'PY'
import sqlite3
c=sqlite3.connect(':memory:')
print('datetime now:', c.execute("select datetime('now')").fetchone()[0])
print('iso now:', c.execute("select strftime('%Y-%m-%dT%H:%M:%fZ','now')").fetchone()[0])
print('sqlite lib:', sqlite3.sqlite_version)
PY
datetime now: 2026-12-14 03:29:46
iso now: 2026-12-14T03:29:46.586Z
sqlite lib: 3.42.0
```

**结论**：DDL 默认的 `datetime('now')` 是“空格分隔、无 Z”的 UTC 字符串，与 API 契约的 ISO 8601 不一致；P1-08 成立。SQLite 3.42.0 支持部分索引，P1-07 的 `WHERE released_at IS NULL` 可用。

### 5.3 文档规模与覆盖

```bash
$ wc -l docs/00-brief/CANONICAL-FACTS.md docs/01-requirements/PRD.md \
  docs/01-requirements/SRS.md docs/01-requirements/business-rules.md \
  docs/02-architecture/architecture.html docs/03-design/API-CONTRACT.md \
  docs/03-design/DATA-MODEL.md docs/03-design/DETAILED-DESIGN.md \
  docs/03-design/UI-DESIGN-SYSTEM.md docs/04-testing/TEST-PLAN.md
  102 CANONICAL-FACTS.md
 1183 PRD.md
  796 SRS.md
  231 business-rules.md
 3480 architecture.html
  318 API-CONTRACT.md
  294 DATA-MODEL.md
  324 DETAILED-DESIGN.md
  258 UI-DESIGN-SYSTEM.md
  339 TEST-PLAN.md

$ grep -c '^#### FR-' docs/01-requirements/SRS.md
61

$ grep -o 'BR-[0-9][0-9]' docs/01-requirements/business-rules.md | sort -u | wc -l
41

$ grep -rn '已入住' docs --include='*.md' | wc -l
10
```

**结论**：SRS 已覆盖 FR-01~FR-20 的 61 个子需求；BR-01~BR-41 齐全；“已入住”仍有 10 处（P2-06）。

### 5.4 链接与占位检查

```bash
$ python3 - <<'PY'
# 检查 docs/**/*.md 的相对链接是否存在
# 结果：
失效链接数： 0
PY
```

**结论**：Markdown 相对链接全部有效；未发现 `TBD`/`TODO` 标记。UI §5.11 的“导出？”是残留的问号式待定，已归入 P2-14 的文档质量问题。

### 5.5 图片与前端/后端工程状态（评审快照）

```bash
$ for f in apps/web/index.html apps/web/tsconfig.json apps/web/vite.config.ts \
           apps/server/app/main.py apps/server/app/schema.sql \
           apps/server/tests/conftest.py scripts/blackbox.mjs \
           scripts/concurrency.sh scripts/perf.sh; do
    [ -e "$f" ] && echo "存在 $f" || echo "缺失 $f"
  done
```

评审时输出（工程正在并行生成，快照结果）：

```text
存在 apps/web/index.html
存在 apps/web/tsconfig.json
存在 apps/web/vite.config.ts
缺失 apps/web/src/main.tsx
缺失 apps/server/app/main.py
存在 apps/server/app/schema.sql
缺失 apps/server/tests/conftest.py
缺失 scripts/blackbox.mjs
缺失 scripts/concurrency.sh
存在 scripts/perf.sh
```

**结论**：代码实现刚起步，部分入口/脚本尚未出现。**这不是设计缺陷**，但 TEST-PLAN 引用的脚本与白盒路径要按实际工程更新（P2-07）；在代码补齐前，不能用“测试计划已写”当作“测试已可执行”。

### 5.6 设计令牌对比度复算

使用 WCAG 相对亮度公式（sRGB 线性化后按 0.2126/0.7152/0.0722 加权）：

| 前景/背景 | 对比度 | 要求 | 结果 |
|---|---:|---|---|
| `#b08d57` / `#fbf8f2`（brass/paper） | **2.92:1** | 正文 4.5，非文字 3.0 | 不达标 |
| `#b08d57` / `#f3ede2`（brass/sand） | **2.65:1** | 正文 4.5，非文字 3.0 | 不达标 |
| `#8a857b` / `#fbf8f2`（muted/paper） | **3.46:1** | 正文 4.5 | 不达标 |
| `#5f7264` / `#fbf8f2`（moss/paper） | 4.86:1 | 正文 4.5 | 达标 |
| `#c4704f` / `#fbf8f2`（clay/paper） | **3.43:1** | 正文 4.5 | 不达标 |
| `#3f6b4f` / `#fbf8f2`（success/paper） | 5.78:1 | 正文 4.5 | 达标 |
| `#a97622` / `#fbf8f2`（warning/paper） | **3.74:1** | 正文 4.5 | 不达标 |
| `#a34733` / `#fbf8f2`（danger/paper） | 5.65:1 | 正文 4.5 | 达标 |
| `#f3ede2` / `#1c2721`（sand/ink） | 13.24:1 | 正文 4.5 | 达标 |

**结论**：P1-10 成立。brass 只适合做装饰或加深后使用；muted/clay/warning 不能直接作为正文颜色。

### 5.7 关键数字复算

```text
按种子默认价：18 间夜 × 68800 分 = 1,238,400 分
AC-35 写 516,800 分 → 516,800 ÷ 18 = 28,711 分/间夜；
该均价只有在自定义价场景才成立，但 AC-35 未给出逐夜价，无法按种子数据复算
8 间占用 ÷ 30 间 = 26.67%
8 间占用 ÷ 29 间（排除 1 间维修）= 27.59%
```

**结论**：P0-01（入住率分母矛盾）与 P1-01（营收示例缺价格明细）均成立。注意：`room_rates` 允许 10000~1000000 分，516800 并非数学上不可能，问题在于验收用例没有给出能复算的价格明细。

### 5.8 未执行项与评审限制

- 未启动 Uvicorn/FastAPI 服务，未做 50 并发压测、Lighthouse、ego 浏览器 E2E；因此 NFR-01/02/03 的实测数据未取得，相关结论是“设计可验证性”评审，不是“性能已达标”。
- 未安装任何依赖，未修改 `requirements.txt`/`package.json`/脚本。
- architecture.html 与 SRS 在评审开始时仍在生成，评审以 2026-12-14 11:31 快照为准；若之后继续修改，行号可能漂移，以章节标题为准。
- 本报告只新增 `docs/06-acceptance/REVIEW-DETAILED-DESIGN.md`，未改动其它文档或代码。

---

## 6. 评审签署

| 项目 | 内容 |
|---|---|
| 结论 | CONDITIONAL PASS（有条件通过） |
| 阻断项 | P0-01、P0-02、P0-03、P0-04 |
| 进入开发条件 | 完成第 4 节第 1~4 项（含 P1-01~P1-05）的文档修订，并补对应验收用例 |
| 复核方式 | P0/P1 差异复核，重点检查数字、边界表、会话撤销、时间格式、DB 约束 |
| 评审人 | 独立高级系统架构师 / 技术评审 |
| 日期 | 2026-12-14 |

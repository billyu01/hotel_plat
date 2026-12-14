# 屿居酒店管理系统 · 术语表

> 版本：v1.0 ｜ 日期：2026-12-14 ｜ 适用范围：PRD、SRS、业务规则、测试、架构、验收文档
> 原则：中文解释优先，英文对照；缩写首次出现写全称；同一概念在所有文档中使用同一叫法。

## 1. 业务术语

| 术语 | 英文 | 解释 | 使用场景 |
|---|---|---|---|
| 订单 | Order | 一次预定在系统中的完整记录，包含订单号、房型、日期、间数、人数、入住人、价格快照与状态。订单是库存、支付、审计的归属对象。 | 全部 |
| 预定 | Booking / Reservation | 宾客提交入住需求并生成订单的动作；系统采用到店支付，提交成功即 `confirmed` 并占用库存。 | FR-04、BR-25 |
| 入住 | Check-in | 员工核对订单、选房、登记证件、收押金，把订单从 `confirmed` 置为 `checked_in`、房间置为 `occupied` 的操作。 | FR-10、BR-18 |
| 退房 | Check-out | 员工核对房费与押金、记录尾款或退款，把订单置为 `checked_out`、房间置为 `cleaning` 的操作。 | FR-11、BR-20 |
| 未到店 | No-show | 订单处于待入住但宾客在入住日未到店；员工仅在入住日当天登记，订单置 `no_show`，释放全部库存，不计营收。 | FR-12、BR-16 |
| 间夜 | Room Night | 一间房住一晚的计量单位；住宿区间 `[checkIn, checkOut)` 内每晚计 1 个间夜。用于库存、入住率、日报。 | FR-03、FR-16 |
| 停售 | Stop Sell | 某房型某夜晚不开放售卖；`room_rates.stop_sell=1`。任一晚停售，整段行程不可订，原因 `STOP_SELL` 优先于 `SOLD_OUT`。 | FR-15、BR-24 |
| 库存 | Inventory | 房型×夜晚的可售房间数量。可售 = 房型房间数 − 维修房数；入住日为今天时再减去待清洁房；已售 = `confirmed`/`checked_in` 订单占用。 | FR-03、BR-10 |
| 可售房数 | Sellable Rooms | 房型房间数减去 `maintenance` 房间数；`cleaning` 房计入未来可售，但当天不计入可售且不可分配。 | BR-10 |
| 可订量 | Available Rooms | 行程内各晚「可售−已售」的最小值；小于请求间数即 `SOLD_OUT`。 | BR-11 |
| 超卖 | Overbooking | 同一房型同一晚的已售间数超过可售间数；系统必须通过事务与并发控制避免。 | NFR-03、BR-13 |
| 押金 | Deposit | 入住时收取的担保金，页面默认 20000 分/间，接口允许 0~1000000 分；写 `payments(kind=deposit)`，不计营收。 | FR-10、BR-21 |
| 尾款 | Final Payment | 退房时按「订单总额−押金合计」的参考差额收取或退还的金额；`payments(kind=final)`，可为负数表示退款。 | FR-11、BR-22 |
| 支付流水 | Payment Record | 一次押金或尾款收付记录，含金额、方式（cash/card/wechat/alipay）、操作人、时间、备注。 | FR-11、DATA-MODEL |
| 价格日历 | Rate Calendar | 房型×日期的价格与停售记录表 `room_rates`；种子覆盖今天起 400 天，店长可改未来日期。 | FR-15、BR-05 |
| 价格快照 | Price Snapshot | 下单时固化的逐夜价格与总额，存于 `orders.nightly_prices` 与 `total_cents`；后续改价不影响。 | BR-07 |
| 订单号 | Order Number | `YJ` + 下单日 `YYYYMMDD` + 6 位当日序号，共 16 位，如 `YJ20261214000001`；每日从 000001 起，不复用。 | FR-04、BR-25 |
| 房型 | Room Type | 可售卖的房型，含 code、名称、基准价、房间数、每间可住成人/儿童、床型、面积。 | FR-02、BR-12 |
| 房间 | Room | 具体物理房间，含房号、楼层、房型、状态；只有 `available` 可分配。 | FR-14 |
| 房态 | Room Status | 房间当前状态：`available` 可用、`occupied` 占用、`cleaning` 待清洁、`maintenance` 维修。 | FR-14、BR-35 |
| 维修房 | Maintenance Room | 状态为 `maintenance` 的房间；无日期区间，不计可售、不可分配。 | BR-23 |
| 待清洁房 | Cleaning Room | 退房后尚未清洁的房间；计入未来可售，当天不可分配。 | BR-36 |
| 散客 | Walk-in | 没有线上订单、直接到店的宾客；系统生成 `source=walk_in` 订单并由服务端自动选房，直接入住。 | FR-13、BR-37 |
| 到店支付 | Pay at Hotel | 线上不收款、不接支付网关；到店收押金、退房结尾款，系统只记录流水。 | 全局 |
| 入住率 | Occupancy Rate | 看板/日报口径：当日售出间夜 ÷ 当日可售房数；页面注明「按当前可售房口径」。 | FR-08、FR-16 |
| 平均房价 | ADR (Average Daily Rate) | 房费收入 ÷ 售出间夜；本期不作为必填指标，若展示需注明口径。 | 报表可选 |
| 取消时限 | Cancellation Deadline | 酒店本地日期严格早于入住日可自助取消，员工也只能在入住日前取消；入住日 00:00 起按无到店或入住/退房流程处理。 | BR-14 |
| 预定窗口 | Booking Window | `checkIn ≥ 今天` 且 `checkOut ≤ 今天+365`；晚数 1~30。 | BR-03 |
| 半开区间 | Half-open Interval | `[checkIn, checkOut)`，含入住日、不含离店日；用于库存、价格、间夜计算。 | BR-09 |
| 日期边界 | Date Boundary | 「今天」、窗口、取消 00:00、入住/退房日等临界点；统一用 Asia/Shanghai 与日期比较。 | BR-01~BR-04 |
| 订单状态机 | Order State Machine | 订单合法流转：`confirmed→checked_in→checked_out`、`confirmed→cancelled`、`confirmed→no_show`；禁止跳步。 | BR-17 |
| 房态机 | Room State Machine | 房间合法流转：入住、退房、清洁、维修、结束维修；`occupied` 不可手工设置。 | BR-35 |
| 幂等键 | Idempotency Key | 前端每次预定生成的 UUID，随 `Idempotency-Key` 发送；同键重复请求返回同一订单，避免重复下单。 | BR-26 |
| 审计日志 | Audit Log | `audit_logs` 中记录管理动作的表，含 action、操作者、目标、detail、request_id、时间；只追加，保留 365 天。 | FR-17、BR-29 |
| 订单事件 | Order Event | `order_events` 中记录订单动作的表，类型固定为 `order_created`、`order_cancelled`、`checked_in`、`checked_out`、`no_show`、`room_assigned`、`payment_recorded`、`note`。 | FR-17 |
| 报价 | Quote | 可订查询返回的逐夜价格、总价、可订量与不可订原因；只读，不占库存。 | FR-03 |
| 渠道直连 | OTA (Online Travel Agency) | 携程、美团等在线旅行社渠道；本期不做直连。 | Out of Scope |
| 收益管理 | Revenue Management | 基于需求预测的动态定价算法；本期不做。 | Out of Scope |

## 2. 文档与流程缩写

| 缩写 | 全称 | 解释 |
|---|---|---|
| PRD | Product Requirements Document | 产品需求文档，描述目标、范围、用户故事、验收场景与发布标准。 |
| SRS | Software Requirements Specification | 需求规格说明书，偏工程契约，拆子需求、字段、校验、错误码与并发要求。 |
| FR | Functional Requirement | 功能需求，编号 FR-01~FR-20。 |
| NFR | Non-functional Requirement | 非功能需求，编号 NFR-01~NFR-11。 |
| BR | Business Rule | 业务规则，编号 BR-01~BR-41；每条有判定式与输入→输出示例。 |
| AC | Acceptance Criteria / Acceptance Case | 验收场景，编号 AC-01~AC-46；Given/When/Then 可执行。 |
| DoD | Definition of Done | 完成定义，见基线第 8 节与 PRD 第 17 节发布标准。 |
| MoSCoW | Must/Should/Could/Won't | 优先级分类法；Must 必须交付、Should 应该交付、Could 可选、Won't 本期不做。 |
| IA | Information Architecture | 信息架构，描述页面层级、路由与导航。 |
| API | Application Programming Interface | 应用程序接口；本期基底 `/api`，接口清单以 API-CONTRACT 为准。 |
| CRUD | Create/Read/Update/Delete | 增删改查；本期写操作受状态机与权限约束，不提供事件/审计删除。 |
| PII | Personally Identifiable Information | 个人可识别信息，如手机号、证件号、姓名、邮箱；接口与日志须脱敏。 |
| CSRF | Cross-Site Request Forgery | 跨站请求伪造；通过 SameSite=Strict 与 Origin 校验防护。 |
| XSS | Cross-Site Scripting | 跨站脚本；通过输出转义与 CSP 防护。 |
| CSP | Content Security Policy | 内容安全策略响应头，用于限制脚本来源。 |
| RBAC | Role-Based Access Control | 基于角色的访问控制；本系统角色为 `front_desk`、`manager`。 |

## 3. 技术术语

| 术语 | 英文/全称 | 解释 |
|---|---|---|
| Python | Python 3.12 | 后端开发语言；使用标准库 `sqlite3` 访问数据库。 |
| FastAPI | FastAPI | Python Web 框架，负责路由、请求校验、OpenAPI 文档与依赖注入。 |
| Uvicorn | Uvicorn | ASGI 服务器，单 worker 运行 FastAPI 应用；支持优雅停机。 |
| Pydantic | Pydantic v2 | Python 数据校验与序列化库；用于请求/响应模型与字段约束。 |
| pytest | pytest | Python 测试框架；用于单元、接口、并发测试与覆盖率。 |
| React | React | 前端界面库；配合 Vite 构建单页应用。 |
| Vite | Vite | 前端构建与开发服务器；生产构建产物由后端同源托管。 |
| SQLite | SQLite 3 | 单文件关系数据库；本期单机部署，随 `DATA_DIR` 存放。 |
| WAL | Write-Ahead Logging | SQLite 预写日志模式；提高读写并发、支持一致性备份。开启后产生 `-wal`/`-shm` 文件。 |
| 事务 | Transaction | 一组原子数据库操作；订单、库存、支付、事件、审计必须同事务提交或回滚。 |
| 条件更新 | Conditional Update | `UPDATE ... WHERE status=?` 形式，依赖影响行数判断并发操作是否成功。 |
| Cookie | HTTP Cookie | 浏览器保存会话令牌的机制；员工 Cookie 名 `yuju_session`，HttpOnly、SameSite=Strict、12 小时。 |
| HttpOnly | HttpOnly | Cookie 属性，禁止 JavaScript 读取，降低令牌被窃取风险。 |
| SameSite | SameSite=Strict | Cookie 属性，跨站请求不携带 Cookie，缓解 CSRF。 |
| scrypt | scrypt | 密码哈希算法；加盐、可调参数，本期用于员工密码存储。 |
| Bearer Token | Bearer Token | `Authorization: Bearer <token>` 形式的令牌；本期用于 `/api/metrics` 运维鉴权。 |
| JSON | JavaScript Object Notation | 请求/响应数据格式；UTF-8 编码。 |
| JSON Lines | JSONL | 每行一个 JSON 对象的日志格式；便于检索与采集。 |
| Prometheus | Prometheus | 指标采集系统；`/api/metrics` 输出其文本格式。 |
| 指标 | Metrics | 请求量、时延、错误、订单、入住、房间状态等可采集数值，前缀 `yuju_`。 |
| 请求 ID | Request ID | `X-Request-Id`，用于把一次请求的响应、日志、审计关联起来。 |
| p95 | 95th Percentile | 95% 请求的耗时不超过该值；本期可订查询 p95 ≤150ms、普通接口 ≤100ms。 |
| LCP | Largest Contentful Paint | 最大内容绘制时间，衡量首屏加载；本期首页 ≤2.5s。 |
| gzip | gzip | HTTP 压缩；本期首屏 JS gzip ≤300KB。 |
| RSS | Resident Set Size | 进程常驻内存；本期 ≤200MB。 |
| 主题 | Theme | 界面视觉风格；屿居使用墨绿、森林绿、暖沙、纸白、黄铜、陶土色板。 |
| 响应式 | Responsive Design | 页面随视口调整布局；本期 375px 起可用。 |
| 可访问性 | Accessibility (a11y) | 让键盘、读屏、低视力用户可用；含标签、焦点、对比度、减少动效、替代文本。 |
| prefers-reduced-motion | prefers-reduced-motion | 浏览器媒体查询；用户要求减少动效时取消位移/缩放动画。 |

## 4. 易混概念

| 概念 A | 概念 B | 区别 |
|---|---|---|
| 订单状态 `checked_in`（在住） | 房间状态 `occupied`（占用） | 订单表示宾客在住；房间表示物理房被占用。入住时二者同时变化，退房时订单 `checked_out`、房间 `cleaning`。 |
| 停售 `STOP_SELL` | 售罄 `SOLD_OUT` | 停售是店长主动关闭某房型某夜；售罄是可售房已卖完。任一晚停售整段不可订，停售优先展示。 |
| 维修 `maintenance` | 待清洁 `cleaning` | 维修房不计可售、不可分配；待清洁房计入未来可售，但当天不可分配。 |
| 押金 `deposit` | 尾款 `final` | 押金入住时收、不是营收；尾款退房时按参考差额收/退，可为负数，是营收/结算记录。 |
| 看板今日营收 | 日报房费营收 | 看板按当日新增支付流水（押金+尾款）；日报按订单价格快照的房费。口径不同，页面分别注明。 |
| 宾客取消 | 员工取消 | 宾客仅入住日前可自助；员工取消仅限入住日前且必须填原因；入住日当天及以后走未到店或入住/退房流程。 |
| 未到店 `no_show` | 已取消 `cancelled` | 未到店是客人未出现、员工登记；已取消是主动取消。两者都是终态、都不占库存、都不计营收。 |
| 预定窗口 | 取消时限 | 窗口限制可订日期（离店≤今天+365）；取消时限限制自助取消（严格早于入住日）。 |

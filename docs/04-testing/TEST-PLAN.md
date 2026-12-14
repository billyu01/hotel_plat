# 屿居酒店管理系统 · 测试计划与用例设计

> 版本：v1.0 ｜ 日期：2026-12-14 ｜ 状态：已执行（结果见 `TEST-REPORT.md`）
> 依据：`docs/00-brief/CANONICAL-FACTS.md`、`docs/00-brief/PRODUCT-BRIEF.md`、`docs/03-design/API-CONTRACT.md`、`docs/03-design/DATA-MODEL.md`、`docs/03-design/DETAILED-DESIGN.md`
> 本文覆盖单元、集成、黑盒、白盒、并发、端到端、非功能七类测试；执行记录与截图见 `docs/04-testing/TEST-REPORT.md`。

## 1. 测试目标与质量门槛

| 维度 | 门槛 | 验证方式 |
|---|---|---|
| 功能完整 | FR-01～FR-20 全部有实现与用例；P0/P1 用例 100% 通过 | 需求追溯矩阵 + 测试报告 |
| 核心流程 | 宾客预定→查单→取消、前台入住→退房、店长改价→宾客可见，真实浏览器跑通 | ego 浏览器 E2E + 截图 |
| 库存正确 | 最后一间房 50 并发仅 1 单成功；无负库存；无重复入住 | 并发脚本 + 数据库断言 |
| 状态正确 | 订单/房间状态不可跳步；非法操作返回 409 | 状态机用例 |
| 权限 | 未登录 401；越权 403；公开接口不可访问员工数据 | 权限矩阵用例 |
| 安全 | 密码哈希、Cookie 属性、防 CSRF、CSP、PII 脱敏、限流生效 | 抓包/响应头/日志检查 |
| 性能 | 可订查询 p95 ≤150ms（50 并发 30s）；普通接口 p95 ≤100ms | autocannon 报告 |
| 资源 | RSS ≤200MB；空闲 CPU ≤3%；数据 ≤50MB | 压测后采样 |
| 前端质量 | 375/768/1280/1440 无横向滚动；四态齐全；LCP ≤2.5s；JS gzip ≤300KB | 浏览器 + 构建报告 |
| 覆盖率 | 领域层行 ≥80%、分支 ≥75% | pytest-cov |
| 可观测 | 健康、指标、日志、审计、备份可用 | 运维用例 |
| 文档一致 | 文档数字与 CANONICAL-FACTS 一致；链接有效；架构评审通过 | 文档检查 + 评审 |

## 2. 测试环境与数据

- 运行环境：macOS（Apple Silicon）、Python 3.12.0 + FastAPI + Uvicorn、Node.js 20.19+（前端构建）、SQLite 3、Chromium（ego 浏览器）。黑盒使用隔离端口 18081 与全新种子库，避免测试数据互相污染。
- 部署方式：按 `scripts/setup.sh` + `scripts/start.sh` 的真实生产构建启动，端口 8080；测试不得使用 mock 替身完成端到端。
- 数据：
  - 端到端与演示：`SEED_DEMO=true` 的种子数据（房型、30 间房、价格日历、10 张演示订单）。
  - 自动化集成：每个测试用独立内存数据库或临时文件，固定时钟；不依赖种子订单。
  - 黑盒：独立临时数据目录，测试前重置；使用相对今天的日期生成用例数据。
- 账号：`frontdesk / Frontdesk@2026`、`manager / Manager@2026`（来自 .env，测试环境可覆盖）。
- 日期基准：以执行当天为 T；用例中 T+1 表示明天，T-1 表示昨天；Asia/Shanghai。
- 证据目录：`docs/04-testing/evidence/`（命令输出、压测 JSON）、`docs/assets/screenshots/`（E2E 截图）。

## 3. 测试分层与工具

| 层级 | 范围 | 工具 | 命令 |
|---|---|---|---|
| 单元 | 日期、价格、库存、状态机、脱敏、令牌、限流 | pytest | `cd apps/server && ../../.venv/bin/python -m pytest` |
| 集成 | FastAPI TestClient + 内存 SQLite + 真实服务层 | pytest | 同上 |
| 黑盒 | 隔离端口 + 全新种子库 + 真实 HTTP，覆盖契约与异常 | Python httpx | `./scripts/blackbox.sh`（自动启动 18081 并清理） |
| 白盒 | 覆盖率、分支检查、SQL 与事务走查 | pytest-cov + 人工评审 | `pnpm test:coverage` |
| 并发 | 最后一间房、重复入住、重复下单 | pytest + ThreadPoolExecutor（服务层 50 并发） | `cd apps/server && ../../.venv/bin/python -m pytest tests/test_concurrency.py` |
| E2E | 真实浏览器用户旅程 | ego 浏览器 | 人工/AI 操作 + 截图 |
| 性能 | 接口吞吐与延迟、首屏 | ApacheBench（服务端）+ Python httpx（辅助）+ 浏览器 Performance | `ab -n 20000 -c 50 -k ...`、`scripts/perf.sh` |
| 安全 | 鉴权、越权、注入、XSS、CSRF、限流、PII | 手工 + 脚本 | 见 TC-SEC |
| 可访问性 | 键盘、焦点、对比度、语义 | 浏览器 + 人工 | 见 TC-A11Y |

## 4. 用例设计方法

- 等价类：合法/非法日期、手机号、人数、金额、房间数、状态。
- 边界值：今天、今天+365、30/31 晚、1/2/3 间、成人 1/6、儿童 0/4、价格 10000/1000000、92/93 天。
- 状态迁移：覆盖全部合法边与所有非法边（5 状态 × 5 操作矩阵）。
- 权限矩阵：匿名/前台/店长 × 公开/员工/店长接口。
- 并发与幂等：同键重复、双击、抢最后一间、同订单双入住。
- 错误猜测：SQL 注入、XSS、超长字符串、畸形 JSON、伪造 Cookie、跨站 Origin、代理头。
- 业务场景：满房、停售、维修房、当天取消、提前退房、散客、未到店。

## 5. 用例清单

### 5.1 房型与可订（FR-02、FR-03）

| ID | 场景 | 步骤/输入 | 期望 | 级别 | 自动化 |
|---|---|---|---|---|---|
| TC-AVAIL-01 | 房型列表 | GET /api/room-types | 200；4 个房型；房量 10/8/6/6；价格 688/788/1288/1088；图片/设施完整 | P0 | 集成+黑盒 |
| TC-AVAIL-02 | 房型详情 | GET /api/room-types/1 | 200；描述、面积、床型、容量正确 | P0 | 集成 |
| TC-AVAIL-03 | 房型不存在 | GET /api/room-types/9999 | 404 NOT_FOUND | P1 | 集成 |
| TC-AVAIL-04 | 正常可订 | T+7 至 T+9，2 成人 1 间 | 200；available=true；逐夜 3 晚；总价=夜价×间数 | P0 | 集成+E2E |
| TC-AVAIL-05 | 过去日期 | checkIn=T-1 | 400 DATE_OUT_OF_RANGE | P0 | 集成 |
| TC-AVAIL-06 | 离店不晚于入住 | checkIn=T+2，checkOut=T+2 | 400 DATE_OUT_OF_RANGE | P0 | 集成 |
| TC-AVAIL-07 | 超窗口 | checkOut=T+366 | 400 DATE_OUT_OF_RANGE | P1 | 集成 |
| TC-AVAIL-08 | 超 30 晚 | 31 晚 | 400 DATE_OUT_OF_RANGE | P1 | 集成 |
| TC-AVAIL-09 | 人数超容量 | 云屿套房 4 成人 1 间（容量 3） | 200 中该房型 available=false，reason=CAPACITY_EXCEEDED（或 400 由端点统一；以契约实现为准，测试记录实际） | P1 | 集成 |
| TC-AVAIL-10 | 满房 | 将某房型某晚压到 0，再查该晚 | available=false，reason=SOLD_OUT，availableRooms=0 | P0 | 集成+E2E |
| TC-AVAIL-11 | 停售 | 店长停售某晚后查询 | available=false，reason=STOP_SELL（优先于售罄） | P0 | 集成+E2E |
| TC-AVAIL-12 | 维修房不计可售 | 将 1 间房设维修后查询 | 可售房量减 1；该房不可被分配 | P0 | 集成 |
| TC-AVAIL-15 | 当天待清洁房不计可售 | 某房型全部房间置 cleaning，查询今天 | available=false、availableRooms=0；下单 409 SOLD_OUT；改为 available 后恢复；未来日期不受影响 | P0 | 集成+并发 |
| TC-AVAIL-13 | 周中/周末价格 | 周五、周六夜 | 价格=基准×1.15 四舍五入到元；其它夜=基准 | P0 | 单元+集成 |
| TC-AVAIL-14 | 跨月日期 | T+28 至 T+30 | 夜数、逐夜价格、总价正确 | P1 | 单元 |

### 5.2 创建订单与价格快照（FR-04）

| ID | 场景 | 步骤/输入 | 期望 | 级别 | 自动化 |
|---|---|---|---|---|---|
| TC-ORDER-01 | 正常下单 | 合法房型/日期/入住人 | 201；状态 confirmed；订单号格式正确；total=Σ夜价×间数；事件「预定已提交」 | P0 | 集成+E2E |
| TC-ORDER-02 | 必填缺失 | 无 guestName | 400 VALIDATION_ERROR + field=guestName | P0 | 集成 |
| TC-ORDER-03 | 手机号非法 | 1380013800 | 400；field=phone | P0 | 集成 |
| TC-ORDER-04 | 姓名边界 | 1 字符 / 31 字符 | 400；2–30 合法 | P1 | 集成 |
| TC-ORDER-05 | 特殊需求超长 | 301 字符 | 400 VALIDATION_ERROR | P2 | 集成 |
| TC-ORDER-06 | 到店时间非法 | 25:00 / 07:00 | 400 | P2 | 集成 |
| TC-ORDER-07 | 满房下单 | 最后 1 间已被订 | 409 SOLD_OUT；订单表无新增；库存不变 | P0 | 集成+并发 |
| TC-ORDER-08 | 停售下单 | 停售日期 | 409 STOP_SELL；无订单 | P0 | 集成 |
| TC-ORDER-09 | 人数超容下单 | 云屿 4 成人 | 400 CAPACITY_EXCEEDED | P1 | 集成 |
| TC-ORDER-10 | 幂等重复提交 | 同 Idempotency-Key 两次 | 首次 201；重放 200 + `Idempotent-Replay: true`；同一订单号；仅 1 条订单 | P0 | 集成 |
| TC-ORDER-11 | 幂等键非法 | 超长/特殊字符 | 400 VALIDATION_ERROR | P2 | 集成 |
| TC-ORDER-12 | 价格快照 | 下单后店长改价 | 订单金额与逐夜价不变；新订单用新价 | P0 | 集成+E2E |
| TC-ORDER-13 | 并发重复点击 | 同键 10 并发 | 仅 1 单；其余返回同一订单或冲突，无重复数据 | P0 | 并发 |
| TC-ORDER-14 | 超长请求体 | >256KB | 413/400，服务不崩溃 | P2 | 安全 |
| TC-ORDER-15 | 畸形 JSON | `{bad` | 400；错误体含 requestId | P2 | 安全 |
| TC-ORDER-16 | 验证码发送 | 合法手机号 POST /api/auth/guest/code | 200；`expiresInSec=300`、demoCode=123456；不明文入库 | P0 | 集成+黑盒 |
| TC-ORDER-17 | 验证码缺失/错误/过期/已使用 | 分别下单 | 400 VALIDATION_ERROR；不建单、不占库存 | P0 | 集成 |
| TC-ORDER-18 | 验证码一次性 | 正确码成功下单后再用同码 | 第二次 400；验证码消费 | P0 | 集成 |
| TC-ORDER-19 | 验证码限流/重发 | 1 分钟 6 次请求 | 第 6 次 429；重发覆盖旧码 | P1 | 安全 |

### 5.3 查单与取消（FR-05、FR-06）

| ID | 场景 | 步骤/输入 | 期望 | 级别 | 自动化 |
|---|---|---|---|---|---|
| TC-LOOK-01 | 正确订单号+手机号 | 下单后查询 | 200；状态、金额、时间线、取消规则正确；手机号脱敏、姓名全名 | P0 | 集成+E2E |
| TC-LOOK-02 | 手机号错误 | 任意其它手机号 | 404 ORDER_NOT_FOUND，统一文案，不泄露订单存在 | P0 | 集成+安全 |
| TC-LOOK-03 | 订单号不存在 | YJ00000000000000 | 404 同上 | P1 | 集成 |
| TC-LOOK-04 | 大小写/空格 | 小写或前后空格 | 规范化后查询成功 | P2 | 集成 |
| TC-CANCEL-01 | 入住日前取消 | T+3 的订单，T 取消 | 200；状态 cancelled；库存释放；事件+审计 | P0 | 集成+E2E |
| TC-CANCEL-02 | 入住日当天取消 | T 入住订单，T 取消 | 409 INVALID_STATE，提示联系前台 | P0 | 集成 |
| TC-CANCEL-03 | 已取消再取消 | 重复取消 | 409 INVALID_STATE | P1 | 集成 |
| TC-CANCEL-04 | 手机号错误取消 | 错误手机号 | 404 ORDER_NOT_FOUND；状态不变 | P0 | 集成 |
| TC-CANCEL-05 | 在住订单取消 | checked_in | 409 INVALID_STATE | P1 | 集成 |
| TC-CANCEL-06 | 取消后库存 | 取消后查询同日期 | 可订量 +roomCount | P0 | 集成 |
| TC-CANCEL-07 | 取消原因超长 | 101 字符 | 400 | P2 | 集成 |

### 5.4 认证与权限（FR-07）

| ID | 场景 | 步骤/输入 | 期望 | 级别 | 自动化 |
|---|---|---|---|---|---|
| TC-AUTH-01 | 前台登录 | 正确账号密码 | 200；Set-Cookie HttpOnly/SameSite=Strict/Path=/；返回 role=front_desk | P0 | 集成+E2E |
| TC-AUTH-02 | 店长登录 | manager | 200；role=manager | P0 | 集成 |
| TC-AUTH-03 | 密码错误 | 错误密码 | 401，统一文案 | P0 | 集成 |
| TC-AUTH-04 | 用户不存在 | 不存在账号 | 401，与密码错误同文案同时延区间 | P1 | 集成 |
| TC-AUTH-05 | 登录限流 | 1 分钟 6 次失败 | 第 6 次 429 + Retry-After | P1 | 安全 |
| TC-AUTH-06 | 未登录访问员工接口 | 无 Cookie GET /api/staff/dashboard | 401 UNAUTHORIZED | P0 | 集成 |
| TC-AUTH-07 | 前台访问店长接口 | frontdesk GET /api/staff/rates | 403 FORBIDDEN | P0 | 集成 |
| TC-AUTH-08 | 伪造 Cookie | 修改签名 | 401 | P0 | 安全 |
| TC-AUTH-09 | 过期令牌 | 过期 exp | 401 | P1 | 单元+集成 |
| TC-AUTH-10 | 登出撤销会话 | 登录→登出→用旧 Cookie 访问 /me | 204；旧 Cookie 401；`staff_sessions.revoked_at` 有值 | P0 | 集成 |
| TC-AUTH-11 | 会话有效期 | 检查 Cookie Max-Age | 43200 秒（12h） | P2 | 集成 |
| TC-AUTH-12 | 跨站 Origin 写操作 | Origin=http://evil.test | 403 FORBIDDEN | P0 | 安全 |

### 5.5 员工订单与办理入住（FR-09、FR-10）

| ID | 场景 | 步骤/输入 | 期望 | 级别 | 自动化 |
|---|---|---|---|---|---|
| TC-STAFF-01 | 订单列表 | GET /api/staff/orders | 200；分页字段完整；手机号脱敏 | P0 | 集成+E2E |
| TC-STAFF-02 | 状态筛选 | status=confirmed | 只返回待入住 | P0 | 集成 |
| TC-STAFF-03 | 关键词搜索 | 订单号/姓名/手机号 | 命中正确；无结果空数组 | P1 | 集成 |
| TC-STAFF-04 | 日期筛选与分页 | checkInFrom/To + page | 结果正确；totalPages 正确 | P1 | 集成 |
| TC-STAFF-05 | 订单详情 | GET /api/staff/orders/:no | 200；明文手机号；证件脱敏；支付/时间线完整 | P0 | 集成+E2E |
| TC-CHECKIN-01 | 正常入住 1 间 | 今日到店，选 1 间可用房，押金 20000 | 200；checked_in；房间 occupied；押金流水；事件 | P0 | 集成+E2E |
| TC-CHECKIN-02 | 多间入住与押金合计 | 2 间订单选 2 间房，每间押金 ¥200 | 200；两间均 occupied；order_rooms 2 条；押金流水 = 40000 分（合计） | P0 | 集成+E2E |
| TC-CHECKIN-03 | 房间数不符 | 2 间订单只选 1 间 | 400 VALIDATION_ERROR | P0 | 集成 |
| TC-CHECKIN-04 | 房型不符 | 选其它房型房间 | 400/409；无副作用 | P0 | 集成 |
| TC-CHECKIN-05 | 房间被占 | 选在住房间 | 409 ROOM_UNAVAILABLE；订单仍 confirmed | P0 | 集成 |
| TC-CHECKIN-06 | 维修房 | 选维修房 | 409/400；不可分配 | P1 | 集成 |
| TC-CHECKIN-07 | 未到入住日 | T+1 订单今天入住 | 409 INVALID_STATE | P0 | 集成 |
| TC-CHECKIN-08 | 已退房订单入住 | checked_out | 409 INVALID_STATE | P1 | 集成 |
| TC-CHECKIN-09 | 重复办理 | 同订单连续两次 | 第一次 200；第二次 409；房间不重复占用 | P0 | 并发 |
| TC-CHECKIN-10 | 证件非法 | idNo 含空格/超长 | 400 VALIDATION_ERROR | P1 | 集成 |
| TC-CHECKIN-11 | 押金为 0 | deposit=0 | 200；无押金流水；订单正常 | P1 | 集成 |
| TC-CHECKIN-12 | 押金超上限 | 1000001 | 400 | P2 | 集成 |
| TC-CHECKIN-13 | 事务回滚 | 两间房中一间不可用 | 409；订单状态不变；另一间不占用 | P0 | 集成 |

### 5.6 退房、未到店、员工取消、散客（FR-11～FR-13）

| ID | 场景 | 步骤/输入 | 期望 | 级别 | 自动化 |
|---|---|---|---|---|---|
| TC-STAY-01 | 正常退房 | 在住订单结清尾款 | 200；checked_out；房间 cleaning；尾款流水 | P0 | 集成+E2E |
| TC-STAY-02 | 提前退房 | 未到离店日 | 200；允许；房间 cleaning | P1 | 集成 |
| TC-STAY-03 | 未入住退房 | confirmed | 409 INVALID_STATE | P0 | 集成 |
| TC-STAY-04 | 尾款为负（退款） | 输入负数 | 200；支付记录负金额；备注 | P2 | 集成 |
| TC-STAY-05 | 未到店（当天） | 入住日=今天 的 confirmed 订单 | 200；no_show；库存释放；审计 | P0 | 集成+E2E |
| TC-STAY-06 | 非入住日未到店 | T+1 或 T-1 的订单今天标记 | 409 INVALID_STATE；状态不变 | P0 | 集成 |
| TC-STAY-07 | 员工取消（入住日前） | T+3 的 confirmed，填原因 | 200；cancelled；库存释放；审计 | P0 | 集成 |
| TC-STAY-07b | 员工取消（入住日当天） | 今天入住的 confirmed，填原因 | 409 INVALID_STATE；状态不变 | P0 | 集成 |
| TC-STAY-08 | 员工取消无原因 | reason 空 | 400 VALIDATION_ERROR | P1 | 集成 |
| TC-STAY-13 | 逾期退房 | checked_in 且今天 > 离店日 | 200；checked_out；房间 cleaning；历史间夜不变 | P1 | 集成 |
| TC-STAY-14 | 逾期在住库存 | checked_in 超过离店日未退房 | 今日可订量不包含该房；退房后释放 | P0 | 集成 |
| TC-STAY-09 | 在住员工取消 | checked_in | 409 INVALID_STATE | P1 | 集成 |
| TC-STAY-10 | 散客入住 | 今日、1 间、押金 | 201；source=walk_in；checked_in；自动分配房间 | P0 | 集成+E2E |
| TC-STAY-11 | 散客非今日 | checkIn=T+1 | 400 VALIDATION_ERROR | P1 | 集成 |
| TC-STAY-12 | 散客满房 | 无可分配房 | 409 SOLD_OUT/ROOM_UNAVAILABLE；无脏数据 | P0 | 集成+并发 |

### 5.7 房态管理（FR-14）

| ID | 场景 | 步骤/输入 | 期望 | 级别 | 自动化 |
|---|---|---|---|---|---|
| TC-ROOM-01 | 房态看板 | GET /api/staff/rooms | 200；30 间；状态汇总正确；在住订单摘要 | P0 | 集成+E2E |
| TC-ROOM-02 | 标记待清洁 | available → cleaning | 200；看板更新；审计 | P1 | 集成 |
| TC-ROOM-03 | 标记维修 | available → maintenance，无超售 | 200；可售量减 1；审计 | P0 | 集成 |
| TC-ROOM-03b | 维修守卫 | 某晚已售 9/10，再改 2 间维修 | 409 INVALID_STATE；房态与订单不变；details 含 date/sold/sellableAfter | P0 | 集成 |
| TC-ROOM-04 | 恢复可用 | maintenance → available | 200；可售量恢复 | P1 | 集成 |
| TC-ROOM-05 | 占用房改状态 | occupied 房间 → cleaning | 409；状态不变 | P0 | 集成 |
| TC-ROOM-06 | 手工设占用 | status=occupied | 400/409；禁止 | P1 | 集成 |
| TC-ROOM-07 | 非法状态 | status=broken | 400 VALIDATION_ERROR | P2 | 集成 |
| TC-ROOM-08 | 备注保存 | 备注 200 字符 | 200；回显正确 | P2 | 集成 |

### 5.8 价格日历（FR-15）

| ID | 场景 | 步骤/输入 | 期望 | 级别 | 自动化 |
|---|---|---|---|---|---|
| TC-RATE-01 | 店长查看 | from T 至 T+6 | 200；每房型每日价格；周末标记；默认价正确 | P0 | 集成+E2E |
| TC-RATE-02 | 批量改价 | T+10～T+12，79800 | 200 updated=3；查询为新价；审计 | P0 | 集成+E2E |
| TC-RATE-03 | 停售 | 区间 stopSell=true | 200；availability 返回 STOP_SELL | P0 | 集成+E2E |
| TC-RATE-04 | 恢复销售 | stopSell=false | 200；可订恢复 | P1 | 集成 |
| TC-RATE-05 | 价格下限 | 9999 | 400 VALIDATION_ERROR | P1 | 集成 |
| TC-RATE-06 | 价格上限 | 1000001 | 400 | P2 | 集成 |
| TC-RATE-07 | 跨度 92 天 | T～T+91 | 200 | P1 | 集成 |
| TC-RATE-08 | 跨度 93 天 | T～T+92 | 400 | P1 | 集成 |
| TC-RATE-09 | 过去日期改价 | T-1 | 400 | P1 | 集成 |
| TC-RATE-10 | 前台访问 | frontdesk 调用 | 403 | P0 | 集成 |
| TC-RATE-11 | 非法房型 | 9999 | 404 | P2 | 集成 |

### 5.9 看板与日报（FR-08、FR-16）

| ID | 场景 | 步骤/输入 | 期望 | 级别 | 自动化 |
|---|---|---|---|---|---|
| TC-DASH-01 | 看板结构 | GET /api/staff/dashboard | 200；字段齐全；数字自洽（arrivals/roomStatus/trend） | P0 | 集成+E2E |
| TC-DASH-02 | 到店统计 | 今日 confirmed + checked_in + checked_out | expected 覆盖三类（含已到店），checkedIn 按今天实际入住；expected ≥ checkedIn | P0 | 集成 |
| TC-DASH-03 | 房态与入住率 | 占用 8，30 间中 1 间维修 | sellableRooms=29；rate≈0.276；分母排除维修房 | P0 | 集成 |
| TC-DASH-04 | 营收口径 | 今日押金+尾款 | revenueToday 等于支付流水合计 | P1 | 集成 |
| TC-DASH-05 | 空数据日 | 新库无订单 | 返回 0，不报错 | P1 | 集成 |
| TC-REPORT-01 | 默认 7 天 | from T-6 to T | 200；days=7；合计=逐日之和；每日含 sellableRooms | P0 | 集成 |
| TC-REPORT-02 | 历史区间 | 含历史退房订单 | 间夜/收入/入住率可对账 | P0 | 集成 |
| TC-REPORT-03 | 跨度 93 天 | 400 | P1 | 集成 |
| TC-REPORT-04 | 前台访问 | 403 | P0 | 集成 |
| TC-REPORT-05 | 计数口径 | 构造提前入住/延后退房/取消/未到店 | arrivals 按 check_in、departures 按 check_out、取消/未到店按事件日；计数一致 | P1 | 集成 |

### 5.10 安全（NFR-05）

| ID | 场景 | 步骤/输入 | 期望 | 级别 | 自动化 |
|---|---|---|---|---|---|
| TC-SEC-01 | 密码存储 | 查看 staff_users | scrypt 格式，无明文 | P0 | 白盒 |
| TC-SEC-02 | PII 脱敏 | 公开详情/列表/日志 | 手机号/证件号按规则脱敏；姓名不脱敏；日志无明文 | P0 | 黑盒+白盒 |
| TC-SEC-03 | 证件加密 | 数据库 guest_id_no_enc | 密文 `v1.` 前缀；无明文 | P0 | 白盒 |
| TC-SEC-04 | SQL 注入 | 关键词 `' OR 1=1 --` | 无异常、无越权数据 | P0 | 安全 |
| TC-SEC-05 | XSS | 姓名/备注 `<script>` | 前端按文本渲染，不执行；无弹窗 | P0 | E2E |
| TC-SEC-06 | CSP/安全头 | 首页响应 | CSP、X-Frame-Options、nosniff、Referrer-Policy 存在 | P1 | 黑盒 |
| TC-SEC-07 | 越权订单 | 前台访问店长接口/改他人订单 | 403 | P0 | 集成 |
| TC-SEC-08 | 限流 | 下单 11 次/分 | 429 + Retry-After | P1 | 安全 |
| TC-SEC-09 | Cookie 属性 | 登录响应 | HttpOnly、SameSite=Strict、Path=/ | P0 | 集成 |
| TC-SEC-10 | 错误不泄密 | 触发 500 | 无堆栈/SQL/路径 | P1 | 黑盒 |

### 5.11 可观测与部署（FR-18、FR-19）

| ID | 场景 | 步骤/输入 | 期望 | 级别 | 自动化 |
|---|---|---|---|---|---|
| TC-OPS-01 | 健康检查 | GET /api/health | 200 status=ok db=ok | P0 | 黑盒 |
| TC-OPS-02 | 指标鉴权 | 无 token / 有 token | 401 / 200 Prometheus 文本 | P0 | 黑盒 |
| TC-OPS-03 | 业务指标 | 下单/入住后抓取 | 对应计数增加 | P1 | 黑盒 |
| TC-OPS-04 | 请求日志 | 请求后看日志 | JSON 含 requestId、route、status、耗时；无 PII | P1 | 运维 |
| TC-OPS-05 | 一键启动 | setup + start | 180 秒内健康；打印账号与地址 | P0 | 运维 |
| TC-OPS-06 | 停止/重启 | stop/start | 正常退出；数据保留 | P0 | 运维 |
| TC-OPS-07 | 备份恢复 | backup → 改数据 → 恢复 | 恢复后数据与备份一致 | P0 | 运维 |
| TC-OPS-08 | 静态回落 | 直接访问 /staff/orders | 返回 index.html，不 404 | P0 | 黑盒 |
| TC-OPS-09 | API 404 | GET /api/nope | JSON 404，不回落 HTML | P1 | 黑盒 |
| TC-OPS-10 | 优雅停机 | 运行中 SIGTERM | 进程退出，无错误日志 | P2 | 运维 |
| TC-OPS-11 | 备份权限 | 执行 backup.sh 后 stat | `data/backups` 0700；备份文件 0600 | P1 | 运维 |
| TC-OPS-12 | 启动耗时 | 已构建后 stop/start | 健康检查 ≤15s（实测约 1.12s） | P1 | 运维 |

### 5.12 端到端用户旅程（ego 浏览器）

| ID | 角色 | 旅程 | 关键断言 | 截图 |
|---|---|---|---|---|
| TC-E2E-01 | 宾客 | 首页 → 查询 T+7～T+9 → 房型列表 → 详情 → 填单 → 成功页 | 价格逐夜正确；订单号生成；成功页信息完整 | 首页/列表/详情/表单/成功 |
| TC-E2E-02 | 宾客 | 订单查询 → 取消 | 状态「已取消」；库存恢复；时间线更新 | 查单/取消确认/取消后 |
| TC-E2E-03 | 宾客 | 入住日当天取消 | 提示「请联系前台」，状态不变 | 错误提示 |
| TC-E2E-04 | 前台 | 登录 → 看板 → 办理入住（选房/证件/押金）→ 房态 | 订单「在住」；房间「占用」；看板在住 +1 | 登录/看板/入住/房态 |
| TC-E2E-05 | 前台 | 退房 | 订单「已退房」；房间「待清洁」 | 订单详情/退房后 |
| TC-E2E-06 | 前台 | 未到店 / 员工取消 / 散客入住 | 状态与库存正确 | 对应页面 |
| TC-E2E-07 | 店长 | 改价 → 宾客侧价格变化；停售 → 不可订 | 新价与停售即时生效；历史订单不变 | 价格日历/宾客列表 |
| TC-E2E-08 | 店长 | 日报与看板 | 数字与订单/支付对得上 | 日报 |
| TC-E2E-09 | 权限 | 前台登录后访问 /staff/rates | 无权限提示或跳转，不显示数据 | 权限页 |
| TC-E2E-10 | 响应式 | 375px 首页+预定+员工登录 | 无横向滚动；CTA 可达；表单可填 | 移动端 3 张 |
| TC-E2E-11 | 安全 | 姓名输入 `<img src=x onerror=alert(1)>` | 仅显示文本，无脚本执行 | 订单详情 |
| TC-E2E-12 | 可访问性 | 键盘 Tab 完成登录与查询 | 焦点可见、顺序合理、可提交 | 焦点截图 |

### 5.13 非功能（NFR）

| ID | 指标 | 方法 | 通过标准 |
|---|---|---|---|
| TC-PERF-01 | 可订查询 p95 | autocannon 50 连接 30s 打 `/api/availability` | p95 ≤150ms；错误率 0 |
| TC-PERF-02 | 普通接口 p95 | 房型列表/健康检查 | p95 ≤100ms |
| TC-PERF-03 | 首页 LCP | 浏览器 PerformanceObserver（本地生产构建） | ≤2.5s |
| TC-PERF-04 | JS 体积 | `du` 构建产物 gzip | ≤300KB |
| TC-PERF-05 | 内存 | 压测后 5 分钟采样 RSS | ≤200MB |
| TC-PERF-06 | CPU 空闲 | 空闲 2 分钟采样 | ≤3% |
| TC-PERF-07 | 启动时间 | start 至健康 | ≤180s（冷启动含构建）；已构建 ≤15s |
| TC-PERF-08 | 数据体积 | data 目录 | ≤50MB |
| TC-CONC-01 | 防超卖 | 50 并发抢最后 1 间 | 1 成功、49 个 409；订单数 +1；库存 0 |
| TC-CONC-02 | 重复入住 | 同订单 20 并发 check-in | 1 成功；房间只占一次；部分唯一索引兜底 |
| TC-CONC-03 | 幂等 | 同键 20 并发下单 | 1 条订单 |
| TC-A11Y-01 | 对比度 | 浏览器取色计算 | 正文 ≥4.5:1 |
| TC-A11Y-02 | 键盘/焦点 | 手工 | 可完成主流程；焦点可见 |
| TC-A11Y-03 | 减少动效 | 模拟 prefers-reduced-motion | 无位移动画 |
| TC-A11Y-04 | 语义 | 检查 label/alt/aria | 表单有标签、图片有 alt |

## 6. 并发测试方案（关键）

**准备**：构造 T+10 单晚、某房型可售量恰为 1（其余同日订单占满），记录订单基数。

**执行**：50 个独立 HTTP 请求同时创建订单（不同幂等键、合法入住人），服务端同时处理。

**断言**：
1. HTTP 201 恰好 1 个；409 `SOLD_OUT` 49 个；
2. 数据库该日该房型占用间数 = 可售量；无负剩余；
3. 订单表新增 1 条；无重复订单号；
4. 服务日志无 500；响应时间合理；
5. 重复执行 3 轮，结果稳定。

**重复入住**：同一订单 20 并发 check-in，1 个 200，其余 409；`order_rooms` 与房间状态只写一次。

## 7. 白盒检查点

- `apps/server/app/dates.py`：闰年、月末、跨年、时区边界（23:59 UTC 对应次日 08:00）。
- `apps/server/app/pricing.py`：周末判定（周五/周六夜）、0.15 舍入、价格覆盖缺失日、间数乘法。
- `apps/server/app/availability.py`：多订单重叠取逐夜最大、停售优先、容量不足、售罄边界（剩余=请求）、当天 cleaning 排除。
- `apps/server/app/order_state.py`：全状态×全操作矩阵。
- `apps/server/app/security.py` + `dependencies.py`：签名篡改、过期、会话撤销、错误角色、密码校验。
- `apps/server/app/masks.py` + `security.py`：遮罩长度边界（短证件号）、AES-GCM 加密解密回环。
- `apps/server/app/services/*`：事务回滚、条件更新 changes、事件与审计同事务。
- SQL：全部参数化；动态筛选白名单；无字符串拼接用户输入。
- 覆盖率：`pnpm test:coverage`（pytest-cov），领域层行 ≥80%、分支 ≥75%；未覆盖分支逐条说明（实测行 92.87%、分支 79.75%）。

## 8. 缺陷分级与处理

| 级别 | 定义 | 处理 |
|---|---|---|
| P0 阻断 | 数据错误/超卖/越权/核心流程不可用/安全问题 | 立即修复，修复后全量回归 |
| P1 严重 | 主要功能错误、状态不一致、明显错误提示缺失 | 本轮修复，回归相关模块 |
| P2 一般 | 边缘场景、样式错位、文案问题 | 本轮尽量修复；未修记录已知限制 |
| P3 建议 | 优化体验、增强 | 记录优化清单，不阻断交付 |

## 9. 进入与退出标准

**进入**：架构评审通过、详细设计评审通过、接口契约冻结、构建可启动、测试环境就绪。

**退出**：
1. P0/P1 用例 100% 通过；P2 通过率 ≥95% 且遗留有记录；
2. 并发与性能门槛达标；
3. 覆盖率达标；
4. E2E 12 条旅程全部通过并有截图；
5. 无 P0/P1 缺陷；
6. 测试报告、证据、已知限制完成，并通过测试效果验收评审。

## 10. 执行记录与证据

- 测试报告：`docs/04-testing/TEST-REPORT.md`（逐项结果、失败复现、修复记录）。
- 命令输出：`docs/04-testing/evidence/*.txt`。
- 压测数据：`docs/04-testing/evidence/perf-*.json`。
- E2E 截图：`docs/assets/screenshots/*.png`，报告中逐图引用。
- 覆盖率：`apps/server/coverage/index.html` + 报告摘要。

## 11. 附录：FR 覆盖索引

| 需求 | 主要用例 | 其他证据 |
|---|---|---|
| FR-01 首页 | E2E-01、TC-A11Y-01~04 | 截图 01/18、前端构建 |
| FR-02 房型列表/详情 | TC-AVAIL-01~03、E2E-01 | 截图 02/03 |
| FR-03 可订查询/逐夜价 | TC-AVAIL-04~14、TC-ORDER-12 | 截图文档、p95 压测 |
| FR-04 创建预定/快照/幂等 | TC-ORDER-01~15、TC-CONC-01/03 | 黑盒 52/52（3 次）、截图 04/05 |
| FR-05 订单查询 | TC-LOOK-01~04、TC-SEC-02 | 截图 06/19 |
| FR-06 宾客取消 | TC-CANCEL-01~07、TC-CONC | 截图 20/21 |
| FR-07 员工登录/会话/权限 | TC-AUTH-01~12、TC-SEC-09 | 截图 07/23/24 |
| FR-08 今日看板 | TC-DASH-01~05 | 截图 08 |
| FR-09 订单检索/详情 | TC-STAFF-01~05、TC-SEC-02 | 截图 09/12 |
| FR-10 办理入住/分房 | TC-CHECKIN-01~13、TC-CONC-02 | 截图 10/11 |
| FR-11 办理退房/结算 | TC-STAY-01~04、TC-STAY-13/14 | 截图 12/13 |
| FR-12 未到店/员工取消 | TC-STAY-05~09、TC-STAY-07b | 黑盒第 6 组 |
| FR-13 散客入住 | TC-STAY-10~12 | 黑盒第 6 组 |
| FR-14 房态管理 | TC-ROOM-01~08、TC-ROOM-03b | 截图 14 |
| FR-15 价格日历/停售 | TC-RATE-01~11、E2E-07 | 截图 15/16 |
| FR-16 经营日报 | TC-REPORT-01~05、E2E-08 | 截图 17 |
| FR-17 审计事件 | TC-OPS-04、TC-SEC-02、pytest 审计用例 | 事件时间线、audit_logs |
| FR-18 可观测 | TC-OPS-01~04、TC-OPS-09 | 健康三端点、指标、日志 |
| FR-19 演示数据/一键部署 | TC-OPS-05~07、备份恢复演练 | setup/start/stop/restore 证据 |
| FR-20 响应式/可访问性 | TC-A11Y-01~04、E2E-10/12 | 截图 18/22/23、390/768/1200 检查 |

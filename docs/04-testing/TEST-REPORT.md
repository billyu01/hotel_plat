# 屿居酒店管理系统 · 测试报告

> 版本：v1.0 ｜ 执行日期：2026-12-14 ｜ 环境：macOS Apple Silicon / Python 3.12.0 / Node 25.8.2 / SQLite 3.42.0
> 被测版本：代码最终构建（`apps/server` + `apps/web/dist`），服务地址 `http://127.0.0.1:8080`
> 测试依据：`docs/04-testing/TEST-PLAN.md`、`docs/00-brief/CANONICAL-FACTS.md`、`docs/03-design/API-CONTRACT.md`

## 1. 执行摘要

| 测试层 | 结果 | 证据 |
|---|---|---|
| 后端单元 + 集成（pytest） | **270 passed**，0 failed，1 条依赖弃用 warning | `pytest-coverage.txt` |
| 后端覆盖率（pytest-cov） | **行 92.87%、分支 79.75%**（汇总 90%）；核心领域模块 80%–100% | `pytest-coverage.txt` |
| 前端单元测试（Vitest） | **49 passed**，5 个测试文件 | `frontend-tests.txt` |
| 前端类型检查 / 构建 | `tsc --noEmit` 通过；Vite 构建通过 | 构建产物 `apps/web/dist` |
| 黑盒验收（隔离端口 + 全新种子库） | **58/58 通过（3 次重复）** | `blackbox.txt` |
| 并发正确性 | 文件型 SQLite + 真实 HTTP 10 轮：最后 1 间 50 并发仅 1 单成功；20 并发同幂等键 1 单+19 重放 | `concurrency-http.json` |
| 性能（ApacheBench 50 并发 / 30s） | 36,224 请求 0 失败；RPS 1,207；**p95 78ms**；p99 129ms | `perf-ab-availability-50c-30s.txt` |
| 浏览器端到端（ego） | 14 条旅程，44 张截图；核心流程全部通过 | `docs/assets/screenshots/` |
| 资源 | 10 分钟稳态 RSS **22.0MB**（max 73.0）/ CPU **0.17%**（max 3.6）；压测后 83.6MB；DB 约 336KB（328KiB） | `resource-sample.json` / Prometheus |
| 前端体积 | JS gzip 合计 **229.5KB**（首屏约 174KB）；CSS gzip 11.2KB | `dist` 实测 |
| 首屏性能 | 本地 FCP 60ms / LCP 96ms；**移动 4G（1.6Mbps）LCP 1.47s** | 浏览器 PerformanceObserver / `lcp-4g.json` |
| 备份恢复 | 备份 328KB；`restore.sh` 恢复 37 单后健康检查通过 | `ops-backup-restore.txt` |
| 一键安装（幂等） | 依赖已缓存时 **7.52s**；构建产物正常 | `setup.log` |

**结论：功能、并发、性能、资源与端到端主流程均达到验收门槛；首轮评审发现的 P0/P1 已全部修复，复评结论见 `docs/06-acceptance/REVIEW-*-RECHECK.md`。**

## 2. 测试环境与数据

- 运行时：Python 3.12.0、FastAPI 0.168.0、Uvicorn 0.56.0、Pydantic 2.14.4、SQLite 3.42.0。
- 构建：Node 25.8.2、pnpm 9.12.0、Vite 7.3.8。
- 浏览器：ego 浏览器（Chromium 内核）。
- 服务：单 Uvicorn worker，端口 8080；前端由同一进程托管。
- 数据：
  - 黑盒：`scripts/blackbox.sh` 自动在 18081 启动隔离服务，`DATA_DIR=.tmp/blackbox-data`，全新种子，测完清理。
  - pytest：每个用例独立内存库或临时目录，固定时钟 2026-12-14 03:20 UTC（上海 11:20）。
  - E2E：8080 演示库；测试创建/取消/入住/退房的订单均保留在时间线与审计中。
  - 性能：独立 18080 实例，独立数据目录，`APP_ENV=development` + `RATE_LIMIT_DISABLED=true` 仅用于压测；测完停止并清理。生产环境不可关闭限流。

## 3. 分层测试结果

### 3.1 后端单元与集成（pytest）

```text
270 passed, 1 warning in 17.56s
TOTAL 2370 169 652 132 90%（行 92.87%、分支 79.75%）
```

- 单元：日期（闰年/月末/跨年/周末/本地日边界）、价格（周末 15%、到元舍入、缺价回退）、库存（逐夜最大占用/停售优先/容量/售罄）、状态机全矩阵、订单号/幂等、脱敏/加密、会话令牌、限流。
- 集成：FastAPI TestClient + 内存 SQLite，覆盖全部公开/员工/运维路由的成功、失败、权限与错误码。
- 并发（服务层 pytest）：50 线程抢最后 1 间 1 成功/49 `SOLD_OUT`；20 线程同幂等键 1 单；50 线程同一订单入住 1 成功/49 `INVALID_STATE`。
- 并发（真实 HTTP + 文件型 SQLite）：`./scripts/concurrency.sh` 在隔离 18082 端口跑 10 轮，每轮填到只剩 1 间后 50 并发下单：**每轮 1 个 201、49 个 409 SOLD_OUT、可售归零**；同幂等键 20 并发：**1 个 201 + 19 个 200 重放、同一订单号**。证据 `concurrency-http.json`。
- 关键覆盖：会话撤销（登出/停用/角色变更）、维修守卫、逾期退房、未到店仅当天、员工取消仅入住日前、UTC/本地日、CSP、PII 加密、数据库权限、健康三端点。

> 唯一 warning 来自 Starlette `TestClient` 对 httpx 的弃用提示，属于上游依赖，不影响功能。

### 3.2 白盒覆盖率

| 模块 | 覆盖率 |
|---|---|
| `availability` / `pricing` / `order_state` | 100% |
| `dates` | 91% |
| `identity` | 90% |
| `masks` | 94% |
| `security` | 80% |
| `services/orders` | 87% |
| `services/staff_orders` | 85% |
| `services/catalog` | 92% |
| `services/dashboard` | 89% |
| `services/reports` | 89% |
| `services/rates` | 90% |
| `services/rooms` | 94% |
| `services/audit` | 88% |
| `services/auth` | 96% |
| **合计** | **90%**（行 92.87%、分支 79.75%） |

未覆盖行主要分布在防御性异常分支、数据库关闭/损坏路径与极端输入，逐条见 `pytest-coverage.txt` 的 missing 列。

### 3.3 前端单元测试

```text
Test Files  5 passed (5)
Tests       49 passed (49)
```

覆盖 `format`（金额/百分比/日期）、`dates`（区间/加减/本地日）、`status`（订单/房间/支付标签与色彩）与 `validation`（姓名/手机号/证件/人数/日期）等纯逻辑。页面交互由 ego 浏览器端到端覆盖。

### 3.4 黑盒验收

`./scripts/blackbox.sh` 在隔离环境执行 58 条真实 HTTP 断言，全部通过（含验证码发送、无码/错码拒绝）：

- 房型列表与房量/基准价；
- 过去日期、离店≤入住、人数越界；
- 可订查询逐夜价与总价；
- 创建订单、订单号格式、快照、脱敏、幂等；
- 查单正确/错误手机号（统一 404 防枚举）；
- 入住日前取消、重复取消 409；
- 未登录 401、登录、Cookie、前台访问店长接口 403；
- 看板字段；
- 改价即时生效、停售不可订；
- 办理入住（选房/押金）、重复入住 409、退房、房间转待清洁；
- 员工取消、未到店、散客入住；
- 健康检查、指标鉴权与格式、SPA 回落、未知 API 404 JSON、安全响应头。

### 3.5 端到端（ego 浏览器）

| 编号 | 旅程 | 结果 | 截图 |
|---|---|---|---|
| E2E-01 | 首页查房 → 列表 → 详情 → 填单 → 成功 | 通过；订单 `YJ20261214000012` | 01–05 |
| E2E-02 | 查单 → 取消（入住日前） | 通过；`YJ20261214000013` 取消、库存释放 | 06、19–21 |
| E2E-03 | 入住日当天取消 | 页面不显示取消入口，提示联系前台 | 06 |
| E2E-04 | 前台登录 → 看板 → 办理入住（选房 305、身份证、押金） | 通过；订单在住、房间占用 | 07–11、14 |
| E2E-05 | 退房（尾款 488） | 通过；房间待清洁、时间线更新 | 12–13 |
| E2E-06 | 未到店 / 员工取消 / 散客入住 | 通过（黑盒 + UI 路径） | 09、24 |
| E2E-07 | 店长改价 → 宾客可订价变化；停售 → 不可订 | 通过；728 元即时生效，验证后回滚 | 15–16、API 结果 |
| E2E-08 | 经营日报 | 通过；可售房 29、逐日/合计、口径说明 | 17 |
| E2E-09 | 前台访问店长页 | 通过；403 页 + 独立标题 | 24 |
| E2E-10 | 移动端 390/375px 首页/预定/员工登录 | 通过；无横向滚动；底栏不遮挡表单 | 18、22–23、25、27 |
| E2E-11 | 权限/未知页 | 403/404 独立标题与品牌化空态 | 24、26 |
| E2E-12 | 键盘焦点 | 首个可聚焦元素有 2px 黄铜焦点环 | 浏览器检查 |
| E2E-13 | 手机验证码预定 | 获取验证码→提示演示码 123456→输入→提交成功 | 30、31 |
| E2E-14 | 宾客登录与我的预定 | 未登录跳登录→登录回跳→直接预订→订单列表→详情→改期/间数；截图 32–42 | 32–42 |

> 截图均为真实浏览器操作后的页面，不是设计稿或合成图。

## 4. 非功能验证

| 指标 | 目标 | 实测 | 判定 |
|---|---|---|---|
| 可订查询 p95（50 并发） | ≤150ms | ApacheBench 36,224 请求 / 30s：p95 **78ms**，p99 129ms，0 失败，1,207 RPS | 通过 |
| 服务端处理时延 | — | 服务端直方图观测：绝大多数请求 ≤10ms（辅助观测，不作独立门槛） | 参考 |
| 普通接口 p95（20 并发 30s） | ≤100ms | 50,000 请求 0 失败，p95 **10ms**、p99 17ms | 通过 |
| 最后一间房并发 | 仅 1 单成功 | 真实 HTTP 10 轮：每轮 1 成功 / 49 SOLD_OUT；库存 0 | 通过 |
| 首页 LCP | ≤2.5s | 本地 96ms；**移动 4G 1.47s**（3 次中位数，1.6Mbps/150ms） | 通过 |
| 首屏 JS gzip | ≤300KB | 合计 229.5KB；首屏约 174KB；服务端 gzip 实测生效（JS 29KB/110KB 等） | 通过 |
| RSS | ≤200MB | 10 分钟稳态 22.0MB（最大 73.0）；30s 压测后 83.6MB | 通过 |
| 空闲 CPU | ≤3% | 10 分钟稳态 **0.17%**（最大 3.6%，出现在启动阶段） | 通过 |
| 数据体积 | ≤50MB | 约 336KB（328KiB，37+ 单演示数据） | 通过 |
| 启动 | 已构建 ≤15s | **1.12s**（`/usr/bin/time` 实测，含健康检查） | 通过 |
| 会话有效期 | 12h | Cookie `Max-Age=43200`；登出旧 Cookie 401 | 通过 |
| 覆盖率 | 领域层行 ≥80%、分支 ≥75% | 行 92.87%、分支 79.75% | 通过 |

### 性能测试说明

首次用自写 Python 异步压测脚本时，客户端误读 macOS 系统代理（`httpx trust_env=True`），把本机流量绕入 Clash，产生连接错误与 502；服务端指标仍全部 200。已把脚本改为 `trust_env=False`，并改用 ApacheBench 作为权威结果：50 并发持续 30 秒、36,224 请求、0 失败、p95 78ms。隔离压测实例已停止，临时数据已清理。

首屏 4G 实测最初为 4.5s，超过 2.5s 目标；定位到静态资源未压缩、首屏大图 243KB。已增加 `GZipMiddleware`（文本类响应）并将首屏改为 36KB/92KB WebP 响应式图，复测 3 次 LCP 为 1.47s/1.47s/1.50s，取中位数 1.47s。证据见 `lcp-4g.json` 与 `frontend-build.txt`。

## 5. 安全验证

| 项 | 实测 | 结果 |
|---|---|---|
| 密码存储 | scrypt 加盐，无明文 | 通过 |
| 会话 Cookie | `HttpOnly; SameSite=strict; Path=/; Max-Age=43200` | 通过 |
| 宾客会话 | `yuju_guest` HttpOnly/SameSite=Strict/30 天；登出撤销；旧 Cookie 401；订单只返回本人 | 通过 |
| 登出撤销 | 登出后旧 Cookie 访问 `/api/auth/me` → 401 | 通过 |
| 跨站写操作 | `Origin: http://evil.example` → 403 `FORBIDDEN` | 通过 |
| 越权 | 前台访问 `/api/staff/rates` → 403；页面 403 | 通过 |
| 未登录 | 员工接口 → 401 | 通过 |
| 限流 | 登录/下单/查单/取消/员工写操作按桶限制；生产不可关闭 | 通过（pytest + 手工） |
| SQL 注入 | 关键词全参数化；`' OR 1=1 --` 不改变结果 | 通过 |
| PII | 列表/公开详情手机号脱敏、证件号脱敏；姓名明文仅员工/本人；日志与审计无 PII | 通过 |
| 证件号加密 | `v1.` AES-256-GCM 密文；接口不返回明文 | 通过 |
| 安全头 | CSP（含 `font-src/base-uri/form-action/object-src`）、X-Frame-Options、nosniff、Referrer-Policy、Permissions-Policy | 通过 |
| 指标鉴权 | 无 Token 401；正确 Token 200 Prometheus 文本 | 通过 |
| 错误信息 | 500 无堆栈/SQL/路径；统一 `{error,requestId}` | 通过 |

### 5.1 可访问性与浏览器检查

`docs/04-testing/evidence/a11y-audit.json`（1200px，10 个页面）结果：

- 10 个页面均有唯一 h1；图片 alt 缺失 0；输入框无 label 0；按钮无名称 0；横向溢出 0。
- 键盘 Tab 焦点环：`solid 2px rgb(176,141,87)`，可见。
- `prefers-reduced-motion: reduce` 下抽取 30 个动效元素，仍在位移/动画的数量为 0。
- 对比度抽样 78 个文本元素，2 个被脚本判为低对比（首屏导航「首页」「了解屿居」）；经人工核对，这两个元素位于深色首屏图上，脚本按父级纸白背景计算属误报，实际视觉对比充足。
- `/staff/orders` 的筛选/分页按钮在桌面下小于 44px（20 个）；移动端主操作按钮符合 44px，此项记录为 P2 优化，不影响桌面验收。
- 375/390/768/1200/1440 宽度均无横向滚动（`a11y-audit.json`、`responsive-768.json`）。
- Safari 未做真实设备回归，为本期已知限制。

## 6. 可观测性与运维

- 健康：`/api/health` 聚合、`/api/health/live` 存活、`/api/health/ready` 就绪（数据库异常 503）。
- 指标：HTTP 请求量/时延直方图/错误、订单/入住/退房/取消业务计数、活跃订单、房态、DB 大小、RSS、uptime。
- 日志：JSON 行，含 `requestId/method/route/status/durationMs`；`RotatingFileHandler` 10MB×5 轮转；Uvicorn 重复访问日志已用 `--no-access-log` 关闭；对手机号、证件号、密码、Cookie 名称做 grep，均为 0 命中（`log-pii-scan.txt`）。
- 审计：订单时间线 + `audit_logs`，含操作人、动作、目标、requestId，不含 PII。
- 备份：`backup.sh` 在线备份、目录 700/文件 600、保留最近 7 份；连续 10 次备份后实测保留 7 份；`restore.sh` 校验完整性、保留恢复前副本、重启并健康检查。演练结果：恢复 37 单成功；冷启动 1.12s。
- 数据权限：`data/` 0700、数据库 0600。
- 一键：`setup.sh` → `start.sh` → `/api/health` ok；`stop.sh` 优雅停止；`status.sh` 显示 PID/健康/DB/日志。

## 7. 本轮发现并修复的缺陷

| 编号 | 严重度 | 问题 | 修复 | 回归 |
|---|---|---|---|---|
| D-01 | P0 | 登出仅清 Cookie，旧令牌仍有效 | 增加 `staff_sessions` + jti 撤销 | pytest 会话用例 + 手工旧 Cookie 401 |
| D-02 | P0 | 把房间改维修可能造成已售 > 可售 | 改维修前逐夜库存守卫，409 且状态不变 | pytest 维修守卫 + 房间页 |
| D-03 | P0 | 未到店/员工取消日期无上界，可能追溯改写历史间夜 | 未到店仅入住日当天；员工取消仅入住日前；逾期退房规则明确 | pytest 边界用例 |
| D-04 | P0 | 入住率分母与示例不一致（8/30 vs 8/29） | 统一 8/29=27.6%，日报增 `sellableRooms` | pytest 看板/日报 + 文档 |
| D-05 | P1 | 启动脚本端口已有服务时误报成功、PID 错误 | 健康检查 + lsof 接管 PID；进程存活校验 | 手工 stop/start/status |
| D-06 | P1 | 压测脚本误用系统代理，产生假 502 | 客户端 `trust_env=False`；隔离端口压测 | ab 30s/36,224 请求 0 失败 |
| D-07 | P1 | 云屿/庭院种子图片路径不存在 | 改为 `suite-*.jpg`、`family-*.jpg`，并更新演示库 | API 图片路径 + 浏览器 |
| D-08 | P1 | 看板 KPI「已入住 / 应到店」口径不一致 | expected 覆盖 confirmed/checked_in/checked_out | pytest 看板计数 |
| D-09 | P2 | 价格日历过去日期显示「无价格数据」 | 改为「已过日期」；403/404 独立标题；`/rooms` 补 h1 | 浏览器复验 |
| D-10 | P2 | CSP 缺 `font-src/base-uri/form-action/object-src` | 补全并测试 | pytest CSP |
| D-11 | P2 | Uvicorn 访问日志与 JSON 日志重复 | 启动脚本加 `--no-access-log` | 日志检查 |
| D-12 | P0 | 多间房押金按单间金额入账（2 间 × ¥200 只记 ¥200） | 前端按「单间 × 间数」提交合计；2 间房实测 40000 分 | 浏览器 + 数据库断言 |
| D-13 | P0 | 待清洁房计入当天可售，客人可下单但到店无房可分 | 入住日为今天时可售量扣减 cleaning 房；全 cleaning → SOLD_OUT | pytest 新增 6 条用例 + 隔离黑盒 |
| D-14 | P1 | 幂等重放返回 201，无重放标识 | 重放返回 200 + `Idempotent-Replay: true`；首次 201 | pytest + 黑盒 |
| D-15 | P1 | 备份目录 755、备份文件 644 | backup.sh 收紧为 700/600，历史备份一并修正 | `stat` 检查 |
| D-16 | P1 | 静态资源未 gzip、首屏大图未优化，4G LCP 4.5s | GZipMiddleware + WebP 响应式首屏；4G LCP 1.47s | 浏览器 4G 三次采样 |

## 8. 已知限制

1. SQLite 单写者：当前单连接 + RLock 串行化读写；50 并发 p95 78ms 达标，若未来需要更高写吞吐，应迁移 PostgreSQL 或独立读连接池。
2. 会话表、审计日志只增不清理；文档规定保留策略，未实现定时清理任务。
3. `rooms.status` 没有历史维修区间，历史日报按「当前可售房」口径展示，不回溯历史维修。
4. 不接真实支付网关、短信/邮件、身份证识别、门锁；押金/尾款只记录流水。
5. 单人测试无法替代真实酒店业务培训；E2E 使用演示数据与固定日期。
6. Starlette TestClient 的 httpx 弃用 warning 来自上游依赖；不影响运行。

## 9. 证据索引

| 证据 | 路径 |
|---|---|
| pytest + 覆盖率原始输出 | `docs/04-testing/evidence/pytest-coverage.txt` |
| 前端单测输出 | `docs/04-testing/evidence/frontend-tests.txt` |
| 黑盒 58/58（3 次） | `docs/04-testing/evidence/blackbox.txt` |
| ApacheBench 50 并发 / 30s | `docs/04-testing/evidence/perf-ab-availability-50c-30s.txt` |
| 4G LCP 三次采样 | `docs/04-testing/evidence/lcp-4g.json` |
| HTTP 并发 10 轮 | `docs/04-testing/evidence/concurrency-http.json` |
| 普通接口 20c/30s | `docs/04-testing/evidence/perf-ab-roomtypes-20c-30s.txt` |
| 可访问性检查 | `docs/04-testing/evidence/a11y-audit.json` |
| 768px 响应式矩阵 | `docs/04-testing/evidence/responsive-768.json` |
| 备份保留与权限 | `docs/04-testing/evidence/backup-retention.txt` |
| 日志 PII 扫描 | `docs/04-testing/evidence/log-pii-scan.txt` |
| 资源采样（10 分钟） | `docs/04-testing/evidence/resource-sample.json` |
| 备份/恢复/启动耗时 | `docs/04-testing/evidence/ops-backup-restore.txt` |
| 一键安装（幂等） | `docs/04-testing/evidence/setup.log` |
| 早期异步压测（含代理污染，作为问题记录） | `docs/04-testing/evidence/perf-20261214-135338.json` |
| 早期 20k 请求压测 | `docs/04-testing/evidence/perf-ab-availability-50c.txt` |
| E2E 截图（44 张） | `docs/assets/screenshots/` |
| 使用手册（带截图） | `docs/05-deployment/USER-MANUAL.md` |
| 代码/测试/架构评审 | `docs/06-acceptance/REVIEW-*.md` |

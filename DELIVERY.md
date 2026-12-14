# 屿居 YUJU HOTEL · 项目交付说明

> 交付日期：2026-12-14 ｜ 项目：带前后端的酒店预定、订单查询、办理入住系统
> 本文档回答七件事：代码在哪里、与 AI 的原始对话、用到的 Skill、使用的 Agent、产品效果、过程文档、实现思路与技术亮点。

---

## 1. 完整可运行代码

**GitHub 仓库：<https://github.com/billyu01/hotel_plat>**

- 默认分支：`main`
- 技术栈：**Python 3.12 + FastAPI + Uvicorn + SQLite（WAL）**；前端 **React 19 + Vite + Tailwind CSS 4**；单进程、同源部署。
- 启动方式：

```bash
git clone https://github.com/billyu01/hotel_plat.git
cd hotel_plat
./scripts/setup.sh     # 检查环境、安装依赖、生成 .env、构建前端
./scripts/start.sh     # 启动，默认 http://127.0.0.1:8080
./scripts/status.sh    # 健康检查
./scripts/stop.sh      # 停止
```

- 演示账号：
  - 前台：`frontdesk / Frontdesk@2026`
  - 店长：`manager / Manager@2026`
  - 宾客：任意合法手机号 + 验证码 `123456`（演示短信通道）
- 运行要求：Python 3.12+、Node.js 20.19+（仅构建前端）、pnpm 9+。

---

## 2. 与 AI 沟通的原始会话记录

> 说明：这里只列**人类发出的原始需求**，按时间顺序排列；已过滤系统提示、看门狗提醒、子智能体完成通知、工具输出和会话压缩摘要。**本次“提交 GitHub + 生成文档”的请求按要求不列入。**

### 2.1 首条需求

> 需求：做一个包含预定功能、订单查询、办理入住的带前后端的酒店系统
>
> 驱动子智能体进行分工，总指挥（做好需求规划、方案设计、子智能体规划调度、核心设计）、开发（按照方案进行开发落地，进行单元测试、黑盒、白盒测试、端到端测试验证）、验收（文档验收、方案评审验收、代码评审、测试效果验收等，并给出优化意见，做好质量把关）
>
> 使用superpower进行需求头脑风暴，梳理好需求，整理PRD和sprc，梳理各类可能的用户角色和业务流程、需求树等等。
>
> 进行系统架构设计，包括不限于 需求分析、核心业务流程、领域建模、逻辑架构设计、物理架构设计、核心技术方案调研、技术选型、非功能特性、组件清单、通信协议等等，使用diagram design进行绘制相关图和时序图，一个html做好系统架构设计文档，需要通过高级系统架构师评审，并能够指导项目落地
>
> 基于架构设计进行模块拆分，按照架构设计的基础上进行各模块的详细设计，并需要通过评审，并开发落地。沉淀详细设计文档。
>
> 前端设计使用Frontend-Design + impeccable skill，保证设计优美、功能完善、交互友好等等
>
> 梳理好测试用例，覆盖所有场景，进行测试验证，包括但不限于单元测试、黑盒、白盒测试、用户视角端到端测试验证，使用ego浏览器真实使用，满足核心业务流程、要覆盖所有功能需求，同时满足非功能特性，需要进行验收，不完美的地方需要进行优化。
>
> 文档：包括不限于 需求PRD文档、架构设计文档、详细设计文档、测试文档、部署文档、使用手册（带截图）
>
> 部署，构建部署运行包，可使用脚本一键启动，需要注意资源占用情况，尽可能减少资源占用，同时系统需要可观测

### 2.2 “调整服务端为python语言”

- 时间：2026-12-14 11:17
- 原始内容：`调整服务端为python语言`
- 处理：后端从 Node.js/Fastify 切换为 Python 3.12 + FastAPI + Uvicorn + SQLite，保留既有接口契约与数据模型；前后端共享类型、测试、脚本、文档同步更新。

### 2.3 庭院房留白与预定验证码

- 时间：2026-12-14 14:42
- 原始内容：

> 1、官网 庭院家庭房留白太多；
> 2、用户预订需要手机号登录验证，默认验证码为123456，给个tips提示，接口后续接入sms能力

- 处理：
  - 首页庭院家庭房改为整行横向宽卡，消除两侧空白；
  - 增加手机号验证码发送/校验、演示码 123456、输入提示、5 分钟有效期、单次消费、限流与短信 provider 抽象。

### 2.4 普通用户登录与订单管理

- 时间：2026-12-14 14:53
- 原始内容：

> 普通用户也走登录逻辑，预订时检测到未登录跳转到登录页，登录完成后回来，可以直接预订，或者查看预订订单，预订订单无需订单号验证，直接展示订单列表，并支持查看详细和调整

- 处理：
  - 新增宾客验证码登录、30 天 HttpOnly 会话；
  - 未登录访问 `/book/:id` 与 `/orders` 自动跳登录并回跳；
  - 登录后直接预订，不再每单输入验证码；
  - 「我的预定」直接展示本人全部订单，无需订单号；
  - 新增订单详情、取消、调整（改入住/离店日期、改间数，重算价格与库存）。

---

## 3. 使用的 Skill

以下为本次会话中**实际调用并加载**的 Skill（不是仅出现在可用列表里的）：

| Skill | 用途 | 主要产出 |
|---|---|---|
| `using-superpowers` | 会话流程约束：先技能、再行动 | 需求/设计/实现/验收流程 |
| `brainstorming` | 需求头脑风暴与方案比选 | `docs/00-brief/BRAINSTORMING.md`、范围与决策 |
| `writing-architecture-docs` | 架构文档骨架、4+1 视图、DDD、质量门 | `docs/02-architecture/architecture.html` |
| `diagram-design` | 架构图、时序图、状态机等 16 张内联 SVG | 架构文档全部图、`figures.md` |
| `ui-ux-pro-max` | 前端视觉与交互设计参考 | 官网/员工后台视觉、`UI-DESIGN-SYSTEM.md` |
| `ego-browser` | 真实 Chromium 浏览器操作与截图 | 预定、查单、入住、退房、登录、订单调整等 E2E，44 张截图 |
| `test-driven-development` | 后端测试驱动实现 | pytest 用例、覆盖率与回归 |

补充说明：

- 用户提到的 `Frontend-Design`、`impeccable` 在当前环境的技能目录中**没有安装**；前端实际使用可用的 `ui-ux-pro-max`，并以项目内 `docs/03-design/UI-DESIGN-SYSTEM.md` 作为唯一视觉约束。
- `drawing-architecture-diagrams`、`writing-plans`、`systematic-debugging` 等虽然出现在技能目录，但本次没有实际调用，因此不计入上表。

---

## 4. 使用的 Agent

**Agent 框架：DeepSeek Harness（DSH）**，运行模型 `deepseek-flash`。

总指挥 `lead` 负责需求规划、方案设计、子智能体调度、接口契约/数据模型/核心设计、最终验收与合并。实际派出的子智能体：

| 子智能体 | 职责 |
|---|---|
| `requirements` | PRD、SRS、业务规则、角色画像、需求树、术语表 |
| `architect` | 架构 HTML、16 张图、模块卡片、技术选型 |
| `arch-review` | 独立高级架构师评审与复审 |
| `design-review` | 详细设计/接口契约评审与复核 |
| `backend-dev` / `backend-verify` | Python/FastAPI 后端、验证码、宾客登录、订单调整、测试 |
| `frontend-dev` / `frontend-verify` | React 官网、员工后台、登录/订单页面、验证码交互、测试 |
| `code-review` | 独立代码评审（安全、事务、并发、前端） |
| `test-review` | 测试覆盖与证据评审 |
| `docs-review` | 文档完整性与一致性验收 |

所有评审结论、P0/P1 修复记录和复评报告都在 `docs/06-acceptance/`。

---

## 5. 产品效果（截图）

截图统一放在 **`docs/assets/screenshots/`**（共 44 张，含桌面与移动端）。完整目录：<https://github.com/billyu01/hotel_plat/tree/main/docs/assets/screenshots>

### 5.1 官网

| 页面 | 截图 |
|---|---|
| 首页 | [01-home-desktop.png](docs/assets/screenshots/01-home-desktop.png) |
| 「01 / 屿居」改版 | [43-manifesto-desktop.png](docs/assets/screenshots/43-manifesto-desktop.png) |
| 房型列表 | [02-rooms.png](docs/assets/screenshots/02-rooms.png) |
| 庭院家庭房整行宽卡 | [29-courtyard-card-wide.png](docs/assets/screenshots/29-courtyard-card-wide.png) |
| 房型详情 | [03-room-detail.png](docs/assets/screenshots/03-room-detail.png) |
| 预定表单（登录后） | [37-booking-logged-in.png](docs/assets/screenshots/37-booking-logged-in.png) |
| 预定成功 | [38-booking-logged-in-success.png](docs/assets/screenshots/38-booking-logged-in-success.png) |
| 宾客登录 | [32-guest-login.png](docs/assets/screenshots/32-guest-login.png) |
| 我的预定列表 | [33-guest-orders-list.png](docs/assets/screenshots/33-guest-orders-list.png) |
| 订单详情 | [34-guest-order-detail.png](docs/assets/screenshots/34-guest-order-detail.png) |
| 调整行程 | [35-guest-adjust-dialog.png](docs/assets/screenshots/35-guest-adjust-dialog.png) |
| 调整完成 | [36-guest-adjusted.png](docs/assets/screenshots/36-guest-adjusted.png) |

### 5.2 员工后台

| 页面 | 截图 |
|---|---|
| 今日看板 | [08-dashboard.png](docs/assets/screenshots/08-dashboard.png) |
| 订单管理 | [09-orders.png](docs/assets/screenshots/09-orders.png) |
| 办理入住 | [10-checkin.png](docs/assets/screenshots/10-checkin.png) |
| 入住成功 | [11-checkin-success.png](docs/assets/screenshots/11-checkin-success.png) |
| 房态看板 | [14-rooms-board.png](docs/assets/screenshots/14-rooms-board.png) |
| 价格日历 | [15-rates.png](docs/assets/screenshots/15-rates.png) |
| 经营日报 | [17-reports.png](docs/assets/screenshots/17-reports.png) |

### 5.3 移动端

| 页面 | 截图 |
|---|---|
| 移动端首页 | [18-home-mobile.png](docs/assets/screenshots/18-home-mobile.png) |
| 移动端预定 | [22-booking-mobile.png](docs/assets/screenshots/22-booking-mobile.png) |
| 移动端宾客登录 | [40-guest-login-mobile.png](docs/assets/screenshots/40-guest-login-mobile.png) |
| 移动端我的预定 | [41-guest-orders-mobile.png](docs/assets/screenshots/41-guest-orders-mobile.png) |
| 移动端订单详情 | [42-guest-order-detail-mobile.png](docs/assets/screenshots/42-guest-order-detail-mobile.png) |
| 移动端员工登录 | [23-staff-login-mobile.png](docs/assets/screenshots/23-staff-login-mobile.png) |

> 没有录屏；44 张真实浏览器截图覆盖全部核心页面与关键操作，E2E 过程见 `docs/04-testing/TEST-REPORT.md`。

---

## 6. 过程文档（需求方案、技术方案、测试用例）

| 类别 | 目录/文档 | 内容 |
|---|---|---|
| 需求与方案 | [`docs/00-brief/`](docs/00-brief/) | 头脑风暴、产品基线、权威事实表 |
| 需求 | [`docs/01-requirements/`](docs/01-requirements/) | PRD、SRS、业务规则、角色画像与旅程、需求树、术语表 |
| 架构 | [`docs/02-architecture/`](docs/02-architecture/) | [架构设计 HTML](docs/02-architecture/architecture.html)（14 章、16 图）、图清单、自检 |
| 详细设计 | [`docs/03-design/`](docs/03-design/) | 接口契约、数据模型、详细设计、ADR、UI 规范 |
| 测试 | [`docs/04-testing/`](docs/04-testing/) | 测试计划、测试报告、证据（pytest/覆盖率/黑盒/并发/性能/LCP/资源） |
| 部署与手册 | [`docs/05-deployment/`](docs/05-deployment/) | 部署文档、带截图使用手册、素材来源 |
| 验收 | [`docs/06-acceptance/`](docs/06-acceptance/) | 验收报告、五份独立评审/复评、优化清单、增量变更验证 |

关键文件直达：

- [产品基线](docs/00-brief/PRODUCT-BRIEF.md)
- [PRD](docs/01-requirements/PRD.md) ｜ [SRS](docs/01-requirements/SRS.md) ｜ [业务规则](docs/01-requirements/business-rules.md)
- [架构设计 HTML](docs/02-architecture/architecture.html)
- [接口契约](docs/03-design/API-CONTRACT.md) ｜ [数据模型](docs/03-design/DATA-MODEL.md) ｜ [详细设计](docs/03-design/DETAILED-DESIGN.md)
- [测试计划](docs/04-testing/TEST-PLAN.md) ｜ [测试报告](docs/04-testing/TEST-REPORT.md)
- [部署文档](docs/05-deployment/DEPLOYMENT.md) ｜ [使用手册](docs/05-deployment/USER-MANUAL.md)
- [验收报告](docs/06-acceptance/ACCEPTANCE-REPORT.md) ｜ [优化清单](docs/06-acceptance/OPTIMIZATION-BACKLOG.md)

---

## 7. 实现思路与技术亮点

### 7.1 整体思路

1. **先冻结事实**：把房型、价格、房量、日期规则、状态、错误码写成 `CANONICAL-FACTS.md`，后续需求/架构/测试/实现只认这一份。
2. **先契约后代码**：共享 TypeScript 类型 + API 契约 + SQLite 数据模型先定，再并行开发前后端，减少联调返工。
3. **单进程低资源**：FastAPI 单 worker + SQLite WAL + React 静态资源同源托管，不引入 Redis/消息队列/独立数据库。
4. **事务守住库存**：下单、入住、退房、取消、改价、维修、订单调整都走 `BEGIN IMMEDIATE` 事务；订单状态用条件更新防并发跳步。
5. **评审闭环**：架构、详设、代码、测试、文档五份独立评审；P0/P1 必须修复并复评，P2 进入优化清单。

### 7.2 技术亮点

- **不超卖**：按房型×日期计算逐夜库存，取各晚最小值；下单事务内重新校验；50 并发/10 轮实测每轮仅 1 单成功。
- **当天库存一致性**：待清洁房计入未来可售，但入住日为今天时从可售量中扣除，避免“能下单、到店无房”；维修房永久不计可售。
- **价格快照**：订单保存逐夜价格与总额，店长改价不影响历史订单；调整订单时重算快照并排除自身库存。
- **幂等与重放**：`Idempotency-Key` 永久唯一，首次 201，重放 200 + `Idempotent-Replay: true`。
- **两套会话**：员工 12 小时 `yuju_session`（服务端可撤销）；宾客 30 天 `yuju_guest`（验证码登录、HttpOnly、只允许本人订单）。
- **验证码安全**：6 位、5 分钟、单次消费、连续错误 5 次失效、只存 HMAC 哈希、不写日志；短信 provider 抽象，演示 provider 固定 123456。
- **订单自助管理**：登录后免订单号列表、详情、取消、改期/改间数；调整事务内校验容量/停售/库存并更新价格。
- **隐私**：手机号/证件号脱敏；证件号 AES-256-GCM 加密；公开订单隐藏员工备注与支付备注；日志 PII 扫描 0 命中。
- **可观测**：JSON 日志 + 请求 ID + 10MB×5 日志轮转；Prometheus 指标；`/health`、`/health/live`、`/health/ready`；订单事件与审计表。
- **性能与体积**：可订查询 30 秒/50 并发 p95 **78ms**；普通接口 p95 **10ms**；移动 4G LCP **1.47s**；gzip + WebP，首屏 JS 约 174KB gzip；10 分钟稳态 RSS **22MB**、CPU **0.17%**。
- **前端体验**：精品酒店编辑式视觉；庭院房整行宽卡；首页「01 / 屿居」从整屏大段落改为左侧图片 + 右侧标题、两段短文与紧凑数字；登录拦截与回跳、订单列表/详情/调整均有加载/空/错误态与键盘可访问性。
- **一键部署**：`setup.sh`/`start.sh`/`stop.sh`/`status.sh`/`backup.sh`/`restore.sh`；SQLite 在线备份、保留 7 份、目录 700/文件 600。

### 7.3 关键验证数字

| 指标 | 结果 |
|---|---|
| 后端 pytest | **270 passed**；行覆盖率 92.87%、分支 79.75% |
| 前端 Vitest | **49 passed**；typecheck/build 通过 |
| 黑盒 | **58/58**，隔离新库连续通过 |
| 并发 | 真实 HTTP + 文件型 SQLite 10 轮，每轮 1 成功/49 售罄；同键 20 并发 1 单+19 重放 |
| 可订查询 | 50 并发 30 秒：36,224 请求、0 失败、p95 78ms |
| 移动 4G | LCP 1.47s（390×844，1.6Mbps/150ms） |
| 资源 | 10 分钟稳态 RSS 22.0MB、CPU 0.17% |
| 独立评审 | 架构、详细设计、代码、测试效果、文档最终复评全部 PASS |

### 7.4 已知限制

- 短信只有 demo provider，验证码固定 123456；生产需接入真实短信服务。
- 订单调整只支持日期/间数，不支持换房型、改入住人；调整弹窗的价格预览依赖可订接口。
- 支付为到店支付，只记录押金/尾款流水；不接真实支付网关。
- SQLite 单写者；更大规模需迁移 PostgreSQL。
- Safari 未做真机回归；`/staff/orders` 桌面有少量小于 44px 的按钮（已记录为 P2）。

---

## 8. 交付与复现

- 代码：<https://github.com/billyu01/hotel_plat>
- 演示地址：本机 `http://127.0.0.1:8080`（不作为公网服务）
- 一键启动：`./scripts/setup.sh && ./scripts/start.sh`
- 停止：`./scripts/stop.sh`
- 验收证据：`docs/04-testing/evidence/`、`docs/06-acceptance/`
- 变更记录：`docs/06-acceptance/CHANGE-VERIFICATION-20261214.md`

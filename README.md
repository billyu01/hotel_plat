# 屿居 YUJU HOTEL · 酒店管理系统

> 一套面向 30 间客房城市精品酒店的**预定、订单查询、办理入住**一体化系统。
> 宾客免注册完成查房、预定、查单与取消；前台完成订单检索、办理入住/退房、房态管理；店长维护价格日历与查看经营日报。
> 单机部署、一条命令启动、低资源占用、自带健康检查与指标。

## 快速开始

环境要求：**Python 3.12+**、**Node.js 20.19+（仅构建前端）**、**pnpm 9+**、macOS / Linux。

```bash
# 1. 安装（检查环境、生成 .env、安装依赖、构建前端）
./scripts/setup.sh

# 2. 启动（后台运行，等待健康检查通过）
./scripts/start.sh

# 3. 打开
open http://127.0.0.1:8080
```

演示账号：

| 角色 | 账号 | 密码 |
|---|---|---|
| 前台接待 | `frontdesk` | `Frontdesk@2026` |
| 店长 | `manager` | `Manager@2026` |

> 密码可在 `.env` 中通过 `SEED_FRONT_DESK_PASSWORD`、`SEED_MANAGER_PASSWORD` 修改，但只在**首次建库**时生效。
> 生产环境请务必替换 `SESSION_SECRET`、`METRICS_TOKEN` 与初始密码。

常用命令：

```bash
./scripts/status.sh      # 查看运行状态/健康检查
./scripts/stop.sh        # 停止服务
./scripts/backup.sh      # 备份数据库（保留最近 7 份）
./scripts/dev.sh         # 开发模式：后端热重载 + 前端 Vite
pnpm test                # Python 单元/集成 + 前端测试
pnpm typecheck           # Python mypy + 前端 tsc
```

## 功能

- **官网**：品牌首页、房型列表、房型详情、逐夜价格与可订查询、**手机号验证码登录**、预定表单、预定成功页、**我的预定列表/详情/调整/取消**。演示环境验证码固定 `123456`，已预留短信服务接口。
- **员工后台**：今日看板、订单检索/详情/时间线、办理入住（选房/证件/押金）、办理退房、未到店、员工取消、散客入住、房态看板、价格日历（店长）、经营日报（店长）。
- **正确性**：SQLite 事务保证不超卖；订单与房间状态机；幂等下单；并发抢房仅一单成功。
- **安全**：scrypt 密码、HttpOnly 会话 Cookie、角色鉴权、限流、输入校验、PII 脱敏、证件号加密、CSP。
- **可观测**：JSON 日志、请求 ID、Prometheus 指标、健康检查、订单事件与审计日志。

## 技术栈

| 层 | 技术 |
|---|---|
| 运行时 | Python 3.12（FastAPI + Uvicorn，单 worker） |
| 后端 | FastAPI、Pydantic v2、Python 标准库 `sqlite3`（WAL）、prometheus-client |
| 前端 | React 19、Vite 7、Tailwind CSS 4、TanStack Query、React Router 7 |
| 数据 | SQLite 单文件（`data/hotel.db`） |
| 部署 | 同源单端口 8080，前端静态资源由 Python 后端进程托管 |

更多设计见文档索引。

## 目录结构

```text
apps/
  server/            后端：FastAPI + 领域 + SQLite（Python）
  web/               前端：React + Vite
packages/contract/   前后端共享类型契约
docs/                需求、架构、详细设计、测试、部署、验收
scripts/             安装/启动/停止/备份/开发脚本
data/                运行数据（数据库、PID、备份），不提交
logs/                运行日志，不提交
```

## 文档索引

| 文档 | 说明 |
|---|---|
| [交付说明](DELIVERY.md) | 代码地址、原始对话清单、Skill/Agent、截图、过程文档、技术亮点 |
| [需求头脑风暴](docs/00-brief/BRAINSTORMING.md) | 方案比选、范围收敛、被否决想法、风险 |
| [产品基线](docs/00-brief/PRODUCT-BRIEF.md) | 范围、角色、流程、NFR、验收定义 |
| [权威事实表](docs/00-brief/CANONICAL-FACTS.md) | 房型/价格/规则/指标的唯一定义 |
| [PRD](docs/01-requirements/PRD.md) | 用户故事、验收场景、状态机、权限 |
| [SRS](docs/01-requirements/SRS.md) | 子需求、字段校验、错误码、追溯 |
| [业务规则](docs/01-requirements/business-rules.md) | 可执行业务规则与示例 |
| [用户画像与旅程](docs/01-requirements/personas-journeys.md) | 三类角色、典型一天、10 个场景 |
| [需求树](docs/01-requirements/requirement-tree.md) | 目标→能力→FR→子需求→AC、MoSCoW |
| [术语表](docs/01-requirements/glossary.md) | 业务/技术术语与缩写解释 |
| [架构设计（HTML）](docs/02-architecture/architecture.html) | 4+1 视图、领域模型、时序图、部署、选型 |
| [架构图清单](docs/02-architecture/figures.md) | 16 张图的类型、位置与说明 |
| [架构自检](docs/02-architecture/self-check.md) | 机器检查与遗留项 |
| [接口契约](docs/03-design/API-CONTRACT.md) | 唯一 API 契约 |
| [数据模型](docs/03-design/DATA-MODEL.md) | 表结构、不变量、种子数据 |
| [详细设计](docs/03-design/DETAILED-DESIGN.md) | 模块、事务、算法、失败路径 |
| [架构决策记录](docs/03-design/ADR.md) | 12 条 ADR 与代价 |
| [前端设计规范](docs/03-design/UI-DESIGN-SYSTEM.md) | 设计令牌、页面、交互、可访问性 |
| [测试计划](docs/04-testing/TEST-PLAN.md) | 分层测试与用例清单 |
| [测试报告](docs/04-testing/TEST-REPORT.md) | 实际结果、覆盖率、性能、E2E 与证据索引 |
| [部署文档](docs/05-deployment/DEPLOYMENT.md) | 环境、安装、运维、备份、指标 |
| [使用手册](docs/05-deployment/USER-MANUAL.md) | 带截图的操作说明 |
| [素材来源](docs/05-deployment/ASSETS.md) | 图片授权与文件清单 |
| [评审报告](docs/06-acceptance/) | 架构、详细设计、代码、测试、文档独立评审 |
| [验收报告](docs/06-acceptance/ACCEPTANCE-REPORT.md) | 逐项证据与评审结论 |
| [优化清单](docs/06-acceptance/OPTIMIZATION-BACKLOG.md) | 验收后待办与优先级 |
| [增量变更验证](docs/06-acceptance/CHANGE-VERIFICATION-20261214.md) | 庭院卡留白与手机验证码预定的实现/回归证据 |

## 资源占用

- 单进程，无独立数据库/缓存/消息队列；生产构建前端由同一进程托管。
- 目标：RSS ≤ 200MB、空闲 CPU ≤ 3%、数据目录 ≤ 50MB（演示数据）。
- 实测：10 分钟稳态 RSS 22.0MB、CPU 0.17%；30s/50 并发 p95 78ms；移动 4G LCP 1.47s。详见部署文档与验收报告。

## 许可与素材

项目为演示/教学用途。房间与场景照片来自 [Unsplash](https://unsplash.com/license)，来源清单见 [素材说明](docs/05-deployment/ASSETS.md)。

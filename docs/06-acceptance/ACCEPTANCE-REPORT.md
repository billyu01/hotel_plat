# 屿居酒店管理系统 · 验收报告

> 版本：v1.0 ｜ 验收日期：2026-12-14 ｜ 验收对象：`apps/server`（Python/FastAPI）+ `apps/web`（React/Vite）最终构建
> 验收依据：`docs/00-brief/PRODUCT-BRIEF.md` 第 8 节、`docs/04-testing/TEST-PLAN.md`、`docs/04-testing/TEST-REPORT.md`
> 验收环境：macOS Apple Silicon / Python 3.12.0 / Node 25.8.2 / SQLite 3.42.0 / ego 浏览器（Chromium）

## 1. 验收结论

**结论：通过（PASS）。** 功能范围、核心业务流程、并发正确性、性能、资源、安全、可观测性、部署与文档均达到产品基线定义的验收标准；架构、详细设计、代码、测试效果、文档五份独立复评全部 PASS，无未关闭的 P0/P1 缺陷。

发布判定：

- 可交付演示与试用：**是**。
- 可部署到单机生产（按部署手册加固）：**是**。
- 不适用范围：多门店、在线支付、会员、渠道分销（超出本期范围）。

## 2. 完成定义（DoD）逐项核对

| # | 基线要求 | 结果 | 证据 |
|---|---|---|---|
| 1 | `./scripts/start.sh` 一键启动，`/api/health` ok，浏览器可用；`stop.sh` 正常停止 | 通过 | `ops-backup-restore.txt`：启动 1.12s、stop/start/restore 通过；`status.sh` 实测 |
| 2 | 5.1–5.7 全流程用 ego 浏览器真实跑通，有截图 | 通过 | 44 张截图；E2E-01~14 |
| 3 | FR-01~FR-20 有实现与测试；NFR-01~NFR-11 有测量 | 通过 | 本报告第 3、4 节；`TEST-REPORT.md` |
| 4 | 单元、集成、黑盒通过；覆盖率达标；并发防超卖通过 | 通过 | pytest 270、覆盖率行 92.87%/分支 79.75%；黑盒 58/58（3 次）；50 并发仅 1 单 |
| 5 | 文档齐全且一致：PRD、SRS、架构 HTML、详设、测试、部署、截图手册、验收 | 通过 | 文档清单第 6 节；评审复评 PASS |
| 6 | 通过高级架构师、代码、测试效果独立评审，遗留有结论 | 通过 | 架构复评 PASS；详设复评 PASS；代码/测试/文档复评报告 |
| 7 | 无 P0/P1 缺陷；P2 有记录与处理意见 | 通过 | 第 7 节缺陷表；第 8 节已知限制 |

## 3. 功能需求验收（FR-01~FR-20）

| 编号 | 需求 | 验收结果 | 关键证据 |
|---|---|---|---|
| FR-01 | 首页品牌、查询入口、设施服务 | 通过 | 截图 01/18/27；LCP 1.47s（4G） |
| FR-02 | 房型列表与详情 | 通过 | 截图 02/03；4 房型、房量 10/8/6/6 |
| FR-03 | 按日期/人数查询可订与逐夜价 | 通过 | 黑盒 TC-AVAIL；周末 791、总价=逐夜和×间数 |
| FR-04 | 创建预定、价格快照、幂等 | 通过 | 截图 04/05；首次 201，重放 200+`Idempotent-Replay` |
| FR-05 | 订单查询（订单号+手机号） | 通过 | 截图 06/19；错误手机号统一 404 |
| FR-06 | 宾客取消（入住日前） | 通过 | 截图 20/21；取消释放库存、写时间线 |
| FR-07 | 员工登录/退出/会话/权限 | 通过 | 截图 07/23/24；登出旧 Cookie 401；前台访问店长页 403 |
| FR-08 | 今日看板 | 通过 | 截图 08；8/29=27.6%；到店 11/13、离店 0/1 |
| FR-09 | 订单检索/详情/时间线 | 通过 | 截图 09/12；筛选、分页、详情抽屉 |
| FR-10 | 办理入住（选房/证件/押金） | 通过 | 截图 10/11；2 间房押金合计 40000 分实测 |
| FR-11 | 办理退房/尾款/退款 | 通过 | 截图 12/13；负数退款测试通过 |
| FR-12 | 未到店/员工取消 | 通过 | 黑盒第 6 组；只有入住日当天可未到店、入住日前可员工取消 |
| FR-13 | 散客入住 | 通过 | 截图/黑盒；自动分房、押金、在住 |
| FR-14 | 房态管理（维修/清洁/可用） | 通过 | 截图 14；维修守卫测试；全 cleaning 当天不可售 |
| FR-15 | 价格日历/停售 | 通过 | 截图 15/16；改价即时生效、停售不可订、历史订单不受影响 |
| FR-16 | 经营日报 | 通过 | 截图 17；sellableRooms=29、逐日/合计、口径说明 |
| FR-17 | 审计与事件 | 通过 | order_events 固定 8 类；audit_logs 无 PII |
| FR-18 | 可观测（健康/指标/日志/请求 ID） | 通过 | 三健康端点、Prometheus、JSON 日志 |
| FR-19 | 演示数据与一键部署 | 通过 | 种子 2 员工/4 房型/30 房/10 订单；setup 7.52s（依赖已缓存） |
| FR-20 | 响应式与可访问性 | 通过 | 375/390/768/1200/1440 无横向滚动；焦点环、label、alt、减少动效 |

## 4. 非功能需求验收（NFR-01~NFR-11）

| 编号 | 指标 | 目标 | 实测 | 判定 |
|---|---|---|---|---|
| NFR-01 | 可订查询 p95（50 并发 30s） | ≤150ms | 36,224 请求 / 30s，0 失败，p95 78ms、p99 129ms | 通过 |
| NFR-02 | 首页 LCP / 首屏 JS gzip | ≤2.5s / ≤300KB | 本地 LCP 96ms；移动 4G LCP 1.47s；JS gzip 229.5KB（首屏约 174KB） | 通过 |
| NFR-03 | 最后一间房 50 并发仅 1 单 | 1 成功 | 真实 HTTP + 文件型 SQLite 10 轮：每轮 1 成功 / 49 SOLD_OUT、可售归零；同键 20 并发 1 单 + 19 重放 | 通过 |
| NFR-04 | RSS / 空闲 CPU / 数据 | ≤200MB / ≤3% / ≤50MB | 10 分钟稳态 22.0MB/0.17%（最大 73.0MB/3.6%）；负载后 83.6MB；DB 约 336KB（328KiB） | 通过 |
| NFR-05 | 安全（密码/会话/鉴权/限流/PII/头） | 全部满足 | scrypt、员工/宾客 HttpOnly+SameSite 会话、撤销、Origin 校验、限流、AES-GCM、CSP；宾客订单仅本人可见 | 通过 |
| NFR-06 | 存活/就绪可区分、优雅停机 | 支持 | `/health`、`/health/live`、`/health/ready`；SIGTERM 正常退出 | 通过 |
| NFR-07 | 日志/指标/审计 | 可查 | JSON 日志含 requestId、10MB×5 轮转；Prometheus 指标；订单事件+审计 | 通过 |
| NFR-08 | WAL/事务/备份恢复 | 可恢复 | WAL、BEGIN IMMEDIATE；backup 约 336KB（328KiB），restore 37 单后健康 | 通过 |
| NFR-09 | 浏览器与响应式 | Chromium/Safari、375+ | Chromium 实测 375/390/768/1200/1440；Safari 未做真实设备回归（记录为 P2） | 部分通过（见第 8 节） |
| NFR-10 | 可访问性 | AA 基线 | 显式 label、焦点可见、alt、状态文字、减少动效；对比度令牌分离 | 通过 |
| NFR-11 | 可维护性 | 类型/覆盖率/契约 | mypy 通过、ruff 通过、行 92.87%/分支 79.75%、契约文档与共享类型 | 通过 |

## 5. 测试与评审结论

| 项目 | 结论 | 证据 |
|---|---|---|
| 后端单元+集成 | 270 passed / 0 failed | `pytest-coverage.txt` |
| 覆盖率 | 行 92.87%、分支 79.75%（汇总 90%） | 同上 |
| 前端单测 | 49 passed | `frontend-tests.txt` |
| 黑盒（隔离库） | 58/58，3 次重复 | `blackbox.txt` |
| 并发 | 真实 HTTP 10 轮：每轮 1 成功/49 SOLD_OUT；同键 20 并发 1 单+19 重放 | `concurrency-http.json` |
| E2E | 14 条旅程、44 张真实截图 | `docs/assets/screenshots/` |
| 性能 | 30s/50c p95 78ms、0 失败；4G LCP 1.47s | `perf-ab-availability-50c-30s.txt`、`lcp-4g.json` |
| 备份恢复 | 恢复 37 单，健康 ok | `ops-backup-restore.txt` |
| 架构评审 | 复审 PASS（P1 4/4 关闭，P0=0） | `REVIEW-ARCHITECTURE-RECHECK.md` |
| 详细设计评审 | 复审 PASS（P0 4/4、P1 14/14 关闭） | `REVIEW-DETAILED-DESIGN-RECHECK.md` |
| 代码评审 | 首轮 CONDITIONAL（P0 1/P1 3）；修复后复评 PASS | `REVIEW-CODE-RECHECK.md` |
| 测试效果评审 | 首轮 FAIL（库存/幂等/证据）；修复后最终复评 PASS | `REVIEW-TESTS-FINAL.md` |
| 文档验收 | 首轮 CONDITIONAL/FAIL（缺验收报告等）；补齐后最终复评 PASS | `REVIEW-DOCS-FINAL.md` |

## 6. 交付物清单

| 类别 | 交付物 |
|---|---|
| 代码 | `apps/server`（FastAPI/Python）、`apps/web`（React/Vite）、`packages/contract` |
| 运行 | `apps/web/dist` 生产构建、`scripts/setup/start/stop/status/dev/backup/restore/blackbox/perf` |
| 需求 | `docs/00-brief/*`、`docs/01-requirements/*`（PRD、SRS、业务规则、画像、需求树、术语表） |
| 架构 | `docs/02-architecture/architecture.html`（14 章、16 图）、figures、self-check |
| 详细设计 | `docs/03-design/*`（API 契约、数据模型、详细设计、ADR、UI 规范） |
| 测试 | `docs/04-testing/TEST-PLAN.md`、`TEST-REPORT.md`、`evidence/*` |
| 部署/手册 | `docs/05-deployment/DEPLOYMENT.md`、`USER-MANUAL.md`、`ASSETS.md` |
| 验收 | 本报告与 6 份独立评审/复评报告 |
| 截图 | `docs/assets/screenshots/` 44 张 |

## 7. 缺陷与修复

| 编号 | 级别 | 问题 | 修复 | 回归 |
|---|---|---|---|---|
| D-01 | P0 | 登出旧令牌仍有效 | `staff_sessions` + jti 撤销 | old-cookie 401 |
| D-02 | P0 | 改维修可能造成已售 > 可售 | 改维修逐夜库存守卫 | pytest + 房态 |
| D-03 | P0 | 未到店/员工取消可追溯改写历史 | 未到店仅当天、员工取消仅入住日前、逾期退房规则 | pytest |
| D-04 | P0 | 入住率分母 8/30 vs 8/29 | 统一 29/27.6%，日报加 sellableRooms | pytest + 截图 |
| D-05 | P1 | 启动脚本误报成功/PID 错误 | 健康检查 + lsof 接管 + 进程存活校验 | stop/start/status |
| D-06 | P1 | 压测误用系统代理产生假 502 | `trust_env=False`，隔离压测 | ab 36,224/0 失败 |
| D-07 | P1 | 云屿/庭院种子图片 404 | suite/family 图片并更新演示库 | API + 浏览器 |
| D-08 | P1 | 看板已入住可能大于预计 | expected 覆盖当天应到店三类订单 | pytest + 截图 |
| D-09 | P2 | 过去日期文案/403/404 标题/rooms h1 | 文案、标题、h1 修正 | 浏览器 |
| D-10 | P2 | CSP 缺指令 | 补全并测试 | pytest |
| D-11 | P2 | Uvicorn 重复访问日志 | `--no-access-log` | 日志检查 |
| D-12 | P0 | 多间房押金只记单间金额 | 前端按间数合计；2 间房实测 40000 分 | 浏览器+DB |
| D-13 | P0 | 待清洁房计入当天可售，到店无房 | 当天可售扣减 cleaning；全 cleaning → SOLD_OUT | 6 条 pytest + 黑盒 |
| D-14 | P1 | 幂等重放 201 无标识 | 200 + `Idempotent-Replay`；首次 201 | pytest + 黑盒 |
| D-15 | P1 | 备份目录/文件权限过宽 | 700/600，历史文件收紧 | `stat` |
| D-16 | P1 | 静态未压缩/首屏图过大，4G LCP 4.5s | GZipMiddleware + WebP；4G LCP 1.47s | 4G 三次采样 |

> 截至本报告，P0/P1 全部关闭；P2 由各复评报告记录，不阻断验收。

## 8. 已知限制与优化建议

1. **SQLite 单写者**：单连接 + RLock 串行化读写；当前 50 并发 p95 78ms 达标。若多实例/高写吞吐，迁移 PostgreSQL 或每请求读连接。
2. **Safari 未做真实设备回归**：只在 Chromium 完成全流程；Safari 兼容性依赖标准 CSS/React，建议上线前补一次真机走查。
3. **待清洁房当天可售**：已从当天可售扣除；多晚订单按各晚最小值，可能比理论库存保守（今天的瓶颈夜）。
4. **历史维修口径**：日报按「当前可售房」口径，不回溯历史维修区间。
5. **会话/审计清理**：未实现定时清理任务，按文档保留策略由运维处理。
6. **不接真实支付/短信/邮件/身份证识别/门锁**：到店支付，仅记录流水。
7. **性能证据方法**：采用 ApacheBench 30 秒 + CDP 4G 仿真 + psutil 采样，不是 Lighthouse 原始报告；已在测试报告中注明方法与原始文件。
8. **移动端图内文字**：架构 HTML 图在 390px 下可横向滚动，但缩略字号偏小；建议后续加“放大查看”。

## 9. 验收签署

| 角色 | 结论 | 日期 |
|---|---|---|
| 总指挥/交付负责人 | 通过 | 2026-12-14 |
| 架构评审（独立） | PASS | 2026-12-14 |
| 详细设计评审（独立） | PASS | 2026-12-14 |
| 代码评审（独立） | PASS（复评） | 2026-12-14 |
| 测试效果评审（独立） | PASS（最终复评） | 2026-12-14 |
| 文档验收（独立） | PASS（最终复评） | 2026-12-14 |

> 评审与复评报告：`REVIEW-ARCHITECTURE-RECHECK.md`、`REVIEW-DETAILED-DESIGN-RECHECK.md`、`REVIEW-CODE-RECHECK.md`、`REVIEW-TESTS-FINAL.md`、`REVIEW-DOCS-FINAL.md`；优化清单：`OPTIMIZATION-BACKLOG.md`。优化项见 `OPTIMIZATION-BACKLOG.md`。

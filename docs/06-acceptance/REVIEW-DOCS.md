# 屿居酒店管理系统 · 交付文档验收评审报告

> 评审对象：根 `README.md` 与 `docs/` 下全部交付文档、测试证据、部署脚本、运行实例  
> 评审方式：逐份通读、文档交叉核对、链接与图片实际检查、测试证据复算、8080 实例只读核对、截图逐张查看  
> 评审日期：2026-12-14  
> 评审结论：**FAIL（文档集尚不能作为最终验收依据）**

---

## 1. 结论

**文档主体完整度较高，但当前不能作为最终验收依据。**

- 做得好的部分：产品基线、权威事实表、PRD、SRS、业务规则、架构 HTML、接口契约、数据模型、部署文档、使用手册基本齐全；核心数字和核心规则在多数文档中保持一致；测试证据里有可复算的原始输出；使用手册的 23 张引用截图全部存在，且确为真实页面。
- 不能签署的原因有三类：
  1. **验收报告本身缺失**。根 README 与部署文档指向 `docs/06-acceptance/ACCEPTANCE-REPORT.md`，但文件不存在。
  2. **测试报告与独立评审的结论相反**。`TEST-REPORT.md` 写“224 通过、黑盒 50/50、无 P0/P1”，但 `REVIEW-CODE.md` 判 CONDITIONAL 并列出 1 个 P0、3 个 P1；`REVIEW-TESTS.md` 直接判 FAIL，并复现“可订查询说有房、办理入住却无房可分”的 P0。文档集没有统一的验收结论。
  3. **证据和方法对不上**。性能验收要求 50 并发持续 30 秒，证据只跑了 13.973 秒；LCP 要求 Lighthouse 移动端 4G，报告用的是本地 PerformanceObserver；RSS/CPU 没有原始采样文件；仓库当前没有 Git 提交，证据无法用版本号固定。

- 判定：**FAIL（未达到交付标准）**。修复第 7 节的 P0 后重新验收，才可能转为 CONDITIONAL 或 PASS。

问题数量：**P0 = 2 项，P1 = 11 项，P2 = 10 项**。

### 1.1 各评审报告的结论汇总

| 评审报告 | 结论 | 剩余问题 | 说明 |
|---|---|---|---|
| `REVIEW-ARCHITECTURE.md` | CONDITIONAL | P1 4、P2 15 | 首轮架构评审 |
| `REVIEW-ARCHITECTURE-RECHECK.md` | PASS | P2 7 | 4 个 P1 全部关闭；剩余为窄屏图字号等 P2 |
| `REVIEW-DETAILED-DESIGN.md` | CONDITIONAL | P0 4、P1 14、P2 14 | 首轮详细设计评审 |
| `REVIEW-DETAILED-DESIGN-RECHECK.md` | PASS | P2 7 | 4 个 P0 全部关闭；14 个 P1 关闭或降为 P2 |
| `REVIEW-CODE.md` | CONDITIONAL | P0 1、P1 3、P2 13 | 明确写“当前不能签字进入最终验收” |
| `REVIEW-TESTS.md` | FAIL | P0 1、P1 8 | 明确写“测试不足以支撑验收” |
| `ACCEPTANCE-REPORT.md` | 缺失 | — | 没有最终验收报告 |
| 本报告 `REVIEW-DOCS.md` | FAIL | P0 2、P1 11、P2 10 | 文档集整体结论 |

结论很明确：**架构与详细设计已经复审通过，但代码评审和测试评审没有通过，最终验收报告又缺失，因此不能把整套文档当作“已验收”。**

---

## 2. 交付物清单

| 交付物 | 状态 | 主要问题 |
|---|---|---|
| 根 `README.md` | 部分 | 文档索引只有 14 条，漏掉画像、需求树、术语表、架构图清单、自检、ADR、测试报告、素材说明和评审报告；第 93 行链接的验收报告不存在 |
| `docs/00-brief/PRODUCT-BRIEF.md` | 完整 | 范围、角色、FR、NFR、验收定义齐全；第 62 行仍把 `checked_in` 写成「已入住」，违反权威事实表 |
| `docs/00-brief/CANONICAL-FACTS.md` | 完整 | 房型、价格、房量、日期、状态、错误口径集中且清楚，是本次核对的主要基准 |
| `docs/01-requirements/PRD.md` | 完整 | FR-01～FR-20、AC-01～AC-46、状态机、权限矩阵、发布标准齐全；未见旧房型名、旧基准价、旧入住率分母 |
| `docs/01-requirements/SRS.md` | 部分 | 61 个子需求齐全；第 4 行仍写“上位依据 PRD v1.0”，PRD 实际为 v1.1 |
| `docs/01-requirements/business-rules.md` | 完整 | BR-01～BR-41 齐全，判定式和示例可执行；未到店日期规则与权威表一致 |
| `docs/01-requirements/personas-journeys.md` | 完整 | 三类画像、典型一天、10 个场景齐全；场景与 AC 能对应 |
| `docs/01-requirements/requirement-tree.md` | 完整 | 目标、能力域、FR、子需求、AC、MoSCoW 齐全；61 个子需求与 SRS 一致 |
| `docs/01-requirements/glossary.md` | 部分 | 未到店日期写成“当天及之后”；事件类型仍写 `created`/`cancelled`；AC 范围写成 AC-01～AC-43 |
| `docs/02-architecture/architecture.html` | 完整 | 14 章、16 张正文图、72 张表、25 个内部链接 0 缺失、152 个 ID 无重复；离线可读；仅剩窄屏图字号 P2 |
| `docs/02-architecture/figures.md` | 完整 | 16 张图与实际一致；图例、圆角、可访问性说明与 HTML 对得上 |
| `docs/02-architecture/self-check.md` | 部分 | 如实记录 P2-01、N4 两个遗留项，但开头“P2 13/15 + 剩余 2 项”与后文“v1.2 已修 P2-07”阅读起来仍有歧义 |
| `docs/03-design/API-CONTRACT.md` | 部分 | 端点、错误码、限流、脱敏、状态表齐全；第 298 行“无到店：入住日当天起可”与同文档第 235 行及 PRD 的“仅当天”冲突；第 47 行仍保留不可达的 409 `DUPLICATE_REQUEST` 分支 |
| `docs/03-design/DATA-MODEL.md` | 部分 | 表、索引、不变量写得很完整，但权威 DDL 与实际 `schema.sql` 不一致：`staff_sessions` 少 `role` 列，`order_events` 少 `CHECK` |
| `docs/03-design/DETAILED-DESIGN.md` | 部分 | 第 3 行状态仍是“待评审”；第 292 行仍写成功页把手机号放 `sessionStorage`，与接口契约第 322 行和实现相反；第 266 行 CSP 仍是旧字符串 |
| `docs/03-design/ADR.md` | 部分 | 12 条决策完整；第 20 行写“Python ≥3.11”，与 README、PRD、requirements、pyproject 的 3.12 不一致 |
| `docs/03-design/UI-DESIGN-SYSTEM.md` | 部分 | 设计令牌和页面规范完整；第 191 行仍有“导出？”；令牌表未区分文字色和装饰色，低对比度颜色仍直接列为可用令牌 |
| `docs/04-testing/TEST-PLAN.md` | 部分 | 用例覆盖广；第 3 行仍是“待执行”；第 7 节白盒检查点仍写 TypeScript 路径，和 Python 后端不符 |
| `docs/04-testing/TEST-REPORT.md` | 部分 | 224、50/50、p95 53ms、37 单、1.12s、219.3KB 等数字可复算；RPS、请求数、数据库大小与证据或实际不一致；“无 P0/P1”与两份独立评审相反；LCP、RSS、CPU 没有按验收方法留证据 |
| `docs/04-testing/evidence/*` | 部分 | 8 份证据文件齐全；没有 Lighthouse、RSS、CPU 的原始采样文件；AB 证据只有 13.973 秒，不是 30 秒；三份性能证据互相矛盾 |
| `docs/05-deployment/DEPLOYMENT.md` | 部分 | 命令、脚本、端口、PID、日志、权限、备份保留写得可执行；第 4 行和第 267 行引用的验收报告不存在 |
| `docs/05-deployment/USER-MANUAL.md` | 完整 | 23 张截图引用全部存在，含 3 张移动端；步骤可照着做；第 13 行“未来 92 天内”表述不准确 |
| `docs/05-deployment/ASSETS.md` | 完整 | 图片路径、Unsplash 来源、处理方式齐全；与 `apps/web/public/images` 对得上 |
| `docs/06-acceptance/REVIEW-ARCHITECTURE.md` | 完整 | 首轮架构评审为 CONDITIONAL（P0=0、P1=4、P2=15），为后续复审提供了清楚基线 |
| `docs/06-acceptance/REVIEW-ARCHITECTURE-RECHECK.md` | 完整 | 复审判定 PASS；4 个 P1 全部关闭；剩余 7 项 P2 有清单 |
| `docs/06-acceptance/REVIEW-DETAILED-DESIGN.md` | 完整 | 首轮详细设计评审，CONDITIONAL，列有 P0 4、P1 14、P2 14 |
| `docs/06-acceptance/REVIEW-DETAILED-DESIGN-RECHECK.md` | 完整 | 复审判定 PASS；4 个 P0、14 个 P1 全部关闭或降为 P2；剩余 7 项 P2 |
| `docs/06-acceptance/REVIEW-CODE.md` | 部分 | CONDITIONAL；P0-01 多间房押金少记；P1-01 退款金额无法输入、P1-02 看板 expected 与契约不一致、P1-03 备份权限过宽 |
| `docs/06-acceptance/REVIEW-TESTS.md` | 部分 | FAIL；P0-1 可订库存与可分配房不一致；8080 实测 48/49，隔离新库 50/50；P1 8 项 |
| `docs/06-acceptance/ACCEPTANCE-REPORT.md` | **缺失** | README 与部署文档都指向它；产品基线和发布标准都要求这份报告 |
| 优化意见汇总 | **缺失** | 优化项散落在各评审报告的 P2 表里，没有单独汇总成可跟踪清单 |
| `docs/assets/screenshots/**` | 完整 | 26 张均为真实 PNG，无缺失；手册引用 23 张全部有效；3 张未被引用，1 张名称与尺寸不符 |

---

## 3. 一致性问题清单

### 3.1 P0（阻断交付，必须处理）

| 编号 | 文件与定位 | 冲突内容 | 建议处理 |
|---|---|---|---|
| P0-01 | `README.md:93`；`DEPLOYMENT.md:4`、`:267`；`PRODUCT-BRIEF.md:39`、`:131-132` | README 把“验收报告”链接到 `docs/06-acceptance/ACCEPTANCE-REPORT.md`，部署文档两处也要求按该文件执行验收，但该文件不存在。产品基线明确把验收报告列为必须交付物，发布标准也要求文档齐全。 | 补写 `docs/06-acceptance/ACCEPTANCE-REPORT.md`，内容至少包含：逐条 AC 结论、NFR 实测值、缺陷清单、评审结论、已知限制。不能只写“全部通过”，必须把 `REVIEW-CODE` 的 P0/P1 和 `REVIEW-TESTS` 的 FAIL 结论写进去。 |
| P0-02 | `TEST-REPORT.md:11-25`；`REVIEW-CODE.md:10-17`、`:49-71`；`REVIEW-TESTS.md:10-19`、`:233-244` | `TEST-REPORT.md` 写“224 passed、黑盒 50/50、无 P0/P1 未修复缺陷”；`REVIEW-CODE.md` 判 CONDITIONAL，指出多间房押金少记的 P0，并明确写“当前不能签字进入最终验收”；`REVIEW-TESTS.md` 判 FAIL，复现“可订查询提示有房、下单成功、入住无房可分”的 P0，8080 实测黑盒 48/49。三份文档对同一交付物的结论相反。 | 以独立评审的实测为准，先把 TEST-REPORT 的“无 P0/P1”改为“存在 P0/P1，见 REVIEW-CODE/REVIEW-TESTS”，再修代码并补测。最终验收报告必须引用修复后的回归结果，而不是继续引用旧的黑盒 50/50。 |

### 3.2 P1（交付前必须修正）

| 编号 | 文件与定位 | 冲突内容 | 建议统一值 |
|---|---|---|---|
| P1-01 | `DATA-MODEL.md:44-53`、`:162-174`；`apps/server/app/schema.sql:15-23`、`:131-140`；实际数据库 `PRAGMA table_info` | `DATA-MODEL` 的 `staff_sessions` 没有 `role` 列，但实际建表和 `services/auth.py:89` 都写入 `role`；按文档 DDL 建库后登录会报“没有 role 列”。`DATA-MODEL` 的 `order_events.type` 有 `CHECK`，实际 `schema.sql` 没有。 | 以实际运行结构为准：`staff_sessions` 增加 `role TEXT NOT NULL` 并同步 SRS/PRD 的会话字段说明；`order_events.type` 保留固定枚举 `CHECK`，并把它补进 `schema.sql`。文档与建表只能有一套。 |
| P1-02 | `PRD.md:121`、`:1064`、`:1066`、`:1077`；`TEST-PLAN.md:273`、`:275`、`:277`；`TEST-REPORT.md:17`、`:129`、`:133`、`:136`；`REVIEW-TESTS.md:18`、`:255-264` | 验收要求是“50 并发、持续 30 秒”“Lighthouse 移动端模拟 4G 连续 3 次取中位数”“静置 10 分钟、每秒采样、取 5 分钟均值”。实际 AB 证据是 20,000 次请求、13.973 秒；LCP 96ms 来自浏览器 PerformanceObserver，不是 Lighthouse 移动端 4G；CPU 0.2% 来自 5 秒采样。三份性能证据还互相矛盾：AB p95 53ms/0 失败，JSON p95 62.84ms/错误率 48.86%，另一份 JSON p95 412.35ms/0 错误。 | 要么按 PRD 方法重新执行并保留原始文件，要么把报告改为“未按验收方法验证”。唯一正确做法是补 30 秒 50 并发 AB 或 autocannon 原始输出、Lighthouse 移动端报告、10 分钟 RSS/CPU 采样文件；三份互相矛盾的证据要说明各自用途，不能都当“通过”依据。 |
| P1-03 | `TEST-PLAN.md:3`、`:306-311` | 测试计划状态仍是“待执行”，与同日已执行的 TEST-REPORT 矛盾；第 7 节白盒检查点仍写 `domain/date.ts`、`domain/pricing.ts`、`domain/availability.ts`、`domain/order-state.ts`、`lib/auth.ts`、`lib/pii.ts`，这些是旧的 TypeScript 路径，当前后端是 Python。 | 状态改为“已执行，见 TEST-REPORT”；白盒路径改为 `apps/server/app/dates.py`、`pricing.py`、`availability.py`、`order_state.py`、`security.py` 及 `apps/server/tests/test_*.py`。 |
| P1-04 | `API-CONTRACT.md:298`；`glossary.md:14`；`CANONICAL-FACTS.md:50`；`PRD.md:556`；`SRS.md:565` | API 契约第 6 节状态表把 `confirmed` 的“无到店”写成“入住日当天起可”，同文档第 235 行却写“仅入住日当天”；术语表写“员工在入住日当天及之后登记”。权威事实表、PRD、SRS 都是“仅入住日当天”，其他日期 409 `INVALID_STATE`。 | 统一为：**未到店仅 `confirmed` 且酒店本地今天等于入住日可登记；早于或晚于入住日一律 409 `INVALID_STATE`**。术语统一用“未到店”。 |
| P1-05 | `glossary.md:44`；`CANONICAL-FACTS.md:106`；`API-CONTRACT.md:328`；`DATA-MODEL.md:165-167` | 术语表的事件类型示例写 `created`、`cancelled`；权威事实表、接口契约、数据模型、共享类型都要求 `order_created`、`order_cancelled`，并明确禁止 `created`/`cancelled`。 | 统一为 `order_created`、`order_cancelled`、`checked_in`、`checked_out`、`no_show`、`room_assigned`、`payment_recorded`、`note`。 |
| P1-06 | `DETAILED-DESIGN.md:3`、`:266`、`:292`；`API-CONTRACT.md:322`；`apps/server/app/main.py:52-55` | 详细设计第 292 行仍写“成功页订单号 + sessionStorage 手机号用于刷新后查单”，接口契约明确禁止把手机号写入 `sessionStorage`/`localStorage`，当前前端源码也没有这段逻辑。第 266 行 CSP 缺 `font-src`、`base-uri`、`form-action`、`object-src`，实际响应头已包含。 | 成功页改为“刷新后提示重新输入手机号查单”，删除 sessionStorage 表述；CSP 字符串直接引用实际响应头，补全四个指令。 |
| P1-07 | `ADR.md:20`；`README.md:9`；`DEPLOYMENT.md:36-37`；`apps/server/requirements.txt:2`；`apps/server/pyproject.toml:3`；`scripts/lib.sh:31-37` | ADR-02 写“Python ≥3.11 与 Node ≥20”，其他文档和依赖文件要求 Python 3.12+、Node 20.19+；`lib.sh` 只比较 Node 主版本 ≥20，Node 20.0 会通过检查，但 `package.json` 要求 ≥20.19.0。 | 统一为 **Python 3.12+、Node 20.19+**；`require_node` 解析完整版本并比较 20.19，不能只比较主版本。 |
| P1-08 | `DEPLOYMENT.md:104`；`DATA-MODEL.md:303-310`；`scripts/backup.sh:11-15`；实际目录 | 文档写备份文件权限 0600、数据目录 0700；实际 `data/backups` 是 755，历史备份 `hotel-20261214-135811.db` 是 644，新备份文件才 600。`REVIEW-CODE.md:112-128` 已把它列为 P1。 | `backup.sh` 开头加 `umask 077`，创建 `backups` 时设为 700，并一次性收紧历史文件为 600；补权限断言测试。 |
| P1-09 | `TEST-REPORT.md:3`、`:25`；`REVIEW-TESTS.md:46-54` | 测试报告没有记录代码提交号、证据文件哈希、数据库快照和命令执行时间；仓库当前没有任何 Git 提交，`git status` 全部是未跟踪文件。截图和证据在评审期间仍被并发修改，第三方无法复现“同一份证据”。 | 冻结证据：打一个提交或记录所有文件的 SHA-256，固定 `DATA_DIR` 快照、启动时间、命令和输出文件；TEST-REPORT 增加“证据快照”一节。 |
| P1-10 | `API-CONTRACT.md:122`、`:291`；`PRD.md:346`；`REVIEW-TESTS.md:17`、`:248-254` | 契约要求同键重复请求返回第一次创建的订单（200，`Idempotent-Replay: true`），原请求未完成才 409 `DUPLICATE_REQUEST`；测试评审实测第二次请求返回 201，现有测试把 201 当成期望值。文档保留了实际不可达的 409 分支。 | 二选一：实现 200 + `Idempotent-Replay` 并补测试；或把契约改成“同键重放返回 201 与同一订单”并删除 409 分支。推荐前者，保持 PRD 与接口契约一致。 |
| P1-11 | `API-CONTRACT.md:195-196`；`REVIEW-CODE.md:94-110`；`TEST-REPORT.md:100`；`apps/server/app/services/dashboard.py:105-110` | 契约写 `arrivals.expected` 只统计 `check_in = today` 且 `confirmed`，`departures.expected` 只统计 `check_out = today` 且 `checked_in`；实现把 `checked_out` 也算进 expected，测试又按实现写期望。`REVIEW-CODE` 判 P1，测试报告仍写“看板字段齐全、通过”。 | 先做产品裁决：如果 expected 表示“今日全部应到/应离店（含已完成）”，就修改 API-CONTRACT 并给字段补清楚定义；如果坚持契约，就修实现和测试。文档、实现、测试只能有一套 expected 定义。 |

### 3.3 P2（随版本修订）

| 编号 | 文件与定位 | 问题 | 建议统一值 |
|---|---|---|---|
| P2-01 | `SRS.md:3-4` | 头部写“文档版本 v1.0”“上位依据 PRD v1.0”，PRD 实际是 v1.1。 | 改为“SRS v1.1，上位依据 PRD v1.1、CANONICAL-FACTS v1.0”。 |
| P2-02 | `glossary.md:58` | AC 范围写“AC-01～AC-43”，PRD 实际有 AC-01～AC-46。 | 改为“AC-01～AC-46”。 |
| P2-03 | `README.md:76-93` | 文档索引缺 `personas-journeys.md`、`requirement-tree.md`、`glossary.md`、`figures.md`、`self-check.md`、`ADR.md`、`TEST-REPORT.md`、`ASSETS.md` 和评审报告。 | 按 `docs/` 目录补齐索引，至少把需求、设计、测试、验收四组都列全。 |
| P2-04 | `PRODUCT-BRIEF.md:62`；`UI-DESIGN-SYSTEM.md:154`；`API-CONTRACT.md:153`；`DATA-MODEL.md:282`、`:289`、`:292`；`TEST-PLAN.md:113`、`:172` | 状态标签仍出现“已入住”，权威事实表要求统一为“在住”；“无到店”和“未到店”也混用。 | 状态标签统一“在住”；功能名称统一“未到店”。动作描述可用“已办理入住”，不要用“已入住”做状态名。 |
| P2-05 | `USER-MANUAL.md:13`、`:181` | 第 13 行写“维护未来 92 天内的价格与停售”，实际可改今天至今天+365 的日期，单次区间不超过 92 天；第 181 行写法是对的。 | 改为“维护未来 365 天内的价格与停售，单次区间不超过 92 天”。 |
| P2-06 | `TEST-REPORT.md:12`、`:17`、`:129`、`:130`、`:137`；`pytest-coverage.txt`；`REVIEW-TESTS.md:12`；`evidence/perf-ab-availability-50c.txt:31` | 报告写“89% 行/分支”，实际证据是行覆盖 92.39%、分支覆盖 78.85%、合计 89%；报告写 RPS 1,369，证据写 1,431.34；报告写 12,826 次请求，证据 JSON 是 12,816；报告写数据库 320KB，实际 335,872 字节（约 328KiB）。 | 按证据改为“行 92.39%、分支 78.85%、合计 89%”、RPS 1,431.34、请求数 12,816、数据库约 328KiB；如果 1,369 来自另一次运行，必须补那次运行的原始文件。 |
| P2-07 | `08-dashboard.png`；`25-booking-mobile-bottom.png`；`19-order-lookup-cancel-ready.png`、`26-404.png`；`TEST-REPORT.md:119` | 看板截图同时显示“已退出登录”和“登录成功”两条提示，且遮住“今日到店”列表；`25-booking-mobile-bottom.png` 实际是 1200×797 桌面图，不是移动端；19、25、26 三张没有被手册或报告表引用；375px 宽度没有直接截图，移动端证据是 390px。 | 重拍 08，只保留一条与当前登录状态一致的提示；重命名 25 或补真正的移动端底栏图；在手册或报告里引用 19、26；补一张 375px 截图，或在报告中明确写“390px 实测”。 |
| P2-08 | `UI-DESIGN-SYSTEM.md:191` | “日期区间选择（默认最近 7 天）+ 导出？本期不做导出，只展示。”仍然保留问号式待定。 | 改为“本期只展示，不提供导出”。 |
| P2-09 | `PRODUCT-BRIEF.md:156`；`figures.md:29`；`UI-DESIGN-SYSTEM.md:21-33` | 产品基线写暖沙 `#F4EFE6`、墨绿 `#1F2A24`；架构图清单和 UI 规范写暖沙 `#F3EDE2`、墨绿/主文字 `#1c2721`。 | 确定一套品牌令牌：以实际界面使用的 `#F3EDE2` 和 `#1c2721` 为准，回改产品基线；或反向统一。三处只能留一套。 |
| P2-10 | `USER-MANUAL.md:136`；`23-staff-login-mobile.png`；`USER-MANUAL.md:165-167` | 第 136 行“系统列出租该房型可用房”有语病，应为“列出该房型可用房”；移动端登录页写“忘记密码请联系店长重置”，但系统没有密码重置功能，文档也没有写重置步骤；4.7 散客入住没有配图。 | 修正文字；把“忘记密码”改为“账号由管理员维护，请联系店长处理”，并在部署文档写明改密只能改数据库或重建；给散客入住补一张截图，或明确说明该步骤以文字为准。 |

---

## 4. 链接、锚点与截图核验

| 检查项 | 检查数量 | 失效数量 | 结论 |
|---|---:|---:|---|
| Markdown 文件（含根 README） | 29 | — | 全部可读 |
| Markdown 相对链接与图片引用 | 81 | 1 | 唯一失效：`README.md:93` 指向不存在的 `ACCEPTANCE-REPORT.md`；`DEPLOYMENT.md:4`、`:267` 还有两处文字引用同一缺失文件 |
| 架构 HTML 内部锚点 | 25 个链接、19 个目标、152 个 ID | 0 | 无缺失，无重复 ID |
| 架构 HTML 外链、图片、外部脚本 | 外链 0、`<img>` 0、外部脚本 0 | 0 | 可离线打开；文中两处 `http://` 只是 SVG 命名空间和验收 curl 命令，不是外部资源 |
| 截图文件 | 26 | 0 | 26 张全部存在，均为真实 PNG |
| 手册引用截图 | 23 | 0 | 23 张全部存在，路径正确 |
| 未被引用的截图 | 3 | — | `19-order-lookup-cancel-ready.png`、`25-booking-mobile-bottom.png`、`26-404.png` 未在手册或报告表里出现 |
| 移动端截图 | 3 | 0 | 18、22、23 均为 390×844；覆盖首页、预定页、员工登录；没有 375px 直接证据 |

### 4.1 抽查截图结论（共查看 14 张）

| 截图 | 与手册/文档的对应 | 结论 |
|---|---|---|
| `01-home-desktop.png` | 首页品牌、查询表单、默认今天/明天 | 真实、清晰，与手册 3.1 一致 |
| `02-rooms.png` | 4 种房型、日期摘要、查询条 | 与手册 3.2 一致 |
| `04-booking-form.png` | 姓名、手机号、邮箱、到店时间、订单摘要、逐夜价 | 与手册 3.3 一致 |
| `05-booking-success.png` | 订单号 `YJ20261214000012`、待入住、¥688、规则 | 与手册 3.3、测试报告 E2E-01 一致 |
| `06-order-lookup.png` | 查询结果页，入住日当天无取消按钮 | 内容真实，但只展示结果，没有展示“输入订单号+手机号”的表单，步骤对应有歧义 |
| `08-dashboard.png` | 入住率 4/29=13.8%、营收、到店、离店、房态 | 数字与页面一致，但两条登录提示互相矛盾并遮挡列表，属截图质量问题 |
| `10-checkin.png` | 今日到店、选房 305、301/302/303/304 不可选 | 与手册 4.4 的“待清洁/占用/维修不可选”一致 |
| `13-checkout.png` | 已退房、305、员工可见完整手机号、证件号掩码 | 与手册 4.5、接口契约脱敏规则一致 |
| `14-rooms-board.png` | 30 间、20 可用/4 占用/5 待清洁/1 维修 | 与手册 4.6 一致 |
| `15-rates.png` | 价格日历、周末 791、今天 14 日、单次 92 天提示 | 与手册 5.1 基本一致；手册第 13 行的“未来 92 天内”与页面提示不一致 |
| `17-reports.png` | 7 天区间、14 间夜、29 可售、6.9%、口径说明 | 与手册 5.2 一致 |
| `18-home-mobile.png` | 390px 首页、单列、查询区 | 移动端覆盖成立；未覆盖 375px |
| `22-booking-mobile.png` | 390px 预定页、底部固定总价与提交按钮 | 与手册第 6 节一致 |
| `23-staff-login-mobile.png` | 390px 登录页、演示账号区折叠 | 真实；折叠态正常，但“忘记密码请联系店长重置”没有对应功能说明 |

补充：`25-booking-mobile-bottom.png` 实际是 1200×797 的桌面页面，不是移动端底栏；文件名会误导后续引用。`08-dashboard.png` 的“已退出登录”和“登录成功”同时出现，属于截图时未清理的状态。

---

## 5. 使用手册可操作性复核

| 步骤 | 手册位置 | 判定 | 说明 |
|---|---|---|---|
| 1. 首页选择日期、人数、房间数，点击“查询空房” | 3.1 | 可照做 | 截图 01、02 对应；默认今天/明天、2 成人、1 间 |
| 2. 从列表进入房型详情，查看逐夜价和总价 | 3.2 | 可照做 | 截图 02、03 对应；页面有日期查询条和房型卡片 |
| 3. 填写入住人姓名、手机号，勾选取消规则并提交 | 3.3 | 可照做 | 截图 04、05 对应；提交后显示订单号和金额 |
| 4. 在“我的预定”输入订单号和手机号查单 | 3.4 | 有歧义 | 截图 06 只展示查询结果，没有展示输入表单；手册文字与截图步骤不完全对应 |
| 5. 入住日前取消并二次确认 | 3.5 | 可照做 | 截图 20、21 对应；原因选填，提示最多 100 字符 |
| 6. 前台登录 | 4.1 | 可照做 | 截图 07、23 对应；移动端演示账号区默认折叠 |
| 7. 看板查看今日到店/离店/在住，进入办理入住 | 4.2、4.4 | 可照做 | 截图 08、09、10、11 对应；但 08 的提示条会遮挡列表 |
| 8. 选择房间、登记证件、收押金、确认入住 | 4.4 | 可照做 | 截图 10 显示选房；押金和证件步骤在后续页面，手册描述清楚 |
| 9. 办理退房，查看参考尾款和退款 | 4.5 | 有风险 | 截图 12、13 对应；但 `REVIEW-CODE` 的 P1-01 指出退款金额输入框实际不接受负数，手册说“负数表示退款”在界面上走不通 |
| 10. 房态看板筛选和修改房间状态 | 4.6 | 可照做 | 截图 14 对应；30 间房和四类状态数量正确 |
| 11. 店长价格日历批量改价/停售 | 5.1 | 有歧义 | 页面提示“一次最多 92 天”是对的；手册第 13 行“未来 92 天内”容易被理解成只能改 92 天，实际可改 365 天、单次 92 天 |
| 12. 店长查看经营日报 | 5.2 | 可照做 | 截图 17 对应；默认最近 7 天，含口径说明 |
| 13. 移动端完成首页查询、预定、员工登录 | 6 | 可照做 | 截图 18、22、23 对应；实际宽度 390px，未直接证明 375px |

结论：手册大部分步骤可以照着操作；主要问题是查单截图没有展示输入表单、价格日历的“92 天”表述、以及退款步骤在界面上走不通。后一条不是文字问题，是代码评审已经复现的功能缺陷。

---

## 6. 测试报告数据复核

| 报告数字 | 证据或复算 | 结论 |
|---|---|---|
| 224 passed | `pytest-coverage.txt` 末尾：`224 passed, 1 warning in 12.65s` | 可复算，一致 |
| 覆盖率 89% | 证据 `TOTAL 2010 153 558 94 89%`；`REVIEW-TESTS` 重跑为行 92.39%、分支 78.85% | 89% 是行/分支合计，不是“行和分支都是 89%”；报告表述不准确 |
| 黑盒 50/50 | `blackbox.txt` 50 行 `PASS`、0 行 `FAIL`、末行“50/50 通过” | 隔离新库可复算；但 `REVIEW-TESTS` 在 8080 实测 48/49，散客入住 409 `ROOM_UNAVAILABLE`，报告没有说明这个环境差异 |
| p95 53ms | `perf-ab-availability-50c.txt`：95% 53ms、99% 72ms、0 失败 | 数值可复算，但 AB 只跑了 13.973 秒，不是验收要求的 30 秒 |
| RPS 1,369 | 同一证据写 `Requests per second: 1431.34` | **不一致**，报告应为 1,431.34，或补另一次运行的证据 |
| 服务端 12,826 次请求 | `perf-20261214-135338.json` 写 `requests: 12816` | **不一致**，差 10 次；来源不明 |
| 数据库 320KB | 实际 `data/hotel.db` 为 335,872 字节，约 328KiB；`status.sh` 显示 328K | **不一致**，应改为约 328KiB |
| 恢复 37 单 | `ops-backup-restore.txt`：`orders-before=37`、`orders-after=37` | 可复算，一致 |
| 启动 1.12 秒 | 同文件：`real 1.12` | 可复算，一致 |
| 首屏 JS gzip 219.3KB | 按 `apps/web/dist/assets/*.js` 逐文件 gzip 复算：219.3KiB；CSS 10.9KiB | 可复算，一致 |
| RSS 34.1MB | 没有原始采样文件；本次只读查询 `/api/metrics` 为 76.2MB（仍低于 200MB） | **不可复算**；报告应补采样文件，或改述为“本次实测 76.2MB，低于门槛” |
| CPU 0.2% | 没有原始采样文件；报告自己写“5 秒采样”，PRD 要求静置 10 分钟、取 5 分钟均值 | **不可复算，方法不符** |
| LCP 96ms | 没有 Lighthouse 报告；报告写 PerformanceObserver，PRD 要求 Lighthouse 移动端模拟 4G 连续 3 次取中位数 | **不可复算，方法不符** |
| 一键安装 7.52 秒 | `setup.log` 末尾 `real 7.52` | 可复算，一致 |

复核结论：**224、89%（合计）、37 单、1.12 秒、219.3KB、7.52 秒可以复算**；50/50 只在新库成立，8080 上是 48/49；RPS、请求数、数据库大小与证据不一致；RSS、CPU、LCP 没有符合验收方法的原始证据。测试报告不能把这些项全部写成“通过”。

---

## 7. 必须修订清单（按优先级）

1. **先修 P0 功能缺陷，再谈文档通过。** 按 `REVIEW-TESTS` P0-1 修“待清洁房计入今日可售、下单成功但入住无房”的库存与分房不一致；按 `REVIEW-CODE` P0-01 修多间房押金少记。这两项不修，任何验收报告都不能写通过。
2. **补 `docs/06-acceptance/ACCEPTANCE-REPORT.md`。** 逐条写 AC-01～AC-46 结论，附 NFR 实测值、缺陷清单、评审结论、已知限制；必须如实写入当前 P0 和 FAIL 结论。同步修 README 第 93 行和 DEPLOYMENT 第 4、267 行。
3. **统一测试结论。** 把 TEST-REPORT 的“无 P0/P1、50/50”改为“8080 48/49，隔离新库 50/50；存在 P0/P1，见 REVIEW-CODE/REVIEW-TESTS”；补冻结证据和提交号。
4. **统一数据模型与实际建表。** `staff_sessions` 补 `role`；`order_events.type` 补 `CHECK`；以 `apps/server/app/schema.sql` 为准回写 `DATA-MODEL.md`。
5. **补齐性能验收证据。** 按 PRD 的 50 并发 30 秒、Lighthouse 移动端 4G 三次取中位数、10 分钟 RSS/CPU 采样重跑；跑不了就把 TEST-REPORT 改成“未验证”。
6. **修 TEST-PLAN。** 状态改为已执行；白盒路径改成 Python 文件；删除不存在的旧脚本引用。
7. **修日期和事件口径。** 未到店统一“仅入住日当天”；事件类型统一 `order_created`/`order_cancelled`；API 契约状态表、术语表同步。
8. **修版本门槛和权限。** ADR-02 改 Python 3.12+、Node 20.19+，`scripts/lib.sh` 比较完整 Node 版本；`backup.sh` 加 `umask 077`、备份目录 700、历史文件 600。
9. **修详细设计的旧表述。** 删除 sessionStorage 手机号；CSP 补 `font-src`、`base-uri`、`form-action`、`object-src`；状态从“待评审”改为实际状态。
10. **修 P2 批次。** SRS 版本、术语表 AC 范围、README 索引、状态标签、手册 92 天表述、测试报告 RPS/请求数/数据库大小/覆盖率表述、截图 08 和 25、品牌色值、手册语病。

---

## 8. 做得好的 3 点

1. **权威数字集中管理，核心口径没有被改乱。** `CANONICAL-FACTS.md` 把房型、价格、房量、日期窗口、状态、押金、限流、报表跨度集中到一张表，并列出禁止出现的错误口径。实际核对中，`68800/78800/128800/108800`、`10/8/6/6`、`27.6%`、`8/29`、`92 天`、`365 天`、`20000 分押金`、`YJ+8 位日期+6 位序号` 在 PRD、SRS、API、数据模型、测试报告、手册里基本一致；生产文档里没有再出现 `8/30`、`26.7%`、旧房型名、旧基准价。
2. **需求追溯和测试分层做得扎实。** PRD 有 FR-01～FR-20 和 AC-01～AC-46，SRS 有 61 个子需求，业务规则有 BR-01～BR-41，需求树能一路对到 AC；测试计划分单元、集成、黑盒、白盒、并发、端到端、非功能七层，证据目录里确实能找到 pytest、黑盒、AB、备份恢复、前端单测的原始输出。这不是只有目录没有内容的文档集。
3. **架构图、使用手册和运行证据是真实可查的。** 架构 HTML 14 章、16 张图、25 个内部链接 0 缺失、152 个 ID 无重复、无外链、无占位符，能离线打开；使用手册 23 张引用截图全部存在，移动端 3 张也真实；8080 实例当前健康检查 200，`/api/health/live`、`/api/health/ready`、SPA 回落、`/api/nope` 返回 JSON 404、指标无令牌 401 都与文档一致。备份恢复 37 单、冷启动 1.12 秒也有原始输出。

---

## 9. 附录：执行的检查命令与结果

```text
# 1. 文件与目录
find docs -type f | sort
# 结果：docs 下 37 个非截图文件（含 8 份 evidence）和 26 张截图；06-acceptance 现有 7 份评审/复核报告，但没有 ACCEPTANCE-REPORT.md

# 2. 文档规模
wc -l README.md docs/**/*.md docs/02-architecture/architecture.html
# 结果：README 103 行；PRD 1201 行；SRS 796 行；architecture.html 3538 行；TEST-PLAN 343 行；TEST-REPORT 212 行

# 3. Markdown 相对链接
python 脚本遍历 29 个 Markdown 文件（含根 README）
# 结果：81 个相对链接，1 个失效：README.md -> docs/06-acceptance/ACCEPTANCE-REPORT.md

# 4. 架构 HTML
python 扫描
# 结果：342,292 字节；3,538 行；152 个 ID，0 重复；25 个内部链接，0 缺失；
#       16 张正文图；72 张表；无 TODO/TBD/占位符；无外链图片/脚本

# 5. 截图
file docs/assets/screenshots/*
# 结果：26 张全部为 PNG；桌面 1200x797，移动端 18/22/23 为 390x844
# 手册引用 23 张，全部存在；未引用 19、25、26

# 6. pytest 证据
tail docs/04-testing/evidence/pytest-coverage.txt
# 结果：TOTAL 2010 153 558 94 89% / 224 passed, 1 warning in 12.65s
# REVIEW-TESTS 重跑：行 92.39%、分支 78.85%

# 7. 黑盒证据
grep -c '^  PASS' docs/04-testing/evidence/blackbox.txt
# 结果：50；FAIL 0；隔离新库“50/50 通过”
# REVIEW-TESTS 在 8080 实测：48/49，散客入住 409 ROOM_UNAVAILABLE

# 8. AB 证据
grep -E 'Time taken|Requests per second|95%' docs/04-testing/evidence/perf-ab-availability-50c.txt
# 结果：13.973 秒；1431.34 RPS；95% 53ms；20000 请求；0 失败

# 9. 备份恢复
cat docs/04-testing/evidence/ops-backup-restore.txt
# 结果：备份 328K；orders-before=37；start real 1.12；orders-after=37；health ok

# 10. 前端 gzip
python 逐文件 gzip
# 结果：JS 20 个文件，gzip 合计 219.3KiB；CSS 10.9KiB

# 11. 运行实例（只读）
./scripts/status.sh
# 结果：运行中（PID 65352），健康 {"status":"ok","db":"ok"}，数据库 328K
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8080/api/health
# 200
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8080/api/health/live
# 200
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8080/api/health/ready
# 200
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8080/staff/orders
# 200，text/html（SPA 回落）
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8080/api/nope
# 404，application/json
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8080/api/metrics
# 401

# 12. 数据库结构（只读）
python sqlite3 只读连接 data/hotel.db
# 结果：user_version=2；4 房型；30 房间；37 订单；1600 条价格；
#       staff_sessions 列包含 jti/staff_id/role/issued_at/expires_at/revoked_at/user_agent；
#       order_events 列没有 type 的 CHECK 约束

# 13. 文件权限
stat -f '%Sp %Lp %N' data data/hotel.db data/backups .env
# 结果：data 700；hotel.db 600；backups 755；.env 600
# 说明：数据库与父目录符合要求；backups 目录 755，历史备份有 644 文件，与文档的 0600/0700 不符

# 14. 日志
tail -5 logs/server.log
# 结果：JSON 行，含 ts/level/requestId/method/route/status/durationMs；未发现完整手机号或证件号

# 15. 版本控制状态
git status --short
# 结果：仓库没有任何提交，全部文件为未跟踪；证据无法用提交号固定
```

### 9.1 评审限制

- 本次没有执行破坏性命令，没有停止 8080 服务，没有修改数据库，没有重新跑 50 并发压测、Lighthouse 或 10 分钟资源采样。
- 性能、RSS、CPU、LCP 的结论来自现有证据文件和当前只读采样；没有原始文件的项目已在第 6 节标为“不可复算”。
- 截图逐张查看了 14 张，覆盖桌面首页、列表、预定、成功、查单、看板、入住、退房、房态、价格、日报、权限和 3 张移动端；没有对 26 张逐像素检查。
- 评审期间仓库仍在被并行修改，`REVIEW-CODE.md`、`REVIEW-TESTS.md`、`REVIEW-DETAILED-DESIGN-RECHECK.md` 是本报告写完后才出现的；本报告已按它们当前的内容更新结论。
- 评审只新增本文件，没有修改任何其它文档、代码或配置。

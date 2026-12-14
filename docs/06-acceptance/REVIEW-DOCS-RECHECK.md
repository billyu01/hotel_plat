# 屿居酒店管理系统 · 交付文档验收复评

> 复评对象：根 `README.md`、`docs/` 全部文档、`docs/04-testing/evidence/*`、`docs/06-acceptance/*`、当前 8080 实例  
> 复评日期：2026-12-14 14:12（Asia/Shanghai）  
> 复评性质：针对 `REVIEW-DOCS.md` 中 P0/P1/P2 的定向复核，不重新全量评审  
> 复评结论：**CONDITIONAL（暂不能签署；补齐第 3 节条件后可签署）**

---

## 1. 结论

**原阻断项已大部分修复，但当前仍不能签署文档验收。**

已确认修复的部分：

- `ACCEPTANCE-REPORT.md` 已新增，DoD、FR、NFR、缺陷、已知限制、签署页齐全；README 第 103 行和 DEPLOYMENT 第 4、268 行的引用已有效。
- README 文档索引已补到 24 条，需求、设计、测试、验收四组文档都能找到。
- `DATA-MODEL.md` 的 `staff_sessions.role` 与 `order_events` 的 `CHECK` 已与实际 `schema.sql` 对齐。
- API 契约“未到店仅入住日当天”、术语表事件类型与 AC-46、详细设计的 sessionStorage/CSP/状态、ADR 的 Python 3.12、`lib.sh` 的 Node 20.19、UI 文字/装饰令牌、手册“365 天/单次 92 天”均已修正。
- TEST-PLAN 已改为“已执行”，白盒路径已换成 Python。
- 性能证据已补 30 秒 AB：36,224 请求、0 失败、p95 78ms、p99 129ms；4G LCP 三次采样 1.47s/1.47s/1.50s；测试数 232、覆盖率行 92.46%、分支 83.33%。
- 截图已补到 27 张，新增 375px 首页和真正的移动端底栏；手册 27 张引用全部有效；链接检查 92 个相对链接 0 失效。

但不能签署的原因：

1. **验收报告提前写了 PASS，引用的两份复评报告实际不存在。** `ACCEPTANCE-REPORT.md` 第 9、84-86、145、147 行把代码评审、测试效果评审、文档验收都写成“复评 PASS”，但截至 14:12，`REVIEW-CODE-RECHECK.md`、`REVIEW-TESTS-RECHECK.md` 均未生成；现有的 `REVIEW-CODE.md` 仍是 CONDITIONAL（P0 1/P1 3），`REVIEW-TESTS.md` 仍是 FAIL（P0 1/P1 8）。验收报告不能先写结论再等证据。
2. **资源采样证据缺失。** `TEST-REPORT.md` 第 215 行把 `resource-sample.json` 列为“10 分钟资源采样”，但该文件不存在；报告和验收报告仍写“空闲 RSS 34.1MB、CPU 0.2%”，没有原始文件可复算，而且 CPU 写的是“5 秒采样”，与 PRD 的“静置 10 分钟、取 5 分钟均值”不一致。
3. **待清洁房的新规则没有同步全部文档。** CANONICAL、PRD A-06、SRS FR-14.3 的描述、API 契约、数据模型、术语表已经改成“入住日为今天时，当天可售量排除待清洁房”，但 PRD 第 934 行 BR-10 仍写“房型房间数 − 维修房数”，SRS 第 238 行 FR-03.3 仍写 `sellable = roomCount − maintenanceCount`，SRS 第 653 行 FR-14.3 的数据校验也仍只减维修房。读这几条会得到旧结论。
4. **测试报告自身没有完成收尾。** `TEST-REPORT.md` 第 25 行仍写“无 P0/P1 未修复缺陷”；第 130 行仍写“12,826 次请求”，第 185 行仍写“ab 20,000 请求”，第 199 行仍写“p95 53ms”。这些数字与新证据（36,224 请求、p95 78ms）和两份首轮评审的 P0 结论对不上。
5. **证据没有冻结。** 仓库当前没有任何 Git 提交，`git status` 全部是未跟踪文件；截图、证据、报告仍在被并行修改，第三方无法用提交号复现同一份结果。验收报告没有记录文件哈希、数据库快照和命令执行时间。

问题数量：**P0 = 1 项，P1 = 4 项，P2 = 4 项**。

---

## 2. 原问题复核表

| 原编号 | 原问题 | 复核结果 | 证据 |
|---|---|---|---|
| P0-01 | 验收报告缺失，README/DEPLOYMENT 引用失效 | **已修复** | `ACCEPTANCE-REPORT.md` 存在；README 第 103 行、DEPLOYMENT 第 4/268 行有效；92 个相对链接 0 失效 |
| P0-02 | TEST-REPORT 与独立评审结论相反 | **部分修复** | 新证据和数字已补；但 `REVIEW-CODE-RECHECK.md`、`REVIEW-TESTS-RECHECK.md` 未生成，旧评审仍是 CONDITIONAL/FAIL，TEST-REPORT 仍写“无 P0/P1” |
| P1-01 | DATA-MODEL 的 `staff_sessions.role`、`order_events` CHECK 与实际不一致 | **已修复** | `DATA-MODEL.md:44-52`、`:163-174` 与 `schema.sql:15-23`、`:131-142` 一致 |
| P1-02 | 性能证据不是 30 秒，LCP/RSS/CPU 方法不符 | **部分修复** | 30 秒 AB 与 4G LCP 已补；`resource-sample.json` 仍缺失，LCP 用 CDP 仿真不是 Lighthouse |
| P1-03 | TEST-PLAN 仍是“待执行”，白盒路径是 TypeScript | **已修复** | `TEST-PLAN.md:3` 改为“已执行”；`domain/*.ts`、`lib/*.ts`、`blackbox.mjs`、`concurrency.sh` 已无命中 |
| P1-04 | API 状态表“未到店当天及以后”与权威表冲突 | **已修复** | `API-CONTRACT.md:296-300` 改为“仅入住日当天可”；术语表同步 |
| P1-05 | 术语表事件类型 `created`/`cancelled` 与权威表冲突 | **已修复** | `glossary.md:44` 改为固定 8 类 `order_created`/`order_cancelled` 等 |
| P1-06 | 详细设计仍写 sessionStorage 手机号、旧 CSP、状态待评审 | **已修复** | `DETAILED-DESIGN.md:3` 改为已通过复审；`:267` 补全 CSP；`:293` 明确不写 sessionStorage |
| P1-07 | ADR Python ≥3.11、lib.sh 只检查 Node 主版本 | **已修复** | `ADR.md:20` 改为 Python ≥3.12/Node ≥20.19；`lib.sh:31-39` 比较主次版本 |
| P1-08 | 备份目录 755、历史文件 644，与文档 0600/0700 不符 | **已修复** | `data/backups` 700，三个备份文件均 600 |
| P1-09 | 证据没有提交号，无法冻结 | **未修复** | `git status` 全部未跟踪，无提交；验收报告无哈希/快照 |
| P1-10 | 幂等重放返回 201，没有 `Idempotent-Replay` | **已修复** | `public.py:121-124` 重放置 200 和头；`test_api_public.py:201-215` 断言 201/200/200 |
| P1-11 | 看板 expected 与契约/测试不一致 | **已修复** | `API-CONTRACT.md:195-197` 已改为 `confirmed/checked_in/checked_out`，与 `dashboard.py:105-110` 一致 |
| P2-01 | SRS 头写 PRD v1.0 | **已修复** | `SRS.md:3-4` 改为 v1.1、PRD v1.1 |
| P2-02 | 术语表 AC-01～AC-43 | **已修复** | `glossary.md:58` 改为 AC-01～AC-46 |
| P2-03 | README 索引缺文档 | **已修复** | README 文档索引 24 条，覆盖需求、设计、测试、验收 |
| P2-04 | “已入住/在住”“无到店/未到店”混用 | **部分修复** | 生产文档基本统一；`README.md:46`、`TEST-REPORT.md:54/103/115/182` 仍用“无到店”，`TEST-REPORT.md:187` 仍用“已入住” |
| P2-05 | 手册“未来 92 天内” | **已修复** | `USER-MANUAL.md:13` 改为“未来 365 天内（单次不超过 92 天）” |
| P2-06 | TEST-REPORT 与证据数字不一致 | **部分修复** | 主表已用新数字；第 130/185/199 行仍保留 12,826/20,000/53ms |
| P2-07 | 截图 08 提示条、25 不是移动端、缺 375px | **已修复** | 08 已重拍无提示条；25 为 390×844；新增 27-home-mobile-375.png（375×812）；手册 27 张引用全部存在 |
| P2-08 | UI 规范“导出？”未定 | **已修复** | `UI-DESIGN-SYSTEM.md:205` 改为“本期只展示，不提供导出” |
| P2-09 | 品牌色值不一致 | **部分修复** | 产品基线改为 `#1C2721/#F3EDE2`；`figures.md:29` 仍写 `#1F2A24` |
| P2-10 | 手册语病、密码重置、散客无图 | **部分修复** | “列出租”已改；密码重置提示和散客截图仍需确认 |

---

## 3. 剩余问题清单

### 3.1 P0（阻断签署）

| 编号 | 文件与定位 | 问题 | 建议处理 |
|---|---|---|---|
| R-P0-01 | `ACCEPTANCE-REPORT.md:9`、`:84-86`、`:145`、`:147`；`REVIEW-CODE.md:10-17`；`REVIEW-TESTS.md:10-19` | 验收报告已写“结论：通过（PASS）”“无未关闭 P0/P1”，并把代码评审、测试效果评审、文档验收都写成“复评 PASS”。但 `REVIEW-CODE-RECHECK.md`、`REVIEW-TESTS-RECHECK.md` 在 14:12 仍不存在，现有代码评审仍是 CONDITIONAL（P0 1/P1 3），测试评审仍是 FAIL（P0 1/P1 8）。这属于先写结论、后等证据。 | 先补 `REVIEW-CODE-RECHECK.md`、`REVIEW-TESTS-RECHECK.md`，逐条关闭首轮 P0/P1；再根据复评结论修改验收报告。复评报告生成前，验收报告应改为“有条件通过/待复评”，不能写 PASS。 |

### 3.2 P1（签署前必须修正）

| 编号 | 文件与定位 | 问题 | 建议 |
|---|---|---|---|
| R-P1-01 | `TEST-REPORT.md:19`、`:135-136`、`:215`；`ACCEPTANCE-REPORT.md:61` | `resource-sample.json` 不存在，但 TEST-REPORT 把它列为“10 分钟资源采样”；RSS 34.1MB、CPU 0.2% 没有原始文件可复算，CPU 还写“5 秒采样”，与 PRD 的“静置 10 分钟、取 5 分钟均值”不一致。 | 补 `resource-sample.json`（至少包含时间戳、采样间隔、RSS、CPU、数据目录大小）；没有就删掉这些数字，改为“未采样/未验证”。 |
| R-P1-02 | `PRD.md:934`；`SRS.md:238-241`、`:653`；对照 `CANONICAL-FACTS.md:36`、`API-CONTRACT.md:100`、`DATA-MODEL.md:225-238`、`PRD.md:92` | 待清洁房的新规则只改了一部分：CANONICAL、PRD A-06、SRS FR-14.3 描述、API、数据模型、术语表都说“入住日为今天时，当天可售量排除待清洁房”；但 PRD BR-10 仍写“房型房间数 − 维修房数”，SRS FR-03.3 仍写 `sellable = roomCount − maintenanceCount`，SRS FR-14.3 数据校验也仍只减维修房。 | 统一写成：`sellable(d) = 房间数 − 维修房 −（d == 今天 ? 待清洁房 : 0）`；PRD BR-10、SRS FR-03.3、SRS FR-14.3 三处同步。 |
| R-P1-03 | `TEST-REPORT.md:25`、`:130`、`:185`、`:199` | TEST-REPORT 仍写“无 P0/P1 未修复缺陷”；仍保留“12,826 次请求”“ab 20,000 请求”“p95 53ms”三个旧数字。这些与新证据（36,224 请求、p95 78ms）和两份首轮评审的 P0 结论对不上。 | 第 25 行改为“首轮 P0/P1 已修复，复评见 REVIEW-CODE-RECHECK/REVIEW-TESTS-RECHECK”；第 130/185/199 行统一用 36,224、p95 78ms，或删掉无证据的 12,826。 |
| R-P1-04 | 仓库根目录；`ACCEPTANCE-REPORT.md:1-5`；`REVIEW-TESTS.md:46-54` | 证据没有冻结：`git status` 显示仓库没有任何提交，全部文件未跟踪；验收报告没有记录提交号、文件哈希、数据库快照和命令执行时间。第三方无法复现同一份结果。 | 打一个验收提交，或在验收报告附 `docs/04-testing/evidence/*` 的 SHA-256 清单、数据库快照路径、服务启动时间和执行命令。 |

### 3.3 P2（不阻断，随版本修订）

| 编号 | 文件与定位 | 问题 | 建议 |
|---|---|---|---|
| R-P2-01 | `TEST-REPORT.md:21`、`:133`；`ACCEPTANCE-REPORT.md:133` | LCP 用 CDP 4G 仿真（1.6Mbps/150ms）三次采样，不是 PRD NFR-02 写的 Lighthouse 移动端模拟 4G。验收报告已如实写“不是 Lighthouse 原始报告”，属于方法偏差，不是隐瞒。 | 如果接受 CDP 等价方法，在 PRD NFR-02 补一句“允许 CDP 4G 仿真，记录三次中位数”；否则补 Lighthouse 报告。 |
| R-P2-02 | `ACCEPTANCE-REPORT.md:66`、`:125` | NFR-09 写“Safari 未做真实设备回归”，判定“部分通过”，但总体验收仍写 PASS。产品基线要求 Chromium 最新和 Safari 最新都可访问。 | 把 Safari 列为明确的遗留条件，或在验收报告中把 NFR-09 改为“条件通过”，不要与总体 PASS 混在一起。 |
| R-P2-03 | `figures.md:29`；`PRODUCT-BRIEF.md:156` | 产品基线写墨绿 `#1C2721`、暖沙 `#F3EDE2`；架构图清单仍写墨绿 `#1F2A24`。 | 架构图清单改为 `#1C2721`，与产品基线和 UI 令牌一致。 |
| R-P2-04 | `README.md:46`；`TEST-REPORT.md:54/103/115/182/187` | “无到店”和“未到店”仍混用；“已入住”仍出现在 TEST-REPORT 的 D-08 行。权威事实表要求状态标签统一“在住”，功能名称统一“未到店”。 | 把“无到店”改为“未到店”，D-08 的“已入住”改为“在住”。 |

---

## 4. 复评实测结果

| 检查项 | 结果 | 说明 |
|---|---|---|
| Markdown 文件 | 30 个 | 含根 README 和本复评报告 |
| Markdown 相对链接 | 92 个，0 失效 | README 第 103 行验收报告链接已有效；DEPLOYMENT 第 4/268 行引用有效 |
| 架构 HTML 内部锚点 | 25 个链接，0 缺失 | 152 个 ID，无重复；16 张图、72 张表 |
| 截图 | 27 张，全部 PNG | 新增 27-home-mobile-375.png（375×812）；25-booking-mobile-bottom.png 已改为 390×844 |
| 手册截图引用 | 27 张，全部存在 | 手册已引用 25 和 27；无失效截图 |
| pytest | 232 passed，1 warning | `pytest-coverage.txt` 末行 |
| 覆盖率 | 行 92.46%、分支 83.33%、汇总 90% | `TOTAL 2028 153 564 94 90%` 复算 |
| 前端单测 | 38 passed，4 个文件 | `frontend-tests.txt` |
| 黑盒 | 50/50，0 失败 | `blackbox.txt`，隔离新库 |
| 30 秒 AB | 36,224 请求，30.001 秒，0 失败，p95 78ms，p99 129ms，1,207 RPS | `perf-ab-availability-50c-30s.txt` |
| 4G LCP | 1,472 / 1,468 / 1,500ms，中位数 1,472ms | `lcp-4g.json`，3 次 |
| 数据库 | 335,872 字节，约 328KiB | `data/hotel.db` |
| 备份权限 | `data/backups` 700；3 个备份文件 600 | `stat` 实测 |
| 资源采样 | `resource-sample.json` 不存在 | RSS/CPU 无法从证据复算 |
| 代码/测试复评 | 两份文件均不存在 | 现有 `REVIEW-CODE.md` 仍 CONDITIONAL，`REVIEW-TESTS.md` 仍 FAIL |
| 版本控制 | 无提交，全部未跟踪 | 证据无法用提交号固定 |

---

## 5. 验收报告本身的质量

`ACCEPTANCE-REPORT.md` 的结构是合格的：DoD 7 项、FR-01～FR-20、NFR-01～NFR-11、缺陷表、已知限制、签署页都有，数字也基本引用了新证据。问题不在格式，而在**结论写得比证据早**：

- 第 9 行写“通过（PASS）”“无未关闭 P0/P1”，但代码/测试复评报告不存在；
- 第 84-85 行写“修复后复评 PASS”，但没有文件；
- 第 145 行把文档验收也写成“PASS（复评）”，而本复评结论是 CONDITIONAL；
- 第 147 行列的复评路径里，`REVIEW-CODE-RECHECK.md`、`REVIEW-TESTS-RECHECK.md` 缺失。

因此本报告不能同意“文档验收 PASS”。建议把验收报告第 1 节改为“有条件通过，待代码/测试复评与资源采样证据补齐”，等两份复评和资源文件实际出现后再改 PASS。

---

## 6. 必须修订清单（按顺序）

1. **补两份复评**：`REVIEW-CODE-RECHECK.md`、`REVIEW-TESTS-RECHECK.md`，逐条关闭 `REVIEW-CODE.md` 的 P0-01/P1-01～P1-03 和 `REVIEW-TESTS.md` 的 P0-1/P1-1～P1-8；复评结论必须是独立、可复核的。
2. **补资源采样**：`docs/04-testing/evidence/resource-sample.json`，或删除 TEST-REPORT/验收报告中的 RSS 34.1MB、CPU 0.2%、负载后 83.6MB 数字。
3. **统一待清洁房规则**：PRD BR-10、SRS FR-03.3、SRS FR-14.3 三处改成“今天可售量排除待清洁房”。
4. **清理 TEST-REPORT 旧数字**：第 25、130、185、199 行改为新结论和新数字。
5. **冻结证据**：打验收提交或附文件哈希、数据库快照、执行命令。
6. **修改验收报告结论**：在两份复评和资源证据补齐前，不写 PASS。
7. **P2 批次**：LCP 方法说明、NFR-09 Safari 条件、架构图色值、术语“无到店/未到店/已入住”。

---

## 7. 做得好的地方

1. **原 P0/P1 的主体修复是真实的。** 多间房押金已按间数合计（`deposit-2room.txt` 显示 2 间房 40000 分）；待清洁房已从当天可售扣除（`test_availability.py:115-140` 有三条专项测试）；幂等重放已返回 200 + `Idempotent-Replay`；备份权限已从 755/644 收到 700/600。
2. **性能证据这次按验收方法补了。** 30.001 秒、50 并发、36,224 请求、0 失败、p95 78ms，是完整可复算的 AB 原始输出；4G LCP 也留了三次采样。相比上一版只跑 13.973 秒，这次是实质性改进。
3. **文档一致性修补到位的地方不少。** 链接 92 个 0 失效；27 张截图全部存在；DATA-MODEL 与 schema 对齐；API 未到店表、术语表事件类型、详细设计 sessionStorage/CSP、ADR 版本、lib.sh Node 检查、UI 令牌、手册 365/92 天都已修正。这些都说明上一轮评审不是白做。

---

## 8. 附录：复评命令与结果

```text
# 1. 链接
python 遍历 30 个 Markdown 文件
# 结果：92 个相对链接，0 失效

# 2. 截图
file docs/assets/screenshots/25-booking-mobile-bottom.png
# 390x844
file docs/assets/screenshots/27-home-mobile-375.png
# 375x812
grep -c '^!\\[' docs/05-deployment/USER-MANUAL.md
# 27，全部存在

# 3. pytest / 覆盖率
tail docs/04-testing/evidence/pytest-coverage.txt
# TOTAL 2028 153 564 94 90%
# 232 passed, 1 warning in 12.69s
# 行 (2028-153)/2028 = 92.46%；分支 (564-94)/564 = 83.33%

# 4. 30 秒 AB
grep -E 'Time taken|Complete requests|Failed requests|95%|99%|Requests per second' \
  docs/04-testing/evidence/perf-ab-availability-50c-30s.txt
# 30.001 秒；36224；0；95% 78；99% 129；1207.43

# 5. 4G LCP
cat docs/04-testing/evidence/lcp-4g.json
# 1472 / 1468 / 1500ms，中位数 1472ms

# 6. 资源采样
ls docs/04-testing/evidence/resource-sample.json
# No such file or directory

# 7. 复评报告
ls docs/06-acceptance/REVIEW-CODE-RECHECK.md docs/06-acceptance/REVIEW-TESTS-RECHECK.md
# 两者均不存在

# 8. 代码/测试首轮结论
grep -n 'P0 阻断\|P1 严重\|总判定' docs/06-acceptance/REVIEW-CODE.md docs/06-acceptance/REVIEW-TESTS.md
# 代码：CONDITIONAL，P0 1 / P1 3
# 测试：FAIL，P0 1 / P1 8

# 9. 权限
stat -f '%Sp %Lp %N' data/backups data/backups/*.db
# 700；600；600；600

# 10. 数据库
python sqlite3 只读连接 data/hotel.db
# user_version=2；4 房型；30 房间；37 订单；1600 条价格

# 11. 服务
./scripts/status.sh
# 运行中，/api/health ok
# 但验收报告的 PASS 与缺失复评/资源证据不一致
```

### 8.1 复评限制

- 本次复评在 14:12 左右完成；如果 `REVIEW-CODE-RECHECK.md`、`REVIEW-TESTS-RECHECK.md`、`resource-sample.json` 在这之后生成，需要重新核对，不能直接沿用本报告的“缺失”判断。
- 没有执行破坏性命令，没有停止 8080 服务，没有修改数据库，没有重新跑 30 秒压测或 4G LCP；这些数字来自现有证据文件。
- 本次只新增 `REVIEW-DOCS-RECHECK.md`，没有修改其它文件。

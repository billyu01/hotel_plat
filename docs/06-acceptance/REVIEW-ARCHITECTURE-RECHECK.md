# 屿居酒店管理系统 · 架构文档复审报告（v1.1）

> 复审对象：`docs/02-architecture/architecture.html`（ARCH-001 v1.1，2026-12-14，341,825 字节 / 3,535 行）及同步更新的 `figures.md`、`self-check.md`
> 前序报告：`docs/06-acceptance/REVIEW-ARCHITECTURE.md`（v1.0，CONDITIONAL PASS，P0=0 / P1=4 / P2=15）
> 复审方式：定向验证 4 个 P1 + 15 项 P2 + 机器扫描 + Chromium 390/1280 实测 + 当前代码比对
> 复审日期：2026-12-14

---

## 1. 复审结论

**PASS（4 个 P1 全部关闭，无新增 P1）**。

| 项 | 结果 |
|---|---|
| P1 关闭 | **4 / 4** |
| 新增 P1 | **0** |
| P2 抽检 | 15 项中 **13 项关闭、2 项部分关闭**（P2-01 字号仍偏小、P2-07 CSP 有一个指令取值不一致） |
| 新发现问题 | **5 项，全部 P2**（图 3 文本溢出 1 项、文档内部一致性 4 项），均不阻断验收 |
| 剩余问题总数 | **7 项 P2**（2 项部分关闭 + 5 项新增），0 项 P1 |

判定：**可以，v1.1 可作为开发与验收的权威架构文档**。建议在进入验收演示前先修 N1（图 3 文字被裁，5 分钟可改），其余 6 项随 v1.2 修订即可；均不影响需求追溯与事务/状态口径的正确性。

---

## 2. P1 逐项关闭判定

### P1-01 代码目录与仓库一致 —— **关闭**

| 证据 | 内容 |
|---|---|
| 图 6（`architecture.html:1480` 起，标签见 1490-1507） | 只出现 `app/routers/`（auth/public/staff/ops）、`app/services/`（orders/staff_orders/rooms/rates/reports/dashboard/audit）、`app/db.py`、`app/security.py`、`app/availability.py`、`app/pricing.py`、`app/order_state.py`、`app/schemas.py`、`tests/`，与仓库一致 |
| 9 张模块卡片（`1229-1315`） | M-02→`app/routers`；M-03→`app/services/orders.py · app/order_state.py`；M-04→`app/availability.py · app/pricing.py · app/services/catalog.py`；M-05→`app/services/staff_orders.py · app/services/rooms.py`；M-06→`app/services/rates.py·reports.py·dashboard.py`；M-07→`app/services/auth.py · app/security.py`；M-08→`app/services/audit.py · app/metrics.py · app/logging_setup.py`；M-09→`packages/contract · app/db.py · app/schemas.py`；M-01 为前端 |
| 5.4.1（`1477`） | 明确"按当前实现组织：routers/ 做协议适配，services/ 承载用例与领域逻辑，db.py… 等平铺模块……**不虚构四层目录**" |
| 路径存在性 | 对图 6 与卡片引用的 21 个路径逐一 `test -e`：**21/21 存在**（`app/routers`、`app/services`、`app/db.py`、`app/security.py`、`app/availability.py`、`app/pricing.py`、`app/order_state.py`、`app/schemas.py`、`app/metrics.py`、`app/logging_setup.py`、`app/seed.py`、`app/schema.sql` 及 services 下 9 个文件） |
| 旧路径扫描 | `app/api`、`app/domain`、`app/lib` 各 **0 处**；仅剩 `app/db.py` 单文件引用（正确，`app/db/` 目录不存在） |
| 与详设一致 | `DETAILED-DESIGN.md` §1 的 `app/services/*`、`app/routers/*` 结构与本版一致 |

判定：**关闭**。上一轮 P1-01 的核心矛盾（文档写四层目录、仓库是平铺结构）已消除。

### P1-02 日报 `sellableRooms` —— **关闭**

| 证据 | 内容 |
|---|---|
| 架构 9.4.1（`2793`） | 改为"`sellableRooms = 30 − 当日维修房数`（按当前维修状态口径，页面注明「按当前可售房口径」）；逐日与合计都返回该字段；**区间合计入住率 = Σ roomsSold ÷（sellableRooms × 天数）**"；"× 天数 − 维修房间夜"旧表述已删除（全文 0 处） |
| 冻结契约 §4.12（`API-CONTRACT.md:270-274`） | `sellableRooms` 可售房 = 全部房间 − 维修房；`occupancyRate = roomsSold / sellableRooms`；逐日与合计都含该字段 |
| 实现 `apps/server/app/services/reports.py` | `sellable = COUNT(rooms WHERE status <> 'maintenance')`（48 行）；逐日 `occupancyRate = round(sold / sellable, 3)`、`sellableRooms = sellable`（110-111 行）；合计 `denominator = sellable * len(days)`，`occupancyRate = total_sold / denominator`（121-129 行） |
| 可复算性 | 架构公式与实现同构：2 天、可售 29、两日售出 8 与 10 → `(8+10)/(29×2)=0.310`，代码 `round(18/58,3)=0.31`，可复算；逐日值同法 |
| 与 SRS/PRD/业务规则 | 均为"30 − 当日维修房数"，不再有第二口径 |

判定：**关闭**。唯一补充建议：契约 §4.12 未写"合计入住率"公式，架构补的这一句是对的，可回填契约避免下次再审时又被当成新口径（非阻断）。

### P1-03 健康检查三端点 —— **关闭**

| 证据 | 内容 |
|---|---|
| 架构 9.4（`2756-2764`） | 标题改为"健康检查语义（三个端点）"：`/api/health` 聚合、`/api/health/live` 存活不查库、`/api/health/ready` 就绪查库（未就绪 503 `degraded`） |
| NFR-06（`2563`） | 验收命令写实：`curl -fsS .../api/health/live`、`curl -fsS .../api/health/ready`，并给出"停数据库后 ready=503、live=200"的判据 |
| 实现 `apps/server/app/routers/public.py` | `@router.get("/health")`（38）、`/health/live`（46）、`/health/ready`（52）三路由均在；`live` 传 `check_db=False`，`ready` 传 `check_db=True` 并在不健康时返回 503 |
| 与契约 | `API-CONTRACT.md:65-69` 三端点一致 |

判定：**关闭**。残留微差（不计问题）：健康响应还含 `time` 字段（`public.py:33`），文档"只含状态、版本、运行时长、数据库布尔值"未列该字段，可在 v1.2 顺手补一句。

### P1-04 预定页路由 —— **关闭**

| 证据 | 内容 |
|---|---|
| 架构 6.1（`1741`） | "宾客从房型详情或列表进入 `/book/:roomTypeId`"；同段注明成功页 `/booking/success/:orderNo` |
| 全文扫描 | `/booking` 单独出现 **0 次**；仅 `/book/:roomTypeId` 与 `/booking/success/:orderNo` |
| 与契约/PRD/SRS/UI | `API-CONTRACT.md:332`、PRD 96/113/135、SRS 196/259、UI 规范 94 一致 |

判定：**关闭**。

---

## 3. P2 抽检结果

| 编号 | 检查点 | 结果 | 证据 |
|---|---|---|---|
| P2-01 | 窄屏图可读 | **部分关闭** | `.figure{overflow-x:auto}`、`.figure svg{min-width:720px}`（`107-108`）；Chromium 390 实测：页面 `scrollWidth=390` 无整页横滚，图容器 `clientWidth=344 / scrollWidth=736 / overflow-x=auto`，SVG 720 宽、缩放 0.735；图内文字最小 7.5px、中位 9px（原 3.5/4px）。不再不可读，但仍低于 10px，建议后续把 min-width 提到 820 或加"放大查看"链接 |
| P2-02 | 图 15/16 顺序 | **关闭** | 文档顺序：图 15 安全信任边界（9.3，`2578`）→ 图 16 数据流（9.4，`2685`）；图注、图索引（14.3）、`figures.md` 全部同步；FR-07/NFR-05 指图 15，FR-08/17/18/NFR-07 指图 16，无错指 |
| P2-03 | 图例与圆角声明 | **关闭** | `figures.md:32` 改为"图 1/2/3/4/5/14/15/16 有 `LEGEND`，图 13 无"；HTML 中 `LEGEND` 恰好 8 处（675/799/909/1203/1420/2341/2631/2739）；逐图扫描：多折线路径共 14 条（图 3 四条、图 5 三条、图 6 一条、图 13 两条、图 14 三条、图 15 一条），**Q 圆角 14/14，0 条直角折线** |
| P2-04 | 线程池 40 | **关闭** | 5.3.1（`1348`）"线程池默认 40；40 个进入线程、10 个排队；单连接锁串行 100–150ms，p95 边缘"；NFR-01（`2558`）、R-02（`3198`）同步为 40；与 9.5.2 的排队结论不再矛盾 |
| P2-05 | 服务端 Zod 残留 | **关闭** | 2.5 改为"Pydantic 白名单"；全文 Zod 仅出现在前端组件（`2431`）、前端选型（`2899`）、8.2 旧方案列（`2488`）、核对记录（`3424`），无服务端 Zod 表述 |
| P2-06 | 事务示例隔离级别 | **关闭** | 4.8 示例后补"连接必须以 `isolation_level=None` 打开；否则……报 cannot start a transaction within a transaction" |
| P2-07 | CSP 与代码一致 | **部分关闭** | 9.3.2（`2672`）已含 `font-src`/`base-uri`/`form-action`/`object-src`；`main.py:52-56` 也已补齐这些指令。**残留**：文档写 `base-uri 'none'`，代码写 `base-uri 'self'`，取值不一致（其余指令逐字一致） |
| P2-08 | `rooms.status` 单写入口 | **关闭（但引入 N1）** | 4.4（`869`）"占用是投影，唯一写入口为 `RoomStatusProjector.refresh()`"；5.2.3（`1334`）、6.8（`2365`）同步；三处口径一致 |
| P2-09 | Node engines | **关闭** | 10.2（`2892`）改为"项目 engines 为 `>=20.19.0`；构建实测 Node 25.8.2；Vite 7 要求 20.19+/22.12+"，与根 `package.json` 一致 |
| P2-10 | 14.4.6 数量 | **关闭** | 标题改为"7 项最终口径核查"，表内 7 行，与 14.4.5 的"4 个 P0"分开表述 |
| P2-11 | 目录高亮 | **关闭** | 脚本新增 `scroll` 监听（`scrollY < 60` 清除 `active`）；1280 实测回到页首后 `document.querySelectorAll('.toc a.active')` 为空数组 |
| P2-12 | 员工取消守卫锚点 | **关闭** | 6.4（`2060`）补"实现锚点：`staff_cancel_allowed(status, check_in, today)` 必须同时满足 `status=="confirmed"` 与 `today < check_in`，由 `TC-STAY-07b` 覆盖"；与代码 `order_state.py:56` 签名、`services/orders.py:145` 调用一致 |
| P2-13 | 聚合工厂 | **关闭（但引入 N2）** | 4.4（`933`）补 `OrderFactory.create(spec, quote, today)`；M-03 卡片职责改为"订单工厂、订单聚合……" |
| P2-14 | FR-05 查单流程 | **关闭** | 新增 `6.4.1 查单流程`（`2056`）；9.1 FR-05（`2533`）与 14.1（`3259`）落点改为"6.4.1；图 11（取消）" |
| P2-15 | Python 3.12 声明 | **关闭** | `requirements.txt:2` 改"Python 3.12+"；`pyproject.toml` `requires-python=">=3.12"`、`target-version="py312"`、`python_version="3.12"`；架构 10.1/14.4.4/14.5 同步 |

---

## 4. 新发现问题（5 项，全部 P2）

| 编号 | 级别 | 位置 | 问题 | 影响 | 建议 |
|---|---|---|---|---|---|
| N1 | P2 | 图 3 领域模型，`architecture.html:869` | 新增标签"占用是投影，唯一写入口为 `RoomStatusProjector.refresh()`；维修与清洁由房态动作驱动"起点 `x=630`，渲染右边界到 **985**，超出 `viewBox` 宽度 980；SVG `overflow:hidden`，实测在 1280 宽下文字右侧被裁 **3.8 CSS px**（末字符/右括号缺角） | 图 3 是本轮最重要的领域模型图，标签裁切属可见缺陷；上一轮同一位置无越界，属 P2-08 修订引入的回归 | 缩短为"占用是投影；唯一写入口 `RoomStatusProjector.refresh()`"（去掉后半句，后半句在 4.4 正文已有），或把 `x` 改到 600 / 把 `viewBox` 宽改 1000；改后重跑文本越界检查（预期 0） |
| N2 | P2 | 4.4 `933`；对照 `services/orders.py:277`、`services/staff_orders.py:549`、`DETAILED-DESIGN.md:210` | 架构新增硬性表述"应用服务只能通过工厂创建订单，**不直接 INSERT orders**"，但仓库没有 `OrderFactory`；下单与散客入住分别在两个 service 里直接 `INSERT INTO orders`，详设伪代码也是直接 INSERT | 若按架构验收代码，会被判"实现违反架构"；若按代码验收架构，则 4.4 这条是空约束。属"修 P2-13 引入的新矛盾" | 二选一：①把架构改为"建议封装为 `OrderFactory`；当前由 `services/orders.py:create_order` 承担构造与不变量校验"，并在 C-12/详设注明同一入口；②真正抽出工厂并改两处 INSERT。推荐 ①，成本低且不制造新的代码改造项 |
| N3 | P2 | 6.4 标题层级，`2055-2056` | `<h3>6.4 取消订单</h3>` 之后紧接 `<h4>6.4.1 查单流程</h4>`，查单写完后"宾客自助取消/员工取消"两段没有 `6.4.2` 编号，直接挂在 6.4 下 | 章节结构错位：标题叫"取消订单"，第一个子节却是"查单"；读者与追溯矩阵引用"6.4.1"时语义不清 | 把 h3 改为"6.4 查单与取消订单"，查单为 6.4.1、取消为 6.4.2；或把查单提升为独立 6.4、取消改为 6.5 并顺延后续编号（后者改动大，推荐前者） |
| N4 | P2 | 架构 `2060` vs `DETAILED-DESIGN.md:159` | 架构与代码的函数签名是 `staff_cancel_allowed(status, check_in, today)`，详设仍写 `staff_cancel_allowed(order, today)` | 跨文档签名不一致；按详设实现会与代码/架构对不上，属修订后遗留的旧句 | 详设改为 `staff_cancel_allowed(status, check_in, today)`（与 `order_state.py:56` 一致）；架构无需改 |
| N5 | P2 | `self-check.md:3`、`:87` | ①自检结论写"P2-01～P2-15 全部处理"，但 P2-01 字号仍偏小、P2-07 仍有一处 `base-uri` 取值不一致；②§8 仍写"ADR-04 结论段建议补 `staff_sessions`/`revoked_at` 一句"，而 `ADR.md:33` 已包含该内容 | 自检记录与事实不符，下一轮评审会重复提同一条；"全部处理"属过强表述 | ①改为"P2-01～P2-15 已处理，残留 2 项见复审报告"；②删除 ADR-04 该条建议，或改为"已确认 ADR-04 含会话撤销表述" |

---

## 5. 机器检查结果（v1.1 实测）

| 检查 | 结果 |
|---|---|
| 文件规模 | 341,825 字节（约 334KB）；3,535 行（`wc -l`），与 `self-check.md:10` 一致 |
| 章节 / 图 / 表 | 14 章；16 张正文图 + 1 个 `svg-defs`（共 17 个 `<svg>`）；72 张表 |
| 内部锚点 | 152 个 ID，重复 0；25 个内部链接（19 个目标），缺失 **0** |
| 外链 / 图片 / 外部脚本 | 0 / 0 / 0（离线可读，`file://` 打开正常） |
| 占位符 | `TODO|TBD|FIXME|待补充|XXXX|Lorem` 命中 **0** |
| 旧代码路径 | `app/api`、`app/domain`、`app/lib` 各 **0**；`app/db` 仅 `app/db.py` 文件引用 |
| 旧数值/旧口径 | `8/30` 0；`26.7%` 0；`1MB` 0；`姓氏` 0；`已入住` 0；`22:00` 0 |
| 图的可访问性 | 16/16：`role="img"` + `aria-labelledby` + `<title>` 首子元素 + `<desc>`，ID 前缀唯一 |
| 图几何 | 16 图文本越界 **1 处（图 3，即 N1）**；文本重叠 0 对；斜穿线 0 条 |
| 表内引用 | FR-07/NFR-05 → 图 15；FR-08/17/18/NFR-07 → 图 16，与图索引一致 |
| ADR-04 | 结论段已写 `staff_sessions`、登出/停用撤销 jti、旧 Cookie 401；"不可撤销"仅作为被否决选项出现在比较句（`ADR.md:34`"相比'不可撤销'，安全收益更高"），**无现行旧措辞** |

---

## 6. 是否可作为权威架构文档进入验收

**可以。** 四个 P1 全部实质关闭，且关闭方式与仓库代码、冻结契约、详细设计一致，不是"改文字糊过去"：

- P1-01 的 21 个路径全部可 `test -e` 命中；
- P1-02 的公式与 `reports.py` 的逐日、合计两段实现逐行对应，可复算；
- P1-03 的三端点与 `public.py` 三个路由、NFR-06 两条 curl 一一对应；
- P1-04 的路由与契约 §9、PRD/SRS/UI 四处一致。

剩余 7 项 P2 不影响需求追溯、事务边界、状态机与四个 P0 业务口径，不构成验收阻断。建议排期：

1. 验收演示前修 **N1**（图 3 文字裁切，5 分钟）；
2. 下一次文档修订（v1.2）一并处理 **N2/N3/N4/N5** 与 P2-01、P2-07 的残留；
3. 性能、50 并发、RSS、备份恢复仍按 `self-check.md` 与 `TEST-PLAN.md` 在验收环境出原始证据，文档已如实标注"待实测"，不属本次文档缺陷。

---

## 附录：本次复审执行的命令与测量

```bash
# 结构
wc -c -l docs/02-architecture/architecture.html        # 341825  3535
grep -o '<svg' docs/02-architecture/architecture.html | wc -l   # 17
grep -c 'class="figure"' ...                            # 16
grep -c '<section class="chapter"' ...                  # 14
grep -c '<table' ...                                    # 72

# 锚点/外链/占位/旧口径（Python 正则统计）
# ids=152 dup=[] links=25 missing=[] http=0 img=0 extScript=0 placeholders=[]
# 8/30=0 26.7%=0 1MB=0 姓氏=0 app/api=0 app/domain=0 app/lib=0 已入住=0 22:00=0

# 路径存在性（21 条全部 OK）
for p in app/routers app/services app/db.py app/security.py app/availability.py \
         app/pricing.py app/order_state.py app/schemas.py app/metrics.py \
         app/logging_setup.py app/seed.py app/schema.sql \
         app/services/{orders,staff_orders,rooms,rates,reports,dashboard,audit,auth,catalog}.py; do
  test -e "apps/server/$p" && echo "OK $p" || echo "MISSING $p"
done

# 日报实现
grep -n 'sellable\|occupancy' apps/server/app/services/reports.py
# 48 sellable=count(non-maintenance); 110-111 逐日; 121 denominator=sellable*len(days); 129 合计

# 健康端点
grep -n 'router.get("/health' apps/server/app/routers/public.py   # 38/46/52

# 取消守卫签名
grep -n 'staff_cancel_allowed' apps/server/app/order_state.py      # 56 (status, check_in, today)

# 浏览器（独立 task space，已 finish）
# 1280：.toc a.active = []（页首无残留高亮）
# 390：docScrollW=390；figure clientW=344 / scrollW=736 / overflow-x=auto；svgW=720；scale=0.735
#       图内文字最小 7.5px、中位 9px；图 3 文本越出 SVG 右边 3.8px（overflow:hidden → 裁切）
```

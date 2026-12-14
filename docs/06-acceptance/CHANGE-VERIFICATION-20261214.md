# 2026-12-14 增量变更验证：庭院家庭房留白 + 手机号验证码与宾客登录态

> 状态：已实现并验证 ｜ 影响范围：官网首页、预定页、公开下单接口、数据库、需求/接口/测试文档

## 1. 变更一：庭院家庭房留白

### 问题
首页第三张房型卡原为 `md:col-span-5 md:col-start-4` 的竖向卡片，在宽屏下整行只占一半，左右出现大面积空白，视觉上像“孤零零的一张图”。

### 改动
- 新增 `HomeRoomWideCard`（`apps/web/src/components/rooms/RoomCards.tsx`）：横向整行卡，图片 7 列、信息 5 列，图片 16:10 填满，信息区展示标题、英文名、tagline、面积/床型/可住人数、起价与「查看房型」。
- 首页第三张推荐房型改用该组件，`md:col-span-12`；前两张保持 7/5 错落布局。
- 移除“庭院家庭房”页面文案重复，并修正种子第二张庭院图 alt（实为泳池公共区域）。

### 验证
- 1722×1100 实测：卡片宽 1192px、图片宽 693px，整行填满；截图 `docs/assets/screenshots/29-courtyard-card-wide.png`。
- 移动端自动纵向堆叠，无横向滚动。

## 2. 变更二：手机号验证码 + 宾客登录态

### 业务流程
1. 宾客在 `/book/:roomTypeId` 填写手机号。
2. 点击「获取验证码」→ `POST /api/auth/guest/code`。
3. 服务端限流（5 次/分钟/IP）、生成 6 位验证码、写 `guest_verifications`（HMAC 哈希、5 分钟、5 次尝试上限）、调用短信发送器。
4. 演示 provider 返回 `demoCode: "123456"`，前端显示提示：「当前为演示短信通道，验证码固定 123456；正式环境将发送短信。」
5. 提交预定时带 `verificationCode`；服务端在库存校验通过后**一次性消费**；失败事务回滚不消费。
6. 同 `Idempotency-Key` 重放直接返回原订单，不要求新码。
7. 验证码登录成功后建立 30 天 HttpOnly 会话 `yuju_guest`：未登录访问 `/book/:id` 或 `/orders` 跳 `/login?next=...`；登录后回原页，预定直接提交，不再每单要验证码。
8. 「我的预定」直接列出当前手机号全部订单，无需订单号；支持详情、取消、调整日期/间数。

### 接口
- `POST /api/auth/guest/code`：`{phone}` → `{expiresInSec, demoCode|null}`，`Cache-Control: no-store`。
- `POST /api/auth/guest/login`：`{phone, verificationCode}` → `{user}` + `yuju_guest` Cookie；`GET /api/auth/guest/me`；`POST /api/auth/guest/logout`。
- `POST /api/orders`：带有效会话时手机号必须与会话一致、无需验证码；无会话时仍要求 `verificationCode`（兼容 API 客户端）。
- `GET /api/guest/orders`、`GET /api/guest/orders/:orderNo`、`POST .../cancel`、`PATCH ...`（改期/改间数）。

### 安全与扩展
- 验证码只存 HMAC-SHA-256 哈希，不写日志。
- `app/sms.py` 定义 `SmsSender` 协议与 `DemoSmsSender`；接真实短信只需新增 provider 并在 `build_sms_sender` 注册，订单业务无需改动。
- **生产必须替换 `SMS_PROVIDER=demo`**，否则固定 123456 可被绕过；已写入部署检查清单。
- 验证码、手机号均不在日志中。

## 3. 回归验证

| 项目 | 结果 |
|---|---|
| 后端 pytest | **270 passed**，覆盖率行 92.87%、分支 79.75%（汇总 90%） |
| 前端 Vitest | **49 passed**，5 个测试文件；typecheck/build 通过 |
| 黑盒 | **58/58**，隔离新库连续 3 次通过（含验证码发送、无码/错码 400；登录/订单/调整由 pytest 与 E2E 覆盖） |
| HTTP 并发 | **10 轮**，每轮 1 个 201 / 49 个 `SOLD_OUT`；同键 20 并发 1 单 + 19 重放 |
| E2E（ego） | 未登录跳登录→登录回跳→直接预订→我的预定→详情→调整；截图 32–44 |
| 截图 | 29 庭院宽卡；32–42 登录/订单/调整；共 44 张 |
| lint/type | ruff、mypy、tsc 全部通过 |

## 4. 文档同步

- `docs/03-design/API-CONTRACT.md`：新增 §2.8 验证码接口、下单字段、限流与错误码。
- `docs/03-design/DATA-MODEL.md`：新增 `guest_verifications` 表与不变量。
- `docs/01-requirements/PRD.md`、`SRS.md`、`CANONICAL-FACTS.md`、`UI-DESIGN-SYSTEM.md`、`DETAILED-DESIGN.md`、架构 HTML：补充验证码流程与提示。
- `docs/04-testing/TEST-PLAN.md`、`TEST-REPORT.md`、`docs/05-deployment/USER-MANUAL.md`、`DEPLOYMENT.md`、`.env.example`：同步。
- 新增截图 29/30/31，手册已引用。

## 5. 已知限制 / 下一步

- 当前只有 `demo` 短信通道；上线前接入真实短信供应商并配置模板、签名、频控与回执。
- 演示码固定 123456，仅用于验收与演示。
- 登录态已实现；调整仅支持日期与间数，不支持改房型；登录 Cookie 30 天，退出即撤销。

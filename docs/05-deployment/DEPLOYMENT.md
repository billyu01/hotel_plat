# 屿居酒店管理系统 · 部署与运维手册

> 版本：v1.0 ｜ 日期：2026-12-14 ｜ 适用于单机演示/小型生产部署
> 相关：`README.md`、`docs/03-design/API-CONTRACT.md`、`docs/06-acceptance/ACCEPTANCE-REPORT.md`

## 1. 部署形态

```text
浏览器（官网 / 员工后台）
        │  HTTP :8080（同源）
        ▼
┌─────────────────────────────────────────────┐
│ Uvicorn / FastAPI 单进程                     │
│  ├─ /api/*        JSON 接口 + 会话鉴权       │
│  ├─ /assets/*     前端带哈希静态资源          │
│  ├─ /images/*     酒店图片                   │
│  └─ /*            SPA 回落 index.html        │
│         │                                    │
│         ▼                                    │
│  SQLite data/hotel.db（WAL）                 │
└─────────────────────────────────────────────┘
        │
        ├─ logs/server.log（JSON 行日志）
        ├─ data/backups/（备份）
        └─ /api/health、/api/metrics（可观测）
```

- 单端口、单进程、无外部数据库/缓存/消息队列。
- 前端构建需要 Node.js；运行时只需要 Python。
- 默认监听 `127.0.0.1:8080`，只允许本机访问；对外提供服务时用 Nginx/Caddy 反向代理并启用 HTTPS。

## 2. 环境要求

| 组件 | 版本 | 用途 |
|---|---|---|
| Python | 3.12+（开发验证 3.12.0） | 后端运行时、venv |
| Node.js | 20.19+（开发验证 25） | 构建前端（运行时不需） |
| pnpm | 9+ | 安装前端依赖 |
| SQLite | 3.35+（Python 内置） | 数据存储（自带 `sqlite3` 命令便于备份） |
| 操作系统 | macOS / Linux | 已验证 Apple Silicon macOS |

磁盘：代码与依赖约 250MB（含 `node_modules` 与 `.venv`），数据目录初始 < 5MB；建议预留 1GB。
内存：目标常驻 ≤200MB；单机 2GB 内存即可运行。

## 3. 快速部署（一条命令）

```bash
cd hotel_plat
./scripts/setup.sh     # 检查环境、生成 .env、建 venv、装 Python/前端依赖、构建前端
./scripts/start.sh     # 后台启动，等待 /api/health 通过，打印地址与演示账号
```

打开 <http://127.0.0.1:8080>。

- 首次启动会创建 `data/hotel.db` 并写入演示数据（4 房型、30 间房、400 天价格日历、10 张订单）。
- 演示账号：`frontdesk / Frontdesk@2026`、`manager / Manager@2026`。
- 关闭演示数据：在 `.env` 设置 `SEED_DEMO=false`，并删除 `data/hotel.db` 后重启（仅首次建库生效）。

## 4. 配置项（.env）

| 变量 | 默认 | 说明 |
|---|---|---|
| `APP_ENV` | `production` | `production` 时校验密钥强度 |
| `HOST` | `127.0.0.1` | 监听地址；对外部署可设 `0.0.0.0`（需配合防火墙/反代） |
| `PORT` | `8080` | 监听端口 |
| `DATA_DIR` | `./data` | 数据库、备份、PID 目录（相对仓库根） |
| `LOG_LEVEL` | `info` | 日志级别 |
| `LOG_FORMAT` | `json` | `json`/`text`；生产建议 json |
| `WEB_DIST` | `./apps/web/dist` | 前端构建目录 |
| `SESSION_SECRET` | 随机生成 | 会话令牌签名密钥，≥32 字符；**必须替换** |
| `SESSION_TTL_HOURS` | `12` | 会话有效期 |
| `METRICS_TOKEN` | 随机生成 | `/api/metrics` Bearer Token；**必须替换** |
| `COOKIE_SECURE` | `false` | HTTPS 部署时设为 `true` |
| `TRUST_PROXY` | `false` | 在可信反向代理后设为 `true`，用于取真实客户端 IP |
| `PII_KEY` | 随机生成 | 证件号加密密钥；丢失将无法解密历史证件号 |
| `SEED_FRONT_DESK_PASSWORD` | `Frontdesk@2026` | 首次建库写入的前台密码 |
| `SEED_MANAGER_PASSWORD` | `Manager@2026` | 首次建库写入的店长密码 |
| `SEED_DEMO` | `true` | 首次建库是否写入演示数据 |
| `SMS_PROVIDER` | `demo` | 验证码发送通道；目前仅 demo，接入短信服务时扩展 |
| `SMS_DEMO_CODE` | `123456` | 演示环境固定验证码；生产接真实短信后可忽略 |
| `SMS_CODE_TTL_SECONDS` | `300` | 验证码有效期（秒） |
| `GUEST_SESSION_TTL_HOURS` | `720` | 宾客登录会话有效期（小时，30 天） |
| `BOOKING_WINDOW_DAYS` | `365` | 预定窗口天数 |

> `.env` 权限应为 600；不要提交到版本库。生产环境修改初始密码后，需删除数据库重建或直接更新 `staff_users.password_hash`。

## 5. 常用运维命令

```bash
./scripts/status.sh       # PID、地址、健康 JSON、数据库大小、日志路径
./scripts/stop.sh         # SIGTERM 优雅退出；15 秒后强制
./scripts/start.sh        # 启动（已在运行则直接返回）
./scripts/backup.sh       # 在线备份，保留最近 7 份
./scripts/restore.sh <备份文件>  # 校验并恢复备份，重启服务
./scripts/dev.sh          # 开发模式：Uvicorn --reload + Vite
```

手动启动（调试）：

```bash
source .env
.venv/bin/python -m uvicorn app.main:app --app-dir apps/server \
  --host "${HOST}" --port "${PORT}" --workers 1 --no-access-log
```

## 6. 数据备份与恢复

**备份**：`./scripts/backup.sh` 使用 `sqlite3 .backup` 在线复制（不锁库），输出 `data/backups/hotel-YYYYmmdd-HHMMSS.db`，保留最近 7 份。

**恢复**（推荐用脚本，自动校验备份、保留当前库副本、重启并检查健康）：

```bash
./scripts/backup.sh
./scripts/restore.sh data/backups/hotel-20261214-120000.db
```

手工恢复等价步骤：

```bash
./scripts/stop.sh
cp data/backups/hotel-20261214-120000.db data/hotel.db
rm -f data/hotel.db-wal data/hotel.db-shm
./scripts/start.sh
```

**校验**：`sqlite3 data/hotel.db "PRAGMA integrity_check;"` 应返回 `ok`。

**建议**：每日定时备份（cron 示例）：

```cron
0 3 * * * cd /path/to/hotel_plat && ./scripts/backup.sh >> logs/backup.log 2>&1
```

## 7. 可观测性

### 7.1 健康检查

```bash
curl -s http://127.0.0.1:8080/api/health
# {"status":"ok","db":"ok","uptimeSec":123,"version":"1.0.0","time":"..."}
```

数据库异常时返回 503 与 `status:"degraded"`。仅暴露聚合状态，不泄露配置。

### 7.2 指标

```bash
curl -H "Authorization: Bearer ${METRICS_TOKEN}" http://127.0.0.1:8080/api/metrics
```

关键指标（Prometheus 文本）：

- `yuju_http_requests_total{method,route,status}`
- `yuju_http_request_duration_seconds_bucket{le,method,route}`
- `yuju_orders_created_total{source}`、`yuju_checkins_total`、`yuju_checkouts_total`、`yuju_cancellations_total{actor}`
- `yuju_active_orders`、`yuju_rooms{status}`
- `yuju_db_size_bytes`、`yuju_process_resident_memory_bytes`、`yuju_process_uptime_seconds`

### 7.3 日志

- 位置：`logs/server.log`（应用文件日志）；`logs/server.stdout` 仅保留 Uvicorn 启动/异常输出。
- 轮转：`RotatingFileHandler`，单文件 10MB，保留 5 个历史文件；文件不提交版本库。
- 传输：文本响应由后端 gzip 压缩；首屏图使用 WebP 响应式图。
- 格式：JSON 行；字段包含 `ts`、`level`、`requestId`、`method`、`route`、`status`、`durationMs`。
- 不记录请求体、Cookie、Authorization、手机号、证件号、密码。
- 排查顺序：`requestId` → 路由 → 状态码 → 业务事件（订单时间线）→ 审计表。

### 7.4 业务审计

- `order_events`：每笔订单的预定、取消、入住、退房、无到店、支付、分房。
- `audit_logs`：员工登录、改价、房态变更、员工操作等，含操作人与 requestId（不含 PII）。

## 8. 生产加固清单

- [ ] 替换 `.env` 中 `SESSION_SECRET`、`METRICS_TOKEN`、`PII_KEY` 与两个初始密码。
- [ ] **接入真实短信服务并替换 `SMS_PROVIDER=demo`**；demo 通道验证码固定为 123456，仅可用于演示。
- [ ] 使用 Nginx/Caddy 终止 TLS，设置 `COOKIE_SECURE=true`，仅暴露 443。
- [ ] 若通过反代访问，设置 `TRUST_PROXY=true`，并让反代传递 `X-Forwarded-For`。
- [ ] 系统防火墙只开放 443；不直接暴露 8080。
- [ ] `data/`、`.env` 权限 600，属主为运行用户。
- [ ] 配置每日备份与监控告警（健康 503、5xx 比例、RSS、磁盘）。
- [ ] 定期执行 `pip-audit`（Python）与 `pnpm audit`（前端），升级依赖并回归。
- [ ] 关闭或限制 FastAPI 文档页（生产默认关闭 `/docs`、`/redoc`）。
- [ ] 不在日志/工单/聊天中粘贴真实客人手机号或证件号。

### 反向代理示例（Nginx）

```nginx
server {
  listen 443 ssl http2;
  server_name hotel.example.com;

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

## 9. 进程守护（可选）

仓库脚本使用 `nohup` + PID 文件，不安装系统服务。Linux 可用 systemd：

```ini
[Unit]
Description=Yuju Hotel
After=network.target

[Service]
Type=simple
User=hotel
WorkingDirectory=/opt/hotel_plat
EnvironmentFile=/opt/hotel_plat/.env
ExecStart=/opt/hotel_plat/.venv/bin/python -m uvicorn app.main:app \
  --app-dir /opt/hotel_plat/apps/server --host 127.0.0.1 --port 8080 --workers 1
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
```

## 10. 升级与回滚

1. 备份：`./scripts/backup.sh`。
2. 拉取新代码，`./scripts/setup.sh`（会安装依赖并重建前端）。
3. `./scripts/stop.sh && ./scripts/start.sh`。
4. 检查 `/api/health`、登录、查房、下单、入住。
5. 回滚：停止 → 恢复上一版本代码 → 用备份覆盖数据库（若结构不兼容）→ 启动。
6. 数据库结构变更只允许通过 `apps/server/app/migrations/*.sql` 并在启动时按版本执行；上线前在副本上演练。

## 11. 资源与容量

| 项 | 目标 | 实测（2026-12-14） |
|---|---|---|
| RSS | ≤200MB | 空闲 34.1MB；30s 压测后 83.6MB |
| 空闲 CPU | ≤3% | 0.2%（5 秒采样） |
| 数据体积 | ≤50MB | 约 328KiB（37+ 单演示数据） |
| 启动 | 已构建后 ≤15s | 1.12s（含健康检查） |
| 一键安装 | 冷装 ≤180s | 依赖已缓存时 7.52s；首次冷装需下载依赖 |
| 并发 | 50 并发可订查询 p95 ≤150ms | 30s / 36,224 请求，p95 78ms、p99 129ms、0 失败 |
| 首页 | 移动 4G LCP ≤2.5s | 1.47s（390×844，1.6Mbps/150ms，三次中位数） |
| 容量 | 30 间房、单店 | 数百日均订单无压力；更大规模迁移 PostgreSQL |

## 12. 故障排查

| 现象 | 排查与处理 |
|---|---|
| `start.sh` 超时 | `tail -n 50 logs/server.log`；确认端口未被占用、`.env` 密钥长度、`.venv` 完整 |
| 端口被占用 | 改 `PORT`，或停止占用进程（`lsof -i :8080`） |
| 页面 404/白屏 | 确认 `apps/web/dist/index.html` 存在；重跑 `pnpm build` |
| API 404 返回 HTML | 正常页面回落只对非 `/api`；检查请求路径是否拼错 |
| 登录 401 | 检查 Cookie 是否被浏览器拦截（SameSite/HTTPS/Secure 配置） |
| 数据库锁 `database is locked` | 确认只有一个服务进程；不要用其它工具长事务写库；等待 5s 超时 |
| 指标 401 | 确认 `Authorization: Bearer <METRICS_TOKEN>` 与 `.env` 一致 |
| 备份失败 | 确认 `sqlite3` 命令可用、`data/backups` 可写、磁盘空间充足 |
| 种子数据重复/缺失 | 种子只在员工表为空时执行；删除数据库重建会重新生成演示数据 |
| 证件号无法解密 | `PII_KEY` 被更换；恢复原密钥或接受历史证件号不可读（接口只显示脱敏值） |

## 13. 验收自检

```bash
./scripts/setup.sh
./scripts/start.sh
./scripts/status.sh
curl -s http://127.0.0.1:8080/api/health
curl -I http://127.0.0.1:8080/
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/staff/orders
./scripts/backup.sh
./scripts/stop.sh
```

全部通过后，按 `docs/06-acceptance/ACCEPTANCE-REPORT.md` 的清单执行完整验收。

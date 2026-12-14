#!/usr/bin/env bash
# 一次性安装：检查环境、生成 .env、创建 Python venv、安装依赖、构建前端
set -euo pipefail
source "$(dirname "$0")/lib.sh"

require_python
require_node
require_pnpm
info "Python $(python3 -V 2>&1 | cut -d' ' -f2) / Node.js $(node -v) / pnpm $(pnpm -v)"

if [ ! -x "$PY" ]; then
  info "创建 Python 虚拟环境 .venv"
  python3 -m venv "$VENV"
fi

info "安装 Python 依赖（阿里云镜像）"
"$VENV/bin/pip" install --upgrade pip -i https://mirrors.aliyun.com/pypi/simple -q
"$VENV/bin/pip" install -r "$ROOT/apps/server/requirements.txt" -i https://mirrors.aliyun.com/pypi/simple

if [ ! -f "$ENV_FILE" ]; then
  info "未找到 .env，基于 .env.example 生成（自动替换随机密钥）"
  node - "$ROOT/.env.example" "$ENV_FILE" <<'NODE'
const fs = require('node:fs');
const crypto = require('node:crypto');
const [src, dest] = process.argv.slice(2);
let text = fs.readFileSync(src, 'utf8');
const secret = crypto.randomBytes(32).toString('hex');
const metrics = crypto.randomBytes(24).toString('hex');
const pii = crypto.randomBytes(32).toString('hex');
text = text.replace('please-change-this-session-secret-in-production-32chars', secret);
text = text.replace('please-change-this-metrics-token', metrics);
text = text.replace(/^PII_KEY=.*$/m, `PII_KEY=${pii}`);
fs.writeFileSync(dest, text, { mode: 0o600 });
console.log('已生成 .env（权限 600）');
NODE
else
  info ".env 已存在，保留现有配置"
fi

info "安装前端依赖（淘宝镜像）"
pnpm install --registry=https://registry.npmmirror.com

info "构建前端"
pnpm --filter @hotel/web build

ok "安装完成。运行 ./scripts/start.sh 启动系统。"

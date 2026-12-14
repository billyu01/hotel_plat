#!/usr/bin/env bash
# 开发模式：Uvicorn 热重载 + Vite，Ctrl+C 一并退出
set -euo pipefail
source "$(dirname "$0")/lib.sh"
require_python
require_node
require_venv
[ -f "$ENV_FILE" ] || "$ROOT/scripts/setup.sh"
load_env

cleanup() {
  trap - INT TERM EXIT
  info "停止开发进程"
  kill "${SERVER_PID:-}" "${WEB_PID:-}" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

info "后端：http://${HOST}:${PORT}（API） 前端：http://127.0.0.1:5173"
"$PY" -m uvicorn app.main:app --app-dir "$ROOT/apps/server" \
  --host "$HOST" --port "$PORT" --reload --reload-dir "$ROOT/apps/server/app" --no-access-log &
SERVER_PID=$!
pnpm --filter @hotel/web dev &
WEB_PID=$!
wait || true

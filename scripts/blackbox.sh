#!/usr/bin/env bash
# 黑盒验收：在隔离端口与全新数据库上启动真实服务，跑完整 HTTP 用例后清理。
# 用法：./scripts/blackbox.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

RUN_PORT=18081
BASE="http://127.0.0.1:${RUN_PORT}"
DATA="$ROOT/.tmp/blackbox-data"
LOG="/tmp/yuju-blackbox-server.log"
EVIDENCE="$ROOT/docs/04-testing/evidence"
PID=""

cleanup() {
  trap - EXIT INT TERM
  if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
    kill "$PID" 2>/dev/null || true
    for _ in $(seq 1 10); do kill -0 "$PID" 2>/dev/null || break; sleep 1; done
    kill -9 "$PID" 2>/dev/null || true
  fi
  rm -rf "$DATA"
}
trap cleanup EXIT INT TERM

[ -x .venv/bin/python ] || { echo "缺少 .venv，请先运行 ./scripts/setup.sh" >&2; exit 1; }
[ -f .env ] || { echo "缺少 .env，请先运行 ./scripts/setup.sh" >&2; exit 1; }
rm -rf "$DATA"
mkdir -p "$DATA" "$EVIDENCE"

# 加载密钥与通用配置，再覆盖端口/数据目录，避免污染正在运行的 8080 实例。
set -a
. ./.env
set +a
export APP_ENV=development
export PORT="$RUN_PORT"
export HOST=127.0.0.1
export DATA_DIR="$DATA"
export SEED_DEMO=true
export WEB_DIST="$ROOT/apps/web/dist"
export RATE_LIMIT_DISABLED=false
export LOG_LEVEL=warning

nohup .venv/bin/python -m uvicorn app.main:app \
  --app-dir "$ROOT/apps/server" --host 127.0.0.1 --port "$RUN_PORT" \
  --workers 1 --no-access-log >"$LOG" 2>&1 &
PID=$!
disown "$PID" 2>/dev/null || true

for _ in $(seq 1 30); do
  if curl -fsS --max-time 2 "$BASE/api/health" | grep -q '"status":"ok"'; then
    break
  fi
  sleep 1
done
if ! curl -fsS --max-time 2 "$BASE/api/health" | grep -q '"status":"ok"'; then
  echo "隔离服务启动失败，日志：" >&2
  tail -n 50 "$LOG" >&2 || true
  exit 1
fi

set +e
.venv/bin/python scripts/blackbox.py "$BASE" 2>&1 | tee "$EVIDENCE/blackbox.txt"
RC=${PIPESTATUS[0]}
set -e
exit "$RC"

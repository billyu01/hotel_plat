#!/usr/bin/env bash
# 屿居酒店管理系统 · 公共脚本函数
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

ENV_FILE="$ROOT/.env"
PID_FILE="$ROOT/data/hotel.pid"
LOG_FILE="$ROOT/logs/server.log"
VENV="$ROOT/.venv"
PY="$VENV/bin/python"

die() { printf '\033[31m[错误]\033[0m %s\n' "$*" >&2; exit 1; }
info() { printf '\033[36m[信息]\033[0m %s\n' "$*"; }
ok() { printf '\033[32m[完成]\033[0m %s\n' "$*"; }

require_python() {
  command -v python3 >/dev/null 2>&1 || die "未找到 python3，请安装 Python 3.12 或更高版本。"
  local minor
  minor="$(python3 -c 'import sys; print(sys.version_info.minor if sys.version_info.major == 3 else 0)')"
  if [ "$minor" -lt 12 ]; then
    die "当前 Python 版本为 $(python3 -V 2>&1)，本项目要求 Python 3.12 或更高版本。"
  fi
}

require_venv() {
  [ -x "$PY" ] || die "缺少 Python 虚拟环境，请先运行 ./scripts/setup.sh"
}

require_node() {
  command -v node >/dev/null 2>&1 || die "未找到 node，请安装 Node.js 20.19 或更高版本（仅用于构建前端）。"
  local major minor
  major="$(node -p "process.versions.node.split('.')[0]")"
  minor="$(node -p "process.versions.node.split('.')[1]")"
  if [ "$major" -lt 20 ] || { [ "$major" -eq 20 ] && [ "$minor" -lt 19 ]; }; then
    die "当前 Node.js 版本为 $(node -v)，构建前端需要 20.19 或更高版本。"
  fi
}

require_pnpm() {
  command -v pnpm >/dev/null 2>&1 || die "未找到 pnpm，请先执行：corepack enable && corepack prepare pnpm@9.12.0 --activate"
}

load_env() {
  [ -f "$ENV_FILE" ] || die "缺少 .env，请先运行 ./scripts/setup.sh"
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
  HOST="${HOST:-127.0.0.1}"
  PORT="${PORT:-8080}"
  BASE_URL="http://${HOST}:${PORT}"
}

health_json() {
  curl -fsS --max-time 3 "${BASE_URL}/api/health" 2>/dev/null || true
}

is_running() {
  [ -f "$PID_FILE" ] || return 1
  local pid
  pid="$(cat "$PID_FILE" 2>/dev/null || true)"
  [ -n "$pid" ] || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  echo "$pid"
}

# 查找监听当前端口的进程；只用于接管本系统已启动但 PID 丢失的场景。
find_port_pid() {
  command -v lsof >/dev/null 2>&1 || return 1
  lsof -nP -iTCP:"${PORT:-8080}" -sTCP:LISTEN -t 2>/dev/null | head -1
}

wait_for_health() {
  local tries="${1:-60}" i health
  for ((i = 1; i <= tries; i++)); do
    health="$(health_json)"
    if printf '%s' "$health" | grep -q '"status":"ok"'; then
      return 0
    fi
    sleep 1
  done
  return 1
}

#!/usr/bin/env bash
# 一键启动：自动完成缺失的安装与构建，后台运行 Uvicorn，等待健康检查
set -euo pipefail
source "$(dirname "$0")/lib.sh"

require_python
require_venv
[ -f "$ENV_FILE" ] || "$ROOT/scripts/setup.sh"
load_env

# 如果健康检查已通过，说明已有服务占用端口：接管 PID，避免误启第二个进程。
if printf '%s' "$(health_json)" | grep -q '"status":"ok"'; then
  existing_pid="$(find_port_pid || true)"
  if [ -n "${existing_pid:-}" ]; then
    echo "$existing_pid" >"$PID_FILE"
    info "检测到端口 ${PORT} 已有健康服务，已接管 PID ${existing_pid}"
    ok "系统已在运行：${BASE_URL}"
    exit 0
  fi
  die "端口 ${PORT} 上已有服务响应健康检查，但无法获取 PID；请先手动停止该进程"
fi

if pid="$(is_running)"; then
  info "服务已在运行（PID ${pid}），地址：${BASE_URL}"
  exit 0
fi
rm -f "$PID_FILE"

if [ ! -f "$ROOT/apps/server/app/main.py" ]; then
  die "未找到后端代码 apps/server/app/main.py"
fi
if [ ! -f "$ROOT/apps/web/dist/index.html" ]; then
  info "缺少前端构建产物，先执行构建"
  pnpm --filter @hotel/web build
fi

mkdir -p "$ROOT/data" "$ROOT/logs"
info "启动服务（日志：${LOG_FILE}）"
(
  cd "$ROOT"
  nohup "$PY" -m uvicorn app.main:app \
    --app-dir "$ROOT/apps/server" \
    --host "$HOST" --port "$PORT" --workers 1 --no-access-log \
    >>"$ROOT/logs/server.stdout" 2>&1 &
  echo $! >"$PID_FILE"
)

pid="$(cat "$PID_FILE" 2>/dev/null || true)"
if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
  echo "---- 最近日志 ----" >&2
  tail -n 40 "$ROOT/logs/server.stdout" >&2 || true
  tail -n 20 "$LOG_FILE" >&2 || true
  rm -f "$PID_FILE"
  die "服务进程启动后立即退出"
fi

if wait_for_health 60; then
  ok "系统已启动：${BASE_URL}"
  echo "  员工后台：${BASE_URL}/staff/login"
  echo "  前台账号：frontdesk / ${SEED_FRONT_DESK_PASSWORD:-Frontdesk@2026}"
  echo "  店长账号：manager / ${SEED_MANAGER_PASSWORD:-Manager@2026}"
  echo "  健康检查：${BASE_URL}/api/health"
else
  pid="$(cat "$PID_FILE" 2>/dev/null || true)"
  [ -n "$pid" ] && kill "$pid" 2>/dev/null || true
  rm -f "$PID_FILE"
  echo "---- 最近日志 ----" >&2
  tail -n 40 "$ROOT/logs/server.stdout" >&2 || true
  tail -n 20 "$LOG_FILE" >&2 || true
  die "启动失败或健康检查超时"
fi

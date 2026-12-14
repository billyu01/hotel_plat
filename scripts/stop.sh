#!/usr/bin/env bash
# 停止服务：先优雅退出，超时后强制
set -euo pipefail
source "$(dirname "$0")/lib.sh"

if ! pid="$(is_running)"; then
  info "服务未运行"
  rm -f "$PID_FILE"
  exit 0
fi

info "停止服务（PID ${pid}）"
kill "$pid" 2>/dev/null || true
for _ in $(seq 1 15); do
  if ! kill -0 "$pid" 2>/dev/null; then
    rm -f "$PID_FILE"
    ok "服务已停止"
    exit 0
  fi
  sleep 1
done
info "优雅退出超时，强制结束"
kill -9 "$pid" 2>/dev/null || true
rm -f "$PID_FILE"
ok "服务已强制停止"

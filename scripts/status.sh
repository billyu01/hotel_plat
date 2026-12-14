#!/usr/bin/env bash
# 查看运行状态与健康信息
set -euo pipefail
source "$(dirname "$0")/lib.sh"

load_env
health="$(health_json)"
pid="$(is_running || true)"

if [ -z "$pid" ]; then
  if printf '%s' "$health" | grep -q '"status":"ok"'; then
    port_pid="$(find_port_pid || true)"
    printf '状态：运行中（未登记 PID%s）\n地址：http://%s:%s\n' "${port_pid:+，端口进程 $port_pid}" "$HOST" "$PORT"
  else
    echo "状态：未运行"
    exit 0
  fi
else
  printf '状态：运行中（PID %s）\n地址：http://%s:%s\n' "$pid" "$HOST" "$PORT"
fi
if [ -n "$health" ]; then
  printf '健康：%s\n' "$health"
else
  printf '健康：不可达\n'
fi
db="$ROOT/data/hotel.db"
[ -f "$db" ] && printf '数据库：%s（%s）\n' "$db" "$(du -h "$db" | cut -f1)"
printf '日志：%s\n' "$LOG_FILE"

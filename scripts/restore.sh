#!/usr/bin/env bash
# 从备份恢复数据库：校验备份 → 停止服务 → 替换数据库 → 启动 → 健康检查
# 用法：./scripts/restore.sh data/backups/hotel-YYYYmmdd-HHMMSS.db
set -euo pipefail
source "$(dirname "$0")/lib.sh"
load_env

BACKUP="${1:-}"
[ -n "$BACKUP" ] || die "用法：./scripts/restore.sh <备份文件路径>"
[ -f "$BACKUP" ] || die "备份文件不存在：$BACKUP"
command -v sqlite3 >/dev/null 2>&1 || die "未找到 sqlite3 命令"

info "校验备份完整性"
INTEGRITY="$(sqlite3 "$BACKUP" 'PRAGMA integrity_check;')"
[ "$INTEGRITY" = "ok" ] || die "备份文件完整性校验失败：$INTEGRITY"
rm -f "$BACKUP-wal" "$BACKUP-shm"

DB="${DATA_DIR:-./data}/hotel.db"
mkdir -p "$(dirname "$DB")"
if [ -f "$DB" ]; then
  SAFE="$DB.pre-restore-$(date +%Y%m%d-%H%M%S)"
  info "保留当前数据库副本：$SAFE"
  cp "$DB" "$SAFE"
  chmod 600 "$SAFE" 2>/dev/null || true
fi

info "停止服务"
"$ROOT/scripts/stop.sh"

info "替换数据库"
cp "$BACKUP" "$DB"
chmod 600 "$DB" 2>/dev/null || true
rm -f "$DB-wal" "$DB-shm"

info "启动服务"
"$ROOT/scripts/start.sh"

info "恢复后健康检查"
HEALTH="$(health_json)"
printf '%s' "$HEALTH" | grep -q '"status":"ok"' || die "恢复后健康检查失败：$HEALTH"
COUNT="$(sqlite3 "$DB" 'SELECT COUNT(*) FROM orders;')"
ok "恢复完成，当前订单数：$COUNT"

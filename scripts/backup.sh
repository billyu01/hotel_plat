#!/usr/bin/env bash
# 备份数据库（SQLite 在线备份），保留最近 7 份
set -euo pipefail
source "$(dirname "$0")/lib.sh"
load_env

DB="${DATA_DIR:-./data}/hotel.db"
[ -f "$DB" ] || die "数据库不存在：$DB"
command -v sqlite3 >/dev/null 2>&1 || die "未找到 sqlite3 命令"

mkdir -p "${DATA_DIR:-./data}/backups"
chmod 700 "${DATA_DIR:-./data}" "${DATA_DIR:-./data}/backups" 2>/dev/null || true
stamp="$(date +%Y%m%d-%H%M%S)"
out="${DATA_DIR:-./data}/backups/hotel-${stamp}.db"
sqlite3 "$DB" ".backup '$out'"
chmod 600 "$out" 2>/dev/null || true
rm -f "$out-wal" "$out-shm"
# 历史备份一并收紧权限
find "${DATA_DIR:-./data}/backups" -type f -name 'hotel-*.db' -exec chmod 600 {} + 2>/dev/null || true
ok "备份完成：${out}（$(du -h "$out" | cut -f1)）"

# 仅保留最近 7 份
ls -1t "${DATA_DIR:-./data}"/backups/hotel-*.db 2>/dev/null | tail -n +8 | while read -r old; do
  rm -f "$old"
done

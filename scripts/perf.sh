#!/usr/bin/env bash
# 轻量压测包装：./scripts/perf.sh [路径] [并发] [秒数]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
[ -x .venv/bin/python ] || { echo "缺少 .venv，请先运行 ./scripts/setup.sh" >&2; exit 1; }
exec .venv/bin/python scripts/perf.py "$@"

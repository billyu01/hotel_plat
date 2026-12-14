#!/usr/bin/env python3
"""屿居酒店管理系统 · 轻量压测脚本

用异步 HTTP 对运行中的服务施压，输出吞吐、延迟分位与错误率，并把结果写入
docs/04-testing/evidence/perf-<timestamp>.json。

用法：
  .venv/bin/python scripts/perf.py [路径] [并发] [秒数]
  .venv/bin/python scripts/perf.py "/api/availability?checkIn=...&checkOut=..." 50 30
默认：健康检查路径、并发 20、持续 10 秒。
"""
from __future__ import annotations

import asyncio
import json
import os
import statistics
import sys
import time
from datetime import date, timedelta
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
BASE_URL = os.getenv("BASE_URL", "http://127.0.0.1:8080").rstrip("/")


def load_token() -> str:
    env = os.environ.copy()
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text().splitlines():
            if line.startswith("METRICS_TOKEN="):
                env.setdefault("METRICS_TOKEN", line.split("=", 1)[1].strip())
    return env.get("METRICS_TOKEN", "")


def default_path() -> str:
    d = date.today()
    ci = (d + timedelta(days=80)).isoformat()
    co = (d + timedelta(days=82)).isoformat()
    return f"/api/availability?checkIn={ci}&checkOut={co}&adultCount=2&childCount=0&roomCount=1"


async def worker(client: httpx.AsyncClient, path: str, deadline: float, latencies: list[float], statuses: dict[int, int]) -> None:
    while time.perf_counter() < deadline:
        started = time.perf_counter()
        try:
            resp = await client.get(path)
            elapsed = (time.perf_counter() - started) * 1000
            latencies.append(elapsed)
            statuses[resp.status_code] = statuses.get(resp.status_code, 0) + 1
        except httpx.HTTPError:
            statuses[0] = statuses.get(0, 0) + 1


def pct(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, max(0, int(round((p / 100) * len(ordered) + 0.5)) - 1))
    return ordered[idx]


async def run(path: str, concurrency: int, duration: int) -> dict:
    limits = httpx.Limits(max_connections=concurrency + 10, max_keepalive_connections=concurrency + 10)
    timeout = httpx.Timeout(15.0)
    async with httpx.AsyncClient(base_url=BASE_URL, limits=limits, timeout=timeout, trust_env=False) as client:
        try:
            await client.get("/api/health")
        except httpx.HTTPError as exc:
            raise SystemExit(f"服务不可达：{exc}") from exc
        # 预热
        for _ in range(min(concurrency, 10)):
            await client.get(path)
        latencies: list[float] = []
        statuses: dict[int, int] = {}
        start = time.perf_counter()
        deadline = start + duration
        await asyncio.gather(*(worker(client, path, deadline, latencies, statuses) for _ in range(concurrency)))
        wall = time.perf_counter() - start
    total = sum(statuses.values())
    errors = sum(v for k, v in statuses.items() if k == 0 or k >= 500)
    return {
        "baseUrl": BASE_URL,
        "path": path,
        "concurrency": concurrency,
        "durationSec": round(wall, 2),
        "requests": total,
        "rps": round(total / wall, 1) if wall else 0,
        "statuses": {str(k): v for k, v in sorted(statuses.items())},
        "latencyMs": {
            "min": round(min(latencies), 2) if latencies else 0,
            "mean": round(statistics.fmean(latencies), 2) if latencies else 0,
            "p50": round(pct(latencies, 50), 2),
            "p95": round(pct(latencies, 95), 2),
            "p99": round(pct(latencies, 99), 2),
            "max": round(max(latencies), 2) if latencies else 0,
        },
        "errorRate": round(errors / total, 4) if total else 0,
    }


def main() -> int:
    path = sys.argv[1] if len(sys.argv) > 1 else default_path()
    concurrency = int(sys.argv[2]) if len(sys.argv) > 2 else 20
    duration = int(sys.argv[3]) if len(sys.argv) > 3 else 10
    result = asyncio.run(run(path, concurrency, duration))

    token = load_token()
    if token:
        try:
            metrics = httpx.get(f"{BASE_URL}/api/metrics", headers={"Authorization": f"Bearer {token}"}, timeout=5, trust_env=False).text
            for line in metrics.splitlines():
                if line.startswith(("yuju_process_resident_memory_bytes", "yuju_db_size_bytes", "yuju_process_uptime_seconds")):
                    result.setdefault("serverMetrics", []).append(line)
        except httpx.HTTPError:
            pass

    out_dir = ROOT / "docs/04-testing/evidence"
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    out_file = out_dir / f"perf-{stamp}.json"
    out_file.write_text(json.dumps(result, ensure_ascii=False, indent=2))

    print(json.dumps(result, ensure_ascii=False, indent=2))
    print(f"\n结果已写入 {out_file.relative_to(ROOT)}")
    return 0 if result["errorRate"] < 0.01 else 1


if __name__ == "__main__":
    sys.exit(main())

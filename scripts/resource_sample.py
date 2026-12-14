#!/usr/bin/env python3
"""采样运行中酒店服务的 RSS/CPU，用于 NFR 资源验收。

用法：.venv/bin/python scripts/resource_sample.py [PID] [秒数] [输出文件]
默认读取 data/hotel.pid，采样 600 秒，写入 docs/04-testing/evidence/resource-sample.json。
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import psutil

ROOT = Path(__file__).resolve().parent.parent


def main() -> int:
    pid = int(sys.argv[1]) if len(sys.argv) > 1 else int((ROOT / "data/hotel.pid").read_text().strip())
    duration = int(sys.argv[2]) if len(sys.argv) > 2 else 600
    out = Path(sys.argv[3]) if len(sys.argv) > 3 else ROOT / "docs/04-testing/evidence/resource-sample.json"

    process = psutil.Process(pid)
    process.cpu_percent(None)
    samples = []
    started = time.time()
    while time.time() - started < duration:
        mem = process.memory_info()
        samples.append(
            {
                "t": round(time.time() - started, 1),
                "rssMb": round(mem.rss / 1024 / 1024, 2),
                "cpuPercent": process.cpu_percent(None),
                "threads": process.num_threads(),
            }
        )
        time.sleep(1)

    rss = [s["rssMb"] for s in samples]
    cpu = [s["cpuPercent"] for s in samples]
    # 去掉前 5% 预热，取后 95% 的均值与最大值
    cut = max(1, int(len(samples) * 0.05))
    steady = samples[cut:]
    summary = {
        "pid": pid,
        "durationSec": duration,
        "samples": len(samples),
        "rssMb": {
            "min": round(min(rss), 2),
            "mean": round(sum(rss) / len(rss), 2),
            "max": round(max(rss), 2),
            "steadyMean": round(sum(s["rssMb"] for s in steady) / len(steady), 2),
        },
        "cpuPercent": {
            "mean": round(sum(cpu) / len(cpu), 2),
            "max": round(max(cpu), 2),
            "steadyMean": round(sum(s["cpuPercent"] for s in steady) / len(steady), 2),
        },
        "raw": samples,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(summary, ensure_ascii=False, indent=2))
    print(json.dumps({k: v for k, v in summary.items() if k != "raw"}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

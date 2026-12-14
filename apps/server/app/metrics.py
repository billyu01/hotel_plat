"""Prometheus 指标：独立的 CollectorRegistry，避免测试重复注册。"""

from __future__ import annotations

import resource
import sys
from pathlib import Path

from prometheus_client import CollectorRegistry, Counter, Gauge, Histogram, generate_latest

from app.db import Database

REGISTRY = CollectorRegistry()

HTTP_REQUESTS = Counter(
    "yuju_http_requests_total",
    "HTTP 请求总数",
    ["method", "route", "status"],
    registry=REGISTRY,
)
HTTP_DURATION = Histogram(
    "yuju_http_request_duration_seconds",
    "HTTP 请求耗时",
    ["method", "route"],
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0),
    registry=REGISTRY,
)
HTTP_ERRORS = Counter(
    "yuju_http_errors_total",
    "HTTP 错误数",
    ["code"],
    registry=REGISTRY,
)
ORDERS_CREATED = Counter(
    "yuju_orders_created_total",
    "创建订单数",
    ["source"],
    registry=REGISTRY,
)
CHECKINS = Counter("yuju_checkins_total", "入住数", registry=REGISTRY)
CHECKOUTS = Counter("yuju_checkouts_total", "退房数", registry=REGISTRY)
CANCELLATIONS = Counter(
    "yuju_cancellations_total",
    "取消订单数",
    ["actor"],
    registry=REGISTRY,
)
ACTIVE_ORDERS = Gauge("yuju_active_orders", "活跃订单数", registry=REGISTRY)
ROOMS = Gauge("yuju_rooms", "房间数量", ["status"], registry=REGISTRY)
DB_SIZE = Gauge("yuju_db_size_bytes", "数据库文件大小", registry=REGISTRY)
RSS = Gauge("yuju_process_resident_memory_bytes", "进程常驻内存", registry=REGISTRY)
UPTIME = Gauge("yuju_process_uptime_seconds", "进程运行时长", registry=REGISTRY)

ROOM_STATUSES = ("available", "occupied", "cleaning", "maintenance")


def observe_request(method: str, route: str, status: int | str, duration_seconds: float) -> None:
    status_text = str(status)
    HTTP_REQUESTS.labels(method=method, route=route, status=status_text).inc()
    HTTP_DURATION.labels(method=method, route=route).observe(duration_seconds)


def observe_error(code: str) -> None:
    HTTP_ERRORS.labels(code=code).inc()


def _rss_bytes() -> int:
    raw = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    # macOS 单位是字节，Linux 单位是 KB
    return int(raw if sys.platform == "darwin" else raw * 1024)


def refresh_gauges(db: Database, uptime_seconds: float) -> None:
    active = db.scalar("SELECT COUNT(*) FROM orders WHERE status IN ('confirmed','checked_in')")
    ACTIVE_ORDERS.set(int(active or 0))
    rows = db.query_all("SELECT status, COUNT(*) AS count FROM rooms GROUP BY status")
    counts = {row["status"]: int(row["count"]) for row in rows}
    for status in ROOM_STATUSES:
        ROOMS.labels(status=status).set(counts.get(status, 0))
    if db.path != ":memory:":
        path = Path(db.path)
        DB_SIZE.set(path.stat().st_size if path.exists() else 0)
    else:
        DB_SIZE.set(0)
    RSS.set(_rss_bytes())
    UPTIME.set(uptime_seconds)


def render_metrics() -> bytes:
    return generate_latest(REGISTRY)

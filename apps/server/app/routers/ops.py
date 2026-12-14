"""运维接口：Prometheus 指标。"""

from __future__ import annotations

import hmac
import time
from typing import Any

from fastapi import APIRouter, Request, Response

from app.errors import unauthorized
from app.metrics import refresh_gauges, render_metrics

router = APIRouter(tags=["ops"])


def _bearer_token(request: Request) -> str:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer":
        return ""
    return token.strip()


@router.get("/metrics")
def metrics(request: Request) -> Any:
    config = request.app.state.config
    supplied = _bearer_token(request)
    if not config.metrics_token or not supplied:
        raise unauthorized("指标访问令牌无效")
    if not hmac.compare_digest(supplied.encode("utf-8"), config.metrics_token.encode("utf-8")):
        raise unauthorized("指标访问令牌无效")
    refresh_gauges(request.app.state.db, time.monotonic() - request.app.state.started_monotonic)
    return Response(
        content=render_metrics(), media_type="text/plain; version=0.0.4; charset=utf-8"
    )

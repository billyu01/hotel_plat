"""FastAPI 应用工厂、中间件、错误处理、静态资源与 uvicorn 入口。"""

from __future__ import annotations

import re
import time
import uuid
from collections.abc import Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic.alias_generators import to_camel
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.gzip import GZipMiddleware

from app.config import Config, load_config
from app.dates import iso_now, today_shanghai
from app.db import Database
from app.dependencies import RateLimiter, client_ip
from app.errors import (
    AppError,
    forbidden,
    internal_error,
    not_found,
    payload_too_large,
    rate_limited,
    service_unavailable,
    validation_error,
)
from app.logging_setup import configure_logging, get_logger, request_id_var
from app.metrics import observe_error, observe_request
from app.routers import auth as auth_router
from app.routers import guest as guest_router
from app.routers import ops as ops_router
from app.routers import public as public_router
from app.routers import staff as staff_router
from app.security import derive_pii_key
from app.seed import seed_if_empty
from app.sms import build_sms_sender

Clock = Callable[[], datetime]
REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._:-]{1,64}$")
MAX_BODY_BYTES = 256 * 1024
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": (
        "default-src 'self'; img-src 'self' data:; font-src 'self'; "
        "style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; "
        "base-uri 'self'; form-action 'self'; object-src 'none'; frame-ancestors 'none'"
    ),
}
MISSING_DIST_HINT = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>屿居 YUJU HOTEL</title></head>
<body style="font-family: sans-serif; padding: 48px; color: #1F2A24;">
<h1>屿居 YUJU HOTEL</h1>
<p>前端构建产物尚未生成，接口服务已经启动。</p>
<p>请先执行 <code>pnpm --filter @hotel/web build</code>，然后刷新本页。</p>
<p>健康检查：<a href="/api/health">/api/health</a></p>
</body></html>"""

logger = get_logger("yuju.http")
access_logger = get_logger("yuju.access")


def default_clock() -> datetime:
    return datetime.now(UTC)


def _request_id(request: Request) -> str:
    existing = getattr(request.state, "request_id", None)
    if isinstance(existing, str) and existing:
        return existing
    supplied = request.headers.get("x-request-id", "")
    if REQUEST_ID_RE.fullmatch(supplied):
        return supplied
    return f"req_{uuid.uuid4().hex[:24]}"


def _error_response(exc: AppError, request_id: str) -> JSONResponse:
    headers = {"X-Request-Id": request_id, "Cache-Control": "no-store", **exc.headers}
    return JSONResponse(status_code=exc.status_code, content=exc.to_body(request_id), headers=headers)


def _security_headers(response: Response, request_id: str) -> None:
    for key, value in SECURITY_HEADERS.items():
        response.headers.setdefault(key, value)
    response.headers["X-Request-Id"] = request_id


def _route_template(request: Request) -> str:
    route = request.scope.get("route")
    path = getattr(route, "path", None)
    if isinstance(path, str) and path:
        return path
    return "unmatched"


def _limit_for(method: str, path: str) -> tuple[str, int] | None:
    if not path.startswith("/api"):
        return None
    if path == "/api/auth/login":
        return None
    if path == "/api/orders" and method == "POST":
        return ("orders_create", 10)
    if path == "/api/orders/lookup" and method == "POST":
        return ("orders_lookup", 15)
    if path.startswith("/api/orders/") and path.endswith("/cancel") and method == "POST":
        return ("orders_cancel", 10)
    if path.startswith("/api/staff/") and method not in {"GET", "HEAD", "OPTIONS"}:
        return ("staff_write", 120)
    return ("general", 300)


async def _preflight(request: Request) -> None:
    config: Config = request.app.state.config
    path = request.url.path

    length_header = request.headers.get("content-length")
    if length_header is not None:
        try:
            length = int(length_header)
        except ValueError as exc:
            raise validation_error("Content-Length 不合法") from exc
        if length > MAX_BODY_BYTES:
            raise payload_too_large()
    elif request.method in {"POST", "PUT", "PATCH"}:
        body = await request.body()
        if len(body) > MAX_BODY_BYTES:
            raise payload_too_large()

    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("origin")
        if origin:
            parsed = urlparse(origin)
            host = request.headers.get("host", "")
            if parsed.scheme not in {"http", "https"} or parsed.netloc.lower() != host.lower():
                raise forbidden("来源校验失败")

    if path.startswith("/api") and request.method in {"POST", "PUT", "PATCH"}:
        content_type = request.headers.get("content-type", "")
        body_length = request.headers.get("content-length")
        has_body = (body_length is not None and body_length != "0") or request.method in {"PUT", "PATCH"}
        if has_body and "application/json" not in content_type.lower():
            raise validation_error("请求体必须为 application/json")

    scope = _limit_for(request.method, path)
    if scope is not None:
        limiter: RateLimiter = request.app.state.rate_limiter
        retry_after = limiter.hit(f"{scope[0]}:{client_ip(request, config)}", scope[1], 60)
        if retry_after is not None:
            raise rate_limited(retry_after)


def _configure_static(app: FastAPI, config: Config) -> None:
    dist = config.web_dist
    if dist.is_dir():
        assets = dist / "assets"
        images = dist / "images"
        if assets.is_dir():
            app.mount("/assets", StaticFiles(directory=assets), name="assets")
        if images.is_dir():
            app.mount("/images", StaticFiles(directory=images), name="images")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def spa_fallback(full_path: str) -> Response:
        if full_path == "api" or full_path.startswith("api/"):
            raise not_found("接口不存在")
        if dist.is_dir():
            index = dist / "index.html"
            candidate = (dist / full_path).resolve() if full_path else None
            if candidate is not None and candidate.is_file() and candidate.is_relative_to(dist.resolve()):
                if full_path.startswith("assets/"):
                    return FileResponse(
                        candidate, headers={"Cache-Control": "public, max-age=31536000, immutable"}
                    )
                return FileResponse(candidate)
            if index.is_file():
                return FileResponse(index, headers={"Cache-Control": "no-cache"})
        if full_path in {"", "/"}:
            return HTMLResponse(MISSING_DIST_HINT, headers={"Cache-Control": "no-cache"})
        return HTMLResponse(MISSING_DIST_HINT, status_code=404, headers={"Cache-Control": "no-cache"})


def _register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        return _error_response(exc, _request_id(request))

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details: list[dict[str, str]] = []
        for error in exc.errors():
            location = [str(item) for item in error.get("loc", ()) if item not in {"body", "query", "path"}]
            field = location[-1] if location else "request"
            details.append({"field": to_camel(field), "message": str(error.get("msg", "参数不正确"))})
        app_error = validation_error("请求参数不正确", details)
        return _error_response(app_error, _request_id(request))

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        if exc.status_code == 404:
            app_error = not_found("资源不存在")
        elif exc.status_code == 405:
            app_error = validation_error("请求方法不允许")
            app_error.status_code = 405
        elif exc.status_code == 401:
            from app.errors import unauthorized

            app_error = unauthorized()
        elif exc.status_code == 403:
            app_error = forbidden()
        elif exc.status_code == 429:
            app_error = rate_limited(60)
        elif exc.status_code == 503:
            app_error = service_unavailable()
        else:
            app_error = validation_error(str(exc.detail))
            app_error.status_code = exc.status_code
        return _error_response(app_error, _request_id(request))

    @app.exception_handler(Exception)
    async def handle_unexpected(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled_exception", exc_info=exc)
        return _error_response(internal_error(), _request_id(request))


def create_app(
    config: Config | None = None,
    db: Database | None = None,
    clock: Clock | None = None,
) -> FastAPI:
    clock = clock or default_clock
    owns_db = db is None
    if config is None:
        config = load_config()
    if db is None:
        config.data_dir.mkdir(parents=True, exist_ok=True)
        db = Database(config.db_path)
        db.migrate()
        if config.seed_demo:
            seed_if_empty(db, config, today_shanghai(clock()))

    configure_logging(config.log_level, config.log_format, config.log_file)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> Any:
        yield
        if owns_db:
            db.close()

    app = FastAPI(
        title="屿居 YUJU HOTEL API",
        version=config.version,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    app.state.config = config
    app.state.db = db
    app.state.clock = clock
    app.state.pii_key = derive_pii_key(config.pii_key, config.session_secret)
    app.state.sms_sender = build_sms_sender(config)
    rate_limit_disabled = config.rate_limit_disabled and config.env in {"development", "test"}
    if config.rate_limit_disabled and not rate_limit_disabled:
        logger.warning(
            "RATE_LIMIT_DISABLED=true 已忽略：仅 APP_ENV=development/test 可关闭限流，"
            "production 必须保留限流"
        )
    elif rate_limit_disabled:
        logger.warning("RATE_LIMIT_DISABLED=true：当前环境已关闭全部限流，仅限压测使用")
    app.state.rate_limit_disabled = rate_limit_disabled
    app.state.rate_limiter = RateLimiter(disabled=rate_limit_disabled)
    app.state.started_monotonic = time.monotonic()
    app.state.iso_now = lambda: iso_now(clock())
    app.state.uptime_seconds = lambda: time.monotonic() - app.state.started_monotonic

    @app.middleware("http")
    async def context_middleware(request: Request, call_next: Callable[[Request], Any]) -> Response:
        started = time.perf_counter()
        supplied = request.headers.get("x-request-id", "")
        request_id = supplied if REQUEST_ID_RE.fullmatch(supplied) else f"req_{uuid.uuid4().hex[:24]}"
        request.state.request_id = request_id
        token = request_id_var.set(request_id)
        route = "unmatched"
        status = 500
        try:
            await _preflight(request)
            response = await call_next(request)
            status = response.status_code
        except AppError as exc:
            response = _error_response(exc, request_id)
            status = exc.status_code
        except Exception:
            logger.exception("middleware_failure")
            response = _error_response(internal_error(), request_id)
            status = 500
        finally:
            request_id_var.reset(token)
        route = _route_template(request)
        duration = time.perf_counter() - started
        observe_request(request.method, route, status, duration)
        if status >= 400:
            observe_error(_status_code_name(status))
        if request.url.path.startswith("/assets/") and "cache-control" not in response.headers:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        if request.url.path.startswith("/api") and "cache-control" not in response.headers:
            response.headers["Cache-Control"] = "no-store"
        _security_headers(response, request_id)
        access_logger.info(
            "request",
            extra={
                "method": request.method,
                "route": route,
                "status": status,
                "durationMs": duration * 1000,
                "requestId": request_id,
            },
        )
        return response

    _register_exception_handlers(app)
    app.include_router(public_router.router, prefix="/api")
    app.include_router(auth_router.router, prefix="/api")
    app.include_router(staff_router.router, prefix="/api")
    app.include_router(guest_router.router, prefix="/api")
    app.include_router(ops_router.router, prefix="/api")
    _configure_static(app, config)
    # 文本类响应（JS/CSS/JSON/SVG）在传输前压缩；图片本身已压缩，额外开销可忽略。
    app.add_middleware(GZipMiddleware, minimum_size=500)
    return app


def _status_code_name(status: int) -> str:
    return {
        400: "VALIDATION_ERROR",
        401: "UNAUTHORIZED",
        403: "FORBIDDEN",
        404: "NOT_FOUND",
        409: "CONFLICT",
        429: "RATE_LIMITED",
        500: "INTERNAL_ERROR",
        503: "SERVICE_UNAVAILABLE",
    }.get(status, str(status))


_app: FastAPI | None = None


def __getattr__(name: str) -> Any:
    """惰性提供模块级 app，避免测试导入 create_app 时产生建库/种子副作用。"""
    global _app
    if name == "app":
        if _app is None:
            _app = create_app()
        return _app
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")

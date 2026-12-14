"""统一错误类型与错误码（与 API-CONTRACT 1.1 对齐）。"""

from __future__ import annotations

from typing import Any


class AppError(Exception):
    """可映射为契约错误响应的业务异常。"""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = 400,
        details: list[dict[str, Any]] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details
        self.headers = headers or {}

    def to_body(self, request_id: str) -> dict[str, Any]:
        error: dict[str, Any] = {"code": self.code, "message": self.message}
        if self.details:
            error["details"] = self.details
        return {"error": error, "requestId": request_id}


def validation_error(
    message: str = "请求参数不正确", details: list[dict[str, Any]] | None = None
) -> AppError:
    return AppError("VALIDATION_ERROR", message, 400, details)


def date_out_of_range(message: str = "日期超出可预定范围") -> AppError:
    return AppError("DATE_OUT_OF_RANGE", message, 400)


def capacity_exceeded(message: str = "人数超过所选房型可住上限") -> AppError:
    return AppError("CAPACITY_EXCEEDED", message, 400)


def unauthorized(message: str = "请先登录") -> AppError:
    return AppError("UNAUTHORIZED", message, 401)


def forbidden(message: str = "没有权限执行该操作") -> AppError:
    return AppError("FORBIDDEN", message, 403)


def not_found(message: str = "资源不存在") -> AppError:
    return AppError("NOT_FOUND", message, 404)


def order_not_found() -> AppError:
    return AppError("ORDER_NOT_FOUND", "订单号或手机号不匹配", 404)


def sold_out(message: str = "所选日期房型无库存") -> AppError:
    return AppError("SOLD_OUT", message, 409)


def stop_sell(message: str = "所选日期暂不可预订") -> AppError:
    return AppError("STOP_SELL", message, 409)


def invalid_state(
    message: str = "当前订单状态不允许该操作", details: list[dict[str, Any]] | None = None
) -> AppError:
    return AppError("INVALID_STATE", message, 409, details)


def room_unavailable(message: str = "所选房间不可用") -> AppError:
    return AppError("ROOM_UNAVAILABLE", message, 409)


def duplicate_request(message: str = "相同请求正在处理中") -> AppError:
    return AppError("DUPLICATE_REQUEST", message, 409)


def rate_limited(retry_after: int) -> AppError:
    return AppError(
        "RATE_LIMITED",
        "请求过于频繁，请稍后再试",
        429,
        headers={"Retry-After": str(max(1, retry_after))},
    )


def payload_too_large() -> AppError:
    return AppError("VALIDATION_ERROR", "请求体超过 256KB 限制", 413)


def internal_error() -> AppError:
    return AppError("INTERNAL_ERROR", "服务器内部错误", 500)


def service_unavailable(message: str = "服务暂时不可用") -> AppError:
    return AppError("SERVICE_UNAVAILABLE", message, 503)

"""宾客会话订单接口：我的预定、详情、取消、调整。"""

from __future__ import annotations

import secrets
from typing import Any

from fastapi import APIRouter, Depends, Query, Request, Response

from app.dates import today_shanghai
from app.dependencies import GuestContext, require_guest
from app.errors import not_found
from app.identity import normalize_order_no
from app.schemas import GuestOrderAdjustInput, GuestOrderCancelInput
from app.services.orders import (
    adjust_order,
    build_guest_order_detail,
    get_order_row,
    guest_cancel,
)
from app.services.staff_orders import list_orders

router = APIRouter(prefix="/guest", tags=["guest"])


def _request_id(request: Request) -> str:
    return str(getattr(request.state, "request_id", ""))


def _own_order(
    db: Any, order_no: str, phone: str, today: Any
) -> tuple[Any, dict[str, Any]]:
    row = get_order_row(db, normalize_order_no(order_no))
    if row is None or not secrets.compare_digest(
        str(row["phone"]).encode("utf-8"), phone.encode("utf-8")
    ):
        raise not_found("订单不存在")
    return row, build_guest_order_detail(db, row, today)


@router.get("/orders")
def my_orders(
    request: Request,
    response: Response,
    status: str | None = Query(default=None),
    page: int = Query(default=1),
    page_size: int = Query(default=20, alias="pageSize"),
    guest: GuestContext = Depends(require_guest),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    return list_orders(
        request.app.state.db,
        phone=guest.phone,
        status=status,
        page=page,
        page_size=page_size,
    )


@router.get("/orders/{order_no}")
def my_order_detail(
    order_no: str,
    request: Request,
    response: Response,
    guest: GuestContext = Depends(require_guest),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    _, detail = _own_order(
        request.app.state.db,
        order_no,
        guest.phone,
        today_shanghai(request.app.state.clock()),
    )
    return {"order": detail}


@router.post("/orders/{order_no}/cancel")
def cancel_my_order(
    order_no: str,
    payload: GuestOrderCancelInput,
    request: Request,
    response: Response,
    guest: GuestContext = Depends(require_guest),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    now = request.app.state.clock()
    guest_cancel(
        request.app.state.db,
        now,
        order_no,
        guest.phone,
        payload.reason,
        _request_id(request),
    )
    row = get_order_row(request.app.state.db, normalize_order_no(order_no))
    if row is None:
        raise not_found("订单不存在")
    return {
        "order": build_guest_order_detail(
            request.app.state.db, row, today_shanghai(now)
        )
    }


@router.patch("/orders/{order_no}")
def adjust_my_order(
    order_no: str,
    payload: GuestOrderAdjustInput,
    request: Request,
    response: Response,
    guest: GuestContext = Depends(require_guest),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    order = adjust_order(
        request.app.state.db,
        request.app.state.config,
        request.app.state.clock(),
        order_no=order_no,
        phone=guest.phone,
        check_in=payload.check_in,
        check_out=payload.check_out,
        room_count=payload.room_count,
        request_id=_request_id(request),
    )
    return {"order": order}

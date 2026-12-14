"""公开接口：健康、房型、可订、下单、查单、取消。"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, Request, Response

from app.dates import today_shanghai
from app.dependencies import GuestContext, optional_guest
from app.errors import forbidden
from app.schemas import CreateOrderInput, GuestCancelInput, OrderLookupInput
from app.services.catalog import get_availability, get_room_type, list_room_types
from app.services.orders import create_order_result, guest_cancel, lookup_order

router = APIRouter(tags=["public"])


def _request_id(request: Request) -> str:
    return str(getattr(request.state, "request_id", ""))


def _cache(response: Response, value: str) -> None:
    response.headers["Cache-Control"] = value


def _health_payload(request: Request, *, check_db: bool) -> tuple[dict[str, Any], int]:
    app = request.app
    healthy = app.state.db.is_healthy() if check_db else True
    payload = {
        "status": "ok" if healthy else "degraded",
        "db": "ok" if healthy else "error",
        "uptimeSec": int(app.state.uptime_seconds()),
        "version": app.state.config.version,
        "time": app.state.iso_now(),
    }
    return payload, 200 if healthy else 503


@router.get("/health")
def health(request: Request) -> Any:
    from fastapi.responses import JSONResponse

    payload, status = _health_payload(request, check_db=True)
    return JSONResponse(payload, status_code=status)


@router.get("/health/live")
def health_live(request: Request) -> dict[str, Any]:
    payload, _ = _health_payload(request, check_db=False)
    return payload


@router.get("/health/ready")
def health_ready(request: Request) -> Any:
    from fastapi.responses import JSONResponse

    payload, status = _health_payload(request, check_db=True)
    return JSONResponse(payload, status_code=status)


@router.get("/room-types")
def room_types(request: Request, response: Response) -> dict[str, Any]:
    _cache(response, "public, max-age=60")
    return {"items": list_room_types(request.app.state.db)}


@router.get("/room-types/{room_type_id}")
def room_type_detail(room_type_id: int, request: Request, response: Response) -> dict[str, Any]:
    _cache(response, "public, max-age=60")
    return get_room_type(request.app.state.db, room_type_id)


@router.get("/availability")
def availability(
    request: Request,
    response: Response,
    check_in: str = Query(alias="checkIn"),
    check_out: str = Query(alias="checkOut"),
    adult_count: int = Query(2, alias="adultCount"),
    child_count: int = Query(0, alias="childCount"),
    room_count: int = Query(1, alias="roomCount"),
) -> dict[str, Any]:
    _cache(response, "public, max-age=60")
    config = request.app.state.config
    return get_availability(
        request.app.state.db,
        check_in,
        check_out,
        room_count,
        adult_count,
        child_count,
        today_shanghai(request.app.state.clock()),
        config.booking_window_days,
    )


@router.post("/orders", status_code=201)
def create_order_route(
    payload: CreateOrderInput,
    request: Request,
    response: Response,
    guest: GuestContext | None = Depends(optional_guest),
) -> dict[str, Any]:
    _cache(response, "no-store")
    config = request.app.state.config
    if guest is not None and payload.phone.strip() != guest.phone:
        raise forbidden("下单手机号与登录手机号不一致")
    idempotency_key = request.headers.get("Idempotency-Key") or payload.idempotency_key
    result = create_order_result(
        request.app.state.db,
        config,
        request.app.state.clock(),
        room_type_id=payload.room_type_id,
        check_in=payload.check_in,
        check_out=payload.check_out,
        room_count=payload.room_count,
        adult_count=payload.adult_count,
        child_count=payload.child_count,
        guest_name=payload.guest_name,
        phone=payload.phone,
        verification_code=payload.verification_code,
        verified_phone=guest.phone if guest is not None else None,
        email=payload.email,
        special_requests=payload.special_requests,
        arrival_time=payload.arrival_time,
        idempotency_key=idempotency_key,
        request_id=_request_id(request),
    )
    if result.replayed:
        response.status_code = 200
        response.headers["Idempotent-Replay"] = "true"
    return {"order": result.order}


@router.post("/orders/lookup")
def lookup_order_route(
    payload: OrderLookupInput, request: Request, response: Response
) -> dict[str, Any]:
    _cache(response, "no-store")
    order = lookup_order(
        request.app.state.db,
        payload.order_no,
        payload.phone,
        today_shanghai(request.app.state.clock()),
    )
    return {"order": order}


@router.post("/orders/{order_no}/cancel")
def cancel_order_route(
    order_no: str, payload: GuestCancelInput, request: Request, response: Response
) -> dict[str, Any]:
    _cache(response, "no-store")
    order = guest_cancel(
        request.app.state.db,
        request.app.state.clock(),
        order_no,
        payload.phone,
        payload.reason,
        _request_id(request),
    )
    return {"order": order}

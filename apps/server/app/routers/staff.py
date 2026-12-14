"""员工接口：订单、入住退房、房态、价格日历、日报。"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, Request, Response

from app.dates import today_shanghai
from app.dependencies import StaffContext, require_staff
from app.schemas import (
    CheckInInput,
    CheckOutInput,
    NoShowInput,
    RoomStatusInput,
    StaffCancelInput,
    UpdateRatesInput,
    WalkInInput,
)
from app.services import dashboard as dashboard_service
from app.services import rates as rates_service
from app.services import reports as reports_service
from app.services import rooms as rooms_service
from app.services import staff_orders

router = APIRouter(prefix="/staff", tags=["staff"])


def _request_id(request: Request) -> str:
    return str(getattr(request.state, "request_id", ""))


def _cache(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


@router.get("/dashboard")
def dashboard(
    request: Request, response: Response, staff: StaffContext = Depends(require_staff())
) -> dict[str, Any]:
    del staff
    _cache(response)
    return dashboard_service.get_dashboard(request.app.state.db, request.app.state.clock())


@router.get("/orders")
def list_orders(
    request: Request,
    response: Response,
    status: str | None = Query(default=None),
    keyword: str | None = Query(default=None),
    check_in_from: str | None = Query(default=None, alias="checkInFrom"),
    check_in_to: str | None = Query(default=None, alias="checkInTo"),
    page: int = Query(default=1),
    page_size: int = Query(default=20, alias="pageSize"),
    sort: str = Query(default="createdAt_desc"),
    staff: StaffContext = Depends(require_staff()),
) -> dict[str, Any]:
    del staff
    _cache(response)
    return staff_orders.list_orders(
        request.app.state.db,
        status=status,
        keyword=keyword,
        check_in_from=check_in_from,
        check_in_to=check_in_to,
        page=page,
        page_size=page_size,
        sort=sort,
    )


@router.get("/orders/{order_no}")
def order_detail(
    order_no: str,
    request: Request,
    response: Response,
    staff: StaffContext = Depends(require_staff()),
) -> dict[str, Any]:
    del staff
    _cache(response)
    today = today_shanghai(request.app.state.clock())
    return {"order": staff_orders.get_staff_order(request.app.state.db, order_no, today)}


@router.post("/orders/{order_no}/check-in")
def check_in(
    order_no: str,
    payload: CheckInInput,
    request: Request,
    response: Response,
    staff: StaffContext = Depends(require_staff()),
) -> dict[str, Any]:
    _cache(response)
    order = staff_orders.check_in(
        request.app.state.db,
        request.app.state.clock(),
        order_no=order_no,
        room_ids=payload.room_ids,
        id_type=payload.id_type,
        id_no=payload.id_no,
        deposit_amount_cents=payload.deposit_amount_cents,
        deposit_method=payload.deposit_method,
        note=payload.note,
        actor=staff_orders.Actor.staff(staff.id, staff.display_name),
        pii_key=request.app.state.pii_key,
        request_id=_request_id(request),
    )
    return {"order": order}


@router.post("/orders/{order_no}/check-out")
def check_out(
    order_no: str,
    payload: CheckOutInput,
    request: Request,
    response: Response,
    staff: StaffContext = Depends(require_staff()),
) -> dict[str, Any]:
    _cache(response)
    order = staff_orders.check_out(
        request.app.state.db,
        request.app.state.clock(),
        order_no=order_no,
        final_payment_amount_cents=payload.final_payment_amount_cents,
        final_payment_method=payload.final_payment_method,
        note=payload.note,
        actor=staff_orders.Actor.staff(staff.id, staff.display_name),
        request_id=_request_id(request),
    )
    return {"order": order}


@router.post("/orders/{order_no}/no-show")
def no_show(
    order_no: str,
    payload: NoShowInput,
    request: Request,
    response: Response,
    staff: StaffContext = Depends(require_staff()),
) -> dict[str, Any]:
    _cache(response)
    order = staff_orders.mark_no_show(
        request.app.state.db,
        request.app.state.clock(),
        order_no=order_no,
        note=payload.note,
        actor=staff_orders.Actor.staff(staff.id, staff.display_name),
        request_id=_request_id(request),
    )
    return {"order": order}


@router.post("/orders/{order_no}/cancel")
def staff_cancel(
    order_no: str,
    payload: StaffCancelInput,
    request: Request,
    response: Response,
    staff: StaffContext = Depends(require_staff()),
) -> dict[str, Any]:
    _cache(response)
    order = staff_orders.staff_cancel(
        request.app.state.db,
        request.app.state.clock(),
        order_no=order_no,
        reason=payload.reason,
        actor=staff_orders.Actor.staff(staff.id, staff.display_name),
        request_id=_request_id(request),
    )
    return {"order": order}


@router.post("/walk-in", status_code=201)
def walk_in(
    payload: WalkInInput,
    request: Request,
    response: Response,
    staff: StaffContext = Depends(require_staff()),
) -> dict[str, Any]:
    _cache(response)
    order = staff_orders.walk_in(
        request.app.state.db,
        request.app.state.config,
        request.app.state.clock(),
        room_type_id=payload.room_type_id,
        check_in=payload.check_in,
        check_out=payload.check_out,
        room_count=payload.room_count,
        adult_count=payload.adult_count,
        child_count=payload.child_count,
        guest_name=payload.guest_name,
        phone=payload.phone,
        special_requests=payload.special_requests,
        arrival_time=payload.arrival_time,
        id_type=payload.id_type,
        id_no=payload.id_no,
        deposit_amount_cents=payload.deposit_amount_cents,
        deposit_method=payload.deposit_method,
        actor=staff_orders.Actor.staff(staff.id, staff.display_name),
        pii_key=request.app.state.pii_key,
        request_id=_request_id(request),
    )
    return {"order": order}


@router.get("/rooms")
def room_board(
    request: Request, response: Response, staff: StaffContext = Depends(require_staff())
) -> dict[str, Any]:
    del staff
    _cache(response)
    return rooms_service.get_board(request.app.state.db)


@router.patch("/rooms/{room_id}/status")
def update_room_status(
    room_id: int,
    payload: RoomStatusInput,
    request: Request,
    response: Response,
    staff: StaffContext = Depends(require_staff()),
) -> dict[str, Any]:
    _cache(response)
    return rooms_service.update_room_status(
        request.app.state.db,
        request.app.state.clock(),
        room_id,
        payload.status,
        payload.note,
        staff_orders.Actor.staff(staff.id, staff.display_name),
        _request_id(request),
        request.app.state.config.booking_window_days,
    )


@router.get("/rates")
def rate_calendar(
    request: Request,
    response: Response,
    date_from: str = Query(alias="from"),
    date_to: str = Query(alias="to"),
    room_type_id: int | None = Query(default=None, alias="roomTypeId"),
    staff: StaffContext = Depends(require_staff({"manager"})),
) -> dict[str, Any]:
    del staff
    _cache(response)
    config = request.app.state.config
    return rates_service.get_calendar(
        request.app.state.db,
        date_from=date_from,
        date_to=date_to,
        room_type_id=room_type_id,
        today=today_shanghai(request.app.state.clock()),
        window_days=config.booking_window_days,
    )


@router.put("/rates")
def update_rates(
    payload: UpdateRatesInput,
    request: Request,
    response: Response,
    staff: StaffContext = Depends(require_staff({"manager"})),
) -> dict[str, Any]:
    _cache(response)
    config = request.app.state.config
    return rates_service.update_rates(
        request.app.state.db,
        request.app.state.clock(),
        room_type_id=payload.room_type_id,
        date_from=payload.date_from,
        date_to=payload.date_to,
        price_cents=payload.price_cents,
        stop_sell=payload.stop_sell,
        today=today_shanghai(request.app.state.clock()),
        window_days=config.booking_window_days,
        actor=staff_orders.Actor.staff(staff.id, staff.display_name),
        request_id=_request_id(request),
    )


@router.get("/reports/daily")
def daily_report(
    request: Request,
    response: Response,
    date_from: str = Query(alias="from"),
    date_to: str = Query(alias="to"),
    staff: StaffContext = Depends(require_staff({"manager"})),
) -> dict[str, Any]:
    del staff
    _cache(response)
    return reports_service.get_daily_report(request.app.state.db, date_from, date_to)

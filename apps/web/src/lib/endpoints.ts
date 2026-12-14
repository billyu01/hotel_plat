import type {
  AvailabilityResponse,
  CheckInInput,
  CheckOutInput,
  DailyReportResponse,
  DashboardData,
  GuestCodeInput,
  GuestCodeResponse,
  LoginInput,
  LoginResponse,
  OrderDetail,
  OrderLookupInput,
  OrderSummary,
  Paginated,
  RateCalendarResponse,
  RoomBoardItem,
  RoomBoardResponse,
  RoomStatus,
  RoomTypeDetail,
  RoomTypeSummary,
  StaffCancelInput,
  StaffUser,
  UpdateRatesInput,
  WalkInInput,
  CancelOrderInput,
  CreateOrderInput,
  NoShowInput,
} from '@hotel/contract';
import { apiFetch } from './api';

export interface AvailabilityParams {
  checkIn: string;
  checkOut: string;
  adultCount: number;
  childCount: number;
  roomCount: number;
}

export interface StaffOrderFilters {
  status?: string;
  keyword?: string;
  checkInFrom?: string;
  checkInTo?: string;
  page: number;
  pageSize: number;
  sort?: string;
}

export interface RateRangeParams {
  from: string;
  to: string;
  roomTypeId?: number;
}

export interface ReportRangeParams {
  from: string;
  to: string;
}

function queryString(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const result = search.toString();
  return result ? `?${result}` : '';
}

export function getRoomTypes(): Promise<{ items: RoomTypeSummary[] }> {
  return apiFetch('/room-types');
}

export function getRoomType(id: number): Promise<RoomTypeDetail> {
  return apiFetch(`/room-types/${id}`);
}

export function getAvailability(params: AvailabilityParams): Promise<AvailabilityResponse> {
  return apiFetch(
    `/availability${queryString({
      checkIn: params.checkIn,
      checkOut: params.checkOut,
      adultCount: params.adultCount,
      childCount: params.childCount,
      roomCount: params.roomCount,
    })}`,
  );
}

/** 预定前发送手机号验证码；演示环境会在响应里返回固定演示码。 */
export function requestGuestCode(phone: string): Promise<GuestCodeResponse> {
  const input: GuestCodeInput = { phone: phone.trim() };
  return apiFetch('/auth/guest/code', { method: 'POST', json: input });
}

export function createOrder(
  input: CreateOrderInput,
  idempotencyKey: string,
): Promise<{ order: OrderDetail }> {
  const body: Record<string, unknown> = { ...input };
  delete body['idempotencyKey'];
  return apiFetch('/orders', { method: 'POST', json: body, idempotencyKey });
}

export function lookupOrder(input: OrderLookupInput): Promise<{ order: OrderDetail }> {
  return apiFetch('/orders/lookup', { method: 'POST', json: input });
}

export function cancelGuestOrder(
  orderNo: string,
  input: CancelOrderInput,
): Promise<{ order: OrderDetail }> {
  return apiFetch(`/orders/${encodeURIComponent(orderNo)}/cancel`, {
    method: 'POST',
    json: input,
  });
}

export function login(input: LoginInput): Promise<LoginResponse> {
  return apiFetch('/auth/login', { method: 'POST', json: input });
}

export function logout(): Promise<void> {
  return apiFetch('/auth/logout', { method: 'POST' });
}

export function getMe(): Promise<{ user: StaffUser }> {
  return apiFetch('/auth/me');
}

export function getDashboard(): Promise<DashboardData> {
  return apiFetch('/staff/dashboard');
}

export function getStaffOrders(filters: StaffOrderFilters): Promise<Paginated<OrderSummary>> {
  return apiFetch(
    `/staff/orders${queryString({
      status: filters.status && filters.status !== 'all' ? filters.status : undefined,
      keyword: filters.keyword?.trim() || undefined,
      checkInFrom: filters.checkInFrom || undefined,
      checkInTo: filters.checkInTo || undefined,
      page: filters.page,
      pageSize: filters.pageSize,
      sort: filters.sort,
    })}`,
  );
}

export async function getStaffOrder(orderNo: string): Promise<OrderDetail> {
  // 后端实际返回 { order }，契约写的是直接返回 OrderDetail；这里兼容两种形态。
  const data = await apiFetch<OrderDetail | { order: OrderDetail }>(
    `/staff/orders/${encodeURIComponent(orderNo)}`,
  );
  return 'order' in data ? data.order : data;
}

export function checkIn(
  orderNo: string,
  input: CheckInInput,
): Promise<{ order: OrderDetail }> {
  return apiFetch(`/staff/orders/${encodeURIComponent(orderNo)}/check-in`, {
    method: 'POST',
    json: input,
  });
}

export function checkOut(
  orderNo: string,
  input: CheckOutInput,
): Promise<{ order: OrderDetail }> {
  return apiFetch(`/staff/orders/${encodeURIComponent(orderNo)}/check-out`, {
    method: 'POST',
    json: input,
  });
}

export function markNoShow(
  orderNo: string,
  input: NoShowInput,
): Promise<{ order: OrderDetail }> {
  return apiFetch(`/staff/orders/${encodeURIComponent(orderNo)}/no-show`, {
    method: 'POST',
    json: input,
  });
}

export function cancelStaffOrder(
  orderNo: string,
  input: StaffCancelInput,
): Promise<{ order: OrderDetail }> {
  return apiFetch(`/staff/orders/${encodeURIComponent(orderNo)}/cancel`, {
    method: 'POST',
    json: input,
  });
}

export function createWalkIn(input: WalkInInput): Promise<{ order: OrderDetail }> {
  return apiFetch('/staff/walk-in', { method: 'POST', json: input });
}

export function getRoomBoard(): Promise<RoomBoardResponse> {
  return apiFetch('/staff/rooms');
}

export function updateRoomStatus(
  roomId: number,
  status: Extract<RoomStatus, 'available' | 'cleaning' | 'maintenance'>,
  note?: string,
): Promise<RoomBoardItem> {
  return apiFetch(`/staff/rooms/${roomId}/status`, {
    method: 'PATCH',
    json: { status, note: note?.trim() || undefined },
  });
}

export function getRates(params: RateRangeParams): Promise<RateCalendarResponse> {
  return apiFetch(
    `/staff/rates${queryString({
      from: params.from,
      to: params.to,
      roomTypeId: params.roomTypeId,
    })}`,
  );
}

export function updateRates(input: UpdateRatesInput): Promise<{ updated: number }> {
  return apiFetch('/staff/rates', { method: 'PUT', json: input });
}

export function getDailyReport(params: ReportRangeParams): Promise<DailyReportResponse> {
  return apiFetch(
    `/staff/reports/daily${queryString({ from: params.from, to: params.to })}`,
  );
}

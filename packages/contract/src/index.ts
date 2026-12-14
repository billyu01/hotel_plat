/**
 * 屿居酒店管理系统 · 前后端共享类型契约
 * 仅包含类型与常量，不产生运行时依赖；后端用 `import type` 引入。
 * 任何字段变更必须先改本文件与 docs/03-design/API-CONTRACT.md，再同步两端。
 */

export type StaffRole = 'front_desk' | 'manager';

export type OrderStatus = 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'no_show';

export type OrderSource = 'web' | 'walk_in' | 'phone';

export type RoomStatus = 'available' | 'occupied' | 'cleaning' | 'maintenance';

export type PaymentKind = 'deposit' | 'final';

export type PaymentMethod = 'cash' | 'card' | 'wechat' | 'alipay';

export type IdType = 'id_card' | 'passport' | 'other';

export type OrderEventType =
  | 'order_created'
  | 'order_cancelled'
  | 'checked_in'
  | 'checked_out'
  | 'no_show'
  | 'room_assigned'
  | 'payment_recorded'
  | 'note';

export type AvailabilityUnavailableReason =
  | 'SOLD_OUT'
  | 'STOP_SELL'
  | 'CAPACITY_EXCEEDED'
  | 'DATE_OUT_OF_RANGE';

export interface StaffUser {
  id: number;
  username: string;
  displayName: string;
  role: StaffRole;
}

export interface RoomTypeImage {
  src: string;
  alt: string;
}

export interface RoomTypeSummary {
  id: number;
  code: string;
  name: string;
  englishName: string;
  tagline: string;
  capacityAdults: number;
  capacityChildren: number;
  bedType: string;
  sizeSqm: number;
  basePriceCents: number;
  images: RoomTypeImage[];
  amenities: string[];
  roomCount: number;
}

export interface RoomTypeDetail extends RoomTypeSummary {
  description: string;
}

export interface NightlyRate {
  date: string;
  priceCents: number;
}

export interface AvailabilityItem {
  roomType: RoomTypeDetail;
  available: boolean;
  availableRooms: number;
  reason: AvailabilityUnavailableReason | null;
  nightlyRates: NightlyRate[];
  totalCents: number;
}

export interface AvailabilityResponse {
  checkIn: string;
  checkOut: string;
  nights: number;
  roomCount: number;
  adultCount: number;
  childCount: number;
  currency: 'CNY';
  items: AvailabilityItem[];
}

export interface CreateOrderInput {
  roomTypeId: number;
  checkIn: string;
  checkOut: string;
  roomCount: number;
  adultCount: number;
  childCount: number;
  guestName: string;
  phone: string;
  verificationCode?: string;
  email?: string;
  specialRequests?: string;
  arrivalTime?: string;
  idempotencyKey?: string;
}

export interface GuestCodeInput {
  phone: string;
}

export interface GuestCodeResponse {
  expiresInSec: number;
  demoCode: string | null;
}

export interface GuestUser {
  phone: string;
  phoneMasked: string;
}

export interface GuestLoginInput {
  phone: string;
  verificationCode: string;
}

export interface GuestLoginResponse {
  user: GuestUser;
}

export interface GuestOrderAdjustInput {
  checkIn?: string;
  checkOut?: string;
  roomCount?: number;
}

export interface OrderLookupInput {
  orderNo: string;
  phone: string;
}

export interface CancelOrderInput {
  phone?: string;
  reason?: string;
}

export interface OrderRoomRef {
  id: number;
  roomNo: string;
  floor: number;
  roomTypeId: number;
}

export interface PaymentRecord {
  id: number;
  kind: PaymentKind;
  amountCents: number;
  method: PaymentMethod;
  note: string | null;
  createdAt: string;
  createdByName: string | null;
}

export interface OrderTimelineItem {
  type: OrderEventType;
  label: string;
  at: string;
  actorName: string | null;
  note: string | null;
}

export interface OrderSummary {
  orderNo: string;
  status: OrderStatus;
  source: OrderSource;
  guestName: string;
  phoneMasked: string;
  roomTypeId: number;
  roomTypeName: string;
  roomTypeEnglishName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  roomCount: number;
  adultCount: number;
  childCount: number;
  totalCents: number;
  createdAt: string;
  checkedInAt: string | null;
  checkedOutAt: string | null;
}

export interface OrderDetail extends OrderSummary {
  phone: string | null;
  email: string | null;
  nightlyRates: NightlyRate[];
  specialRequests: string | null;
  arrivalTime: string | null;
  assignedRooms: OrderRoomRef[];
  payments: PaymentRecord[];
  timeline: OrderTimelineItem[];
  canCancel: boolean;
  cancellationPolicy: string;
  idType: IdType | null;
  idNoMasked: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  noShowAt: string | null;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface LoginInput {
  username: string;
  password: string;
}

export interface LoginResponse {
  user: StaffUser;
}

export interface CheckInInput {
  roomIds: number[];
  idType: IdType;
  idNo: string;
  depositAmountCents: number;
  depositMethod: PaymentMethod;
  note?: string;
}

export interface CheckOutInput {
  finalPaymentAmountCents: number;
  finalPaymentMethod: PaymentMethod;
  note?: string;
}

export interface StaffCancelInput {
  reason: string;
}

export interface NoShowInput {
  note?: string;
}

export interface WalkInInput {
  roomTypeId: number;
  checkIn: string;
  checkOut: string;
  roomCount: number;
  adultCount: number;
  childCount: number;
  guestName: string;
  phone: string;
  idType: IdType;
  idNo: string;
  depositAmountCents: number;
  depositMethod: PaymentMethod;
  specialRequests?: string;
  arrivalTime?: string;
}

export interface DashboardOrderRef {
  orderNo: string;
  guestName: string;
  roomTypeName: string;
  checkIn: string;
  checkOut: string;
  roomCount: number;
  status: OrderStatus;
  phoneMasked: string;
}

export interface DashboardTrendPoint {
  date: string;
  occupancyRate: number;
  revenueCents: number;
}

export interface DashboardData {
  date: string;
  arrivals: { expected: number; checkedIn: number; list: DashboardOrderRef[] };
  departures: { expected: number; checkedOut: number; list: DashboardOrderRef[] };
  inHouse: { roomCount: number; guestCount: number; list: DashboardOrderRef[] };
  occupancy: { occupiedRooms: number; sellableRooms: number; rate: number };
  revenueTodayCents: number;
  bookingsToday: number;
  cancellationsToday: number;
  noShowsToday: number;
  roomStatus: Record<RoomStatus, number>;
  trend: DashboardTrendPoint[];
}

export interface RoomBoardItem {
  id: number;
  roomNo: string;
  floor: number;
  status: RoomStatus;
  roomTypeId: number;
  roomTypeName: string;
  note: string | null;
  currentOrder: {
    orderNo: string;
    guestName: string;
    checkIn: string;
    checkOut: string;
  } | null;
}

export interface RoomBoardResponse {
  summary: Record<RoomStatus, number> & { total: number };
  items: RoomBoardItem[];
}

export interface RateCell {
  roomTypeId: number;
  date: string;
  priceCents: number;
  stopSell: boolean;
  isWeekend: boolean;
  isCustomized: boolean;
}

export interface RateCalendarResponse {
  from: string;
  to: string;
  items: RateCell[];
}

export interface UpdateRatesInput {
  roomTypeId: number;
  from: string;
  to: string;
  priceCents?: number;
  stopSell?: boolean;
}

export interface DailyReportDay {
  date: string;
  roomsSold: number;
  roomRevenueCents: number;
  sellableRooms: number;
  occupancyRate: number;
  arrivals: number;
  departures: number;
  cancellations: number;
  noShows: number;
}

export interface DailyReportResponse {
  from: string;
  to: string;
  days: DailyReportDay[];
  totals: {
    roomsSold: number;
    roomRevenueCents: number;
    sellableRooms: number;
    occupancyRate: number;
    arrivals: number;
    departures: number;
    cancellations: number;
    noShows: number;
  };
}

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
  requestId: string;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  db: 'ok' | 'error';
  uptimeSec: number;
  version: string;
  time: string;
}

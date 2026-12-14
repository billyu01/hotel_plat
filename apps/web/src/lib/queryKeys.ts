import type {
  AvailabilityParams,
  GuestOrderFilters,
  RateRangeParams,
  ReportRangeParams,
  StaffOrderFilters,
} from './endpoints';

/** TanStack Query key 规范与 API-CONTRACT 第 8 节一致。 */
export const queryKeys = {
  auth: ['auth', 'me'] as const,
  guestAuth: ['auth', 'guest'] as const,
  guestOrders: (filters: GuestOrderFilters) => ['guest-orders', filters] as const,
  guestOrder: (orderNo: string) => ['guest-order', orderNo] as const,
  roomTypes: ['room-types'] as const,
  roomType: (id: number) => ['room-type', id] as const,
  availability: (params: AvailabilityParams) => ['availability', params] as const,
  order: (orderNo: string) => ['order', orderNo] as const,
  staffOrders: (filters: StaffOrderFilters) => ['orders', filters] as const,
  dashboard: ['dashboard'] as const,
  rooms: ['rooms'] as const,
  rates: (range: RateRangeParams) => ['rates', range] as const,
  reports: (range: ReportRangeParams) => ['reports', range] as const,
};

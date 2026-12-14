import type {
  IdType,
  OrderEventType,
  OrderSource,
  OrderStatus,
  PaymentKind,
  PaymentMethod,
  RoomStatus,
  StaffRole,
  AvailabilityUnavailableReason,
} from '@hotel/contract';

export interface StatusMeta {
  label: string;
  tone: string;
  dot: string;
  description?: string;
}

export const ORDER_STATUS_META: Record<OrderStatus, StatusMeta> = {
  confirmed: {
    label: '待入住',
    tone: 'border-forest/35 bg-forest/[0.06] text-forest',
    dot: 'bg-forest',
    description: '已确认，等待客人到店',
  },
  checked_in: {
    label: '在住',
    tone: 'border-brass/50 bg-brass/15 text-brass-text',
    dot: 'bg-brass',
    description: '客人已办理入住',
  },
  checked_out: {
    label: '已退房',
    tone: 'border-moss/30 bg-moss/10 text-moss',
    dot: 'bg-moss',
    description: '已完成结算并退房',
  },
  cancelled: {
    label: '已取消',
    tone: 'border-muted/35 bg-muted/10 text-muted',
    dot: 'bg-muted',
    description: '订单已取消，库存已释放',
  },
  no_show: {
    label: '未到店',
    tone: 'border-clay/40 bg-clay/10 text-danger',
    dot: 'bg-clay',
    description: '客人未到店，库存已释放',
  },
};

export const ROOM_STATUS_META: Record<RoomStatus, StatusMeta> = {
  available: {
    label: '可用',
    tone: 'border-success/35 bg-success/10 text-success',
    dot: 'bg-success',
    description: '可售卖、可分配',
  },
  occupied: {
    label: '占用',
    tone: 'border-brass/50 bg-brass/15 text-brass-text',
    dot: 'bg-brass',
    description: '有在住订单，需先退房',
  },
  cleaning: {
    label: '待清洁',
    tone: 'border-bluegray/35 bg-bluegray/10 text-bluegray-text',
    dot: 'bg-bluegray',
    description: '刚退房，等待清洁',
  },
  maintenance: {
    label: '维修',
    tone: 'border-clay/45 bg-clay/10 text-danger',
    dot: 'bg-clay',
    description: '维修中，不计入可售',
  },
};

export const UNAVAILABLE_REASON_LABEL: Record<AvailabilityUnavailableReason, string> = {
  SOLD_OUT: '已满房',
  STOP_SELL: '暂未开放',
  CAPACITY_EXCEEDED: '人数超出',
  DATE_OUT_OF_RANGE: '日期不可选',
};

export const SOURCE_LABEL: Record<OrderSource, string> = {
  web: '官网预定',
  walk_in: '散客入住',
  phone: '电话预定',
};

export const PAYMENT_KIND_LABEL: Record<PaymentKind, string> = {
  deposit: '押金',
  final: '尾款',
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: '现金',
  card: '银行卡',
  wechat: '微信',
  alipay: '支付宝',
};

export const ID_TYPE_LABEL: Record<IdType, string> = {
  id_card: '身份证',
  passport: '护照',
  other: '其他证件',
};

export const ROLE_LABEL: Record<StaffRole, string> = {
  front_desk: '前台接待',
  manager: '店长',
};

export const EVENT_LABEL: Record<OrderEventType, string> = {
  order_created: '预定已提交',
  order_cancelled: '订单已取消',
  checked_in: '办理入住',
  checked_out: '办理退房',
  no_show: '登记未到店',
  room_assigned: '分配房间',
  payment_recorded: '记录支付',
  note: '备注',
};

export function orderStatusMeta(status: OrderStatus): StatusMeta {
  return ORDER_STATUS_META[status];
}

export function roomStatusMeta(status: RoomStatus): StatusMeta {
  return ROOM_STATUS_META[status];
}

/** 房间状态的简称，用于房态方块。 */
export function roomStatusShort(status: RoomStatus): string {
  switch (status) {
    case 'available':
      return '可用';
    case 'occupied':
      return '占用';
    case 'cleaning':
      return '待清';
    case 'maintenance':
      return '维修';
  }
}

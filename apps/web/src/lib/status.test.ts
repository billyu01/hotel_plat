import { describe, expect, it } from 'vitest';
import {
  EVENT_LABEL,
  ORDER_STATUS_META,
  ROOM_STATUS_META,
  UNAVAILABLE_REASON_LABEL,
  orderStatusMeta,
} from './status';

describe('status 映射', () => {
  it('订单状态中文标签与规范一致', () => {
    expect(ORDER_STATUS_META.confirmed.label).toBe('待入住');
    expect(ORDER_STATUS_META.checked_in.label).toBe('在住');
    expect(ORDER_STATUS_META.checked_out.label).toBe('已退房');
    expect(ORDER_STATUS_META.cancelled.label).toBe('已取消');
    expect(ORDER_STATUS_META.no_show.label).toBe('未到店');
  });

  it('房间状态中文标签与规范一致', () => {
    expect(ROOM_STATUS_META.available.label).toBe('可用');
    expect(ROOM_STATUS_META.occupied.label).toBe('占用');
    expect(ROOM_STATUS_META.cleaning.label).toBe('待清洁');
    expect(ROOM_STATUS_META.maintenance.label).toBe('维修');
  });

  it('不可订原因文案稳定', () => {
    expect(UNAVAILABLE_REASON_LABEL.SOLD_OUT).toBe('已满房');
    expect(UNAVAILABLE_REASON_LABEL.STOP_SELL).toBe('暂未开放');
    expect(UNAVAILABLE_REASON_LABEL.CAPACITY_EXCEEDED).toBe('人数超出');
  });

  it('时间线事件标签兼容 order_created / order_cancelled', () => {
    expect(EVENT_LABEL.order_created).toBe('预定已提交');
    expect(EVENT_LABEL.order_cancelled).toBe('订单已取消');
  });

  it('orderStatusMeta 返回稳定对象', () => {
    expect(orderStatusMeta('checked_in').label).toBe('在住');
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  adjustGuestOrder,
  cancelGuestOrder,
  createOrder,
  getGuestMe,
  getGuestOrders,
  guestLogin,
  guestLogout,
  requestGuestCode,
} from './endpoints';

type FetchMock = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('预订相关接口封装', () => {
  beforeEach(() => {
    // api.ts 用 window.setTimeout 控制超时；测试环境补上浏览器全局对象。
    vi.stubGlobal('window', globalThis);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('requestGuestCode 向 /auth/guest/code 提交手机号', async () => {
    const fetchMock = vi.fn<FetchMock>();
    fetchMock.mockResolvedValue(jsonResponse({ expiresInSec: 300, demoCode: '123456' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await requestGuestCode(' 13800138000 ');

    expect(result).toEqual({ expiresInSec: 300, demoCode: '123456' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0];
    expect(call?.[0]).toBe('/api/auth/guest/code');
    expect(call?.[1]?.method).toBe('POST');
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ phone: '13800138000' });
  });

  it('正式短信通道返回 demoCode 为 null 时原样透传', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ expiresInSec: 180, demoCode: null })),
    );

    await expect(requestGuestCode('13800138000')).resolves.toEqual({
      expiresInSec: 180,
      demoCode: null,
    });
  });

  it('createOrder 不再提交每单验证码', async () => {
    const fetchMock = vi.fn<FetchMock>();
    fetchMock.mockResolvedValue(jsonResponse({ order: { orderNo: 'YJ20261214000001' } }));
    vi.stubGlobal('fetch', fetchMock);

    await createOrder(
      {
        roomTypeId: 1,
        checkIn: '2026-12-18',
        checkOut: '2026-12-20',
        roomCount: 1,
        adultCount: 2,
        childCount: 0,
        guestName: '林晚',
        phone: '13800138000',
      },
      'idem-test',
    );

    const call = fetchMock.mock.calls[0];
    const body = JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
    expect(call?.[0]).toBe('/api/orders');
    expect(body['phone']).toBe('13800138000');
    expect(body).not.toHaveProperty('verificationCode');
    expect(body).not.toHaveProperty('idempotencyKey');
  });
});

describe('宾客登录与订单接口封装', () => {
  beforeEach(() => {
    vi.stubGlobal('window', globalThis);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('guestLogin 提交手机号与验证码', async () => {
    const fetchMock = vi.fn<FetchMock>();
    fetchMock.mockResolvedValue(
      jsonResponse({ user: { phone: '13800138000', phoneMasked: '138****8000' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await guestLogin({ phone: '13800138000', verificationCode: '123456' });
    expect(result.user.phoneMasked).toBe('138****8000');
    const call = fetchMock.mock.calls[0];
    expect(call?.[0]).toBe('/api/auth/guest/login');
    expect(call?.[1]?.method).toBe('POST');
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      phone: '13800138000',
      verificationCode: '123456',
    });
  });

  it('getGuestMe 遇到 401 返回 null', async () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      dispatchEvent,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(
          { error: { code: 'UNAUTHORIZED', message: '请先登录' }, requestId: 'req-test' },
          401,
        ),
      ),
    );

    await expect(getGuestMe()).resolves.toBeNull();
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
  });

  it('getGuestOrders 传递状态与分页', async () => {
    const fetchMock = vi.fn<FetchMock>();
    fetchMock.mockResolvedValue(
      jsonResponse({ items: [], page: 2, pageSize: 6, total: 7, totalPages: 2 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await getGuestOrders({ status: 'confirmed', page: 2, pageSize: 6 });
    expect(result.total).toBe(7);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/guest/orders?status=confirmed&page=2&pageSize=6',
    );
  });

  it('adjustGuestOrder 用 PATCH 提交改期并解包订单', async () => {
    const fetchMock = vi.fn<FetchMock>();
    fetchMock.mockResolvedValue(jsonResponse({ order: { orderNo: 'YJ20261214000001' } }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await adjustGuestOrder('YJ20261214000001', {
      checkIn: '2026-12-21',
      checkOut: '2026-12-23',
      roomCount: 2,
    });
    expect(result.orderNo).toBe('YJ20261214000001');
    const call = fetchMock.mock.calls[0];
    expect(call?.[0]).toBe('/api/guest/orders/YJ20261214000001');
    expect(call?.[1]?.method).toBe('PATCH');
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      checkIn: '2026-12-21',
      checkOut: '2026-12-23',
      roomCount: 2,
    });
  });

  it('cancelGuestOrder 与 guestLogout 使用当前会话', async () => {
    const fetchMock = vi.fn<FetchMock>();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ order: { orderNo: 'YJ20261214000001', status: 'cancelled' } }),
    );
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      cancelGuestOrder('YJ20261214000001', '行程变更'),
    ).resolves.toMatchObject({ status: 'cancelled' });
    await expect(guestLogout()).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/guest/orders/YJ20261214000001/cancel');
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      reason: '行程变更',
    });
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/auth/guest/logout');
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST');
  });
});

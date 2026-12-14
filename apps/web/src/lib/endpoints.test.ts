import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createOrder, requestGuestCode } from './endpoints';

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

  it('createOrder 的请求体包含 verificationCode', async () => {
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
        verificationCode: '123456',
      },
      'idem-test',
    );

    const call = fetchMock.mock.calls[0];
    const body = JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
    expect(call?.[0]).toBe('/api/orders');
    expect(body['phone']).toBe('13800138000');
    expect(body['verificationCode']).toBe('123456');
    expect(body).not.toHaveProperty('idempotencyKey');
  });
});

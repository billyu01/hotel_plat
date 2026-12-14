import type {
  ApiErrorBody,
  ApiErrorDetail,
} from '@hotel/contract';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ApiErrorDetail[];
  readonly requestId: string;
  readonly retryAfterSec: number | null;

  constructor(options: {
    status: number;
    code: string;
    message: string;
    details?: ApiErrorDetail[];
    requestId?: string;
    retryAfterSec?: number | null;
  }) {
    super(options.message);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details ?? [];
    this.requestId = options.requestId ?? '';
    this.retryAfterSec = options.retryAfterSec ?? null;
  }
}

export interface ApiFetchOptions extends Omit<RequestInit, 'body'> {
  json?: unknown;
  /** 创建订单使用，24 小时内同键返回同一订单。 */
  idempotencyKey?: string;
  timeoutMs?: number;
}

export const UNAUTHORIZED_EVENT = 'yuju:unauthorized';

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function parseErrorBody(body: unknown): ApiErrorBody | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  const error = record['error'];
  if (!error || typeof error !== 'object') return null;
  const errorRecord = error as Record<string, unknown>;
  if (typeof errorRecord['code'] !== 'string' || typeof errorRecord['message'] !== 'string') {
    return null;
  }
  const details = Array.isArray(errorRecord['details'])
    ? (errorRecord['details'] as ApiErrorDetail[]).filter(
        (item) => item && typeof item.field === 'string' && typeof item.message === 'string',
      )
    : [];
  return {
    error: {
      code: errorRecord['code'],
      message: errorRecord['message'],
      details,
    },
    requestId: typeof record['requestId'] === 'string' ? record['requestId'] : '',
  };
}

/**
 * 全站唯一的请求入口：统一 JSON、Cookie、错误结构、请求 ID 与 401 处理。
 * 不读取任何本地令牌；员工会话由 HttpOnly Cookie 承担。
 */
export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const {
    json,
    idempotencyKey,
    timeoutMs = 15_000,
    headers: rawHeaders,
    ...rest
  } = options;

  const headers = new Headers(rawHeaders);
  headers.set('Accept', 'application/json');
  headers.set('X-Request-Id', createRequestId());
  if (json !== undefined) headers.set('Content-Type', 'application/json; charset=utf-8');
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...rest,
      headers,
      credentials: 'include',
      signal: controller.signal,
      body: json === undefined ? undefined : JSON.stringify(json),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError({
        status: 0,
        code: 'TIMEOUT',
        message: '请求超时，请稍后重试',
      });
    }
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: '网络连接中断，请检查网络后重试',
    });
  } finally {
    window.clearTimeout(timeout);
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const retryAfterRaw = response.headers.get('Retry-After');
    const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : null;
    const body = parseErrorBody(parsed);
    const apiError = new ApiError({
      status: response.status,
      code: body?.error.code ?? `HTTP_${response.status}`,
      message: body?.error.message ?? '服务暂时不可用，请稍后重试',
      details: body?.error.details,
      requestId: body?.requestId ?? response.headers.get('X-Request-Id') ?? '',
      retryAfterSec: Number.isFinite(retryAfterSec) ? retryAfterSec : null,
    });
    if (response.status === 401 && !path.startsWith('/auth/login')) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: apiError }));
    }
    throw apiError;
  }

  if (response.status === 204) return undefined as T;
  return parsed as T;
}

/** 把服务端 details 映射到表单字段；未命中的条目放进表单级错误。 */
export function mapServerDetails(details: ApiErrorDetail[]): {
  fields: Record<string, string>;
  form: string[];
} {
  const fields: Record<string, string> = {};
  const form: string[] = [];
  for (const detail of details) {
    if (detail.field && detail.field !== 'form') {
      fields[detail.field] = detail.message;
    } else {
      form.push(detail.message);
    }
  }
  return { fields, form };
}

/** 面向用户的错误文案：业务错误优先用服务端 message，系统错误给稳定兜底。 */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'UNAUTHORIZED') return '登录已过期，请重新登录';
    if (error.code === 'FORBIDDEN') return '当前账号没有访问该功能的权限';
    if (error.status >= 500) return '服务暂时不可用，请稍后重试';
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return '发生未知错误，请稍后重试';
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

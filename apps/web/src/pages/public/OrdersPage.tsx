import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CalendarX2,
  ClipboardList,
  CreditCard,
  Search,
  Users,
} from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { OrderDetail } from '@hotel/contract';
import { cancelGuestOrder, lookupOrder } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import { formatDateCN, formatDateTime, nightsBetween } from '../../lib/dates';
import { formatMoney } from '../../lib/format';
import { orderLookupSchema, zodFieldErrors, type FieldErrors } from '../../lib/validation';
import { ApiError, errorMessage } from '../../lib/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { OrderStatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { TextField, TextareaField } from '../../components/ui/Field';
import { CopyButton } from '../../components/ui/Controls';
import { PriceBreakdown } from '../../components/ui/Display';
import { ConfirmDialog } from '../../components/ui/Overlay';
import { EmptyState, InlineNotice, Skeleton } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import {
  EVENT_LABEL,
  PAYMENT_KIND_LABEL,
  PAYMENT_METHOD_LABEL,
} from '../../lib/status';

const UNIFIED_LOOKUP_ERROR = '订单号或手机号不匹配，请检查后重试';

export function OrdersPage() {
  usePageMeta(
    '查询我的预定 · 屿居 YUJU HOTEL',
    '用订单号和手机号查询屿居的预定，查看状态、金额与时间线；入住日前可自助取消。',
  );
  const [searchParams] = useSearchParams();
  const initialOrderNo = searchParams.get('orderNo') ?? '';
  const [orderNo, setOrderNo] = useState(initialOrderNo);
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [verifiedPhone, setVerifiedPhone] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [lookupRequestId, setLookupRequestId] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const resultRef = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (order) {
      resultRef.current?.scrollIntoView({ block: 'start' });
    }
  }, [order]);

  const lookup = useMutation({
    mutationFn: lookupOrder,
    onSuccess: (data) => {
      setOrder(data.order);
      setVerifiedPhone(phone.trim());
      setLookupError('');
      setLookupRequestId('');
      queryClient.setQueryData(queryKeys.order(data.order.orderNo), data.order);
    },
    onError: (error) => {
      setOrder(null);
      if (error instanceof ApiError) {
        setLookupRequestId(error.requestId);
        if (error.status === 404 || error.code === 'ORDER_NOT_FOUND') {
          setLookupError(UNIFIED_LOOKUP_ERROR);
        } else if (error.status === 429) {
          setLookupError(
            error.retryAfterSec
              ? `查询过于频繁，请 ${error.retryAfterSec} 秒后再试`
              : '查询过于频繁，请稍后再试',
          );
        } else if (error.status === 0) {
          setLookupError(errorMessage(error));
        } else {
          setLookupError(errorMessage(error));
        }
      } else {
        setLookupError(errorMessage(error));
      }
    },
  });

  const cancel = useMutation({
    mutationFn: () =>
      cancelGuestOrder(order?.orderNo ?? '', {
        phone: verifiedPhone || phone.trim(),
        ...(cancelReason.trim() ? { reason: cancelReason.trim() } : {}),
      }),
    onSuccess: (data) => {
      setOrder(data.order);
      setCancelOpen(false);
      setCancelReason('');
      setCancelError('');
      queryClient.setQueryData(queryKeys.order(data.order.orderNo), data.order);
      toast.success('订单已取消', `${data.order.orderNo} · 库存已释放`);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        setCancelError(error.message || '当前状态无法取消，请联系前台');
      } else if (error instanceof ApiError && error.status === 404) {
        setCancelError(UNIFIED_LOOKUP_ERROR);
      } else {
        setCancelError(errorMessage(error));
      }
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const parsed = orderLookupSchema.safeParse({ orderNo, phone });
    if (!parsed.success) {
      const nextErrors = zodFieldErrors(parsed.error);
      setErrors(nextErrors);
      const firstKey = Object.keys(nextErrors)[0];
      if (firstKey) document.getElementById(firstKey)?.focus();
      return;
    }
    setErrors({});
    setLookupError('');
    setOrder(null);
    lookup.mutate({ orderNo: orderNo.trim(), phone: phone.trim() });
  };

  return (
    <div className="container-editorial max-w-3xl py-10 md:py-16">
      <div className="text-center">
        <p className="label-caps text-brass-text">My Reservation</p>
        <h1 className="mt-3 text-[36px] leading-tight text-ink md:text-[46px]">查询我的预定</h1>
        <p className="mx-auto mt-4 max-w-xl text-[14px] leading-7 text-moss">
          输入预定时的订单号与手机号。可以查看状态、金额与时间线；入住日前可自助取消。
        </p>
      </div>

      <form
        onSubmit={submit}
        noValidate
        data-testid="order-lookup-form"
        className="mt-8 border border-line bg-paper p-5 md:p-7"
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            id="orderNo"
            label="订单号"
            required
            autoComplete="off"
            placeholder="YJ20261214000001"
            value={orderNo}
            onChange={(event) => {
              setOrderNo(event.target.value.toUpperCase());
              setOrder(null);
              setErrors((current) => ({ ...current, orderNo: '' }));
            }}
            error={errors['orderNo']}
            hint="以 YJ 开头，共 16 位"
            className="font-mono tracking-[0.04em]"
          />
          <TextField
            id="phone"
            label="手机号"
            required
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="预定时的 11 位手机号"
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
              setOrder(null);
              setErrors((current) => ({ ...current, phone: '' }));
            }}
            error={errors['phone']}
          />
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] leading-5 text-subtle">
            为保护隐私，订单号与手机号必须同时匹配。
          </p>
          <Button
            type="submit"
            loading={lookup.isPending}
            loadingText="查询中…"
            icon={<Search className="h-4 w-4" />}
          >
            查询订单
          </Button>
        </div>
      </form>

      {lookupError ? (
        <div className="mt-5">
          <InlineNotice tone="danger">
            <p className="font-medium">{lookupError}</p>
            {lookupRequestId ? (
              <p className="mt-1 font-mono text-[10px] opacity-70">请求 ID：{lookupRequestId}</p>
            ) : null}
          </InlineNotice>
        </div>
      ) : null}

      {lookup.isPending ? (
        <div className="mt-6 border border-line bg-paper p-6" role="status" aria-live="polite">
          <span className="sr-only">正在查询订单</span>
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-4 h-8 w-64" />
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
          <Skeleton className="mt-6 h-32" />
        </div>
      ) : null}

      {order ? (
        <div ref={resultRef} className="mt-6 scroll-mt-24">
          <section className="border border-line bg-paper" aria-labelledby="order-result-title">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line p-5 md:p-6">
              <div>
                <p className="text-[11px] tracking-[0.1em] text-subtle">订单</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <h2
                    id="order-result-title"
                    className="font-mono text-[20px] tracking-[0.04em] text-ink md:text-[22px]"
                  >
                    {order.orderNo}
                  </h2>
                  <CopyButton value={order.orderNo} label="复制" />
                </div>
                <p className="mt-1 text-[11px] text-subtle">
                  创建于 {formatDateTime(order.createdAt)}
                </p>
              </div>
              <OrderStatusBadge status={order.status} />
            </div>

            <div className="grid gap-6 p-5 md:grid-cols-2 md:p-6">
              <dl className="space-y-3 text-[13px]">
                <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                  <dt className="text-subtle">房型</dt>
                  <dd className="text-right text-ink">
                    {order.roomTypeName}
                    <span className="ml-1 text-[11px] text-subtle">{order.roomTypeEnglishName}</span>
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                  <dt className="text-subtle">入住</dt>
                  <dd className="text-right text-ink">{formatDateCN(order.checkIn)}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                  <dt className="text-subtle">离店</dt>
                  <dd className="text-right text-ink">{formatDateCN(order.checkOut)}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                  <dt className="text-subtle">间数 / 晚数</dt>
                  <dd className="text-right text-ink">
                    {order.roomCount} 间 · {order.nights || nightsBetween(order.checkIn, order.checkOut)} 晚
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                  <dt className="text-subtle">入住人</dt>
                  <dd className="text-right text-ink">{order.guestName}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-subtle">手机号</dt>
                  <dd className="text-right text-ink">{order.phoneMasked}</dd>
                </div>
              </dl>

              <div>
                <PriceBreakdown
                  nightlyRates={order.nightlyRates}
                  roomCount={order.roomCount}
                  totalCents={order.totalCents}
                />
              </div>
            </div>

            {order.specialRequests || order.arrivalTime ? (
              <div className="border-t border-line px-5 py-4 text-[12px] leading-6 text-moss md:px-6">
                {order.arrivalTime ? <p>预计到店：{order.arrivalTime}</p> : null}
                {order.specialRequests ? <p>特殊需求：{order.specialRequests}</p> : null}
              </div>
            ) : null}

            {order.payments.length > 0 ? (
              <div className="border-t border-line px-5 py-5 md:px-6">
                <h3 className="flex items-center gap-2 text-[16px] text-ink">
                  <CreditCard aria-hidden="true" className="h-4 w-4 text-brass-text" />
                  支付记录
                </h3>
                <ul className="mt-3 divide-y divide-line/70">
                  {order.payments.map((payment) => (
                    <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[12px]">
                      <span className="text-moss">
                        {PAYMENT_KIND_LABEL[payment.kind]} · {PAYMENT_METHOD_LABEL[payment.method]}
                        {payment.createdByName ? ` · ${payment.createdByName}` : ''}
                      </span>
                      <span className={`tabular ${payment.amountCents < 0 ? 'text-danger' : 'text-ink'}`}>
                        {payment.amountCents < 0 ? '退还 ' : ''}
                        {formatMoney(Math.abs(payment.amountCents))}
                        <span className="ml-2 text-[10px] text-subtle">
                          {formatDateTime(payment.createdAt)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="border-t border-line px-5 py-5 md:px-6">
              <h3 className="flex items-center gap-2 text-[16px] text-ink">
                <CalendarDays aria-hidden="true" className="h-4 w-4 text-brass-text" />
                订单时间线
              </h3>
              {order.timeline.length === 0 ? (
                <p className="mt-3 text-[12px] text-subtle">暂无事件记录。</p>
              ) : (
                <ol className="mt-4 border-l border-line pl-5">
                  {order.timeline.map((event, index) => (
                    <li key={`${event.type}-${event.at}-${index}`} className="relative pb-5 last:pb-0">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-brass ring-4 ring-paper"
                      />
                      <p className="text-[13px] text-ink">{event.label || EVENT_LABEL[event.type]}</p>
                      <p className="mt-0.5 text-[11px] text-subtle">
                        {formatDateTime(event.at)}
                        {event.actorName ? ` · ${event.actorName}` : ''}
                      </p>
                      {event.note ? (
                        <p className="mt-1 text-[12px] leading-6 text-moss">{event.note}</p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="border-t border-line bg-sand/50 px-5 py-4 md:px-6">
              <p className="text-[12px] leading-6 text-moss">
                {order.cancellationPolicy ||
                  '入住日前可在本页自助取消，库存立即释放；入住当天起请联系酒店前台。'}
              </p>
            </div>
          </section>

          {order.canCancel ? (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border border-line bg-paper p-5">
              <div>
                <p className="text-[13px] font-medium text-ink">行程有变？</p>
                <p className="mt-1 text-[12px] leading-6 text-moss">
                  入住日前可以取消，取消后房间立即释放，且不可恢复。
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setCancelError('');
                  setCancelOpen(true);
                }}
                icon={<CalendarX2 className="h-4 w-4" />}
              >
                取消预定
              </Button>
            </div>
          ) : order.status === 'confirmed' ? (
            <p className="mt-4 text-[12px] leading-6 text-subtle">
              入住当天起无法自助取消，请联系酒店前台 0571-8888 6688。
            </p>
          ) : null}
        </div>
      ) : null}

      {!order && !lookup.isPending && !lookupError ? (
        <div className="mt-6">
          <EmptyState
            title="还没有查询结果"
            description={
              <>
                订单号在提交预定后生成，会显示在成功页。忘记订单号可以致电前台，
                报入住人姓名与手机号核对。
              </>
            }
            icon={<ClipboardList className="h-8 w-8" aria-hidden="true" />}
            action={
              <div className="flex flex-wrap items-center justify-center gap-4 text-[12px] text-moss">
                <span className="inline-flex items-center gap-1.5">
                  <Users aria-hidden="true" className="h-3.5 w-3.5 text-brass-text" /> 入住人本人查询
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 text-brass-text" /> 入住日前可取消
                </span>
              </div>
            }
          />
        </div>
      ) : null}

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => {
          if (cancel.isPending) return;
          setCancelOpen(false);
          setCancelError('');
        }}
        onConfirm={() => cancel.mutate()}
        title="确认取消这笔预定？"
        description="取消后不可恢复，房间会立即释放。若已入住，请先在员工后台办理退房。"
        confirmLabel="确认取消"
        cancelLabel="保留预定"
        loading={cancel.isPending}
        error={cancelError}
      >
        {order ? (
          <div className="space-y-3">
            <div className="border border-line bg-sand/50 px-3 py-2 text-[12px] leading-6 text-moss">
              <p>
                订单 <span className="font-mono text-ink">{order.orderNo}</span>
              </p>
              <p>
                {formatDateCN(order.checkIn)} – {formatDateCN(order.checkOut)} · {order.roomCount} 间
              </p>
              <p className="text-danger">取消后不可恢复，房间将立即释放。</p>
            </div>
            <TextareaField
              id="cancelReason"
              label="取消原因（选填）"
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              hint="最多 100 个字符，仅用于酒店记录"
              counter={{ value: cancelReason.length, max: 100 }}
              maxLength={100}
            />
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

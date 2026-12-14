import { useEffect, useMemo, useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  Clock3,
  DoorOpen,
  MapPin,
  XCircle,
  PencilLine,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrderDetail, OrderTimelineItem } from '@hotel/contract';
import {
  adjustGuestOrder,
  cancelGuestOrder,
  getAvailability,
  getGuestOrder,
} from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import { useGuestAuth } from '../../hooks/useGuestAuth';
import { usePageMeta } from '../../hooks/usePageMeta';
import {
  addDaysISO,
  formatDateCN,
  formatDateShort,
  formatDateTime,
  nightsBetween,
  todayISO,
} from '../../lib/dates';
import { formatMoney } from '../../lib/format';
import { ApiError, errorMessage, isUnauthorized } from '../../lib/api';
import { UNAVAILABLE_REASON_LABEL, EVENT_LABEL } from '../../lib/status';
import {
  hasErrors,
  validateGuestAdjust,
  type FieldErrors,
} from '../../lib/validation';
import { OrderStatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { CopyButton, NumberStepper } from '../../components/ui/Controls';
import { PriceBreakdown } from '../../components/ui/Display';
import { TextField } from '../../components/ui/Field';
import { ConfirmDialog } from '../../components/ui/Overlay';
import { ErrorState, InlineNotice, Skeleton } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

function TimelineRow({ event }: { event: OrderTimelineItem }) {
  return (
    <li className="relative pb-5 last:pb-0">
      <span
        aria-hidden="true"
        className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full border border-brass bg-paper"
      />
      <p className="text-[12px] text-ink">{event.label || EVENT_LABEL[event.type]}</p>
      <p className="mt-0.5 text-[10px] text-subtle">
        {formatDateTime(event.at)}
        {event.actorName ? ` · ${event.actorName}` : ''}
      </p>
      {event.note ? <p className="mt-1 text-[11px] leading-5 text-moss">{event.note}</p> : null}
    </li>
  );
}

function AdjustmentPanel({
  order,
  open,
  onClose,
  onAdjusted,
}: {
  order: OrderDetail;
  open: boolean;
  onClose: () => void;
  onAdjusted: (order: OrderDetail) => void;
}) {
  const today = todayISO();
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({
    checkIn: order.checkIn,
    checkOut: order.checkOut,
    roomCount: order.roomCount,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setValues({ checkIn: order.checkIn, checkOut: order.checkOut, roomCount: order.roomCount });
    setErrors({});
    setError('');
  }, [open, order.checkIn, order.roomCount, order.checkOut]);

  const selectDate = (key: 'checkIn' | 'checkOut', value: string): void => {
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    setError('');
    setValues((current) => {
      if (key === 'checkIn' && value >= current.checkOut) {
        return { ...current, checkIn: value, checkOut: addDaysISO(value, 1) };
      }
      if (key === 'checkOut' && value <= current.checkIn) {
        return { ...current, checkOut: addDaysISO(current.checkIn, 1) };
      }
      return { ...current, [key]: value };
    });
  };

  const stayErrors = validateGuestAdjust(values, today);
  const previewParams = {
    checkIn: values.checkIn,
    checkOut: values.checkOut,
    roomCount: values.roomCount,
    adultCount: order.adultCount,
    childCount: order.childCount,
  };
  const previewQuery = useQuery({
    queryKey: queryKeys.availability(previewParams),
    queryFn: () => getAvailability(previewParams),
    enabled: open && !hasErrors(stayErrors),
    staleTime: 10_000,
  });
  const previewItem = previewQuery.data?.items.find((item) => item.roomType.id === order.roomTypeId);

  const patch = useMemo(() => {
    const next: { checkIn?: string; checkOut?: string; roomCount?: number } = {};
    if (values.checkIn !== order.checkIn) next.checkIn = values.checkIn;
    if (values.checkOut !== order.checkOut) next.checkOut = values.checkOut;
    if (values.roomCount !== order.roomCount) next.roomCount = values.roomCount;
    return next;
  }, [order.checkIn, order.checkOut, order.roomCount, values]);
  const hasChanges = Object.keys(patch).length > 0;

  const adjust = useMutation({
    mutationFn: () => adjustGuestOrder(order.orderNo, patch),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.guestOrder(updated.orderNo), updated);
      void queryClient.invalidateQueries({ queryKey: ['guest-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
      toast.success(
        '行程已调整',
        `${formatDateShort(updated.checkIn)} – ${formatDateShort(updated.checkOut)} · ${updated.roomCount} 间 · ${formatMoney(updated.totalCents)}`,
      );
      setError('');
      onAdjusted(updated);
    },
    onError: (mutationError) => {
      if (mutationError instanceof ApiError && mutationError.status === 401) {
        queryClient.setQueryData(queryKeys.guestAuth, null);
        navigate(`/login?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`, {
          replace: true,
        });
        return;
      }
      if (mutationError instanceof ApiError && mutationError.code === 'SOLD_OUT') {
        setError('调整后的日期没有可用房，请换一个日期或减少间数。');
        void previewQuery.refetch();
        return;
      }
      if (mutationError instanceof ApiError && mutationError.code === 'STOP_SELL') {
        setError('调整后的日期暂未开放预订，请换一个日期。');
        return;
      }
      setError(errorMessage(mutationError));
    },
  });

  const confirm = (): void => {
    if (!hasChanges) {
      setError('入住日期、离店日期和间数都没有变化，不需要调整。');
      return;
    }
    const validation = validateGuestAdjust(values, today);
    setErrors(validation);
    if (hasErrors(validation)) return;
    if (previewQuery.isFetching) {
      setError('正在确认新日期的库存与价格，请稍候。');
      return;
    }
    if (previewQuery.isError) {
      setError(errorMessage(previewQuery.error));
      return;
    }
    if (!previewItem) {
      setError('没有找到对应房型的可订信息，请稍后重试。');
      return;
    }
    if (!previewItem.available) {
      setError(
        `${UNAVAILABLE_REASON_LABEL[previewItem.reason ?? 'SOLD_OUT']}，请调整日期或间数。`,
      );
      return;
    }
    setError('');
    adjust.mutate();
  };

  const difference = previewItem ? previewItem.totalCents - order.totalCents : 0;

  return (
    <ConfirmDialog
      open={open}
      onClose={() => {
        if (adjust.isPending) return;
        onClose();
      }}
      onConfirm={confirm}
      title="调整行程"
      description="只调整入住日期、离店日期和间数；人数沿用原订单。调整后会按最新价格重算房费。"
      confirmLabel="确认调整"
      cancelLabel="先不改"
      tone="primary"
      loading={adjust.isPending}
      error={error}
      testId="guest-adjust-dialog"
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            id="adjustCheckIn"
            label="入住日期"
            type="date"
            required
            min={today}
            max={addDaysISO(today, 365)}
            value={values.checkIn}
            onChange={(event) => selectDate('checkIn', event.target.value)}
            error={errors['checkIn']}
          />
          <TextField
            id="adjustCheckOut"
            label="离店日期"
            type="date"
            required
            min={addDaysISO(values.checkIn, 1)}
            max={addDaysISO(today, 365)}
            value={values.checkOut}
            onChange={(event) => selectDate('checkOut', event.target.value)}
            error={errors['checkOut']}
          />
        </div>
        <NumberStepper
          label="房间数"
          value={values.roomCount}
          onChange={(value) => {
            setValues((current) => ({ ...current, roomCount: value }));
            setError('');
          }}
          min={1}
          max={3}
          suffix="间"
          error={errors['roomCount']}
        />

        <div className="border border-line bg-sand/40 p-3 text-[12px]">
          {hasErrors(stayErrors) ? (
            <p className="text-danger">{Object.values(stayErrors).join('；')}</p>
          ) : previewQuery.isPending ? (
            <p className="text-subtle" role="status" aria-live="polite">
              正在确认新日期的库存与价格…
            </p>
          ) : previewQuery.isError ? (
            <p className="text-danger">{errorMessage(previewQuery.error)}</p>
          ) : previewItem ? (
            previewItem.available ? (
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-subtle">调整后房费</p>
                  <p className="tabular mt-0.5 text-[20px] text-ink">
                    {formatMoney(previewItem.totalCents)}
                  </p>
                  <p className="mt-1 text-[10px] text-subtle">
                    {values.roomCount} 间 × {nightsBetween(values.checkIn, values.checkOut)} 晚
                  </p>
                </div>
                <p
                  className={
                    difference > 0
                      ? 'text-[11px] text-danger'
                      : difference < 0
                        ? 'text-[11px] text-success'
                        : 'text-[11px] text-subtle'
                  }
                >
                  {difference === 0
                    ? '与原订单金额一致'
                    : difference > 0
                      ? `较原订单增加 ${formatMoney(difference)}`
                      : `较原订单减少 ${formatMoney(Math.abs(difference))}`}
                </p>
              </div>
            ) : (
              <p className="text-danger">
                {UNAVAILABLE_REASON_LABEL[previewItem.reason ?? 'SOLD_OUT']}，请调整日期或间数。
              </p>
            )
          ) : (
            <p className="text-subtle">没有找到可订信息。</p>
          )}
        </div>
        <p className="text-[10px] leading-5 text-subtle">
          房费差额在到店时一并结算；调整成功后原订单的逐夜价格快照会被替换。
        </p>
      </div>
    </ConfirmDialog>
  );
}

function GuestOrderDetailContent({ order }: { order: OrderDetail }) {
  const today = todayISO();
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const canModify = order.status === 'confirmed' && today < order.checkIn;

  const cancel = useMutation({
    mutationFn: () => cancelGuestOrder(order.orderNo, reason),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.guestOrder(updated.orderNo), updated);
      void queryClient.invalidateQueries({ queryKey: ['guest-orders'] });
      toast.success('订单已取消', `${updated.orderNo} · 库存已释放`);
      setCancelOpen(false);
      setReason('');
      setCancelError('');
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        queryClient.setQueryData(queryKeys.guestAuth, null);
        navigate(`/login?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`, {
          replace: true,
        });
        return;
      }
      setCancelError(errorMessage(error));
    },
  });

  const handleAdjusted = (updated: OrderDetail): void => {
    setAdjustOpen(false);
    queryClient.setQueryData(queryKeys.guestOrder(updated.orderNo), updated);
  };

  return (
    <div className="container-editorial max-w-5xl py-8 md:py-14">
      <nav aria-label="面包屑" className="flex flex-wrap items-center gap-2 text-[11px] text-subtle">
        <Link to="/orders" className="inline-flex min-h-8 items-center gap-1 hover:text-forest">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          我的预定
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="font-mono text-ink">
          {order.orderNo}
        </span>
      </nav>

      <div className="mt-5 flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="label-caps text-brass-text">Reservation Detail</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-[24px] tracking-[0.03em] text-ink md:text-[30px]">
              {order.orderNo}
            </h1>
            <CopyButton value={order.orderNo} label="复制订单号" />
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-subtle">
            <ClipboardList aria-hidden="true" className="h-3 w-3" />
            创建于 {formatDateTime(order.createdAt)}
            <span aria-hidden="true">·</span>
            {order.roomTypeName}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OrderStatusBadge status={order.status} />
          {canModify ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setAdjustOpen(true)}
                icon={<PencilLine className="h-4 w-4" />}
              >
                调整行程
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  setCancelError('');
                  setReason('');
                  setCancelOpen(true);
                }}
                icon={<XCircle className="h-4 w-4" />}
              >
                取消预定
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {order.status === 'cancelled' ? (
        <InlineNotice tone="danger" className="mt-5">
          订单已取消{order.cancelReason ? `：${order.cancelReason}` : '。'}库存已释放。
        </InlineNotice>
      ) : null}
      {order.status === 'no_show' ? (
        <InlineNotice tone="warning" className="mt-5">
          该订单已登记为未到店，库存已释放。如需重新预定，请返回客房列表。
        </InlineNotice>
      ) : null}
      {!canModify && order.status === 'confirmed' ? (
        <InlineNotice tone="warning" className="mt-5">
          入住日当天起不能自助调整或取消，请联系酒店前台 0571-8888 6688。
        </InlineNotice>
      ) : null}

      <div className="mt-6 grid gap-5 lg:grid-cols-12 lg:items-start">
        <div className="flex flex-col gap-5 lg:col-span-7">
          <section className="border border-line bg-paper" aria-labelledby="guest-order-stay">
            <div className="border-b border-line px-5 py-4">
              <h2 id="guest-order-stay" className="flex items-center gap-2 text-[20px] text-ink">
                <CalendarRange aria-hidden="true" className="h-4 w-4 text-brass-text" />
                入住信息
              </h2>
            </div>
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <div>
                <p className="text-[10px] tracking-[0.08em] text-subtle">入住</p>
                <p className="mt-1 text-[15px] text-ink">{formatDateCN(order.checkIn)}</p>
                <p className="mt-0.5 text-[10px] text-subtle">14:00 后</p>
              </div>
              <div>
                <p className="text-[10px] tracking-[0.08em] text-subtle">离店</p>
                <p className="mt-1 text-[15px] text-ink">{formatDateCN(order.checkOut)}</p>
                <p className="mt-0.5 text-[10px] text-subtle">12:00 前</p>
              </div>
              <div className="flex items-start gap-2">
                <DoorOpen aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 text-brass-text" />
                <div>
                  <p className="text-[10px] tracking-[0.08em] text-subtle">房型与房间</p>
                  <p className="mt-0.5 text-[13px] text-ink">{order.roomTypeName}</p>
                  <p className="mt-0.5 text-[10px] text-subtle">
                    {order.roomCount} 间 ·{' '}
                    {order.assignedRooms.length > 0
                      ? order.assignedRooms.map((room) => room.roomNo).join('、')
                      : '入住时分配'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Users aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 text-brass-text" />
                <div>
                  <p className="text-[10px] tracking-[0.08em] text-subtle">入住人</p>
                  <p className="mt-0.5 text-[13px] text-ink">{order.guestName}</p>
                  <p className="mt-0.5 text-[10px] text-subtle">
                    {order.adultCount} 成人
                    {order.childCount > 0 ? ` / ${order.childCount} 儿童` : ''} ·{' '}
                    {order.phoneMasked}
                  </p>
                </div>
              </div>
              {order.arrivalTime ? (
                <div className="flex items-start gap-2 sm:col-span-2">
                  <Clock3 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 text-brass-text" />
                  <div>
                    <p className="text-[10px] tracking-[0.08em] text-subtle">预计到店</p>
                    <p className="mt-0.5 text-[13px] text-ink">{order.arrivalTime}</p>
                  </div>
                </div>
              ) : null}
              {order.specialRequests ? (
                <p className="bg-sand/60 px-3 py-2 text-[11px] leading-5 text-moss sm:col-span-2">
                  特殊需求：{order.specialRequests}
                </p>
              ) : null}
            </div>
          </section>

          <section className="border border-line bg-paper" aria-labelledby="guest-order-price">
            <div className="border-b border-line px-5 py-4">
              <h2 id="guest-order-price" className="flex items-center gap-2 text-[20px] text-ink">
                <CalendarDays aria-hidden="true" className="h-4 w-4 text-brass-text" />
                房价明细
              </h2>
            </div>
            <div className="p-5">
              <PriceBreakdown
                nightlyRates={order.nightlyRates}
                roomCount={order.roomCount}
                totalCents={order.totalCents}
              />
              <p className="mt-3 bg-sand/60 px-3 py-2 text-[11px] leading-5 text-moss">
                前台按间收取押金，默认 ¥200/间；押金不计入房费。
              </p>
            </div>
          </section>

          <section className="border border-line bg-paper" aria-labelledby="guest-order-policy">
            <div className="border-b border-line px-5 py-4">
              <h2 id="guest-order-policy" className="flex items-center gap-2 text-[20px] text-ink">
                <ShieldCheck aria-hidden="true" className="h-4 w-4 text-brass-text" />
                取消规则
              </h2>
            </div>
            <p className="p-5 text-[12px] leading-6 text-moss">{order.cancellationPolicy}</p>
          </section>
        </div>

        <aside className="flex flex-col gap-5 lg:col-span-5">
          <section className="border border-line bg-paper p-5" aria-labelledby="guest-order-summary">
            <h2 id="guest-order-summary" className="text-[16px] text-ink">
              订单摘要
            </h2>
            <dl className="mt-4 space-y-3 border-t border-line pt-4 text-[12px]">
              <div className="flex justify-between gap-3">
                <dt className="text-subtle">房型</dt>
                <dd className="text-right text-ink">{order.roomTypeName}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-subtle">入住 – 离店</dt>
                <dd className="text-right text-ink">
                  {formatDateShort(order.checkIn)} – {formatDateShort(order.checkOut)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-subtle">晚数 / 间数</dt>
                <dd className="text-right text-ink">
                  {order.nights || nightsBetween(order.checkIn, order.checkOut)} 晚 · {order.roomCount} 间
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-line pt-3">
                <dt className="text-subtle">订单总额</dt>
                <dd className="tabular text-[20px] text-ink">{formatMoney(order.totalCents)}</dd>
              </div>
            </dl>
            {canModify ? (
              <Button
                className="mt-4"
                fullWidth
                variant="secondary"
                onClick={() => setAdjustOpen(true)}
                icon={<PencilLine className="h-4 w-4" />}
              >
                调整日期或间数
              </Button>
            ) : null}
          </section>

          <section className="border border-line bg-paper" aria-labelledby="guest-order-timeline">
            <div className="border-b border-line px-5 py-4">
              <h2 id="guest-order-timeline" className="flex items-center gap-2 text-[16px] text-ink">
                <Clock3 aria-hidden="true" className="h-4 w-4 text-brass-text" />
                时间线
              </h2>
            </div>
            {order.timeline.length === 0 ? (
              <p className="p-5 text-[12px] text-subtle">暂无事件记录。</p>
            ) : (
              <ol className="border-l border-line p-5 pl-9">
                {order.timeline.map((event, index) => (
                  <TimelineRow key={`${event.type}-${event.at}-${index}`} event={event} />
                ))}
              </ol>
            )}
          </section>

          <div className="flex items-start gap-2 px-1 text-[10px] leading-5 text-subtle">
            <MapPin aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-brass-text" />
            杭州市西湖区西溪路 88 号 · 前台 24 小时 · 0571-8888 6688
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => {
          if (cancel.isPending) return;
          setCancelOpen(false);
          setCancelError('');
        }}
        onConfirm={() => cancel.mutate()}
        title="取消预定"
        description="入住日前可以自助取消。取消后库存立即释放，订单不可恢复。"
        confirmLabel="确认取消"
        cancelLabel="先保留"
        loading={cancel.isPending}
        error={cancelError}
        testId="guest-cancel-dialog"
      >
        <TextField
          id="guestCancelReason"
          label="取消原因（选填）"
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setCancelError('');
          }}
          hint="最多 100 个字符，会记录在订单事件中。"
          maxLength={100}
        />
      </ConfirmDialog>

      <AdjustmentPanel
        order={order}
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        onAdjusted={handleAdjusted}
      />
    </div>
  );
}

export function GuestOrderDetailPage() {
  const { orderNo = '' } = useParams();
  const location = useLocation();
  const auth = useGuestAuth();
  const orderQuery = useQuery({
    queryKey: queryKeys.guestOrder(orderNo),
    queryFn: () => getGuestOrder(orderNo),
    enabled: Boolean(orderNo) && Boolean(auth.user),
    retry: false,
  });

  usePageMeta(
    orderQuery.data ? `订单 ${orderQuery.data.orderNo} · 屿居 YUJU HOTEL` : '订单详情 · 屿居 YUJU HOTEL',
    orderQuery.data
      ? `${orderQuery.data.roomTypeName}，${formatDateCN(orderQuery.data.checkIn)} 入住。`
      : undefined,
  );

  if (orderQuery.isError && isUnauthorized(orderQuery.error)) {
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`}
        replace
      />
    );
  }

  if (auth.isPending || (auth.user && orderQuery.isPending)) {
    return (
      <div className="container-editorial max-w-5xl py-12" role="status" aria-live="polite">
        <span className="sr-only">正在加载订单详情</span>
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-5 h-10 w-72" />
        <div className="mt-8 grid gap-5 lg:grid-cols-12">
          <Skeleton className="h-96 lg:col-span-7" />
          <Skeleton className="h-80 lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (auth.isError) {
    return (
      <div className="container-editorial max-w-2xl py-20">
        <ErrorState
          title="登录状态没有确认成功"
          description={errorMessage(auth.error)}
          onRetry={() => void auth.refetch()}
          retrying={auth.isFetching}
        />
      </div>
    );
  }

  if (!auth.user) {
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`}
        replace
      />
    );
  }

  if (orderQuery.isError) {
    const notFound = orderQuery.error instanceof ApiError && orderQuery.error.status === 404;
    return (
      <div className="container-editorial max-w-2xl py-20">
        <ErrorState
          title={notFound ? '没有找到这笔订单' : '订单详情没有加载出来'}
          description={
            notFound
              ? '订单不存在，或者不属于当前登录的手机号。'
              : errorMessage(orderQuery.error)
          }
          requestId={
            orderQuery.error instanceof ApiError ? orderQuery.error.requestId : undefined
          }
          onRetry={notFound ? undefined : () => void orderQuery.refetch()}
          retrying={orderQuery.isFetching}
        />
        <Link
          to="/orders"
          className="mt-6 inline-flex min-h-11 items-center gap-2 border border-line bg-paper px-4 text-[12px] text-moss"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          返回我的预定
        </Link>
      </div>
    );
  }

  if (!orderQuery.data) {
    return (
      <div className="container-editorial max-w-2xl py-20" role="status" aria-live="polite">
        <p className="text-[13px] text-moss">正在读取订单…</p>
      </div>
    );
  }

  return <GuestOrderDetailContent order={orderQuery.data} />;
}

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Lock,
  Users,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AvailabilityItem, OrderDetail } from '@hotel/contract';
import { createOrder, getAvailability, getRoomType } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import { buildStayQuery, parseStayParams, roomTypeIdFromParam } from '../../lib/stay';
import { formatDateCN, nightsBetween } from '../../lib/dates';
import { formatMoney } from '../../lib/format';
import {
  hasErrors,
  validateBookingForm,
  validateStay,
  type FieldErrors,
} from '../../lib/validation';
import { ApiError, errorMessage, mapServerDetails } from '../../lib/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { useGuestAuth } from '../../hooks/useGuestAuth';
import { EditorialImage, PriceBreakdown } from '../../components/ui/Display';
import { Button } from '../../components/ui/Button';
import { CheckboxField, SelectField, TextField, TextareaField } from '../../components/ui/Field';
import { ErrorState, InlineNotice, Skeleton } from '../../components/ui/Feedback';
import { CopyButton } from '../../components/ui/Controls';
import { arrivalTimeOptions } from '../../lib/dates';
import { UNAVAILABLE_REASON_LABEL } from '../../lib/status';
import { useToast } from '../../components/ui/Toast';
import { fallbackRoomImage, resolveRoomImage } from '../../lib/roomAssets';

interface BookingDefaults {
  guestName: string;
  phone: string;
  email: string;
  arrivalTime: string;
  specialRequests: string;
  agreeRules: boolean;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function BookingPage() {
  const { roomTypeId: roomTypeParam } = useParams();
  const roomTypeId = roomTypeIdFromParam(roomTypeParam);
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const guest = useGuestAuth();
  const nextPath = `${location.pathname}${location.search}`;
  const queryClient = useQueryClient();
  const toast = useToast();
  const parsed = parseStayParams(searchParams);
  const stay = parsed.values;
  const stayErrors = validateStay(stay);
  const stayIsValid = !hasErrors(stayErrors);

  const [values, setValues] = useState<BookingDefaults>({
    guestName: '',
    phone: '',
    email: '',
    arrivalTime: '',
    specialRequests: '',
    agreeRules: false,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string>('');
  const [requestId, setRequestId] = useState<string>('');
  const idempotencyKey = useRef<string>(createIdempotencyKey());
  const formRef = useRef<HTMLFormElement>(null);

  const roomQuery = useQuery({
    queryKey: queryKeys.roomType(roomTypeId ?? 0),
    queryFn: () => getRoomType(roomTypeId ?? 0),
    enabled: roomTypeId !== null,
    retry: false,
    staleTime: 60_000,
  });

  const availabilityQuery = useQuery({
    queryKey: queryKeys.availability(stay),
    queryFn: () => getAvailability(stay),
    enabled: roomTypeId !== null && stayIsValid,
    staleTime: 15_000,
  });

  const room = roomQuery.data;
  const availability: AvailabilityItem | undefined = availabilityQuery.data?.items.find(
    (item) => item.roomType.id === roomTypeId,
  );

  usePageMeta(
    room ? `预定 ${room.name} · 屿居 YUJU HOTEL` : '填写预定 · 屿居 YUJU HOTEL',
    room ? `${room.name} ${formatDateCN(stay.checkIn)} 入住，${formatDateCN(stay.checkOut)} 离店。` : undefined,
  );

  useEffect(() => {
    if (roomTypeId === null) return;
    window.scrollTo(0, 0);
  }, [roomTypeId]);

  useEffect(() => {
    if (!guest.isPending && !guest.isError && guest.user === null) {
      navigate(`/login?next=${encodeURIComponent(nextPath)}`, { replace: true });
    }
  }, [guest.isError, guest.isPending, guest.user, navigate, nextPath]);

  useEffect(() => {
    const phoneValue = guest.user?.phone;
    if (!phoneValue) return;
    setValues((current) =>
      current.phone === phoneValue ? current : { ...current, phone: phoneValue },
    );
  }, [guest.user?.phone]);

  const mutation = useMutation({
    mutationFn: async (): Promise<OrderDetail> => {
      if (roomTypeId === null) throw new Error('房型编号无效');
      const { order } = await createOrder(
        {
          roomTypeId,
          checkIn: stay.checkIn,
          checkOut: stay.checkOut,
          roomCount: stay.roomCount,
          adultCount: stay.adultCount,
          childCount: stay.childCount,
          guestName: values.guestName.trim(),
          phone: guest.user?.phone ?? values.phone.trim(),
          ...(values.email.trim() ? { email: values.email.trim() } : {}),
          ...(values.arrivalTime ? { arrivalTime: values.arrivalTime } : {}),
          ...(values.specialRequests.trim()
            ? { specialRequests: values.specialRequests.trim() }
            : {}),
        },
        idempotencyKey.current,
      );
      return order;
    },
    onSuccess: (order) => {
      queryClient.setQueryData(queryKeys.order(order.orderNo), order);
      queryClient.setQueryData(queryKeys.guestOrder(order.orderNo), order);
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
      void queryClient.invalidateQueries({ queryKey: ['guest-orders'] });
      toast.success('预定已提交', `${order.orderNo} · ${formatMoney(order.totalCents)}`);
      navigate(`/booking/success/${order.orderNo}`, {
        state: { order },
        replace: true,
      });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        queryClient.setQueryData(queryKeys.guestAuth, null);
        navigate(`/login?next=${encodeURIComponent(nextPath)}`, { replace: true });
        return;
      }
      setRequestId(error instanceof ApiError ? error.requestId : '');
      if (error instanceof ApiError && error.details.length > 0) {
        const mapped = mapServerDetails(error.details);
        const nextErrors: FieldErrors = { ...mapped.fields };
        setErrors(nextErrors);
        if (mapped.form.length > 0) setServerError(mapped.form.join('；'));
        else setServerError(error.message);
        const firstField = Object.keys(nextErrors)[0];
        window.setTimeout(() => {
          if (firstField) document.getElementById(firstField)?.focus();
        }, 0);
      } else {
        setServerError(errorMessage(error));
      }
      if (
        error instanceof ApiError &&
        (error.code === 'SOLD_OUT' || error.code === 'STOP_SELL' || error.status === 409)
      ) {
        void queryClient.invalidateQueries({ queryKey: ['availability'] });
        setServerError(
          error.code === 'STOP_SELL'
            ? '所选日期暂未开放预订，请返回修改日期。'
            : error.code === 'SOLD_OUT'
              ? '所选房型刚刚被订完，请返回修改日期或房型。'
              : errorMessage(error),
        );
      }
      if (error instanceof ApiError && error.code === 'DUPLICATE_REQUEST') {
        setServerError('上一次提交仍在处理中，请稍后到「我的预定」查询结果。');
      }
      toast.error('预定未提交', errorMessage(error));
    },
  });

  const update = <K extends keyof BookingDefaults>(key: K, value: BookingDefaults[K]): void => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[key as string];
      return next;
    });
    setServerError('');
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (mutation.isPending) return;
    const result = validateBookingForm({ ...values, phone: guest.user?.phone ?? values.phone });
    setErrors(result.errors);
    if (hasErrors(result.errors)) {
      const firstKey = Object.keys(result.errors)[0];
      window.setTimeout(() => {
        if (firstKey === 'agreeRules') {
          document.getElementById('agreeRules')?.focus();
        } else if (firstKey) {
          document.getElementById(firstKey)?.focus();
        }
      }, 0);
      return;
    }
    if (!availability?.available) {
      setServerError('所选日期暂不可订，请返回调整日期或房型。');
      return;
    }
    setServerError('');
    setRequestId('');
    mutation.mutate();
  };

  if (roomTypeId === null) {
    return (
      <div className="container-editorial py-20">
        <ErrorState
          title="预定链接不完整"
          description="缺少房型编号。请从客房列表重新选择房型与日期。"
        />
        <Link
          to="/rooms"
          className="mt-6 inline-flex min-h-11 items-center gap-2 text-[13px] text-forest"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          返回客房列表
        </Link>
      </div>
    );
  }

  if (!stayIsValid) {
    return (
      <div className="container-editorial py-20">
        <ErrorState
          title="日期或人数需要重新选择"
          description={Object.values(stayErrors).join('；')}
        />
        <Link
          to={`/rooms/${roomTypeId}`}
          className="mt-6 inline-flex min-h-11 items-center gap-2 text-[13px] text-forest"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          回到房型页重新选择
        </Link>
      </div>
    );
  }

  if (guest.isPending) {
    return (
      <div className="container-editorial py-12" role="status" aria-live="polite">
        <span className="sr-only">正在确认登录状态</span>
        <Skeleton className="h-3 w-40" />
        <Skeleton className="mt-5 h-9 w-64" />
        <div className="mt-8 grid gap-10 lg:grid-cols-12">
          <Skeleton className="h-80 lg:col-span-7" />
          <Skeleton className="h-80 lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (guest.isError) {
    return (
      <div className="container-editorial py-20">
        <ErrorState
          title="登录状态没有确认成功"
          description={errorMessage(guest.error)}
          onRetry={() => void guest.refetch()}
          retrying={guest.isFetching}
        />
      </div>
    );
  }

  if (!guest.user) {
    return (
      <div className="container-editorial py-20" role="status" aria-live="polite">
        <p className="text-[13px] text-moss">正在前往登录…</p>
      </div>
    );
  }

  if (roomQuery.isPending || availabilityQuery.isPending) {
    return (
      <div className="container-editorial py-12">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="mt-5 h-9 w-64" />
        <div className="mt-8 grid gap-10 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
          <div className="lg:col-span-5">
            <Skeleton className="h-[460px] w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (roomQuery.isError || !room) {
    return (
      <div className="container-editorial py-20">
        <ErrorState
          title="房型没有加载出来"
          description={errorMessage(roomQuery.error)}
          onRetry={() => void roomQuery.refetch()}
          retrying={roomQuery.isFetching}
        />
        <Link
          to="/rooms"
          className="mt-6 inline-flex min-h-11 items-center gap-2 text-[13px] text-forest"
        >
          返回客房列表
        </Link>
      </div>
    );
  }

  if (availabilityQuery.isError) {
    return (
      <div className="container-editorial py-20">
        <ErrorState
          title="价格与库存没有加载出来"
          description={errorMessage(availabilityQuery.error)}
          requestId={
            availabilityQuery.error instanceof ApiError
              ? availabilityQuery.error.requestId
              : undefined
          }
          onRetry={() => void availabilityQuery.refetch()}
          retrying={availabilityQuery.isFetching}
        />
      </div>
    );
  }

  const nights = nightsBetween(stay.checkIn, stay.checkOut);
  const canSubmit =
    Boolean(availability?.available) && !mutation.isPending && availabilityQuery.isFetched;
  const unavailable = !availability?.available;

  return (
    <div className="pb-32 lg:pb-0">
      <div className="container-editorial pt-8 md:pt-12">
        <nav aria-label="面包屑" className="flex flex-wrap items-center gap-2 text-[11px] text-subtle">
          <Link to="/" className="min-h-8 hover:text-forest">
            首页
          </Link>
          <span aria-hidden="true">/</span>
          <Link to={`/rooms/${roomTypeId}?${buildStayQuery(stay)}`} className="min-h-8 hover:text-forest">
            客房
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="text-ink">
            填写预定
          </span>
        </nav>

        <div className="mt-5">
          <p className="label-caps text-brass-text">Booking / 填写预定</p>
          <h1 className="mt-3 text-[36px] leading-tight text-ink md:text-[46px]">填写预定</h1>
          <p className="mt-3 max-w-2xl text-[14px] leading-7 text-moss">
            已用手机号登录。填写入住人信息即可提交，无需线上付款，房间会为你保留。
          </p>
        </div>

        {unavailable ? (
          <InlineNotice tone="warning" className="mt-6">
            <span className="font-medium">
              {UNAVAILABLE_REASON_LABEL[availability?.reason ?? 'SOLD_OUT']}。
            </span>{' '}
            {availability?.reason === 'CAPACITY_EXCEEDED'
              ? '当前人数超过房型容量，请返回调整人数或房间数。'
              : '所选日期已不可预订，请返回更换日期或房型。'}
          </InlineNotice>
        ) : null}

        <div className="mt-8 grid gap-10 lg:grid-cols-12 lg:items-start">
          <form
            id="booking-form"
            ref={formRef}
            data-testid="booking-form"
            onSubmit={submit}
            noValidate
            className="border border-line bg-paper p-5 md:p-7 lg:col-span-7"
          >
            <h2 className="text-[24px] text-ink">入住人信息</h2>
            <p className="mt-1 text-[12px] text-subtle">
              手机号来自当前登录账号；姓名用于到店核对，请填写真实信息。
            </p>

            {serverError ? (
              <div
                role="alert"
                className="mt-5 border border-danger/40 bg-danger/[0.05] px-4 py-3 text-[13px] leading-6 text-danger"
              >
                {serverError}
                {requestId ? (
                  <span className="mt-1 block font-mono text-[10px] text-danger/70">
                    请求 ID：{requestId}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="mt-6 grid gap-5">
              <TextField
                id="guestName"
                label="入住人姓名"
                required
                autoComplete="name"
                placeholder="与证件一致"
                value={values.guestName}
                onChange={(event) => update('guestName', event.target.value)}
                error={errors['guestName']}
                hint="2–30 个字符，中英文、空格或间隔号均可"
              />
              <div className="grid gap-5 sm:grid-cols-2">
                <TextField
                  id="phone"
                  label="手机号"
                  required
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={guest.user.phoneMasked}
                  readOnly
                  onChange={() => undefined}
                  error={errors['phone']}
                  className="bg-sand/50 text-moss"
                  labelExtra={
                    <span className="inline-flex items-center gap-1 text-[10px] text-success">
                      <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                      已登录 {guest.user.phoneMasked}
                    </span>
                  }
                  hint="手机号来自当前登录账号，不可修改"
                />
                <TextField
                  id="email"
                  label="邮箱（选填）"
                  type="email"
                  autoComplete="email"
                  placeholder="用于接收确认信息"
                  value={values.email}
                  onChange={(event) => update('email', event.target.value)}
                  error={errors['email']}
                />
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <SelectField
                  id="arrivalTime"
                  label="预计到店时间（选填）"
                  value={values.arrivalTime}
                  onChange={(event) => update('arrivalTime', event.target.value)}
                  error={errors['arrivalTime']}
                  hint="入住时间为 14:00 后"
                >
                  <option value="">不确定</option>
                  {arrivalTimeOptions().map((time) => (
                    <option key={time} value={time}>
                      {time}
                    </option>
                  ))}
                </SelectField>
                <div className="hidden sm:block" aria-hidden="true" />
              </div>
              <TextareaField
                id="specialRequests"
                label="特殊需求（选填）"
                value={values.specialRequests}
                onChange={(event) => update('specialRequests', event.target.value)}
                error={errors['specialRequests']}
                hint="如安静楼层、婴儿床、加床等；以到店实际安排为准。"
                counter={{ value: values.specialRequests.length, max: 300 }}
              />
            </div>

            <div className="mt-7 border-t border-line pt-6">
              <CheckboxField
                id="agreeRules"
                checked={values.agreeRules}
                onChange={(checked) => update('agreeRules', checked)}
                error={errors['agreeRules']}
              >
                我已阅读并同意取消规则：入住日前可在「我的预定」自助取消；入住当天起请联系酒店前台。
              </CheckboxField>
            </div>

            <div className="mt-7 border-t border-line pt-6">
              <Button
                type="submit"
                size="lg"
                fullWidth
                loading={mutation.isPending}
                loadingText="正在提交预定…"
                disabled={!canSubmit}
                icon={<Lock className="h-4 w-4" />}
                iconRight={<ArrowRight className="h-4 w-4" />}
              >
                提交预定
              </Button>
              <p className="mt-3 text-center text-[11px] leading-6 text-subtle">
                提交即占用房间；到店支付，线上不扣款。
                <br />
                {stay.roomCount} 间 × {nights} 晚 = {availability ? formatMoney(availability.totalCents) : '—'}
              </p>
            </div>
          </form>

          <aside className="lg:col-span-5" aria-label="订单摘要">
            <div className="border border-line bg-paper lg:sticky lg:top-24">
              <div className="border-b border-line p-5">
                <p className="label-caps text-brass-text">订单摘要</p>
                <div className="mt-3 flex gap-4">
                  <EditorialImage
                    src={resolveRoomImage(room).src}
                    alt={resolveRoomImage(room).alt}
                    fallbackSrc={fallbackRoomImage(room)?.src}
                    className="h-24 w-28 shrink-0 border border-line"
                  />
                  <div className="min-w-0">
                    <h2 className="text-[22px] leading-tight text-ink">{room.name}</h2>
                    <p className="mt-0.5 text-[10px] uppercase tracking-[0.16em] text-subtle">
                      {room.englishName}
                    </p>
                    <p className="mt-2 text-[12px] text-moss">
                      {room.sizeSqm}㎡ · {room.bedType}
                    </p>
                  </div>
                </div>
                <dl className="mt-5 space-y-2 border-t border-line pt-4 text-[13px]">
                  <div className="flex items-start gap-3">
                    <CalendarDays aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-brass-text" />
                    <div>
                      <dt className="text-subtle">入住</dt>
                      <dd className="text-ink">{formatDateCN(stay.checkIn)} · 14:00 后</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <CalendarDays aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-brass-text" />
                    <div>
                      <dt className="text-subtle">离店</dt>
                      <dd className="text-ink">{formatDateCN(stay.checkOut)} · 12:00 前</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Users aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-brass-text" />
                    <div>
                      <dt className="text-subtle">人数与房间</dt>
                      <dd className="text-ink">
                        {stay.roomCount} 间 · {stay.adultCount} 成人
                        {stay.childCount > 0 ? ` · ${stay.childCount} 儿童` : ''}
                      </dd>
                    </div>
                  </div>
                </dl>
              </div>

              <div className="p-5">
                {availability ? (
                  <PriceBreakdown
                    nightlyRates={availability.nightlyRates}
                    roomCount={stay.roomCount}
                    totalCents={availability.totalCents}
                  />
                ) : (
                  <Skeleton className="h-40 w-full" />
                )}

                <div className="mt-5 border-t border-line pt-4">
                  <h3 className="text-[13px] font-medium text-ink">取消规则</h3>
                  <p className="mt-2 text-[12px] leading-6 text-moss">
                    入住日前可在「我的预定」自助取消，库存立即释放；入住当天起无法自助取消，请联系前台。
                    订单状态与金额以查询结果为准。
                  </p>
                </div>
                <div className="mt-4 bg-sand/70 px-3 py-3 text-[12px] leading-6 text-moss">
                  <CheckCircle2 aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 text-success" />
                  到店支付；前台按间收取押金，默认 ¥200/间。房价含税，无服务费。
                </div>
              </div>
            </div>
            {availability ? (
              <div className="mt-3 flex items-center justify-between text-[11px] text-subtle">
                <span>订单号将在提交后生成</span>
                <CopyButton value={`${room.name} · ${formatDateCN(stay.checkIn)}–${formatDateCN(stay.checkOut)}`} label="复制行程" />
              </div>
            ) : null}
          </aside>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur-sm lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] tracking-[0.12em] text-subtle">
              {nights} 晚 · {stay.roomCount} 间
            </p>
            <p className="tabular text-[16px] text-ink">
              {availability ? formatMoney(availability.totalCents) : '—'}
            </p>
          </div>
          <Button
            type="submit"
            form="booking-form"
            loading={mutation.isPending}
            disabled={!canSubmit}
            iconRight={<ArrowRight className="h-3.5 w-3.5" />}
          >
            提交预定
          </Button>
        </div>
      </div>
    </div>
  );
}

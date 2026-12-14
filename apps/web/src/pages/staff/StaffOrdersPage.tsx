import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CreditCard,
  DoorOpen,
  Filter,
  LogOut,
  Mail,
  Phone,
  RotateCcw,
  Search,
  UserRound,
  XCircle,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrderDetail, OrderSummary } from '@hotel/contract';
import {
  cancelStaffOrder,
  checkOut,
  getStaffOrder,
  getStaffOrders,
  markNoShow,
} from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import {
  formatDateCN,
  formatDateShort,
  formatDateTime,
  nightsBetween,
  todayISO,
} from '../../lib/dates';
import {
  centsToYuanInput,
  formatMoney,
  formatSignedMoney,
  yuanToCents,
} from '../../lib/format';
import { ApiError, errorMessage } from '../../lib/api';
import {
  EVENT_LABEL,
  PAYMENT_KIND_LABEL,
  PAYMENT_METHOD_LABEL,
  ROLE_LABEL,
  SOURCE_LABEL,
} from '../../lib/status';
import { usePageMeta } from '../../hooks/usePageMeta';
import { useStaffUser } from '../../components/layout/StaffLayout';
import { OrderStatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Drawer, ConfirmDialog } from '../../components/ui/Overlay';
import { SelectField, TextField, TextareaField } from '../../components/ui/Field';
import { EmptyState, ErrorState, InlineNotice, ListSkeleton, Skeleton } from '../../components/ui/Feedback';
import { Pagination, SegmentedControl } from '../../components/ui/Controls';
import { PriceBreakdown } from '../../components/ui/Display';
import { useToast } from '../../components/ui/Toast';

const PAGE_SIZE = 10;

const statusOptions: { value: string; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'confirmed', label: '待入住' },
  { value: 'checked_in', label: '在住' },
  { value: 'checked_out', label: '已退房' },
  { value: 'cancelled', label: '已取消' },
  { value: 'no_show', label: '未到店' },
];

const sortOptions = [
  { value: 'createdAt_desc', label: '按创建时间' },
  { value: 'checkIn_asc', label: '按入住日期' },
  { value: 'checkOut_asc', label: '按离店日期' },
];

function paymentTotal(order: OrderDetail): number {
  return order.payments.reduce((sum, payment) => sum + payment.amountCents, 0);
}

function depositTotal(order: OrderDetail): number {
  return order.payments
    .filter((payment) => payment.kind === 'deposit')
    .reduce((sum, payment) => sum + payment.amountCents, 0);
}

interface Filters {
  status: string;
  keyword: string;
  checkInFrom: string;
  checkInTo: string;
  sort: string;
  page: number;
}

export function StaffOrdersPage() {
  usePageMeta('订单管理 · 屿居员工工作台', '按状态、关键词与入住日期检索订单，查看详情并办理退房、取消或未到店。');
  const user = useStaffUser();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const filters: Filters = useMemo(
    () => ({
      status: searchParams.get('status') ?? 'all',
      keyword: searchParams.get('keyword') ?? '',
      checkInFrom: searchParams.get('checkInFrom') ?? '',
      checkInTo: searchParams.get('checkInTo') ?? '',
      sort: searchParams.get('sort') ?? 'createdAt_desc',
      page: Math.max(1, Number(searchParams.get('page') ?? '1') || 1),
    }),
    [searchParams],
  );

  const selectedOrderNo = searchParams.get('order');
  const [keywordInput, setKeywordInput] = useState(filters.keyword);
  const [dateFrom, setDateFrom] = useState(filters.checkInFrom);
  const [dateTo, setDateTo] = useState(filters.checkInTo);
  const [filterError, setFilterError] = useState('');
  const [actionError, setActionError] = useState('');
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [noShowOpen, setNoShowOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [noShowNote, setNoShowNote] = useState('');
  const [finalAmount, setFinalAmount] = useState('');
  const [finalMethod, setFinalMethod] = useState('wechat');
  const [checkoutNote, setCheckoutNote] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [noShowError, setNoShowError] = useState('');
  const initialisedOrder = useRef(false);

  useEffect(() => {
    setKeywordInput(filters.keyword);
    setDateFrom(filters.checkInFrom);
    setDateTo(filters.checkInTo);
  }, [filters.keyword, filters.checkInFrom, filters.checkInTo]);

  useEffect(() => {
    if (selectedOrderNo && !initialisedOrder.current) {
      initialisedOrder.current = true;
    }
  }, [selectedOrderNo]);

  const ordersQuery = useQuery({
    queryKey: queryKeys.staffOrders({
      status: filters.status,
      keyword: filters.keyword,
      checkInFrom: filters.checkInFrom,
      checkInTo: filters.checkInTo,
      page: filters.page,
      pageSize: PAGE_SIZE,
      sort: filters.sort,
    }),
    queryFn: () =>
      getStaffOrders({
        status: filters.status,
        keyword: filters.keyword,
        checkInFrom: filters.checkInFrom,
        checkInTo: filters.checkInTo,
        page: filters.page,
        pageSize: PAGE_SIZE,
        sort: filters.sort,
      }),
    placeholderData: (previous) => previous,
  });

  const detailQuery = useQuery({
    queryKey: queryKeys.order(selectedOrderNo ?? ''),
    queryFn: () => getStaffOrder(selectedOrderNo ?? ''),
    enabled: Boolean(selectedOrderNo),
    retry: false,
  });

  const order = detailQuery.data;

  const updateParams = (updates: Record<string, string | null>, resetPage = true): void => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    if (resetPage) next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const applyFilters = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setFilterError('入住起始日期不能晚于结束日期');
      return;
    }
    setFilterError('');
    updateParams({
      keyword: keywordInput.trim() || null,
      checkInFrom: dateFrom || null,
      checkInTo: dateTo || null,
    });
  };

  const resetFilters = (): void => {
    setFilterError('');
    setKeywordInput('');
    setDateFrom('');
    setDateTo('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const openOrder = (orderNo: string): void => {
    updateParams({ order: orderNo }, false);
    setActionError('');
  };

  const closeOrder = (): void => {
    updateParams({ order: null }, false);
    setCheckoutOpen(false);
    setCancelOpen(false);
    setNoShowOpen(false);
  };

  const refreshRelated = async (updated: OrderDetail): Promise<void> => {
    queryClient.setQueryData(queryKeys.order(updated.orderNo), updated);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['orders'] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }),
      queryClient.invalidateQueries({ queryKey: queryKeys.rooms }),
    ]);
  };

  const checkoutMutation = useMutation({
    mutationFn: () => {
      if (!order) throw new Error('订单不存在');
      const cents = yuanToCents(finalAmount, { signed: true });
      if (cents === null || cents < -1_000_000 || cents > 2_000_000) {
        throw new Error('尾款金额需在 -10,000 至 20,000 元之间');
      }
      return checkOut(order.orderNo, {
        finalPaymentAmountCents: cents,
        finalPaymentMethod: finalMethod as 'cash' | 'card' | 'wechat' | 'alipay',
        ...(checkoutNote.trim() ? { note: checkoutNote.trim() } : {}),
      });
    },
    onSuccess: async (data) => {
      setCheckoutOpen(false);
      setCheckoutError('');
      toast.success('已办理退房', `${data.order.orderNo} · 房间转入待清洁`);
      await refreshRelated(data.order);
    },
    onError: (error) => {
      setCheckoutError(errorMessage(error));
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => {
      if (!order) throw new Error('订单不存在');
      const reason = cancelReason.trim();
      if (reason.length < 2 || reason.length > 200) {
        throw new Error('取消原因需为 2–200 个字符');
      }
      return cancelStaffOrder(order.orderNo, { reason });
    },
    onSuccess: async (data) => {
      setCancelOpen(false);
      setCancelReason('');
      setCancelError('');
      toast.success('订单已取消', `${data.order.orderNo} · 库存已释放`);
      await refreshRelated(data.order);
    },
    onError: (error) => setCancelError(errorMessage(error)),
  });

  const noShowMutation = useMutation({
    mutationFn: () => {
      if (!order) throw new Error('订单不存在');
      return markNoShow(order.orderNo, {
        ...(noShowNote.trim() ? { note: noShowNote.trim() } : {}),
      });
    },
    onSuccess: async (data) => {
      setNoShowOpen(false);
      setNoShowNote('');
      setNoShowError('');
      toast.success('已登记未到店', `${data.order.orderNo} · 库存已释放`);
      await refreshRelated(data.order);
    },
    onError: (error) => setNoShowError(errorMessage(error)),
  });

  const openCheckout = (): void => {
    if (!order) return;
    const reference = order.totalCents - depositTotal(order);
    setFinalAmount(centsToYuanInput(reference));
    setFinalMethod('wechat');
    setCheckoutNote('');
    setCheckoutError('');
    setCheckoutOpen(true);
  };

  const referenceFinal = order ? order.totalCents - depositTotal(order) : 0;
  const enteredFinal = yuanToCents(finalAmount, { signed: true });
  const checkoutDiffers = enteredFinal !== null && enteredFinal !== referenceFinal;
  const checkoutNoteRequired = checkoutDiffers && !checkoutNote.trim();
  const today = todayISO();
  const canCheckInByDate = order ? today >= order.checkIn && today < order.checkOut : false;
  const canCancelByDate = order ? today < order.checkIn : false;
  const canNoShowByDate = order ? today === order.checkIn : false;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-8 md:py-8" data-testid="orders-page">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <p className="label-caps text-brass-text">Orders / 订单</p>
          <h1 className="mt-2 text-[30px] leading-tight text-ink md:text-[36px]">订单管理</h1>
          <p className="mt-2 text-[12px] text-subtle">
            按状态、关键词与入住日期检索。点击订单查看详情与可执行操作。
          </p>
        </div>
        <p className="text-[11px] text-subtle">
          当前：{ROLE_LABEL[user.role]} · 共 {ordersQuery.data?.total ?? 0} 条
        </p>
      </div>

      <form onSubmit={applyFilters} className="mt-5 border border-line bg-paper p-4" role="search">
        <div className="flex flex-col gap-4">
          <SegmentedControl
            options={statusOptions}
            value={filters.status}
            onChange={(value) => updateParams({ status: value === 'all' ? null : value })}
            label="订单状态筛选"
            className="w-full overflow-x-auto"
          />
          <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_auto] md:items-end">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="order-keyword" className="text-[12px] font-medium text-moss">
                关键词
              </label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
                />
                <input
                  id="order-keyword"
                  type="search"
                  value={keywordInput}
                  onChange={(event) => setKeywordInput(event.target.value)}
                  placeholder="订单号 / 姓名 / 手机号"
                  className="h-11 w-full border border-line bg-paper pl-9 pr-3 text-[13px] focus:border-brass focus:outline-none"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="checkInFrom" className="text-[12px] font-medium text-moss">
                入住起始
              </label>
              <input
                id="checkInFrom"
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                className="h-11 w-full border border-line bg-paper px-2 text-[13px] focus:border-brass focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="checkInTo" className="text-[12px] font-medium text-moss">
                入住结束
              </label>
              <input
                id="checkInTo"
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                className="h-11 w-full border border-line bg-paper px-2 text-[13px] focus:border-brass focus:outline-none"
              />
            </div>
            <SelectField
              label="排序"
              id="order-sort"
              value={filters.sort}
              onChange={(event) => updateParams({ sort: event.target.value })}
              containerClassName="gap-1.5"
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </SelectField>
            <div className="flex gap-2">
              <Button type="submit" size="sm" icon={<Filter className="h-3.5 w-3.5" />}>
                筛选
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                icon={<RotateCcw className="h-3.5 w-3.5" />}
              >
                重置
              </Button>
            </div>
          </div>
          {filterError ? (
            <p role="alert" className="text-[12px] text-danger">
              {filterError}
            </p>
          ) : null}
        </div>
      </form>

      {ordersQuery.isPending ? (
        <div className="mt-5">
          <ListSkeleton rows={5} />
        </div>
      ) : ordersQuery.isError ? (
        <ErrorState
          className="mt-5"
          title="订单列表没有加载出来"
          description={errorMessage(ordersQuery.error)}
          requestId={ordersQuery.error instanceof ApiError ? ordersQuery.error.requestId : undefined}
          onRetry={() => void ordersQuery.refetch()}
          retrying={ordersQuery.isFetching}
        />
      ) : (ordersQuery.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          className="mt-5"
          title="没有符合条件的订单"
          description="可以清除筛选条件，或换一个关键词与日期范围。"
          action={
            <Button variant="secondary" size="sm" onClick={resetFilters}>
              清除筛选
            </Button>
          }
        />
      ) : (
        <>
          <div className="mt-5 hidden overflow-x-auto border border-line bg-paper md:block">
            <table className="w-full min-w-[900px] border-collapse text-left" data-testid="orders-table">
              <thead>
                <tr className="border-b border-line bg-sand/50 text-[11px] tracking-[0.06em] text-subtle">
                  <th scope="col" className="px-4 py-3 font-medium">订单号</th>
                  <th scope="col" className="px-4 py-3 font-medium">客人</th>
                  <th scope="col" className="px-4 py-3 font-medium">房型 / 间数</th>
                  <th scope="col" className="px-4 py-3 font-medium">入住 – 离店</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">金额</th>
                  <th scope="col" className="px-4 py-3 font-medium">状态</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {ordersQuery.data?.items.map((item: OrderSummary) => {
                  const canCheckIn =
                    item.status === 'confirmed' &&
                    today >= item.checkIn &&
                    today < item.checkOut;
                  return (
                    <tr
                      key={item.orderNo}
                      className="cursor-pointer border-b border-line/70 text-[12px] transition-colors last:border-b-0 hover:bg-sand/50"
                      onClick={() => openOrder(item.orderNo)}
                    >
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openOrder(item.orderNo);
                          }}
                          className="font-mono text-[11px] text-forest underline-offset-4 hover:underline"
                        >
                          {item.orderNo}
                        </button>
                        <p className="mt-0.5 text-[10px] text-subtle">
                          {SOURCE_LABEL[item.source]} · {formatDateTime(item.createdAt)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink">{item.guestName}</p>
                        <p className="text-[10px] text-subtle">{item.phoneMasked}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink">{item.roomTypeName}</p>
                        <p className="text-[10px] text-subtle">
                          {item.roomCount} 间 · {item.nights} 晚
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-moss">
                        {formatDateShort(item.checkIn)} – {formatDateShort(item.checkOut)}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-ink">
                        {formatMoney(item.totalCents)}
                      </td>
                      <td className="px-4 py-3">
                        <OrderStatusBadge status={item.status} testId={undefined} />
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(event) => event.stopPropagation()}>
                        <div className="flex items-center justify-end gap-2">
                          {canCheckIn ? (
                            <Link
                              to={`/staff/checkin?order=${encodeURIComponent(item.orderNo)}`}
                              className="inline-flex min-h-9 items-center gap-1 border border-line px-2 text-[10px] text-moss hover:border-brass hover:text-forest"
                            >
                              办理入住
                            </Link>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => openOrder(item.orderNo)}
                            className="inline-flex min-h-9 items-center gap-1 px-2 text-[10px] text-brass-text hover:underline"
                          >
                            详情
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-5 flex flex-col gap-3 md:hidden">
            {ordersQuery.data?.items.map((item: OrderSummary) => (
              <button
                key={item.orderNo}
                type="button"
                onClick={() => openOrder(item.orderNo)}
                className="border border-line bg-paper p-4 text-left"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="font-mono text-[12px] text-forest">{item.orderNo}</span>
                  <OrderStatusBadge status={item.status} testId={undefined} />
                </div>
                <p className="mt-2 text-[14px] text-ink">
                  {item.guestName}
                  <span className="ml-2 text-[11px] text-subtle">{item.phoneMasked}</span>
                </p>
                <p className="mt-1 text-[12px] text-moss">
                  {item.roomTypeName} · {item.roomCount} 间 · {item.nights} 晚
                </p>
                <div className="mt-2 flex items-center justify-between border-t border-line/70 pt-2 text-[11px] text-subtle">
                  <span>
                    {formatDateShort(item.checkIn)} – {formatDateShort(item.checkOut)}
                  </span>
                  <span className="tabular text-ink">{formatMoney(item.totalCents)}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="mt-5">
            <Pagination
              page={ordersQuery.data?.page ?? filters.page}
              totalPages={ordersQuery.data?.totalPages ?? 1}
              total={ordersQuery.data?.total ?? 0}
              onChange={(page) => updateParams({ page: String(page) }, false)}
            />
          </div>
        </>
      )}

      <Drawer
        open={Boolean(selectedOrderNo)}
        onClose={closeOrder}
        title={order?.orderNo ?? '订单详情'}
        eyebrow={order ? SOURCE_LABEL[order.source] : 'Order Detail'}
        testId="order-detail-drawer"
        footer={
          order ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {order.status === 'confirmed' ? (
                <>
                  {canCheckInByDate ? (
                    <Link
                      to={`/staff/checkin?order=${encodeURIComponent(order.orderNo)}`}
                      className="inline-flex min-h-11 items-center gap-2 border border-forest bg-forest px-4 text-[12px] text-paper"
                    >
                      <DoorOpen className="h-4 w-4" aria-hidden="true" />
                      办理入住
                    </Link>
                  ) : (
                    <span className="text-[11px] text-subtle">入住日当天起可办理入住</span>
                  )}
                  {canNoShowByDate ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setNoShowError('');
                        setNoShowNote('');
                        setNoShowOpen(true);
                      }}
                      icon={<LogOut className="h-4 w-4" />}
                    >
                      未到店
                    </Button>
                  ) : null}
                  {canCancelByDate ? (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setCancelError('');
                        setCancelReason('');
                        setCancelOpen(true);
                      }}
                      icon={<XCircle className="h-4 w-4" />}
                    >
                      取消订单
                    </Button>
                  ) : null}
                </>
              ) : null}
              {order.status === 'checked_in' ? (
                <Button
                  onClick={openCheckout}
                  icon={<LogOut className="h-4 w-4" />}
                  size="sm"
                >
                  办理退房
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" onClick={closeOrder}>
                关闭
              </Button>
            </div>
          ) : null
        }
      >
        {detailQuery.isPending ? (
          <div className="space-y-4 p-5" role="status" aria-live="polite">
            <span className="sr-only">正在加载订单详情</span>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : detailQuery.isError ? (
          <div className="p-5">
            <ErrorState
              title="订单详情没有加载出来"
              description={errorMessage(detailQuery.error)}
              onRetry={() => void detailQuery.refetch()}
              retrying={detailQuery.isFetching}
            />
          </div>
        ) : order ? (
          <div className="pb-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <OrderStatusBadge
                status={order.status}
                testId="order-status"
              />
              <p className="text-[11px] text-subtle">创建于 {formatDateTime(order.createdAt)}</p>
            </div>

            {actionError ? (
              <div className="px-5 pt-4">
                <InlineNotice tone="danger">{actionError}</InlineNotice>
              </div>
            ) : null}

            <section className="border-b border-line px-5 py-5" aria-labelledby="detail-guest">
              <h3 id="detail-guest" className="text-[16px] text-ink">
                客人信息
              </h3>
              <dl className="mt-3 grid gap-3 text-[12px] sm:grid-cols-2">
                <div className="flex items-start gap-2">
                  <UserRound aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 text-brass-text" />
                  <div>
                    <dt className="text-subtle">姓名</dt>
                    <dd className="text-ink">{order.guestName}</dd>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Phone aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 text-brass-text" />
                  <div>
                    <dt className="text-subtle">手机号</dt>
                    <dd className="text-ink">{order.phone ?? order.phoneMasked}</dd>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Mail aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 text-brass-text" />
                  <div>
                    <dt className="text-subtle">邮箱</dt>
                    <dd className="text-ink">{order.email ?? '未填写'}</dd>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <DoorOpen aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 text-brass-text" />
                  <div>
                    <dt className="text-subtle">预计到店</dt>
                    <dd className="text-ink">{order.arrivalTime ?? '未填写'}</dd>
                  </div>
                </div>
              </dl>
              {order.specialRequests ? (
                <p className="mt-3 bg-sand/60 px-3 py-2 text-[12px] leading-6 text-moss">
                  特殊需求：{order.specialRequests}
                </p>
              ) : null}
              {order.idNoMasked ? (
                <p className="mt-3 text-[11px] text-subtle">
                  证件：{order.idType ? `${order.idType} ` : ''}
                  <span className="font-mono">{order.idNoMasked}</span>
                </p>
              ) : null}
            </section>

            <section className="border-b border-line px-5 py-5" aria-labelledby="detail-stay">
              <h3 id="detail-stay" className="flex items-center gap-2 text-[16px] text-ink">
                <CalendarDays aria-hidden="true" className="h-4 w-4 text-brass-text" />
                入住信息
              </h3>
              <dl className="mt-3 space-y-2 text-[12px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-subtle">房型</dt>
                  <dd className="text-right text-ink">{order.roomTypeName}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-subtle">日期</dt>
                  <dd className="text-right text-ink">
                    {formatDateCN(order.checkIn)} – {formatDateCN(order.checkOut)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-subtle">间数 / 晚数 / 人数</dt>
                  <dd className="text-right text-ink">
                    {order.roomCount} 间 · {order.nights || nightsBetween(order.checkIn, order.checkOut)} 晚 ·{' '}
                    {order.adultCount} 成人
                    {order.childCount > 0 ? ` / ${order.childCount} 儿童` : ''}
                  </dd>
                </div>
                {order.assignedRooms.length > 0 ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-subtle">房间</dt>
                    <dd className="text-right text-ink">
                      {order.assignedRooms.map((room) => room.roomNo).join('、')}
                    </dd>
                  </div>
                ) : null}
                {order.checkedInAt ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-subtle">入住时间</dt>
                    <dd className="text-right text-ink">{formatDateTime(order.checkedInAt)}</dd>
                  </div>
                ) : null}
                {order.checkedOutAt ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-subtle">退房时间</dt>
                    <dd className="text-right text-ink">{formatDateTime(order.checkedOutAt)}</dd>
                  </div>
                ) : null}
                {order.cancelReason ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-subtle">取消原因</dt>
                    <dd className="text-right text-danger">{order.cancelReason}</dd>
                  </div>
                ) : null}
              </dl>
            </section>

            <section className="border-b border-line px-5 py-5" aria-labelledby="detail-fee">
              <h3 id="detail-fee" className="flex items-center gap-2 text-[16px] text-ink">
                <CreditCard aria-hidden="true" className="h-4 w-4 text-brass-text" />
                费用与支付
              </h3>
              <div className="mt-3">
                <PriceBreakdown
                  nightlyRates={order.nightlyRates}
                  roomCount={order.roomCount}
                  totalCents={order.totalCents}
                />
              </div>
              {order.payments.length === 0 ? (
                <p className="mt-3 text-[12px] text-subtle">暂无支付记录。</p>
              ) : (
                <ul className="mt-4 divide-y divide-line/70 border-t border-line/70">
                  {order.payments.map((payment) => (
                    <li key={payment.id} className="flex items-center justify-between gap-3 py-2 text-[12px]">
                      <span className="text-moss">
                        {PAYMENT_KIND_LABEL[payment.kind]} · {PAYMENT_METHOD_LABEL[payment.method]}
                        {payment.createdByName ? ` · ${payment.createdByName}` : ''}
                      </span>
                      <span className={`tabular ${payment.amountCents < 0 ? 'text-danger' : 'text-ink'}`}>
                        {payment.amountCents < 0 ? '退还 ' : ''}
                        {formatMoney(Math.abs(payment.amountCents))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-[12px]">
                <span className="text-subtle">已收合计（含押金）</span>
                <span className="tabular text-ink">{formatMoney(paymentTotal(order))}</span>
              </div>
            </section>

            <section className="border-b border-line px-5 py-5" aria-labelledby="detail-timeline">
              <h3 id="detail-timeline" className="text-[16px] text-ink">
                时间线
              </h3>
              {order.timeline.length === 0 ? (
                <p className="mt-2 text-[12px] text-subtle">暂无事件记录。</p>
              ) : (
                <ol className="mt-3 border-l border-line pl-5">
                  {order.timeline.map((event, index) => (
                    <li key={`${event.type}-${event.at}-${index}`} className="relative pb-4 last:pb-0">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-brass ring-4 ring-paper"
                      />
                      <p className="text-[12px] text-ink">{event.label || EVENT_LABEL[event.type]}</p>
                      <p className="mt-0.5 text-[10px] text-subtle">
                        {formatDateTime(event.at)}
                        {event.actorName ? ` · ${event.actorName}` : ''}
                      </p>
                      {event.note ? (
                        <p className="mt-1 text-[11px] leading-5 text-moss">{event.note}</p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="px-5 py-5">
              <h3 className="text-[16px] text-ink">取消规则</h3>
              <p className="mt-2 text-[12px] leading-6 text-moss">
                {order.cancellationPolicy || '入住日前可自助取消；入住当天起请联系前台。'}
              </p>
            </section>
          </div>
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={checkoutOpen}
        onClose={() => {
          if (checkoutMutation.isPending) return;
          setCheckoutOpen(false);
          setCheckoutError('');
        }}
        onConfirm={() => {
          if (checkoutNoteRequired) {
            setCheckoutError('尾款金额与参考差额不一致，请填写备注说明原因');
            return;
          }
          checkoutMutation.mutate();
        }}
        title="办理退房"
        description="核对房费与押金后记录尾款或退款。退房后房间转为「待清洁」，订单不可再取消。"
        confirmLabel="确认退房"
        cancelLabel="先不处理"
        tone="primary"
        loading={checkoutMutation.isPending}
        error={checkoutError}
        testId="checkout-dialog"
      >
        {order ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 border border-line bg-sand/40 p-3 text-[12px]">
              <div>
                <p className="text-subtle">订单总额</p>
                <p className="tabular mt-0.5 text-ink">{formatMoney(order.totalCents)}</p>
              </div>
              <div>
                <p className="text-subtle">已收押金</p>
                <p className="tabular mt-0.5 text-ink">{formatMoney(depositTotal(order))}</p>
              </div>
              <div>
                <p className="text-subtle">参考尾款</p>
                <p className="tabular mt-0.5 text-ink">{formatMoney(referenceFinal)}</p>
              </div>
              <div>
                <p className="text-subtle">当前填写</p>
                <p className="tabular mt-0.5 text-ink">
                  {enteredFinal === null ? '—' : formatSignedMoney(enteredFinal)}
                </p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                id="finalAmount"
                label="尾款金额（元）"
                required
                inputMode="decimal"
                value={finalAmount}
                onChange={(event) => {
                  setFinalAmount(event.target.value);
                  setCheckoutError('');
                }}
                error={
                  enteredFinal === null && finalAmount !== ''
                    ? '请输入有效金额'
                    : enteredFinal !== null && (enteredFinal < -1_000_000 || enteredFinal > 2_000_000)
                      ? '金额需在 -10,000 至 20,000 元之间'
                      : undefined
                }
                hint="负数表示退款"
              />
              <SelectField
                id="finalMethod"
                label="支付方式"
                value={finalMethod}
                onChange={(event) => setFinalMethod(event.target.value)}
              >
                <option value="wechat">微信</option>
                <option value="alipay">支付宝</option>
                <option value="card">银行卡</option>
                <option value="cash">现金</option>
              </SelectField>
            </div>
            <TextareaField
              id="checkoutNote"
              label={checkoutNoteRequired ? '差异说明（必填）' : '备注（选填）'}
              value={checkoutNote}
              onChange={(event) => {
                setCheckoutNote(event.target.value);
                setCheckoutError('');
              }}
              hint={
                checkoutNoteRequired
                  ? '尾款与参考差额不一致，请说明多退少补的原因。'
                  : '记录退款、加床或其他结算说明。'
              }
              counter={{ value: checkoutNote.length, max: 200 }}
              maxLength={200}
            />
          </div>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => {
          if (cancelMutation.isPending) return;
          setCancelOpen(false);
          setCancelError('');
        }}
        onConfirm={() => cancelMutation.mutate()}
        title="取消订单"
        description="仅待入住订单可由员工取消。取消后库存立即释放，订单不可恢复，并写入审计。"
        confirmLabel="确认取消订单"
        cancelLabel="返回"
        loading={cancelMutation.isPending}
        error={cancelError}
        testId="staff-cancel-dialog"
      >
        <TextareaField
          id="staffCancelReason"
          label="取消原因"
          required
          value={cancelReason}
          onChange={(event) => {
            setCancelReason(event.target.value);
            setCancelError('');
          }}
          hint="2–200 个字符，将写入订单事件与审计。"
          counter={{ value: cancelReason.length, max: 200 }}
          maxLength={200}
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={noShowOpen}
        onClose={() => {
          if (noShowMutation.isPending) return;
          setNoShowOpen(false);
          setNoShowError('');
        }}
        onConfirm={() => noShowMutation.mutate()}
        title="登记未到店"
        description="订单将变为「未到店」，全部间夜库存释放，不计入营收。此操作不可恢复，且入住日当天起才可登记。"
        confirmLabel="确认未到店"
        cancelLabel="返回"
        loading={noShowMutation.isPending}
        error={noShowError}
        testId="no-show-dialog"
      >
        <TextField
          id="noShowNote"
          label="备注（选填）"
          value={noShowNote}
          onChange={(event) => {
            setNoShowNote(event.target.value);
            setNoShowError('');
          }}
          hint="如「电话未接通」「客人未到店」"
          maxLength={200}
        />
      </ConfirmDialog>
    </div>
  );
}

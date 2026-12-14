import { useEffect, useMemo } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  LogOut,
  Moon,
  RefreshCw,
  Ticket,
  Users,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrderStatus } from '@hotel/contract';
import { getGuestOrders, guestLogout } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import { useGuestAuth } from '../../hooks/useGuestAuth';
import { usePageMeta } from '../../hooks/usePageMeta';
import {
  formatDateCN,
  formatDateTime,
  formatDateShort,
  todayISO,
} from '../../lib/dates';
import { formatMoney } from '../../lib/format';
import { ApiError, errorMessage, isUnauthorized } from '../../lib/api';
import { OrderStatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Pagination, SegmentedControl } from '../../components/ui/Controls';
import {
  EmptyState,
  ErrorState,
  ListSkeleton,
  Skeleton,
} from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

const PAGE_SIZE = 6;

const statusOptions: { value: string; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'confirmed', label: '待入住' },
  { value: 'checked_in', label: '在住' },
  { value: 'checked_out', label: '已退房' },
  { value: 'cancelled', label: '已取消' },
  { value: 'no_show', label: '未到店' },
];

const guestStatuses = new Set(statusOptions.map((option) => option.value));

export function OrdersPage() {
  usePageMeta(
    '我的预定 · 屿居 YUJU HOTEL',
    '登录后查看全部预定，按状态筛选，进入详情取消订单或调整入住日期与间数。',
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const auth = useGuestAuth();
  const today = todayISO();

  const statusParam = searchParams.get('status') ?? 'all';
  const status = guestStatuses.has(statusParam) ? statusParam : 'all';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const legacyOrderNo = searchParams.get('orderNo');

  const ordersQuery = useQuery({
    queryKey: queryKeys.guestOrders({
      status: status === 'all' ? undefined : (status as OrderStatus),
      page,
      pageSize: PAGE_SIZE,
    }),
    queryFn: () =>
      getGuestOrders({
        status: status === 'all' ? undefined : (status as OrderStatus),
        page,
        pageSize: PAGE_SIZE,
      }),
    enabled: Boolean(auth.user),
    placeholderData: (previous) => previous,
  });

  const logoutMutation = useMutation({
    mutationFn: guestLogout,
    onSuccess: () => {
      queryClient.setQueryData(queryKeys.guestAuth, null);
      queryClient.removeQueries({ queryKey: ['guest-orders'] });
      queryClient.removeQueries({ queryKey: ['guest-order'] });
      toast.success('已退出登录', '下次可在登录页重新进入');
      navigate('/login?next=%2Forders', { replace: true });
    },
    onError: (error) => {
      // 退出失败时不假装成功，保留页面让用户重试。
      toast.error('退出没有完成', errorMessage(error));
    },
  });

  const setStatus = (value: string): void => {
    const next = new URLSearchParams(searchParams);
    if (value === 'all') next.delete('status');
    else next.set('status', value);
    next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const setPage = (nextPage: number): void => {
    const next = new URLSearchParams(searchParams);
    if (nextPage <= 1) next.delete('page');
    else next.set('page', String(nextPage));
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (!auth.isPending && !auth.isError && auth.user === null) {
      navigate(`/login?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`, {
        replace: true,
      });
    }
  }, [auth.isError, auth.isPending, auth.user, location.pathname, location.search, navigate]);

  const currentLabel = useMemo(
    () => statusOptions.find((option) => option.value === status)?.label ?? '全部',
    [status],
  );

  if (legacyOrderNo) {
    return <Navigate to={`/orders/${encodeURIComponent(legacyOrderNo)}`} replace />;
  }

  if (ordersQuery.isError && isUnauthorized(ordersQuery.error)) {
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`}
        replace
      />
    );
  }

  if (auth.isPending) {
    return (
      <div className="container-editorial py-12" role="status" aria-live="polite">
        <span className="sr-only">正在确认登录状态</span>
        <Skeleton className="h-3 w-32" />
        <Skeleton className="mt-4 h-10 w-56" />
        <div className="mt-8">
          <ListSkeleton rows={4} />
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
      <div className="container-editorial py-20" role="status" aria-live="polite">
        <p className="text-[13px] text-moss">正在前往登录…</p>
      </div>
    );
  }

  return (
    <div className="container-editorial max-w-5xl py-8 md:py-14">
      <div className="flex flex-wrap items-start justify-between gap-5 border-b border-line pb-6">
        <div>
          <p className="label-caps text-brass-text">My Reservations</p>
          <h1 className="mt-2 text-[34px] leading-tight text-ink md:text-[46px]">我的预定</h1>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-moss">
            <span className="inline-flex items-center gap-1.5">
              <Ticket aria-hidden="true" className="h-3.5 w-3.5 text-brass-text" />
              已登录 {auth.user.phoneMasked}
            </span>
            <span aria-hidden="true" className="text-line">
              ·
            </span>
            <span>共 {ordersQuery.data?.total ?? 0} 笔订单</span>
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => logoutMutation.mutate()}
          loading={logoutMutation.isPending}
          icon={<LogOut className="h-3.5 w-3.5" />}
        >
          退出登录
        </Button>
      </div>

      <div className="mt-6 flex flex-col gap-4">
        <SegmentedControl
          options={statusOptions}
          value={status}
          onChange={setStatus}
          label="按订单状态筛选"
          className="w-full overflow-x-auto"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-subtle">
            {currentLabel === '全部' ? '全部行程' : currentLabel}
            {ordersQuery.data ? ` · 第 ${ordersQuery.data.page} / ${ordersQuery.data.totalPages} 页` : ''}
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void ordersQuery.refetch()}
            loading={ordersQuery.isFetching}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            刷新
          </Button>
        </div>
      </div>

      {ordersQuery.isPending ? (
        <div className="mt-4">
          <ListSkeleton rows={4} />
        </div>
      ) : ordersQuery.isError ? (
        <ErrorState
          className="mt-4"
          title="订单没有加载出来"
          description={errorMessage(ordersQuery.error)}
          requestId={
            ordersQuery.error instanceof ApiError ? ordersQuery.error.requestId : undefined
          }
          onRetry={() => void ordersQuery.refetch()}
          retrying={ordersQuery.isFetching}
        />
      ) : (ordersQuery.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          className="mt-4"
          title={status === 'all' ? '还没有预定' : `没有${currentLabel}的订单`}
          description={
            status === 'all'
              ? '选一个日期，挑一间房住下来。三十间客房，总有一间适合这次停留。'
              : '可以切换状态查看其他行程。'
          }
          action={
            status === 'all' ? (
              <Link
                to="/rooms"
                className="inline-flex min-h-11 items-center gap-2 border border-forest bg-forest px-4 text-[12px] text-paper"
              >
                看看客房
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => setStatus('all')}>
                查看全部
              </Button>
            )
          }
        />
      ) : (
        <>
          <ul className="mt-4 space-y-3" data-testid="guest-orders-list">
            {ordersQuery.data?.items.map((order) => {
              const canAct = order.status === 'confirmed' && today < order.checkIn;
              return (
                <li key={order.orderNo}>
                  <Link
                    to={`/orders/${encodeURIComponent(order.orderNo)}`}
                    className="group block border border-line bg-paper transition-colors hover:border-brass"
                  >
                    <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-stretch sm:gap-5 sm:p-5">
                      <div className="flex items-center justify-between gap-3 border-b border-line/70 pb-3 sm:w-32 sm:flex-col sm:items-start sm:justify-center sm:border-b-0 sm:border-r sm:pb-0 sm:pr-5">
                        <div>
                          <p className="text-[11px] tracking-[0.08em] text-subtle">入住</p>
                          <p className="mt-0.5 text-[16px] leading-tight text-ink">
                            {formatDateShort(order.checkIn)}
                          </p>
                          <p className="mt-1 flex items-center gap-1 text-[10px] text-subtle">
                            <Moon aria-hidden="true" className="h-3 w-3 text-brass-text" />
                            {order.nights} 晚
                          </p>
                        </div>
                        <OrderStatusBadge status={order.status} testId={undefined} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] tracking-[0.03em] text-forest">
                            {order.orderNo}
                          </span>
                          <span aria-hidden="true" className="text-line">·</span>
                          <span className="text-[10px] text-subtle">
                            {formatDateTime(order.createdAt)}
                          </span>
                        </div>
                        <h2 className="mt-1.5 text-[20px] leading-tight text-ink">
                          {order.roomTypeName}
                        </h2>
                        <p className="mt-1 text-[12px] text-moss">
                          {formatDateCN(order.checkIn)} – {formatDateCN(order.checkOut)}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-subtle">
                          <span className="inline-flex items-center gap-1">
                            <Users aria-hidden="true" className="h-3 w-3" />
                            {order.roomCount} 间 · {order.adultCount} 成人
                            {order.childCount > 0 ? ` / ${order.childCount} 儿童` : ''}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays aria-hidden="true" className="h-3 w-3" />
                            {order.guestName}
                          </span>
                          {canAct ? (
                            <span className="text-success">入住日前可调整或取消</span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-end justify-between gap-3 border-t border-line/70 pt-3 sm:flex-col sm:items-end sm:justify-between sm:border-t-0 sm:pt-0">
                        <div className="text-left sm:text-right">
                          <p className="text-[10px] text-subtle">订单总额</p>
                          <p className="tabular mt-0.5 text-[22px] leading-none text-ink">
                            {formatMoney(order.totalCents)}
                          </p>
                        </div>
                        <span className="inline-flex min-h-9 items-center gap-1 text-[11px] text-brass-text group-hover:text-forest">
                          查看详情
                          <ArrowRight
                            aria-hidden="true"
                            className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                          />
                        </span>
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="mt-6">
            <Pagination
              page={ordersQuery.data?.page ?? page}
              totalPages={ordersQuery.data?.totalPages ?? 1}
              total={ordersQuery.data?.total ?? 0}
              onChange={setPage}
            />
          </div>
        </>
      )}
    </div>
  );
}

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BedDouble,
  CalendarArrowDown,
  CalendarArrowUp,
  CircleDollarSign,
  Clock3,
  DoorOpen,
  RefreshCw,
  Users,
} from 'lucide-react';
import { getDashboard, getRoomBoard } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import { formatDateCN, formatDateShort, hourInShanghai, todayISO } from '../../lib/dates';
import { formatMoney, formatPercent } from '../../lib/format';
import { errorMessage } from '../../lib/api';
import { ROLE_LABEL, ROOM_STATUS_META, orderStatusMeta } from '../../lib/status';
import { usePageMeta } from '../../hooks/usePageMeta';
import { useStaffUser } from '../../components/layout/StaffLayout';
import { OccupancyRing, TrendChart } from '../../components/charts/Charts';
import { OrderStatusBadge } from '../../components/ui/Badge';
import { ErrorState, Skeleton } from '../../components/ui/Feedback';
import { StatusLegend } from '../../components/ui/Badge';
import { IconButton } from '../../components/ui/Button';
import { cn } from '../../lib/cn';
import type { DashboardOrderRef, RoomBoardItem } from '@hotel/contract';

function greeting(): string {
  const hour = hourInShanghai();
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

function StatCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon: ReactNode;
}) {
  return (
    <div className="border border-line bg-paper p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12px] tracking-[0.04em] text-subtle">{label}</p>
        <span aria-hidden="true" className="text-brass-text">
          {icon}
        </span>
      </div>
      <p className="tabular mt-3 font-display text-[30px] leading-none text-ink md:text-[34px]">
        {value}
      </p>
      <p className="mt-2 text-[10px] leading-5 text-subtle">{hint}</p>
    </div>
  );
}

function ArrivalRow({ item }: { item: DashboardOrderRef }) {
  const meta = orderStatusMeta(item.status);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 py-3 last:border-b-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] text-ink">{item.guestName}</span>
          <OrderStatusBadge status={item.status} testId={undefined} />
        </div>
        <p className="mt-1 text-[11px] text-subtle">
          {item.roomTypeName} · {item.roomCount} 间 · {item.phoneMasked} · 离店{' '}
          {formatDateShort(item.checkOut)}
        </p>
      </div>
      {item.status === 'confirmed' ? (
        <Link
          to={`/staff/checkin?order=${encodeURIComponent(item.orderNo)}`}
          className="inline-flex min-h-10 items-center gap-1.5 border border-line px-3 text-[11px] text-moss transition-colors hover:border-brass hover:text-forest"
        >
          <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
          办理入住
        </Link>
      ) : (
        <span className="text-[11px] text-subtle">{meta.label}</span>
      )}
    </li>
  );
}

function FloorTiles({ rooms }: { rooms: RoomBoardItem[] }) {
  const floors = Array.from(new Set(rooms.map((room) => room.floor))).sort((a, b) => a - b);
  return (
    <div className="space-y-4">
      {floors.map((floor) => {
        const list = rooms.filter((room) => room.floor === floor);
        return (
          <div key={floor}>
            <div className="flex items-baseline justify-between">
              <span className="label-caps text-subtle">{floor} 层</span>
              <span className="text-[10px] text-subtle">
                {list[0]?.roomTypeName ?? ''} · {list.length} 间
              </span>
            </div>
            <div className="mt-2 grid grid-cols-5 gap-1.5 sm:grid-cols-6">
              {list.map((room) => {
                const meta = ROOM_STATUS_META[room.status];
                return (
                  <Link
                    key={room.id}
                    to="/staff/rooms"
                    title={`${room.roomNo} ${room.roomTypeName} · ${meta.label}${
                      room.currentOrder ? ` · ${room.currentOrder.guestName}` : ''
                    }`}
                    aria-label={`${room.roomNo} ${room.roomTypeName}，${meta.label}${
                      room.currentOrder ? `，在住客人 ${room.currentOrder.guestName}` : ''
                    }`}
                    className={cn(
                      'flex min-h-11 items-center justify-center border text-[11px] tabular transition-colors hover:border-brass',
                      room.status === 'available' && 'border-success/30 bg-success/[0.06] text-success',
                      room.status === 'occupied' && 'border-brass/45 bg-brass/15 text-brass-text',
                      room.status === 'cleaning' && 'border-bluegray/30 bg-bluegray/[0.07] text-bluegray-text room-cleaning',
                      room.status === 'maintenance' && 'border-clay/40 text-danger room-maintenance',
                    )}
                  >
                    {room.roomNo}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CompactOrderList({
  items,
  emptyLabel,
}: {
  items: DashboardOrderRef[];
  emptyLabel: string;
}) {
  if (items.length === 0) {
    return <p className="py-6 text-center text-[12px] text-subtle">{emptyLabel}</p>;
  }
  return (
    <ul className="divide-y divide-line/70">
      {items.map((item) => (
        <li key={item.orderNo} className="flex items-center justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-[13px] text-ink">{item.guestName}</p>
            <p className="truncate text-[10px] text-subtle">
              {item.roomTypeName} · {item.roomCount} 间 · {formatDateShort(item.checkIn)}–{' '}
              {formatDateShort(item.checkOut)}
            </p>
          </div>
          <Link
            to={`/staff/orders?keyword=${encodeURIComponent(item.orderNo)}`}
            className="shrink-0 text-[11px] text-brass-text hover:underline"
          >
            详情
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function DashboardPage() {
  usePageMeta('今日看板 · 屿居员工工作台', '屿居员工今日经营看板：到店、离店、在住、房态与 7 日趋势。');
  const user = useStaffUser();
  const dashboardQuery = useQuery({
    queryKey: queryKeys.dashboard,
    queryFn: getDashboard,
    staleTime: 15_000,
  });
  const roomsQuery = useQuery({
    queryKey: queryKeys.rooms,
    queryFn: getRoomBoard,
    staleTime: 15_000,
  });

  const data = dashboardQuery.data;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-8 md:py-8" data-testid="dashboard">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="label-caps text-brass-text">Today / 今日</p>
          <h1 className="mt-2 text-[30px] leading-tight text-ink md:text-[36px]">
            {greeting()}，{user.displayName}
          </h1>
          <p className="mt-2 text-[12px] text-subtle">
            {data ? formatDateCN(data.date) : formatDateCN(todayISO())} · 当班：
            {ROLE_LABEL[user.role]} · 数据按酒店本地时间统计
          </p>
        </div>
        <div className="flex items-center gap-2">
          <IconButton
            label="刷新看板"
            onClick={() => {
              void dashboardQuery.refetch();
              void roomsQuery.refetch();
            }}
            className="border border-line bg-paper"
          >
            <RefreshCw
              className={cn('h-4 w-4', dashboardQuery.isFetching && 'animate-spin-slow')}
              aria-hidden="true"
            />
          </IconButton>
          <Link
            to="/staff/checkin"
            className="inline-flex min-h-11 items-center gap-2 border border-forest bg-forest px-4 text-[12px] tracking-[0.04em] text-paper transition-colors hover:bg-ink"
          >
            <DoorOpen className="h-4 w-4" aria-hidden="true" />
            办理入住
          </Link>
        </div>
      </div>

      {dashboardQuery.isPending ? (
        <div className="mt-6 grid gap-4 lg:grid-cols-12" role="status" aria-live="polite">
          <span className="sr-only">正在加载今日看板</span>
          <Skeleton className="h-72 lg:col-span-5" />
          <div className="grid grid-cols-2 gap-4 lg:col-span-7">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        </div>
      ) : dashboardQuery.isError ? (
        <ErrorState
          className="mt-6"
          title="今日数据没有加载出来"
          description={errorMessage(dashboardQuery.error)}
          onRetry={() => void dashboardQuery.refetch()}
          retrying={dashboardQuery.isFetching}
        />
      ) : data ? (
        <>
          <div className="mt-6 grid gap-4 lg:grid-cols-12">
            <section
              aria-labelledby="occupancy-title"
              className="border border-line bg-paper p-5 lg:col-span-5"
            >
              <div className="flex items-baseline justify-between">
                <h2 id="occupancy-title" className="text-[18px] text-ink">
                  入住率
                </h2>
                <span className="text-[10px] tracking-[0.08em] text-subtle">实时</span>
              </div>
              <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
                <OccupancyRing
                  occupied={data.occupancy.occupiedRooms}
                  sellable={data.occupancy.sellableRooms}
                  rate={data.occupancy.rate}
                />
                <dl className="w-full space-y-4 sm:w-auto sm:pr-2">
                  <div>
                    <dt className="text-[10px] tracking-[0.08em] text-subtle">在住房间</dt>
                    <dd className="tabular mt-0.5 font-display text-[26px] text-ink">
                      {data.inHouse.roomCount}
                      <span className="ml-1 text-[11px] text-subtle">间</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] tracking-[0.08em] text-subtle">在住客人</dt>
                    <dd className="tabular mt-0.5 font-display text-[26px] text-ink">
                      {data.inHouse.guestCount}
                      <span className="ml-1 text-[11px] text-subtle">位</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] tracking-[0.08em] text-subtle">可售房间</dt>
                    <dd className="tabular mt-0.5 font-display text-[26px] text-ink">
                      {data.occupancy.sellableRooms}
                      <span className="ml-1 text-[11px] text-subtle">间</span>
                    </dd>
                  </div>
                </dl>
              </div>
              <p className="mt-3 text-[10px] leading-5 text-subtle">
                占用 {data.roomStatus.occupied} · 可用 {data.roomStatus.available} · 待清洁{' '}
                {data.roomStatus.cleaning} · 维修 {data.roomStatus.maintenance}
              </p>
            </section>

            <div className="grid grid-cols-2 gap-4 lg:col-span-7">
              <StatCard
                label="今日营收"
                value={formatMoney(data.revenueTodayCents)}
                hint="按今日新增支付流水（押金 + 尾款）"
                icon={<CircleDollarSign className="h-4 w-4" />}
              />
              <StatCard
                label="今日新增预定"
                value={`${data.bookingsToday}`}
                hint="含官网、电话与散客"
                icon={<CalendarArrowUp className="h-4 w-4" />}
              />
              <StatCard
                label="今日到店"
                value={`${data.arrivals.checkedIn} / ${data.arrivals.expected}`}
                hint="已入住 / 应到店"
                icon={<DoorOpen className="h-4 w-4" />}
              />
              <StatCard
                label="今日离店"
                value={`${data.departures.checkedOut} / ${data.departures.expected}`}
                hint="已退房 / 应离店"
                icon={<CalendarArrowDown className="h-4 w-4" />}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border border-line bg-paper px-5 py-3 text-[11px] text-subtle">
            <span>
              今日取消 <span className="tabular text-ink">{data.cancellationsToday}</span>
            </span>
            <span>
              未到店 <span className="tabular text-ink">{data.noShowsToday}</span>
            </span>
            <span className="text-subtle/80">
              看板营收按支付流水统计，日报营收按房费快照统计，两者口径不同。
            </span>
          </div>

          <div className="mt-6 grid gap-4 xl:grid-cols-12">
            <section className="border border-line bg-paper p-5 xl:col-span-7" aria-labelledby="arrivals-title">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 id="arrivals-title" className="text-[18px] text-ink">
                    今日到店
                  </h2>
                  <p className="mt-0.5 text-[10px] text-subtle">
                    预计 {data.arrivals.expected} 间，已入住 {data.arrivals.checkedIn} 间
                  </p>
                </div>
                <Link
                  to="/staff/orders?status=confirmed"
                  className="inline-flex min-h-10 items-center gap-1 text-[11px] text-brass-text hover:underline"
                >
                  全部订单
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
              {data.arrivals.list.length === 0 ? (
                <p className="py-10 text-center text-[12px] text-subtle">今天没有应到店的订单。</p>
              ) : (
                <ul className="mt-3">
                  {data.arrivals.list.map((item) => (
                    <ArrivalRow key={item.orderNo} item={item} />
                  ))}
                </ul>
              )}
            </section>

            <section className="border border-line bg-paper p-5 xl:col-span-5" aria-labelledby="room-overview-title">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="room-overview-title" className="flex items-center gap-2 text-[18px] text-ink">
                    <BedDouble aria-hidden="true" className="h-4 w-4 text-brass-text" />
                    房态概览
                  </h2>
                  <p className="mt-0.5 text-[10px] text-subtle">30 间房 · 点击查看房态看板</p>
                </div>
                <Link
                  to="/staff/rooms"
                  className="inline-flex min-h-10 items-center gap-1 text-[11px] text-brass-text hover:underline"
                >
                  管理房态
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
              <div className="mt-4">
                {roomsQuery.isPending ? (
                  <Skeleton className="h-40 w-full" />
                ) : roomsQuery.isError ? (
                  <p className="text-[12px] text-danger">
                    房态加载失败，可在房态页重试。
                  </p>
                ) : roomsQuery.data ? (
                  <FloorTiles rooms={roomsQuery.data.items} />
                ) : null}
              </div>
              <div className="mt-4 border-t border-line pt-3">
                <StatusLegend />
              </div>
            </section>
          </div>

          <section className="mt-6 border border-line bg-paper p-5" aria-labelledby="trend-title">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 id="trend-title" className="flex items-center gap-2 text-[18px] text-ink">
                  <Clock3 aria-hidden="true" className="h-4 w-4 text-brass-text" />
                  最近 7 天
                </h2>
                <p className="mt-0.5 text-[10px] text-subtle">入住率与当日支付流水</p>
              </div>
              <p className="text-[10px] text-subtle">
                今日入住率 {formatPercent(data.occupancy.rate)}
              </p>
            </div>
            <div className="mt-4">
              <TrendChart points={data.trend} />
            </div>
          </section>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <section className="border border-line bg-paper p-5" aria-labelledby="departures-title">
              <div className="flex items-center justify-between gap-3">
                <h2 id="departures-title" className="flex items-center gap-2 text-[18px] text-ink">
                  <CalendarArrowDown aria-hidden="true" className="h-4 w-4 text-brass-text" />
                  今日离店
                </h2>
                <span className="text-[10px] text-subtle">
                  {data.departures.checkedOut} / {data.departures.expected}
                </span>
              </div>
              <div className="mt-3">
                <CompactOrderList
                  items={data.departures.list}
                  emptyLabel="今天没有应离店的订单。"
                />
              </div>
            </section>
            <section className="border border-line bg-paper p-5" aria-labelledby="inhouse-title">
              <div className="flex items-center justify-between gap-3">
                <h2 id="inhouse-title" className="flex items-center gap-2 text-[18px] text-ink">
                  <Users aria-hidden="true" className="h-4 w-4 text-brass-text" />
                  在住概况
                </h2>
                <span className="text-[10px] text-subtle">
                  {data.inHouse.roomCount} 间 · {data.inHouse.guestCount} 位
                </span>
              </div>
              <div className="mt-3">
                <CompactOrderList items={data.inHouse.list} emptyLabel="当前没有在住订单。" />
              </div>
            </section>
          </div>
        </>
      ) : null}

      {dashboardQuery.isFetching && data ? (
        <p className="mt-4 text-right text-[10px] text-subtle" role="status">
          正在刷新数据…
        </p>
      ) : null}
    </div>
  );
}

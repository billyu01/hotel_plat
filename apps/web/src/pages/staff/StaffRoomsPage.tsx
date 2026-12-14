import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BedDouble,
  Brush,
  Check,
  ClipboardList,
  Hammer,
  RefreshCw,
  Wrench,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RoomBoardItem, RoomBoardResponse, RoomStatus } from '@hotel/contract';
import { getRoomBoard, updateRoomStatus } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import { formatDateShort } from '../../lib/dates';
import { errorMessage } from '../../lib/api';
import { ROOM_STATUS_META, roomStatusMeta } from '../../lib/status';
import { usePageMeta } from '../../hooks/usePageMeta';
import { RoomStatusBadge, StatusLegend } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Drawer, ConfirmDialog } from '../../components/ui/Overlay';
import { TextField } from '../../components/ui/Field';
import { EmptyState, ErrorState, InlineNotice, Skeleton } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';

type FilterStatus = 'all' | RoomStatus;

const statusFilters: { value: FilterStatus; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'available', label: '可用' },
  { value: 'occupied', label: '占用' },
  { value: 'cleaning', label: '待清洁' },
  { value: 'maintenance', label: '维修' },
];

function summarize(items: RoomBoardItem[]): RoomBoardResponse['summary'] {
  const summary = {
    available: 0,
    occupied: 0,
    cleaning: 0,
    maintenance: 0,
    total: items.length,
  };
  for (const room of items) summary[room.status] += 1;
  return summary;
}

function tileTone(status: RoomStatus): string {
  switch (status) {
    case 'available':
      return 'border-success/30 bg-success/[0.05] hover:border-brass';
    case 'occupied':
      return 'border-brass/40 bg-brass/10 hover:border-brass';
    case 'cleaning':
      return 'border-bluegray/30 bg-bluegray/[0.05] room-cleaning hover:border-brass';
    case 'maintenance':
      return 'border-clay/40 bg-clay/[0.04] room-maintenance hover:border-brass';
  }
}

export function StaffRoomsPage() {
  usePageMeta('房态看板 · 屿居员工工作台', '查看 30 间客房的可用、占用、待清洁与维修状态，并登记维修或完成清洁。');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [floor, setFloor] = useState<'all' | number>('all');
  const [status, setStatus] = useState<FilterStatus>('all');
  const [selected, setSelected] = useState<RoomBoardItem | null>(null);
  const [dialog, setDialog] = useState<{ room: RoomBoardItem; action: 'maintenance' | 'restore' } | null>(
    null,
  );
  const [note, setNote] = useState('');
  const [actionError, setActionError] = useState('');

  const roomsQuery = useQuery({
    queryKey: queryKeys.rooms,
    queryFn: getRoomBoard,
    staleTime: 15_000,
  });

  const items = roomsQuery.data?.items ?? [];
  const summary = roomsQuery.data?.summary ?? summarize(items);

  const floors = useMemo(
    () => Array.from(new Set(items.map((room) => room.floor))).sort((a, b) => a - b),
    [items],
  );

  const filtered = useMemo(
    () =>
      items.filter(
        (room) =>
          (floor === 'all' || room.floor === floor) &&
          (status === 'all' || room.status === status),
      ),
    [items, floor, status],
  );

  const grouped = useMemo(() => {
    const map = new Map<number, RoomBoardItem[]>();
    for (const room of filtered) {
      const list = map.get(room.floor) ?? [];
      list.push(room);
      map.set(room.floor, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a - b);
  }, [filtered]);

  const updateCache = (updated: RoomBoardItem): void => {
    queryClient.setQueryData<RoomBoardResponse>(queryKeys.rooms, (current) => {
      if (!current) return current;
      const nextItems = current.items.map((room) => (room.id === updated.id ? updated : room));
      return { ...current, items: nextItems, summary: summarize(nextItems) };
    });
  };

  const statusMutation = useMutation({
    mutationFn: (input: {
      room: RoomBoardItem;
      status: 'available' | 'cleaning' | 'maintenance';
      note?: string;
    }) => updateRoomStatus(input.room.id, input.status, input.note),
    onSuccess: (updated) => {
      updateCache(updated);
      setSelected(updated);
      setDialog(null);
      setNote('');
      setActionError('');
      toast.success(
        `房间 ${updated.roomNo} 已更新`,
        `当前状态：${ROOM_STATUS_META[updated.status].label}`,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
    },
    onError: (error) => {
      setActionError(errorMessage(error));
    },
  });

  const requestAction = (room: RoomBoardItem, nextStatus: 'available' | 'cleaning' | 'maintenance'): void => {
    setActionError('');
    setNote('');
    if (nextStatus === 'maintenance') {
      setDialog({ room, action: 'maintenance' });
      return;
    }
    if (room.status === 'maintenance') {
      setDialog({ room, action: 'restore' });
      return;
    }
    statusMutation.mutate({ room, status: nextStatus });
  };

  const confirmAction = (): void => {
    if (!dialog) return;
    statusMutation.mutate({
      room: dialog.room,
      status: dialog.action === 'maintenance' ? 'maintenance' : 'available',
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  };

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-8 md:py-8" data-testid="rooms-board">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <p className="label-caps text-brass-text">Rooms / 房态</p>
          <h1 className="mt-2 text-[30px] leading-tight text-ink md:text-[36px]">房态看板</h1>
          <p className="mt-2 text-[12px] text-subtle">
            30 间客房，按楼层与房号排序。维修房不计入可售，也不可分配入住。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void roomsQuery.refetch()}
            loading={roomsQuery.isFetching}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            刷新
          </Button>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => setStatus('all')}
          aria-pressed={status === 'all'}
          className={cn(
            'border bg-paper p-4 text-left transition-colors hover:border-brass',
            status === 'all' ? 'border-brass bg-brass/[0.06]' : 'border-line',
          )}
        >
          <p className="text-[11px] text-subtle">全部房间</p>
          <p className="tabular mt-1 font-display text-[28px] text-ink">{summary.total}</p>
        </button>
        {(Object.keys(ROOM_STATUS_META) as RoomStatus[]).map((key) => {
          const meta = ROOM_STATUS_META[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => setStatus(key)}
              aria-pressed={status === key}
              className={cn(
                'border bg-paper p-4 text-left transition-colors hover:border-brass',
                status === key ? 'border-brass bg-brass/[0.06]' : 'border-line',
              )}
            >
              <p className="flex items-center gap-1.5 text-[11px] text-subtle">
                <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', meta.dot)} />
                {meta.label}
              </p>
              <p className="tabular mt-1 font-display text-[28px] text-ink">{summary[key]}</p>
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border border-line bg-paper px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-subtle">楼层</span>
          <button
            type="button"
            onClick={() => setFloor('all')}
            aria-pressed={floor === 'all'}
            className={cn(
              'min-h-11 border px-3 text-[12px] transition-colors',
              floor === 'all'
                ? 'border-forest bg-forest text-paper'
                : 'border-line text-moss hover:border-brass',
            )}
          >
            全部
          </button>
          {floors.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFloor(value)}
              aria-pressed={floor === value}
              className={cn(
                'min-h-11 border px-3 text-[12px] transition-colors',
                floor === value
                  ? 'border-forest bg-forest text-paper'
                  : 'border-line text-moss hover:border-brass',
              )}
            >
              {value} 层
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-subtle">状态</span>
          {statusFilters.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setStatus(option.value)}
              aria-pressed={status === option.value}
              className={cn(
                'min-h-11 border px-3 text-[12px] transition-colors',
                status === option.value
                  ? 'border-forest bg-forest text-paper'
                  : 'border-line text-moss hover:border-brass',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between gap-3">
        <StatusLegend />
        <p className="text-[11px] text-subtle">显示 {filtered.length} 间</p>
      </div>

      {roomsQuery.isPending ? (
        <div className="mt-4 space-y-4" role="status" aria-live="polite">
          <span className="sr-only">正在加载房态</span>
          <Skeleton className="h-6 w-40" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 12 }, (_, index) => (
              <Skeleton key={index} className="h-24" />
            ))}
          </div>
        </div>
      ) : roomsQuery.isError ? (
        <ErrorState
          className="mt-5"
          title="房态没有加载出来"
          description={errorMessage(roomsQuery.error)}
          onRetry={() => void roomsQuery.refetch()}
          retrying={roomsQuery.isFetching}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          className="mt-5"
          title="当前筛选没有房间"
          description="可以切换楼层或状态筛选，查看其他房间。"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setFloor('all');
                setStatus('all');
              }}
            >
              清除筛选
            </Button>
          }
        />
      ) : (
        <div className="mt-4 space-y-6">
          {grouped.map(([floorNumber, rooms]) => (
            <section key={floorNumber} aria-labelledby={`floor-${floorNumber}`}>
              <div className="flex items-baseline justify-between">
                <h2 id={`floor-${floorNumber}`} className="label-caps text-brass-text">
                  {floorNumber} 层
                </h2>
                <p className="text-[10px] text-subtle">
                  {rooms[0]?.roomTypeName ?? ''} · {rooms.length} 间
                </p>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {rooms.map((room) => {
                  const meta = roomStatusMeta(room.status);
                  return (
                    <button
                      key={room.id}
                      type="button"
                      data-testid="room-tile"
                      onClick={() => {
                        setSelected(room);
                        setActionError('');
                      }}
                      aria-label={`${room.roomNo} ${room.roomTypeName}，${meta.label}${
                        room.currentOrder ? `，在住客人 ${room.currentOrder.guestName}` : ''
                      }`}
                      className={cn(
                        'flex min-h-24 flex-col justify-between border p-3 text-left transition-colors',
                        tileTone(room.status),
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="tabular font-display text-[22px] leading-none text-ink">
                          {room.roomNo}
                        </span>
                        <span className="text-[10px] text-subtle">{room.floor}F</span>
                      </div>
                      <div>
                        <p className="truncate text-[10px] text-subtle">{room.roomTypeName}</p>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <RoomStatusBadge status={room.status} />
                          {room.currentOrder ? (
                            <span className="truncate text-[10px] text-moss">
                              {room.currentOrder.guestName}
                            </span>
                          ) : null}
                        </div>
                        {room.currentOrder ? (
                          <p className="mt-1 text-[9px] text-subtle">
                            离店 {formatDateShort(room.currentOrder.checkOut)}
                          </p>
                        ) : room.note ? (
                          <p className="mt-1 truncate text-[9px] text-subtle">{room.note}</p>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <Drawer
        open={Boolean(selected)}
        onClose={() => {
          if (statusMutation.isPending) return;
          setSelected(null);
          setActionError('');
        }}
        title={selected ? `房间 ${selected.roomNo}` : '房间'}
        eyebrow={selected ? `${selected.floor} 层 · ${selected.roomTypeName}` : undefined}
        testId="room-detail-drawer"
      >
        {selected ? (
          <div className="p-5">
            <div className="flex items-center justify-between gap-3">
              <RoomStatusBadge status={selected.status} />
              <p className="text-[11px] text-subtle">{ROOM_STATUS_META[selected.status].description}</p>
            </div>

            <dl className="mt-5 space-y-2 border-y border-line py-4 text-[12px]">
              <div className="flex justify-between gap-3">
                <dt className="text-subtle">房号</dt>
                <dd className="tabular text-ink">{selected.roomNo}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-subtle">房型</dt>
                <dd className="text-right text-ink">{selected.roomTypeName}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-subtle">楼层</dt>
                <dd className="text-ink">{selected.floor} 层</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-subtle">备注</dt>
                <dd className="text-right text-ink">{selected.note || '—'}</dd>
              </div>
            </dl>

            {selected.currentOrder ? (
              <div className="mt-4 border border-brass/40 bg-brass/[0.06] p-4">
                <p className="text-[11px] tracking-[0.08em] text-brass-text">当前在住</p>
                <p className="mt-1 text-[14px] text-ink">{selected.currentOrder.guestName}</p>
                <p className="mt-0.5 text-[11px] text-moss">
                  {selected.currentOrder.orderNo} · {formatDateShort(selected.currentOrder.checkIn)}{' '}
                  – {formatDateShort(selected.currentOrder.checkOut)}
                </p>
                <Link
                  to={`/staff/orders?keyword=${encodeURIComponent(selected.currentOrder.orderNo)}`}
                  className="mt-2 inline-flex min-h-9 items-center gap-1 text-[11px] text-brass-text hover:underline"
                >
                  <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                  查看订单
                </Link>
              </div>
            ) : null}

            {selected.status === 'occupied' ? (
              <InlineNotice tone="warning" className="mt-4">
                房间正在占用，不能直接修改状态。请先到订单管理办理退房，系统会把房间转为「待清洁」。
              </InlineNotice>
            ) : (
              <div className="mt-5 space-y-2">
                <h3 className="text-[13px] font-medium text-ink">可执行操作</h3>
                {selected.status === 'available' ? (
                  <Button
                    fullWidth
                    variant="secondary"
                    onClick={() => requestAction(selected, 'maintenance')}
                    icon={<Hammer className="h-4 w-4" />}
                  >
                    登记维修
                  </Button>
                ) : null}
                {selected.status === 'cleaning' ? (
                  <Button
                    fullWidth
                    onClick={() => requestAction(selected, 'available')}
                    loading={statusMutation.isPending}
                    icon={<Brush className="h-4 w-4" />}
                  >
                    清洁完成，设为可用
                  </Button>
                ) : null}
                {selected.status === 'cleaning' ? (
                  <Button
                    fullWidth
                    variant="secondary"
                    onClick={() => requestAction(selected, 'maintenance')}
                    icon={<Hammer className="h-4 w-4" />}
                  >
                    登记维修
                  </Button>
                ) : null}
                {selected.status === 'maintenance' ? (
                  <Button
                    fullWidth
                    onClick={() => requestAction(selected, 'available')}
                    icon={<Check className="h-4 w-4" />}
                  >
                    结束维修，设为可用
                  </Button>
                ) : null}
                {selected.status === 'maintenance' ? (
                  <p className="text-[11px] leading-5 text-subtle">
                    结束维修前请确认房间已可正常售卖；该操作会写审计。
                  </p>
                ) : null}
              </div>
            )}

            {actionError ? (
              <InlineNotice tone="danger" className="mt-4">
                {actionError}
              </InlineNotice>
            ) : null}

            <div className="mt-6 border-t border-line pt-4">
              <p className="flex items-start gap-2 text-[10px] leading-5 text-subtle">
                <BedDouble aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-brass-text" />
                房态变化会立即影响官网可订查询与入住选房；维修房不计入可售房。
              </p>
            </div>
          </div>
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={Boolean(dialog)}
        onClose={() => {
          if (statusMutation.isPending) return;
          setDialog(null);
          setActionError('');
        }}
        onConfirm={confirmAction}
        title={dialog?.action === 'maintenance' ? '登记维修' : '结束维修'}
        description={
          dialog?.action === 'maintenance'
            ? `房间 ${dialog.room.roomNo} 将变为「维修」，不计入可售房，也不能分配入住。`
            : `确认房间 ${dialog?.room.roomNo ?? ''} 已修复？结束后将设为「可用」，重新参与售卖与分配。`
        }
        confirmLabel={dialog?.action === 'maintenance' ? '登记维修' : '结束维修'}
        cancelLabel="返回"
        tone={dialog?.action === 'maintenance' ? 'danger' : 'primary'}
        loading={statusMutation.isPending}
        error={actionError}
        testId="room-status-dialog"
      >
        {dialog?.action === 'maintenance' ? (
          <TextField
            id="maintenanceNote"
            label="维修说明（选填）"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            hint="如「空调检修」「浴室漏水」，便于交接。"
            maxLength={200}
          />
        ) : (
          <div className="flex items-start gap-2 border border-line bg-sand/50 px-3 py-2 text-[12px] leading-6 text-moss">
            <Wrench aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-brass-text" />
            结束后房间会立即出现在可售与可分配列表里。
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

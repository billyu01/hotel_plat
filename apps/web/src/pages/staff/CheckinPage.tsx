import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Check,
  CheckCircle2,
  ClipboardCheck,
  DoorOpen,
  KeyRound,
  Phone,
  Search,
  UserRound,
  Wallet,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrderDetail, RoomBoardItem, RoomStatus } from '@hotel/contract';
import {
  checkIn,
  createWalkIn,
  getAvailability,
  getRoomBoard,
  getRoomTypes,
  getStaffOrder,
  getStaffOrders,
} from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import {
  addDaysISO,
  formatDateCN,
  formatDateShort,
  formatDateTime,
  nightsBetween,
  todayISO,
} from '../../lib/dates';
import { formatMoney, formatYuan, yuanToCents } from '../../lib/format';
import { ApiError, errorMessage, mapServerDetails } from '../../lib/api';
import {
  validateCheckinForm,
  validateWalkInForm,
  type FieldErrors,
} from '../../lib/validation';
import {
  ID_TYPE_LABEL,
  ROOM_STATUS_META,
  UNAVAILABLE_REASON_LABEL,
  roomStatusShort,
} from '../../lib/status';
import { usePageMeta } from '../../hooks/usePageMeta';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useStaffUser } from '../../components/layout/StaffLayout';
import { OrderStatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { NumberStepper, SegmentedControl, StepIndicator } from '../../components/ui/Controls';
import { SelectField, TextField, TextareaField } from '../../components/ui/Field';
import {
  EmptyState,
  ErrorState,
  InlineNotice,
  ListSkeleton,
  Skeleton,
} from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';

type TabKey = 'arrival' | 'walkin';

const steps = [
  { label: '确认订单', description: '搜索并核对今日到店' },
  { label: '分配房间', description: '选满对应间数的可用房' },
  { label: '证件与押金', description: '登记证件，收取押金' },
];

function roomTone(status: RoomStatus): string {
  switch (status) {
    case 'available':
      return 'border-success/35 bg-success/[0.05] text-success hover:border-brass';
    case 'occupied':
      return 'border-brass/40 bg-brass/10 text-brass-text';
    case 'cleaning':
      return 'border-bluegray/30 bg-bluegray/[0.06] text-bluegray-text room-cleaning';
    case 'maintenance':
      return 'border-clay/40 bg-clay/[0.05] text-danger room-maintenance';
  }
}

function SuccessCard({
  order,
  onNext,
}: {
  order: OrderDetail;
  onNext: () => void;
}) {
  const isWalkIn = order.source === 'walk_in';
  return (
    <div className="mx-auto max-w-2xl">
      <div className="border border-line bg-paper">
        <div className="flex items-center gap-3 border-b border-line bg-success/[0.05] px-5 py-5">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-success/40 bg-success/10 text-success"
          >
            <Check className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[11px] tracking-[0.1em] text-success">CHECK-IN COMPLETE</p>
            <h2 className="mt-0.5 text-[24px] text-ink">
              {isWalkIn ? '散客入住已办理' : '入住办理完成'}
            </h2>
          </div>
        </div>
        <dl className="grid gap-4 p-5 text-[13px] sm:grid-cols-2">
          <div>
            <dt className="text-subtle">订单号</dt>
            <dd className="mt-0.5 font-mono text-ink">{order.orderNo}</dd>
          </div>
          <div>
            <dt className="text-subtle">入住人</dt>
            <dd className="mt-0.5 text-ink">
              {order.guestName} · {order.phoneMasked}
            </dd>
          </div>
          <div>
            <dt className="text-subtle">房型 / 房间</dt>
            <dd className="mt-0.5 text-ink">
              {order.roomTypeName} ·{' '}
              {order.assignedRooms.length > 0
                ? order.assignedRooms.map((room) => room.roomNo).join('、')
                : '已分配'}
            </dd>
          </div>
          <div>
            <dt className="text-subtle">入住时间</dt>
            <dd className="mt-0.5 text-ink">
              {order.checkedInAt ? formatDateTime(order.checkedInAt) : '刚刚'}
            </dd>
          </div>
          <div>
            <dt className="text-subtle">入住 – 离店</dt>
            <dd className="mt-0.5 text-ink">
              {formatDateShort(order.checkIn)} – {formatDateShort(order.checkOut)}
            </dd>
          </div>
          <div>
            <dt className="text-subtle">押金</dt>
            <dd className="mt-0.5 text-ink">
              {formatMoney(
                order.payments
                  .filter((payment) => payment.kind === 'deposit')
                  .reduce((sum, payment) => sum + payment.amountCents, 0),
              )}
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-3 border-t border-line px-5 py-4">
          <Button onClick={onNext} icon={<ArrowRight className="h-4 w-4" />}>
            {isWalkIn ? '再为下一位办理' : '继续办理下一位'}
          </Button>
          <Link
            to={`/staff/orders?keyword=${encodeURIComponent(order.orderNo)}`}
            className="inline-flex min-h-11 items-center gap-2 border border-line bg-paper px-4 text-[12px] text-moss hover:border-brass hover:text-forest"
          >
            查看订单
          </Link>
        </div>
      </div>
      <p className="mt-3 text-center text-[11px] text-subtle">
        房间状态已同步为「占用」；退房后可切换为「待清洁」。
      </p>
    </div>
  );
}

export function CheckinPage() {
  usePageMeta('办理入住 · 屿居员工工作台', '核对今日到店订单，分配房间，登记证件与押金，或为散客现场建单入住。');
  const user = useStaffUser();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: TabKey = searchParams.get('tab') === 'walkin' ? 'walkin' : 'arrival';
  const orderParam = searchParams.get('order');
  const today = todayISO();

  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const debouncedKeyword = useDebouncedValue(keyword, 350);
  const [selectedRoomIds, setSelectedRoomIds] = useState<number[]>([]);
  const [roomError, setRoomError] = useState('');
  const [formError, setFormError] = useState('');
  const [requestId, setRequestId] = useState('');
  const [successOrder, setSuccessOrder] = useState<OrderDetail | null>(null);

  const [checkinFields, setCheckinFields] = useState({
    idType: 'id_card' as 'id_card' | 'passport' | 'other',
    idNo: '',
    depositYuan: '',
    depositMethod: 'cash' as 'cash' | 'card' | 'wechat' | 'alipay',
    note: '',
  });
  const [checkinErrors, setCheckinErrors] = useState<FieldErrors>({});

  const setTab = (next: TabKey): void => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    params.delete('order');
    setSearchParams(params, { replace: true });
    setSuccessOrder(null);
  };

  const selectOrder = (orderNo: string | null): void => {
    const params = new URLSearchParams(searchParams);
    if (orderNo) params.set('order', orderNo);
    else params.delete('order');
    setSearchParams(params, { replace: true });
    setSelectedRoomIds([]);
    setRoomError('');
    setFormError('');
    setCheckinErrors({});
  };

  const arrivalsQuery = useQuery({
    queryKey: queryKeys.staffOrders({
      status: 'confirmed',
      keyword: debouncedKeyword,
      checkInFrom: today,
      checkInTo: today,
      page: 1,
      pageSize: 20,
      sort: 'checkIn_asc',
    }),
    queryFn: () =>
      getStaffOrders({
        status: 'confirmed',
        keyword: debouncedKeyword,
        checkInFrom: today,
        checkInTo: today,
        page: 1,
        pageSize: 20,
        sort: 'checkIn_asc',
      }),
    enabled: tab === 'arrival',
    staleTime: 10_000,
  });

  const selectedOrderQuery = useQuery({
    queryKey: queryKeys.order(orderParam ?? ''),
    queryFn: () => getStaffOrder(orderParam ?? ''),
    enabled: Boolean(orderParam),
    retry: false,
  });

  const selectedOrder = selectedOrderQuery.data;
  const roomsQuery = useQuery({
    queryKey: queryKeys.rooms,
    queryFn: getRoomBoard,
    staleTime: 10_000,
    enabled: tab === 'arrival',
  });

  useEffect(() => {
    if (selectedOrder) {
      setCheckinFields((current) => ({
        ...current,
        depositYuan: '200',
        idNo: '',
        note: '',
      }));
      setSelectedRoomIds([]);
      setRoomError('');
    }
  }, [selectedOrder?.orderNo, selectedOrder?.roomCount]);

  const candidateRooms = useMemo<RoomBoardItem[]>(() => {
    if (!selectedOrder || !roomsQuery.data) return [];
    return roomsQuery.data.items.filter((room) => room.roomTypeId === selectedOrder.roomTypeId);
  }, [roomsQuery.data, selectedOrder]);

  const availableCount = candidateRooms.filter((room) => room.status === 'available').length;
  const checkinEligible = Boolean(
    selectedOrder &&
      selectedOrder.status === 'confirmed' &&
      today >= selectedOrder.checkIn &&
      today < selectedOrder.checkOut,
  );

  const toggleRoom = (room: RoomBoardItem): void => {
    if (room.status !== 'available') return;
    setRoomError('');
    setSelectedRoomIds((current) => {
      if (current.includes(room.id)) return current.filter((id) => id !== room.id);
      const max = selectedOrder?.roomCount ?? 1;
      if (current.length >= max) return [...current.slice(1), room.id];
      return [...current, room.id];
    });
  };

  const refreshRelated = async (updated: OrderDetail): Promise<void> => {
    queryClient.setQueryData(queryKeys.order(updated.orderNo), updated);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['orders'] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }),
      queryClient.invalidateQueries({ queryKey: queryKeys.rooms }),
      queryClient.invalidateQueries({ queryKey: ['availability'] }),
    ]);
  };

  const checkinMutation = useMutation({
    mutationFn: () => {
      if (!selectedOrder) throw new Error('请先选择订单');
      const parsed = validateCheckinForm(
        {
          idType: checkinFields.idType,
          idNo: checkinFields.idNo,
          depositYuan: checkinFields.depositYuan,
          depositMethod: checkinFields.depositMethod,
          note: checkinFields.note,
        },
        selectedOrder.roomCount,
      );
      if (!parsed.data) {
        setCheckinErrors(parsed.errors);
        throw new Error('请检查证件与押金信息');
      }
      if (selectedRoomIds.length !== selectedOrder.roomCount) {
        setRoomError(`需要选择 ${selectedOrder.roomCount} 间房，当前已选 ${selectedRoomIds.length} 间`);
        throw new Error('房间选择不完整');
      }
      setCheckinErrors({});
      return checkIn(selectedOrder.orderNo, {
        roomIds: selectedRoomIds,
        idType: parsed.data.idType,
        idNo: parsed.data.idNo,
        depositAmountCents: parsed.data.depositCents,
        depositMethod: parsed.data.depositMethod,
        ...(parsed.data.note ? { note: parsed.data.note } : {}),
      });
    },
    onSuccess: async (data) => {
      setSuccessOrder(data.order);
      setFormError('');
      setRequestId('');
      toast.success('入住办理成功', `${data.order.orderNo} · ${data.order.assignedRooms.map((room) => room.roomNo).join('、')}`);
      await refreshRelated(data.order);
    },
    onError: (error) => {
      setRequestId(error instanceof ApiError ? error.requestId : '');
      if (error instanceof ApiError) {
        if (error.code === 'INVALID_STATE') {
          setFormError('该订单已办理入住或状态已变化，请刷新列表后重新选择。');
        } else if (error.code === 'ROOM_UNAVAILABLE') {
          setFormError('所选房间刚刚被占用或不可分配，请重新选择房间。');
          void queryClient.invalidateQueries({ queryKey: queryKeys.rooms });
        } else if (error.details.length > 0) {
          const mapped = mapServerDetails(error.details);
          const fieldErrors: FieldErrors = {};
          for (const [field, message] of Object.entries(mapped.fields)) {
            if (field === 'roomIds') setRoomError(message);
            else if (field === 'depositAmountCents') fieldErrors['depositYuan'] = message;
            else fieldErrors[field] = message;
          }
          setCheckinErrors(fieldErrors);
          setFormError(mapped.form.join('；') || error.message);
        } else {
          setFormError(errorMessage(error));
        }
      } else {
        setFormError(errorMessage(error));
      }
    },
  });

  // 散客入住
  const [walkInFields, setWalkInFields] = useState({
    roomTypeId: '',
    checkOut: addDaysISO(today, 1),
    guestName: '',
    phone: '',
    arrivalTime: '',
    specialRequests: '',
    idType: 'id_card' as 'id_card' | 'passport' | 'other',
    idNo: '',
    depositYuan: '200',
    depositMethod: 'cash' as 'cash' | 'card' | 'wechat' | 'alipay',
  });
  const [walkInCounts, setWalkInCounts] = useState({ roomCount: 1, adultCount: 2, childCount: 0 });
  const [walkInErrors, setWalkInErrors] = useState<FieldErrors>({});
  const [walkInError, setWalkInError] = useState('');

  const roomTypesQuery = useQuery({
    queryKey: queryKeys.roomTypes,
    queryFn: getRoomTypes,
    staleTime: 60_000,
    enabled: tab === 'walkin',
  });

  const walkInStayValid = Boolean(
    walkInFields.roomTypeId &&
      walkInFields.checkOut > today &&
      walkInFields.checkOut <= addDaysISO(today, 365),
  );

  const walkInAvailabilityQuery = useQuery({
    queryKey: queryKeys.availability({
      checkIn: today,
      checkOut: walkInFields.checkOut,
      adultCount: walkInCounts.adultCount,
      childCount: walkInCounts.childCount,
      roomCount: walkInCounts.roomCount,
    }),
    queryFn: () =>
      getAvailability({
        checkIn: today,
        checkOut: walkInFields.checkOut,
        adultCount: walkInCounts.adultCount,
        childCount: walkInCounts.childCount,
        roomCount: walkInCounts.roomCount,
      }),
    enabled: tab === 'walkin' && walkInStayValid,
    staleTime: 15_000,
  });

  const walkInItem = walkInAvailabilityQuery.data?.items.find(
    (item) => item.roomType.id === Number(walkInFields.roomTypeId),
  );

  const updateWalkIn = <K extends keyof typeof walkInFields>(
    key: K,
    value: (typeof walkInFields)[K],
  ): void => {
    setWalkInFields((current) => ({ ...current, [key]: value }));
    setWalkInErrors((current) => {
      const next = { ...current };
      delete next[key as string];
      return next;
    });
    setWalkInError('');
  };

  const updateWalkInCount = (
    key: 'roomCount' | 'adultCount' | 'childCount',
    value: number,
  ): void => {
    setWalkInCounts((current) => ({ ...current, [key]: value }));
    setWalkInErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const walkInMutation = useMutation({
    mutationFn: () => {
      const parsed = validateWalkInForm(
        {
          ...walkInFields,
          ...walkInCounts,
        },
        today,
      );
      if (!parsed.data) {
        setWalkInErrors(parsed.errors);
        throw new Error('请检查散客入住信息');
      }
      return createWalkIn({
        roomTypeId: parsed.data.roomTypeId,
        checkIn: today,
        checkOut: parsed.data.checkOut,
        roomCount: parsed.data.roomCount,
        adultCount: parsed.data.adultCount,
        childCount: parsed.data.childCount,
        guestName: parsed.data.guestName,
        phone: parsed.data.phone,
        idType: parsed.data.idType,
        idNo: parsed.data.idNo,
        depositAmountCents: parsed.data.depositCents,
        depositMethod: parsed.data.depositMethod,
        ...(parsed.data.arrivalTime ? { arrivalTime: parsed.data.arrivalTime } : {}),
        ...(parsed.data.specialRequests ? { specialRequests: parsed.data.specialRequests } : {}),
      });
    },
    onSuccess: async (data) => {
      setSuccessOrder(data.order);
      setWalkInError('');
      toast.success('散客入住已办理', `${data.order.orderNo} · ${data.order.assignedRooms.map((room) => room.roomNo).join('、')}`);
      await refreshRelated(data.order);
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        if (error.code === 'SOLD_OUT') {
          setWalkInError('所选房型与日期已无可用房，请调整日期或房型。');
        } else if (error.code === 'ROOM_UNAVAILABLE') {
          setWalkInError('可用房不足，请调整房间数或房型。');
        } else if (error.code === 'STOP_SELL') {
          setWalkInError('所选日期该房型已停售，请换一个日期。');
        } else if (error.details.length > 0) {
          const mapped = mapServerDetails(error.details);
          const fieldErrors: FieldErrors = {};
          for (const [field, message] of Object.entries(mapped.fields)) {
            if (field === 'depositAmountCents') fieldErrors['depositYuan'] = message;
            else fieldErrors[field] = message;
          }
          setWalkInErrors(fieldErrors);
          setWalkInError(mapped.form.join('；') || error.message);
        } else {
          setWalkInError(error.message);
        }
      } else {
        setWalkInError(errorMessage(error));
      }
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.rooms });
    },
  });

  const submitCheckin = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (checkinMutation.isPending) return;
    if (!selectedOrder) {
      setFormError('请先在左侧选择一笔今日到店的订单。');
      return;
    }
    if (!checkinEligible) {
      setFormError('该订单当前不在可入住时间内，或状态不是「待入住」。');
      return;
    }
    const parsed = validateCheckinForm(
      {
        idType: checkinFields.idType,
        idNo: checkinFields.idNo,
        depositYuan: checkinFields.depositYuan,
        depositMethod: checkinFields.depositMethod,
        note: checkinFields.note,
      },
      selectedOrder.roomCount,
    );
    setCheckinErrors(parsed.errors);
    if (selectedRoomIds.length !== selectedOrder.roomCount) {
      setRoomError(`需要选择 ${selectedOrder.roomCount} 间房，当前已选 ${selectedRoomIds.length} 间`);
    }
    if (!parsed.data || selectedRoomIds.length !== selectedOrder.roomCount) {
      setFormError('');
      return;
    }
    setFormError('');
    checkinMutation.mutate();
  };

  const submitWalkIn = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (walkInMutation.isPending) return;
    if (walkInItem && !walkInItem.available) {
      setWalkInError('所选日期暂不可订，请调整日期或房型。');
      return;
    }
    walkInMutation.mutate();
  };

  const stepCurrent = successOrder
    ? 3
    : !selectedOrder
      ? 0
      : selectedRoomIds.length < selectedOrder.roomCount
        ? 1
        : 2;

  const resetSuccess = (): void => {
    const wasWalkIn = successOrder?.source === 'walk_in';
    setSuccessOrder(null);
    setSelectedRoomIds([]);
    setCheckinFields((current) => ({ ...current, idNo: '', note: '' }));
    setFormError('');
    setCheckinErrors({});
    setRoomError('');
    if (wasWalkIn) {
      setWalkInFields((current) => ({
        ...current,
        guestName: '',
        phone: '',
        idNo: '',
        specialRequests: '',
        roomTypeId: '',
      }));
      setWalkInErrors({});
      setWalkInError('');
    } else {
      const params = new URLSearchParams(searchParams);
      params.delete('order');
      setSearchParams(params, { replace: true });
      void arrivalsQuery.refetch();
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-8 md:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <p className="label-caps text-brass-text">Check-in / 入住</p>
          <h1 className="mt-2 text-[30px] leading-tight text-ink md:text-[36px]">办理入住</h1>
          <p className="mt-2 text-[12px] text-subtle">
            {formatDateCN(today)} · 当班：{user.displayName} · 14:00 后入住，12:00 前退房
          </p>
        </div>
        <SegmentedControl
          options={[
            { value: 'arrival', label: '今日到店' },
            { value: 'walkin', label: '散客入住' },
          ]}
          value={tab}
          onChange={setTab}
          label="入住办理方式"
        />
      </div>

      {successOrder ? (
        <div className="mt-8">
          <SuccessCard order={successOrder} onNext={resetSuccess} />
        </div>
      ) : tab === 'arrival' ? (
        <>
          <div className="mt-5 border border-line bg-paper px-5 py-4">
            <StepIndicator steps={steps} current={stepCurrent} />
          </div>

          <form
            onSubmit={submitCheckin}
            noValidate
            data-testid="checkin-form"
            className="mt-5 grid gap-5 lg:grid-cols-12 lg:items-start"
          >
            <div className="flex flex-col gap-5 lg:col-span-7">
              <section className="border border-line bg-paper" aria-labelledby="arrival-list-title">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
                  <div>
                    <h2 id="arrival-list-title" className="text-[18px] text-ink">
                      今日到店
                    </h2>
                    <p className="mt-0.5 text-[10px] text-subtle">
                      仅显示入住日为今天的「待入住」订单
                    </p>
                  </div>
                  {selectedOrder ? (
                    <button
                      type="button"
                      onClick={() => selectOrder(null)}
                      className="min-h-10 text-[11px] text-brass-text hover:underline"
                    >
                      重新选择
                    </button>
                  ) : null}
                </div>
                <div className="border-b border-line px-5 py-3">
                  <div role="search" className="flex gap-2">
                    <div className="relative flex-1">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
                      />
                      <label htmlFor="arrival-search" className="sr-only">
                        搜索订单号、姓名或手机号
                      </label>
                      <input
                        id="arrival-search"
                        type="search"
                        value={keywordInput}
                        onChange={(event) => setKeywordInput(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            setKeyword(keywordInput.trim());
                          }
                        }}
                        placeholder="订单号 / 姓名 / 手机号"
                        className="h-11 w-full border border-line bg-paper pl-9 pr-3 text-[13px] focus:border-brass focus:outline-none"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setKeyword(keywordInput.trim())}
                    >
                      搜索
                    </Button>
                  </div>
                </div>
                <div className="px-5 py-2">
                  {arrivalsQuery.isPending ? (
                    <ListSkeleton rows={3} />
                  ) : arrivalsQuery.isError ? (
                    <ErrorState
                      title="今日到店没有加载出来"
                      description={errorMessage(arrivalsQuery.error)}
                      onRetry={() => void arrivalsQuery.refetch()}
                      retrying={arrivalsQuery.isFetching}
                    />
                  ) : (arrivalsQuery.data?.items.length ?? 0) === 0 ? (
                    <EmptyState
                      title={keyword ? '没有匹配的到店订单' : '今天没有待入住的订单'}
                      description={
                        keyword
                          ? '可以换一个订单号、姓名或手机号；也可以到订单管理里按日期检索。'
                          : '如果客人已经到店但没有订单，可以切到「散客入住」现场建单。'
                      }
                      className="border-0 bg-transparent py-8"
                      action={
                        keyword ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setKeywordInput('');
                              setKeyword('');
                            }}
                          >
                            清除搜索
                          </Button>
                        ) : null
                      }
                    />
                  ) : (
                    <ul className="divide-y divide-line/70">
                      {arrivalsQuery.data?.items.map((item) => (
                        <li key={item.orderNo}>
                          <button
                            type="button"
                            onClick={() => selectOrder(item.orderNo)}
                            aria-pressed={orderParam === item.orderNo}
                            className={cn(
                              'flex w-full flex-wrap items-center justify-between gap-3 px-1 py-3 text-left transition-colors hover:bg-sand/50',
                              orderParam === item.orderNo && 'bg-sand/60',
                            )}
                          >
                            <div className="min-w-0">
                              <p className="text-[14px] text-ink">{item.guestName}</p>
                              <p className="mt-0.5 font-mono text-[10px] text-subtle">{item.orderNo}</p>
                              <p className="mt-1 text-[11px] text-moss">
                                {item.roomTypeName} · {item.roomCount} 间 ·{' '}
                                {item.phoneMasked}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <OrderStatusBadge status={item.status} testId={undefined} />
                              <span className="text-[10px] text-brass-text">选择</span>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              {selectedOrder ? (
                <>
                  <section className="border border-line bg-paper" aria-labelledby="room-select-title">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
                      <div>
                        <h2 id="room-select-title" className="flex items-center gap-2 text-[18px] text-ink">
                          <BedDouble aria-hidden="true" className="h-4 w-4 text-brass-text" />
                          分配房间
                        </h2>
                        <p className="mt-0.5 text-[10px] text-subtle">
                          {selectedOrder.roomTypeName} · 需选 {selectedOrder.roomCount} 间 · 可选{' '}
                          {availableCount} 间
                        </p>
                      </div>
                      <p className="text-[11px] text-moss">
                        已选 <span className="tabular text-ink">{selectedRoomIds.length}</span> /{' '}
                        {selectedOrder.roomCount}
                      </p>
                    </div>
                    <div className="p-5">
                      {roomsQuery.isPending || selectedOrderQuery.isPending ? (
                        <Skeleton className="h-40 w-full" />
                      ) : roomsQuery.isError ? (
                        <ErrorState
                          title="房态没有加载出来"
                          description={errorMessage(roomsQuery.error)}
                          onRetry={() => void roomsQuery.refetch()}
                          retrying={roomsQuery.isFetching}
                        />
                      ) : candidateRooms.length === 0 ? (
                        <InlineNotice tone="warning">
                          该房型当前没有房间数据，无法分配。请联系店长检查房态。
                        </InlineNotice>
                      ) : availableCount < selectedOrder.roomCount ? (
                        <InlineNotice tone="danger">
                          可用房不足：需要 {selectedOrder.roomCount} 间，当前仅 {availableCount}{' '}
                          间。可以先将待清洁房间改为可用，或取消部分房间。
                        </InlineNotice>
                      ) : (
                        <div>
                          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                            {candidateRooms.map((room) => {
                              const selected = selectedRoomIds.includes(room.id);
                              const meta = ROOM_STATUS_META[room.status];
                              const disabled = room.status !== 'available' && !selected;
                              return (
                                <button
                                  key={room.id}
                                  type="button"
                                  onClick={() => toggleRoom(room)}
                                  disabled={disabled}
                                  aria-pressed={selected}
                                  aria-label={`${room.roomNo}，${meta.label}${
                                    room.status === 'available' ? '，点击选择' : ''
                                  }`}
                                  className={cn(
                                    'flex min-h-16 flex-col items-center justify-center border text-center transition-colors',
                                    selected
                                      ? 'border-brass bg-brass/15 text-ink'
                                      : roomTone(room.status),
                                    disabled && 'cursor-not-allowed opacity-60',
                                  )}
                                >
                                  <span className="tabular text-[15px]">{room.roomNo}</span>
                                  <span className="mt-0.5 text-[10px]">
                                    {selected ? '已选' : roomStatusShort(room.status)}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          {roomError ? (
                            <p role="alert" className="mt-3 text-[12px] text-danger">
                              {roomError}
                            </p>
                          ) : null}
                          <p className="mt-3 text-[10px] leading-5 text-subtle">
                            只有「可用」房间可分配；待清洁、维修与占用房间不可选。
                          </p>
                        </div>
                      )}
                    </div>
                  </section>

                  <section className="border border-line bg-paper" aria-labelledby="credential-title">
                    <div className="border-b border-line px-5 py-4">
                      <h2 id="credential-title" className="flex items-center gap-2 text-[18px] text-ink">
                        <KeyRound aria-hidden="true" className="h-4 w-4 text-brass-text" />
                        证件与押金
                      </h2>
                      <p className="mt-0.5 text-[10px] text-subtle">
                        证件号只用于登记，列表与日志中脱敏。
                      </p>
                    </div>
                    <div className="grid gap-4 p-5 sm:grid-cols-2">
                      <SelectField
                        id="idType"
                        label="证件类型"
                        value={checkinFields.idType}
                        onChange={(event) =>
                          setCheckinFields((current) => ({
                            ...current,
                            idType: event.target.value as 'id_card' | 'passport' | 'other',
                          }))
                        }
                      >
                        {Object.entries(ID_TYPE_LABEL).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </SelectField>
                      <TextField
                        id="idNo"
                        label="证件号码"
                        required
                        value={checkinFields.idNo}
                        onChange={(event) => {
                          setCheckinFields((current) => ({ ...current, idNo: event.target.value }));
                          setCheckinErrors((current) => ({ ...current, idNo: '' }));
                        }}
                        error={checkinErrors['idNo']}
                        placeholder={checkinFields.idType === 'id_card' ? '18 位身份证号' : '6–30 位字母数字'}
                        hint={checkinFields.idType === 'id_card' ? '末位可为 X' : undefined}
                        autoComplete="off"
                      />
                      <TextField
                        id="depositYuan"
                        label="押金（元 / 每间）"
                        required
                        inputMode="decimal"
                        value={checkinFields.depositYuan}
                        onChange={(event) => {
                          setCheckinFields((current) => ({
                            ...current,
                            depositYuan: event.target.value,
                          }));
                          setCheckinErrors((current) => ({ ...current, depositYuan: '' }));
                        }}
                        error={checkinErrors['depositYuan']}
                        hint={`默认 ¥200/间，本次共 ${formatMoney(
                          (yuanToCents(checkinFields.depositYuan) ?? 0) * selectedOrder.roomCount,
                        )}`}
                      />
                      <SelectField
                        id="depositMethod"
                        label="押金支付方式"
                        value={checkinFields.depositMethod}
                        onChange={(event) =>
                          setCheckinFields((current) => ({
                            ...current,
                            depositMethod: event.target.value as
                              | 'cash'
                              | 'card'
                              | 'wechat'
                              | 'alipay',
                          }))
                        }
                      >
                        <option value="cash">现金</option>
                        <option value="wechat">微信</option>
                        <option value="alipay">支付宝</option>
                        <option value="card">银行卡</option>
                      </SelectField>
                      <TextareaField
                        id="checkinNote"
                        label="备注（选填）"
                        value={checkinFields.note}
                        onChange={(event) =>
                          setCheckinFields((current) => ({ ...current, note: event.target.value }))
                        }
                        error={checkinErrors['note']}
                        containerClassName="sm:col-span-2"
                        counter={{ value: checkinFields.note.length, max: 200 }}
                        maxLength={200}
                      />
                    </div>
                  </section>
                </>
              ) : null}
            </div>

            <aside className="lg:col-span-5" aria-label="入住确认">
              <div className="border border-line bg-paper p-5 lg:sticky lg:top-24">
                <h2 className="text-[20px] text-ink">确认信息</h2>
                {selectedOrderQuery.isPending && orderParam ? (
                  <div className="mt-4 space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-20 w-full" />
                  </div>
                ) : selectedOrderQuery.isError ? (
                  <p className="mt-4 text-[12px] text-danger">
                    {errorMessage(selectedOrderQuery.error)}
                  </p>
                ) : selectedOrder ? (
                  <div className="mt-3">
                    <div className="flex items-center justify-between gap-2">
                      <OrderStatusBadge status={selectedOrder.status} />
                      <span className="font-mono text-[10px] text-subtle">
                        {selectedOrder.orderNo}
                      </span>
                    </div>
                    <dl className="mt-4 space-y-2 border-t border-line pt-3 text-[12px]">
                      <div className="flex justify-between gap-3">
                        <dt className="text-subtle">入住人</dt>
                        <dd className="text-ink">
                          {selectedOrder.guestName} · {selectedOrder.phone ?? selectedOrder.phoneMasked}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-subtle">房型</dt>
                        <dd className="text-right text-ink">{selectedOrder.roomTypeName}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-subtle">日期</dt>
                        <dd className="text-right text-ink">
                          {formatDateShort(selectedOrder.checkIn)} –{' '}
                          {formatDateShort(selectedOrder.checkOut)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-subtle">间数</dt>
                        <dd className="text-ink">{selectedOrder.roomCount} 间</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-subtle">房间</dt>
                        <dd className="text-right text-ink">
                          {selectedRoomIds.length === 0
                            ? '尚未选择'
                            : selectedRoomIds
                                .map((id) => candidateRooms.find((room) => room.id === id)?.roomNo)
                                .filter(Boolean)
                                .join('、')}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-subtle">应付房费</dt>
                        <dd className="tabular text-ink">{formatMoney(selectedOrder.totalCents)}</dd>
                      </div>
                    </dl>
                    {!checkinEligible ? (
                      <InlineNotice tone="warning" className="mt-4">
                        当前不在可入住时间（入住日 ≤ 今天 &lt; 离店日），或订单状态不是「待入住」。
                      </InlineNotice>
                    ) : null}
                    {selectedOrder.specialRequests ? (
                      <p className="mt-3 bg-sand/60 px-3 py-2 text-[11px] leading-5 text-moss">
                        特殊需求：{selectedOrder.specialRequests}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-4 text-[12px] leading-6 text-subtle">
                    从左侧今日到店列表选择一笔订单，核对信息后分配房间。
                  </p>
                )}

                {formError ? (
                  <div className="mt-4">
                    <InlineNotice tone="danger">
                      <p>{formError}</p>
                      {requestId ? (
                        <p className="mt-1 font-mono text-[10px] opacity-70">请求 ID：{requestId}</p>
                      ) : null}
                    </InlineNotice>
                  </div>
                ) : null}

                <Button
                  type="submit"
                  className="mt-5"
                  fullWidth
                  size="lg"
                  loading={checkinMutation.isPending}
                  loadingText="正在办理入住…"
                  disabled={
                    !selectedOrder ||
                    !checkinEligible ||
                    selectedRoomIds.length !== selectedOrder.roomCount
                  }
                  icon={<ClipboardCheck className="h-4 w-4" />}
                >
                  确认办理入住
                </Button>
                <p className="mt-3 text-center text-[10px] leading-5 text-subtle">
                  提交后订单转为「在住」，房间转为「占用」。
                </p>
              </div>
            </aside>
          </form>
        </>
      ) : (
        <form
          onSubmit={submitWalkIn}
          noValidate
          data-testid="checkin-form"
          className="mt-5 grid gap-5 lg:grid-cols-12 lg:items-start"
        >
          <div className="flex flex-col gap-5 lg:col-span-7">
            <section className="border border-line bg-paper" aria-labelledby="walkin-stay-title">
              <div className="border-b border-line px-5 py-4">
                <h2 id="walkin-stay-title" className="text-[18px] text-ink">
                  行程与房型
                </h2>
                <p className="mt-0.5 text-[10px] text-subtle">
                  入住日固定为今天；离店日期必须晚于今天。
                </p>
              </div>
              <div className="grid gap-4 p-5 sm:grid-cols-2">
                <SelectField
                  id="walkinRoomType"
                  label="房型"
                  required
                  value={walkInFields.roomTypeId}
                  onChange={(event) => updateWalkIn('roomTypeId', event.target.value)}
                  error={walkInErrors['roomTypeId']}
                  containerClassName="sm:col-span-2"
                >
                  <option value="">请选择房型</option>
                  {roomTypesQuery.isPending ? <option disabled>正在加载房型…</option> : null}
                  {roomTypesQuery.data?.items.map((roomType) => (
                    <option key={roomType.id} value={roomType.id}>
                      {roomType.name} · {formatYuan(roomType.basePriceCents)} 起 · 可住{' '}
                      {roomType.capacityAdults} 成人
                    </option>
                  ))}
                </SelectField>
                <TextField
                  id="walkinCheckIn"
                  label="入住日期"
                  value={today}
                  readOnly
                  disabled
                  hint="散客入住固定为今天"
                />
                <TextField
                  id="walkinCheckOut"
                  label="离店日期"
                  required
                  type="date"
                  min={addDaysISO(today, 1)}
                  max={addDaysISO(today, 365)}
                  value={walkInFields.checkOut}
                  onChange={(event) => updateWalkIn('checkOut', event.target.value)}
                  error={walkInErrors['checkOut']}
                />
                <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                  <NumberStepper
                    label="房间"
                    value={walkInCounts.roomCount}
                    onChange={(value) => updateWalkInCount('roomCount', value)}
                    min={1}
                    max={3}
                    suffix="间"
                    error={walkInErrors['roomCount']}
                  />
                  <NumberStepper
                    label="成人"
                    value={walkInCounts.adultCount}
                    onChange={(value) => updateWalkInCount('adultCount', value)}
                    min={1}
                    max={6}
                    suffix="人"
                    error={walkInErrors['adultCount'] ?? walkInErrors['guestTotal']}
                  />
                  <NumberStepper
                    label="儿童"
                    value={walkInCounts.childCount}
                    onChange={(value) => updateWalkInCount('childCount', value)}
                    min={0}
                    max={4}
                    suffix="人"
                    error={walkInErrors['childCount']}
                  />
                </div>
              </div>
            </section>

            <section className="border border-line bg-paper" aria-labelledby="walkin-guest-title">
              <div className="border-b border-line px-5 py-4">
                <h2 id="walkin-guest-title" className="flex items-center gap-2 text-[18px] text-ink">
                  <UserRound aria-hidden="true" className="h-4 w-4 text-brass-text" />
                  客人信息
                </h2>
              </div>
              <div className="grid gap-4 p-5 sm:grid-cols-2">
                <TextField
                  id="walkinGuestName"
                  label="姓名"
                  required
                  value={walkInFields.guestName}
                  onChange={(event) => updateWalkIn('guestName', event.target.value)}
                  error={walkInErrors['guestName']}
                  placeholder="与证件一致"
                />
                <TextField
                  id="walkinPhone"
                  label="手机号"
                  required
                  type="tel"
                  inputMode="tel"
                  value={walkInFields.phone}
                  onChange={(event) => updateWalkIn('phone', event.target.value)}
                  error={walkInErrors['phone']}
                />
                <SelectField
                  id="walkinArrivalTime"
                  label="预计到店时间（选填）"
                  value={walkInFields.arrivalTime}
                  onChange={(event) => updateWalkIn('arrivalTime', event.target.value)}
                  error={walkInErrors['arrivalTime']}
                >
                  <option value="">现在</option>
                  {Array.from({ length: 32 }, (_, index) => {
                    const minutes = 8 * 60 + index * 30;
                    const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(
                      minutes % 60,
                    ).padStart(2, '0')}`;
                    return (
                      <option key={time} value={time}>
                        {time}
                      </option>
                    );
                  })}
                </SelectField>
                <TextareaField
                  id="walkinRequests"
                  label="特殊需求（选填）"
                  value={walkInFields.specialRequests}
                  onChange={(event) => updateWalkIn('specialRequests', event.target.value)}
                  error={walkInErrors['specialRequests']}
                  containerClassName="sm:col-span-2"
                  counter={{ value: walkInFields.specialRequests.length, max: 300 }}
                  maxLength={300}
                />
              </div>
            </section>

            <section className="border border-line bg-paper" aria-labelledby="walkin-credential-title">
              <div className="border-b border-line px-5 py-4">
                <h2 id="walkin-credential-title" className="flex items-center gap-2 text-[18px] text-ink">
                  <KeyRound aria-hidden="true" className="h-4 w-4 text-brass-text" />
                  证件与押金
                </h2>
              </div>
              <div className="grid gap-4 p-5 sm:grid-cols-2">
                <SelectField
                  id="walkinIdType"
                  label="证件类型"
                  value={walkInFields.idType}
                  onChange={(event) =>
                    updateWalkIn('idType', event.target.value as 'id_card' | 'passport' | 'other')
                  }
                >
                  {Object.entries(ID_TYPE_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  id="walkinIdNo"
                  label="证件号码"
                  required
                  value={walkInFields.idNo}
                  onChange={(event) => updateWalkIn('idNo', event.target.value)}
                  error={walkInErrors['idNo']}
                  placeholder={walkInFields.idType === 'id_card' ? '18 位身份证号' : '6–30 位字母数字'}
                  autoComplete="off"
                />
                <TextField
                  id="walkinDeposit"
                  label="押金（元 / 每间）"
                  required
                  inputMode="decimal"
                  value={walkInFields.depositYuan}
                  onChange={(event) => updateWalkIn('depositYuan', event.target.value)}
                  error={walkInErrors['depositYuan']}
                  hint={`默认 ¥200/间，本次共 ${formatMoney((yuanToCents(walkInFields.depositYuan) ?? 0) * walkInCounts.roomCount)}`}
                />
                <SelectField
                  id="walkinDepositMethod"
                  label="押金支付方式"
                  value={walkInFields.depositMethod}
                  onChange={(event) =>
                    updateWalkIn(
                      'depositMethod',
                      event.target.value as 'cash' | 'card' | 'wechat' | 'alipay',
                    )
                  }
                >
                  <option value="cash">现金</option>
                  <option value="wechat">微信</option>
                  <option value="alipay">支付宝</option>
                  <option value="card">银行卡</option>
                </SelectField>
              </div>
            </section>
          </div>

          <aside className="lg:col-span-5" aria-label="散客订单摘要">
            <div className="border border-line bg-paper p-5 lg:sticky lg:top-24">
              <h2 className="flex items-center gap-2 text-[20px] text-ink">
                <Wallet aria-hidden="true" className="h-4 w-4 text-brass-text" />
                订单摘要
              </h2>
              <dl className="mt-4 space-y-2 border-t border-line pt-3 text-[12px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-subtle">入住</dt>
                  <dd className="text-ink">{formatDateCN(today)} · 今天</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-subtle">离店</dt>
                  <dd className="text-ink">{formatDateCN(walkInFields.checkOut)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-subtle">晚数</dt>
                  <dd className="text-ink">
                    {nightsBetween(today, walkInFields.checkOut) > 0
                      ? nightsBetween(today, walkInFields.checkOut)
                      : 0}{' '}
                    晚
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-subtle">房间</dt>
                  <dd className="text-ink">{walkInCounts.roomCount} 间</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-subtle">人数</dt>
                  <dd className="text-ink">
                    {walkInCounts.adultCount} 成人
                    {walkInCounts.childCount > 0 ? ` / ${walkInCounts.childCount} 儿童` : ''}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 border-t border-line pt-3">
                {!walkInFields.roomTypeId ? (
                  <p className="text-[12px] text-subtle">选择房型后显示价格与可订量。</p>
                ) : walkInAvailabilityQuery.isPending ? (
                  <div className="space-y-2" role="status" aria-live="polite">
                    <span className="sr-only">正在计算价格</span>
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-7 w-1/2" />
                  </div>
                ) : walkInAvailabilityQuery.isError ? (
                  <p role="alert" className="text-[12px] text-danger">
                    {errorMessage(walkInAvailabilityQuery.error)}
                  </p>
                ) : walkInItem ? (
                  walkInItem.available ? (
                    <div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-[12px] text-subtle">总价</span>
                        <span className="tabular font-display text-[26px] text-ink">
                          {formatMoney(walkInItem.totalCents)}
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] text-subtle">
                        可订 {walkInItem.availableRooms} 间 · 含税，到店支付
                      </p>
                      <p className="mt-2 text-[10px] leading-5 text-subtle">
                        最近入住客房的房号为服务端自动分配；结束后可在订单详情查看。
                      </p>
                    </div>
                  ) : (
                    <InlineNotice tone="warning">
                      {UNAVAILABLE_REASON_LABEL[walkInItem.reason ?? 'SOLD_OUT']}，请调整日期、房型或人数。
                    </InlineNotice>
                  )
                ) : null}
              </div>

              {walkInError ? (
                <div className="mt-4">
                  <InlineNotice tone="danger">{walkInError}</InlineNotice>
                </div>
              ) : null}

              <Button
                type="submit"
                className="mt-5"
                fullWidth
                size="lg"
                loading={walkInMutation.isPending}
                loadingText="正在创建并入住…"
                disabled={
                  !walkInItem?.available ||
                  walkInAvailabilityQuery.isPending ||
                  !walkInStayValid
                }
                icon={<CheckCircle2 className="h-4 w-4" />}
              >
                创建订单并办理入住
              </Button>
              <p className="mt-3 flex items-start gap-2 text-[10px] leading-5 text-subtle">
                <DoorOpen aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-brass-text" />
                提交后自动分配同房型可用房，订单来源记为「散客入住」，并记录押金流水。
              </p>
            </div>
          </aside>
        </form>
      )}

      <p className="mt-8 flex flex-wrap items-center gap-4 border-t border-line pt-4 text-[10px] text-subtle">
        <span className="inline-flex items-center gap-1">
          <Phone aria-hidden="true" className="h-3 w-3 text-brass-text" /> 前台电话 0571-8888 6688
        </span>
        <Link to="/staff/orders" className="inline-flex items-center gap-1 text-brass-text hover:underline">
          <ArrowLeft className="h-3 w-3" /> 返回订单管理
        </Link>
      </p>
    </div>
  );
}

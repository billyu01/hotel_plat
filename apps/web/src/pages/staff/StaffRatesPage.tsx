import { useEffect, useMemo, useState } from 'react';
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Info,
  X,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RateCell, RoomTypeSummary } from '@hotel/contract';
import { getRates, getRoomTypes, updateRates } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import {
  addDaysISO,
  addMonths,
  daysInclusive,
  enumerateDates,
  formatDateShort,
  mondayOffset,
  monthBounds,
  monthKey,
  monthLabel,
  todayISO,
} from '../../lib/dates';
import { formatYuan, yuanToCents } from '../../lib/format';
import { errorMessage } from '../../lib/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { Button } from '../../components/ui/Button';
import { SelectField, TextField } from '../../components/ui/Field';
import { ErrorState, InlineNotice, Skeleton } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';

type StopAction = 'none' | 'stop' | 'resume';

const weekdays = ['一', '二', '三', '四', '五', '六', '日'];

function isSelected(date: string, start: string | null, end: string | null): boolean {
  if (!start || !end) return false;
  return date >= start && date <= end;
}

export function StaffRatesPage() {
  usePageMeta('价格日历 · 屿居员工工作台', '店长可按房型查看未来价格，选择连续日期批量改价、停售或恢复。');
  const today = todayISO();
  const maxDate = addDaysISO(today, 365);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [roomTypeId, setRoomTypeId] = useState<number | null>(null);
  const [month, setMonth] = useState<string>(monthKey(today));
  const [rangeStart, setRangeStart] = useState<string | null>(null);
  const [rangeEnd, setRangeEnd] = useState<string | null>(null);
  const [priceInput, setPriceInput] = useState('');
  const [stopAction, setStopAction] = useState<StopAction>('none');
  const [formError, setFormError] = useState('');

  const roomTypesQuery = useQuery({
    queryKey: queryKeys.roomTypes,
    queryFn: getRoomTypes,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (roomTypeId === null && roomTypesQuery.data?.items[0]) {
      setRoomTypeId(roomTypesQuery.data.items[0].id);
    }
  }, [roomTypeId, roomTypesQuery.data]);

  const bounds = monthBounds(month);
  const rangeFrom = bounds.from < today ? today : bounds.from;
  const rangeTo = bounds.to > maxDate ? maxDate : bounds.to;
  const hasRange = rangeFrom <= rangeTo;

  const ratesQuery = useQuery({
    queryKey: queryKeys.rates({ from: rangeFrom, to: rangeTo, roomTypeId: roomTypeId ?? undefined }),
    queryFn: () =>
      getRates({ from: rangeFrom, to: rangeTo, roomTypeId: roomTypeId ?? undefined }),
    enabled: roomTypeId !== null && hasRange,
    staleTime: 15_000,
  });

  const rateMap = useMemo(() => {
    const map = new Map<string, RateCell>();
    for (const cell of ratesQuery.data?.items ?? []) {
      if (roomTypeId === null || cell.roomTypeId === roomTypeId) map.set(cell.date, cell);
    }
    return map;
  }, [ratesQuery.data, roomTypeId]);

  const roomType = roomTypesQuery.data?.items.find((item) => item.id === roomTypeId);

  useEffect(() => {
    setRangeStart(null);
    setRangeEnd(null);
    setPriceInput('');
    setStopAction('none');
    setFormError('');
  }, [roomTypeId]);

  const monthDays = enumerateDates(bounds.from, bounds.to);
  const leading = mondayOffset(bounds.from);
  const currentMonth = monthKey(today);
  const maxMonth = monthKey(maxDate);
  const canPrev = month > currentMonth;
  const canNext = month < maxMonth;

  const selectDate = (date: string): void => {
    setFormError('');
    saveMutation.reset();
    if (!rangeStart) {
      setRangeStart(date);
      setRangeEnd(date);
      return;
    }
    if (rangeStart === rangeEnd) {
      if (date === rangeStart) {
        setRangeStart(null);
        setRangeEnd(null);
      } else if (date < rangeStart) {
        setRangeStart(date);
        setRangeEnd(rangeStart);
      } else {
        setRangeEnd(date);
      }
      return;
    }
    setRangeStart(date);
    setRangeEnd(date);
  };

  const selectedDays = rangeStart && rangeEnd ? daysInclusive(rangeStart, rangeEnd) : 0;
  const selectedCells =
    rangeStart && rangeEnd
      ? enumerateDates(rangeStart, rangeEnd)
          .map((date) => rateMap.get(date))
          .filter((cell): cell is RateCell => Boolean(cell))
      : [];
  const selectedStopped = selectedCells.filter((cell) => cell.stopSell).length;

  const saveMutation = useMutation({
    mutationFn: () => {
      if (roomTypeId === null || !rangeStart || !rangeEnd) {
        throw new Error('请先选择连续日期');
      }
      const priceCents = priceInput.trim() ? yuanToCents(priceInput) : undefined;
      if (priceCents !== undefined && (priceCents === null || priceCents < 10_000 || priceCents > 1_000_000)) {
        throw new Error('价格需在 ¥100–¥10,000 之间');
      }
      if (priceCents === undefined && stopAction === 'none') {
        throw new Error('请填写新价格，或选择停售/恢复');
      }
      if (daysInclusive(rangeStart, rangeEnd) > 92) {
        throw new Error('批量修改区间最多 92 天，请缩小日期范围');
      }
      return updateRates({
        roomTypeId,
        from: rangeStart,
        to: rangeEnd,
        ...(priceCents !== undefined && priceCents !== null ? { priceCents } : {}),
        ...(stopAction === 'stop'
          ? { stopSell: true }
          : stopAction === 'resume'
            ? { stopSell: false }
            : {}),
      });
    },
    onSuccess: (data) => {
      toast.success('价格已保存', `已更新 ${data.updated} 天`);
      setRangeStart(null);
      setRangeEnd(null);
      setPriceInput('');
      setStopAction('none');
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['rates'] });
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
    },
    onError: (error) => {
      setFormError(errorMessage(error));
    },
  });

  const displayError = formError;

  return (
    <div className="mx-auto max-w-[1300px] px-4 py-6 md:px-8 md:py-8" data-testid="rates-page">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <p className="label-caps text-brass-text">Rates / 价格</p>
          <h1 className="mt-2 text-[30px] leading-tight text-ink md:text-[36px]">价格日历</h1>
          <p className="mt-2 max-w-2xl text-[12px] text-subtle">
            店长权限。只能修改今天起的未来日期，一次最多 92 天。保存后官网可订查询与下单立即生效，历史订单仍按下单时快照。
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-subtle">
          <CalendarRange aria-hidden="true" className="h-4 w-4 text-brass-text" />
          {monthLabel(month)}
        </div>
      </div>

      {roomTypesQuery.isPending ? (
        <Skeleton className="mt-5 h-12 w-full" />
      ) : roomTypesQuery.isError ? (
        <ErrorState
          className="mt-5"
          title="房型没有加载出来"
          description={errorMessage(roomTypesQuery.error)}
          onRetry={() => void roomTypesQuery.refetch()}
          retrying={roomTypesQuery.isFetching}
        />
      ) : (
        <>
          <div className="mt-5 flex flex-col gap-3 border border-line bg-paper p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap gap-2">
              {roomTypesQuery.data?.items.map((item: RoomTypeSummary) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRoomTypeId(item.id)}
                  aria-pressed={item.id === roomTypeId}
                  className={cn(
                    'min-h-11 border px-3 text-[12px] transition-colors',
                    item.id === roomTypeId
                      ? 'border-forest bg-forest text-paper'
                      : 'border-line text-moss hover:border-brass hover:text-forest',
                  )}
                >
                  {item.name}
                  <span className="tabular ml-1 text-[10px] opacity-70">
                    {formatYuan(item.basePriceCents)}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMonth(addMonths(month, -1))}
                disabled={!canPrev}
                aria-label="上一个月"
                className="flex h-11 w-11 items-center justify-center border border-line text-moss transition-colors hover:border-brass hover:text-ink disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="tabular min-w-28 text-center text-[13px] text-ink">
                {monthLabel(month)}
              </span>
              <button
                type="button"
                onClick={() => setMonth(addMonths(month, 1))}
                disabled={!canNext}
                aria-label="下一个月"
                className="flex h-11 w-11 items-center justify-center border border-line text-moss transition-colors hover:border-brass hover:text-ink disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-12 xl:items-start">
            <section className="border border-line bg-paper xl:col-span-8" aria-label="价格日历">
              <div className="grid grid-cols-7 border-b border-line bg-sand/40">
                {weekdays.map((day, index) => (
                  <div
                    key={day}
                    className={cn(
                      'py-2 text-center text-[10px] tracking-[0.08em]',
                      index >= 5 ? 'text-brass-text' : 'text-subtle',
                    )}
                  >
                    周{day}
                  </div>
                ))}
              </div>

              {ratesQuery.isPending ? (
                <div className="grid grid-cols-7 gap-px bg-line p-px" role="status" aria-live="polite">
                  <span className="sr-only">正在加载价格</span>
                  {Array.from({ length: 35 }, (_, index) => (
                    <Skeleton key={index} className="h-24" />
                  ))}
                </div>
              ) : ratesQuery.isError ? (
                <ErrorState
                  title="价格没有加载出来"
                  description={errorMessage(ratesQuery.error)}
                  onRetry={() => void ratesQuery.refetch()}
                  retrying={ratesQuery.isFetching}
                />
              ) : (
                <div className="grid grid-cols-7">
                  {Array.from({ length: leading }, (_, index) => (
                    <div key={`empty-${index}`} className="min-h-24 border-b border-r border-line/60 bg-sand/30" />
                  ))}
                  {monthDays.map((date) => {
                    const cell = rateMap.get(date);
                    const allowed = date >= today && date <= maxDate;
                    const selected = isSelected(date, rangeStart, rangeEnd);
                    const isToday = date === today;
                    const isPast = date < today;
                    const missingRate = allowed && !cell;
                    const stopSell = cell?.stopSell ?? false;
                    return (
                      <button
                        key={date}
                        type="button"
                        data-testid="rate-cell"
                        onClick={() => selectDate(date)}
                        disabled={!allowed || !cell}
                        aria-pressed={selected}
                        aria-label={`${formatDateShort(date)}，${
                          !allowed
                            ? isPast
                              ? '已过日期，不可修改'
                              : '超出可修改范围'
                            : cell
                              ? formatYuan(cell.priceCents)
                              : '无价格数据'
                        }${stopSell ? '，停售' : ''}${cell?.isCustomized ? '，自定义价格' : ''}${selected ? '，已选中' : ''}${
                          allowed && cell ? '，点击选择' : ''
                        }`}
                        className={cn(
                          'relative flex min-h-24 flex-col justify-between border-b border-r border-line/60 p-2 text-left transition-colors',
                          allowed && cell ? 'hover:bg-brass/[0.06]' : 'cursor-not-allowed bg-sand/40',
                          selected && 'bg-brass/15 ring-1 ring-inset ring-brass',
                          !selected && isToday && 'bg-forest/[0.04] ring-1 ring-inset ring-brass/50',
                          stopSell && 'room-maintenance',
                        )}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span
                            className={cn(
                              'tabular text-[15px] leading-none',
                              isToday ? 'text-forest' : allowed ? 'text-ink' : 'text-subtle',
                            )}
                          >
                            {Number(date.slice(8, 10))}
                          </span>
                          <span className="flex flex-col items-end gap-0.5">
                            {isToday ? (
                              <span className="whitespace-nowrap border border-brass px-1 text-[8px] leading-4 text-brass-text">
                                今天
                              </span>
                            ) : null}
                            {cell?.isCustomized ? (
                              <>
                                <span
                                  className="hidden whitespace-nowrap text-[8px] leading-4 text-brass-text sm:inline"
                                  title="自定义价格"
                                >
                                  自定义
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="mt-0.5 inline-block h-1 w-1 rounded-full bg-brass-text sm:hidden"
                                  title="自定义价格"
                                />
                              </>
                            ) : null}
                          </span>
                        </div>
                        <div>
                          {isPast ? (
                            <p className="text-[10px] text-subtle">已过</p>
                          ) : cell ? (
                            <p className={cn('tabular text-[13px]', stopSell ? 'text-danger' : 'text-ink')}>
                              {formatYuan(cell.priceCents)}
                            </p>
                          ) : (
                            <p className="text-[10px] text-subtle">无数据</p>
                          )}
                          <div className="mt-0.5 flex items-center justify-between gap-1">
                            <span className="text-[9px] text-subtle">
                              {cell?.isWeekend ? '周末' : ''}
                            </span>
                            {stopSell ? (
                              <span className="text-[9px] font-medium text-danger">停售</span>
                            ) : null}
                            {missingRate ? (
                              <span className="text-[9px] text-brass-text">无数据</span>
                            ) : null}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-3 text-[10px] text-subtle">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-2.5 w-2.5 bg-brass/20 ring-1 ring-brass" />
                  已选区间
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-2.5 w-2.5 border border-brass" /> 今天
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-2.5 w-2.5 room-maintenance border border-clay/40" />{' '}
                  停售 / 维修
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-2.5 w-2.5 border border-line bg-sand" /> 已过日期
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-2.5 w-2.5 border border-dashed border-brass-text" />{' '}
                  无价格数据
                </span>
              </div>
              <p className="border-t border-line px-4 py-2 text-[10px] leading-5 text-subtle">
                已过日期不可修改；未来日期若接口暂未返回价格，显示「无价格数据」并暂不可选。
              </p>
            </section>

            <aside className="xl:col-span-4" aria-label="批量设置">
              <div className="border border-line bg-paper p-5 xl:sticky xl:top-24">
                <h2 className="flex items-center gap-2 text-[20px] text-ink">
                  <CircleDollarSign aria-hidden="true" className="h-4 w-4 text-brass-text" />
                  批量设置
                </h2>
                <p className="mt-1 text-[11px] leading-5 text-subtle">
                  点击日历选择连续日期；跨月可先选起始日，再切换月份选结束日。再次点击同一天可取消选择。
                </p>

                {rangeStart && rangeEnd ? (
                  <div className="mt-4 border border-brass/40 bg-brass/[0.06] px-3 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="tabular text-[13px] text-ink">
                          {formatDateShort(rangeStart)}
                          {rangeStart !== rangeEnd ? ` – ${formatDateShort(rangeEnd)}` : ''}
                        </p>
                        <p className="mt-0.5 text-[10px] text-subtle">
                          共 {selectedDays} 天
                          {selectedStopped > 0 ? ` · 其中 ${selectedStopped} 天已停售` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setRangeStart(null);
                          setRangeEnd(null);
                        }}
                        aria-label="清除日期选择"
                        className="flex h-8 w-8 items-center justify-center text-subtle hover:text-ink"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 border border-dashed border-line px-3 py-6 text-center text-[12px] text-subtle">
                    尚未选择日期
                  </p>
                )}

                <div className="mt-4 space-y-4">
                  <TextField
                    id="batchPrice"
                    label="新价格（元 / 晚，选填）"
                    inputMode="decimal"
                    placeholder={roomType ? `当前基准 ${formatYuan(roomType.basePriceCents)}` : '例如 728'}
                    value={priceInput}
                    onChange={(event) => {
                      setPriceInput(event.target.value);
                      setFormError('');
                    }}
                    hint="不填表示只改停售状态。价格范围 ¥100–¥10,000。"
                  />
                  <SelectField
                    id="batchStopSell"
                    label="停售状态"
                    value={stopAction}
                    onChange={(event) => {
                      setStopAction(event.target.value as StopAction);
                      setFormError('');
                    }}
                  >
                    <option value="none">不修改</option>
                    <option value="stop">停售所选日期</option>
                    <option value="resume">恢复售卖</option>
                  </SelectField>
                </div>

                {rangeStart && rangeEnd ? (
                  <div className="mt-4 bg-sand/70 px-3 py-2 text-[11px] leading-5 text-moss">
                    {priceInput.trim()
                      ? `将把 ${selectedDays} 天的价格设为 ${
                          yuanToCents(priceInput) !== null
                            ? formatYuan(yuanToCents(priceInput) ?? 0)
                            : '（无效金额）'
                        }。`
                      : '价格保持不变。'}
                    {stopAction === 'stop'
                      ? ` 并停售这 ${selectedDays} 天。`
                      : stopAction === 'resume'
                        ? ` 并恢复这 ${selectedDays} 天的售卖。`
                        : ''}
                  </div>
                ) : null}

                {displayError ? (
                  <div className="mt-4">
                    <InlineNotice tone="danger">{displayError}</InlineNotice>
                  </div>
                ) : null}

                <Button
                  className="mt-5"
                  fullWidth
                  size="lg"
                  onClick={() => saveMutation.mutate()}
                  loading={saveMutation.isPending}
                  loadingText="正在保存…"
                  disabled={
                    !rangeStart ||
                    !rangeEnd ||
                    (priceInput.trim() === '' && stopAction === 'none')
                  }
                >
                  保存 {selectedDays > 0 ? `${selectedDays} 天` : ''}
                </Button>
                <p className="mt-3 flex items-start gap-2 text-[10px] leading-5 text-subtle">
                  <Info aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-brass-text" />
                  保存后写入价格日历并记录审计；已存在订单的金额不会被改写。
                </p>
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

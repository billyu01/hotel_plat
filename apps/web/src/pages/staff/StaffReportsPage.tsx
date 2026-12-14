import { useMemo, useState, type ReactNode } from 'react';
import {
  CalendarRange,
  CircleDollarSign,
  Moon,
  Percent,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { DailyReportDay, DailyReportResponse } from '@hotel/contract';
import { getDailyReport } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import {
  addDaysISO,
  daysInclusive,
  formatDateCN,
  formatDateShort,
  monthBounds,
  monthKey,
  todayISO,
} from '../../lib/dates';
import { formatMoney, formatNumber, formatPercent } from '../../lib/format';
import { errorMessage } from '../../lib/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { Button } from '../../components/ui/Button';
import { ErrorState, LoadingBlock, Skeleton } from '../../components/ui/Feedback';
import { ReportChart } from '../../components/charts/Charts';
import { cn } from '../../lib/cn';

type DayExt = DailyReportDay & { sellableRooms?: number };
type ReportExt = Omit<DailyReportResponse, 'days' | 'totals'> & {
  days: DayExt[];
  totals: DailyReportResponse['totals'] & { sellableRooms?: number };
};

function dayRate(day: DayExt): number {
  if (typeof day.sellableRooms === 'number' && day.sellableRooms > 0) {
    return day.roomsSold / day.sellableRooms;
  }
  return day.occupancyRate;
}

function Kpi({
  label,
  value,
  hint,
  icon,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: ReactNode;
  accent?: boolean;
}) {
  return (
    <div
      className={cn(
        'border border-line p-4',
        accent ? 'border-forest bg-forest text-paper' : 'bg-paper',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={cn('text-[11px] tracking-[0.04em]', accent ? 'text-paper/60' : 'text-subtle')}>
          {label}
        </p>
        <span aria-hidden="true" className={accent ? 'text-brass-text' : 'text-brass-text'}>
          {icon}
        </span>
      </div>
      <p
        className={cn(
          'tabular mt-2 font-display text-[28px] leading-none',
          accent ? 'text-paper' : 'text-ink',
        )}
      >
        {value}
      </p>
      {hint ? (
        <p className={cn('mt-1.5 text-[10px]', accent ? 'text-paper/55' : 'text-subtle')}>{hint}</p>
      ) : null}
    </div>
  );
}

export function StaffReportsPage() {
  usePageMeta('经营日报 · 屿居员工工作台', '店长按日期区间查看售出间夜、房费收入、入住率与到店、离店、取消、未到店。');
  const today = todayISO();
  const [inputFrom, setInputFrom] = useState(addDaysISO(today, -6));
  const [inputTo, setInputTo] = useState(today);
  const [range, setRange] = useState({ from: addDaysISO(today, -6), to: today });
  const [rangeError, setRangeError] = useState('');

  const reportQuery = useQuery({
    queryKey: queryKeys.reports(range),
    queryFn: () => getDailyReport(range),
    staleTime: 30_000,
  });

  const report = reportQuery.data as ReportExt | undefined;

  const applyRange = (from: string, to: string): void => {
    if (!from || !to) {
      setRangeError('请选择完整的起止日期');
      return;
    }
    if (from > to) {
      setRangeError('起始日期不能晚于结束日期');
      return;
    }
    if (daysInclusive(from, to) > 92) {
      setRangeError('统计区间最多 92 天');
      return;
    }
    setRangeError('');
    setRange({ from, to });
  };

  const quickRange = (days: number): void => {
    const from = addDaysISO(today, -(days - 1));
    setInputFrom(from);
    setInputTo(today);
    applyRange(from, today);
  };

  const thisMonth = (): void => {
    const from = monthBounds(monthKey(today)).from;
    setInputFrom(from);
    setInputTo(today);
    applyRange(from, today);
  };

  const chartDays = useMemo<DayExt[]>(
    () => (report?.days ?? []).map((day) => ({ ...day, occupancyRate: dayRate(day) })),
    [report],
  );

  // 区间入住率使用后端汇总值：它按「每日可售房 × 区间天数」为分母，不能直接拿
  // totals.sellableRooms 当分母（那是单日可售房数）。
  const totalOccupancy = report?.totals.occupancyRate ?? 0;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-8 md:py-8" data-testid="reports-page">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <p className="label-caps text-brass-text">Reports / 日报</p>
          <h1 className="mt-2 text-[30px] leading-tight text-ink md:text-[36px]">经营日报</h1>
          <p className="mt-2 max-w-2xl text-[12px] text-subtle">
            店长权限。售出间夜按在住订单统计，房费按价格快照统计；入住率按当前可售房口径，不含维修房。
          </p>
        </div>
        <p className="text-[11px] text-subtle">
          {formatDateCN(range.from)} – {formatDateCN(range.to)} · {daysInclusive(range.from, range.to)} 天
        </p>
      </div>

      <form
        className="mt-5 border border-line bg-paper p-4"
        onSubmit={(event) => {
          event.preventDefault();
          applyRange(inputFrom, inputTo);
        }}
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="grid flex-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="reportFrom" className="text-[12px] font-medium text-moss">
                起始日期
              </label>
              <input
                id="reportFrom"
                type="date"
                value={inputFrom}
                max={today}
                onChange={(event) => setInputFrom(event.target.value)}
                className="h-11 w-full border border-line bg-paper px-2 text-[13px] focus:border-brass focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="reportTo" className="text-[12px] font-medium text-moss">
                结束日期
              </label>
              <input
                id="reportTo"
                type="date"
                value={inputTo}
                max={today}
                min={inputFrom}
                onChange={(event) => setInputTo(event.target.value)}
                className="h-11 w-full border border-line bg-paper px-2 text-[13px] focus:border-brass focus:outline-none"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" icon={<CalendarRange className="h-3.5 w-3.5" />}>
              应用区间
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => quickRange(7)}>
              最近 7 天
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => quickRange(30)}>
              最近 30 天
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={thisMonth}>
              本月
            </Button>
          </div>
        </div>
        {rangeError ? (
          <p role="alert" className="mt-2 text-[12px] text-danger">
            {rangeError}
          </p>
        ) : null}
      </form>

      {reportQuery.isPending ? (
        <LoadingBlock label="正在加载日报" className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-64 w-full" />
        </LoadingBlock>
      ) : reportQuery.isError ? (
        <ErrorState
          className="mt-5"
          title="日报没有加载出来"
          description={errorMessage(reportQuery.error)}
          onRetry={() => void reportQuery.refetch()}
          retrying={reportQuery.isFetching}
        />
      ) : report ? (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi
              label="售出间夜"
              value={formatNumber(report.totals.roomsSold)}
              hint={`${report.days.length} 天合计`}
              icon={<Moon className="h-4 w-4" />}
            />
            <Kpi
              label="房费收入"
              value={formatMoney(report.totals.roomRevenueCents)}
              hint="按订单价格快照统计，非支付流水"
              icon={<CircleDollarSign className="h-4 w-4" />}
            />
            <Kpi
              label="平均入住率"
              value={formatPercent(totalOccupancy)}
              hint="按当前可售房口径"
              icon={<Percent className="h-4 w-4" />}
              accent
            />
            <Kpi
              label="到店 / 离店"
              value={`${report.totals.arrivals} / ${report.totals.departures}`}
              hint="按订单日期计数"
              icon={<TrendingUp className="h-4 w-4" />}
            />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="border border-line bg-paper px-4 py-3">
              <p className="text-[10px] text-subtle">取消</p>
              <p className="tabular mt-0.5 text-[18px] text-ink">{report.totals.cancellations}</p>
            </div>
            <div className="border border-line bg-paper px-4 py-3">
              <p className="text-[10px] text-subtle">未到店</p>
              <p className="tabular mt-0.5 text-[18px] text-ink">{report.totals.noShows}</p>
            </div>
            <div className="border border-line bg-paper px-4 py-3">
              <p className="text-[10px] text-subtle">可售房（每日）</p>
              <p className="tabular mt-0.5 text-[18px] text-ink">
                {typeof report.totals.sellableRooms === 'number'
                  ? formatNumber(report.totals.sellableRooms)
                  : '—'}
              </p>
            </div>
            <div className="border border-line bg-paper px-4 py-3">
              <p className="text-[10px] text-subtle">到店 + 离店</p>
              <p className="tabular mt-0.5 text-[18px] text-ink">
                {formatNumber(report.totals.arrivals + report.totals.departures)}
              </p>
            </div>
          </div>

          <section className="mt-5 border border-line bg-paper p-5" aria-labelledby="report-chart-title">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 id="report-chart-title" className="text-[18px] text-ink">
                  逐日趋势
                </h2>
                <p className="mt-0.5 text-[10px] text-subtle">柱：售出间夜；线：入住率</p>
              </div>
              <p className="text-[10px] text-subtle">按当前可售房口径（不含维修房）</p>
            </div>
            <div className="mt-4">
              <ReportChart days={chartDays} />
            </div>
          </section>

          <section className="mt-5 border border-line bg-paper" aria-labelledby="report-table-title">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
              <h2 id="report-table-title" className="text-[18px] text-ink">
                逐日明细
              </h2>
              <p className="text-[10px] text-subtle">
                日报营收按房费快照；看板「今日营收」按支付流水，两者口径不同。
              </p>
            </div>
            {report.days.length === 0 ? (
              <div className="px-5 py-10 text-center text-[12px] text-subtle">
                所选区间没有可统计的日期。换一个区间试试。
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-line bg-sand/50 text-[10px] tracking-[0.06em] text-subtle">
                      <th scope="col" className="px-4 py-3 font-medium">日期</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">可售房</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">售出间夜</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">入住率</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">房费收入</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">到店</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">离店</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">取消</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">未到店</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.days.map((day: DayExt) => (
                      <tr key={day.date} className="border-b border-line/70 text-[12px] last:border-b-0 hover:bg-sand/40">
                        <th scope="row" className="px-4 py-2.5 text-left font-normal text-ink">
                          {formatDateShort(day.date)}
                        </th>
                        <td className="tabular px-4 py-2.5 text-right text-moss">
                          {typeof day.sellableRooms === 'number' ? day.sellableRooms : '—'}
                        </td>
                        <td className="tabular px-4 py-2.5 text-right text-ink">{day.roomsSold}</td>
                        <td className="tabular px-4 py-2.5 text-right text-ink">
                          {formatPercent(dayRate(day))}
                        </td>
                        <td className="tabular px-4 py-2.5 text-right text-ink">
                          {formatMoney(day.roomRevenueCents)}
                        </td>
                        <td className="tabular px-4 py-2.5 text-right text-moss">{day.arrivals}</td>
                        <td className="tabular px-4 py-2.5 text-right text-moss">{day.departures}</td>
                        <td className="tabular px-4 py-2.5 text-right text-moss">{day.cancellations}</td>
                        <td className="tabular px-4 py-2.5 text-right text-moss">{day.noShows}</td>
                      </tr>
                    ))}
                    <tr className="bg-sand/60 text-[12px] font-medium">
                      <th scope="row" className="px-4 py-3 text-left text-ink">
                        合计
                      </th>
                      <td className="tabular px-4 py-3 text-right text-ink">
                        {typeof report.totals.sellableRooms === 'number'
                          ? `${report.totals.sellableRooms} / 日`
                          : '—'}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-ink">
                        {report.totals.roomsSold}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-ink">
                        {formatPercent(totalOccupancy)}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-ink">
                        {formatMoney(report.totals.roomRevenueCents)}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-ink">
                        {report.totals.arrivals}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-ink">
                        {report.totals.departures}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-ink">
                        {report.totals.cancellations}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-ink">
                        {report.totals.noShows}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="mt-4 flex items-start gap-2 text-[10px] leading-5 text-subtle">
            <Users aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-brass-text" />
            入住率 = 当日售出间夜 ÷ 当日可售房（不含维修房）；合计入住率按区间汇总。若可售房字段暂未返回，则显示后端给出的入住率。
          </div>
        </>
      ) : null}
    </div>
  );
}

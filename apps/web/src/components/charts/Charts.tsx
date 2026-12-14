import type { DailyReportDay, DashboardTrendPoint } from '@hotel/contract';
import { formatDateNumeric, formatDateShort } from '../../lib/dates';
import { formatMoney, formatPercent, formatYuan } from '../../lib/format';

export function OccupancyRing({
  occupied,
  sellable,
  rate,
}: {
  occupied: number;
  sellable: number;
  rate: number;
}) {
  const radius = 82;
  const circumference = 2 * Math.PI * radius;
  const safeRate = Math.max(0, Math.min(1, Number.isFinite(rate) ? rate : 0));
  const dash = circumference * safeRate;

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 200 200"
        role="img"
        aria-label={`当前入住率 ${formatPercent(safeRate)}，已住 ${occupied} 间，可售 ${sellable} 间`}
        className="h-44 w-44"
      >
        <circle cx="100" cy="100" r={radius} fill="none" stroke="#e3d9c9" strokeWidth="10" />
        <circle
          cx="100"
          cy="100"
          r={radius}
          fill="none"
          stroke="#2f4a3e"
          strokeWidth="10"
          strokeDasharray={`${dash} ${circumference - dash}`}
          transform="rotate(-90 100 100)"
        />
        <circle cx="100" cy="100" r={radius - 16} fill="none" stroke="#ded4c4" strokeWidth="0.75" />
        <text
          x="100"
          y="96"
          textAnchor="middle"
          className="tabular"
          fill="#1c2721"
          fontSize="34"
          fontFamily="Songti SC, STSong, serif"
        >
          {formatPercent(safeRate)}
        </text>
        <text x="100" y="120" textAnchor="middle" fill="#6a665e" fontSize="11" letterSpacing="2">
          入住率
        </text>
        <text x="100" y="143" textAnchor="middle" fill="#5f7264" fontSize="12">
          {occupied} / {sellable} 间
        </text>
      </svg>
      <p className="mt-2 text-[11px] text-subtle">按当前可售房口径（不含维修房）</p>
    </div>
  );
}

export function TrendChart({ points }: { points: DashboardTrendPoint[] }) {
  if (points.length === 0) {
    return (
      <p className="border border-dashed border-line px-4 py-8 text-center text-[13px] text-subtle">
        暂无趋势数据
      </p>
    );
  }

  const width = 760;
  const height = 260;
  const padding = { top: 18, right: 18, bottom: 38, left: 40 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxRevenue = Math.max(...points.map((point) => point.revenueCents), 1);
  const step = plotWidth / points.length;
  const barWidth = Math.min(38, step * 0.44);

  const revenueY = (cents: number): number =>
    padding.top + plotHeight - (cents / maxRevenue) * plotHeight;

  const linePoints = points
    .map((point, index) => {
      const x = padding.left + step * index + step / 2;
      return `${x},${revenueY(point.revenueCents)}`;
    })
    .join(' ');

  const summary = points
    .map((point) => `${formatDateShort(point.date)} 入住率 ${formatPercent(point.occupancyRate)}，支付 ${formatMoney(point.revenueCents)}`)
    .join('；');

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`最近 7 天入住率与支付流水：${summary}`}
        className="h-auto w-full min-w-[560px]"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = padding.top + plotHeight * tick;
          return (
            <g key={tick}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                stroke="#ded4c4"
                strokeWidth="0.75"
                strokeDasharray={tick === 1 ? '0' : '3 4'}
              />
              <text
                x={padding.left - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="#6a665e"
              >
                {Math.round((1 - tick) * 100)}%
              </text>
            </g>
          );
        })}

        {points.map((point, index) => {
          const x = padding.left + step * index + (step - barWidth) / 2;
          const barHeight = Math.max(2, point.occupancyRate * plotHeight);
          return (
            <rect
              key={point.date}
              x={x}
              y={padding.top + plotHeight - barHeight}
              width={barWidth}
              height={barHeight}
              fill="#2f4a3e"
              fillOpacity="0.78"
            />
          );
        })}

        <polyline
          points={linePoints}
          fill="none"
          stroke="#b08d57"
          strokeWidth="1.6"
        />
        {points.map((point, index) => {
          const x = padding.left + step * index + step / 2;
          return (
            <circle
              key={point.date}
              cx={x}
              cy={revenueY(point.revenueCents)}
              r="3"
              fill="#fbf8f2"
              stroke="#b08d57"
              strokeWidth="1.5"
            />
          );
        })}

        {points.map((point, index) => {
          const x = padding.left + step * index + step / 2;
          return (
            <text
              key={point.date}
              x={x}
              y={height - 18}
              textAnchor="middle"
              fontSize="10"
              fill="#5f7264"
            >
              {formatDateNumeric(point.date)}
            </text>
          );
        })}
        <text
          x={width - padding.right}
          y={padding.top - 4}
          textAnchor="end"
          fontSize="10"
          fill="#6a665e"
        >
          支付流水最高 {formatYuan(maxRevenue)}
        </text>
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-subtle">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 bg-forest" /> 入住率
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-px w-4 bg-brass" /> 当日支付流水
        </span>
      </div>
    </div>
  );
}

export function ReportChart({ days }: { days: DailyReportDay[] }) {
  if (days.length === 0) {
    return (
      <p className="border border-dashed border-line px-4 py-10 text-center text-[13px] text-subtle">
        所选区间没有可统计的日期
      </p>
    );
  }

  const width = 900;
  const height = 320;
  const padding = { top: 22, right: 22, bottom: 46, left: 46 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxRooms = Math.max(...days.map((day) => day.roomsSold), 1);
  const step = plotWidth / days.length;
  const barWidth = Math.max(3, Math.min(30, step * 0.5));
  const labelEvery = Math.max(1, Math.ceil(days.length / 12));

  const linePoints = days
    .map((day, index) => {
      const x = padding.left + step * index + step / 2;
      const y = padding.top + plotHeight - day.occupancyRate * plotHeight;
      return `${x},${y}`;
    })
    .join(' ');

  const summary = days
    .map(
      (day) =>
        `${formatDateShort(day.date)} 售出 ${day.roomsSold} 间夜，入住率 ${formatPercent(day.occupancyRate)}`,
    )
    .join('；');

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`逐日售出间夜与入住率：${summary}`}
        className="h-auto w-full"
        style={{ minWidth: days.length > 20 ? `${Math.max(760, days.length * 18)}px` : undefined }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = padding.top + plotHeight * tick;
          return (
            <g key={tick}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                stroke="#ded4c4"
                strokeWidth="0.75"
                strokeDasharray={tick === 1 ? '0' : '3 4'}
              />
              <text x={padding.left - 8} y={y + 3.5} textAnchor="end" fontSize="10" fill="#6a665e">
                {Math.round(maxRooms * (1 - tick))}
              </text>
            </g>
          );
        })}

        {days.map((day, index) => {
          const x = padding.left + step * index + (step - barWidth) / 2;
          const barHeight = (day.roomsSold / maxRooms) * plotHeight;
          return (
            <rect
              key={day.date}
              x={x}
              y={padding.top + plotHeight - barHeight}
              width={barWidth}
              height={Math.max(1, barHeight)}
              fill="#2f4a3e"
              fillOpacity="0.8"
            />
          );
        })}

        <polyline points={linePoints} fill="none" stroke="#b08d57" strokeWidth="1.6" />
        {days.map((day, index) => {
          const x = padding.left + step * index + step / 2;
          const y = padding.top + plotHeight - day.occupancyRate * plotHeight;
          return <circle key={day.date} cx={x} cy={y} r="2.6" fill="#b08d57" />;
        })}

        {days.map((day, index) =>
          index % labelEvery === 0 || index === days.length - 1 ? (
            <text
              key={day.date}
              x={padding.left + step * index + step / 2}
              y={height - 24}
              textAnchor="middle"
              fontSize="10"
              fill="#5f7264"
            >
              {formatDateNumeric(day.date)}
            </text>
          ) : null,
        )}
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-subtle">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 bg-forest" /> 售出间夜
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-px w-4 bg-brass" /> 入住率
        </span>
      </div>
    </div>
  );
}

/** 抽象位置地图：只表达「临水、近路、有院子」，不接真实地图。 */
export function LocationMap({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 560 420"
      role="img"
      aria-label="屿居位置示意图：西溪路 88 号，临近水面与地铁 3 号线古墩路站，院内设 6 个车位"
      className={className}
      fill="none"
    >
      <rect width="560" height="420" fill="#eee7da" />
      <path
        d="M-20 300c80-18 130-70 205-74 74-4 92 44 160 38 58-5 88-46 150-52 32-3 56 3 85 15v213H-20Z"
        fill="#dfe6df"
      />
      <path
        d="M-20 300c80-18 130-70 205-74 74-4 92 44 160 38 58-5 88-46 150-52 32-3 56 3 85 15"
        stroke="#9fb0a2"
        strokeWidth="1.2"
      />
      <g stroke="#d2c7b5" strokeWidth="1">
        <path d="M48 40h470M48 120h470M48 200h470M48 380h470" />
        <path d="M110 20v380M230 20v380M360 20v380M470 20v380" />
      </g>
      <path d="M0 160h560" stroke="#c2b6a2" strokeWidth="10" />
      <path d="M0 160h560" stroke="#f3ede2" strokeWidth="1" strokeDasharray="12 10" />
      <g fill="#e2d8c8" stroke="#d2c7b5">
        <rect x="70" y="58" width="34" height="34" />
        <rect x="126" y="58" width="58" height="34" />
        <rect x="248" y="58" width="44" height="34" />
        <rect x="312" y="58" width="34" height="34" />
        <rect x="72" y="182" width="30" height="44" />
        <rect x="126" y="182" width="64" height="44" />
        <rect x="390" y="182" width="52" height="44" />
        <rect x="470" y="182" width="60" height="44" />
        <rect x="260" y="360" width="54" height="30" />
        <rect x="340" y="360" width="80" height="30" />
      </g>
      <g fill="#5f7264" fontFamily="PingFang SC, sans-serif" fontSize="10" letterSpacing="1">
        <text x="44" y="26">西溪路</text>
        <text x="496" y="352">沿山河</text>
        <text x="70" y="392">古墩路</text>
      </g>
      <path d="M312 206c0-16 12-29 28-29s28 13 28 29c0 19-28 41-28 41s-28-22-28-41Z" fill="#b08d57" />
      <circle cx="340" cy="205" r="5.5" fill="#fbf8f2" />
      <text x="340" y="278" textAnchor="middle" fill="#1c2721" fontFamily="Songti SC, serif" fontSize="15">
        屿居 YUJU
      </text>
      <text x="340" y="296" textAnchor="middle" fill="#5f7264" fontSize="10" letterSpacing="2">
        西溪路 88 号
      </text>
      <g stroke="#8a6c3f" strokeWidth="1.5">
        <circle cx="82" cy="366" r="7" />
        <path d="M82 359v-14M77 345h10" />
      </g>
      <text x="98" y="370" fill="#5f7264" fontSize="10">地铁 3 号线 · 古墩路站 B 口</text>
    </svg>
  );
}

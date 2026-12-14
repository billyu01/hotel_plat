const SHANGHAI_TZ = 'Asia/Shanghai';
const DAY_MS = 86_400_000;

const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** 酒店本地（Asia/Shanghai）的今天，格式 YYYY-MM-DD。服务端以同一时区判定「今天」。 */
export function todayISO(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SHANGHAI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '00';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

/** 酒店本地小时（0–23），用于问候语。 */
export function hourInShanghai(now: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: SHANGHAI_TZ,
    hour: '2-digit',
    hour12: false,
  }).format(now);
  return Number(hour);
}

export function isValidISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function parseISODate(value: string): { year: number; month: number; day: number } {
  const [year = 1970, month = 1, day = 1] = value.split('-').map(Number);
  return { year, month, day };
}

function utcTime(value: string): number {
  const { year, month, day } = parseISODate(value);
  return Date.UTC(year, month - 1, day);
}

export function toISODate(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

/** 在 ISO 日期上加减天数，返回 ISO 日期。纯 UTC 计算，不受夏令时影响。 */
export function addDaysISO(value: string, days: number): string {
  const date = new Date(utcTime(value) + days * DAY_MS);
  return toISODate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** 两个日期之间的夜晚数（离店日不占房）。 */
export function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((utcTime(checkOut) - utcTime(checkIn)) / DAY_MS);
}

/** 闭区间内的天数。 */
export function daysInclusive(from: string, to: string): number {
  return nightsBetween(from, to) + 1;
}

/** ISO 日期字符串可直接按字典序比较。 */
export function isBefore(a: string, b: string): boolean {
  return a < b;
}

export function isAfter(a: string, b: string): boolean {
  return a > b;
}

export function earliest(a: string, b: string): string {
  return a <= b ? a : b;
}

export function latest(a: string, b: string): string {
  return a >= b ? a : b;
}

export function clampISO(value: string, min: string, max: string): string {
  return latest(min, earliest(value, max));
}

export function dayOfWeek(value: string): number {
  return new Date(utcTime(value)).getUTCDay();
}

export function weekdayCN(value: string): string {
  return WEEKDAY_CN[dayOfWeek(value)] ?? '';
}

/** 周五、周六为周末夜（默认价上浮 15% 的规则）。 */
export function isWeekendNight(value: string): boolean {
  const day = dayOfWeek(value);
  return day === 5 || day === 6;
}

export function enumerateDates(from: string, to: string): string[] {
  const total = nightsBetween(from, to);
  if (total < 0) return [];
  const list: string[] = [];
  for (let index = 0; index <= total; index += 1) list.push(addDaysISO(from, index));
  return list;
}

export function formatDateCN(value: string): string {
  if (!isValidISODate(value)) return value;
  const { year, month, day } = parseISODate(value);
  return `${year}年${month}月${day}日 ${weekdayCN(value)}`;
}

export function formatDateShort(value: string): string {
  if (!isValidISODate(value)) return value;
  const { month, day } = parseISODate(value);
  return `${month}月${day}日 ${weekdayCN(value)}`;
}

export function formatDateNumeric(value: string): string {
  if (!isValidISODate(value)) return value;
  const { month, day } = parseISODate(value);
  return `${pad2(month)}-${pad2(day)}`;
}

export function formatDateRangeCN(checkIn: string, checkOut: string): string {
  if (!isValidISODate(checkIn) || !isValidISODate(checkOut)) return `${checkIn} – ${checkOut}`;
  const start = parseISODate(checkIn);
  const end = parseISODate(checkOut);
  if (start.year === end.year && start.month === end.month) {
    return `${start.year}年${start.month}月${start.day}日 – ${end.day}日 ${weekdayCN(checkOut)}`;
  }
  return `${formatDateCN(checkIn)} – ${formatDateCN(checkOut)}`;
}

/** ISO 时间戳格式化为酒店本地时间，如 2026年12月20日 14:30。 */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: SHANGHAI_TZ,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('year')}年${pick('month')}月${pick('day')}日 ${pick('hour')}:${pick('minute')}`;
}

export function formatTimeOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: SHANGHAI_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function monthKey(value: string): string {
  return value.slice(0, 7);
}

export function addMonths(month: string, delta: number): string {
  const [year = 2026, monthNumber = 1] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}`;
}

export function monthLabel(month: string): string {
  const [year = 2026, monthNumber = 1] = month.split('-').map(Number);
  return `${year} 年 ${monthNumber} 月`;
}

export function monthBounds(month: string): { from: string; to: string; days: number } {
  const [year = 2026, monthNumber = 1] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    from: toISODate(year, monthNumber - 1, 1),
    to: toISODate(year, monthNumber - 1, lastDay),
    days: lastDay,
  };
}

/** 周一为一周第一天的偏移量（0–6）。 */
export function mondayOffset(value: string): number {
  return (dayOfWeek(value) + 6) % 7;
}

/** 预定窗口：入住不早于今天，离店不晚于今天 + 365 天。 */
export function bookingWindow(today: string = todayISO()): { min: string; max: string } {
  return { min: today, max: addDaysISO(today, 365) };
}

/** 生成 08:00–23:30 的到店时间选项，每 30 分钟一档。 */
export function arrivalTimeOptions(): string[] {
  const options: string[] = [];
  for (let minutes = 8 * 60; minutes <= 23 * 60 + 30; minutes += 30) {
    options.push(`${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`);
  }
  return options;
}

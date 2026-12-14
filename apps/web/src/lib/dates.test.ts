import { describe, expect, it } from 'vitest';
import {
  addDaysISO,
  arrivalTimeOptions,
  daysInclusive,
  formatDateCN,
  formatDateRangeCN,
  formatDateTime,
  isWeekendNight,
  mondayOffset,
  monthBounds,
  monthKey,
  nightsBetween,
  todayISO,
  weekdayCN,
} from './dates';

describe('dates', () => {
  it('addDaysISO 跨月与闰年正确', () => {
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysISO('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysISO('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('nightsBetween 与 daysInclusive', () => {
    expect(nightsBetween('2026-12-18', '2026-12-20')).toBe(2);
    expect(nightsBetween('2026-12-20', '2026-12-20')).toBe(0);
    expect(daysInclusive('2026-12-18', '2026-12-20')).toBe(3);
  });

  it('周五、周六是周末夜', () => {
    expect(isWeekendNight('2026-12-18')).toBe(true); // 周五
    expect(isWeekendNight('2026-12-19')).toBe(true); // 周六
    expect(isWeekendNight('2026-12-20')).toBe(false); // 周日
    expect(isWeekendNight('2026-12-17')).toBe(false); // 周四
  });

  it('中文日期与星期', () => {
    expect(weekdayCN('2026-12-20')).toBe('周日');
    expect(formatDateCN('2026-12-20')).toBe('2026年12月20日 周日');
    expect(formatDateRangeCN('2026-12-20', '2026-12-22')).toBe(
      '2026年12月20日 – 22日 周二',
    );
  });

  it('时间戳按上海时区展示', () => {
    expect(formatDateTime('2026-12-14T06:30:00.000Z')).toContain('14:30');
  });

  it('月份与周一起始偏移', () => {
    expect(monthKey('2026-12-20')).toBe('2026-12');
    expect(monthBounds('2026-02').days).toBe(28);
    expect(monthBounds('2028-02').days).toBe(29);
    expect(mondayOffset('2026-12-14')).toBe(0);
    expect(mondayOffset('2026-12-20')).toBe(6);
  });

  it('到店时间选项从 08:00 到 23:30', () => {
    const options = arrivalTimeOptions();
    expect(options[0]).toBe('08:00');
    expect(options[options.length - 1]).toBe('23:30');
    expect(options).toHaveLength(32);
  });

  it('todayISO 输出合法 ISO 日期', () => {
    expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

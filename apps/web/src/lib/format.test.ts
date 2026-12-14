import { describe, expect, it } from 'vitest';
import {
  centsToYuanInput,
  formatMoney,
  formatPercent,
  formatSignedMoney,
  formatYuan,
  yuanToCents,
} from './format';

describe('format', () => {
  it('金额按分转成人民币，保留两位', () => {
    expect(formatMoney(68800)).toBe('¥688.00');
    expect(formatMoney(158200)).toBe('¥1,582.00');
    expect(formatMoney(0)).toBe('¥0.00');
    expect(formatMoney(-41800)).toBe('-¥418.00');
  });

  it('营销价格整元不带小数', () => {
    expect(formatYuan(68800)).toBe('¥688');
    expect(formatYuan(68850)).toBe('¥688.50');
    expect(formatYuan(128800)).toBe('¥1,288');
  });

  it('元与分互转不产生浮点误差', () => {
    expect(yuanToCents('688')).toBe(68800);
    expect(yuanToCents('688.5')).toBe(68850);
    expect(yuanToCents('0.1')).toBe(10);
    expect(yuanToCents('0.01')).toBe(1);
    expect(yuanToCents('688.555')).toBeNull();
    expect(yuanToCents('-1')).toBeNull();
    expect(yuanToCents('abc')).toBeNull();
    expect(centsToYuanInput(68800)).toBe('688');
    expect(centsToYuanInput(68850)).toBe('688.50');
    expect(centsToYuanInput(-41800)).toBe('-418');
    expect(centsToYuanInput(-1)).toBe('-0.01');
  });

  it('退房尾款允许签名金额', () => {
    expect(yuanToCents('-488', { signed: true })).toBe(-48800);
    expect(yuanToCents('-0.01', { signed: true })).toBe(-1);
    expect(yuanToCents('-10000', { signed: true })).toBe(-1000000);
    expect(yuanToCents('20000', { signed: true })).toBe(2000000);
    expect(yuanToCents('-0.00', { signed: true })).toBe(0);
    expect(yuanToCents('-488.001', { signed: true })).toBeNull();
    expect(yuanToCents('--488', { signed: true })).toBeNull();
    expect(yuanToCents('-488')).toBeNull();
    expect(formatSignedMoney(-1)).toBe('应退 ¥0.01');
    expect(formatSignedMoney(-1000000)).toBe('应退 ¥10,000.00');
  });

  it('比例与带方向金额', () => {
    expect(formatPercent(0.267)).toBe('26.7%');
    expect(formatPercent(0)).toBe('0.0%');
    expect(formatPercent(1)).toBe('100.0%');
    expect(formatSignedMoney(-41800)).toBe('应退 ¥418.00');
    expect(formatSignedMoney(0)).toBe('无需补退');
    expect(formatSignedMoney(138200)).toBe('应补 ¥1,382.00');
  });
});

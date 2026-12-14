/** 金额统一以整数「分」传输，展示统一为 ¥1,234.00。 */
const moneyFormatter = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat('zh-CN');

export function formatMoney(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  if (safe < 0) return `-¥${moneyFormatter.format(Math.abs(safe) / 100)}`;
  return `¥${moneyFormatter.format(safe / 100)}`;
}

/** 营销场景的整元价格，如 ¥688；有角分时保留两位。 */
export function formatYuan(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  if (safe % 100 === 0) return `¥${numberFormatter.format(safe / 100)}`;
  return formatMoney(safe);
}

/** 输入框里的元金额，去掉无意义的小数点，如 688、688.5、688.50 → 688.5。 */
export function centsToYuanInput(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const yuan = safe / 100;
  return Number.isInteger(yuan) ? String(yuan) : yuan.toFixed(2);
}

/** 把用户输入的元转成整数分；非法输入返回 null。默认只接受非负数。 */
export function yuanToCents(
  input: string | number,
  options: { signed?: boolean } = {},
): number | null {
  const text = typeof input === 'number' ? String(input) : input.trim();
  const pattern = options.signed ? /^-?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/;
  if (!pattern.test(text)) return null;
  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  const value = Number(unsigned);
  if (!Number.isFinite(value)) return null;
  const cents = Math.round(value * 100);
  if (negative && cents !== 0) return -cents;
  return cents;
}

/** 比例（0–1）显示为百分比，默认保留一位小数。 */
export function formatPercent(rate: number, digits = 1): string {
  const safe = Number.isFinite(rate) ? rate : 0;
  return `${(safe * 100).toFixed(digits)}%`;
}

export function formatNumber(value: number): string {
  return numberFormatter.format(Number.isFinite(value) ? value : 0);
}

/** 负数金额转成「应退 ¥xx」的文案，用于退房结算。 */
export function formatSignedMoney(cents: number): string {
  if (cents < 0) return `应退 ${formatMoney(Math.abs(cents))}`;
  if (cents === 0) return '无需补退';
  return `应补 ${formatMoney(cents)}`;
}

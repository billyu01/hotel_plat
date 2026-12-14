import { addDaysISO, isValidISODate, todayISO } from './dates';
import type { StayInput } from './validation';
import { parseInteger } from './validation';

export const DEFAULT_STAY: StayInput = {
  checkIn: todayISO(),
  checkOut: addDaysISO(todayISO(), 1),
  adultCount: 2,
  childCount: 0,
  roomCount: 1,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 从 URL 读取查询条件；缺省时使用今天/明天，非法值回退到合法范围。 */
export function parseStayParams(search: URLSearchParams): {
  values: StayInput;
  hasStayParams: boolean;
  usedFallback: boolean;
} {
  const today = todayISO();
  const rawCheckIn = search.get('checkIn');
  const rawCheckOut = search.get('checkOut');
  const hasStayParams = Boolean(rawCheckIn || rawCheckOut);

  let checkIn = rawCheckIn && isValidISODate(rawCheckIn) ? rawCheckIn : today;
  let checkOut =
    rawCheckOut && isValidISODate(rawCheckOut)
      ? rawCheckOut
      : addDaysISO(checkIn, 1);
  let usedFallback = false;

  if (checkIn < today) {
    checkIn = today;
    usedFallback = true;
  }
  if (checkOut <= checkIn) {
    checkOut = addDaysISO(checkIn, 1);
    usedFallback = true;
  }
  const maxCheckOut = addDaysISO(today, 365);
  if (checkOut > maxCheckOut) {
    checkOut = maxCheckOut;
    usedFallback = true;
  }

  return {
    values: {
      checkIn,
      checkOut,
      adultCount: clamp(parseInteger(search.get('adultCount'), 2), 1, 6),
      childCount: clamp(parseInteger(search.get('childCount'), 0), 0, 4),
      roomCount: clamp(parseInteger(search.get('roomCount'), 1), 1, 3),
    },
    hasStayParams,
    usedFallback,
  };
}

export function buildStayQuery(values: StayInput): string {
  const search = new URLSearchParams({
    checkIn: values.checkIn,
    checkOut: values.checkOut,
    adultCount: String(values.adultCount),
    childCount: String(values.childCount),
    roomCount: String(values.roomCount),
  });
  return search.toString();
}

export function roomTypeIdFromParam(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

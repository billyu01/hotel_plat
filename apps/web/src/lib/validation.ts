import { z } from 'zod';
import type { IdType, PaymentMethod } from '@hotel/contract';
import { addDaysISO, isValidISODate, nightsBetween, todayISO } from './dates';
import { yuanToCents } from './format';

export type FieldErrors = Record<string, string>;

export const PHONE_REGEX = /^1[3-9]\d{9}$/;
export const VERIFICATION_CODE_REGEX = /^\d{6}$/;
export const GUEST_NAME_REGEX = /^[\u4e00-\u9fa5A-Za-z·\s]+$/;

/** 把 zod 错误压成「字段 → 第一条错误」，便于就地展示。 */
export function zodFieldErrors(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && !errors[key]) errors[key] = issue.message;
  }
  return errors;
}

export interface StayInput {
  checkIn: string;
  checkOut: string;
  adultCount: number;
  childCount: number;
  roomCount: number;
}

/** 日期、晚数、人数、间数的前端校验，规则与服务端一致。 */
export function validateStay(input: StayInput, today: string = todayISO()): FieldErrors {
  const errors: FieldErrors = {};
  const { checkIn, checkOut, adultCount, childCount, roomCount } = input;

  if (!isValidISODate(checkIn)) {
    errors['checkIn'] = '请选择入住日期';
  } else if (checkIn < today) {
    errors['checkIn'] = '入住日期不能早于今天';
  }

  if (!isValidISODate(checkOut)) {
    errors['checkOut'] = '请选择离店日期';
  } else if (isValidISODate(checkIn) && checkOut <= checkIn) {
    errors['checkOut'] = '离店日期必须晚于入住日期';
  } else if (checkOut > addDaysISO(today, 365)) {
    errors['checkOut'] = '离店日期不能超过今天起 365 天';
  }

  if (isValidISODate(checkIn) && isValidISODate(checkOut)) {
    const nights = nightsBetween(checkIn, checkOut);
    if (nights > 30) errors['checkOut'] = '单次预定最多 30 晚';
  }

  if (!Number.isInteger(roomCount) || roomCount < 1 || roomCount > 3) {
    errors['roomCount'] = '房间数需在 1–3 间之间';
  }
  if (!Number.isInteger(adultCount) || adultCount < 1 || adultCount > 6) {
    errors['adultCount'] = '成人数量需在 1–6 人之间';
  }
  if (!Number.isInteger(childCount) || childCount < 0 || childCount > 4) {
    errors['childCount'] = '儿童数量需在 0–4 人之间';
  }
  if (adultCount + childCount > 8) {
    errors['guestTotal'] = '成人加儿童不能超过 8 人';
  }

  return errors;
}

export function hasErrors(errors: FieldErrors): boolean {
  return Object.keys(errors).length > 0;
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const arrivalPattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export const bookingFieldsSchema = z.object({
  guestName: z
    .string()
    .trim()
    .min(2, '请输入入住人姓名，至少 2 个字符')
    .max(30, '姓名最多 30 个字符')
    .regex(GUEST_NAME_REGEX, '姓名只能包含中英文、空格与间隔号'),
  phone: z.string().trim().regex(PHONE_REGEX, '请输入 11 位手机号'),
  email: z
    .string()
    .trim()
    .max(120, '邮箱最多 120 个字符')
    .refine((value) => value === '' || emailPattern.test(value), '请输入有效的邮箱地址'),
  arrivalTime: z
    .string()
    .refine((value) => value === '' || arrivalPattern.test(value), '到店时间格式应为 HH:mm')
    .refine((value) => value === '' || (value >= '08:00' && value <= '23:59'), '到店时间需在 08:00–23:59 之间'),
  specialRequests: z.string().trim().max(300, '特殊需求最多 300 个字符'),
});

export interface BookingFormValues {
  guestName: string;
  phone: string;
  email: string;
  arrivalTime: string;
  specialRequests: string;
  agreeRules: boolean;
}

export function validateBookingForm(values: BookingFormValues): {
  errors: FieldErrors;
  data: Omit<BookingFormValues, 'agreeRules'> | null;
} {
  const errors: FieldErrors = {};
  if (!values.agreeRules) errors['agreeRules'] = '请先阅读并确认取消规则';
  const parsed = bookingFieldsSchema.safeParse(values);
  if (!parsed.success) {
    Object.assign(errors, zodFieldErrors(parsed.error));
    return { errors, data: null };
  }
  if (hasErrors(errors)) return { errors, data: null };
  return { errors, data: parsed.data };
}

export const checkinSchema = z.object({
  idType: z.enum(['id_card', 'passport', 'other']),
  idNo: z
    .string()
    .trim()
    .min(6, '证件号码至少 6 位')
    .max(30, '证件号码最多 30 位')
    .regex(/^[A-Za-z0-9]+$/, '证件号码只能包含字母与数字'),
  depositYuan: z
    .string()
    .trim()
    .refine((value) => yuanToCents(value) !== null, '请输入有效金额'),
  depositMethod: z.enum(['cash', 'card', 'wechat', 'alipay']),
  note: z.string().trim().max(200, '备注最多 200 个字符'),
});

export interface CheckinFormValues {
  idType: IdType;
  idNo: string;
  depositYuan: string;
  depositMethod: PaymentMethod;
  note: string;
}

export function validateCheckinForm(values: CheckinFormValues, roomCount = 1): {
  errors: FieldErrors;
  data: { idType: IdType; idNo: string; depositCents: number; depositMethod: PaymentMethod; note?: string } | null;
} {
  const errors: FieldErrors = {};
  const parsed = checkinSchema.safeParse(values);
  if (!parsed.success) Object.assign(errors, zodFieldErrors(parsed.error));
  const perRoomCents = yuanToCents(values.depositYuan);
  const rooms = Number.isInteger(roomCount) && roomCount > 0 ? roomCount : 0;
  const depositCents = perRoomCents === null ? null : perRoomCents * rooms;
  if (depositCents !== null && (depositCents < 0 || depositCents > 1_000_000)) {
    errors['depositYuan'] = '押金合计需在 0–10,000 元之间';
  }
  if (values.idType === 'id_card' && !/^\d{17}[\dXx]$/.test(values.idNo.trim())) {
    errors['idNo'] = '身份证号应为 18 位，末位可为 X';
  }
  if (hasErrors(errors) || depositCents === null) return { errors, data: null };
  return {
    errors,
    data: {
      idType: values.idType,
      idNo: values.idNo.trim(),
      depositCents,
      depositMethod: values.depositMethod,
      ...(values.note.trim() ? { note: values.note.trim() } : {}),
    },
  };
}

export const walkInSchema = z.object({
  roomTypeId: z.string().trim().min(1, '请选择房型'),
  checkOut: z.string().trim().refine(isValidISODate, '请选择离店日期'),
  guestName: bookingFieldsSchema.shape.guestName,
  phone: bookingFieldsSchema.shape.phone,
  arrivalTime: bookingFieldsSchema.shape.arrivalTime,
  specialRequests: bookingFieldsSchema.shape.specialRequests,
  idType: checkinSchema.shape.idType,
  idNo: checkinSchema.shape.idNo,
  depositYuan: checkinSchema.shape.depositYuan,
  depositMethod: checkinSchema.shape.depositMethod,
});

export interface WalkInFormValues {
  roomTypeId: string;
  checkOut: string;
  roomCount: number;
  adultCount: number;
  childCount: number;
  guestName: string;
  phone: string;
  arrivalTime: string;
  specialRequests: string;
  idType: IdType;
  idNo: string;
  depositYuan: string;
  depositMethod: PaymentMethod;
}

export function validateWalkInForm(values: WalkInFormValues, today: string = todayISO()): {
  errors: FieldErrors;
  data: {
    roomTypeId: number;
    checkOut: string;
    roomCount: number;
    adultCount: number;
    childCount: number;
    guestName: string;
    phone: string;
    arrivalTime?: string;
    specialRequests?: string;
    idType: IdType;
    idNo: string;
    depositCents: number;
    depositMethod: PaymentMethod;
  } | null;
} {
  const errors = validateStay({
    checkIn: today,
    checkOut: values.checkOut,
    roomCount: values.roomCount,
    adultCount: values.adultCount,
    childCount: values.childCount,
  });
  const parsed = walkInSchema.safeParse(values);
  if (!parsed.success) Object.assign(errors, zodFieldErrors(parsed.error));
  const perRoomCents = yuanToCents(values.depositYuan);
  const rooms = Number.isInteger(values.roomCount) && values.roomCount > 0 ? values.roomCount : 0;
  const depositCents = perRoomCents === null ? null : perRoomCents * rooms;
  if (depositCents !== null && (depositCents < 0 || depositCents > 1_000_000)) {
    errors['depositYuan'] = '押金合计需在 0–10,000 元之间';
  }
  if (values.idType === 'id_card' && !/^\d{17}[\dXx]$/.test(values.idNo.trim())) {
    errors['idNo'] = '身份证号应为 18 位，末位可为 X';
  }
  const roomTypeId = Number(values.roomTypeId);
  if (!Number.isInteger(roomTypeId) || roomTypeId <= 0) errors['roomTypeId'] = '请选择房型';
  if (hasErrors(errors) || depositCents === null) return { errors, data: null };
  return {
    errors,
    data: {
      roomTypeId,
      checkOut: values.checkOut,
      roomCount: values.roomCount,
      adultCount: values.adultCount,
      childCount: values.childCount,
      guestName: values.guestName.trim(),
      phone: values.phone.trim(),
      ...(values.arrivalTime ? { arrivalTime: values.arrivalTime } : {}),
      ...(values.specialRequests.trim() ? { specialRequests: values.specialRequests.trim() } : {}),
      idType: values.idType,
      idNo: values.idNo.trim(),
      depositCents,
      depositMethod: values.depositMethod,
    },
  };
}

export const GUEST_CODE_REGEX = VERIFICATION_CODE_REGEX;

const guestLoginSchema = z.object({
  phone: bookingFieldsSchema.shape.phone,
  verificationCode: z
    .string()
    .trim()
    .regex(GUEST_CODE_REGEX, '请输入 6 位数字验证码'),
});

export interface GuestLoginValues {
  phone: string;
  verificationCode: string;
}

export function validateGuestLogin(values: GuestLoginValues): {
  errors: FieldErrors;
  data: { phone: string; verificationCode: string } | null;
} {
  const parsed = guestLoginSchema.safeParse(values);
  if (!parsed.success) return { errors: zodFieldErrors(parsed.error), data: null };
  return { errors: {}, data: parsed.data };
}

export interface GuestAdjustValues {
  checkIn: string;
  checkOut: string;
  roomCount: number;
}

/** 宾客改期/改间数只校验日期窗口与间数，人数沿用原订单。 */
export function validateGuestAdjust(
  values: GuestAdjustValues,
  today: string = todayISO(),
): FieldErrors {
  return validateStay({
    checkIn: values.checkIn,
    checkOut: values.checkOut,
    adultCount: 1,
    childCount: 0,
    roomCount: values.roomCount,
  }, today);
}

/** 宾客登录后的回跳地址只允许站内公开路径。 */
export function safeGuestNextPath(value: string | null, fallback = '/orders'): string {
  if (!value) return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  if (value.startsWith('/login') || value.startsWith('/staff')) return fallback;
  return value;
}

export const orderLookupSchema = z.object({
  orderNo: z
    .string()
    .trim()
    .min(1, '请输入订单号')
    .max(32, '订单号格式不正确')
    .regex(/^YJ\d{14}$/i, '订单号形如 YJ20261214000001'),
  phone: z.string().trim().regex(PHONE_REGEX, '请输入 11 位手机号'),
});

export function safeNextPath(value: string | null, fallback = '/staff'): string {
  if (!value) return fallback;
  if (!value.startsWith('/staff') || value.startsWith('//')) return fallback;
  return value;
}

export function parseInteger(value: string | null, fallback: number): number {
  if (value === null) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : fallback;
}

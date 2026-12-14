import { describe, expect, it } from 'vitest';
import {
  parseInteger,
  safeNextPath,
  safeGuestNextPath,
  validateBookingForm,
  validateCheckinForm,
  validateGuestAdjust,
  validateGuestLogin,
  validateStay,
  validateWalkInForm,
} from './validation';

const TODAY = '2026-12-14';

describe('validateStay', () => {
  const valid = {
    checkIn: '2026-12-18',
    checkOut: '2026-12-20',
    adultCount: 2,
    childCount: 0,
    roomCount: 1,
  };

  it('合法区间没有错误', () => {
    expect(validateStay(valid, TODAY)).toEqual({});
  });

  it('离店必须晚于入住', () => {
    expect(validateStay({ ...valid, checkOut: '2026-12-18' }, TODAY)['checkOut']).toBe(
      '离店日期必须晚于入住日期',
    );
  });

  it('入住日不能早于今天', () => {
    expect(validateStay({ ...valid, checkIn: '2026-12-13' }, TODAY)['checkIn']).toBe(
      '入住日期不能早于今天',
    );
  });

  it('最多 30 晚', () => {
    expect(validateStay({ ...valid, checkOut: '2027-01-20' }, TODAY)['checkOut']).toBe(
      '单次预定最多 30 晚',
    );
  });

  it('人数、房间数与总人数上限', () => {
    expect(validateStay({ ...valid, roomCount: 4 }, TODAY)['roomCount']).toBeTruthy();
    expect(validateStay({ ...valid, adultCount: 7 }, TODAY)['adultCount']).toBeTruthy();
    expect(validateStay({ ...valid, childCount: 5 }, TODAY)['childCount']).toBeTruthy();
    expect(validateStay({ ...valid, adultCount: 5, childCount: 4 }, TODAY)['guestTotal']).toBe(
      '成人加儿童不能超过 8 人',
    );
  });
});

describe('validateBookingForm', () => {
  const base = {
    guestName: '林晚',
    phone: '13800138000',
    email: '',
    arrivalTime: '18:30',
    specialRequests: '',
    agreeRules: true,
  };

  it('合法表单返回裁剪后的数据', () => {
    const result = validateBookingForm({ ...base, guestName: ' 林晚 ' });
    expect(result.errors).toEqual({});
    expect(result.data?.guestName).toBe('林晚');
  });

  it('手机号、姓名与规则确认', () => {
    expect(validateBookingForm({ ...base, phone: '12800138000' }).errors['phone']).toBeTruthy();
    expect(validateBookingForm({ ...base, guestName: '林' }).errors['guestName']).toBeTruthy();
    expect(validateBookingForm({ ...base, guestName: '林晚123' }).errors['guestName']).toBeTruthy();
    expect(validateBookingForm({ ...base, agreeRules: false }).errors['agreeRules']).toBeTruthy();
  });

  it('到店时间与特殊需求上限', () => {
    expect(validateBookingForm({ ...base, arrivalTime: '25:00' }).errors['arrivalTime']).toBeTruthy();
    expect(
      validateBookingForm({ ...base, specialRequests: 'a'.repeat(301) }).errors['specialRequests'],
    ).toBeTruthy();
    expect(validateBookingForm({ ...base, specialRequests: 'a'.repeat(300) }).errors).toEqual({});
  });
});

describe('validateCheckinForm', () => {
  const base = {
    idType: 'id_card' as const,
    idNo: '110101199001011234',
    depositYuan: '200',
    depositMethod: 'cash' as const,
    note: '',
  };

  it('合法证件与押金转换为分', () => {
    const result = validateCheckinForm(base);
    expect(result.errors).toEqual({});
    expect(result.data?.depositCents).toBe(20000);
  });

  it('身份证 18 位校验', () => {
    expect(validateCheckinForm({ ...base, idNo: '11010119900101123' }).errors['idNo']).toBeTruthy();
    expect(validateCheckinForm({ ...base, idNo: '11010119900101123X' }).errors['idNo']).toBeUndefined();
    expect(validateCheckinForm({ ...base, idNo: '110101199001011234' }).errors['idNo']).toBeUndefined();
  });

  it('押金上限 10,000 元', () => {
    expect(validateCheckinForm({ ...base, depositYuan: '10001' }).errors['depositYuan']).toBeTruthy();
    expect(validateCheckinForm({ ...base, depositYuan: '10000' }).errors['depositYuan']).toBeUndefined();
  });

  it('两间房的押金按合计提交', () => {
    const result = validateCheckinForm({ ...base, depositYuan: '200' }, 2);
    expect(result.errors).toEqual({});
    expect(result.data?.depositCents).toBe(40000);
  });

  it('押金上限按房间数合计校验', () => {
    const over = validateCheckinForm({ ...base, depositYuan: '6000' }, 2);
    expect(over.errors['depositYuan']).toBe('押金合计需在 0–10,000 元之间');
    const exact = validateCheckinForm({ ...base, depositYuan: '5000' }, 2);
    expect(exact.errors['depositYuan']).toBeUndefined();
    expect(exact.data?.depositCents).toBe(1000000);
  });
});

describe('validateWalkInForm', () => {
  const base = {
    roomTypeId: '2',
    checkOut: '2026-12-15',
    roomCount: 1,
    adultCount: 2,
    childCount: 0,
    guestName: '赵启',
    phone: '13900139000',
    arrivalTime: '',
    specialRequests: '',
    idType: 'id_card' as const,
    idNo: '110101199001011234',
    depositYuan: '200',
    depositMethod: 'cash' as const,
  };

  it('合法散客入住返回数字房型与押金分', () => {
    const result = validateWalkInForm(base, TODAY);
    expect(result.errors).toEqual({});
    expect(result.data?.roomTypeId).toBe(2);
    expect(result.data?.depositCents).toBe(20000);
  });

  it('离店必须晚于今天', () => {
    expect(validateWalkInForm({ ...base, checkOut: TODAY }, TODAY).errors['checkOut']).toBeTruthy();
  });

  it('房型必选', () => {
    expect(validateWalkInForm({ ...base, roomTypeId: '' }, TODAY).errors['roomTypeId']).toBeTruthy();
  });

  it('散客两间房按合计提交押金', () => {
    const result = validateWalkInForm({ ...base, roomCount: 2, depositYuan: '200' }, TODAY);
    expect(result.errors).toEqual({});
    expect(result.data?.depositCents).toBe(40000);
  });

  it('散客押金合计超上限时拒绝', () => {
    const result = validateWalkInForm({ ...base, roomCount: 2, depositYuan: '6000' }, TODAY);
    expect(result.data).toBeNull();
    expect(result.errors['depositYuan']).toBe('押金合计需在 0–10,000 元之间');
  });
});

describe('宾客登录与改期校验', () => {
  it('手机号与 6 位验证码', () => {
    const result = validateGuestLogin({ phone: ' 13800138000 ', verificationCode: ' 123456 ' });
    expect(result.errors).toEqual({});
    expect(result.data).toEqual({ phone: '13800138000', verificationCode: '123456' });
    expect(
      validateGuestLogin({ phone: '12800138000', verificationCode: '123456' }).errors['phone'],
    ).toBeTruthy();
    expect(
      validateGuestLogin({ phone: '13800138000', verificationCode: '12345' }).errors[
        'verificationCode'
      ],
    ).toBe('请输入 6 位数字验证码');
    expect(
      validateGuestLogin({ phone: '13800138000', verificationCode: 'abcdef' }).errors[
        'verificationCode'
      ],
    ).toBeTruthy();
  });

  it('改期校验日期窗口、晚数与间数', () => {
    expect(
      validateGuestAdjust(
        { checkIn: '2026-12-20', checkOut: '2026-12-22', roomCount: 2 },
        TODAY,
      ),
    ).toEqual({});
    expect(
      validateGuestAdjust(
        { checkIn: '2026-12-20', checkOut: '2026-12-20', roomCount: 1 },
        TODAY,
      )['checkOut'],
    ).toBeTruthy();
    expect(
      validateGuestAdjust(
        { checkIn: '2026-12-20', checkOut: '2026-12-22', roomCount: 4 },
        TODAY,
      )['roomCount'],
    ).toBeTruthy();
    expect(
      validateGuestAdjust(
        { checkIn: '2026-12-13', checkOut: '2026-12-22', roomCount: 1 },
        TODAY,
      )['checkIn'],
    ).toBeTruthy();
  });

  it('登录回跳只允许站内公开路径', () => {
    expect(safeGuestNextPath('/book/1?checkIn=2026-12-20')).toBe(
      '/book/1?checkIn=2026-12-20',
    );
    expect(safeGuestNextPath('/orders/YJ20261214000001')).toBe(
      '/orders/YJ20261214000001',
    );
    expect(safeGuestNextPath('https://evil.example')).toBe('/orders');
    expect(safeGuestNextPath('//evil.example')).toBe('/orders');
    expect(safeGuestNextPath('/staff/orders')).toBe('/orders');
    expect(safeGuestNextPath(null)).toBe('/orders');
  });
});

describe('小工具', () => {
  it('safeNextPath 只允许员工路径', () => {
    expect(safeNextPath('/staff/orders')).toBe('/staff/orders');
    expect(safeNextPath('https://evil.example')).toBe('/staff');
    expect(safeNextPath('//evil.example')).toBe('/staff');
    expect(safeNextPath(null)).toBe('/staff');
  });

  it('parseInteger 回退', () => {
    expect(parseInteger('2', 1)).toBe(2);
    expect(parseInteger(null, 1)).toBe(1);
    expect(parseInteger('x', 1)).toBe(1);
  });
});

import { Link, useLocation, useParams } from 'react-router-dom';
import {
  ArrowRight,
  CalendarCheck,
  Check,
  ClipboardList,
  Clock,
  CreditCard,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import type { OrderDetail } from '@hotel/contract';
import { formatDateCN, formatDateTime, nightsBetween } from '../../lib/dates';
import { formatMoney } from '../../lib/format';
import { usePageMeta } from '../../hooks/usePageMeta';
import { OrderStatusBadge } from '../../components/ui/Badge';
import { PriceBreakdown } from '../../components/ui/Display';
import { CopyButton } from '../../components/ui/Controls';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/Feedback';

const ORDER_NO_PATTERN = /^YJ\d{14}$/i;

export function BookingSuccessPage() {
  const { orderNo = '' } = useParams();
  const location = useLocation();
  const order = (location.state as { order?: OrderDetail } | null)?.order;
  const validOrderNo = ORDER_NO_PATTERN.test(order?.orderNo ?? orderNo);

  usePageMeta(
    order ? `预定成功 ${order.orderNo} · 屿居 YUJU HOTEL` : '预定成功 · 屿居 YUJU HOTEL',
    order ? `订单 ${order.orderNo} 已提交，${formatDateCN(order.checkIn)} 入住。` : undefined,
  );

  if (!validOrderNo) {
    return (
      <div className="container-editorial py-20">
        <ErrorState
          title="订单号格式不正确"
          description="订单号形如 YJ20261214000001。可以到「我的预定」用订单号和手机号查询。"
        />
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/orders"
            className="inline-flex min-h-11 items-center gap-2 border border-forest bg-forest px-4 text-[13px] text-paper"
          >
            去查询订单
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 border border-line bg-paper px-4 text-[13px] text-moss"
          >
            返回首页
          </Link>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="container-editorial max-w-2xl py-16 md:py-24">
        <span
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-full border border-success/40 bg-success/10 text-success"
        >
          <Check className="h-6 w-6" />
        </span>
        <p className="label-caps mt-6 text-brass-text">Reservation Submitted</p>
        <h1 className="mt-2 text-[34px] leading-tight text-ink md:text-[44px]">预定已提交</h1>
        <p className="mt-4 text-[14px] leading-7 text-moss">
          订单号 <span className="font-mono text-ink">{orderNo}</span>{' '}
          已生成。当前页面拿不到完整订单信息（例如刷新过页面）。为了不把个人信息留在浏览器里，
          请到「我的预定」重新输入订单号和手机号查询。
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            to={`/orders?orderNo=${encodeURIComponent(orderNo)}`}
            className="inline-flex min-h-12 items-center gap-2 border border-forest bg-forest px-5 text-[13px] text-paper"
          >
            <ClipboardList aria-hidden="true" className="h-4 w-4" />
            去「我的预定」查询
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-12 items-center gap-2 border border-line bg-paper px-5 text-[13px] text-moss"
          >
            返回首页
          </Link>
        </div>
        <div className="mt-8 border border-line bg-paper p-5 text-[12px] leading-6 text-moss">
          <p className="font-medium text-ink">查询需要两样信息</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>订单号：{orderNo}</li>
            <li>预定人手机号：提交预定时填写的 11 位号码</li>
          </ul>
        </div>
      </div>
    );
  }

  const nights = order.nights || nightsBetween(order.checkIn, order.checkOut);
  const deposits = order.payments
    .filter((payment) => payment.kind === 'deposit')
    .reduce((sum, payment) => sum + payment.amountCents, 0);

  return (
    <div className="container-editorial max-w-4xl py-10 md:py-16">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-success/40 bg-success/10 text-success"
        >
          <Check className="h-5 w-5" />
        </span>
        <div>
          <p className="label-caps text-brass-text">Reservation Confirmed</p>
          <h1 className="mt-1 text-[32px] leading-tight text-ink md:text-[42px]">预定已提交</h1>
        </div>
      </div>
      <p className="mt-4 max-w-2xl text-[14px] leading-7 text-moss">
        房间已为你保留，无需线上付款。到店后向前台报订单号或手机号即可办理入住。
      </p>

      <section className="mt-8 border border-line bg-paper" aria-labelledby="success-order-title">
        <div className="border-b border-line p-5 md:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] tracking-[0.1em] text-subtle">订单号</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h2
                  id="success-order-title"
                  className="font-mono text-[20px] tracking-[0.04em] text-ink md:text-[24px]"
                >
                  {order.orderNo}
                </h2>
                <CopyButton value={order.orderNo} label="复制订单号" />
              </div>
              <p className="mt-1 text-[11px] text-subtle">
                提交于 {formatDateTime(order.createdAt)} · 来源：官网预定
              </p>
            </div>
            <OrderStatusBadge status={order.status} />
          </div>
        </div>

        <div className="grid gap-8 p-5 md:grid-cols-2 md:p-7">
          <div>
            <h3 className="flex items-center gap-2 text-[18px] text-ink">
              <CalendarCheck aria-hidden="true" className="h-4 w-4 text-brass-text" />
              入住信息
            </h3>
            <dl className="mt-4 space-y-3 text-[13px]">
              <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                <dt className="text-subtle">房型</dt>
                <dd className="text-right text-ink">
                  {order.roomTypeName}
                  <span className="ml-1 text-[11px] text-subtle">{order.roomTypeEnglishName}</span>
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                <dt className="text-subtle">入住</dt>
                <dd className="text-right text-ink">{formatDateCN(order.checkIn)}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                <dt className="text-subtle">离店</dt>
                <dd className="text-right text-ink">{formatDateCN(order.checkOut)}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                <dt className="text-subtle">间数 / 晚数</dt>
                <dd className="text-right text-ink">
                  {order.roomCount} 间 · {nights} 晚
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                <dt className="text-subtle">入住人</dt>
                <dd className="text-right text-ink">{order.guestName}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                <dt className="text-subtle">手机号</dt>
                <dd className="text-right text-ink">{order.phoneMasked}</dd>
              </div>
              {order.arrivalTime ? (
                <div className="flex justify-between gap-4 border-b border-line/70 pb-2">
                  <dt className="text-subtle">预计到店</dt>
                  <dd className="text-right text-ink">{order.arrivalTime}</dd>
                </div>
              ) : null}
            </dl>
            <div className="mt-5 flex items-start gap-2 bg-sand/70 px-3 py-3 text-[12px] leading-6 text-moss">
              <Clock aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-brass-text" />
              14:00 后可入住，12:00 前退房。若晚于预计时间到店，可致电前台 0571-8888 6688。
            </div>
          </div>

          <div>
            <h3 className="flex items-center gap-2 text-[18px] text-ink">
              <CreditCard aria-hidden="true" className="h-4 w-4 text-brass-text" />
              费用
            </h3>
            <div className="mt-4">
              <PriceBreakdown
                nightlyRates={order.nightlyRates}
                roomCount={order.roomCount}
                totalCents={order.totalCents}
              />
            </div>
            <p className="mt-3 flex items-start gap-2 text-[12px] leading-6 text-moss">
              <Phone aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-brass-text" />
              到店支付；押金由前台按间收取，默认 ¥200/间。
              {deposits > 0 ? ` 已记录押金 ${formatMoney(deposits)}。` : ''}
            </p>
          </div>
        </div>
      </section>

      <section className="mt-6 border border-line bg-paper p-5 md:p-7" aria-labelledby="success-policy">
        <h2 id="success-policy" className="flex items-center gap-2 text-[20px] text-ink">
          <ShieldCheck aria-hidden="true" className="h-4 w-4 text-brass-text" />
          取消规则
        </h2>
        <p className="mt-2 text-[13px] leading-7 text-moss">
          {order.cancellationPolicy ||
            '入住日前可在「我的预定」自助取消，库存立即释放；入住当天起请联系酒店前台处理。'}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            to={`/orders?orderNo=${encodeURIComponent(order.orderNo)}`}
            className="inline-flex min-h-11 items-center gap-2 border border-forest bg-forest px-4 text-[13px] text-paper"
          >
            <ClipboardList aria-hidden="true" className="h-4 w-4" />
            查询或取消订单
          </Link>
          <Link
            to="/rooms"
            className="inline-flex min-h-11 items-center gap-2 border border-line bg-paper px-4 text-[13px] text-moss hover:border-brass hover:text-forest"
          >
            继续看房
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 px-4 text-[13px] text-subtle hover:text-forest"
          >
            返回首页
          </Link>
        </div>
        <p className="mt-4 text-[11px] leading-6 text-subtle">
          请保存订单号。刷新本页后不会在浏览器里保留手机号，需要到「我的预定」重新输入订单号与手机号查询。
        </p>
      </section>

      <div className="mt-8 flex justify-center">
        <Button variant="ghost" onClick={() => window.print()} icon={<Check className="h-4 w-4" />}>
          打印入住信息
        </Button>
      </div>
    </div>
  );
}

import { Link } from 'react-router-dom';
import { ArrowUpRight, Instagram, Mail, MapPin, Phone } from 'lucide-react';
import { BrandMark } from '../ui/Display';

export function SiteFooter() {
  return (
    <footer className="bg-forest text-sand">
      <div className="container-editorial py-14 md:py-20">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <BrandMark tone="light" asLink={false} />
            <p className="mt-6 max-w-sm text-[13px] leading-7 text-sand/75">
              三十间客房，藏在城市边缘。推窗是梧桐与水面，转身是灯火。
              <br />
              到店支付，不收取线上预付款。
            </p>
            <div className="mt-8 flex items-center gap-3">
              <a
                href="tel:+8657188886688"
                aria-label="拨打电话 0571-8888 6688"
                className="flex h-11 w-11 items-center justify-center border border-sand/25 text-sand/70 transition-colors hover:border-brass hover:text-brass"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="mailto:stay@yuju.example"
                aria-label="发送邮件至 stay@yuju.example"
                className="flex h-11 w-11 items-center justify-center border border-sand/25 text-sand/70 transition-colors hover:border-brass hover:text-brass"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
              </a>
              <span
                aria-hidden="true"
                className="flex h-11 w-11 items-center justify-center border border-sand/25 text-sand/40"
                title="社交媒体（演示）"
              >
                <Instagram className="h-4 w-4" />
              </span>
            </div>
          </div>

          <nav aria-label="页脚导航" className="md:col-span-2">
            <h2 className="label-caps text-sand/70">探索</h2>
            <ul className="mt-4 space-y-1">
              {[
                { to: '/', label: '首页' },
                { to: '/rooms', label: '客房' },
                { to: '/orders', label: '查询预定' },
                { to: '/staff/login', label: '员工入口' },
              ].map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="inline-flex min-h-11 items-center text-[13px] text-sand/75 transition-colors hover:text-paper"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="md:col-span-2">
            <h2 className="label-caps text-sand/70">到店</h2>
            <ul className="mt-4 space-y-2 text-[13px] leading-6 text-sand/75">
              <li>入住 14:00 后</li>
              <li>退房 12:00 前</li>
              <li>24 小时前台</li>
              <li>院内有 6 个车位</li>
            </ul>
          </div>

          <div className="md:col-span-3">
            <h2 className="label-caps text-sand/70">联系</h2>
            <address className="mt-4 space-y-2 text-[13px] not-italic leading-6 text-sand/75">
              <p className="flex items-start gap-2">
                <MapPin aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-brass" />
                杭州市西湖区西溪路 88 号
              </p>
              <p className="flex items-start gap-2">
                <Phone aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-brass" />
                <a href="tel:+8657188886688" className="hover:text-paper">
                  0571-8888 6688
                </a>
              </p>
              <p className="flex items-start gap-2">
                <Mail aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-brass" />
                <a href="mailto:stay@yuju.example" className="hover:text-paper">
                  stay@yuju.example
                </a>
              </p>
            </address>
            <Link
              to="/#location"
              className="mt-4 inline-flex items-center gap-1 text-[12px] text-sand/80 hover:text-paper"
            >
              查看位置
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-sand/20 pt-6 text-[11px] leading-5 text-sand/50 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 屿居 YUJU HOTEL · 演示项目，地址与备案号均为虚构</p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>浙ICP备2026000000号-1（演示）</span>
            <span aria-hidden="true">·</span>
            <span>杭州 · 中国</span>
          </p>
        </div>
      </div>
    </footer>
  );
}

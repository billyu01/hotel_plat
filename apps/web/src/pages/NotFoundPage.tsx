import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { BrandMark } from '../components/ui/Display';
import { usePageMeta } from '../hooks/usePageMeta';

export function NotFoundPage() {
  usePageMeta(
    '页面不存在 · 屿居 YUJU HOTEL',
    '这个地址没有对应的页面。可以返回首页或查看今天的空房。',
  );
  return (
    <div className="container-editorial flex min-h-[62vh] flex-col items-center justify-center py-20 text-center">
      <p className="label-caps text-brass-text">404 / Not Found</p>
      <p className="mt-6 font-display text-[96px] leading-none text-line md:text-[140px]" aria-hidden="true">
        404
      </p>
      <h1 className="-mt-3 text-[32px] leading-tight text-ink md:text-[42px]">
        房间还在，路走岔了。
      </h1>
      <p className="mt-4 max-w-md text-[14px] leading-7 text-moss">
        这个地址没有对应的页面。可以回到首页重新开始，或者直接看看今天的空房。
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/"
          className="inline-flex min-h-12 items-center gap-2 border border-forest bg-forest px-5 text-[13px] text-paper transition-colors hover:bg-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          返回首页
        </Link>
        <Link
          to="/rooms"
          className="inline-flex min-h-12 items-center gap-2 border border-line bg-paper px-5 text-[13px] text-moss transition-colors hover:border-brass hover:text-forest"
        >
          查看客房
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      <div className="mt-12 opacity-70">
        <BrandMark asLink={false} />
      </div>
    </div>
  );
}

export function StaffNotFoundPage() {
  usePageMeta(
    '页面不存在 · 屿居员工工作台',
    '员工后台没有这个页面，请返回今日看板。',
  );
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 py-16 text-center">
      <p className="label-caps text-brass-text">404 / Staff</p>
      <h1 className="mt-4 text-[32px] text-ink">页面不存在</h1>
      <p className="mt-3 max-w-md text-[14px] leading-7 text-moss">
        员工后台没有这个页面，可能是链接过期或输入有误。返回今日看板继续工作。
      </p>
      <Link
        to="/staff"
        className="mt-6 inline-flex min-h-12 items-center gap-2 border border-forest bg-forest px-5 text-[13px] text-paper"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        返回看板
      </Link>
    </div>
  );
}

export function ForbiddenPage() {
  usePageMeta(
    '无权限 · 屿居员工工作台',
    '当前账号没有访问价格日历或经营日报的权限，请联系店长。',
  );
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 py-16 text-center">
      <p className="label-caps text-danger">403 / Forbidden</p>
      <h1 className="mt-4 text-[32px] text-ink">这里只对店长开放</h1>
      <p className="mt-3 max-w-md text-[14px] leading-7 text-moss">
        当前账号没有查看价格日历或经营日报的权限。前台功能不受影响；需要权限请联系店长。
      </p>
      <Link
        to="/staff"
        className="mt-6 inline-flex min-h-12 items-center gap-2 border border-forest bg-forest px-5 text-[13px] text-paper"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        返回今日看板
      </Link>
    </div>
  );
}

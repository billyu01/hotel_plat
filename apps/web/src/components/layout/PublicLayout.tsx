import { Outlet, useLocation } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { ScrollToTop } from '../../hooks/usePageMeta';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

export function PublicLayout() {
  const location = useLocation();
  const isHome = location.pathname === '/';

  return (
    <div className="flex min-h-screen flex-col bg-sand">
      <ScrollToTop />
      <a
        href="#main-content"
        className="sr-only z-[200] focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:bg-forest focus:px-4 focus:py-3 focus:text-[13px] focus:text-paper"
      >
        跳到主要内容
      </a>
      <SiteHeader />
      <main
        id="main-content"
        className={cn('flex-1', !isHome && 'pt-16 md:pt-20')}
        tabIndex={-1}
      >
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  );
}

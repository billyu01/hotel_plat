import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowRight, Menu } from 'lucide-react';
import { cn } from '../../lib/cn';
import { BrandMark } from '../ui/Display';
import { IconButton } from '../ui/Button';
import { Drawer } from '../ui/Overlay';

const navigation = [
  { to: '/', label: '首页' },
  { to: '/rooms', label: '客房' },
  { to: '/orders', label: '我的预定' },
];

export function SiteHeader() {
  const location = useLocation();
  const isHome = location.pathname === '/';
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = (): void => setScrolled(window.scrollY > 80);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  const solid = !isHome || scrolled;

  return (
    <>
      <header
        className={cn(
          'fixed inset-x-0 top-0 z-50 transition-colors duration-300',
          solid
            ? 'border-b border-line bg-paper/95 backdrop-blur-sm'
            : 'border-b border-transparent bg-transparent',
        )}
      >
        <div className="container-editorial flex h-16 items-center justify-between gap-4 md:h-20">
          <BrandMark tone={solid ? 'dark' : 'light'} />

          <nav aria-label="主导航" className="hidden items-center gap-8 md:flex">
            {navigation.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'underline-grow relative py-2 text-[13px] tracking-[0.08em] transition-colors',
                    solid
                      ? isActive
                        ? 'text-forest'
                        : 'text-moss hover:text-ink'
                      : isActive
                        ? 'text-paper'
                        : 'text-paper/70 hover:text-paper',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/staff/login"
              className={cn(
                'hidden min-h-11 items-center px-2 text-[12px] tracking-[0.08em] transition-colors md:inline-flex',
                solid ? 'text-subtle hover:text-forest' : 'text-paper/60 hover:text-paper',
              )}
            >
              员工入口
            </Link>
            <Link
              to="/rooms"
              className={cn(
                'hidden min-h-11 items-center gap-2 border px-4 text-[12px] tracking-[0.08em] transition-colors sm:inline-flex',
                solid
                  ? 'border-forest bg-forest text-paper hover:bg-ink'
                  : 'border-paper/60 bg-paper/10 text-paper hover:bg-paper hover:text-ink',
              )}
            >
              查看空房
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <IconButton
              label="打开导航菜单"
              onClick={() => setMenuOpen(true)}
              aria-expanded={menuOpen}
              className={cn(
                'md:hidden',
                solid
                  ? 'border-line bg-paper text-ink'
                  : 'border-paper/40 bg-ink/10 text-paper',
              )}
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </IconButton>
          </div>
        </div>
      </header>

      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title="屿居导航" eyebrow="YUJU HOTEL">
        <div className="flex min-h-full flex-col px-6 py-6">
          <nav aria-label="移动端主导航" className="flex flex-col">
            {navigation.map((item, index) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-14 items-center justify-between gap-4 border-b border-line/70 py-3 font-display text-[26px]',
                    isActive ? 'text-forest' : 'text-ink hover:text-forest',
                  )
                }
              >
                {item.label}
                <span className="label-caps text-brass-text">0{index + 1}</span>
              </NavLink>
            ))}
          </nav>
          <div className="mt-8 flex flex-col gap-3">
            <Link
              to="/rooms"
              className="inline-flex min-h-12 items-center justify-center gap-2 border border-forest bg-forest px-5 text-[13px] tracking-[0.08em] text-paper"
            >
              查看空房
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/staff/login"
              className="inline-flex min-h-12 items-center justify-center border border-line bg-paper px-5 text-[13px] tracking-[0.08em] text-moss"
            >
              员工入口
            </Link>
          </div>
          <p className="mt-auto pt-10 text-[11px] leading-6 text-subtle">
            入住 14:00 后 · 退房 12:00 前
            <br />
            杭州 · 西溪路 88 号
          </p>
        </div>
      </Drawer>
    </>
  );
}

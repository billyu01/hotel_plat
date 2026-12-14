import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  BedDouble,
  CalendarRange,
  ClipboardList,
  DoorOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  RotateCcw,
} from 'lucide-react';
import type { StaffUser } from '@hotel/contract';
import { getMe, logout } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import { ApiError, UNAUTHORIZED_EVENT, errorMessage } from '../../lib/api';
import { cn } from '../../lib/cn';
import { ROLE_LABEL } from '../../lib/status';
import { BrandMark } from '../ui/Display';
import { IconButton } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { Spinner } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { ForbiddenPage } from '../../pages/NotFoundPage';
import { ErrorState } from '../ui/Feedback';

interface StaffContextValue {
  user: StaffUser;
}

const StaffContext = createContext<StaffContextValue | null>(null);

export function useStaffUser(): StaffUser {
  const context = useContext(StaffContext);
  if (!context) throw new Error('useStaffUser 必须在员工布局内使用');
  return context.user;
}

const navItems = [
  { to: '/staff', label: '今日看板', icon: LayoutDashboard, end: true },
  { to: '/staff/orders', label: '订单管理', icon: ClipboardList },
  { to: '/staff/checkin', label: '办理入住', icon: DoorOpen },
  { to: '/staff/rooms', label: '房态看板', icon: BedDouble },
  { to: '/staff/rates', label: '价格日历', icon: CalendarRange, managerOnly: true },
  { to: '/staff/reports', label: '经营日报', icon: BarChart3, managerOnly: true },
] as const;

function AuthLoading() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-sand">
      <BrandMark asLink={false} />
      <p className="flex items-center gap-2 text-[12px] text-subtle" role="status">
        <Spinner className="h-3.5 w-3.5" />
        正在确认登录状态
      </p>
    </div>
  );
}

function SidebarNav({
  role,
  onNavigate,
}: {
  role: StaffUser['role'];
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="员工导航" className="flex flex-col gap-0.5">
      {navItems
        .filter((item) => !('managerOnly' in item) || role === 'manager')
        .map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={'end' in item ? item.end : false}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex min-h-11 items-center gap-3 border-l-2 px-4 text-[13px] tracking-[0.02em] transition-colors',
                  isActive
                    ? 'border-brass bg-paper/[0.07] text-paper'
                    : 'border-transparent text-sand/70 hover:bg-paper/[0.04] hover:text-paper',
                )
              }
            >
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              {item.label}
            </NavLink>
          );
        })}
    </nav>
  );
}

function StaffSidebar({
  user,
  onLogout,
  loggingOut,
}: {
  user: StaffUser;
  onLogout: () => void;
  loggingOut: boolean;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="px-6 pb-8 pt-7">
        <BrandMark tone="light" />
        <p className="mt-5 text-[10px] leading-5 tracking-[0.12em] text-sand/70">
          员工工作台 · STAFF
        </p>
      </div>
      <div className="px-3">
        <SidebarNav role={user.role} />
      </div>
      <div className="mt-auto border-t border-sand/10 px-5 py-5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-brass/40 bg-brass/10 font-display text-[14px] text-brass"
          >
            {user.displayName.slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] text-paper">{user.displayName}</p>
            <p className="text-[10px] text-sand/70">{ROLE_LABEL[user.role]}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut}
            aria-label="退出登录"
            title="退出登录"
            className="flex h-11 w-11 items-center justify-center text-sand/50 transition-colors hover:text-paper disabled:opacity-40"
          >
            {loggingOut ? <Spinner className="h-4 w-4" /> : <LogOut className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
        <Link
          to="/"
          className="mt-4 inline-flex min-h-10 items-center gap-2 text-[11px] text-sand/70 transition-colors hover:text-paper"
        >
          <RotateCcw aria-hidden="true" className="h-3 w-3" />
          返回官网
        </Link>
      </div>
    </div>
  );
}

export function StaffLayout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const authQuery = useQuery({
    queryKey: queryKeys.auth,
    queryFn: getMe,
    retry: false,
    staleTime: 5 * 60_000,
  });

  const nextPath = `${location.pathname}${location.search}`;

  useEffect(() => {
    const handleUnauthorized = (): void => {
      queryClient.removeQueries({ queryKey: queryKeys.auth });
      navigate(`/staff/login?next=${encodeURIComponent(nextPath)}`, { replace: true });
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [navigate, nextPath, queryClient]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const handleLogout = async (): Promise<void> => {
    setLoggingOut(true);
    try {
      await logout();
      queryClient.removeQueries({ queryKey: queryKeys.auth });
      toast.success('已退出登录');
      navigate('/staff/login', { replace: true });
    } catch {
      toast.error('退出时网络异常，请稍后再试');
    } finally {
      setLoggingOut(false);
    }
  };

  if (authQuery.isPending) return <AuthLoading />;

  if (authQuery.isError) {
    const error = authQuery.error;
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      return (
        <Navigate
          to={`/staff/login?next=${encodeURIComponent(nextPath)}`}
          replace
        />
      );
    }
    return (
      <div className="min-h-screen bg-sand">
        <div className="container-editorial max-w-2xl py-16">
          <BrandMark />
          <ErrorState
            className="mt-8"
            title="暂时无法确认登录状态"
            description={errorMessage(error)}
            onRetry={() => void authQuery.refetch()}
            retrying={authQuery.isFetching}
          />
          <p className="mt-4 text-[11px] leading-6 text-subtle">
            这不是退出登录。若持续出现，请检查网络或稍后再试。
          </p>
        </div>
      </div>
    );
  }

  if (!authQuery.data) {
    return (
      <Navigate
        to={`/staff/login?next=${encodeURIComponent(nextPath)}`}
        replace
      />
    );
  }

  const user = authQuery.data.user;

  return (
    <StaffContext.Provider value={{ user }}>
      <div className="min-h-screen bg-sand lg:pl-[240px]">
        <a
          href="#staff-main"
          className="sr-only z-[200] focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:bg-forest focus:px-4 focus:py-3 focus:text-[13px] focus:text-paper"
        >
          跳到主要内容
        </a>

        <aside className="fixed inset-y-0 left-0 z-40 hidden w-[240px] bg-ink lg:block">
          <StaffSidebar user={user} onLogout={() => void handleLogout()} loggingOut={loggingOut} />
        </aside>

        <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-line bg-paper/95 px-4 backdrop-blur-sm lg:hidden">
          <div className="flex items-center gap-3">
            <IconButton label="打开员工导航" onClick={() => setMenuOpen(true)}>
              <Menu className="h-5 w-5" aria-hidden="true" />
            </IconButton>
            <BrandMark compact />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-subtle">{ROLE_LABEL[user.role]}</span>
            <span className="font-display text-[14px] text-ink">{user.displayName}</span>
          </div>
        </header>

        <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title="员工导航">
          <div className="flex h-full flex-col bg-ink">
            <div className="px-6 py-6">
              <BrandMark tone="light" />
            </div>
            <div className="px-3">
              <SidebarNav role={user.role} onNavigate={() => setMenuOpen(false)} />
            </div>
            <div className="mt-auto border-t border-sand/10 px-5 py-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] text-paper">{user.displayName}</p>
                  <p className="text-[10px] text-sand/70">{ROLE_LABEL[user.role]}</p>
                </div>
                <IconButton
                  label="退出登录"
                  onClick={() => void handleLogout()}
                  disabled={loggingOut}
                  className="border-sand/20 text-sand/70 hover:text-paper"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </IconButton>
              </div>
            </div>
          </div>
        </Drawer>

        <main id="staff-main" tabIndex={-1} className="min-h-screen pb-16">
          <Outlet />
        </main>
      </div>
    </StaffContext.Provider>
  );
}

export function ManagerOnly({ children }: { children: ReactNode }) {
  const user = useStaffUser();
  if (user.role !== 'manager') return <ForbiddenPage />;
  return <>{children}</>;
}

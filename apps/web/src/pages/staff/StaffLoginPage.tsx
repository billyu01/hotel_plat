import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronDown, Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getMe, login } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import { safeNextPath } from '../../lib/validation';
import { ApiError, errorMessage } from '../../lib/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { BrandMark } from '../../components/ui/Display';
import { Button, Spinner } from '../../components/ui/Button';
import { FieldShell } from '../../components/ui/Field';
import { InlineNotice } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

export function StaffLoginPage() {
  usePageMeta(
    '员工登录 · 屿居 YUJU HOTEL',
    '屿居员工工作台登录。前台与店长使用各自账号，登录后可办理入住、退房、查看房态与经营数据。',
  );
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const nextPath = safeNextPath(searchParams.get('next'));

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [errorDetail, setErrorDetail] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ username?: string; password?: string }>({});

  const meQuery = useQuery({
    queryKey: queryKeys.auth,
    queryFn: getMe,
    retry: false,
    staleTime: 60_000,
    enabled: true,
  });

  useEffect(() => {
    if (meQuery.data?.user) {
      navigate(nextPath, { replace: true });
    }
  }, [meQuery.data, navigate, nextPath]);

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.auth, data);
      toast.success('登录成功', `欢迎回来，${data.user.displayName}`);
      navigate(nextPath, { replace: true });
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError('用户名或密码不正确');
          setErrorDetail('请确认账号与密码；连续失败过多会被暂时限流。');
        } else if (err.status === 429) {
          setError('尝试次数过多，请稍后再试');
          setErrorDetail(
            err.retryAfterSec
              ? `请在 ${err.retryAfterSec} 秒后重试。登录失败只限流，不会锁定账号。`
              : '登录失败只限流，不会锁定账号。',
          );
        } else if (err.status === 403) {
          setError('该账号已停用');
          setErrorDetail('请联系店长或系统管理员处理。');
        } else {
          setError('登录失败');
          setErrorDetail(errorMessage(err));
        }
      } else {
        setError('登录失败');
        setErrorDetail(errorMessage(err));
      }
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (mutation.isPending) return;
    const nextErrors: { username?: string; password?: string } = {};
    if (!username.trim()) nextErrors.username = '请输入账号';
    if (!password) nextErrors.password = '请输入密码';
    setFieldErrors(nextErrors);
    if (nextErrors.username || nextErrors.password) {
      const first = nextErrors.username ? 'staff-username' : 'staff-password';
      document.getElementById(first)?.focus();
      return;
    }
    setError('');
    setErrorDetail('');
    mutation.mutate({ username: username.trim(), password });
  };

  if (meQuery.data?.user) {
    return <Navigate to={nextPath} replace />;
  }

  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[55fr_45fr]">
      <section className="relative hidden overflow-hidden bg-ink lg:block" aria-label="屿居品牌">
        <img
          src="/images/lobby.jpg"
          alt="暮色中的屿居建筑与水面"
          className="absolute inset-0 h-full w-full object-cover"
          fetchPriority="high"
        />
        <div aria-hidden="true" className="hero-shade absolute inset-0" />
        <div className="relative z-10 flex h-full flex-col justify-between p-10 xl:p-14">
          <BrandMark tone="light" />
          <div className="max-w-lg">
            <p className="label-caps text-paper/60">STAFF WORKSPACE</p>
            <p className="mt-5 font-display text-[38px] leading-[1.4] text-paper xl:text-[46px]">
              把今天的房间，
              <br />
              一间一间安排好。
            </p>
            <p className="mt-6 max-w-md text-[13px] leading-7 text-paper/65">
              到店、退房、清洁与维修都在同一张房态图上。价格与经营数据只对店长开放。
            </p>
            <div className="mt-8 flex items-center gap-6 border-t border-paper/15 pt-5 text-[11px] tracking-[0.12em] text-paper/45">
              <span>30 ROOMS</span>
              <span>4 TYPES</span>
              <span>24H FRONT DESK</span>
            </div>
          </div>
          <p className="text-[10px] leading-5 text-paper/35">
            屿居 YUJU HOTEL · 员工专用入口 · 会话有效期 12 小时
          </p>
        </div>
      </section>

      <section className="flex min-h-screen flex-col">
        <div className="flex items-center justify-between border-b border-line px-5 py-4 lg:hidden">
          <BrandMark />
          <a href="/" className="min-h-11 text-[11px] leading-[44px] text-subtle">
            返回官网
          </a>
        </div>

        <div className="flex flex-1 items-center justify-center px-5 py-12 sm:px-10">
          <div className="w-full max-w-[380px]">
            <p className="label-caps text-brass-text">Staff Login</p>
            <h1 className="mt-3 text-[36px] leading-tight text-ink">员工登录</h1>
            <p className="mt-3 text-[13px] leading-6 text-moss">
              使用酒店分配的账号登录。前台与店长看到的导航不同，权限由服务端校验。
            </p>

            {meQuery.isPending ? (
              <p className="mt-6 flex items-center gap-2 text-[12px] text-subtle" role="status">
                <Spinner className="h-3.5 w-3.5" />
                正在检查登录状态
              </p>
            ) : null}

            {error ? (
              <div className="mt-6">
                <InlineNotice tone="danger">
                  <p className="font-medium">{error}</p>
                  {errorDetail ? <p className="mt-1 text-[12px] opacity-80">{errorDetail}</p> : null}
                </InlineNotice>
              </div>
            ) : null}

            <form onSubmit={submit} noValidate data-testid="login-form" className="mt-7 space-y-5">
              <FieldShell
                id="staff-username"
                label="账号"
                required
                error={fieldErrors.username}
              >
                <div className="relative">
                  <UserRound
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
                  />
                  <input
                    id="staff-username"
                    name="username"
                    autoComplete="username"
                    value={username}
                    onChange={(event) => {
                      setUsername(event.target.value);
                      setFieldErrors((current) => ({ ...current, username: undefined }));
                    }}
                    aria-invalid={fieldErrors.username ? true : undefined}
                    aria-describedby={fieldErrors.username ? 'staff-username-error' : undefined}
                    className="h-12 w-full rounded-[2px] border border-line bg-paper pl-10 pr-3 text-[15px] text-ink transition-colors hover:border-moss focus:border-brass focus:outline-none"
                    placeholder="例如 frontdesk"
                  />
                </div>
              </FieldShell>

              <FieldShell
                id="staff-password"
                label="密码"
                required
                error={fieldErrors.password}
              >
                <div className="relative">
                  <LockKeyhole
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
                  />
                  <input
                    id="staff-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setFieldErrors((current) => ({ ...current, password: undefined }));
                    }}
                    aria-invalid={fieldErrors.password ? true : undefined}
                    aria-describedby={fieldErrors.password ? 'staff-password-error' : undefined}
                    className="h-12 w-full rounded-[2px] border border-line bg-paper pl-10 pr-12 text-[15px] text-ink transition-colors hover:border-moss focus:border-brass focus:outline-none"
                    placeholder="请输入密码"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-subtle hover:text-ink"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </FieldShell>

              <Button
                type="submit"
                size="lg"
                fullWidth
                loading={mutation.isPending}
                loadingText="正在登录…"
              >
                登录
              </Button>
            </form>

            <details className="group mt-7 border-t border-line pt-5 text-[12px] text-subtle">
              <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 text-[11px] tracking-[0.08em] text-subtle marker:content-none">
                <span>演示环境账号</span>
                <ChevronDown
                  aria-hidden="true"
                  className="h-4 w-4 text-brass-text transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="mt-2 space-y-1 font-mono text-[11px] leading-6 text-moss">
                <p>前台：frontdesk / Frontdesk@2026</p>
                <p>店长：manager / Manager@2026</p>
              </div>
              <p className="mt-2 text-[10px] leading-5">
                账号由种子数据创建，仅用于本地演示。登录失败只限流，不锁定账号。
              </p>
            </details>

            <p className="mt-8 text-[11px] leading-6 text-subtle">
              忘记密码请联系店长重置。离开工位时请退出登录。
            </p>
          </div>
        </div>

        <footer className="border-t border-line px-5 py-4 text-[10px] leading-5 text-subtle sm:px-10">
          © 2026 屿居 YUJU HOTEL · 员工入口 · 未经授权请勿使用
        </footer>
      </section>
    </div>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  KeyRound,
  MessageSquareText,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { guestLogin, requestGuestCode } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import { useGuestAuth } from '../../hooks/useGuestAuth';
import { usePageMeta } from '../../hooks/usePageMeta';
import { ApiError, errorMessage, mapServerDetails } from '../../lib/api';
import {
  PHONE_REGEX,
  hasErrors,
  safeGuestNextPath,
  validateGuestLogin,
  type FieldErrors,
} from '../../lib/validation';
import { BrandMark } from '../../components/ui/Display';
import { Button } from '../../components/ui/Button';
import { FieldShell, TextField } from '../../components/ui/Field';
import { InlineNotice, Skeleton } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';

const codeInputClass =
  'h-12 w-full rounded-[2px] border bg-paper px-3.5 text-[15px] tracking-[0.2em] text-ink transition-colors duration-150 placeholder:tracking-normal placeholder:text-muted/70 focus:border-brass focus:outline-none disabled:cursor-not-allowed disabled:bg-sand/70 disabled:text-muted';

export function GuestLoginPage() {
  usePageMeta(
    '登录 · 屿居 YUJU HOTEL',
    '用手机号验证码登录屿居，查看全部预定、取消订单或调整行程。',
  );
  const [searchParams] = useSearchParams();
  const nextPath = safeGuestNextPath(searchParams.get('next'));
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const auth = useGuestAuth();

  const [phone, setPhone] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState('');
  const [requestId, setRequestId] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [codeMessage, setCodeMessage] = useState('');
  const [codeError, setCodeError] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (auth.user) navigate(nextPath, { replace: true });
  }, [auth.user, navigate, nextPath]);

  const codeMutation = useMutation({
    mutationFn: requestGuestCode,
    onSuccess: (data) => {
      setCooldown(60);
      setDemoCode(data.demoCode);
      setCodeError('');
      setCodeMessage(
        data.demoCode
          ? `验证码已发送，当前演示码为 ${data.demoCode}，5 分钟内有效。`
          : '验证码已发送，请查看手机短信，5 分钟内有效。',
      );
      toast.success('验证码已发送', data.demoCode ? `演示码 ${data.demoCode}` : '请查看手机短信');
    },
    onError: (error) => {
      const retry = error instanceof ApiError && error.retryAfterSec ? error.retryAfterSec : null;
      if (retry) setCooldown(retry);
      setDemoCode(null);
      setCodeMessage('');
      setCodeError(errorMessage(error));
    },
  });

  const loginMutation = useMutation({
    mutationFn: guestLogin,
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.guestAuth, data);
      void queryClient.invalidateQueries({ queryKey: ['guest-orders'] });
      toast.success('登录成功', `欢迎回来，${data.user.phoneMasked}`);
      navigate(nextPath, { replace: true });
    },
    onError: (error) => {
      setRequestId(error instanceof ApiError ? error.requestId : '');
      if (error instanceof ApiError && error.details.length > 0) {
        const mapped = mapServerDetails(error.details);
        setErrors(mapped.fields);
        setServerError(mapped.form.join('；') || error.message);
        const first = Object.keys(mapped.fields)[0];
        if (first) window.setTimeout(() => document.getElementById(first)?.focus(), 0);
      } else if (error instanceof ApiError && error.message.includes('验证码')) {
        setErrors({ verificationCode: error.message });
        setServerError('');
        window.setTimeout(() => document.getElementById('guest-code')?.focus(), 0);
      } else if (error instanceof ApiError && error.message.includes('手机号')) {
        setErrors({ phone: error.message });
        setServerError('');
        window.setTimeout(() => document.getElementById('guest-phone')?.focus(), 0);
      } else {
        setServerError(errorMessage(error));
      }
      if (error instanceof ApiError && error.status === 429) {
        const retry = error.retryAfterSec ?? 30;
        setCooldown(retry);
        setServerError(`尝试次数过多，请 ${retry} 秒后再试。`);
      }
    },
  });

  const sendCode = (): void => {
    if (codeMutation.isPending || cooldown > 0) return;
    const value = phone.trim();
    if (!PHONE_REGEX.test(value)) {
      setErrors((current) => ({ ...current, phone: '请输入 11 位手机号' }));
      setCodeError('');
      window.setTimeout(() => document.getElementById('guest-phone')?.focus(), 0);
      return;
    }
    setErrors((current) => ({ ...current, phone: '' }));
    setCodeError('');
    setCodeMessage('');
    codeMutation.mutate(value);
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (loginMutation.isPending) return;
    const parsed = validateGuestLogin({ phone, verificationCode });
    setErrors(parsed.errors);
    if (!parsed.data || hasErrors(parsed.errors)) {
      const first = Object.keys(parsed.errors)[0];
      window.setTimeout(() => {
        if (first === 'phone') document.getElementById('guest-phone')?.focus();
        else document.getElementById('guest-code')?.focus();
      }, 0);
      return;
    }
    setServerError('');
    setRequestId('');
    loginMutation.mutate(parsed.data);
  };

  if (auth.isPending) {
    return (
      <div className="container-editorial py-12" role="status" aria-live="polite">
        <span className="sr-only">正在确认登录状态</span>
        <Skeleton className="h-4 w-32" />
        <div className="mt-6 grid gap-8 lg:grid-cols-12">
          <Skeleton className="h-96 lg:col-span-6" />
          <Skeleton className="h-[520px] lg:col-span-6" />
        </div>
      </div>
    );
  }

  if (auth.user) return <Navigate to={nextPath} replace />;

  return (
    <div className="container-editorial py-8 md:py-14">
      <nav aria-label="面包屑" className="flex flex-wrap items-center gap-2 text-[11px] text-subtle">
        <Link to="/" className="min-h-8 hover:text-forest">
          首页
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-ink">
          登录
        </span>
      </nav>

      <div className="mt-5 grid gap-8 lg:grid-cols-12 lg:items-stretch">
        <section className="relative hidden min-h-[560px] overflow-hidden bg-ink lg:col-span-6 lg:block">
          <img
            src="/images/lobby.jpg"
            alt="暮色中的屿居入口与水面"
            className="absolute inset-0 h-full w-full object-cover"
            fetchPriority="high"
          />
          <div aria-hidden="true" className="hero-shade absolute inset-0" />
          <div className="relative z-10 flex h-full flex-col justify-between p-8 xl:p-10">
            <BrandMark tone="light" />
            <div className="max-w-md">
              <p className="label-caps text-paper/60">GUEST SIGN IN</p>
              <p className="mt-4 font-display text-[34px] leading-[1.45] text-paper">
                回来就好，
                <br />
                房间还留着。
              </p>
              <p className="mt-5 text-[13px] leading-7 text-paper/70">
                用预定时的手机号登录，所有行程集中在一处。入住日前可以自己改期、改间数或取消。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-5 border-t border-paper/15 pt-4 text-[10px] tracking-[0.12em] text-paper/45">
              <span>30 ROOMS</span>
              <span>14:00 CHECK-IN</span>
              <span>12:00 CHECK-OUT</span>
            </div>
          </div>
        </section>

        <section
          className="border border-line bg-paper p-5 sm:p-8 lg:col-span-6 lg:p-10"
          aria-labelledby="guest-login-title"
        >
          <p className="label-caps text-brass-text">Guest Login</p>
          <h1 id="guest-login-title" className="mt-2 text-[34px] leading-tight text-ink md:text-[42px]">
            登录我的预定
          </h1>
          <p className="mt-3 text-[13px] leading-6 text-moss">
            输入手机号并获取验证码。未注册的手机号验证通过后会自动创建账户，登录状态会保存在当前浏览器。
          </p>

          {nextPath !== '/orders' ? (
            <p className="mt-3 flex items-start gap-2 bg-sand/70 px-3 py-2 text-[11px] leading-5 text-moss">
              <Check aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
              登录后会回到你刚才的页面，继续完成预定。
            </p>
          ) : null}

          {auth.isError ? (
            <InlineNotice tone="warning" className="mt-5">
              暂时无法确认登录状态，但不影响继续登录。若持续失败，请检查网络后重试。
            </InlineNotice>
          ) : null}

          {serverError ? (
            <div className="mt-5">
              <InlineNotice tone="danger">
                <p>{serverError}</p>
                {requestId ? (
                  <p className="mt-1 font-mono text-[10px] opacity-70">请求 ID：{requestId}</p>
                ) : null}
              </InlineNotice>
            </div>
          ) : null}

          <form onSubmit={submit} noValidate data-testid="guest-login-form" className="mt-6 space-y-5">
            <TextField
              id="guest-phone"
              label="手机号"
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="11 位手机号"
              value={phone}
              onChange={(event) => {
                setPhone(event.target.value.replace(/\D/g, '').slice(0, 11));
                setErrors((current) => ({ ...current, phone: '' }));
                setCodeError('');
              }}
              error={errors['phone']}
              hint="用于接收验证码与匹配你的订单"
            />

            <FieldShell
              id="guest-code"
              label="验证码"
              required
              error={errors['verificationCode']}
              hint="6 位数字，5 分钟内有效"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                <input
                  id="guest-code"
                  name="verificationCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={verificationCode}
                  onChange={(event) => {
                    setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6));
                    setErrors((current) => ({ ...current, verificationCode: '' }));
                    setServerError('');
                  }}
                  placeholder="请输入 6 位数字"
                  aria-invalid={errors['verificationCode'] ? true : undefined}
                  aria-describedby="guest-code-hint guest-code-status"
                  className={cn(
                    codeInputClass,
                    errors['verificationCode'] ? 'border-danger' : 'border-line hover:border-moss',
                  )}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={sendCode}
                  loading={codeMutation.isPending}
                  loadingText="发送中…"
                  disabled={cooldown > 0}
                  className="w-full shrink-0 sm:h-12 sm:w-auto"
                >
                  {cooldown > 0 ? `${cooldown} 秒后重发` : '获取验证码'}
                </Button>
              </div>
            </FieldShell>

            <div id="guest-code-status" aria-live="polite">
              {codeError ? (
                <p role="alert" className="text-[12px] leading-5 text-danger">
                  {codeError}
                </p>
              ) : codeMessage ? (
                <p className="text-[12px] leading-5 text-success">{codeMessage}</p>
              ) : (
                <p className="text-[11px] leading-5 text-subtle">
                  演示环境验证码固定为 <span className="font-mono text-ink">123456</span>
                  ，点击获取验证码后填入。
                </p>
              )}
              {demoCode ? (
                <p className="mt-1 text-[11px] leading-5 text-moss">
                  当前验证码：
                  <span className="font-mono tracking-[0.16em] text-ink">{demoCode}</span>
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              size="lg"
              fullWidth
              loading={loginMutation.isPending}
              loadingText="正在登录…"
              icon={<KeyRound className="h-4 w-4" />}
              iconRight={<ArrowRight className="h-4 w-4" />}
            >
              登录并继续
            </Button>
          </form>

          <div className="mt-6 grid gap-3 border-t border-line pt-5 text-[11px] leading-6 text-subtle sm:grid-cols-2">
            <p className="flex items-start gap-2">
              <ShieldCheck aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-brass-text" />
              登录凭证只保存在 HttpOnly Cookie 中，不写入浏览器本地存储。
            </p>
            <p className="flex items-start gap-2">
              <MessageSquareText aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-brass-text" />
              收不到验证码可以等待 60 秒后重发，或联系前台 0571-8888 6688。
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <Link
              to="/rooms"
              className="inline-flex min-h-11 items-center gap-1 text-[12px] text-forest hover:underline"
            >
              还没有预定？看看客房
            </Link>
            <Link
              to="/staff/login"
              className="inline-flex min-h-11 items-center gap-1 text-[11px] text-subtle hover:text-forest"
            >
              <Smartphone aria-hidden="true" className="h-3.5 w-3.5" />
              员工入口
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

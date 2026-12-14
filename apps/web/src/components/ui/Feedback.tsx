import type { ReactNode } from 'react';
import { CircleAlert, Compass, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Button } from './Button';

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('skeleton-shimmer rounded-[2px]', className)} />;
}

export function LoadingBlock({
  label = '正在加载',
  children,
  className,
}: {
  label?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <LoadingBlock label="正在加载列表" className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="border border-line bg-paper p-4">
          <div className="flex items-center justify-between gap-4">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-5 w-16" />
          </div>
          <Skeleton className="mt-3 h-3 w-2/3" />
          <Skeleton className="mt-2 h-3 w-1/3" />
        </div>
      ))}
    </LoadingBlock>
  );
}

export function PageSkeleton() {
  return (
    <LoadingBlock label="正在加载页面" className="container-editorial py-16">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-6 h-10 w-2/3 max-w-md" />
      <div className="mt-10 grid gap-6 md:grid-cols-3">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    </LoadingBlock>
  );
}

/** 品牌化的空态插画：一条地平线、一轮日和一处门洞。 */
function EmptyIllustration() {
  return (
    <svg
      viewBox="0 0 160 96"
      aria-hidden="true"
      className="h-24 w-40 text-brass-text"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
    >
      <path d="M8 80h144" />
      <path d="M22 80V42c0-8 6-14 14-14s14 6 14 14v38" />
      <path d="M36 80V55c0-3 2-5 5-5s5 2 5 5v25" />
      <circle cx="112" cy="34" r="13" />
      <path d="M84 80V58l18-12 18 12v22" />
      <path d="M94 80V68h16v12" />
    </svg>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
  testId,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center border border-dashed border-line bg-paper/60 px-6 py-14 text-center',
        className,
      )}
      data-testid={testId}
    >
      <div className="text-brass-text">{icon ?? <EmptyIllustration />}</div>
      <h3 className="mt-5 text-[20px] text-ink">{title}</h3>
      {description ? (
        <div className="mt-2 max-w-md text-[14px] leading-7 text-moss">{description}</div>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = '内容暂时没有加载出来',
  description,
  requestId,
  onRetry,
  retrying = false,
  className,
  testId,
}: {
  title?: string;
  description?: ReactNode;
  requestId?: string;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-start border border-line bg-paper px-6 py-10',
        className,
      )}
      role="alert"
      data-testid={testId}
    >
      <CircleAlert aria-hidden="true" className="h-6 w-6 text-danger" />
      <h3 className="mt-4 text-[20px] text-ink">{title}</h3>
      {description ? (
        <div className="mt-2 max-w-xl text-[14px] leading-7 text-moss">{description}</div>
      ) : null}
      {requestId ? (
        <p className="mt-3 font-mono text-[11px] tracking-wide text-subtle">请求 ID：{requestId}</p>
      ) : null}
      {onRetry ? (
        <Button
          variant="secondary"
          size="sm"
          className="mt-6"
          onClick={onRetry}
          loading={retrying}
          icon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          重新加载
        </Button>
      ) : null}
    </div>
  );
}

export function InlineNotice({
  tone = 'info',
  children,
  className,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  children: ReactNode;
  className?: string;
}) {
  const toneClasses = {
    info: 'border-brass/40 bg-brass/[0.07] text-brass-text',
    warning: 'border-warning/40 bg-warning/[0.07] text-warning-text',
    danger: 'border-danger/40 bg-danger/[0.06] text-danger',
    success: 'border-success/40 bg-success/[0.07] text-success',
  } as const;
  return (
    <div
      className={cn(
        'flex items-start gap-2 border px-4 py-3 text-[13px] leading-6',
        toneClasses[tone],
        className,
      )}
      role={tone === 'danger' ? 'alert' : undefined}
    >
      <Compass aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

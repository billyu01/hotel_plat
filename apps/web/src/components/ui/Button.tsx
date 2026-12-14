import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'brass';
type Size = 'sm' | 'md' | 'lg';

const variantClasses: Record<Variant, string> = {
  primary:
    'border-forest bg-forest text-paper hover:border-ink hover:bg-ink disabled:hover:bg-forest',
  secondary:
    'border-line bg-paper text-ink hover:border-brass hover:text-forest disabled:hover:border-line',
  ghost:
    'border-transparent bg-transparent text-moss hover:bg-forest/[0.06] hover:text-forest',
  danger:
    'border-danger bg-danger text-paper hover:border-[#8d3a2a] hover:bg-[#8d3a2a]',
  brass:
    'border-brass bg-brass text-ink hover:border-brass-dark hover:bg-brass-dark hover:text-paper',
};

const sizeClasses: Record<Size, string> = {
  sm: 'min-h-11 px-4 text-[13px]',
  md: 'min-h-12 px-5 text-[14px]',
  lg: 'min-h-14 px-7 text-[15px]',
};

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block h-4 w-4 shrink-0 animate-spin-slow rounded-full border-2 border-current border-t-transparent',
        className,
      )}
    />
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  loadingText?: string;
  icon?: ReactNode;
  iconRight?: ReactNode;
  fullWidth?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingText,
  icon,
  iconRight,
  fullWidth = false,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex select-none items-center justify-center gap-2 rounded-[2px] border font-medium tracking-[0.02em] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        sizeClasses[size],
        fullWidth && 'w-full',
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner /> : icon ? <span aria-hidden="true">{icon}</span> : null}
      <span>{loading ? (loadingText ?? '处理中…') : children}</span>
      {!loading && iconRight ? <span aria-hidden="true">{iconRight}</span> : null}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: Variant;
  children: ReactNode;
}

export function IconButton({
  label,
  variant = 'ghost',
  className,
  children,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] border transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

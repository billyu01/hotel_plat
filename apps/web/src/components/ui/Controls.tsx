import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, Minus, Plus } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useToast } from './Toast';

interface StepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  suffix: string;
  hint?: string;
  error?: string;
  id?: string;
}

export function NumberStepper({
  label,
  value,
  onChange,
  min,
  max,
  suffix,
  hint,
  error,
  id: idProp,
}: StepperProps) {
  const generated = useRef(`stepper-${Math.random().toString(36).slice(2, 8)}`);
  const id = idProp ?? generated.current;
  const labelId = `${id}-label`;
  const descriptionId = [hint ? `${id}-hint` : '', error ? `${id}-error` : '']
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-[13px] font-medium tracking-[0.02em] text-moss">
        {label}
      </span>
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={descriptionId || undefined}
        className={cn(
          'flex h-12 items-stretch border bg-paper',
          error ? 'border-danger' : 'border-line',
        )}
      >
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          aria-label={`减少${label}`}
          className="flex w-11 shrink-0 items-center justify-center text-moss transition-colors hover:bg-sand hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <span
          className="tabular flex min-w-0 flex-1 items-center justify-center gap-1 text-[15px] text-ink"
          aria-live="polite"
        >
          {value}
          <span className="text-[12px] text-subtle">{suffix}</span>
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`增加${label}`}
          className="flex w-11 shrink-0 items-center justify-center text-moss transition-colors hover:bg-sand hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="text-[12px] leading-5 text-subtle">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-[12px] leading-5 text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  size = 'md',
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('inline-flex max-w-full flex-wrap border border-line bg-paper p-0.5', className)}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-[1px] px-3 text-[13px] transition-colors',
              size === 'sm' ? 'min-h-9' : 'min-h-11',
              active
                ? 'bg-forest text-paper'
                : 'text-moss hover:bg-sand hover:text-ink',
            )}
          >
            {option.label}
            {option.count !== undefined ? (
              <span
                className={cn(
                  'tabular text-[11px]',
                  active ? 'text-paper/70' : 'text-subtle',
                )}
              >
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  total,
  onChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) {
    return (
      <p className="tabular text-[12px] text-subtle">共 {total} 条记录</p>
    );
  }

  const pageNumbers: number[] = [];
  for (let index = 1; index <= totalPages; index += 1) {
    if (
      index === 1 ||
      index === totalPages ||
      Math.abs(index - page) <= 1
    ) {
      pageNumbers.push(index);
    }
  }

  return (
    <nav aria-label="分页" className="flex flex-wrap items-center justify-between gap-3">
      <p className="tabular text-[12px] text-subtle">
        共 {total} 条 · 第 {page} / {totalPages} 页
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          aria-label="上一页"
          className="flex h-11 w-11 items-center justify-center border border-line bg-paper text-moss transition-colors hover:border-brass hover:text-ink disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        {pageNumbers.map((number, index) => {
          const previous = pageNumbers[index - 1];
          const gap = previous !== undefined && number - previous > 1;
          return (
            <span key={number} className="flex items-center gap-1">
              {gap ? <span className="px-1 text-subtle">…</span> : null}
              <button
                type="button"
                onClick={() => onChange(number)}
                aria-label={`第 ${number} 页`}
                aria-current={number === page ? 'page' : undefined}
                className={cn(
                  'tabular flex h-11 min-w-11 items-center justify-center border px-2 text-[13px] transition-colors',
                  number === page
                    ? 'border-forest bg-forest text-paper'
                    : 'border-line bg-paper text-moss hover:border-brass hover:text-ink',
                )}
              >
                {number}
              </button>
            </span>
          );
        })}
        <button
          type="button"
          onClick={() => onChange(page + 1)}
          disabled={page >= totalPages}
          aria-label="下一页"
          className="flex h-11 w-11 items-center justify-center border border-line bg-paper text-moss transition-colors hover:border-brass hover:text-ink disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

export function CopyButton({
  value,
  label = '复制',
  className,
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  const toast = useToast();

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success('已复制到剪贴板');
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('复制失败，请手动选择文本复制');
    }
  };

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className={cn(
        'inline-flex min-h-11 items-center gap-1.5 rounded-[2px] px-2 text-[12px] text-moss transition-colors hover:bg-sand hover:text-ink',
        className,
      )}
      aria-label={`${label} ${value}`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span aria-live="polite">{copied ? '已复制' : label}</span>
    </button>
  );
}

export function StepIndicator({
  steps,
  current,
  className,
}: {
  steps: { label: string; description?: string }[];
  current: number;
  className?: string;
}) {
  return (
    <ol className={cn('flex flex-wrap items-start gap-x-6 gap-y-3', className)}>
      {steps.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'todo';
        return (
          <li
            key={step.label}
            aria-current={state === 'current' ? 'step' : undefined}
            className="flex items-start gap-2.5"
          >
            <span
              aria-hidden="true"
              className={cn(
                'tabular mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px]',
                state === 'done' && 'border-success bg-success text-paper',
                state === 'current' && 'border-brass bg-brass text-ink',
                state === 'todo' && 'border-line bg-paper text-subtle',
              )}
            >
              {state === 'done' ? <Check className="h-3 w-3" /> : index + 1}
            </span>
            <span>
              <span
                className={cn(
                  'block text-[13px] leading-6',
                  state === 'todo' ? 'text-subtle' : 'text-ink',
                )}
              >
                {step.label}
              </span>
              {step.description ? (
                <span className="block text-[11px] leading-5 text-subtle">{step.description}</span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  className,
  level = 'h2',
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  level?: 'h1' | 'h2' | 'h3';
}) {
  const Heading = level;
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <div>
        {eyebrow ? <p className="label-caps text-brass-text">{eyebrow}</p> : null}
        <Heading className="mt-2 text-[30px] leading-tight text-ink sm:text-[36px]">{title}</Heading>
        {description ? (
          <div className="mt-2 max-w-2xl text-[14px] leading-7 text-moss">{description}</div>
        ) : null}
      </div>
      {action}
    </div>
  );
}

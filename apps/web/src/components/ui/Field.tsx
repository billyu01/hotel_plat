import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/cn';

const controlBase =
  'w-full rounded-[2px] border bg-paper px-3.5 text-[15px] text-ink transition-colors duration-150 placeholder:text-muted/70 focus:border-brass focus:outline-none disabled:cursor-not-allowed disabled:bg-sand/70 disabled:text-muted';

function borderFor(error?: string): string {
  return error ? 'border-danger' : 'border-line hover:border-moss';
}

interface FieldShellProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  labelExtra?: ReactNode;
  children: ReactNode;
  className?: string;
  hintId?: string;
  errorId?: string;
}

function describedBy(id: string, hint?: string, error?: string): string | undefined {
  const ids = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
}

export function FieldShell({
  id,
  label,
  hint,
  error,
  required,
  labelExtra,
  children,
  className,
  hintId,
  errorId,
}: FieldShellProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium tracking-[0.02em] text-moss">
          {label}
          {required ? (
            <span aria-hidden="true" className="ml-0.5 text-danger">
              *
            </span>
          ) : null}
        </label>
        {labelExtra}
      </div>
      {children}
      {hint ? (
        <p id={hintId ?? `${id}-hint`} className="text-[12px] leading-5 text-subtle">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={errorId ?? `${id}-error`}
          role="alert"
          className="flex items-start gap-1 text-[12px] leading-5 text-danger"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id?: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  labelExtra?: ReactNode;
  containerClassName?: string;
}

export function TextField({
  id: idProp,
  label,
  hint,
  error,
  required,
  labelExtra,
  containerClassName,
  className,
  type = 'text',
  ...rest
}: TextFieldProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      labelExtra={labelExtra}
      className={containerClassName}
    >
      <input
        id={id}
        type={type}
        className={cn(controlBase, 'h-12', borderFor(error), className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        required={required}
        {...rest}
      />
    </FieldShell>
  );
}

export interface DateFieldProps extends Omit<TextFieldProps, 'type'> {
  /** 辅助文案，展示中文日期，便于确认。 */
  helperText?: string;
}

export function DateField({ helperText, hint, ...rest }: DateFieldProps) {
  return <TextField type="date" hint={hint ?? helperText} {...rest} />;
}

export interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  id?: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  containerClassName?: string;
  children: ReactNode;
}

export function SelectField({
  id: idProp,
  label,
  hint,
  error,
  required,
  containerClassName,
  className,
  children,
  ...rest
}: SelectFieldProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={containerClassName}
    >
      <div className="relative">
        <select
          id={id}
          className={cn(
            controlBase,
            'h-12 appearance-none pr-10',
            borderFor(error),
            className,
          )}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          required={required}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
        />
      </div>
    </FieldShell>
  );
}

export interface TextareaFieldProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  id?: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  containerClassName?: string;
  counter?: { value: number; max: number };
}

export function TextareaField({
  id: idProp,
  label,
  hint,
  error,
  required,
  containerClassName,
  className,
  counter,
  ...rest
}: TextareaFieldProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={containerClassName}
      labelExtra={
        counter ? (
          <span
            className={cn(
              'tabular text-[12px]',
              counter.value > counter.max ? 'text-danger' : 'text-subtle',
            )}
          >
            {counter.value}/{counter.max}
          </span>
        ) : undefined
      }
    >
      <textarea
        id={id}
        className={cn(controlBase, 'min-h-28 py-3', borderFor(error), className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        required={required}
        {...rest}
      />
    </FieldShell>
  );
}

/** 纯展示的输入外观，用于展示不可编辑的摘要。 */
export function ReadonlyValue({
  label,
  value,
  className,
}: {
  label: string;
  value: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <span className="text-[12px] tracking-[0.04em] text-subtle">{label}</span>
      <span className="text-[15px] text-ink">{value}</span>
    </div>
  );
}

export function CheckboxField({
  id,
  checked,
  onChange,
  error,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-forest"
        />
        <label htmlFor={id} className="cursor-pointer text-[13px] leading-6 text-moss">
          {children}
        </label>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="pl-8 text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

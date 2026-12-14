import { useId, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import { addDaysISO, todayISO } from '../../lib/dates';
import type { FieldErrors } from '../../lib/validation';
import { hasErrors, validateStay } from '../../lib/validation';
import type { StayInput } from '../../lib/validation';
import { Button } from '../ui/Button';
import { NumberStepper } from '../ui/Controls';

export interface SearchBarProps {
  initial: StayInput;
  onSubmit: (values: StayInput) => void;
  submitLabel?: string;
  note?: string;
  className?: string;
}

export function SearchBar({
  initial,
  onSubmit,
  submitLabel = '查询空房',
  note,
  className,
}: SearchBarProps) {
  const [values, setValues] = useState<StayInput>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const checkInId = useId();
  const checkOutId = useId();

  const update = <K extends keyof StayInput>(key: K, value: StayInput[K]): void => {
    setValues((current) => {
      const next = { ...current, [key]: value };
      if (key === 'checkIn' && next.checkOut <= (value as string)) {
        next.checkOut = addDaysISO(value as string, 1);
      }
      return next;
    });
    setErrors((current) => {
      const next = { ...current };
      delete next[key as string];
      delete next['guestTotal'];
      return next;
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const nextErrors = validateStay(values);
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) {
      const firstKey = Object.keys(nextErrors)[0];
      const targetId =
        firstKey === 'checkIn'
          ? checkInId
          : firstKey === 'checkOut'
            ? checkOutId
            : firstKey === 'roomCount'
              ? 'stay-roomCount'
              : 'stay-adultCount';
      window.setTimeout(() => document.getElementById(targetId)?.focus(), 0);
      return;
    }
    onSubmit(values);
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label="查询空房"
      className={className}
      data-testid="search-form"
    >
      <div className="grid grid-cols-2 gap-3 border border-line bg-paper p-4 sm:grid-cols-3 lg:grid-cols-[1.1fr_1.1fr_120px_120px_120px_auto] lg:items-end lg:gap-4 lg:p-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={checkInId} className="text-[13px] font-medium text-moss">
            入住日期
          </label>
          <input
            id={checkInId}
            type="date"
            value={values.checkIn}
            min={todayISO()}
            max={addDaysISO(todayISO(), 365)}
            onChange={(event) => update('checkIn', event.target.value)}
            aria-invalid={errors['checkIn'] ? true : undefined}
            aria-describedby={errors['checkIn'] ? `${checkInId}-error` : undefined}
            className="h-12 w-full rounded-[2px] border border-line bg-paper px-3 text-[15px] text-ink transition-colors hover:border-moss focus:border-brass focus:outline-none"
          />
          {errors['checkIn'] ? (
            <p id={`${checkInId}-error`} role="alert" className="text-[12px] text-danger">
              {errors['checkIn']}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={checkOutId} className="text-[13px] font-medium text-moss">
            离店日期
          </label>
          <input
            id={checkOutId}
            type="date"
            value={values.checkOut}
            min={addDaysISO(values.checkIn, 1)}
            max={addDaysISO(todayISO(), 365)}
            onChange={(event) => update('checkOut', event.target.value)}
            aria-invalid={errors['checkOut'] ? true : undefined}
            aria-describedby={errors['checkOut'] ? `${checkOutId}-error` : undefined}
            className="h-12 w-full rounded-[2px] border border-line bg-paper px-3 text-[15px] text-ink transition-colors hover:border-moss focus:border-brass focus:outline-none"
          />
          {errors['checkOut'] ? (
            <p id={`${checkOutId}-error`} role="alert" className="text-[12px] text-danger">
              {errors['checkOut']}
            </p>
          ) : null}
        </div>

        <NumberStepper
          id="stay-adultCount"
          label="成人"
          value={values.adultCount}
          onChange={(value) => update('adultCount', value)}
          min={1}
          max={6}
          suffix="人"
          error={errors['adultCount'] ?? errors['guestTotal']}
        />
        <NumberStepper
          id="stay-childCount"
          label="儿童"
          value={values.childCount}
          onChange={(value) => update('childCount', value)}
          min={0}
          max={4}
          suffix="人"
          error={errors['childCount']}
        />
        <NumberStepper
          id="stay-roomCount"
          label="房间"
          value={values.roomCount}
          onChange={(value) => update('roomCount', value)}
          min={1}
          max={3}
          suffix="间"
          error={errors['roomCount']}
        />

        <div className="col-span-2 sm:col-span-1 lg:justify-self-end">
          <Button type="submit" size="lg" icon={<Search className="h-4 w-4" />} fullWidth>
            {submitLabel}
          </Button>
        </div>
      </div>
      {note ? <p className="mt-2 text-[11px] leading-5 text-subtle">{note}</p> : null}
    </form>
  );
}

import type { ReactNode } from 'react';
import type { OrderStatus, RoomStatus } from '@hotel/contract';
import { cn } from '../../lib/cn';
import {
  ORDER_STATUS_META,
  ROOM_STATUS_META,
  orderStatusMeta,
  roomStatusMeta,
} from '../../lib/status';

export function Badge({
  children,
  tone,
  dot,
  className,
  testId,
}: {
  children: ReactNode;
  tone: string;
  dot?: string;
  className?: string;
  testId?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-[2px] border px-2 py-0.5 text-[12px] font-medium leading-5',
        tone,
        className,
      )}
      data-testid={testId}
    >
      {dot ? <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', dot)} /> : null}
      {children}
    </span>
  );
}

export function OrderStatusBadge({
  status,
  className,
  testId = 'order-status',
}: {
  status: OrderStatus;
  className?: string;
  testId?: string;
}) {
  const meta = orderStatusMeta(status);
  return (
    <Badge tone={meta.tone} dot={meta.dot} className={className} testId={testId}>
      {meta.label}
    </Badge>
  );
}

export function RoomStatusBadge({
  status,
  className,
}: {
  status: RoomStatus;
  className?: string;
}) {
  const meta = roomStatusMeta(status);
  return (
    <Badge tone={meta.tone} dot={meta.dot} className={className}>
      {meta.label}
    </Badge>
  );
}

export function StatusLegend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-moss">
      {(Object.keys(ROOM_STATUS_META) as RoomStatus[]).map((status) => {
        const meta = ROOM_STATUS_META[status];
        return (
          <li key={status} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', meta.dot)} />
            {meta.label}
          </li>
        );
      })}
    </ul>
  );
}

export function OrderStatusLegend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-moss">
      {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((status) => {
        const meta = ORDER_STATUS_META[status];
        return (
          <li key={status} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', meta.dot)} />
            {meta.label}
          </li>
        );
      })}
    </ul>
  );
}

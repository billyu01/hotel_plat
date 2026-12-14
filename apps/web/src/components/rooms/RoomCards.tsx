import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, BedDouble, Maximize, Users } from 'lucide-react';
import type { AvailabilityItem, RoomTypeSummary } from '@hotel/contract';
import { cn } from '../../lib/cn';
import { formatDateShort } from '../../lib/dates';
import { formatMoney, formatYuan } from '../../lib/format';
import { UNAVAILABLE_REASON_LABEL } from '../../lib/status';
import { fallbackRoomImage, resolveRoomImage } from '../../lib/roomAssets';
import { Badge } from '../ui/Badge';
import { EditorialImage, RoomPlaceholder } from '../ui/Display';
import { Button } from '../ui/Button';

export function RoomImage({
  room,
  className,
  priority = false,
  imageClassName,
}: {
  room: RoomTypeSummary;
  className?: string;
  priority?: boolean;
  imageClassName?: string;
}) {
  const image = resolveRoomImage(room);
  const fallback = fallbackRoomImage(room);
  if (!image.src) {
    return (
      <div className={cn('relative overflow-hidden', className)}>
        <RoomPlaceholder label={room.name} />
      </div>
    );
  }
  return (
    <EditorialImage
      src={image.src}
      alt={image.alt}
      fallbackSrc={fallback?.src}
      className={className}
      imageClassName={imageClassName}
      priority={priority}
    />
  );
}

export function HomeRoomCard({
  room,
  priority = false,
  className,
}: {
  room: RoomTypeSummary;
  priority?: boolean;
  className?: string;
}) {
  return (
    <Link
      to={`/rooms/${room.id}`}
      className={cn('group block', className)}
      aria-label={`查看 ${room.name} 详情`}
    >
      <div className="image-zoom overflow-hidden border border-line">
        <RoomImage
          room={room}
          className="aspect-[4/5]"
          imageClassName="transition-transform duration-700 group-hover:scale-[1.03]"
          priority={priority}
        />
      </div>
      <div className="mt-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="underline-grow inline-block text-[24px] text-ink group-hover:text-forest">
              {room.name}
            </h3>
            <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-subtle">
              {room.englishName}
            </p>
          </div>
          <ArrowUpRight
            aria-hidden="true"
            className="mt-1 h-4 w-4 text-subtle transition-colors group-hover:text-brass-text"
          />
        </div>
        <p className="mt-3 line-clamp-2 text-[13px] leading-6 text-moss">{room.tagline}</p>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-t border-line pt-3">
          <p className="tabular text-[15px] text-ink">
            {formatYuan(room.basePriceCents)}
            <span className="ml-1 text-[11px] text-subtle">起 / 晚</span>
          </p>
          <p className="flex items-center gap-3 text-[11px] text-subtle">
            <span className="inline-flex items-center gap-1">
              <Users aria-hidden="true" className="h-3 w-3" /> 可住 {room.capacityAdults} 成人
            </span>
            <span className="inline-flex items-center gap-1">
              <Maximize aria-hidden="true" className="h-3 w-3" /> {room.sizeSqm}㎡
            </span>
          </p>
        </div>
      </div>
    </Link>
  );
}

function AvailabilityBadge({ item }: { item: AvailabilityItem }) {
  if (item.available) {
    return (
      <Badge tone="border-success/40 bg-success/[0.08] text-success" dot="bg-success">
        可预订
      </Badge>
    );
  }
  const reason = item.reason ?? 'SOLD_OUT';
  return (
    <Badge tone="border-muted/35 bg-muted/10 text-subtle" dot={reason === 'STOP_SELL' ? 'bg-clay' : 'bg-muted'}>
      {UNAVAILABLE_REASON_LABEL[reason]}
    </Badge>
  );
}

export function RoomListCard({
  item,
  bookingQuery,
  className,
}: {
  item: AvailabilityItem;
  bookingQuery: string;
  className?: string;
}) {
  const { roomType } = item;
  const detailHref = `/rooms/${roomType.id}?${bookingQuery}`;
  const bookingHref = `/book/${roomType.id}?${bookingQuery}`;
  const rateLabel = item.available
    ? item.availableRooms <= 3
      ? `仅剩 ${item.availableRooms} 间`
      : `可订 ${item.availableRooms} 间`
    : UNAVAILABLE_REASON_LABEL[item.reason ?? 'SOLD_OUT'];

  return (
    <article
      className={cn(
        'group grid gap-0 border border-line bg-paper md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]',
        className,
      )}
      data-testid="room-card"
    >
      <Link
        to={detailHref}
        className="relative block overflow-hidden border-b border-line md:border-b-0 md:border-r"
        aria-label={`查看 ${roomType.name} 详情`}
        tabIndex={-1}
      >
        <RoomImage
          room={roomType}
          className="aspect-[5/4] w-full md:aspect-auto md:h-full md:min-h-[360px]"
          imageClassName={cn(
            'duration-700 group-hover:scale-[1.02]',
            !item.available && 'grayscale-[0.65] opacity-80',
          )}
        />
      </Link>

      <div className="flex flex-col p-5 md:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[28px] leading-tight text-ink">{roomType.name}</h2>
            <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-subtle">
              {roomType.englishName}
            </p>
          </div>
          <AvailabilityBadge item={item} />
        </div>

        <p className="mt-3 text-[13px] leading-6 text-moss">{roomType.tagline}</p>

        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-line py-4 text-[12px] sm:grid-cols-4">
          <div>
            <dt className="text-subtle">面积</dt>
            <dd className="mt-0.5 text-ink">{roomType.sizeSqm}㎡</dd>
          </div>
          <div>
            <dt className="text-subtle">床型</dt>
            <dd className="mt-0.5 text-ink">{roomType.bedType}</dd>
          </div>
          <div>
            <dt className="text-subtle">可住</dt>
            <dd className="mt-0.5 text-ink">
              {roomType.capacityAdults} 成人 / {roomType.capacityChildren} 儿童
            </dd>
          </div>
          <div>
            <dt className="text-subtle">房量</dt>
            <dd className="tabular mt-0.5 text-ink">{roomType.roomCount} 间</dd>
          </div>
        </dl>

        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-moss">
          {roomType.amenities.slice(0, 4).map((amenity) => (
            <li key={amenity} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-1 w-1 rounded-full bg-brass" />
              {amenity}
            </li>
          ))}
        </ul>

        <div className="mt-auto pt-5">
          {item.available ? (
            <details className="group/rates border-t border-line pt-3">
              <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between text-[12px] text-moss marker:content-none">
                <span className="inline-flex items-center gap-1.5">
                  <BedDouble aria-hidden="true" className="h-3.5 w-3.5 text-brass-text" />
                  逐夜房价 · {item.nightlyRates.length} 晚
                </span>
                <span className="text-[11px] text-brass-text">展开</span>
              </summary>
              <ul className="mt-2 space-y-1">
                {item.nightlyRates.map((rate) => (
                  <li key={rate.date} className="flex items-center justify-between text-[12px]">
                    <span className="text-subtle">{formatDateShort(rate.date)}</span>
                    <span className="tabular text-ink">{formatMoney(rate.priceCents)}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              {item.available ? (
                <>
                  <p className="tabular text-[22px] leading-tight text-ink">
                    {formatMoney(item.totalCents)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-subtle">
                    含税总价 · {item.nightlyRates.length} 晚
                    {item.availableRooms <= 3 ? (
                      <span className="ml-1 text-brass-text">· {rateLabel}</span>
                    ) : null}
                  </p>
                </>
              ) : (
                <>
                  <p className="tabular text-[22px] leading-tight text-subtle">
                    {formatYuan(roomType.basePriceCents)}
                    <span className="ml-1 text-[11px]">起 / 晚</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-subtle">
                    {item.reason === 'CAPACITY_EXCEEDED'
                      ? '当前人数超过该房型容量，试试减少人数或多订一间'
                      : rateLabel}
                  </p>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Link
                to={detailHref}
                className="inline-flex min-h-11 items-center px-2 text-[12px] text-moss underline-offset-4 hover:text-forest hover:underline"
              >
                查看房型
              </Link>
              {item.available ? (
                <Link
                  to={bookingHref}
                  className="inline-flex min-h-11 items-center gap-2 border border-forest bg-forest px-4 text-[12px] tracking-[0.04em] text-paper transition-colors hover:bg-ink"
                >
                  预订
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : (
                <Button variant="secondary" size="sm" disabled>
                  暂不可订
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

/** 首页第三张房型：横向宽卡，填充整行，避免单张竖卡两侧大面积留白。 */
export function HomeRoomWideCard({
  room,
  className,
}: {
  room: RoomTypeSummary;
  className?: string;
}) {
  return (
    <Link
      to={`/rooms/${room.id}`}
      className={cn(
        'group grid overflow-hidden border border-line bg-paper md:grid-cols-12',
        className,
      )}
      aria-label={`查看 ${room.name} 详情`}
    >
      <div className="image-zoom overflow-hidden border-b border-line md:col-span-7 md:border-b-0 md:border-r">
        <RoomImage
          room={room}
          className="aspect-[16/10] md:h-full md:min-h-[380px]"
          imageClassName="transition-transform duration-700 group-hover:scale-[1.03]"
        />
      </div>
      <div className="flex flex-col justify-center p-6 md:col-span-5 md:p-9">
        <p className="label-caps text-brass-text">03 / 庭院</p>
        <h3 className="mt-3 text-[30px] leading-tight text-ink group-hover:text-forest md:text-[34px]">
          {room.name}
        </h3>
        <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-subtle">
          {room.englishName}
        </p>
        <p className="mt-4 font-display text-[19px] leading-8 text-moss">{room.tagline}</p>
        <p className="mt-3 line-clamp-3 text-[13px] leading-7 text-moss">
          一层庭院房，推门是院子，关门是家。适合家庭出游与多代同行。
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-4 text-[12px] text-subtle">
          <span className="inline-flex items-center gap-1.5">
            <Users aria-hidden="true" className="h-3.5 w-3.5 text-brass-text" /> 可住 {room.capacityAdults} 成人 / {room.capacityChildren} 儿童
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Maximize aria-hidden="true" className="h-3.5 w-3.5 text-brass-text" /> {room.sizeSqm}㎡
          </span>
          <span className="inline-flex items-center gap-1.5">
            <BedDouble aria-hidden="true" className="h-3.5 w-3.5 text-brass-text" /> {room.bedType}
          </span>
        </div>
        <div className="mt-6 flex items-end justify-between gap-4">
          <p className="tabular text-[18px] text-ink">
            {formatYuan(room.basePriceCents)}
            <span className="ml-1 text-[11px] text-subtle">起 / 晚</span>
          </p>
          <span className="inline-flex items-center gap-2 border-b border-brass/60 pb-1 text-[13px] text-forest">
            查看房型
            <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
          </span>
        </div>
      </div>
    </Link>
  );
}

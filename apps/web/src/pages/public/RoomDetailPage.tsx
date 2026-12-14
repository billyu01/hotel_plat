import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bath,
  BedDouble,
  Check,
  DoorOpen,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Maximize,
  ShieldCheck,
  Sun,
  Trees,
  Users,
  UtensilsCrossed,
  Wifi,
  Wind,
} from 'lucide-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getAvailability, getRoomType } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import { buildStayQuery, parseStayParams, roomTypeIdFromParam } from '../../lib/stay';
import { addDaysISO, formatDateCN, nightsBetween, todayISO } from '../../lib/dates';
import { formatMoney, formatYuan } from '../../lib/format';
import { hasErrors, validateStay, type FieldErrors } from '../../lib/validation';
import { ApiError, errorMessage } from '../../lib/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { EditorialImage } from '../../components/ui/Display';
import { Button } from '../../components/ui/Button';
import { PriceBreakdown } from '../../components/ui/Display';
import { NumberStepper } from '../../components/ui/Controls';
import { ErrorState, InlineNotice, Skeleton } from '../../components/ui/Feedback';
import { UNAVAILABLE_REASON_LABEL } from '../../lib/status';
import { buildRoomGallery } from '../../lib/roomAssets';
import { cn } from '../../lib/cn';

function amenityIcon(name: string) {
  if (name.includes('浴缸') || name.includes('卫浴')) return Bath;
  if (name.includes('窗') || name.includes('阳光')) return Sun;
  if (name.includes('咖啡') || name.includes('茶')) return Coffee;
  if (name.includes('无线') || name.includes('WiFi') || name.includes('网络')) return Wifi;
  if (name.includes('空调') || name.includes('新风')) return Wind;
  if (name.includes('保险') || name.includes('私密')) return ShieldCheck;
  if (name.includes('庭院') || name.includes('露台') || name.includes('花园')) return Trees;
  if (name.includes('早餐') || name.includes('餐')) return UtensilsCrossed;
  return Check;
}

export function RoomDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const roomTypeId = roomTypeIdFromParam(id);
  const [searchParams] = useSearchParams();
  const parsed = parseStayParams(searchParams);

  const [stay, setStay] = useState(parsed.values);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [galleryIndex, setGalleryIndex] = useState(0);
  const debouncedStay = useDebouncedValue(stay, 300);

  const roomQuery = useQuery({
    queryKey: queryKeys.roomType(roomTypeId ?? 0),
    queryFn: () => getRoomType(roomTypeId ?? 0),
    enabled: roomTypeId !== null,
    retry: false,
    staleTime: 60_000,
  });

  const stayIsValid = !hasErrors(validateStay(stay));
  const availabilityQuery = useQuery({
    queryKey: queryKeys.availability(debouncedStay),
    queryFn: () => getAvailability(debouncedStay),
    enabled: roomTypeId !== null && stayIsValid,
    placeholderData: keepPreviousData,
    staleTime: 20_000,
  });

  const room = roomQuery.data;
  const availability = availabilityQuery.data?.items.find(
    (item) => item.roomType.id === roomTypeId,
  );

  usePageMeta(
    room ? `${room.name} ${room.englishName} · 屿居 YUJU HOTEL` : '房型详情 · 屿居 YUJU HOTEL',
    room?.tagline,
  );

  useEffect(() => {
    setGalleryIndex(0);
  }, [roomTypeId]);

  const gallery = useMemo(() => (room ? buildRoomGallery(room) : []), [room]);

  const updateStay = <K extends keyof typeof stay>(key: K, value: (typeof stay)[K]): void => {
    setStay((current) => {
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

  const checkQuote = (): boolean => {
    const nextErrors = validateStay(stay);
    setErrors(nextErrors);
    return !hasErrors(nextErrors);
  };

  if (roomTypeId === null) {
    return (
      <div className="container-editorial py-20">
        <ErrorState
          title="房型地址不正确"
          description="链接里的房型编号无效，可能是复制时遗漏了一部分。"
        />
        <Link to="/rooms" className="mt-6 inline-flex min-h-11 items-center gap-2 text-[13px] text-forest">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          返回客房列表
        </Link>
      </div>
    );
  }

  if (roomQuery.isPending) {
    return (
      <div className="container-editorial py-12">
        <Skeleton className="h-3 w-48" />
        <div className="mt-6 grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <Skeleton className="aspect-[4/3] w-full" />
            <div className="mt-6 flex gap-3">
              <Skeleton className="h-20 w-28" />
              <Skeleton className="h-20 w-28" />
              <Skeleton className="h-20 w-28" />
            </div>
            <Skeleton className="mt-8 h-8 w-1/2" />
            <Skeleton className="mt-4 h-3 w-2/3" />
            <Skeleton className="mt-2 h-3 w-1/2" />
          </div>
          <div className="lg:col-span-4">
            <Skeleton className="h-96 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (roomQuery.isError || !room) {
    const error = roomQuery.error;
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <div className="container-editorial py-20">
        <ErrorState
          title={notFound ? '没有找到这个房型' : '房型暂时没有加载出来'}
          description={
            notFound
              ? '它可能已下架，或链接有误。可以回到客房列表看看其他房型。'
              : errorMessage(error)
          }
          onRetry={() => void roomQuery.refetch()}
          retrying={roomQuery.isFetching}
        />
        <Link to="/rooms" className="mt-6 inline-flex min-h-11 items-center gap-2 text-[13px] text-forest">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          返回客房列表
        </Link>
      </div>
    );
  }

  const nights = nightsBetween(stay.checkIn, stay.checkOut);
  const canBook = stayIsValid && Boolean(availability?.available) && !hasErrors(errors);
  const bookingQuery = buildStayQuery(stay);
  const totalCents = availability?.totalCents ?? 0;
  const previousImage = (): void =>
    setGalleryIndex((current) => (current - 1 + gallery.length) % gallery.length);
  const nextImage = (): void =>
    setGalleryIndex((current) => (current + 1) % gallery.length);

  return (
    <div className="pb-32 md:pb-0">
      <div className="container-editorial pt-8 md:pt-12">
        <nav aria-label="面包屑" className="flex flex-wrap items-center gap-2 text-[11px] text-subtle">
          <Link to="/" className="min-h-8 hover:text-forest">
            首页
          </Link>
          <span aria-hidden="true">/</span>
          <Link to="/rooms" className="min-h-8 hover:text-forest">
            客房
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="text-ink">
            {room.name}
          </span>
        </nav>

        <div className="mt-6 grid gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-8">
            <section aria-label={`${room.name} 图片`}>
              <div className="relative border border-line">
                <EditorialImage
                  src={gallery[galleryIndex]?.src}
                  alt={gallery[galleryIndex]?.alt ?? `${room.name} 客房`}
                  className="aspect-[4/3]"
                  priority
                />
                {gallery.length > 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={previousImage}
                      aria-label="上一张图片"
                      className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center border border-paper/50 bg-ink/35 text-paper backdrop-blur-sm transition-colors hover:bg-ink/60"
                    >
                      <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={nextImage}
                      aria-label="下一张图片"
                      className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center border border-paper/50 bg-ink/35 text-paper backdrop-blur-sm transition-colors hover:bg-ink/60"
                    >
                      <ChevronRight className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <p className="absolute bottom-3 right-3 bg-ink/50 px-2 py-1 text-[11px] text-paper/90">
                      {galleryIndex + 1} / {gallery.length}
                    </p>
                  </>
                ) : null}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3">
                {gallery.map((image, index) => (
                  <button
                    key={`${image.src}-${index}`}
                    type="button"
                    onClick={() => setGalleryIndex(index)}
                    aria-label={`查看第 ${index + 1} 张图片：${image.alt}`}
                    aria-pressed={index === galleryIndex}
                    className={cn(
                      'relative aspect-[5/4] overflow-hidden border-2 transition-colors',
                      index === galleryIndex
                        ? 'border-brass'
                        : 'border-transparent hover:border-line',
                    )}
                  >
                    <EditorialImage
                      src={image.src}
                      alt=""
                      className="h-full w-full"
                      imageClassName="h-full w-full"
                    />
                  </button>
                ))}
              </div>
            </section>

            <section className="mt-10 border-b border-line pb-10">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="label-caps text-brass-text">{room.englishName}</p>
                  <h1 className="mt-3 text-[40px] leading-tight text-ink md:text-[52px]">
                    {room.name}
                  </h1>
                  <p className="mt-3 max-w-xl font-display text-[20px] leading-8 text-moss">
                    {room.tagline}
                  </p>
                </div>
                <p className="tabular text-[15px] text-moss">
                  {formatYuan(room.basePriceCents)}
                  <span className="ml-1 text-[11px] text-subtle">起 / 晚</span>
                </p>
              </div>

              <dl className="mt-8 grid grid-cols-2 gap-6 border-y border-line py-6 sm:grid-cols-4">
                {[
                  { label: '面积', value: `${room.sizeSqm}㎡`, icon: Maximize },
                  { label: '床型', value: room.bedType, icon: BedDouble },
                  {
                    label: '可住',
                    value: `${room.capacityAdults} 成人 / ${room.capacityChildren} 儿童`,
                    icon: Users,
                  },
                  { label: '房量', value: `${room.roomCount} 间`, icon: DoorOpen },
                ].map((spec) => {
                  const Icon = spec.icon;
                  return (
                    <div key={spec.label}>
                      <dt className="flex items-center gap-1.5 text-[11px] tracking-[0.08em] text-subtle">
                        <Icon aria-hidden="true" className="h-3.5 w-3.5 text-brass-text" />
                        {spec.label}
                      </dt>
                      <dd className="mt-2 text-[14px] text-ink">{spec.value}</dd>
                    </div>
                  );
                })}
              </dl>

              <div className="mt-8 whitespace-pre-line text-[15px] leading-8 text-moss">
                {room.description}
              </div>

              <div className="mt-10">
                <h2 className="text-[24px] text-ink">房间设施</h2>
                <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                  {room.amenities.map((amenity) => {
                    const Icon = amenityIcon(amenity);
                    return (
                      <li key={amenity} className="flex items-center gap-2.5 text-[13px] text-moss">
                        <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-brass-text" />
                        {amenity}
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="mt-10 border border-line bg-paper p-6">
                <h2 className="text-[22px] text-ink">入住须知</h2>
                <dl className="mt-4 space-y-3 text-[13px] leading-7">
                  <div className="flex gap-4">
                    <dt className="w-24 shrink-0 text-subtle">时间</dt>
                    <dd className="text-moss">14:00 后入住，12:00 前退房；前台 24 小时。</dd>
                  </div>
                  <div className="flex gap-4">
                    <dt className="w-24 shrink-0 text-subtle">取消</dt>
                    <dd className="text-moss">
                      入住日前可在「我的预定」自助取消；入住当天起请联系酒店前台。
                    </dd>
                  </div>
                  <div className="flex gap-4">
                    <dt className="w-24 shrink-0 text-subtle">支付</dt>
                    <dd className="text-moss">
                      到店支付，线上不收取预付款。前台按间收取押金，默认 ¥200/间。
                    </dd>
                  </div>
                  <div className="flex gap-4">
                    <dt className="w-24 shrink-0 text-subtle">人数</dt>
                    <dd className="text-moss">
                      每间可住 {room.capacityAdults} 位成人、{room.capacityChildren}{' '}
                      位儿童；超出请多订一间。
                    </dd>
                  </div>
                </dl>
              </div>
            </section>
          </div>

          <aside className="lg:col-span-4" aria-label="查询与预定">
            <div className="border border-line bg-paper p-5 lg:sticky lg:top-24">
              <h2 className="text-[26px] text-ink">预定这间</h2>
              <p className="mt-1 text-[12px] text-subtle">
                选择日期后显示逐夜价格与真实可订量。
              </p>

              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="detail-checkin" className="text-[12px] text-moss">
                    入住日期
                  </label>
                  <input
                    id="detail-checkin"
                    type="date"
                    value={stay.checkIn}
                    min={todayISO()}
                    max={addDaysISO(todayISO(), 365)}
                    onChange={(event) => updateStay('checkIn', event.target.value)}
                    aria-invalid={errors['checkIn'] ? true : undefined}
                    aria-describedby={errors['checkIn'] ? 'detail-checkin-error' : undefined}
                    className="h-11 w-full border border-line bg-paper px-2 text-[13px] focus:border-brass focus:outline-none"
                  />
                  {errors['checkIn'] ? (
                    <p id="detail-checkin-error" role="alert" className="text-[11px] text-danger">
                      {errors['checkIn']}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="detail-checkout" className="text-[12px] text-moss">
                    离店日期
                  </label>
                  <input
                    id="detail-checkout"
                    type="date"
                    value={stay.checkOut}
                    min={addDaysISO(stay.checkIn, 1)}
                    max={addDaysISO(todayISO(), 365)}
                    onChange={(event) => updateStay('checkOut', event.target.value)}
                    aria-invalid={errors['checkOut'] ? true : undefined}
                    aria-describedby={errors['checkOut'] ? 'detail-checkout-error' : undefined}
                    className="h-11 w-full border border-line bg-paper px-2 text-[13px] focus:border-brass focus:outline-none"
                  />
                  {errors['checkOut'] ? (
                    <p id="detail-checkout-error" role="alert" className="text-[11px] text-danger">
                      {errors['checkOut']}
                    </p>
                  ) : null}
                </div>
              </div>
              <p className="mt-2 text-[11px] text-subtle">
                {formatDateCN(stay.checkIn)} 入住 · {formatDateCN(stay.checkOut)} 离店 · {nights} 晚
              </p>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <NumberStepper
                  label="成人"
                  value={stay.adultCount}
                  onChange={(value) => updateStay('adultCount', value)}
                  min={1}
                  max={6}
                  suffix="人"
                  error={errors['adultCount'] ?? errors['guestTotal']}
                />
                <NumberStepper
                  label="儿童"
                  value={stay.childCount}
                  onChange={(value) => updateStay('childCount', value)}
                  min={0}
                  max={4}
                  suffix="人"
                  error={errors['childCount']}
                />
                <NumberStepper
                  label="房间"
                  value={stay.roomCount}
                  onChange={(value) => updateStay('roomCount', value)}
                  min={1}
                  max={3}
                  suffix="间"
                  error={errors['roomCount']}
                />
              </div>

              <div className="mt-5 border-t border-line pt-4">
                {!stayIsValid ? (
                  <InlineNotice tone="warning">请先修正日期或人数，再查看报价。</InlineNotice>
                ) : availabilityQuery.isPending ? (
                  <div className="space-y-2" role="status" aria-live="polite">
                    <span className="sr-only">正在计算价格</span>
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-8 w-1/2" />
                  </div>
                ) : availabilityQuery.isError ? (
                  <div>
                    <p role="alert" className="text-[12px] leading-6 text-danger">
                      {errorMessage(availabilityQuery.error)}
                    </p>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="mt-2"
                      onClick={() => void availabilityQuery.refetch()}
                      loading={availabilityQuery.isFetching}
                    >
                      重新报价
                    </Button>
                  </div>
                ) : availability?.available ? (
                  <>
                    <div className="max-h-52 overflow-y-auto pr-1">
                      <PriceBreakdown
                        nightlyRates={availability.nightlyRates}
                        roomCount={stay.roomCount}
                        totalCents={availability.totalCents}
                        compact
                      />
                    </div>
                    {availability.availableRooms <= 3 ? (
                      <p className="mt-3 border border-brass/40 bg-brass/[0.08] px-3 py-2 text-[11px] text-brass-text">
                        所选日期仅剩 {availability.availableRooms} 间，建议尽快确认。
                      </p>
                    ) : null}
                  </>
                ) : (
                  <div>
                    <p className="text-[12px] font-medium text-danger">
                      {UNAVAILABLE_REASON_LABEL[availability?.reason ?? 'SOLD_OUT']}
                    </p>
                    <p className="mt-1 text-[12px] leading-6 text-moss">
                      {availability?.reason === 'CAPACITY_EXCEEDED'
                        ? '当前人数超过房型容量，减少人数或多订一间试试。'
                        : availability?.reason === 'STOP_SELL'
                          ? '所选日期暂未开放预订，可以换一个日期。'
                          : '所选日期已满房，可以换一个日期看看。'}
                    </p>
                  </div>
                )}
              </div>

              <Button
                className="mt-5"
                fullWidth
                size="lg"
                disabled={!canBook || !availability}
                loading={availabilityQuery.isFetching && Boolean(availability)}
                onClick={() => {
                  if (!checkQuote()) return;
                  if (canBook) {
                    navigate(`/book/${roomTypeId}?${bookingQuery}`);
                  }
                }}
                iconRight={<ArrowRight className="h-4 w-4" />}
              >
                {availability?.available ? '确认预定' : '所选日期暂不可订'}
              </Button>
              <p className="mt-3 text-center text-[11px] leading-5 text-subtle">
                到店支付 · 含税 · 提交后可凭订单号查询或取消
              </p>
            </div>
          </aside>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur-sm md:hidden">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] tracking-[0.12em] text-subtle">
              {nights} 晚 · {stay.roomCount} 间
            </p>
            <p className="tabular text-[16px] text-ink">
              {availability?.available ? formatMoney(totalCents) : '暂不可订'}
            </p>
          </div>
          {availability?.available ? (
            <Link
              to={`/book/${roomTypeId}?${bookingQuery}`}
              className="inline-flex min-h-11 items-center gap-2 bg-forest px-4 text-[12px] text-paper"
            >
              去预定
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : (
            <span className="inline-flex min-h-11 items-center border border-line px-4 text-[12px] text-subtle">
              换日期试试
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

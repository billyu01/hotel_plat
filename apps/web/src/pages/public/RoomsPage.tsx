import { useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, SlidersHorizontal } from 'lucide-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getAvailability } from '../../lib/endpoints';
import type { AvailabilityItem } from '@hotel/contract';
import { queryKeys } from '../../lib/queryKeys';
import { buildStayQuery, parseStayParams } from '../../lib/stay';
import { formatDateRangeCN, nightsBetween } from '../../lib/dates';
import { ApiError, errorMessage } from '../../lib/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { SearchBar } from '../../components/search/SearchBar';
import { RoomListCard } from '../../components/rooms/RoomCards';
import { ErrorState, InlineNotice, ListSkeleton } from '../../components/ui/Feedback';
import { EmptyState } from '../../components/ui/Feedback';
import { SectionHeading } from '../../components/ui/Controls';
import { SelectField } from '../../components/ui/Field';

type SortKey = 'recommended' | 'price_asc' | 'price_desc';

const sortLabels: Record<SortKey, string> = {
  recommended: '推荐排序',
  price_asc: '价格从低到高',
  price_desc: '价格从高到低',
};

export function RoomsPage() {
  usePageMeta(
    '客房 · 屿居 YUJU HOTEL',
    '屿居四种房型：栖木大床房 ¥688 起、听涛双床房 ¥788 起、云屿套房 ¥1288 起、庭院家庭房 ¥1088 起。按日期查询真实可订量与逐夜价格。',
  );
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { values, hasStayParams, usedFallback } = parseStayParams(searchParams);
  const sortParam = searchParams.get('sort');
  const sort: SortKey =
    sortParam === 'price_asc' || sortParam === 'price_desc' ? sortParam : 'recommended';

  useEffect(() => {
    if (!hasStayParams) {
      const next = new URLSearchParams(buildStayQuery(values));
      if (sort !== 'recommended') next.set('sort', sort);
      setSearchParams(next, { replace: true });
    }
  }, [hasStayParams, setSearchParams, sort, values]);

  const availabilityQuery = useQuery({
    queryKey: queryKeys.availability(values),
    queryFn: () => getAvailability(values),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const items = availabilityQuery.data?.items ?? [];
  const sortedItems = useMemo<AvailabilityItem[]>(() => {
    const copy = [...items];
    if (sort === 'price_asc') return copy.sort((a, b) => a.totalCents - b.totalCents);
    if (sort === 'price_desc') return copy.sort((a, b) => b.totalCents - a.totalCents);
    return copy;
  }, [items, sort]);

  const nights = nightsBetween(values.checkIn, values.checkOut);
  const availableCount = items.filter((item) => item.available).length;
  const allUnavailable = items.length > 0 && availableCount === 0;
  const bookingQuery = buildStayQuery(values);

  const applySearch = (next: typeof values): void => {
    const params = new URLSearchParams(buildStayQuery(next));
    if (sort !== 'recommended') params.set('sort', sort);
    navigate(`/rooms?${params.toString()}`);
  };

  const applySort = (next: SortKey): void => {
    const params = new URLSearchParams(buildStayQuery(values));
    if (next !== 'recommended') params.set('sort', next);
    setSearchParams(params, { replace: true });
  };

  return (
    <div>
      <div className="container-editorial pt-12 pb-8 md:pt-20 md:pb-10">
        <p className="label-caps text-brass-text">Rooms / 客房</p>
        <div className="mt-3 max-w-3xl">
          <SectionHeading
            title="客房"
            level="h1"
            description="三十间客房，分在四个楼层。每种房型都保留了窗、留白与一段可以坐下来的地方。"
          />
        </div>
        <p className="mt-5 text-[12px] text-subtle">
          {formatDateRangeCN(values.checkIn, values.checkOut)} · {nights} 晚 ·{' '}
          {values.roomCount} 间 · {values.adultCount} 成人
          {values.childCount > 0 ? ` / ${values.childCount} 儿童` : ''}
        </p>
      </div>

      <div id="stay-search" className="scroll-mt-20 bg-sand/95 pb-2 md:sticky md:top-20 md:z-30 md:border-b md:border-line md:backdrop-blur-sm">
        <div className="container-editorial">
          <SearchBar
            key={`${values.checkIn}-${values.checkOut}-${values.adultCount}-${values.childCount}-${values.roomCount}`}
            initial={values}
            onSubmit={applySearch}
            note={usedFallback ? '部分日期参数不合法，已自动调整到今天起的可订范围。' : undefined}
          />
        </div>
      </div>

      <div className="container-editorial py-8 md:py-12">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
          <p className="text-[13px] text-moss" aria-live="polite">
            {availabilityQuery.isPending ? (
              '正在查询...'
            ) : (
              <>
                共 {items.length} 种房型，
                <span className={availableCount > 0 ? 'text-success' : 'text-danger'}>
                  {availableCount} 种可订
                </span>
              </>
            )}
          </p>
          <div className="w-full sm:w-52">
            <SelectField
              label="排序"
              id="room-sort"
              value={sort}
              onChange={(event) => applySort(event.target.value as SortKey)}
              containerClassName="gap-1"
            >
              {(Object.keys(sortLabels) as SortKey[]).map((key) => (
                <option key={key} value={key}>
                  {sortLabels[key]}
                </option>
              ))}
            </SelectField>
          </div>
        </div>

        {allUnavailable ? (
          <InlineNotice tone="warning" className="mt-6">
            <span className="font-medium">所选日期四种房型均不可订。</span>
            可以换一个日期，或减少房间数与人数后重新查询。
            <a href="#stay-search" className="ml-2 underline underline-offset-4">
              调整日期
            </a>
          </InlineNotice>
        ) : null}

        <div className="mt-6 flex flex-col gap-6">
          {availabilityQuery.isPending ? (
            <ListSkeleton rows={3} />
          ) : availabilityQuery.isError ? (
            <ErrorState
              title="房型与价格暂时没有加载出来"
              description={errorMessage(availabilityQuery.error)}
              requestId={
                availabilityQuery.error instanceof ApiError
                  ? availabilityQuery.error.requestId
                  : undefined
              }
              onRetry={() => void availabilityQuery.refetch()}
              retrying={availabilityQuery.isFetching}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title="没有可展示的房型"
              description="接口返回了空列表。请稍后重试，或回到首页重新查询。"
              icon={<SlidersHorizontal className="h-8 w-8" aria-hidden="true" />}
              action={
                <a
                  href="#stay-search"
                  className="inline-flex min-h-11 items-center gap-2 border border-forest bg-forest px-4 text-[12px] text-paper"
                >
                  重新选择日期
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              }
            />
          ) : (
            sortedItems.map((item) => (
              <RoomListCard key={item.roomType.id} item={item} bookingQuery={bookingQuery} />
            ))
          )}
        </div>

        <p className="mt-8 border-t border-line pt-4 text-[11px] leading-6 text-subtle">
          价格以查询结果为准，含税、无服务费。入住 14:00 后，退房 12:00 前；
          入住日前可在「我的预定」自助取消，入住当天起请联系前台。
        </p>
      </div>
    </div>
  );
}

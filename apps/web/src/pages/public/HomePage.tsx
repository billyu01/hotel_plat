import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  MapPin,
  Phone,
  TrainFront,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { RoomTypeSummary } from '@hotel/contract';
import { getRoomTypes } from '../../lib/endpoints';
import { queryKeys } from '../../lib/queryKeys';
import { buildStayQuery, DEFAULT_STAY } from '../../lib/stay';
import { formatDateShort } from '../../lib/dates';
import { usePageMeta } from '../../hooks/usePageMeta';
import { SearchBar } from '../../components/search/SearchBar';
import { HomeRoomCard, HomeRoomWideCard } from '../../components/rooms/RoomCards';
import { LocationMap } from '../../components/charts/Charts';
import { EditorialImage } from '../../components/ui/Display';
import { ErrorState, Skeleton } from '../../components/ui/Feedback';

const RECOMMENDED_CODES = ['woodland_king', 'cloud_suite', 'courtyard_family'];

const experiences = [
  {
    src: '/images/pool.jpg',
    alt: '屿居清晨泳池，水面映着天光与树影',
    title: '泳池',
    meta: '06:00 – 22:00 · 仅对住客开放',
    body: '泳池不大，早上六点开始有光。水温 28℃，池边常备毛巾与柠檬水。',
  },
  {
    src: '/images/dining.jpg',
    alt: '屿居餐厅的长桌、陶器与当日花材',
    title: '餐桌',
    meta: '07:00 – 21:00 · 早餐与晚餐',
    body: '早餐从七点开始，面包在八点出炉。晚餐只有十二个座位，提前在前台留位。',
  },
  {
    src: '/images/lobby.jpg',
    alt: '暮色中的屿居入口，灯光落在水面上',
    title: '夜归',
    meta: '24 小时前台 · 手绘地图',
    body: '前台备着一把伞、一张手绘地图和一支手冲壶。夜里回来，门廊的灯一直亮着。',
  },
] as const;

const quotes = [
  {
    text: '从地铁出来走八分钟，梧桐把声音挡在了外面。房间不大，但窗开得很大。',
    author: '林女士 · 杭州',
  },
  {
    text: '第二天退房前，在前台要了一杯手冲。他们记得我前一天加了多少水。',
    author: '陈先生 · 上海',
  },
] as const;

export function HomePage() {
  usePageMeta(
    '屿居 YUJU HOTEL · 把城市，住成一座岛',
    '屿居 YUJU HOTEL 是杭州一家 30 间客房的城市精品酒店，四种房型 ¥688 起。到店支付，入住 14:00 后，退房 12:00 前。',
  );
  const navigate = useNavigate();
  const [showDock, setShowDock] = useState(false);
  const roomsQuery = useQuery({
    queryKey: queryKeys.roomTypes,
    queryFn: getRoomTypes,
    staleTime: 60_000,
  });

  useEffect(() => {
    const onScroll = (): void => {
      const nearBottom =
        window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 160;
      setShowDock(window.scrollY > 420 && !nearBottom);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const allRooms: RoomTypeSummary[] = roomsQuery.data?.items ?? [];
  const recommendations = RECOMMENDED_CODES.map((code) =>
    allRooms.find((room) => room.code === code),
  )
    .filter((room): room is RoomTypeSummary => Boolean(room))
    .concat(allRooms.filter((room) => !RECOMMENDED_CODES.includes(room.code)))
    .slice(0, 3);

  return (
    <>
      <section className="relative flex min-h-[92svh] flex-col justify-end overflow-hidden">
        <picture className="absolute inset-0">
          <source
            type="image/webp"
            srcSet="/images/lobby-900.webp 900w, /images/lobby-1600.webp 1600w"
            sizes="100vw"
          />
          <img
            src="/images/lobby.jpg"
            alt="暮色中的屿居，建筑、泳池与水面连成一片安静的光"
            width={1600}
            height={1067}
            fetchPriority="high"
            decoding="async"
            className="h-full w-full object-cover"
          />
        </picture>
        <div aria-hidden="true" className="hero-shade absolute inset-0" />

        <div className="container-editorial relative z-10 pb-36 pt-32 md:pb-44 md:pt-40">
          <p className="reveal label-caps text-paper/70">YUJU · HANGZHOU · 30 ROOMS</p>
          <h1 className="reveal reveal-1 mt-6 max-w-4xl font-display text-[clamp(2.9rem,7.4vw,5.4rem)] leading-[1.06] text-paper">
            <span className="block">把城市，</span>
            <span className="block pl-[0.5em] md:pl-[1.1em]">住成一座岛。</span>
          </h1>
          <p className="reveal reveal-2 mt-7 max-w-md text-[15px] leading-7 text-paper/80">
            三十间客房，藏在梧桐与水面之间。推窗是绿，转身是城。
          </p>
          <div className="reveal reveal-3 mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">
            <a
              href="#stay-search"
              className="inline-flex min-h-12 items-center gap-2 border border-paper bg-paper px-6 text-[13px] tracking-[0.08em] text-ink transition-colors hover:border-brass hover:bg-brass hover:text-ink"
            >
              查看空房
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a
              href="#story"
              className="underline-grow inline-flex min-h-11 items-center gap-2 text-[13px] tracking-[0.08em] text-paper"
            >
              了解屿居
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="absolute bottom-24 right-6 hidden flex-col items-end gap-2 text-right text-paper/45 md:flex"
        >
          <span className="label-caps">Est. 2019</span>
          <span className="h-16 w-px bg-paper/30" />
          <span className="label-caps">Check in 14:00</span>
        </div>
      </section>

      <div id="stay-search" className="container-editorial relative z-10 -mt-20 md:-mt-24">
        <SearchBar
          initial={DEFAULT_STAY}
          onSubmit={(values) => navigate(`/rooms?${buildStayQuery(values)}`)}
          note="入住 14:00 后 · 退房 12:00 前 · 到店支付，无线上预付"
          className="reveal reveal-3"
        />
      </div>

      <section id="story" className="container-editorial scroll-mt-24 py-20 md:py-32">
        <div className="grid gap-8 md:grid-cols-12 md:gap-10">
          <div className="md:col-span-3">
            <p className="label-caps text-brass-text">01 / 屿居</p>
            <p className="mt-4 max-w-[12rem] text-[12px] leading-6 text-subtle">
              一间不急着变大的酒店。房间少，所以每一间都留了窗。
            </p>
          </div>
          <div className="md:col-span-9">
            <h2 className="max-w-3xl font-display text-balance text-[28px] leading-[1.25] text-ink sm:text-[36px] md:text-[42px]">
              三十间客房，
              <span className="text-forest">四种停留方式。</span>
            </h2>

            <div className="mt-8 grid gap-8 md:grid-cols-12 md:gap-10">
              <div className="space-y-5 md:col-span-7">
                <p className="max-w-xl text-[15px] leading-8 text-moss">
                  屿居开在城市的边上，不喧哗，也不远离。有人来住一晚安静，有人来过周末，也有人把这里当作回杭州时的固定落脚。
                </p>
                <p className="max-w-xl text-[15px] leading-8 text-moss">
                  没有大堂吧和行政酒廊。前台是一张长桌，早餐在窗边，泳池在院子里；客房留给木质、棉麻和一盏能读完一本书的灯。
                </p>
              </div>

              <aside className="border-l border-brass/50 pl-6 md:col-span-5">
                <p className="font-display text-[21px] leading-9 text-ink sm:text-[23px]">
                  “不急着变大，
                  <br />
                  只把每一间都留出窗。”
                </p>
                <p className="mt-4 text-[11px] tracking-[0.18em] text-brass-text">— 屿居</p>
              </aside>
            </div>

            <dl className="mt-10 flex flex-wrap gap-x-12 gap-y-5 border-t border-line pt-6">
              {[
                { value: '30', label: '间客房' },
                { value: '4', label: '种房型' },
                { value: '24', label: '小时前台' },
              ].map((item) => (
                <div key={item.label} className="flex items-baseline gap-3">
                  <dd className="tabular font-display text-[32px] leading-none text-forest md:text-[38px]">
                    {item.value}
                  </dd>
                  <dt className="text-[12px] tracking-[0.08em] text-subtle">{item.label}</dt>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <section aria-labelledby="home-rooms-title" className="bg-paper/60 py-20 md:py-28">
        <div className="container-editorial">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="label-caps text-brass-text">02 / 客房</p>
              <h2 id="home-rooms-title" className="mt-3 text-[36px] text-ink md:text-[46px]">
                四种房间，四种停留
              </h2>
            </div>
            <Link
              to="/rooms"
              className="underline-grow inline-flex min-h-11 items-center gap-2 text-[13px] text-moss hover:text-forest"
            >
              查看全部房型
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {roomsQuery.isPending ? (
            <div className="mt-12 grid gap-8 md:grid-cols-12">
              <div className="md:col-span-7">
                <Skeleton className="aspect-[4/5]" />
                <Skeleton className="mt-5 h-6 w-40" />
                <Skeleton className="mt-3 h-3 w-56" />
              </div>
              <div className="md:col-span-5 md:pt-24">
                <Skeleton className="aspect-[4/5]" />
                <Skeleton className="mt-5 h-6 w-36" />
                <Skeleton className="mt-3 h-3 w-48" />
              </div>
            </div>
          ) : roomsQuery.isError ? (
            <ErrorState
              className="mt-10"
              title="房型没有加载出来"
              description="可能是网络或服务暂时不可用，品牌与到店信息不受影响。"
              onRetry={() => void roomsQuery.refetch()}
              retrying={roomsQuery.isFetching}
            />
          ) : (
            <div className="mt-12 grid gap-x-8 gap-y-14 md:grid-cols-12">
              {recommendations.map((room, index) =>
                index === 2 ? (
                  <HomeRoomWideCard key={room.id} room={room} className="md:col-span-12" />
                ) : (
                  <HomeRoomCard
                    key={room.id}
                    room={room}
                    priority={index === 0}
                    className={index === 0 ? 'md:col-span-7' : 'md:col-span-5 md:pt-20'}
                  />
                ),
              )}
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="experience-title" className="container-editorial py-20 md:py-28">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="label-caps text-brass-text">03 / 在店里</p>
            <h2 id="experience-title" className="mt-3 text-[36px] text-ink md:text-[46px]">
              不赶时间的几件事
            </h2>
          </div>
          <p className="max-w-xs text-[12px] leading-6 text-subtle">
            泳池、餐桌与前台，是住客最常停留的三个地方。其余时间，交给城市。
          </p>
        </div>
        <div className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
          {experiences.map((item) => (
            <article key={item.title}>
              <EditorialImage src={item.src} alt={item.alt} className="aspect-[3/4]" />
              <div className="mt-5 border-t border-line pt-4">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="text-[24px] text-ink">{item.title}</h3>
                  <span className="text-[10px] tracking-[0.12em] text-brass-text">{item.meta}</span>
                </div>
                <p className="mt-3 text-[13px] leading-7 text-moss">{item.body}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="guest-title" className="border-y border-line bg-sand">
        <div className="container-editorial py-16 md:py-24">
          <p className="label-caps text-brass-text">04 / 住客说</p>
          <h2 id="guest-title" className="sr-only">
            住客评价
          </h2>
          <div className="mt-8 grid gap-10 md:grid-cols-2 md:gap-0">
            {quotes.map((quote, index) => (
              <figure
                key={quote.author}
                className={
                  index === 0
                    ? 'md:border-r md:border-line md:pr-12'
                    : 'md:pl-12'
                }
              >
                <blockquote className="font-display text-[24px] leading-[1.7] text-ink md:text-[28px]">
                  「{quote.text}」
                </blockquote>
                <figcaption className="mt-5 text-[11px] tracking-[0.14em] text-subtle">
                  {quote.author}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section id="location" className="container-editorial scroll-mt-24 py-20 md:py-28">
        <div className="grid gap-10 md:grid-cols-12 md:items-center">
          <div className="md:col-span-5">
            <p className="label-caps text-brass-text">05 / 位置</p>
            <h2 className="mt-3 text-[36px] text-ink md:text-[46px]">在城西，临水</h2>
            <p className="mt-5 max-w-md text-[14px] leading-8 text-moss">
              西溪路 88 号，沿山河边。离地铁 3 号线古墩路站 B 口步行约 8 分钟，
              自驾可由文三路转入，院内有 6 个车位。
            </p>
            <dl className="mt-8 space-y-4 border-t border-line pt-6 text-[13px]">
              <div className="flex items-start gap-3">
                <MapPin aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-brass-text" />
                <div>
                  <dt className="text-subtle">地址</dt>
                  <dd className="text-ink">杭州市西湖区西溪路 88 号</dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-brass-text" />
                <div>
                  <dt className="text-subtle">前台</dt>
                  <dd className="text-ink">
                    <a href="tel:+8657188886688" className="underline-offset-4 hover:underline">
                      0571-8888 6688
                    </a>
                    <span className="ml-2 text-subtle">24 小时</span>
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <TrainFront aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-brass-text" />
                <div>
                  <dt className="text-subtle">到达</dt>
                  <dd className="text-ink">地铁 3 号线古墩路站 B 口，步行 8 分钟</dd>
                </div>
              </div>
            </dl>
          </div>
          <div className="md:col-span-7">
            <div className="border border-line bg-paper">
              <LocationMap className="h-auto w-full" />
            </div>
            <p className="mt-2 text-[10px] leading-5 text-subtle">
              示意图仅用于说明位置关系，不按真实比例绘制。
            </p>
          </div>
        </div>
      </section>

      <section className="container-editorial pb-20 md:pb-28">
        <div className="border border-line bg-paper px-6 py-12 text-center md:px-16 md:py-16">
          <p className="label-caps text-brass-text">下一站</p>
          <h2 className="mx-auto mt-4 max-w-2xl text-[32px] leading-tight text-ink md:text-[42px]">
            下次来杭州，住在这里。
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-[14px] leading-7 text-moss">
            选好日期就能看到逐夜价格与真实可订量。提交后凭订单号和手机号即可查询或取消。
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/rooms"
              className="inline-flex min-h-12 items-center gap-2 border border-forest bg-forest px-6 text-[13px] tracking-[0.08em] text-paper transition-colors hover:bg-ink"
            >
              查看空房
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/orders"
              className="inline-flex min-h-12 items-center gap-2 border border-line bg-paper px-6 text-[13px] tracking-[0.08em] text-moss transition-colors hover:border-brass hover:text-forest"
            >
              查询已有预定
            </Link>
          </div>
        </div>
      </section>

      <div
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur-sm transition-transform duration-300 md:hidden ${
          showDock ? 'translate-y-0' : 'translate-y-full'
        }`}
        aria-hidden={!showDock}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] tracking-[0.12em] text-subtle">今天的空房</p>
            <p className="truncate text-[12px] text-ink">
              {formatDateShort(DEFAULT_STAY.checkIn)} → {formatDateShort(DEFAULT_STAY.checkOut)}
            </p>
          </div>
          <a
            href="#stay-search"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 bg-forest px-4 text-[12px] text-paper"
            tabIndex={showDock ? undefined : -1}
          >
            查空房
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </>
  );
}

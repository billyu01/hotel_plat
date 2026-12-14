import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BedDouble, ImageOff } from 'lucide-react';
import type { NightlyRate } from '@hotel/contract';
import { cn } from '../../lib/cn';
import { formatDateShort } from '../../lib/dates';
import { formatMoney } from '../../lib/format';

export function BrandMark({
  tone = 'dark',
  compact = false,
  className,
  asLink = true,
}: {
  tone?: 'dark' | 'light';
  compact?: boolean;
  className?: string;
  asLink?: boolean;
}) {
  const content = (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg
        viewBox="0 0 40 40"
        aria-hidden="true"
        className="h-9 w-9 shrink-0"
        fill="none"
      >
        <rect width="40" height="40" fill={tone === 'light' ? 'transparent' : '#1c2721'} />
        <rect
          x="3.5"
          y="3.5"
          width="33"
          height="33"
          stroke={tone === 'light' ? '#f3ede2' : '#b08d57'}
          strokeOpacity="0.75"
        />
        <path
          d="M20 11c5 0 8.8 3.5 8.8 8 0 5.1-4.2 8.9-8.8 9.5-4.6-.6-8.8-4.4-8.8-9.5 0-4.5 3.8-8 8.8-8Z"
          stroke={tone === 'light' ? '#f3ede2' : '#f3ede2'}
          strokeWidth="1.1"
        />
        <path
          d="M15.5 20h9M20 15.5v9"
          stroke={tone === 'light' ? '#b08d57' : '#b08d57'}
          strokeWidth="1"
        />
      </svg>
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            'font-display text-[21px] tracking-[0.06em]',
            tone === 'light' ? 'text-paper' : 'text-ink',
          )}
        >
          屿居
        </span>
        {!compact ? (
          <span
            className={cn(
              'mt-1 text-[9px] font-medium tracking-[0.28em]',
              tone === 'light' ? 'text-paper/65' : 'text-subtle',
            )}
          >
            YUJU HOTEL
          </span>
        ) : null}
      </span>
    </span>
  );

  if (!asLink) return content;
  return (
    <Link to="/" aria-label="屿居 YUJU HOTEL 首页" className="inline-flex min-h-11 items-center">
      {content}
    </Link>
  );
}

/** 统一的图片容器：固定比例、懒加载、失败时品牌化占位，避免布局抖动。 */
export function EditorialImage({
  src,
  alt,
  className,
  imageClassName,
  priority = false,
  sizes,
  fallbackSrc,
}: {
  src?: string;
  alt: string;
  className?: string;
  imageClassName?: string;
  priority?: boolean;
  sizes?: string;
  fallbackSrc?: string;
}) {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setCurrentSrc(src);
    setFailed(false);
    setLoaded(false);
  }, [src]);

  // 图片可能在挂载前就从缓存完成，onLoad 不再触发；挂载后主动检查一次。
  useEffect(() => {
    const image = imgRef.current;
    if (image && image.complete && image.naturalWidth > 0) setLoaded(true);
  }, [currentSrc]);

  return (
    <div className={cn('relative overflow-hidden bg-[#e6ded0]', className)}>
      {currentSrc && !failed ? (
        <>
          {!loaded ? (
            <div aria-hidden="true" className="absolute inset-0 skeleton-shimmer" />
          ) : null}
          <img
            ref={imgRef}
            src={currentSrc}
            alt={alt}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            sizes={sizes}
            onLoad={() => setLoaded(true)}
            onError={() => {
              if (fallbackSrc && currentSrc !== fallbackSrc) {
                setCurrentSrc(fallbackSrc);
                setLoaded(false);
              } else {
                setFailed(true);
              }
            }}
            className={cn(
              'h-full w-full object-cover transition-[opacity,transform] duration-500',
              loaded ? 'opacity-100' : 'opacity-0',
              imageClassName,
            )}
          />
        </>
      ) : (
        <div
          role="img"
          aria-label={`${alt}（图片暂不可用）`}
          className="flex h-full w-full flex-col items-center justify-center gap-2 text-subtle"
        >
          <ImageOff aria-hidden="true" className="h-5 w-5" />
          <span className="text-[11px] tracking-[0.12em]">图片暂不可用</span>
        </div>
      )}
    </div>
  );
}

/** 房型无图时使用的建筑线稿占位。 */
export function RoomPlaceholder({ label }: { label: string }) {
  return (
    <div
      role="img"
      aria-label={`${label} 暂无图片`}
      className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#e8e0d2] text-brass-text"
    >
      <BedDouble aria-hidden="true" className="h-8 w-8" />
      <span className="text-[11px] tracking-[0.16em] text-moss">YUJU ROOM</span>
    </div>
  );
}

export function PriceBreakdown({
  nightlyRates,
  roomCount,
  totalCents,
  title = '逐夜房价',
  compact = false,
}: {
  nightlyRates: NightlyRate[];
  roomCount: number;
  totalCents: number;
  title?: string;
  compact?: boolean;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h3 className={cn('text-[13px] font-medium tracking-[0.04em] text-moss', compact && 'text-[12px]')}>
          {title}
        </h3>
        {roomCount > 1 ? (
          <span className="text-[11px] text-subtle">每晚 × {roomCount} 间</span>
        ) : null}
      </div>
      <dl className="mt-2 divide-y divide-line/70 border-y border-line/70">
        {nightlyRates.map((night) => (
          <div key={night.date} className="flex items-center justify-between gap-4 py-2">
            <dt className="text-[13px] text-moss">{formatDateShort(night.date)}</dt>
            <dd className="tabular text-right text-[13px] text-ink">
              {formatMoney(night.priceCents)}
              {roomCount > 1 ? (
                <span className="ml-1 text-[11px] text-subtle">
                  × {roomCount} = {formatMoney(night.priceCents * roomCount)}
                </span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex items-baseline justify-between pt-3">
        <span className="text-[13px] text-moss">合计</span>
        <span className="tabular font-display text-[24px] text-ink">{formatMoney(totalCents)}</span>
      </div>
      <p className="mt-1 text-[11px] leading-5 text-subtle">房价含税，到店支付；无服务费。</p>
    </div>
  );
}

export function Panel({
  children,
  className,
  as: Tag = 'section',
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article' | 'aside';
} & HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={cn('border border-line bg-paper', className)} {...rest}>
      {children}
    </Tag>
  );
}

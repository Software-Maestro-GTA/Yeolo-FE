/**
 * @file Results.tsx
 * @description 호텔·투어 검색 결과와 조회 시점 가격을 표시하고 선택 시 제휴 링크를 요청합니다.
 */
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import type { BookingProduct } from '@yeolo/common';
import { ArrowRightIcon } from '@/components/Icons';
import type { useBookingSearch } from './useBookingSearch';

/** 상품 조회 중에는 실제 가격이나 이전 검색 상품을 노출하지 않고 그리드만 표시합니다. */
export function ResultsLoading() {
  return (
    <div
      className='site-container reserve-below'
      role='status'
      aria-label='예약 상품 검색 중'>
      <h2>예약 상품을 찾고 있어요</h2>
      <div
        className='reserve-grid pointer-events-none motion-safe:animate-pulse'
        aria-hidden>
        {[0, 1, 2, 3].map((index) => (
          <div className='reserve-product' key={index}>
            <div className='reserve-product-photo' />
            <div className='flex flex-1 flex-col gap-2 p-4'>
              <div className='h-5 rounded bg-surface' />
              <div className='h-5 w-3/4 rounded bg-surface' />
              <div className='mt-6 h-5 w-1/2 rounded bg-surface' />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Photo({ source, hotel }: { source?: string | null; hotel: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className='reserve-product-photo'>
      {!failed && source && /^https:\/\//i.test(source) ? (
        <Image
          src={source}
          alt=''
          fill
          unoptimized
          referrerPolicy='no-referrer'
          onError={() => setFailed(true)}
          className='object-cover'
        />
      ) : (
        <Image
          src={hotel ? '/about/booking-hotel.png' : '/about/booking-ticket.png'}
          width={116}
          height={116}
          alt=''
        />
      )}
    </div>
  );
}

function Product({
  item,
  hotel,
  disabled,
  book,
}: {
  item: BookingProduct;
  hotel: boolean;
  disabled: boolean;
  book: (item: BookingProduct) => void;
}) {
  return (
    <button
      className='reserve-product'
      type='button'
      disabled={disabled}
      onClick={() => book(item)}>
      <Photo key={item.imageUrl} source={item.imageUrl} hotel={hotel} />
      <div className='flex flex-1 flex-col gap-2 p-4'>
        <strong className='line-clamp-2 text-base leading-snug'>
          {item.itemName}
        </strong>
        {item.description && (
          <span className='line-clamp-2 text-sm text-muted'>
            {item.description}
          </span>
        )}
        <span className='flex flex-wrap items-center gap-2 text-sm text-muted'>
          {hotel && !!item.starRating && <span>{item.starRating}성급</span>}
          {item.reviewScore != null && <span>★ {item.reviewScore}</span>}
          {item.reviewCount != null && (
            <span>리뷰 {item.reviewCount.toLocaleString('ko-KR')}개</span>
          )}
        </span>
        <span className='mt-auto flex items-center justify-between gap-2 pt-2'>
          <strong className='text-lg'>
            {item.salePrice > 0
              ? item.salePrice.toLocaleString('ko-KR') + '원~'
              : '요금 확인'}
          </strong>
          <span className='inline-flex items-center gap-1 text-sm font-semibold text-blue-ink'>
            예약하기{' '}
            <ArrowRightIcon aria-hidden className='size-4 -rotate-45' />
          </span>
        </span>
      </div>
    </button>
  );
}

export function Results({
  result,
  busy,
  more,
  book,
  error,
}: ReturnType<typeof useBookingSearch>) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = section.current;
    if (node && node.getBoundingClientRect().top > window.innerHeight * 0.55)
      node.scrollIntoView?.({ block: 'start' });
  }, []);
  if (!result) return null;
  const hotel = typeof result.query !== 'string';
  return (
    <section
      ref={section}
      className='site-container reserve-below'
      aria-label='예약 상품 검색 결과'
      aria-busy={!!busy}>
      <h2 aria-live='polite'>
        {hotel ? '호텔' : '투어·티켓'} 검색 결과{' '}
        {result.totalCount !== null && (
          <span className='text-blue-ink'>
            {result.totalCount.toLocaleString('ko-KR')}개
          </span>
        )}
      </h2>
      {!result.items.length ? (
        <p className='mt-5 text-muted'>
          검색 결과가 없어요. 다른 지역이나 검색어를 입력해 주세요.
        </p>
      ) : (
        <>
          <p className='mt-2 text-sm text-muted'>
            조회 시점의 가격이에요. 최종 요금과 예약 조건은 마이리얼트립에서
            확인해 주세요.
          </p>
          <div className='reserve-grid'>
            {result.items.map((item) => (
              <Product
                key={item.productUrl}
                item={item}
                hotel={hotel}
                disabled={!!busy}
                book={book}
              />
            ))}
          </div>
        </>
      )}
      {result.hasMore && (
        <button
          type='button'
          className='reserve-more'
          disabled={!!busy}
          onClick={more}>
          {busy === 'more' ? '불러오는 중…' : '상품 더 보기'}
        </button>
      )}
      {(error || busy === 'link') && (
        <div className='reserve-feedback' role={error ? 'alert' : 'status'}>
          {error || '마이리얼트립 예약 페이지를 열고 있어요.'}
        </div>
      )}
    </section>
  );
}

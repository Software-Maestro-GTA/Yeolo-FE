/**
 * @file Collection.tsx
 * @description 추천 여행 예시 및 현재 계정의 저장된 코스를 구분해 표시합니다.
 */
'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import type { CourseSummary } from '@yeolo/common';
import { examples } from './examples';
import { formatDate, duration } from './trip';
import { Icon } from './controls';

export function Suggestions({ select }: { select: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ first: true, last: false });
  function scroll(direction: number) {
    const row = ref.current;
    if (!row) return;
    const distance =
      row.children[1].getBoundingClientRect().left -
      row.children[0].getBoundingClientRect().left;
    row.scrollBy({ left: direction * distance });
  }
  return (
    <section
      className='site-container plan-examples'
      aria-labelledby='examples-title'>
      <div className='flex items-center justify-between mb-5'>
        <h2 id='examples-title'>추천 여행 코스</h2>
        <div className='flex gap-2'>
          <button
            className='plan-circle'
            type='button'
            onClick={() => scroll(-1)}
            disabled={edges.first}
            aria-label='이전 추천 코스'>
            <Icon name='back' size={17} />
          </button>
          <button
            className='plan-circle'
            type='button'
            onClick={() => scroll(1)}
            disabled={edges.last}
            aria-label='다음 추천 코스'>
            <Icon name='next' size={17} />
          </button>
        </div>
      </div>
      <div
        ref={ref}
        className='example-list'
        onScroll={({ currentTarget: row }) =>
          setEdges({
            first: row.scrollLeft <= 1,
            last: row.scrollLeft + row.clientWidth >= row.scrollWidth - 1,
          })
        }>
        {examples.map((item) => (
          <button
            type='button'
            key={item.courseId}
            className='example-card'
            onClick={() => select(item.courseId)}
            aria-label={`${item.destinationCity} ${duration(item.totalDays)} 예상 경비 ₩${item.totalCost.toLocaleString('ko-KR')} 코스 보기`}>
            <span className='example-photo'>
              <Image
                src={item.coverImageUrl}
                alt=''
                fill
                loading='lazy'
                sizes='(max-width: 540px) 76vw, (max-width: 700px) 48vw, (max-width: 940px) 32vw, (max-width: 1200px) 24vw, 290px'
              />
              <span>{duration(item.totalDays)}</span>
            </span>
            <span className='example-name'>
              {item.destinationCity} <span>{item.destinationCountry}</span>
              <Icon name='arrow' />
            </span>
            <span className='example-desc'>
              예상 경비 ₩{item.totalCost.toLocaleString('ko-KR')}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function SavedCard({
  item,
  select,
  prefetch,
}: {
  item: CourseSummary;
  select: () => void;
  prefetch: (id: string) => void;
}) {
  const [failed, setFailed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  function cancelPrefetch() {
    window.clearTimeout(timer.current);
  }
  function schedulePrefetch() {
    cancelPrefetch();
    timer.current = window.setTimeout(() => prefetch(item.courseId), 180);
  }
  useEffect(() => cancelPrefetch, [item.courseId, prefetch]);
  const cover =
    !failed && item.coverImageUrl?.startsWith('https://')
      ? item.coverImageUrl
      : null;
  return (
    <button
      type='button'
      className='saved-item'
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') schedulePrefetch();
      }}
      onPointerLeave={cancelPrefetch}
      onFocus={(event) => {
        if (event.currentTarget.matches(':focus-visible')) schedulePrefetch();
      }}
      onBlur={cancelPrefetch}
      onClick={select}>
      <span className='min-w-0'>
        <span className='text-sm text-muted'>
          {item.destinationCountry} · {item.destinationCity}
        </span>
        <strong className='line-clamp-2 text-lg leading-snug mt-1'>
          {item.title}
        </strong>
        <span className='block text-muted text-sm mt-2'>
          {formatDate(item.startDate)} 출발 · {duration(item.totalDays)}
        </span>
      </span>
      <Image
        width={128}
        height={96}
        className={cover ? 'object-cover' : 'object-contain bg-bg-soft'}
        unoptimized={!!cover}
        src={cover || '/planner/map.png'}
        alt=''
        onError={() => setFailed(true)}
      />
    </button>
  );
}

export function SavedCourses({
  all,
  items,
  select,
  prefetch,
  showAll,
  loading,
  message,
  retry,
  create,
}: {
  all: boolean;
  items: CourseSummary[];
  select: (id: string) => void;
  prefetch: (id: string) => void;
  showAll: () => void;
  loading: boolean;
  message: string | null;
  retry: () => void;
  create: () => void;
}) {
  if (!all && !message && !items.length) return null;
  const Heading = all ? 'h1' : 'h2';
  return (
    <section className='site-container plan-saved'>
      <div className='flex items-center justify-between gap-3 mb-5'>
        <Heading>{all ? '내 코스' : '최근 생성한 코스'}</Heading>
        <button
          type='button'
          className='flex items-center gap-1 font-semibold text-blue-ink'
          onClick={all ? create : showAll}>
          {all ? '새 코스 만들기' : '전체 보기'}
          <Icon name='next' size={16} />
        </button>
      </div>
      {message ? (
        <p role='alert'>
          {message}{' '}
          <button type='button' className='underline' onClick={retry}>
            다시 시도
          </button>
        </p>
      ) : loading && !items.length ? (
        <div role='status' className='grid md:grid-cols-2 gap-4'>
          <p className='sr-only'>저장한 코스를 불러오고 있어요.</p>
          {[0, 1].map((key) => (
            <div key={key} aria-hidden='true' className='saved-placeholder' />
          ))}
        </div>
      ) : !items.length ? (
        <div className='plan-empty'>
          <Image src='/planner/map.png' alt='' width={120} height={120} />
          <h2>아직 만든 코스가 없어요</h2>
          <button type='button' className='plan-primary' onClick={create}>
            첫 여행 코스 만들기
          </button>
        </div>
      ) : null}
      <div className='grid md:grid-cols-2 gap-4'>
        {(all ? items : items.slice(0, 2)).map((item) => (
          <SavedCard
            key={item.courseId}
            item={item}
            prefetch={prefetch}
            select={() => select(item.courseId)}
          />
        ))}
      </div>
    </section>
  );
}

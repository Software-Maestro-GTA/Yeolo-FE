/**
 * @file Collection.tsx
 * @description 추천 여행과 저장된 코스를 구분하고 내 코스에서 삭제 전 대상과 범위를 확인합니다.
 */
'use client';
import Image from 'next/image';
import { ExampleCard } from './ExampleCard';
import { useEffect, useRef, useState } from 'react';
import type { CourseSummary } from '@yeolo/common';
import { examples } from './examples';
import { formatDate, duration } from './trip';
import { Icon, Sheet } from './controls';

/** @param onOpen 추천 코스로 넘어갈 때 작성하던 여행 조건을 현재 탭에 보관합니다. */
export function Suggestions({ onOpen }: { onOpen: () => void }) {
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
          <ExampleCard key={item.courseId} item={item} onOpen={onOpen} />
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
      className='saved-open'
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

/** @param props 현재 계정의 코스와 목록 동작 @returns 최근 코스 또는 삭제 가능한 전체 목록 */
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
  remove,
  deleteErrors,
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
  remove?: (id: string) => void;
  deleteErrors?: ReadonlyMap<string, string>;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected =
    selectedId && items.find((item) => item.courseId === selectedId);
  const cancel = () => setSelectedId(null);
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
          <div key={item.courseId} className='flex min-w-0 flex-col'>
            <div className='saved-item'>
              <SavedCard
                item={item}
                prefetch={prefetch}
                select={() => select(item.courseId)}
              />
              {remove && (
                <button
                  type='button'
                  className='mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-red-50 hover:text-red-700 focus-visible:text-red-700'
                  title='코스 삭제'
                  aria-label={item.title + ' 삭제'}
                  aria-haspopup='dialog'
                  onClick={() => setSelectedId(item.courseId)}>
                  <Icon name='trash' />
                </button>
              )}
            </div>
            {deleteErrors?.has(item.courseId) && (
              <p role='alert' className='mt-2 text-sm text-red-700'>
                {deleteErrors.get(item.courseId)}
              </p>
            )}
          </div>
        ))}
      </div>
      {selected && remove && (
        <Sheet title='이 코스를 삭제할까요?' onClose={cancel}>
          <strong className='mt-5 block rounded-xl bg-bg-soft p-4'>
            {selected.title}
          </strong>
          <p className='my-5 leading-relaxed text-muted'>
            직접 만든 코스는 원본과 공유 링크가 함께 삭제돼요. 공유받은 코스는
            내 목록에서만 사라져요.
          </p>
          <div className='grid grid-cols-2 gap-3'>
            <button
              type='button'
              className='rounded-2xl bg-surface font-semibold hover:bg-bg-soft'
              onClick={cancel}>
              취소
            </button>
            <button
              type='button'
              className='min-h-14 rounded-2xl bg-red-700 font-semibold text-white hover:bg-red-800'
              onClick={() => {
                cancel();
                remove(selected.courseId);
              }}>
              삭제하기
            </button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

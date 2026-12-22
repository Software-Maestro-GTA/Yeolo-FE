/**
 * @file CourseResult.tsx
 * @description 여행 코스의 일차별 방문지, 비용과 지도 및 공유 기능을 제공합니다.
 */
'use client';

import { useState } from 'react';
import Image from 'next/image';
import { courseBookingContext, type CourseDetail } from '@yeolo/common';
import { BookingShortcuts } from '@/components/Booking/BookingShortcuts';
import { ArrowRightIcon, MiniMapPinIcon } from '@/components/Icons';
import { DayMap } from './DayMap';
import { ShareCourse } from './ShareCourse';
import { StopCard } from './StopCard';

interface CourseResultProps {
  course: CourseDetail;
  onBack: () => void;
  onExpired?: () => void;
  preview?: boolean;
  onUseDestination?: () => void;
}

function Budget({ course }: { course: CourseDetail }) {
  const [local, setLocal] = useState(false);
  const costs = course.itinerary.days.flatMap((day) =>
    day.stops.map((stop) => stop.cost),
  );
  const total =
    course.totalCost ??
    (costs.length && costs.every((cost) => cost != null)
      ? costs.reduce<number>((sum, cost) => sum + (cost ?? 0), 0)
      : null);
  if (total == null) return null;
  const symbol = course.exRateIcon?.trim();
  const amount = course.totalCostExRate;
  const converted =
    symbol &&
    !['₩', '￦', 'KRW', '원'].includes(symbol.toUpperCase()) &&
    amount != null &&
    Number.isFinite(amount) &&
    (amount > 0 || (amount === 0 && total === 0));
  const toggle =
    'min-h-12 min-w-11 px-3 transition hover:bg-bg-soft aria-pressed:bg-primary aria-pressed:text-navy';
  return (
    <div className='flex flex-wrap items-stretch gap-2'>
      <div className='flex min-h-12 flex-auto flex-wrap items-center justify-between gap-x-3 rounded-2xl border border-card-border px-4 py-3'>
        <span className='text-sm font-medium text-muted'>총 예상 경비</span>
        <strong className='tabular-nums' aria-live='polite'>
          {local && converted
            ? symbol + amount.toLocaleString('ko-KR')
            : '₩' + total.toLocaleString('ko-KR')}
        </strong>
      </div>
      {converted && (
        <div
          role='group'
          aria-label='경비 표시 통화'
          className='flex overflow-hidden rounded-2xl border border-card-border font-semibold [&>button]:focus-visible:outline-offset-[-4px]'>
          <button
            type='button'
            className={toggle}
            aria-label='원화로 보기'
            aria-pressed={!local}
            onClick={() => setLocal(false)}>
            ₩
          </button>
          <button
            type='button'
            className={toggle}
            aria-label='현지 통화로 보기'
            aria-pressed={local}
            onClick={() => setLocal(true)}>
            {symbol}
          </button>
        </div>
      )}
    </div>
  );
}

function Itinerary({
  course,
  preview,
}: Pick<CourseResultProps, 'course' | 'preview'>) {
  const [selected, setSelected] = useState(0);
  const days = [...course.itinerary.days].sort((a, b) => a.day - b.day);
  const day = days[selected] ?? days[0];
  const stops = day
    ? [...day.stops].sort((a, b) => a.sequence - b.sequence)
    : [];
  const endDate = days[days.length - 1]?.date;
  const booking = courseBookingContext(course, 'flight');

  return (
    <div className='grid grid-cols-1 items-start gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-8 lg:gap-12'>
      <section className='grid min-w-0 grid-cols-1 gap-5 md:sticky md:top-24'>
        <header>
          <p className='mb-2 flex flex-wrap items-center gap-x-2 text-sm font-semibold text-blue-ink'>
            <MiniMapPinIcon aria-hidden />
            {course.destinationCountry} · {course.destinationCity}
            {preview && (
              <span className='rounded-md bg-mint-light px-2 py-1 text-xs'>
                예시 코스
              </span>
            )}
          </p>
          <h1 className='text-2xl font-bold leading-tight tracking-tight lg:text-3xl'>
            {course.title}
          </h1>
          <p className='mt-2 text-base font-medium text-muted'>
            {!preview && course.startDate && (
              <>
                {course.startDate.replaceAll('-', '.')}
                {endDate &&
                  endDate !== course.startDate &&
                  ' – ' + endDate.replaceAll('-', '.')}{' '}
                ·{' '}
              </>
            )}
            {course.totalDays === 1
              ? '당일 여행'
              : `${course.totalDays - 1}박 ${course.totalDays}일`}
          </p>
          {course.tags?.length > 0 && (
            <ul className='mt-3 flex flex-wrap gap-2'>
              {course.tags.map((tag, index) => (
                <li
                  key={index}
                  className='rounded-md bg-surface px-2 py-1 text-sm text-muted'>
                  #{tag.replace(/^#/, '')}
                </li>
              ))}
            </ul>
          )}
        </header>
        {day && (
          <DayMap
            key={day.day}
            day={day}
            city={course.destinationCity}
            coverImageUrl={course.coverImageUrl}
          />
        )}
        <Budget course={course} />
        <BookingShortcuts
          variant='course'
          context={
            preview
              ? { ...booking, startDate: undefined, endDate: undefined }
              : booking
          }
        />
        {course.recommendationReason && (
          <p className='flex items-start gap-2 text-sm leading-relaxed text-muted'>
            <Image
              src='/planner/detail/reason.svg'
              alt='코스 추천 이유'
              width={18}
              height={18}
              className='mt-0.5 shrink-0'
            />
            {course.recommendationReason}
          </p>
        )}
      </section>
      <section aria-label='일차별 일정' className='min-w-0'>
        <div
          role='group'
          aria-label='여행 일차 선택'
          className='mb-4 flex flex-wrap gap-2'>
          {days.map(({ day: number }, index) => (
            <button
              key={number}
              type='button'
              aria-pressed={day.day === number}
              onClick={() => setSelected(index)}
              className='min-h-10 rounded-full border border-card-border bg-surface px-4 py-2 text-sm font-semibold text-navy transition hover:bg-mint-light aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white'>
              Day {number}
            </button>
          ))}
        </div>
        <div className='-mx-5 bg-surface p-5 md:mx-0 md:rounded-3xl lg:p-6'>
          {day && (
            <div className='mb-4'>
              <h2
                className='flex items-center justify-between font-semibold text-muted'
                aria-live='polite'>
                {day.day}일차
                {!preview && day.date && (
                  <time
                    dateTime={day.date}
                    className='ml-2 mr-auto text-sm font-medium'>
                    {day.date.replaceAll('-', '.')}
                  </time>
                )}
                <span className='text-sm font-medium'>
                  방문지 {stops.length}곳
                </span>
              </h2>
              {day.memo && (
                <p className='mt-2 text-sm leading-relaxed text-muted'>
                  {day.memo}
                </p>
              )}
            </div>
          )}
          {stops.length ? (
            <ol className='grid gap-4'>
              {stops.map((stop, index) => (
                <StopCard
                  key={stop.sequence}
                  stop={stop}
                  previous={stops[index - 1]?.place}
                />
              ))}
            </ol>
          ) : (
            <p className='rounded-2xl bg-white p-8 text-center text-sm text-muted'>
              등록된 방문지가 없어요.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

/**
 * @param props 조회한 코스, 이전 화면으로 돌아갈 동작, 예시 여부 및 여행지 적용 동작
 * @returns 선택한 일차를 확인할 수 있는 코스 상세 화면
 */
export function CourseResult({
  course,
  onBack,
  onExpired,
  preview,
  onUseDestination,
}: CourseResultProps) {
  return (
    <article className='mx-auto max-w-[68.75rem] px-5 pb-16 pt-5 text-navy sm:px-8 lg:pt-8'>
      <div className='mb-5 flex items-start justify-between gap-4 lg:mb-8'>
        <button
          type='button'
          onClick={onBack}
          className='-ml-1 flex min-h-11 shrink-0 items-center gap-1 text-sm font-medium text-muted hover:text-navy'>
          <Image src='/planner/detail/back.svg' alt='' width={24} height={24} />
          뒤로 가기
        </button>
        {preview ? (
          onUseDestination && (
            <button
              type='button'
              onClick={onUseDestination}
              className='flex min-h-11 items-center gap-1 rounded-xl bg-primary px-4 text-sm font-bold text-navy transition hover:bg-mint-light'>
              이 여행지로 코스 만들기
              <ArrowRightIcon aria-hidden className='size-4 shrink-0' />
            </button>
          )
        ) : (
          <ShareCourse
            key={course.courseId}
            courseId={course.courseId}
            onExpired={onExpired}
          />
        )}
      </div>
      <Itinerary key={course.courseId} course={course} preview={preview} />
    </article>
  );
}

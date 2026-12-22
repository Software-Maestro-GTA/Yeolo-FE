/**
 * @file CourseResult.tsx
 * @description 여행 코스의 일차별 방문지, 비용과 지도 및 공유 기능을 제공합니다.
 */
'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  courseBookingContext,
  type CourseDetail,
  type ItineraryDay,
} from '@yeolo/common';
import { BookingShortcuts } from '@/components/Booking/BookingShortcuts';
import { ArrowRightIcon, MiniMapPinIcon } from '@/components/Icons';
import { DayMap } from './DayMap';
import { ShareCourse } from './ShareCourse';
import { StopCard } from './StopCard';

type CourseResultProps = { course: CourseDetail } & (
  | { preview: true }
  | { preview?: false; onBack: () => void; onExpired?: () => void }
);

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

function dayBudget(day: ItineraryDay) {
  return (
    '₩' +
    day.stops
      .reduce((total, stop) => total + (stop.cost ?? 0), 0)
      .toLocaleString('ko-KR')
  );
}

function DaySchedule({
  day,
  preview,
}: {
  day?: ItineraryDay;
  preview?: boolean;
}) {
  const stops = day
    ? [...day.stops].sort((a, b) => a.sequence - b.sequence)
    : [];
  return (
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
            <span className='text-sm font-medium'>방문지 {stops.length}곳</span>
          </h2>
          {day.memo && (
            <p className='mt-2 text-sm leading-relaxed text-muted'>
              {day.memo}
              {preview && (
                <span className='[@media(scripting:enabled)]:hidden'>
                  {' '}
                  · {dayBudget(day)}
                </span>
              )}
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
  );
}

function Itinerary({
  course,
  preview,
}: Pick<CourseResultProps, 'course' | 'preview'>) {
  const [selected, setSelected] = useState(0);
  const days = [...course.itinerary.days].sort((a, b) => a.day - b.day);
  const day = days[selected] ?? days[0];
  const endDate = days[days.length - 1]?.date;
  const booking = courseBookingContext(course, 'flight');

  return (
    <div className='grid grid-cols-1 items-start gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-8 lg:gap-12'>
      <section
        className={`grid min-w-0 grid-cols-1 gap-5 md:top-24 ${preview ? 'md:[@media(min-height:62rem)]:sticky' : 'md:sticky'}`}>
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
          {preview && course.recommendationReason ? (
            <p className='mt-2 leading-relaxed text-muted'>
              {course.recommendationReason}
            </p>
          ) : (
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
          )}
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
        <div>
          <Budget course={course} />
          {preview && (
            <p className='mt-2 text-sm leading-relaxed text-muted'>
              항공·숙박·식사와 방문지별 비용을 더한 예시예요. 현지 교통비는
              별도이며 실제 금액은 예약 시점에 따라 달라져요.
            </p>
          )}
        </div>
        <BookingShortcuts
          variant='course'
          context={
            preview
              ? { ...booking, startDate: undefined, endDate: undefined }
              : booking
          }
        />
        {!preview && course.recommendationReason && (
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
          className={
            preview
              ? 'mb-5 grid gap-2 [@media(scripting:none)]:hidden'
              : 'mb-4 flex flex-wrap gap-2'
          }>
          {days.map((item, index) => (
            <button
              key={item.day}
              type='button'
              aria-pressed={day.day === item.day}
              aria-controls={preview ? 'day-' + item.day : undefined}
              onClick={() => setSelected(index)}
              className={
                preview
                  ? 'group flex min-h-12 items-center gap-3 rounded-2xl border border-card-border p-2 pr-3 text-left text-sm font-medium transition hover:bg-bg-soft aria-pressed:border-primary aria-pressed:bg-bg-soft'
                  : 'min-h-10 rounded-full border border-card-border bg-surface px-4 py-2 text-sm font-semibold text-navy transition hover:bg-mint-light aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white'
              }>
              <span
                className={
                  preview
                    ? 'shrink-0 rounded-full bg-surface px-3 py-2 font-semibold group-aria-pressed:bg-navy group-aria-pressed:text-white'
                    : undefined
                }>
                Day {item.day}
              </span>
              {preview && (
                <>
                  <span>{item.memo}</span>
                  <span className='ml-auto shrink-0 tabular-nums text-muted'>
                    {dayBudget(item)}
                  </span>
                </>
              )}
            </button>
          ))}
        </div>
        {preview ? (
          // 공개 코스는 모든 일차를 정적 HTML에 포함하고 개인 코스는 선택한 일차만 렌더링합니다.
          days.map((item) => (
            <div
              key={item.day}
              id={'day-' + item.day}
              className={
                day.day !== item.day
                  ? '[@media(scripting:enabled)]:hidden'
                  : undefined
              }>
              <DaySchedule day={item} preview />
            </div>
          ))
        ) : (
          <DaySchedule day={day} />
        )}
      </section>
    </div>
  );
}

/**
 * @param props 개인 코스의 뒤로 가기·공유 동작 또는 공개 예시 코스
 * @returns 선택한 일차의 지도와 여행 일정
 */
export function CourseResult(props: CourseResultProps) {
  const { course, preview } = props;
  return (
    <article className='mx-auto max-w-[68.75rem] px-5 pb-16 pt-5 text-navy sm:px-8 lg:pt-8'>
      {preview ? (
        <div className='mb-5 flex flex-wrap items-center justify-between gap-2 lg:mb-8'>
          <nav
            aria-label='현재 위치'
            className='flex items-center gap-2 text-sm font-medium text-muted'>
            <Link
              href='/destinations'
              className='flex min-h-11 items-center hover:text-blue-ink'>
              <Image
                src='/planner/detail/back.svg'
                alt=''
                width={24}
                height={24}
              />
              여행지 탐색
            </Link>
            <span className='flex items-center gap-2 max-sm:sr-only'>
              <span aria-hidden>/</span>
              <span aria-current='page'>{course.destinationCity}</span>
            </span>
          </nav>
          <Link
            href={'/?destination=' + encodeURIComponent(course.courseId)}
            className='flex min-h-11 items-center gap-1 rounded-xl bg-primary px-3 sm:px-4 text-sm font-bold text-navy transition hover:bg-mint-light'>
            이 여행지로 코스 만들기
            <ArrowRightIcon aria-hidden className='size-4 shrink-0' />
          </Link>
        </div>
      ) : (
        <div className='mb-5 flex items-start justify-between gap-4 lg:mb-8'>
          <button
            type='button'
            onClick={props.onBack}
            className='-ml-1 flex min-h-11 shrink-0 items-center gap-1 text-sm font-medium text-muted hover:text-navy'>
            <Image
              src='/planner/detail/back.svg'
              alt=''
              width={24}
              height={24}
            />
            뒤로 가기
          </button>
          <ShareCourse
            key={course.courseId}
            courseId={course.courseId}
            onExpired={props.onExpired}
          />
        </div>
      )}
      <Itinerary key={course.courseId} course={course} preview={preview} />
    </article>
  );
}

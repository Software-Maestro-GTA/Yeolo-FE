/**
 * @file BookingShortcuts.tsx
 * @description 홈과 코스 상세에서 여행 조건을 유지한 채 예약 종류별 검색 화면으로 연결합니다.
 */
import Image from 'next/image';
import Link from 'next/link';
import type { BookingContext, BookingKind } from '@yeolo/common';
import { ArrowRightIcon } from '@/components/Icons';
import { bookingHref } from '@/components/Booking/links';
import './shortcuts.css';

const shortcuts = [
  { type: 'flight', title: '항공권 예약', art: '/planner/booking-flight.png' },
  { type: 'hotel', title: '호텔 예약', art: '/about/booking-hotel.png' },
  { type: 'ticket', title: '투어·티켓 예약', art: '/about/booking-ticket.png' },
] satisfies { type: BookingKind; title: string; art: string }[];

/** @param props 표시 위치와 여행 조건. 각 링크는 검색 화면만 열고 상품을 예약하지 않습니다. */
export function BookingShortcuts({
  variant,
  context,
}: {
  variant: 'home' | 'course';
  context: BookingContext;
}) {
  const course = variant === 'course';
  return (
    <nav
      aria-label='여행 예약'
      className={
        course ? 'course-booking-links' : 'site-container home-booking-links'
      }>
      {shortcuts.map(({ type, title, art }) => (
        <Link
          key={type}
          className='booking-shortcut'
          href={bookingHref(type, context, course ? 'course_detail' : 'home')}
          prefetch={false}>
          {course ? (
            <Image
              src={`/booking/${type}-booking.jpg`}
              alt=''
              fill
              sizes={
                type === 'ticket'
                  ? '(max-width: 767px) 100vw, 430px'
                  : '(max-width: 767px) 50vw, 210px'
              }
            />
          ) : (
            <Image src={art} alt='' width={80} height={80} />
          )}
          <span>{title}</span>
          <ArrowRightIcon className='size-5 shrink-0' aria-hidden />
        </Link>
      ))}
    </nav>
  );
}

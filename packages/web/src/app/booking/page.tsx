/**
 * @file page.tsx
 * @description 여로의 항공권·호텔·투어 및 티켓 검색 진입점입니다.
 */
import type { Metadata } from 'next';
import { Footer } from '@/components/Footer';
import { Booking } from '@/components/Booking';
import { parseBooking } from '@/components/Booking/links';

export const metadata: Metadata = {
  title: '여행 예약 | 여로',
  description:
    '여행 일정에 맞는 왕복 항공권과 호텔, 투어·티켓을 찾고 마이리얼트립에서 예약하세요.',
  alternates: { canonical: '/booking' },
};

/** 예약에 필요한 검색 조건만 전달합니다. */
export default async function BookingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === 'string') params.set(key, value);
  }
  const login = params.get('login');
  return (
    <>
      <Booking
        key={params.toString()}
        {...parseBooking(params)}
        login={
          login === 'success' || login === 'error' || login === 'cancelled'
            ? login
            : undefined
        }
      />
      <Footer />
    </>
  );
}

/**
 * @file links.test.ts
 * @description 예약 바로가기에서 여행 조건만 전달하고 탭과 날짜를 검증합니다.
 */
import { bookingHref, parseBooking } from '../links';

it('예약 탭과 한국어 코스 조건을 보존한다', () => {
  const context = {
    keyword: '오사카',
    country: '일본',
    arrivalAirportName: '간사이 국제공항',
    startDate: '2099-12-30',
    endDate: '2100-01-02',
  };
  const url = new URL(
    bookingHref('hotel', context, 'course_detail'),
    'https://yeolo.test',
  );
  expect(url.pathname).toBe('/booking');
  expect(parseBooking(url.searchParams)).toEqual({
    kind: 'hotel',
    context,
    source: 'course_detail',
  });
  expect(bookingHref('flight')).toBe('/booking?type=flight');
});

it('잘못된 탭과 날짜 및 외부 이동 주소를 무시한다', () => {
  const params = new URLSearchParams(
    'type=test&start=2000-01-01&end=bad&url=https://example.com&source=unsafe',
  );
  expect(parseBooking(params)).toEqual({ kind: 'flight', context: {} });
});

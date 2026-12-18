/**
 * @file links.ts
 * @description 예약 화면에 여행 조건과 진입 경로를 전달하고 허용된 값을 복원합니다.
 */
import {
  isBookingDate,
  type BookingKind,
  type BookingContext,
} from '@yeolo/common';

export type BookingSource = 'home' | 'course_detail';

/** @returns 코스 ID나 개인 프로필을 제외한 예약 탭, 검색 조건, 진입 경로 URL. */
export function bookingHref(
  kind: BookingKind,
  context: BookingContext = {},
  source?: BookingSource,
) {
  const params = new URLSearchParams({ type: kind });
  if (source) params.set('source', source);
  const { keyword, country, arrivalAirportName, startDate, endDate } = context;
  if (keyword) params.set('city', keyword);
  if (country) params.set('country', country);
  if (arrivalAirportName) params.set('airport', arrivalAirportName);
  if (startDate) params.set('start', startDate);
  if (endDate) params.set('end', endDate);
  return '/booking?' + params.toString();
}

/** 외부 URL과 로그인 복귀 시 지난 날짜를 임의로 다른 날짜로 바꾸지 않습니다. */
export function parseBooking(params: URLSearchParams): {
  kind: BookingKind;
  context: BookingContext;
  source?: BookingSource;
} {
  const value = (key: string) => params.get(key)?.trim().slice(0, 100) || '';
  const type = value('type');
  const source = params.get('source');
  const start = value('start');
  const end = value('end');
  const context: BookingContext = {};
  if (value('city')) context.keyword = value('city');
  if (value('country')) context.country = value('country');
  if (value('airport')) context.arrivalAirportName = value('airport');
  if (isBookingDate(start)) {
    context.startDate = start;
    if (isBookingDate(end) && end >= start) context.endDate = end;
  }
  return {
    kind: type === 'hotel' || type === 'ticket' ? type : 'flight',
    context,
    source:
      source === 'home' || source === 'course_detail' ? source : undefined,
  };
}

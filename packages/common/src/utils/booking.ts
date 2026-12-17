/**
 * @file booking.ts
 * @description 앱과 웹의 코스 기반 예약 조건, 도착 공항 검색 순서 및 한국 기준 예약 날짜 검증.
 */
import { AppVersionMismatchError } from '../api/errors';
import {
  MyRealTripError,
  type BookingAirport,
  type BookingKind,
  type createMyRealTripClient,
} from '../api/myrealtrip';
import type { CourseDetail } from '../types/course';

export interface BookingContext {
  keyword?: string;
  autoSearch?: boolean;
  country?: string;
  arrivalAirportName?: string;
  startDate?: string;
  endDate?: string;
}

/**
 * @param course 예약 조건을 채울 여행 코스
 * @param kind 항공권이면 첫 방문지의 공항 이름도 포함한다.
 * @returns 출발 공항을 추정하거나 과거 일정을 변경하지 않은 예약 조건
 */
export function courseBookingContext(
  course?: CourseDetail,
  kind?: BookingKind,
): BookingContext {
  if (!course) return {};
  const date = new Date(`${course.startDate}T12:00:00Z`);
  const valid =
    Number.isFinite(date.getTime()) &&
    Number.isInteger(course.totalDays) &&
    course.totalDays > 0;
  if (valid) date.setUTCDate(date.getUTCDate() + course.totalDays - 1);
  const firstPlace = course.itinerary?.days
    .find((day) => day.day === 1)
    ?.stops.find((stop) => stop.sequence === 1)?.place;
  const arrivalAirportName =
    kind === 'flight' && firstPlace?.category === 'AIRPORT'
      ? firstPlace.placeName.trim()
      : '';
  return {
    keyword: course.destinationCity,
    country: course.destinationCountry,
    startDate: course.startDate,
    endDate: valid ? date.toISOString().slice(0, 10) : '',
    ...(arrivalAirportName && { arrivalAirportName }),
  };
}

/**
 * @param context 코스의 첫 공항과 목적지 정보
 * @param signal 검색 취소 신호
 * @param client 현재 플랫폼에 맞게 설정한 마이리얼트립 클라이언트
 * @returns 공항명, 국가와 도시, 도시 순서로 검색한 첫 결과. 취소되거나 결과가 없으면 undefined.
 * @throws 인증·요청 제한·버전 오류 또는 모든 조회가 실패한 경우 마지막 요청 오류
 */
export async function resolveCourseArrivalAirport(
  context: BookingContext,
  signal: AbortSignal,
  client: Pick<ReturnType<typeof createMyRealTripClient>, 'searchAirports'>,
): Promise<BookingAirport | undefined> {
  const airportName = context.arrivalAirportName?.trim();
  const city = context.keyword?.trim();
  const country = context.country?.trim();
  const queries = new Set(
    [
      airportName,
      airportName && country && city ? `${country} ${city}` : '',
      city,
    ].filter((query): query is string => !!query),
  );
  let lastError: unknown;
  for (const query of queries) {
    if (signal.aborted) return;
    try {
      const [airport] = await client.searchAirports(query, signal);
      if (signal.aborted) return;
      if (airport) return airport;
    } catch (error) {
      if (signal.aborted) return;
      // Another keyword cannot fix an outdated app, authentication or rate limits.
      if (error instanceof AppVersionMismatchError) throw error;
      if (
        error instanceof MyRealTripError &&
        (error.code === 'configuration' ||
          [401, 403, 429].includes(error.status ?? 0))
      )
        throw error;
      lastError = error;
    }
  }
  if (lastError) throw lastError;
}

/**
 * Returns the Asia/Seoul service day used by the booking APIs.
 * @returns ISO calendar date; Korea uses UTC+09:00 without daylight saving.
 */
export function bookingToday(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Validates calendar dates, including month overflow, against the Seoul service day. */
export function isBookingDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    return false;
  return value >= bookingToday();
}

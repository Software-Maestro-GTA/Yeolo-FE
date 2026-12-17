/**
 * @file bookingService.ts
 * @description 앱의 마이리얼트립 클라이언트 설정과 공통 예약 도우미 연결.
 */
import {
  createMyRealTripClient,
  resolveCourseArrivalAirport as resolveAirport,
  type BookingContext,
  type BookingKind,
} from '@yeolo/common';
import { APP_CONFIG } from '../constants/config';

export {
  bookingToday,
  courseBookingContext,
  isBookingDate,
  type BookingContext,
} from '@yeolo/common';

export const myRealTrip = createMyRealTripClient(
  process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL,
);

export type OpenBooking = (kind: BookingKind, context: BookingContext) => void;

/** 앱의 API 주소로 코스에 해당하는 도착 공항을 조회한다. */
export function resolveCourseArrivalAirport(
  context: BookingContext,
  signal: AbortSignal,
) {
  return resolveAirport(context, signal, myRealTrip);
}

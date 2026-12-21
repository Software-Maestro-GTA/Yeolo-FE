/**
 * @file search.ts
 * @description 여로의 마이리얼트립 검색 조건, 지역·공항 확인과 예약 로그인 복귀 처리.
 */
import {
  isServer,
  QueryObserver,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import {
  createMyRealTripClient,
  isBookingDate,
  MyRealTripError,
  resolveCourseArrivalAirport,
  type BookingKind,
  type BookingContext,
  type BookingAirport,
  type BookingHotelQuery,
} from '@yeolo/common';
import { bookingHref, parseBooking, type BookingSource } from './links';

export type Choice = {
  text: string;
  code?: string;
  regionId?: number;
  detail?: string;
};
export type SearchArea = 'departure' | 'arrival' | 'region';
export type Draft = {
  kind: BookingKind;
  source?: BookingSource;
  departure: Choice;
  arrival: Choice;
  region: Choice;
  domestic: boolean;
  keyword: string;
  start: string;
  end: string;
  adults: number;
  trip: BookingContext;
};
export type ProductQuery = BookingHotelQuery | string;
export const client = () => createMyRealTripClient(window.location.origin);
const placeLifetime = 60 * 60 * 1000;

/** @returns 자동 완성과 실제 검색이 공유하는 계정별 공항·숙박 지역 조회기. */
export function createPlaceSearch(queryClient: QueryClient, userId?: string) {
  const airportKey = (keyword: string) => [
    'booking',
    userId,
    'airports',
    keyword.trim(),
  ];
  const regionKey = (keyword: string, domestic: boolean) => [
    'booking',
    userId,
    'regions',
    keyword.trim(),
    domestic,
  ];

  async function read<T>(
    queryKey: QueryKey,
    request: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
  ) {
    signal?.throwIfAborted();
    const options = {
      queryKey,
      staleTime: placeLifetime,
      gcTime: isServer ? Infinity : placeLifetime,
      retry: false,
      networkMode: 'always' as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => request(signal),
    };
    // 자동 완성이 닫혀도 검색이 같은 요청을 기다린다면 전송을 유지합니다.
    // 마지막 구독이 사라질 때 TanStack Query가 공용 요청 신호를 취소합니다.
    const observer = new QueryObserver(queryClient, {
      ...options,
      enabled: false,
    });
    const unsubscribe = observer.subscribe(() => {});
    signal?.addEventListener('abort', unsubscribe, { once: true });
    try {
      return await queryClient.fetchQuery(options);
    } finally {
      signal?.removeEventListener('abort', unsubscribe);
      unsubscribe();
    }
  }

  return {
    hasData(area: SearchArea, keyword: string, domestic: boolean) {
      const key =
        area === 'region' ? regionKey(keyword, domestic) : airportKey(keyword);
      return queryClient.getQueryData(key) !== undefined;
    },
    searchAirports(keyword: string, signal?: AbortSignal) {
      return read(
        airportKey(keyword),
        (shared) => client().searchAirports(keyword, shared),
        signal,
      );
    },
    searchRegions(keyword: string, domestic: boolean, signal: AbortSignal) {
      return read(
        regionKey(keyword, domestic),
        (shared) => client().searchRegions(keyword, domestic, shared),
        signal,
      );
    },
  };
}
export type PlaceSearch = ReturnType<typeof createPlaceSearch>;

/** @returns 진입한 탭과 여행 조건으로 채운 예약 검색 양식. */
export function initialDraft(
  kind: BookingKind,
  trip: BookingContext,
  source?: BookingSource,
): Draft {
  const city = trip.keyword || '';
  return {
    kind,
    source,
    trip,
    departure: { text: '인천' },
    arrival: { text: trip.arrivalAirportName || city },
    region: { text: city },
    domestic: ['대한민국', '한국', 'KR'].includes(trip.country || ''),
    keyword: city,
    start: trip.startDate || '',
    end: trip.endDate || '',
    adults: 1,
  };
}

export function invalidInput(d: Draft) {
  if (d.kind === 'ticket')
    return d.keyword.trim() ? '' : '도시나 투어, 티켓 이름을 입력해 주세요.';
  if (
    d.kind === 'flight' &&
    (!d.departure.text.trim() || !d.arrival.text.trim())
  )
    return '출발 공항과 도착 공항을 입력해 주세요.';
  if (d.kind === 'hotel' && !d.region.text.trim())
    return '숙박할 지역을 입력해 주세요.';
  if (!isBookingDate(d.start) || !isBookingDate(d.end))
    return '오늘 이후의 여행 날짜를 선택해 주세요.';
  if (d.kind === 'hotel' && d.end <= d.start)
    return '체크아웃은 체크인 다음 날부터 가능해요.';
  if (d.end < d.start) return '귀국일을 출발일과 같거나 이후로 선택해 주세요.';
  if (!Number.isSafeInteger(d.adults) || d.adults < 1)
    return '성인 인원을 확인해 주세요.';
  return '';
}

function airportChoice({ airport }: BookingAirport): Choice {
  return {
    text: airport.koName || airport.enName || airport.code,
    code: airport.code,
  };
}

/** 사용자가 고른 코드 또는 검색 응답의 식별자만 예약 API에 전달합니다. */
export async function choices(
  places: PlaceSearch,
  area: SearchArea,
  keyword: string,
  domestic: boolean,
  signal: AbortSignal,
) {
  if (area === 'region') {
    const regions = await places.searchRegions(keyword, domestic, signal);
    return regions.map<Choice>((r) => ({
      text: r.name,
      regionId: r.regionId,
      detail: r.subName,
    }));
  }
  return (await places.searchAirports(keyword, signal)).map(airportChoice);
}

export class SelectionError extends Error {
  constructor(
    message: string,
    readonly outcome: 'empty' | 'failure' = 'failure',
  ) {
    super(message);
  }
}

/** 인천 출발과 코스에서 제공한 도착 공항은 앱과 같은 우선순위를 적용합니다. */
async function airportCode(
  places: PlaceSearch,
  d: Draft,
  area: 'departure' | 'arrival',
  signal: AbortSignal,
) {
  const { code, text } = d[area];
  if (code) return code;
  let outcome: 'empty' | 'failure' = 'empty';
  if (
    area === 'arrival' &&
    d.trip.arrivalAirportName &&
    text === d.trip.arrivalAirportName
  ) {
    const found = await resolveCourseArrivalAirport(d.trip, signal, places);
    if (found) return found.airport.code;
  } else {
    const list = await choices(places, area, text, false, signal);
    const exact = list.find(
      (option) =>
        option.code === text.trim().toUpperCase() ||
        (text === '인천' && option.code === 'ICN'),
    );
    if (exact?.code) return exact.code;
    if (list.length === 1 && list[0].code) return list[0].code;
    if (list.length) outcome = 'failure';
  }
  throw new SelectionError(
    (area === 'departure' ? '출발' : '도착') +
      ' 공항을 검색 목록에서 선택해 주세요.',
    outcome,
  );
}
/** 출발·도착을 동시에 조회하고 공항 두 곳이 확정된 경우에만 새 링크를 요청합니다. */
export async function flightLink(
  places: PlaceSearch,
  d: Draft,
  signal: AbortSignal,
) {
  const [departure, arrival] = await Promise.allSettled([
    airportCode(places, d, 'departure', signal),
    airportCode(places, d, 'arrival', signal),
  ]);
  signal.throwIfAborted();
  // 반대편 공항이 먼저 검색에 실패해도 401 응답은 누락하지 않습니다.
  if (
    arrival.status === 'rejected' &&
    arrival.reason instanceof MyRealTripError &&
    arrival.reason.status === 401
  )
    throw arrival.reason;
  if (departure.status === 'rejected') throw departure.reason;
  if (arrival.status === 'rejected') throw arrival.reason;
  const depAirportCd = departure.value;
  const arrAirportCd = arrival.value;
  if (depAirportCd === arrAirportCd)
    throw new SelectionError('출발 공항과 도착 공항은 달라야 해요.');
  return client().createFlightLink(
    {
      depAirportCd,
      arrAirportCd,
      depDate: d.start,
      arrDate: d.end,
      adult: d.adults,
    },
    signal,
  );
}
export async function hotelQuery(
  places: PlaceSearch,
  d: Draft,
  signal: AbortSignal,
): Promise<BookingHotelQuery> {
  let id = d.region.regionId;
  if (id == null) {
    const list = await choices(
      places,
      'region',
      d.region.text,
      d.domestic,
      signal,
    );
    const exact = list.filter((option) => option.text === d.region.text.trim());
    id =
      list.length === 1
        ? list[0].regionId
        : exact.length === 1
          ? exact[0].regionId
          : undefined;
    if (id == null)
      throw new SelectionError(
        '숙박할 지역을 검색 목록에서 선택해 주세요.',
        list.length ? 'failure' : 'empty',
      );
  }
  return {
    regionId: id,
    checkIn: d.start,
    checkOut: d.end,
    adultCount: d.adults,
  };
}

export function searchProducts(
  query: ProductQuery,
  page: number,
  signal: AbortSignal,
) {
  return typeof query === 'string'
    ? client().searchTicketPage(query, page, signal)
    : client().searchHotels({ ...query, page }, signal);
}

export function errorText(error: unknown) {
  if (error instanceof SelectionError) return error.message;
  if (error instanceof MyRealTripError) {
    if (error.status === 429)
      return '요청이 많아요. 잠시 후 다시 시도해 주세요.';
    if (error.status === 400)
      return '지원하지 않는 검색 조건이에요. 입력값을 확인해 주세요.';
  }
  return '마이리얼트립에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

const key = 'yeolo.booking.draft';
/** 로그인으로 페이지를 떠날 때 이 탭의 검색어만 보존합니다. */
export function saveBooking(d: Draft) {
  try {
    const params = new URL(
      bookingHref(
        d.kind,
        { ...d.trip, startDate: d.start, endDate: d.end },
        d.source,
      ),
      window.location.origin,
    ).searchParams;
    params.set('from', d.departure.text);
    params.set('to', d.arrival.text);
    params.set('region', d.region.text);
    params.set('domestic', String(d.domestic));
    params.set('ticket', d.keyword);
    params.set('adults', String(d.adults));
    sessionStorage.setItem(key, params.toString());
  } catch {
    /* 저장이 차단된 브라우저에서도 로그인할 수 있다. */
  }
}
export function takeBooking() {
  try {
    const saved = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!saved) return;
    const params = new URLSearchParams(saved);
    const { kind, context, source } = parseBooking(params);
    const fields = initialDraft(kind, context, source);
    const get = (name: string) => params.get(name)?.slice(0, 100) ?? '';
    fields.departure.text = get('from');
    fields.arrival.text = get('to');
    fields.region.text = get('region');
    fields.keyword = get('ticket');
    fields.domestic = get('domestic') === 'true';
    const adults = Number(get('adults'));
    if (Number.isSafeInteger(adults) && adults > 0) fields.adults = adults;
    return fields;
  } catch {
    return;
  }
}

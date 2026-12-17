/**
 * @file courseService.ts
 * @description 코스 카드 이미지와 상세·릴스용 정적 지도, 일차별 Google 지도 링크를 제공합니다.
 */
import type { ItineraryPlace, ItineraryStop } from '@yeolo/common';

/** Generate a fallback destination image URL for a given country and city. */
export function getDestinationImageUrl(country: string, city: string): string {
  const keyword = (city || country || '여행').trim();
  return `https://loremflickr.com/600/400/${encodeURIComponent(keyword)}`;
}

/** Keep signed map URLs intact. Reject local resources and non-HTTPS URLs. */
export function getCourseMapImageUrl(
  value: string | null | undefined,
): string | null {
  const uri = typeof value === 'string' ? value.trim() : '';
  return /^https:\/\/[^\s/?#@]+(?:[/?#]\S*)?$/i.test(uri) ? uri : null;
}

const MAX_MAP_URL_LENGTH = 2048;
const MAX_SHORTLIST_PLACES = 20;
// 모바일 브라우저는 출발지·도착지 외에 경유지 세 곳까지 지원한다.
const MAX_ROUTE_STOPS = 5;
const LEGACY_UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** 한 장소는 검색, 여러 장소는 주어진 순서로 길찾기 링크를 만든다. */
export function getGoogleMapsUrl(
  places: readonly ItineraryPlace[],
): string | null {
  if (!places.length || places.length > MAX_ROUTE_STOPS) return null;
  const locations = places.map((place) => {
    const raw = place?.placeId?.trim();
    const id = raw && !LEGACY_UUID.test(raw) && !raw.includes('|') ? raw : '';
    const name = place?.placeName?.trim() || id;
    return { id, name };
  });
  if (locations.some(({ name }) => !name)) return null;

  const search = locations.length === 1;
  const params = ['api=1'];
  function add(key: string, value: string) {
    if (value) params.push(key + '=' + encodeURIComponent(value));
  }
  const first = locations[0];
  if (search) {
    add('query', first.name);
    add('query_place_id', first.id);
  } else {
    const last = locations[locations.length - 1];
    add('origin', first.name);
    add('origin_place_id', first.id);
    add('destination', last.name);
    add('destination_place_id', last.id);
    const via = locations.slice(1, -1);
    if (via.length) {
      add(
        'waypoints',
        via.map(({ name }) => name.replace(/\|/g, ' ')).join('|'),
      );
      if (via.every(({ id }) => id)) {
        add('waypoint_place_ids', via.map(({ id }) => id).join('|'));
      }
    }
  }
  const path = search ? 'search' : 'dir';
  const url = `https://www.google.com/maps/${path}/?${params.join('&')}`;
  return url.length <= MAX_MAP_URL_LENGTH ? url : null;
}

/** 공항은 일정과 개별 길찾기에만 남기고 일차별 지도에서 제외한다. */
export function isDayMapStop(stop: ItineraryStop): boolean {
  const category = stop.place?.category?.trim().toUpperCase();
  return category !== 'AIRPORT' && category !== '공항';
}

function getDayMapStops(stops: readonly ItineraryStop[]) {
  return stops.filter(isDayMapStop).sort((a, b) => a.sequence - b.sequence);
}

/**
 * @param stops 선택한 날짜의 방문 일정
 * @returns 지도에 표시된 장소 전체를 여는 Google 지도 링크. 일부만 전송해야 한다면 생략합니다.
 */
export function getCourseDayPlaceListUrl(stops: readonly ItineraryStop[]) {
  const ordered = getDayMapStops(stops);
  if (!ordered.length || ordered.length > MAX_SHORTLIST_PLACES) return null;
  if (ordered.length === 1) return getGoogleMapsUrl([ordered[0].place]);

  const ids = ordered.map((stop) => stop.place?.placeId?.trim() ?? '');
  if (ids.some((id) => !/^[a-zA-Z0-9_-]+$/.test(id) || LEGACY_UUID.test(id))) {
    return null;
  }
  const url = `https://www.google.com/maps/@?api=1&map_action=shortlist&place_ids=${ids.join(',')}`;
  return url.length <= MAX_MAP_URL_LENGTH ? url : null;
}

/** 정적 지도 이용이 어려운 날의 방문지를 모바일에서 열 수 있는 구간으로 나눈다. */
export function getCourseDayMapLinks(stops: readonly ItineraryStop[]) {
  const ordered = getDayMapStops(stops);
  const links: { url: string; first: number; last: number }[] = [];
  let start = 0;
  while (start < ordered.length) {
    let end = Math.min(start + MAX_ROUTE_STOPS, ordered.length);
    let url: string | null = null;
    while (end > start) {
      url = getGoogleMapsUrl(
        ordered.slice(start, end).map((stop) => stop.place),
      );
      if (url) break;
      end--;
    }
    if (url) {
      links.push({
        url,
        first: ordered[start].sequence,
        last: ordered[end - 1].sequence,
      });
    }
    if (end === ordered.length) break;
    start = Math.max(start + 1, end - 1);
  }
  return links;
}

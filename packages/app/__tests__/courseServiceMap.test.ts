/**
 * @file courseServiceMap.test.ts
 * @description 정적 지도 URL과 일차별 Google 지도 방문지 목록 및 경로 링크를 검증합니다.
 */
import {
  getCourseDayMapLinks,
  getCourseDayPlaceListUrl,
  getCourseMapImageUrl,
  getGoogleMapsUrl,
} from '../src/services/courseService';
import { reelStop } from './mocks/reel-fixtures';

it('방문지 목록은 공항을 제외하고 모바일 경유지 수와 무관하게 하루 전체를 순서대로 연다', () => {
  const airport = reelStop('ChIJ_airport', 1);
  airport.place.category = '공항';
  const stops = [7, 2, 6, 3, 4, 5].map((i) => reelStop('ChIJ_' + i, i));
  const url = new URL(getCourseDayPlaceListUrl([airport, ...stops])!);
  expect(url.origin + url.pathname).toBe('https://www.google.com/maps/@');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    api: '1',
    map_action: 'shortlist',
    place_ids: 'ChIJ_2,ChIJ_3,ChIJ_4,ChIJ_5,ChIJ_6,ChIJ_7',
  });
  expect(getCourseDayPlaceListUrl([airport])).toBeNull();
});

it('Google 지도 제한을 넘는 목록이나 ID가 누락된 목록을 임의로 잘라 열지 않는다', () => {
  const stops = Array.from({ length: 21 }, (_, i) => reelStop('P' + i, i + 1));
  expect(getCourseDayPlaceListUrl(stops.slice(0, 20))).toBeTruthy();
  expect(getCourseDayPlaceListUrl(stops)).toBeNull();
  for (const id of [
    '',
    'A,B',
    '50b5aac6-a2af-453c-8d77-8e7ae6e266b6',
    'A'.repeat(2048),
  ]) {
    expect(getCourseDayPlaceListUrl([stops[0], reelStop(id, 2)])).toBeNull();
  }
});

it('서명된 URL과 마커 순서를 그대로 유지한다', () => {
  const url =
    'https://maps.example.com/map?markers=place_id%3Axyz%7Cplace_id%3Aabc&signature=abc%2B=';
  expect(getCourseMapImageUrl(' ' + url + ' ')).toBe(url);
});

it.each([
  null,
  undefined,
  '',
  ' ',
  'http://example.com',
  'not-a-map',
  'file:///tmp/img',
  'https://',
  'https:// invalid.url',
])(
  '유효한 HTTPS 이미지 URL을 받지 못하면 %p에서 대체 화면으로 전환한다',
  (url) => expect(getCourseMapImageUrl(url)).toBeNull(),
);

it('좌표나 정적 지도가 없어도 한 장소는 Google ID로 검색할 수 있다', () => {
  const stop = reelStop('Ei_test-1', 1);
  stop.place.placeName = '카페 A&B';
  const [link] = getCourseDayMapLinks([stop]);
  const url = new URL(link.url);
  expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    api: '1',
    query: '카페 A&B',
    query_place_id: 'Ei_test-1',
  });
});

it('원본을 변경하지 않고 방문 순서대로 경유지 이름과 ID를 대응시킨다', () => {
  const stops = [3, 2, 1, 4].map((index) => reelStop('ChIJ_' + index, index));
  stops[0].place.placeName = '중간 & 장소';
  const [link] = getCourseDayMapLinks(stops);
  const url = new URL(link.url);
  expect(url.origin + url.pathname).toBe('https://www.google.com/maps/dir/');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    api: '1',
    origin: 'ChIJ_1',
    origin_place_id: 'ChIJ_1',
    destination: 'ChIJ_4',
    destination_place_id: 'ChIJ_4',
    waypoints: 'ChIJ_2|중간 & 장소',
    waypoint_place_ids: 'ChIJ_2|ChIJ_3',
  });
  expect(stops.map((stop) => stop.sequence)).toEqual([3, 2, 1, 4]);
});

it('일차별 경로를 나누기 전에 공항만 제외하고 개별 공항 검색은 유지한다', () => {
  const stops = Array.from({ length: 8 }, (_, i) =>
    reelStop('P' + (i + 1), i + 1),
  );
  stops[0].place.category = 'AIRPORT';
  stops[1].place.placeName = '공항 호텔';
  stops[3].place.category = '공항';
  stops[7].place.category = ' airport ';
  const links = getCourseDayMapLinks(stops);
  expect(links).toHaveLength(1);
  expect(links[0]).toMatchObject({ first: 2, last: 7 });
  const params = new URL(links[0].url).searchParams;
  expect(params.get('origin')).toBe('공항 호텔');
  expect(params.get('waypoint_place_ids')).toBe('P3|P5|P6');
  expect(params.get('destination_place_id')).toBe('P7');
  expect(getCourseDayMapLinks([stops[0]])).toEqual([]);
  expect(getCourseDayMapLinks(stops.slice(0, 2))[0].url).toContain(
    'query_place_id=P2',
  );
  expect(getGoogleMapsUrl([stops[0].place])).toContain('query_place_id=P1');
});

it('모바일 경유지 제한을 넘으면 한 구간의 도착지에서 다음 구간을 시작한다', () => {
  const stops = Array.from({ length: 10 }, (_, i) => reelStop('P' + i, i + 1));
  const links = getCourseDayMapLinks(stops);
  expect(links.map(({ first, last }) => [first, last])).toEqual([
    [1, 5],
    [5, 9],
    [9, 10],
  ]);
  expect(new URL(links[1].url).searchParams.get('origin_place_id')).toBe('P4');
  expect(new URL(links[2].url).searchParams.has('waypoints')).toBe(false);
});

it('오래된 코스의 UUID를 제외하고 경유지 ID가 일부 없으면 이름만 사용한다', () => {
  const stops = [1, 2, 3, 4].map((i) => reelStop('장소' + i, i));
  stops[1].place.placeId = '50b5aac6-a2af-453c-8d77-8e7ae6e266b6';
  const [link] = getCourseDayMapLinks(stops);
  const params = new URL(link.url).searchParams;
  expect(params.get('waypoints')).toBe('장소2|장소3');
  expect(params.has('waypoint_place_ids')).toBe(false);
  expect(getCourseDayMapLinks([])).toEqual([]);
  expect(getCourseDayMapLinks([reelStop('', 1)])).toEqual([]);
});

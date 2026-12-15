/**
 * @file courseServiceMap.test.ts
 * @description 코스 상세와 릴스에 공통으로 사용하는 서버 정적 지도 URL 검증입니다.
 */
import { getCourseMapImageUrl } from '../src/services/courseService';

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

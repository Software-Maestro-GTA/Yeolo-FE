/**
 * @file courseService.ts
 * @description 코스 카드 이미지와 상세·릴스용 정적 지도, 일차별 Google 지도 링크를 제공합니다.
 */
export {
  getCourseDayMapLinks,
  getCourseDayPlaceListUrl,
  getCourseMapImageUrl,
  getGoogleMapsUrl,
  isDayMapStop,
} from '@yeolo/common';

/** Generate a fallback destination image URL for a given country and city. */
export function getDestinationImageUrl(country: string, city: string): string {
  const keyword = (city || country || '여행').trim();
  return `https://loremflickr.com/600/400/${encodeURIComponent(keyword)}`;
}

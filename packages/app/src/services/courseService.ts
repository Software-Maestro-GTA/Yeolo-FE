/**
 * @file courseService.ts
 * @description 코스 카드용 여행지 이미지와 상세·릴스용 정적 지도 URL을 제공합니다.
 */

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

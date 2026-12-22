/**
 * @file sitemap.ts
 * @description 대표 주소가 있는 공개 화면과 추천 코스만 사이트맵에 포함합니다.
 */
import type { MetadataRoute } from 'next';
import { examples } from '@/components/Planner/examples';
import { absoluteUrl } from '@/lib/seo';

/** @returns 콘텐츠 수정일이 확인되지 않은 페이지는 날짜를 생략한 사이트맵 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    '/',
    '/destinations',
    ...examples.map(({ path }) => path),
    '/booking',
    '/about',
    '/terms',
    '/privacy',
    '/data-deletion',
  ].map((path) => ({ url: absoluteUrl(path) }));
}

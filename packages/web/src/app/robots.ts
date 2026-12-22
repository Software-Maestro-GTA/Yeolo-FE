/**
 * @file robots.ts
 * @description 검색 엔진(Google, Naver, SearchGPT, Perplexity 등) 크롤러 수집 정책 설정
 */

import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo';

/** @returns 공개 문서의 수집 규칙과 사이트맵 주소 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/'],
    },
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}

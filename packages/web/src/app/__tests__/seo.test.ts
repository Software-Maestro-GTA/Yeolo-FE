/**
 * @file seo.test.ts
 * @description SEO robots.txt 및 sitemap.xml 생성 로직 검증 테스트
 */

import robots from '@/app/robots';
import sitemap from '@/app/sitemap';

describe('SEO Configuration', () => {
  it('robots() returns proper crawler rules and sitemap reference', () => {
    const robotsConfig = robots();
    expect(robotsConfig.rules).toBeDefined();
    expect(robotsConfig.sitemap).toContain('/sitemap.xml');
  });

  it('sitemap() returns core route entries including home, terms, and privacy', () => {
    const sitemapEntries = sitemap();
    const urls = sitemapEntries.map((entry) => entry.url);

    expect(urls.some((url) => url.endsWith('/'))).toBe(true);
    expect(urls.some((url) => url.endsWith('/terms'))).toBe(true);
    expect(urls.some((url) => url.endsWith('/privacy'))).toBe(true);
  });
});

it('탐색과 추천 일정만 공개 목록에 추가하고 개인 및 임시 경로와 임의 수정일은 제외한다', () => {
  const entries = sitemap();
  const paths = entries.map(({ url }) => new URL(url).pathname);
  expect(paths.sort()).toEqual(
    [
      '/',
      '/about',
      '/booking',
      '/data-deletion',
      '/privacy',
      '/terms',
      '/destinations',
      '/itineraries/jeju-3-days',
      '/itineraries/kyoto-2-days',
      '/itineraries/paris-4-days',
      '/itineraries/bangkok-2-days',
      '/itineraries/barcelona-4-days',
    ].sort(),
  );
  expect(entries.every((entry) => !entry.lastModified)).toBe(true);
});

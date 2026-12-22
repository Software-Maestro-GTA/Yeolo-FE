/**
 * @file page.tsx
 * @description 여로의 여행 코스 만들기 및 저장한 일정 조회 화면입니다.
 */
import { Planner } from '@/components/Planner';
import { Footer } from '@/components/Footer';
import {
  absoluteUrl,
  pageMetadata,
  serializeJsonLd,
  SITE_SUMMARY,
} from '@/lib/seo';

export const metadata = pageMetadata({ path: '/', ...SITE_SUMMARY });

const publisher = { '@id': absoluteUrl('/#organization') };
const site = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      ...publisher,
      name: '여로',
      alternateName: 'Yeolo',
      url: absoluteUrl('/'),
      logo: absoluteUrl('/branding/favicon-rounded.png'),
    },
    {
      '@type': 'WebApplication',
      '@id': absoluteUrl('/#planner'),
      name: '여로',
      alternateName: 'Yeolo',
      url: absoluteUrl('/'),
      applicationCategory: 'TravelApplication',
      description: SITE_SUMMARY.description,
      inLanguage: 'ko-KR',
      publisher,
    },
    {
      '@type': 'WebSite',
      mainEntity: { '@id': absoluteUrl('/#planner') },
      name: '여로',
      alternateName: 'Yeolo',
      url: absoluteUrl('/'),
      publisher,
      inLanguage: 'ko-KR',
    },
  ],
};

/** @returns 맞춤 코스 만들기 화면과 여로의 공개 사이트 정보 */
export default function HomePage() {
  return (
    <>
      <script
        type='application/ld+json'
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(site) }}
      />
      <Planner />
      <Footer />
    </>
  );
}

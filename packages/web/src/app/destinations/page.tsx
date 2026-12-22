/**
 * @file page.tsx
 * @description 로그인 없이 여행지별 주제와 기간, 경비를 살펴보는 추천 코스 목록입니다.
 */
import { Footer } from '@/components/Footer';
import { ExploreHeader } from '@/components/Header/ExploreHeader';
import { ExampleCard } from '@/components/Planner/ExampleCard';
import { TravelArt } from '@/components/Planner/TravelArt';
import { examples } from '@/components/Planner/examples';
import { duration } from '@/components/Planner/trip';
import { absoluteUrl, pageMetadata, serializeJsonLd } from '@/lib/seo';
import '@/components/Planner/planner.css';

export const metadata = pageMetadata({
  path: '/destinations',
  title: '여행지 탐색 · 국내외 추천 여행 코스와 예상 경비 | 여로',
  description:
    '교토, 파리, 제주, 바르셀로나, 방콕 여행을 계획하고 있나요? 여로에서 여행지별 추천 일정과 예상 경비를 비교하고 나만의 코스를 만들어 보세요.',
});

const collection = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: '여행지 탐색',
  url: absoluteUrl('/destinations'),
  itemListElement: examples.map((item, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: item.destinationCity + ' ' + duration(item.totalDays) + ' 여행 코스',
    url: absoluteUrl(item.path),
    image: absoluteUrl(item.coverImageUrl),
  })),
};

/** @returns 모든 추천 코스에 직접 연결되는 여행지 탐색 화면 */
export default function Destinations() {
  return (
    <>
      <ExploreHeader />
      <main id='main-content' tabIndex={-1} className='planner'>
        <script
          type='application/ld+json'
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(collection) }}
        />
        <div className='plan-sky'>
          <div className='site-container plan-hero'>
            <div>
              <h1>여행지 탐색</h1>
              <p>
                여행지별 추천 일정과
                <br className='plan-break' /> 예상 경비를 살펴보세요.
              </p>
            </div>
            <TravelArt />
          </div>
        </div>
        <ul className='site-container relative grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3'>
          {examples.map((item) => (
            <li key={item.courseId}>
              <ExampleCard item={item} explore />
            </li>
          ))}
        </ul>
      </main>
      <Footer />
    </>
  );
}

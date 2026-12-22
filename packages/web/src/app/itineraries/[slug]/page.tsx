/**
 * @file page.tsx
 * @description 공개 예시 5개만 정적으로 생성하고, 화면과 동일한 방문 순서를 검색·공유 정보로 제공합니다.
 */
import { notFound } from 'next/navigation';
import type { CourseDetail } from '@yeolo/common';
import { CourseResult } from '@/components/CourseResult';
import { Footer } from '@/components/Footer';
import { ExploreHeader } from '@/components/Header/ExploreHeader';
import { examples, type Example } from '@/components/Planner/examples';
import { duration } from '@/components/Planner/trip';
import kyoto from '@/components/Planner/examples/kyoto.json';
import paris from '@/components/Planner/examples/paris.json';
import jeju from '@/components/Planner/examples/jeju.json';
import barcelona from '@/components/Planner/examples/barcelona.json';
import bangkok from '@/components/Planner/examples/bangkok.json';
import { absoluteUrl, pageMetadata, serializeJsonLd } from '@/lib/seo';
import '@/components/Planner/planner.css';

const itineraries = {
  kyoto: {
    course: kyoto,
    summary:
      '겐닌지와 야사카의 탑을 둘러보고, 다음 날은 덴류지에서 아라시야마 대나무숲까지 걸어보세요.',
    highlights: ['겐닌지와 야사카의 탑', '덴류지와 대나무숲'],
  },
  paris: {
    course: paris,
    summary:
      '루브르와 오랑주리에서 시작해 보주 광장과 뤽상부르 공원을 거쳐 센강 주변의 미술관을 둘러보는 일정이에요.',
    highlights: [
      '루브르와 튈르리 정원',
      '보주 광장과 마레 지구',
      '생제르맹과 뤽상부르 공원',
      '샹드마르스와 근대미술관',
    ],
  },
  jeju: {
    course: jeju,
    summary:
      '첫날은 제주 탑동에서, 둘째 날은 이중섭미술관과 서귀포매일올레시장에서 보내고 마지막 날은 애월 해안을 따라 걸어보세요.',
    highlights: [
      '사라봉공원과 탑동',
      '이중섭미술관과 올레시장',
      '한담해변과 곽지해수욕장',
    ],
  },
  barcelona: {
    course: barcelona,
    summary:
      '비스베 다리 근처에서 첫 식사를 즐기고 카사 바트요와 구엘 공원을 둘러본 뒤 피카소 미술관과 엘 보른으로 이어지는 코스예요.',
    highlights: [
      '비스베 다리와 골목 맛집',
      '카사 바트요와 카사 밀라',
      '카사 비센스와 구엘 공원',
      '피카소 미술관과 엘 보른',
    ],
  },
  bangkok: {
    course: bangkok,
    summary:
      '첫날에는 수쿰윗에서 공원 산책과 스파를 즐기고, 둘째 날에는 왕궁과 왓 포, 왓 아룬을 차례로 둘러보세요.',
    highlights: ['벤자키티 공원과 스파', '방콕 왕궁과 왓 아룬'],
  },
} satisfies Record<
  Example['courseId'],
  { course: typeof kyoto; summary: string; highlights: string[] }
>;

type Props = { params: Promise<{ slug: string }> };

/** @returns 검색과 공유에 사용할 공개 코스 경로 */
export function generateStaticParams() {
  return examples.map(({ slug }) => ({ slug }));
}

function getExample(slug: string) {
  const item = examples.find((entry) => entry.slug === slug);
  // 등록되지 않은 경로는 메타데이터와 본문 모두 여로의 404 화면으로 처리합니다.
  if (!item) notFound();
  const data = itineraries[item.courseId];
  const city = item.courseId === 'jeju' ? '제주도' : item.destinationCity;
  const title = `${city} ${duration(item.totalDays)} 여행 코스`;
  const description = `${data.summary} 총 예상 경비는 ${item.totalCost.toLocaleString('ko-KR')}원이에요.`;
  return { item, data, title, description };
}

/** @param props 공개 일정 주소 @returns 여행지와 기간, 경비, 대표 사진이 담긴 공유 정보 */
export async function generateMetadata({ params }: Props) {
  const { item, title, description } = getExample((await params).slug);
  return pageMetadata({
    path: item.path,
    title: title + ' 추천 · 일정과 예상 경비 | 여로',
    description,
    image: item.coverImageUrl,
  });
}

/** @param props 공개 일정 주소 @returns 로그인 없이 보는 일차별 일정과 코스 만들기 진입점 */
export default async function ItineraryPage({ params }: Props) {
  const { item, data, title, description } = getExample((await params).slug);
  const { courseId, destinationCity, destinationCountry, coverImageUrl } = item;
  const course: CourseDetail = {
    ...data.course,
    courseId,
    userId: '',
    title,
    destinationCity,
    destinationCountry,
    coverImageUrl,
    recommendationReason: data.summary,
    // 예시에 들어 있는 임시 출발일은 공개 페이지와 예약 조건에 전달하지 않습니다.
    startDate: '',
    itinerary: {
      days: data.course.itinerary.days.map((day) => ({
        ...day,
        date: '',
        mapImageUrl: null,
        memo: data.highlights[day.day - 1],
      })),
    },
  };
  const url = absoluteUrl(item.path);
  const stops = course.itinerary.days.flatMap((day) => day.stops);
  const structured = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TouristTrip',
        url,
        name: title,
        description,
        image: absoluteUrl(coverImageUrl),
        itinerary: {
          '@type': 'ItemList',
          itemListElement: stops.map(({ place }, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            item: { '@type': 'Place', name: place.placeName },
          })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: '여행지 탐색',
            item: absoluteUrl('/destinations'),
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: destinationCity,
            item: url,
          },
        ],
      },
    ],
  };

  return (
    <>
      <ExploreHeader />
      <main id='main-content' tabIndex={-1} className='flex-1'>
        <script
          type='application/ld+json'
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(structured) }}
        />
        <CourseResult course={course} preview />
      </main>
      <Footer />
    </>
  );
}

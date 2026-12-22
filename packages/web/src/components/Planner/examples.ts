/**
 * @file examples.ts
 * @description 추천 카드 정보만 먼저 표시하고 사용자가 고른 공개 코스의 일정만 읽습니다.
 */
import type { CourseDetail } from '@yeolo/common';

const loaders = {
  kyoto: () => import('./examples/kyoto.json'),
  paris: () => import('./examples/paris.json'),
  jeju: () => import('./examples/jeju.json'),
  barcelona: () => import('./examples/barcelona.json'),
  bangkok: () => import('./examples/bangkok.json'),
};

function example(
  courseId: keyof typeof loaders,
  destinationCountry: string,
  destinationCity: string,
  totalDays: number,
  totalCost: number,
) {
  const coverImageUrl = `/images/dest-${courseId}.png`;
  return {
    courseId,
    destinationCountry,
    destinationCity,
    totalDays,
    totalCost,
    coverImageUrl,
    async load(): Promise<CourseDetail> {
      const { default: course } = await loaders[courseId]();
      return {
        ...course,
        courseId,
        userId: '',
        coverImageUrl,
        destinationCountry,
        destinationCity,
        title: course.title.replace(course.destinationCity, destinationCity),
        itinerary: {
          days: course.itinerary.days.map((day) => ({
            ...day,
            mapImageUrl: null,
          })),
        },
      };
    },
  };
}

export const examples = [
  example('kyoto', '일본', '교토', 2, 601_000),
  example('paris', '프랑스', '파리', 4, 3_188_000),
  example('jeju', '대한민국', '제주', 3, 573_000),
  example('barcelona', '스페인', '바르셀로나', 4, 2_722_000),
  example('bangkok', '태국', '방콕', 2, 854_500),
];

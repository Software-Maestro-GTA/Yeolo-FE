/**
 * @file examples.ts
 * @description Yeolo-AI의 complete 이벤트에서 저장한 공개 코스를 계정 없이 표시합니다.
 */
import type { CourseDetail } from '@yeolo/common';
import kyoto from './examples/kyoto.json';
import paris from './examples/paris.json';
import jeju from './examples/jeju.json';
import barcelona from './examples/barcelona.json';
import bangkok from './examples/bangkok.json';

const courses = {
  // 영문으로 요청한 교토도 웹의 여행지 선택 목록과 같은 이름을 사용합니다.
  kyoto: {
    ...kyoto,
    destinationCountry: '일본',
    destinationCity: '교토',
    title: kyoto.title.replace('Kyoto', '교토'),
  },
  paris,
  jeju,
  barcelona,
  bangkok,
};

// AI 응답에 없는 웹 미리보기용 식별자와 이미지 정보만 보완합니다.
export const examples = Object.entries(courses).map(([courseId, course]) => ({
  ...course,
  courseId,
  userId: '',
  coverImageUrl: `/images/dest-${courseId}.png`,
  itinerary: {
    days: course.itinerary.days.map((day) => ({ ...day, mapImageUrl: null })),
  },
})) satisfies CourseDetail[];

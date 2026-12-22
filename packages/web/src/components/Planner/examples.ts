/**
 * @file examples.ts
 * @description 여행지 카드, 사이트맵, 분석에서 함께 쓰는 공개 예시 목록입니다. 상세 일정은 서버에서만 읽습니다.
 */
function example<Id extends string>(
  courseId: Id,
  destinationCountry: string,
  destinationCity: string,
  totalDays: number,
  totalCost: number,
  theme: string,
) {
  const slug = `${courseId}-${totalDays}-days`;
  return {
    courseId,
    destinationCountry,
    destinationCity,
    totalDays,
    totalCost,
    theme,
    slug,
    path: `/itineraries/${slug}`,
    coverImageUrl: `/images/dest-${courseId}.png`,
  };
}

export const examples = [
  example(
    'kyoto',
    '일본',
    '교토',
    2,
    601_000,
    '기온의 옛 거리와 아라시야마 대나무숲',
  ),
  example(
    'paris',
    '프랑스',
    '파리',
    4,
    3_188_000,
    '루브르에서 시작하는 미술관과 정원 산책',
  ),
  example(
    'jeju',
    '대한민국',
    '제주',
    3,
    573_000,
    '서귀포 시장에서 애월 바닷길까지',
  ),
  example(
    'barcelona',
    '스페인',
    '바르셀로나',
    4,
    2_722_000,
    '가우디의 건축과 골목마다 만나는 맛집',
  ),
  example(
    'bangkok',
    '태국',
    '방콕',
    2,
    854_500,
    '수쿰윗의 공원과 왕궁 주변 사원 여행',
  ),
];

export type Example = (typeof examples)[number];

/** @param hash 예전에 공유된 홈 해시 @returns 허용된 추천 코스 또는 undefined */
export function legacyExample(hash: string) {
  return examples.find((item) => hash === '#example/' + item.courseId);
}

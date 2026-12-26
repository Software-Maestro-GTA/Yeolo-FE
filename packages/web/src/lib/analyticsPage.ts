/**
 * @file analyticsPage.ts
 * @description URL의 초대 토큰·일정·코스 ID와 동적 문서 제목을 제외하고 GA4용 화면 정보를 만듭니다.
 */
import { examples, legacyExample } from '@/components/Planner/examples';

const titles: Record<string, string> = {
  '/': '여행 코스 만들기',
  '/destinations': '여행지 탐색',
  ...Object.fromEntries(
    examples.map((item) => [item.path, `${item.destinationCity} 추천 코스`]),
  ),
  '/course': '코스 상세',
  '/example': '추천 코스',
  '/my-courses': '내 코스',
  '/taste': '내 취향',
  '/booking': '여행 예약',
  '/about': '여로 소개',
  '/download': '앱 다운로드',
  '/terms': '서비스 이용약관',
  '/privacy': '개인정보처리방침',
  '/data-deletion': '사용자 데이터 삭제',
  '/invite': '공유 코스 초대',
  '/other': '기타',
};

function pagePath(): string {
  const { pathname, hash } = window.location;
  if (pathname === '/') {
    if (hash.startsWith('#course/')) return '/course';
    // 예전 공유 링크에서 새 공개 주소로 이동할 때도 화면 조회는 한 번만 집계합니다.
    if (hash.startsWith('#example/'))
      return legacyExample(hash)?.path ?? '/example';
    if (hash === '#my-courses') return '/my-courses';
  }
  if (pathname.startsWith('/courses/')) return '/course';
  if (pathname.startsWith('/invite/')) return '/invite';
  return Object.hasOwn(titles, pathname) ? pathname : '/other';
}

function referringSite() {
  try {
    const url = new URL(document.referrer);
    return ['https:', 'http:'].includes(url.protocol) ? url.origin + '/' : '';
  } catch {
    return '';
  }
}

export interface AnalyticsPage {
  page_location: string;
  page_title: string;
  page_referrer: string;
}

/** 첫 유입의 캠페인 태그만 남기고 내부 이동에서는 직전 화면의 대표 경로만 사용합니다. */
export function readAnalyticsPage(previous?: AnalyticsPage): AnalyticsPage {
  const path = pagePath();
  const url = new URL(path, window.location.origin);
  if (!previous) {
    const params = new URLSearchParams(window.location.search);
    for (const key of [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_id',
      'utm_content',
    ]) {
      const value = params.get(key);
      if (
        value &&
        /^[\p{L}\p{N} ._-]{1,64}$/u.test(value) &&
        !/\d{8,}/.test(value)
      )
        url.searchParams.set(key, value);
    }
  }
  return {
    page_location: url.href,
    page_title: titles[path],
    page_referrer: previous
      ? previous.page_location.split('?')[0]
      : referringSite(),
  };
}

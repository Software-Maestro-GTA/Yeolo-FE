/**
 * @file metadata.test.tsx
 * @description 검색 대표 주소, 공유 카드, 공개 화면의 서비스 구조화 데이터를 검증합니다.
 */
import { render } from '@testing-library/react';
import HomePage, { metadata as home } from '@/app/page';
import AboutPage, { metadata as about } from '@/app/about/page';
import { metadata as booking } from '@/app/booking/page';
import { metadata as library } from '@/app/my-courses/page';
import CoursePage, { metadata as course } from '@/app/courses/[courseId]/page';
import { metadata as terms } from '@/app/terms/page';
import { metadata as privacy } from '@/app/privacy/page';
import { metadata as deletion } from '@/app/data-deletion/page';
import { serializeJsonLd } from '@/lib/seo';

jest.mock('next/navigation', () => ({
  ...jest.requireActual('next/navigation'),
  useRouter: jest.fn(),
}));

it.each([library, course])(
  '개인 코스는 검색과 공개 대표 주소에서 제외한다',
  (page) => {
    expect(page.robots).toMatchObject({ index: false });
    expect(page.alternates?.canonical).toBeUndefined();
  },
);

it('코스 UUID 형식이 아닌 주소는 상세 조회 전에 거절한다', async () => {
  await expect(
    CoursePage({ params: Promise.resolve({ courseId: 'wrong-id' }) }),
  ).rejects.toThrow(/404/);
});

const origin = new URL(
  process.env.NEXT_PUBLIC_SITE_URL || 'https://www.yeolo.app',
).origin;

it('구조화 데이터에 태그가 들어와도 스크립트가 끝나지 않고 원문이 보존된다', () => {
  const data = { name: '제주 </script><b>여행</b>' };
  const json = serializeJsonLd(data);
  expect(json).not.toContain('<');
  expect(JSON.parse(json)).toEqual(data);
});

it.each([
  ['/', home],
  ['/about', about],
  ['/booking', booking],
  ['/terms', terms],
  ['/privacy', privacy],
  ['/data-deletion', deletion],
] as const)(
  '%s 대표 주소와 공유 카드가 해당 페이지의 내용을 나타낸다',
  (path, page) => {
    const url = origin + path;
    expect(page?.alternates?.canonical).toBe(url);
    expect(page.title).toEqual(expect.stringContaining('여로'));
    expect(page.description).toBeTruthy();
    const preview = {
      title: page.title,
      description: page.description,
      images: expect.arrayContaining([
        expect.objectContaining({
          url: origin + '/branding/og-image.png',
        }),
      ]),
    };
    expect(page.openGraph).toMatchObject({ ...preview, url });
    expect(page.twitter).toMatchObject({
      ...preview,
      card: 'summary_large_image',
    });
  },
);

function readJsonLd(container: HTMLElement) {
  const script = container.querySelector('script[type="application/ld+json"]');
  expect(script).toBeInTheDocument();
  return JSON.parse(script!.textContent!);
}

it('홈에서 여로와 웹사이트의 발행 주체를 연결한다', () => {
  const { container } = render(<HomePage />);
  const data = readJsonLd(container);
  const publisher = { '@id': origin + '/#organization' };
  expect(data['@graph']).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        '@type': 'Organization',
        ...publisher,
        name: '여로',
        url: origin + '/',
      }),
      expect.objectContaining({
        '@type': 'WebApplication',
        url: origin + '/',
        description: home.description,
        publisher,
      }),
      expect.objectContaining({
        '@type': 'WebSite',
        name: '여로',
        url: origin + '/',
        publisher,
      }),
    ]),
  );
});

it('소개 페이지에 표시되는 앱 설치 링크를 모바일 앱 정보로 제공한다', () => {
  const { container, getAllByRole } = render(<AboutPage />);
  const app = readJsonLd(container);
  expect(app['@type']).toBe('MobileApplication');
  for (const store of ['App Store', 'Google Play']) {
    const link = getAllByRole('link', { name: store + '에서 다운로드' })[0];
    expect(app.downloadUrl).toContain(link.getAttribute('href'));
  }
});

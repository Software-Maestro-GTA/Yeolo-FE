/**
 * @file page.test.tsx
 * @description UI v3 홈페이지의 주요 콘텐츠·공통 브랜드 및 본문 접근성 통합 검증
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import HomePage from '@/app/page';
import AboutPage from '@/app/about/page';
import Destinations from '@/app/destinations/page';
import Itinerary, {
  generateMetadata,
  generateStaticParams,
} from '@/app/itineraries/[slug]/page';

const mockRouter = { replace: jest.fn() };
jest.mock('next/navigation', () => ({
  ...jest.requireActual('next/navigation'),
  useRouter: () => mockRouter,
}));

afterEach(() => {
  mockRouter.replace.mockClear();
  history.replaceState(null, '', '/');
});

const routes = [
  ['교토', 'kyoto-2-days'],
  ['파리', 'paris-4-days'],
  ['제주', 'jeju-3-days'],
  ['바르셀로나', 'barcelona-4-days'],
  ['방콕', 'bangkok-2-days'],
];

it('첫 화면에서 로그인 전에도 여행 조건을 고르고 추천 코스를 살펴본다', async () => {
  render(<HomePage />);
  expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    '어디로 떠나볼까요?',
  );
  expect(
    screen.getByRole('button', { name: '여행 코스 만들기' }),
  ).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: '도쿄' }));
  expect(
    screen.getByRole('button', { name: /여행지.*일본.*도쿄/ }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: '추천 여행 코스' }),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole('link', { name: /교토.*코스 보기/ }),
  ).toBeInTheDocument();
});

it('홈에서 예약 종류를 바로 고르고 선택한 여행지를 예약 화면으로 전달한다', () => {
  render(<HomePage />);
  const kinds = [
    ['항공권 예약', 'flight'],
    ['호텔 예약', 'hotel'],
    ['투어·티켓 예약', 'ticket'],
  ];
  for (const [name, type] of kinds) {
    expect(screen.getByRole('link', { name })).toHaveAttribute(
      'href',
      '/booking?type=' + type + '&source=home',
    );
  }
  fireEvent.click(screen.getByRole('button', { name: '도쿄' }));
  for (const [name, type] of kinds) {
    const link = screen.getByRole('link', { name });
    const url = new URL(link.getAttribute('href')!, window.location.origin);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      type,
      source: 'home',
      country: '일본',
      city: '도쿄',
    });
  }
});

it('여행지 탐색 카드와 정적 페이지 목록은 동일한 공개 코스로 연결된다', () => {
  const { container } = render(<Destinations />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    '여행지 탐색',
  );
  const urls = routes.map(([, slug]) => '/itineraries/' + slug);
  expect(generateStaticParams()).toEqual(routes.map(([, slug]) => ({ slug })));
  const cards = screen.getAllByRole('link', { name: /코스 보기$/ });
  expect(cards.map((card) => card.getAttribute('href'))).toEqual(urls);
  const list = JSON.parse(
    container.querySelector('script[type="application/ld+json"]')!.textContent!,
  );
  expect(list['@type']).toBe('ItemList');
  expect(
    list.itemListElement.map(
      ({ url }: { url: string }) => new URL(url).pathname,
    ),
  ).toEqual(urls);
});

const courseId = 'fa108156-0cf9-41d9-bef9-594aa13a3bda';

it.each([
  ['/#example/jeju', '/itineraries/jeju-3-days'],
  ['/#my-courses', '/my-courses'],
  ['/#course/' + courseId, '/courses/' + courseId],
  [
    '/?utm_source=mail#course/' + courseId,
    '/courses/' + courseId + '?utm_source=mail',
  ],
])('기존 주소 %s로 들어오면 방문 기록을 새 경로로 대체한다', (url, path) => {
  history.replaceState(null, '', url);
  render(<HomePage />);
  expect(mockRouter.replace.mock.calls).toEqual([[path]]);
});

it('홈에서 해시만 변경한 경우에도 이전 코스 주소를 처리하고 본문 앵커는 유지한다', () => {
  render(<HomePage />);
  for (const hash of ['#main-content', '#course/../../about', '#my-courses']) {
    history.replaceState(null, '', '/' + hash);
    fireEvent(window, new Event('hashchange'));
  }
  expect(mockRouter.replace.mock.calls).toEqual([['/my-courses']]);
});

it('등록되지 않은 일정으로 임의의 코스를 공개하지 않는다', async () => {
  const props = { params: Promise.resolve({ slug: 'private-id' }) };
  await expect(Itinerary(props)).rejects.toThrow(/404/);
  await expect(generateMetadata(props)).rejects.toThrow(/404/);
});

it.each(routes)(
  '%s 추천 코스에서 생성된 경비와 일차별 추천 이유, 지도 링크를 확인하고 여행지를 적용한다',
  async (city, slug) => {
    const home = render(<HomePage />);
    const card = await screen.findByRole('link', {
      name: new RegExp('^' + city + ' .* 코스 보기$'),
    });
    const path = '/itineraries/' + slug;
    expect(card).toHaveAttribute('href', path);
    const summary = card.textContent;
    home.unmount();
    const props = { params: Promise.resolve({ slug }) };
    const metadata = await generateMetadata(props);
    expect(metadata.title).toContain(city);
    expect(metadata.alternates?.canonical).toEqual(
      expect.stringMatching(new RegExp(path + '$')),
    );
    expect(metadata.openGraph?.url).toBe(metadata.alternates?.canonical);
    const detail = render(await Itinerary(props));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(city);
    expect(await screen.findByText('총 예상 경비')).toBeInTheDocument();
    const total = screen.getByText(/^₩[1-9][\d,]*$/, { selector: 'strong' });
    expect(total).toBeVisible();
    expect(summary).toContain(total.textContent);
    expect(screen.queryByRole('button', { name: /공유/ })).toBeNull();
    const days = screen.getAllByRole('button', { name: /^Day / });
    expect(days.length).toBeGreaterThan(1);
    expect(summary).toContain(`${days.length - 1}박 ${days.length}일`);
    const dailyTotal = days.reduce((sum, day) => {
      const amount = day.textContent?.match(/₩([\d,]+)$/);
      expect(amount).toBeTruthy();
      return sum + Number(amount![1].replaceAll(',', ''));
    }, 0);
    expect(total).toHaveTextContent('₩' + dailyTotal.toLocaleString('ko-KR'));
    expect(detail.container.textContent).not.toContain('2027-03-15');
    const script = detail.container.querySelector(
      'script[type="application/ld+json"]',
    )!;
    const [trip, breadcrumbs] = JSON.parse(script.textContent!)['@graph'];
    expect(trip).toMatchObject({
      '@type': 'TouristTrip',
      url: metadata.alternates?.canonical,
    });
    expect(trip.offers).toBeUndefined();
    expect(breadcrumbs['@type']).toBe('BreadcrumbList');
    const places = detail.container.querySelectorAll('main ol li h3');
    expect(places.length).toBeGreaterThan(days.length);
    expect(
      trip.itinerary.itemListElement.map(
        ({ item }: { item: { name: string } }) => item.name,
      ),
    ).toEqual(Array.from(places, (place) => place.textContent));
    for (const [index, day] of days.entries()) {
      fireEvent.click(day);
      expect(day).toHaveAttribute('aria-pressed', 'true');
      const panel = within(
        document.getElementById(day.getAttribute('aria-controls')!)!,
      );
      expect(panel.getAllByAltText('추천 이유')[0]).toBeVisible();
      expect(panel.getAllByAltText('여행 팁')[0]).toBeVisible();
      const [map] = panel.getAllByRole('link', { name: /지도에서 보기$/ });
      expect(map.getAttribute('href')).toMatch(/query_place_id=.+/);
      expect(
        screen.getByRole('link', {
          name: `Google 지도에서 ${index + 1}일차 방문지 보기`,
        }),
      ).toBeVisible();
    }
    const create = screen.getByRole('link', {
      name: '이 여행지로 코스 만들기',
    });
    const href = create.getAttribute('href')!;
    expect(href).toBe('/?destination=' + slug.split('-')[0]);
    history.pushState(null, '', href);
    detail.unmount();
    render(<HomePage />);
    expect(
      screen.getByRole('button', { name: new RegExp('여행지.*' + city) }),
    ).toBeVisible();
  },
);

it('introduces the app and web planner at /about with an accessible main landmark', () => {
  render(<AboutPage />);
  for (const logo of screen.getAllByAltText('여로 (Yeolo)')) {
    expect(logo).toHaveAttribute('src', '/branding/yeolo-logo.svg');
  }
  expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  for (const name of [
    /내 안의 여행 취향/,
    /내가 좋아할 여행/,
    /이렇게 쉬워져요/,
    /여행 코스 미리보기/,
    /자주 묻는 질문/,
    /조금 더 나답게/,
  ]) {
    expect(screen.getByRole('heading', { name })).toBeInTheDocument();
  }
  expect(screen.getByText(/2026 여로 \(Yeolo\) Inc\./)).toBeInTheDocument();
});

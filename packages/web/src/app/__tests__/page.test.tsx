/**
 * @file page.test.tsx
 * @description UI v3 홈페이지의 주요 콘텐츠·공통 브랜드 및 본문 접근성 통합 검증
 */
import { fireEvent, render, screen } from '@testing-library/react';
import HomePage from '@/app/page';
import AboutPage from '@/app/about/page';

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
    await screen.findByRole('button', { name: /교토.*코스 보기/ }),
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

it.each(['교토', '파리', '제주', '바르셀로나', '방콕'])(
  '%s 추천 코스에서 생성된 경비와 일차별 추천 이유, 지도 링크를 확인하고 여행지를 적용한다',
  async (city) => {
    const scroll = jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
    try {
      render(<HomePage />);
      const card = await screen.findByRole('button', {
        name: new RegExp('^' + city + ' .* 코스 보기$'),
      });
      const summary = card.textContent;
      fireEvent.click(card);
      expect(await screen.findByText('총 예상 경비')).toBeInTheDocument();
      const total = screen.getByText(/^₩[1-9][\d,]*$/, { selector: 'strong' });
      expect(total).toBeVisible();
      expect(summary).toContain(total.textContent);
      expect(screen.queryByRole('button', { name: /공유/ })).toBeNull();
      const days = screen.getAllByRole('button', { name: /^Day / });
      expect(days.length).toBeGreaterThan(1);
      expect(summary).toContain(`${days.length - 1}박 ${days.length}일`);
      for (const day of days) {
        fireEvent.click(day);
        expect(day).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getAllByAltText('추천 이유')[0]).toBeVisible();
        expect(screen.getAllByAltText('여행 팁')[0]).toBeVisible();
        const [map] = screen.getAllByRole('link', { name: /지도에서 보기$/ });
        expect(map.getAttribute('href')).toMatch(/query_place_id=.+/);
      }
      fireEvent.click(
        screen.getByRole('button', { name: '이 여행지로 코스 만들기' }),
      );
      expect(
        screen.getByRole('button', { name: new RegExp('여행지.*' + city) }),
      ).toBeVisible();
    } finally {
      scroll.mockRestore();
      history.replaceState(null, '', '/');
    }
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

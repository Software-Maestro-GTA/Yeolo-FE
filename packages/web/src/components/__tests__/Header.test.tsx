/**
 * @file Header.test.tsx
 * @description Header 컴포넌트 렌더링 및 인터랙션 테스트
 */

import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Header } from '@/components/Header';

describe('Header Component', () => {
  it('계정 확인 중, 실패, 비회원과 회원 상태를 각각 구분한다', () => {
    const onAccount = jest.fn();
    const ui = render(<Header onAccount={onAccount} />);
    expect(
      screen.getByRole('status', { name: '로그인 확인 중' }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: '로그인' })).toBeNull();
    ui.rerender(<Header onAccount={onAccount} sessionFailed />);
    fireEvent.click(screen.getByRole('button', { name: '계정 확인' }));
    expect(onAccount).toHaveBeenCalledTimes(1);
    ui.rerender(<Header onAccount={onAccount} signedIn={false} />);
    expect(screen.getByRole('button', { name: '로그인' })).toBeVisible();
    ui.rerender(<Header onAccount={onAccount} signedIn />);
    expect(screen.getByRole('button', { name: '내 계정' })).toBeVisible();
  });

  it('renders brand logo and title correctly', () => {
    render(<Header />);
    expect(screen.getByRole('link', { name: '여로 홈페이지' })).toHaveAttribute(
      'href',
      '/',
    );
    expect(screen.getByAltText('여로 (Yeolo)')).toHaveAttribute(
      'src',
      '/branding/yeolo-logo.svg',
    );
  });

  it('renders navigation links', () => {
    render(<Header />);
    expect(screen.getByText('코스 만들기')).toHaveAttribute('href', '/');
    expect(screen.getByText('내 코스')).toHaveAttribute('href', '/#my-courses');
    expect(screen.getByText('여행 예약')).toHaveAttribute('href', '/booking');
    expect(screen.getByText('여로 소개')).toHaveAttribute('href', '/about');
  });

  it('데스크톱과 모바일 메뉴에서 여행지 탐색을 제외하고 내 코스를 현재 메뉴로 표시한다', () => {
    render(<Header active='library' />);
    fireEvent.click(screen.getByRole('button', { name: '메뉴 열기/닫기' }));
    for (const name of ['주요 메뉴', '모바일 메뉴']) {
      const nav = within(screen.getByRole('navigation', { name }));
      const links = nav.getAllByRole('link');
      expect(links.map((link) => link.textContent)).toEqual([
        '코스 만들기',
        '내 코스',
        '내 취향',
        '여행 예약',
        '여로 소개',
      ]);
      expect(nav.getByRole('link', { current: 'page' })).toHaveAttribute(
        'href',
        '/#my-courses',
      );
    }
  });

  it('기본 메뉴와 모바일 메뉴 모두에서 내 취향으로 이동할 수 있다', () => {
    render(<Header />);
    fireEvent.click(screen.getByRole('button', { name: '메뉴 열기/닫기' }));
    for (const name of ['주요 메뉴', '모바일 메뉴']) {
      const nav = within(screen.getByRole('navigation', { name }));
      expect(nav.getByRole('link', { name: '내 취향' })).toHaveAttribute(
        'href',
        '/taste',
      );
    }
  });

  it('provides one device-aware download link without opening the menu', () => {
    render(<Header />);
    const header = within(screen.getByRole('banner'));
    expect(header.getByRole('link', { name: '앱 다운로드' })).toHaveAttribute(
      'href',
      '/download',
    );
    expect(
      header.queryByRole('link', { name: /App Store/ }),
    ).not.toBeInTheDocument();
    expect(
      header.queryByRole('link', { name: /Google Play/ }),
    ).not.toBeInTheDocument();
  });

  it('closes the expanded mobile menu on Escape and restores focus', () => {
    render(<Header />);
    const toggle = screen.getByRole('button', { name: '메뉴 열기/닫기' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
  });

  it('toggles mobile menu when hamburger button is clicked', () => {
    render(<Header />);
    const toggleButton = screen.getByLabelText('메뉴 열기/닫기');
    expect(toggleButton).toBeInTheDocument();

    // Click to open
    fireEvent.click(toggleButton);
    const mobileLinks = screen.getAllByText('코스 만들기');
    expect(mobileLinks.length).toBe(2); // 1 desktop + 1 mobile dropdown

    // Click again to close
    fireEvent.click(toggleButton);
    expect(screen.getAllByText('코스 만들기').length).toBe(1);
  });
});

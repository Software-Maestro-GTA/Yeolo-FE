/**
 * @file Header.tsx
 * @description 기기별 다운로드 경로와 키보드로 이용할 수 있는 공통 탐색 메뉴를 제공합니다.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { MenuIcon, CloseIcon } from '@/components/Icons';
import { useSessionPreview } from '@/components/Planner/SessionProvider';

export interface HeaderProps {
  className?: string;
  active?: 'home' | 'destinations' | 'library' | 'taste' | 'about' | 'booking';
  onAccount?: () => void;
  signedIn?: boolean;
  sessionFailed?: boolean;
  accountPending?: boolean;
  onHome?: () => void;
  onLibrary?: () => void;
  onExplore?: () => void;
}

// 라우트 준비 중에도 이전 화면에서 이미 확인한 계정 표시를 유지합니다.
function AccountPreview() {
  const signedIn = useSessionPreview();
  return signedIn === undefined ? (
    <span
      role='status'
      aria-label='로그인 확인 중'
      className='header-account header-account-pending motion-safe:animate-pulse'
    />
  ) : (
    <span className='header-account'>{signedIn ? '내 계정' : '로그인'}</span>
  );
}

/**
 * @param props 현재 메뉴, 로그인 상태와 계정 및 코스 화면 전환 동작
 * @returns 데스크톱과 모바일에서 같은 메뉴를 제공하는 헤더
 */
export function Header({
  className = '',
  active,
  onAccount,
  signedIn,
  sessionFailed,
  accountPending,
  onHome,
  onLibrary,
  onExplore,
}: HeaderProps) {
  const menuItems = [
    {
      label: '코스 만들기',
      href: '/',
      current: active === 'home',
      action: onHome,
    },
    {
      label: '여행지 탐색',
      href: '/destinations',
      current: active === 'destinations',
    },
    {
      label: '내 코스',
      href: '/#my-courses',
      current: active === 'library',
      action: onLibrary,
    },
    { label: '내 취향', href: '/taste', current: active === 'taste' },
    { label: '여행 예약', href: '/booking', current: active === 'booking' },
    { label: '여로 소개', href: '/about', current: active === 'about' },
  ];
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMobileMenuOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [isMobileMenuOpen]);

  // 안내 문서와 초대장에서는 다른 메뉴의 화면을 미리 내려받지 않습니다.
  const prefetch = active ? null : false;
  const links = menuItems.map(({ label, href, current, action }) => (
    <Link
      key={href}
      href={href}
      // 검색 조건을 포함하지 않는 공용 예약 진입점만 전체 경로를 미리 읽습니다.
      prefetch={active && href === '/booking' && !current ? true : prefetch}
      aria-current={current ? 'page' : undefined}
      onNavigate={(event) => {
        setIsMobileMenuOpen(false);
        if (href === '/destinations') onExplore?.();
        if (action) {
          event.preventDefault();
          action();
        }
      }}>
      {label}
    </Link>
  ));
  return (
    <header className={`site-header ${className}`}>
      <div className='site-container header-inner'>
        <Link
          href='/'
          prefetch={prefetch}
          aria-label='여로 홈페이지'
          className='brand-link'
          onNavigate={(event) => {
            setIsMobileMenuOpen(false);
            if (onHome) {
              event.preventDefault();
              onHome();
            }
          }}>
          <Image
            src='/branding/yeolo-logo.svg'
            alt='여로 (Yeolo)'
            width={588}
            height={188}
            className='brand-logo'
            priority
          />
        </Link>
        <nav aria-label='주요 메뉴' className='desktop-nav'>
          {links}
        </nav>
        <div className='header-actions'>
          <Link
            href='/download'
            className='header-download'
            prefetch={prefetch}>
            <svg
              viewBox='0 0 24 24'
              width='18'
              height='18'
              fill='none'
              stroke='currentColor'
              strokeWidth='1.8'
              aria-hidden='true'>
              <rect x='5.5' y='2' width='13' height='20' rx='3' />
              <path strokeLinecap='round' d='M11 18.5h2' />
            </svg>
            앱 다운로드
          </Link>
          {accountPending ||
          (onAccount && signedIn === undefined && !sessionFailed) ? (
            <AccountPreview />
          ) : (
            onAccount && (
              <button
                type='button'
                className='header-account'
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  onAccount();
                }}>
                <svg
                  viewBox='0 0 24 24'
                  width='18'
                  height='18'
                  fill='none'
                  stroke='currentColor'
                  strokeWidth='1.8'
                  aria-hidden='true'>
                  <circle cx='12' cy='7.5' r='4' />
                  <path
                    strokeLinecap='round'
                    d='M4.5 21v-2a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v2'
                  />
                </svg>
                {sessionFailed ? '계정 확인' : signedIn ? '내 계정' : '로그인'}
              </button>
            )
          )}
          <button
            ref={toggleRef}
            type='button'
            className='menu-toggle'
            aria-label='메뉴 열기/닫기'
            aria-expanded={isMobileMenuOpen}
            aria-controls='mobile-menu'
            onClick={() => setIsMobileMenuOpen((open) => !open)}>
            {isMobileMenuOpen ? (
              <CloseIcon size={22} aria-hidden='true' />
            ) : (
              <MenuIcon size={22} aria-hidden='true' />
            )}
          </button>
        </div>
      </div>
      {isMobileMenuOpen && (
        <nav id='mobile-menu' aria-label='모바일 메뉴' className='mobile-nav'>
          {links}
        </nav>
      )}
    </header>
  );
}

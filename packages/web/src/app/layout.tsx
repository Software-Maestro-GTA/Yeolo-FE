/**
 * @file layout.tsx
 * @description Yeolo 웹 루트 레이아웃 컴포넌트
 */

import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { absoluteUrl, shareMetadata, SITE_SUMMARY } from '@/lib/seo';
import { AnalyticsTracker } from '@/components/Analytics/AnalyticsTracker';
import { AnalyticsConsent } from '@/components/Analytics/AnalyticsConsent';
import { SessionProvider } from '@/components/Planner/SessionProvider';
import '@/styles/globals.css';

const pretendard = localFont({
  src: [
    { path: '../fonts/Pretendard-Regular.otf', weight: '400', style: 'normal' },
    { path: '../fonts/Pretendard-Medium.otf', weight: '500', style: 'normal' },
    {
      path: '../fonts/Pretendard-SemiBold.otf',
      weight: '600',
      style: 'normal',
    },
    { path: '../fonts/Pretendard-Bold.otf', weight: '700', style: 'normal' },
  ],
  variable: '--font-pretendard',
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(absoluteUrl('/')),
  ...shareMetadata(SITE_SUMMARY),
  keywords: [
    '여로',
    'Yeolo',
    '여행 코스 추천',
    'AI 여행',
    '초개인화 여행',
    '여행 일정',
  ],
  icons: {
    icon: {
      url: '/branding/favicon-rounded.png',
      type: 'image/png',
      sizes: '512x512',
    },
    apple: {
      url: '/branding/apple-touch-icon.png',
      type: 'image/png',
      sizes: '180x180',
    },
  },
  verification: {
    other: {
      'naver-site-verification': 'ca292c86b14febd51d46b46cb73272f3beafddab',
    },
  },
};

/** @param children 현재 페이지 @returns 공통 세션과 접근성 탐색을 포함한 문서 */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang='ko'
      data-scroll-behavior='smooth'
      className={`${pretendard.variable} h-full antialiased`}>
      <body className='min-h-full flex flex-col'>
        <a className='skip-link' href='#main-content'>
          본문으로 바로가기
        </a>
        <SessionProvider>{children}</SessionProvider>
        <AnalyticsTracker />
        <AnalyticsConsent />
      </body>
    </html>
  );
}

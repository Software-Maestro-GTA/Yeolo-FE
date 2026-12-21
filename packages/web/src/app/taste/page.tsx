/**
 * @file page.tsx
 * @description 본인 여행 취향과 사진 분석을 위한 앱 다운로드 안내 페이지입니다.
 */
import type { Metadata } from 'next';
import { Footer } from '@/components/Footer';
import { Taste } from '@/components/Taste';

export const metadata: Metadata = {
  title: '내 취향 | 여로',
  description:
    '여로 앱에서 여행 사진으로 분석한 내 취향과 추천 여행지를 확인하세요.',
  robots: { index: false },
};

/** @returns 세션을 확인한 뒤 개인 취향을 표시하는 웹 페이지 */
export default function TastePage() {
  return (
    <>
      <Taste />
      <Footer />
    </>
  );
}

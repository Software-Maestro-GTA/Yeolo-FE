/**
 * @file page.tsx
 * @description 현재 계정에 저장된 코스 목록을 여는 페이지입니다.
 */
import type { Metadata } from 'next';
import { Footer } from '@/components/Footer';
import { Planner } from '@/components/Planner';

export const metadata: Metadata = {
  title: '내 코스 | 여로',
  robots: { index: false, follow: false },
};

/** @returns 로그인한 사용자의 코스 목록 또는 로그인 안내 */
export default function MyCoursesPage() {
  return (
    <>
      <Planner library />
      <Footer />
    </>
  );
}

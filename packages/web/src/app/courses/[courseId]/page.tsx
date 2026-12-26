/**
 * @file page.tsx
 * @description 로그인한 사용자가 접근할 수 있는 개인 코스 상세 페이지입니다.
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Footer } from '@/components/Footer';
import { Planner } from '@/components/Planner';
import { isCourseId } from '@/components/Planner/trip';

export const metadata: Metadata = {
  title: '여행 코스 상세 | 여로',
  robots: { index: false, follow: false },
};

/** @param params 코스 UUID를 담은 경로 매개변수 @returns 개인 일정 또는 로그인 안내 */
export default async function CoursePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  if (!isCourseId(courseId)) notFound();
  return (
    <>
      <Planner courseId={courseId} />
      <Footer />
    </>
  );
}

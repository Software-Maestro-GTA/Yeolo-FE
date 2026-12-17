/**
 * @file page.tsx
 * @description 여로의 여행 코스 만들기 및 저장한 일정 조회 화면입니다.
 */
import { Planner } from '@/components/Planner';
import { Footer } from '@/components/Footer';

export default function HomePage() {
  return (
    <>
      <Planner />
      <Footer />
    </>
  );
}

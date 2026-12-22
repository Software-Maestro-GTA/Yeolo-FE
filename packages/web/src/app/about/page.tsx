/**
 * @file page.tsx
 * @description 여로 앱 기능과 다운로드 방법을 소개합니다.
 */

import type { Metadata } from 'next';
import { Header } from '@/components/Header';
import { HeroSection } from '@/components/HeroSection';
import { FeaturesSection } from '@/components/FeaturesSection';
import { HowItWorksSection } from '@/components/HowItWorksSection';
import { DestinationsSection } from '@/components/DestinationsSection';
import { CTASection } from '@/components/CTASection';
import { Footer } from '@/components/Footer';
import './about.css';

export const metadata: Metadata = {
  title: '여로 소개 | 내 취향에 맞는 여행 코스',
  description:
    '사진과 MBTI로 여행 취향을 알아보고 맞춤 코스를 만들어 보세요. 앱과 웹에서 여행 일정을 확인하고 친구와 공유할 수 있어요.',
};

export default function AboutPage() {
  return (
    <div className='min-h-screen flex flex-col'>
      <Header active='about' />
      <main id='main-content' tabIndex={-1} className='about-page flex-1'>
        <HeroSection />
        <FeaturesSection />
        <HowItWorksSection />
        <DestinationsSection />
        <CTASection />
      </main>
      <Footer />
    </div>
  );
}

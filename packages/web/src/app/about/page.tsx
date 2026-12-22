/**
 * @file page.tsx
 * @description 여로 앱 기능과 다운로드 방법을 소개합니다.
 */

import { absoluteUrl, pageMetadata, serializeJsonLd } from '@/lib/seo';
import { APP_STORE_URL, PLAY_STORE_URL } from '@/lib/download';
import { Header } from '@/components/Header';
import { HeroSection } from '@/components/HeroSection';
import { FeaturesSection } from '@/components/FeaturesSection';
import { HowItWorksSection } from '@/components/HowItWorksSection';
import { DestinationsSection } from '@/components/DestinationsSection';
import { CTASection } from '@/components/CTASection';
import { Footer } from '@/components/Footer';
import './about.css';

export const metadata = pageMetadata({
  path: '/about',
  title: '여로 소개 | 내 취향에 맞는 여행 코스',
  description:
    '사진과 MBTI로 여행 취향을 알아보고 맞춤 코스를 만들어 보세요. 앱과 웹에서 여행 일정을 확인하고 친구와 공유할 수 있어요.',
});

const application = {
  '@context': 'https://schema.org',
  '@type': 'MobileApplication',
  name: '여로',
  alternateName: 'Yeolo',
  url: absoluteUrl('/about'),
  description: metadata.description,
  applicationCategory: 'TravelApplication',
  operatingSystem: ['iOS', 'Android'],
  downloadUrl: [APP_STORE_URL, PLAY_STORE_URL],
  publisher: { '@id': absoluteUrl('/#organization') },
};

/** @returns 앱 소개 화면과 설치 가능한 모바일 앱의 공개 정보 */
export default function AboutPage() {
  return (
    <div className='min-h-screen flex flex-col'>
      <script
        type='application/ld+json'
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(application) }}
      />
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

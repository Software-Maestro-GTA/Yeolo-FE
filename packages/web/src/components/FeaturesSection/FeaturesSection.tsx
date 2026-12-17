/**
 * @file FeaturesSection.tsx
 * @description 여행을 준비하고 기록하는 여로의 주요 기능을 소개합니다.
 */
import { CameraIcon, CalendarCheckIcon, PlayIcon } from '@/components/Icons';

const features = [
  {
    icon: CameraIcon,
    name: '나의 여행 취향',
    detail: '사진이나 MBTI로 찾는 여행 스타일',
  },
  {
    icon: CalendarCheckIcon,
    name: '여행지를 하나의 코스로',
    detail: '일차별 일정과 예상 경비, 길찾기',
  },
  {
    icon: PlayIcon,
    name: '여행 후에도 계속되는 설렘',
    detail: '앱에서 여행 사진으로 만드는 릴스',
  },
];

export function FeaturesSection() {
  return (
    <section
      id='features'
      aria-labelledby='features-title'
      className='site-container about-features'>
      <h2 id='features-title' className='sr-only'>
        내가 좋아할 여행
      </h2>
      {features.map(({ icon: Icon, name, detail }) => (
        <article key={name}>
          <span>
            <Icon aria-hidden className='size-6' />
          </span>
          <div>
            <h3>{name}</h3>
            <p>{detail}</p>
          </div>
        </article>
      ))}
    </section>
  );
}

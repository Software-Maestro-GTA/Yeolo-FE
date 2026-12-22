/**
 * @file HowItWorksSection.tsx
 * @description 취향 분석, 여행 조건 선택, 코스 공유 과정을 단계별 예시로 안내합니다.
 */
'use client';

import Image from 'next/image';
import { useState } from 'react';
import { ChevronRightIcon } from '@/components/Icons';

const steps = [
  {
    label: '여행 취향 분석',
    heading: '내가 좋아하는 풍경 찾기',
    description:
      '앱에서 여행 사진을 골라 취향을 알아보세요. 사진 없이 MBTI만으로도 시작할 수 있어요.',
  },
  {
    label: '목적지·일정 설정',
    heading: '여행지와 날짜, 예산 고르기',
    description:
      '도시와 여행 날짜를 정하고 1인당 예산을 고르면 여로가 하루씩 일정을 짜 드려요.',
  },
  {
    label: '일정 확인 & 공유',
    heading: '완성한 코스를 친구에게 보내기',
    description:
      '하루에 들를 장소와 예상 경비를 확인하세요. 공유 링크로 친구를 초대할 수도 있어요.',
  },
];

function Example({ active }: { active: number }) {
  if (active === 0)
    return (
      <div className='about-album'>
        {['kyoto', 'jeju', 'paris'].map((id) => (
          <Image
            key={id}
            alt=''
            src={'/images/dest-' + id + '.png'}
            width={192}
            height={224}
            sizes='(max-width: 520px) 33vw, 192px'
          />
        ))}
        <Image alt='' src='/about/magnifier.png' width={130} height={130} />
      </div>
    );
  if (active === 1)
    return (
      <div className='about-receipt'>
        {[
          ['plane', '여행지', '대한민국 · 제주'],
          ['calendar', '여행 날짜', '9월 4일 – 9월 6일'],
          ['budget', '여행 예산', '총 100만원'],
        ].map(([icon, label, value]) => (
          <div key={label}>
            <Image
              alt=''
              src={'/planner/' + icon + '.svg'}
              width={18}
              height={18}
            />
            {label}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
    );
  return (
    <div className='about-postcard'>
      <Image alt='' src='/images/dest-jeju.png' width={340} height={160} />
      <div>
        대한민국 · 제주 <span>2박 3일</span>
      </div>
      <strong>에메랄드빛 바다와 오름</strong>
      <Image alt='' src='/planner/detail/share.svg' width={24} height={24} />
    </div>
  );
}

export function HowItWorksSection() {
  const [active, setActive] = useState(0);
  const step = steps[active];
  return (
    <section
      id='how-it-works'
      className='site-container about-guide'
      aria-labelledby='how-title'>
      <div>
        <h2 id='how-title'>
          여행 준비, <br />
          이렇게 쉬워져요.
        </h2>
        <div className='about-steps'>
          {steps.map(({ label }, index) => (
            <button
              key={label}
              type='button'
              onClick={() => setActive(index)}
              aria-pressed={active === index}
              aria-controls='step-preview'>
              <span>{index + 1}</span>
              {label}
              <ChevronRightIcon aria-hidden className='size-5' />
            </button>
          ))}
        </div>
      </div>
      <div id='step-preview' aria-live='polite' aria-atomic='true'>
        <div aria-hidden='true' className='about-illustration' key={active}>
          <Example active={active} />
        </div>
        <h3>{step.heading}</h3>
        <p>{step.description}</p>
      </div>
    </section>
  );
}

/**
 * @file DestinationsSection.tsx
 * @description 소개 페이지에서 로그인 없이 웹 플래너의 실제 예시 일정으로 연결합니다.
 */
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRightIcon } from '@/components/Icons';
import { examples } from '@/components/Planner/examples';
import { duration } from '@/components/Planner/trip';

export function DestinationsSection() {
  return (
    <section
      id='destinations'
      className='site-container about-gallery'
      aria-labelledby='destinations-title'>
      <h2 id='destinations-title'>여행 코스 미리보기</h2>
      <div className='about-photos'>
        {examples.map((item) => (
          <Link
            href={item.path}
            prefetch={false}
            key={item.courseId}
            aria-label={
              item.destinationCity +
              ' ' +
              duration(item.totalDays) +
              ' 코스 보기'
            }>
            <Image
              src={item.coverImageUrl}
              alt=''
              fill
              sizes='(max-width: 700px) 48vw, (max-width: 1200px) 20vw, 220px'
            />
            <div>
              <span>
                {item.destinationCountry} · {duration(item.totalDays)}
              </span>
              <h3>{item.destinationCity}</h3>
            </div>
            <ArrowRightIcon aria-hidden className='size-5' />
          </Link>
        ))}
      </div>
    </section>
  );
}

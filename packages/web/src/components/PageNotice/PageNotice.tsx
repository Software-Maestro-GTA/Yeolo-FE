/**
 * @file PageNotice.tsx
 * @description 다운로드 중이거나 요청한 화면을 표시할 수 없을 때 상황별 대안을 안내합니다.
 */
import Image from 'next/image';
import type { ReactNode } from 'react';

const artwork = {
  ticket: '/about/booking-ticket.png',
  plane: '/planner/booking-flight.png',
  map: '/planner/map.png',
};

interface NoticeProps {
  title: string;
  image: keyof typeof artwork;
  description: ReactNode;
  children: ReactNode;
  className?: string;
}
export function PageNotice({
  title,
  image,
  description,
  children,
  className = '',
}: NoticeProps) {
  return (
    <section
      className={'page-notice ' + className}
      aria-labelledby='notice-title'>
      <div className='notice-art' aria-hidden>
        <Image
          alt=''
          width={1024}
          height={1024}
          sizes='62px'
          className='notice-cloud'
          src='/planner/cloud.png'
        />
        <Image
          alt=''
          width={1024}
          height={1024}
          sizes='150px'
          className='notice-symbol'
          src={artwork[image]}
          priority
        />
        <Image
          alt=''
          width={1024}
          height={1024}
          sizes='78px'
          className='notice-cloud'
          src='/planner/cloud.png'
        />
      </div>
      <h1 id='notice-title'>{title}</h1>
      <div className='notice-description'>{description}</div>
      <div className='notice-actions'>{children}</div>
    </section>
  );
}

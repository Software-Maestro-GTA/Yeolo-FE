/**
 * @file InviteImage.tsx
 * @description 초대 사진이 없거나 불러오지 못하면 여행 지도 또는 프로필 이니셜을 표시합니다.
 */
'use client';

import Image from 'next/image';
import { useState } from 'react';
import { getCourseMapImageUrl } from '@yeolo/common';

interface InviteImageProps {
  src: string | null;
  alt: string;
  avatar?: boolean;
}
export function InviteImage({ src, alt, avatar = false }: InviteImageProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const url = src?.startsWith('/images/') ? src : getCourseMapImageUrl(src);
  if (url && failed !== url) {
    return (
      <Image
        src={url}
        alt={alt}
        fill
        sizes={avatar ? '40px' : '(max-width: 760px) 100vw, 440px'}
        unoptimized={!url.startsWith('/')}
        referrerPolicy='no-referrer'
        onError={() => setFailed(url)}
      />
    );
  }
  if (avatar) return <span aria-hidden>{Array.from(alt)[0]}</span>;
  return (
    <div className='invite-map'>
      <Image
        alt='여행 지도'
        src='/planner/map.png'
        width={1024}
        height={1024}
        sizes='200px'
      />
      <Image
        alt=''
        src='/planner/map-marker.png'
        width={1024}
        height={1024}
        sizes='90px'
      />
    </div>
  );
}

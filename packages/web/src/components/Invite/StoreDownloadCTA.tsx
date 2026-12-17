/**
 * @file StoreDownloadCTA.tsx
 * @description 초대 화면에서 다운로드 페이지와 동일한 기준으로 앱 스토어를 안내합니다.
 */
'use client';

import { useState, useEffect } from 'react';
import { PlayIcon, AppleIcon } from '@/components/Icons';
import { StoreButtons } from '@/components/StoreButtons/StoreButtons';
import { APP_STORE_URL, PLAY_STORE_URL, getDownloadUrl } from '@/lib/download';

export interface StoreDownloadCTAProps {
  shareToken: string;
  userAgent?: 'ios' | 'android' | 'desktop';
  className?: string;
}

const storeByDevice = {
  ios: APP_STORE_URL,
  android: PLAY_STORE_URL,
  desktop: null,
};

export function StoreDownloadCTA({
  userAgent,
  className = '',
}: StoreDownloadCTAProps) {
  const [detectedUrl, setDetectedUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!userAgent) setDetectedUrl(getDownloadUrl(navigator));
  }, [userAgent]);

  const url = userAgent ? storeByDevice[userAgent] : detectedUrl;
  return (
    <div className={`invite-install ${className}`}>
      <div>
        <h2 className='invite-install-title'>여로 앱이 없으신가요?</h2>
        <p className='invite-install-description'>
          앱을 설치한 뒤 이 초대 링크를 다시 열어주세요.
        </p>
      </div>
      {url === APP_STORE_URL ? (
        <a href={url} className='invite-store-link'>
          <AppleIcon size={22} aria-hidden='true' />
          <span>App Store에서 다운로드</span>
        </a>
      ) : url === PLAY_STORE_URL ? (
        <a href={url} className='invite-store-link'>
          <PlayIcon size={22} aria-hidden='true' />
          <span>Google Play에서 다운로드</span>
        </a>
      ) : (
        <StoreButtons compact />
      )}
    </div>
  );
}

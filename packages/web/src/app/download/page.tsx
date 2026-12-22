/**
 * @file page.tsx
 * @description /download 접속 시 기기에 맞는 앱 스토어 또는 앱 소개의 다운로드 영역으로 자동 이동
 */

'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { APP_STORE_URL, PLAY_STORE_URL, getDownloadUrl } from '@/lib/download';
import { trackOutbound } from '@/lib/analytics';
import { StoreButtons } from '@/components/StoreButtons/StoreButtons';
import { PageNotice } from '@/components/PageNotice';

/** 기기 판별 후 현재 방문 기록을 대체하고, 자동 이동이 차단되면 수동 링크를 제공합니다. */
export default function DownloadPage() {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const destination = getDownloadUrl(navigator);
    const go = () => window.location.replace(destination);
    if (destination === APP_STORE_URL || destination === PLAY_STORE_URL) {
      trackOutbound(
        'app_store_opened',
        {
          store: destination === APP_STORE_URL ? 'ios' : 'android',
          trigger: 'redirect',
        },
        go,
      );
    } else go();
  }, []);

  return (
    <main id='main-content' tabIndex={-1} className='download-bridge'>
      <PageNotice
        image='plane'
        title='여로로 이동 중입니다'
        description='자동으로 이동하지 않으면 아래 링크를 눌러주세요.'>
        <nav aria-label='앱 다운로드 및 홈페이지'>
          <StoreButtons compact />
          <Link href='/'>웹 홈페이지</Link>
        </nav>
      </PageNotice>
    </main>
  );
}

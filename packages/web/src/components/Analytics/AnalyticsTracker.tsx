/**
 * @file AnalyticsTracker.tsx
 * @description Next.js 탐색, 플래너 내부 이동과 브라우저 간 동의 변경을 분석 모듈에 연결합니다.
 */
'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { syncAnalyticsPage, trackEvent } from '@/lib/analytics';
import {
  ANALYTICS_CONSENT_EVENT,
  ANALYTICS_CONSENT_KEY,
  getAnalyticsConsent,
  isAnalyticsConfigured,
} from '@/lib/analyticsConsent';
import { APP_STORE_URL, PLAY_STORE_URL } from '@/lib/download';

const WebVitals = dynamic(() => import('./WebVitals'), { ssr: false });

function storeClick(event: MouseEvent) {
  if (event.defaultPrevented || !(event.target instanceof Element)) return;
  const url = event.target.closest('a')?.href;
  if (url !== APP_STORE_URL && url !== PLAY_STORE_URL) return;
  trackEvent('app_store_opened', {
    store: url === APP_STORE_URL ? 'ios' : 'android',
    trigger: 'click',
  });
}

function storageChanged(event: StorageEvent) {
  if (event.key === ANALYTICS_CONSENT_KEY || event.key === null)
    syncAnalyticsPage();
}

export function AnalyticsTracker() {
  const pathname = usePathname();
  // 문서 중간에 처음 동의하면 다음 문서부터 측정합니다.
  const [collectVitals] = useState(
    () => isAnalyticsConfigured() && getAnalyticsConsent() === 'granted',
  );
  useEffect(() => {
    syncAnalyticsPage();
  }, [pathname]);

  useEffect(() => {
    if (!isAnalyticsConfigured()) return;
    const events = [
      'popstate',
      'hashchange',
      'pageshow',
      ANALYTICS_CONSENT_EVENT,
    ];
    for (const name of events) window.addEventListener(name, syncAnalyticsPage);
    window.addEventListener('storage', storageChanged);
    document.addEventListener('click', storeClick);
    return () => {
      for (const name of events)
        window.removeEventListener(name, syncAnalyticsPage);
      window.removeEventListener('storage', storageChanged);
      document.removeEventListener('click', storeClick);
    };
  }, []);
  return collectVitals ? <WebVitals /> : null;
}

/**
 * @file firebaseAnalytics.ts
 * @description 동의한 브라우저에서만 Firebase Web SDK와 연결된 GA4 스트림을 초기화합니다.
 */
import { initializeApp } from 'firebase/app';
import {
  type Analytics,
  initializeAnalytics,
  isSupported,
  logEvent,
  setAnalyticsCollectionEnabled,
  setConsent,
  setDefaultEventParameters,
} from 'firebase/analytics';
import { getFirebaseConfig } from './analyticsConsent';
import type { AnalyticsPage } from './analyticsPage';

const consent = {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
} as const;

let instance: Analytics | undefined;

/** 브라우저 지원 여부를 확인하는 동안 철회된 동의도 반영합니다. */
export async function connect(page: AnalyticsPage, active: () => boolean) {
  if (!active() || !(await isSupported()) || !active()) return null;
  setConsent({ ...consent, analytics_storage: 'granted' });
  // engagement 등 자동 이벤트에도 실제 URL과 초대 페이지의 동적 제목이 들어가지 않게 합니다.
  setDefaultEventParameters({ ...page });
  if (!instance) {
    instance = initializeAnalytics(initializeApp(getFirebaseConfig()), {
      config: {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      },
    });
  } else setAnalyticsCollectionEnabled(instance, true);
  const analytics = instance;
  return {
    disable() {
      setAnalyticsCollectionEnabled(analytics, false);
      setConsent({ ...consent, analytics_storage: 'denied' });
    },
    send(name: string, screen: AnalyticsPage, params: Record<string, unknown>) {
      if (name === 'page_view') setDefaultEventParameters({ ...screen });
      logEvent(analytics, name, { ...params, ...screen });
    },
  };
}

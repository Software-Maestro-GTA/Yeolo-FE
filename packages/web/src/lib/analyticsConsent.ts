/**
 * @file analyticsConsent.ts
 * @description 웹 분석 설정 및 브라우저별 분석 허용 여부를 관리합니다.
 */
export const ANALYTICS_CONSENT_KEY = 'yeolo.analytics.consent';
export const ANALYTICS_CONSENT_EVENT = 'yeolo:analytics-consent';
type Choice = 'granted' | 'denied';

export function getFirebaseConfig() {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
  };
}

export function isAnalyticsConfigured() {
  const { apiKey, projectId, appId, measurementId } = getFirebaseConfig();
  return Boolean(
    apiKey &&
    projectId &&
    appId?.includes(':web:') &&
    measurementId?.startsWith('G-'),
  );
}

let memory: Choice | null = null;

/** 저장소를 차단한 브라우저에서는 현재 문서에서만 선택을 기억합니다. */
export function getAnalyticsConsent(): Choice | null {
  if (typeof window === 'undefined') return null;
  if (memory) return memory;
  try {
    const value = window.localStorage.getItem(ANALYTICS_CONSENT_KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch {
    return null;
  }
}

export function saveAnalyticsConsent(value: Choice) {
  try {
    window.localStorage.setItem(ANALYTICS_CONSENT_KEY, value);
    memory = null;
  } catch {
    memory = value;
  }
  window.dispatchEvent(new window.Event(ANALYTICS_CONSENT_EVENT));
}

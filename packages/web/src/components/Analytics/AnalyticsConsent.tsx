/**
 * @file AnalyticsConsent.tsx
 * @description 여로 웹 이용 분석을 처음 안내하고 개인정보처리방침에서 선택을 변경할 수 있게 합니다.
 */
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import {
  ANALYTICS_CONSENT_EVENT,
  ANALYTICS_CONSENT_KEY,
  getAnalyticsConsent,
  isAnalyticsConfigured,
  saveAnalyticsConsent,
} from '@/lib/analyticsConsent';

function subscribe(update: () => void) {
  if (!isAnalyticsConfigured()) return () => {};
  function onStorage(event: StorageEvent) {
    if (event.key === ANALYTICS_CONSENT_KEY || event.key === null) update();
  }
  window.addEventListener('storage', onStorage);
  window.addEventListener('pageshow', update);
  window.addEventListener(ANALYTICS_CONSENT_EVENT, update);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('pageshow', update);
    window.removeEventListener(ANALYTICS_CONSENT_EVENT, update);
  };
}

function useConsent() {
  return useSyncExternalStore(
    subscribe,
    () => (isAnalyticsConfigured() ? getAnalyticsConsent() : undefined),
    () => undefined,
  );
}

function ConsentButtons({
  choice,
}: {
  choice: ReturnType<typeof getAnalyticsConsent>;
}) {
  return (
    <div
      role='group'
      aria-label='웹 이용 분석 동의'
      className='grid shrink-0 grid-cols-2 gap-2'>
      {(['denied', 'granted'] as const).map((value) => (
        <button
          key={value}
          type='button'
          aria-pressed={choice === value}
          className='min-h-11 rounded-xl border border-card-border bg-background px-5 text-sm font-semibold text-foreground hover:bg-bg-soft aria-pressed:border-blue-ink aria-pressed:bg-blue-ink aria-pressed:text-white'
          onClick={() => saveAnalyticsConsent(value)}>
          {value === 'granted' ? '허용' : '거부'}
        </button>
      ))}
    </div>
  );
}

/** @returns 분석 설정이 있고 아직 선택하지 않은 브라우저에만 표시하는 안내 배너. */
export function AnalyticsConsent() {
  const choice = useConsent();
  const path = usePathname();
  if (choice !== null || path === '/privacy') return null;
  return (
    <aside
      aria-label='웹 이용 분석 안내'
      className='pointer-events-none sticky bottom-0 z-30 flex shrink-0 justify-center p-3'>
      <div className='pointer-events-auto mb-[env(safe-area-inset-bottom)] flex max-h-[50dvh] w-full max-w-3xl flex-col gap-3 overflow-y-auto rounded-2xl border border-card-border bg-background p-4 shadow-lg sm:flex-row sm:items-center sm:gap-5 sm:px-5'>
        <div>
          <strong className='text-base'>웹 이용 분석을 허용할까요?</strong>
          <p className='mt-1 text-sm leading-relaxed text-muted'>
            여로는 서비스 개선을 위해 Google Firebase Analytics(GA4)로 방문
            경로와 이용 기록을 분석해요. 쿠키와 기기 식별자를 사용해요.{' '}
            <Link
              href='/privacy#analytics-preferences'
              className='font-semibold text-blue-ink underline underline-offset-4'>
              개인정보처리방침
            </Link>
          </p>
        </div>
        <ConsentButtons choice={choice} />
      </div>
    </aside>
  );
}

/** @returns 이 브라우저의 현재 선택과 분석 허용 및 거부 버튼. */
export function AnalyticsPreferences() {
  const choice = useConsent();
  if (choice === undefined) return null;
  return (
    <div className='mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
      <div>
        <p role='status' className='font-medium text-foreground'>
          {choice === 'granted'
            ? '이 브라우저에서 분석을 허용했습니다.'
            : choice === 'denied'
              ? '이 브라우저에서 분석을 거부했습니다.'
              : '이 브라우저의 분석 허용 여부를 선택해 주세요.'}
        </p>
        <p>여기서 언제든지 선택을 변경할 수 있습니다.</p>
      </div>
      <ConsentButtons choice={choice} />
    </div>
  );
}

/**
 * @file ShareCourse.tsx
 * @description 공유 링크 발급 및 복사를 처리하고 클립보드 접근이 어려우면 직접 복사할 수 있게 합니다.
 */
'use client';

import { useEffect, useState } from 'react';
import { ApiError, createShareLinkApi } from '@yeolo/common';
import { trackEvent } from '@/lib/analytics';

/** 초대 링크를 발급하고 복사 결과를 알립니다. */
export function ShareCourse({
  courseId,
  onExpired,
}: {
  courseId: string;
  onExpired?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState('');

  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timeout);
  }, [copied]);

  async function share() {
    if (busy) return;
    setBusy(true);
    setError('');
    setCopied(false);
    try {
      let url = manual;
      if (!url) {
        trackEvent('course_share_started');
        const origin = window.location.origin;
        const { shareToken, shareUrl } = await createShareLinkApi(
          origin,
          'web-session',
          courseId,
        );
        // Keep invitation links on this deployment, as the API may use an older domain.
        url = shareToken
          ? `${origin}/invite/${encodeURIComponent(shareToken)}`
          : shareUrl;
        if (!url) throw new Error();
        trackEvent('course_share_link_created');
      }
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setManual('');
      } catch {
        setManual(url);
      }
    } catch (error) {
      trackEvent('course_share_failed');
      if (error instanceof ApiError && error.status === 401 && onExpired) {
        onExpired();
        return;
      }
      setError(
        error instanceof ApiError && error.status < 500
          ? error.message
          : '공유 링크를 만들지 못했어요. 다시 시도해 주세요.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className='flex min-w-0 flex-col items-end gap-1 text-right'>
      <button
        type='button'
        className='flex min-h-11 items-center gap-1 rounded-xl border border-card-border bg-white px-3 text-sm font-semibold transition hover:bg-bg-soft disabled:cursor-wait'
        onClick={share}
        aria-busy={busy}
        disabled={busy}>
        <svg
          aria-hidden
          viewBox='0 0 24 24'
          className='size-6 shrink-0'
          fill='none'
          stroke='currentColor'
          strokeWidth='1.8'
          strokeLinecap='round'
          strokeLinejoin='round'>
          {busy ? (
            <path
              className='origin-center motion-safe:animate-spin'
              d='M21 12a9 9 0 1 1-9-9'
            />
          ) : copied ? (
            <path className='text-blue-ink' d='m5 12 4 4L19 6' />
          ) : (
            <>
              <path d='M15 6V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1' />
              <rect x='9' y='9' width='12' height='12' rx='2' />
            </>
          )}
        </svg>
        공유 링크 복사
      </button>
      <span role='status' className='sr-only'>
        {busy ? '링크 만드는 중' : copied ? '공유 링크를 복사했어요.' : ''}
      </span>
      {error && (
        <p role='alert' className='text-sm text-red-700'>
          {error}
        </p>
      )}
      {manual && (
        <label className='text-sm text-muted'>
          아래 링크를 직접 복사해 주세요.
          <input
            readOnly
            className='mt-2 block w-full rounded-lg bg-surface p-2'
            value={manual}
            aria-label='코스 공유 링크'
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
      )}
    </div>
  );
}

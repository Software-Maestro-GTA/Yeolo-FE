/**
 * @file InviteErrorState.tsx
 * @description 만료되거나 잘못된 초대와 재시도 가능한 조회 실패를 구분합니다.
 */
'use client';

import Link from 'next/link';
import { PageNotice } from '@/components/PageNotice';

export interface InviteErrorStateProps {
  status?: number;
  message?: string;
  className?: string;
}

export function InviteErrorState({
  status = 404,
  message,
  className,
}: InviteErrorStateProps) {
  const expired = status === 410;
  const invalid = status === 404;
  const temporary = !expired && !invalid;
  const title = expired
    ? '만료된 공유 링크'
    : invalid
      ? '유효하지 않은 링크'
      : '일시적인 오류 발생';
  const description = temporary
    ? '공유 링크를 불러오는 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.'
    : message ||
      (expired ? '만료된 공유 링크입니다.' : '유효하지 않은 공유 링크입니다.');

  return (
    <PageNotice
      className={className}
      title={title}
      image={temporary ? 'plane' : 'ticket'}
      description={
        <>
          <p>{description}</p>
          {!temporary && !description.includes('요청') && (
            <p>초대한 분에게 새로운 링크를 받아 다시 방문해 주세요.</p>
          )}
        </>
      }>
      {temporary && (
        <button
          type='button'
          className='notice-primary'
          onClick={() => window.location.reload()}>
          다시 시도
        </button>
      )}
      <Link href='/' className={temporary ? 'notice-home' : 'notice-primary'}>
        여로 홈으로 이동
      </Link>
    </PageNotice>
  );
}

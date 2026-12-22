/**
 * @file ExploreHeader.tsx
 * @description 공개 여행지와 추천 코스를 읽는 동안에도 기존 계정 메뉴를 제공합니다.
 */
'use client';

import { useCallback, useState } from 'react';
import { Account, useSession } from '@/components/Planner/Account';
import { Header } from './Header';

/** @returns 탐색 메뉴가 선택된 공용 헤더와 계정 창 */
export function ExploreHeader() {
  const [showAccount, setShowAccount] = useState(false);
  const open = useCallback(() => setShowAccount(true), []);
  const auth = useSession(open);
  return (
    <>
      <Header
        active='destinations'
        signedIn={auth.session ? !!auth.session.user : undefined}
        sessionFailed={auth.failed}
        onAccount={open}
      />
      {showAccount ? (
        <Account
          auth={auth}
          onClose={() => {
            auth.setMessage('');
            setShowAccount(false);
          }}
          onSignOut={() => setShowAccount(false)}
        />
      ) : (
        auth.message && (
          <p className='site-container py-2' role='status'>
            {auth.message}
          </p>
        )
      )}
    </>
  );
}

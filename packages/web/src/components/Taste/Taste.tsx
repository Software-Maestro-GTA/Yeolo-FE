/**
 * @file Taste.tsx
 * @description 웹 세션에 맞춰 내 취향을 보여주고 사진 분석은 여로 앱으로 안내합니다.
 */
'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { isServer, useQuery, type QueryClient } from '@tanstack/react-query';
import { ApiError, fetchTasteProfileApi } from '@yeolo/common';
import { Header } from '@/components/Header';
import { Account, useSession } from '@/components/Planner/Account';
import { Icon } from '@/components/Planner/controls';
import { StoreButtons } from '@/components/StoreButtons/StoreButtons';
import { TasteTicket } from './TasteTicket';
import '../Planner/planner.css';
import './taste.css';

function Download() {
  return (
    <section className='taste-download' aria-labelledby='taste-app'>
      <Image
        alt='여로 앱 다운로드 QR 코드'
        src='/branding/download-qr.svg'
        width={111}
        height={111}
      />
      <div>
        <h2 id='taste-app'>여행 사진으로 취향 알아보기</h2>
        <p>
          여로 앱에서 여행 사진을 골라 취향을 분석해 보세요.
          <br />
          같은 계정으로 로그인하면 웹에서도 결과를 볼 수 있어요.
        </p>
      </div>
      <StoreButtons />
    </section>
  );
}

function Intro({ children }: { children: ReactNode }) {
  return (
    <section className='taste-intro'>
      <div>
        <h1>내 여행 취향</h1>
        {children}
      </div>
      <div className='taste-photos' aria-hidden='true'>
        <div>
          <Image
            src='/images/dest-kyoto.png'
            alt=''
            fill
            sizes='(max-width: 700px) 40vw, 235px'
          />
        </div>
        <div>
          <Image
            src='/images/dest-paris.png'
            alt=''
            fill
            sizes='(max-width: 700px) 40vw, 235px'
            priority
          />
        </div>
        <Image src='/about/magnifier.png' alt='' width={160} height={160} />
      </div>
    </section>
  );
}

const tasteLifetime = 30 * 60 * 1000;

function TasteLoading({ message }: { message: string }) {
  return (
    <>
      <div className='taste-title'>
        <h1>내 여행 취향</h1>
      </div>
      <div className='taste-ticket' role='status'>
        <div className='taste-summary'>
          <p>{message}</p>
          <div className='motion-safe:animate-pulse' aria-hidden>
            <div className='mt-5 h-8 w-2/3 rounded-full bg-mint-light' />
            {[1, 2, 3].map((line) => (
              <div key={line} className='mt-8 h-6 rounded-lg bg-bg-soft' />
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

async function getTaste() {
  try {
    return await fetchTasteProfileApi(location.origin);
  } catch (error) {
    // 저장된 분석 결과가 없다는 응답도 유효합니다. 이전 결과가 다시 보이지 않게 합니다.
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

function MyResult({ userId, client }: { userId: string; client: QueryClient }) {
  const [refreshing, setRefreshing] = useState(false);
  const {
    data: result,
    error,
    isFetching,
    refetch,
  } = useQuery(
    {
      queryKey: ['taste', userId],
      queryFn: getTaste,
      staleTime: tasteLifetime,
      gcTime: isServer ? Infinity : tasteLifetime,
      retry: false,
      refetchOnWindowFocus: false,
    },
    client,
  );
  const pending = refreshing || isFetching;
  const expired = error instanceof ApiError && error.status === 401;

  function reload() {
    setRefreshing(true);
    void refetch({ cancelRefetch: false }).finally(() => setRefreshing(false));
  }

  if (expired) return null;
  if (result === undefined && !error)
    return <TasteLoading message='내 취향을 불러오고 있어요.' />;
  if (!result) {
    return (
      <Intro>
        {!error ? (
          <>
            <p role='status'>아직 사진 분석 결과가 없어요.</p>
            <button
              type='button'
              className='taste-action'
              onClick={reload}
              disabled={pending}>
              <Icon name='refresh' />
              결과 새로고침
            </button>
          </>
        ) : (
          <>
            <p role='alert'>취향 결과를 불러오지 못했어요.</p>
            <button
              type='button'
              className='taste-action'
              onClick={reload}
              disabled={pending}>
              다시 시도
            </button>
          </>
        )}
      </Intro>
    );
  }
  return (
    <>
      <div className='taste-title'>
        <h1>내 여행 취향</h1>
        <button
          type='button'
          onClick={reload}
          disabled={pending}
          aria-busy={pending}>
          <Icon name='refresh' size={18} />
          결과 새로고침
        </button>
      </div>
      {error && (
        <p role='alert'>최신 결과를 불러오지 못해 이전 결과를 보여드려요.</p>
      )}
      <TasteTicket profile={result} />
    </>
  );
}

/** @returns 로그인한 계정의 최신 취향 결과 또는 로그인·분석 시작 안내 */
export function Taste() {
  const [dialog, setDialog] = useState(false);
  const open = useCallback(() => setDialog(true), []);
  const auth = useSession(open);
  const { session, failed, message, setMessage } = auth;
  const userId = session?.user?.userId;

  useEffect(() => {
    const url = new URL(location.href);
    const login = url.searchParams.get('login');
    if (login !== 'success' && login !== 'error' && login !== 'cancelled')
      return;
    url.searchParams.delete('login');
    history.replaceState(history.state, '', url);
    if (login === 'error') {
      setMessage('로그인을 완료하지 못했어요. 다시 시도해 주세요.');
      open();
    }
  }, [open, setMessage]);

  return (
    <>
      <Header
        active='taste'
        signedIn={session ? !!userId : undefined}
        sessionFailed={failed}
        onAccount={open}
      />
      <main id='main-content' tabIndex={-1} className='taste'>
        <div className='site-container'>
          {message && !dialog && <p role='status'>{message}</p>}
          {userId ? (
            <MyResult userId={userId} client={auth.queryClient} />
          ) : !session && !failed ? (
            <TasteLoading message='로그인 정보를 확인하고 있어요.' />
          ) : (
            <Intro>
              {failed ? (
                <>
                  <p role='alert'>로그인 정보를 확인하지 못했어요.</p>
                  <button
                    type='button'
                    className='taste-action'
                    onClick={auth.reload}>
                    다시 시도
                  </button>
                </>
              ) : (
                <>
                  <p>
                    로그인하고 내 여행 사진에 담긴 취향과
                    <br />
                    나에게 어울리는 여행지를 확인해 보세요.
                  </p>
                  <button type='button' className='taste-action' onClick={open}>
                    로그인하고 결과 보기 <Icon name='arrow' />
                  </button>
                </>
              )}
            </Intro>
          )}
          <Download />
        </div>
      </main>
      {dialog && (
        <Account
          from='taste'
          auth={auth}
          onClose={() => {
            setMessage('');
            setDialog(false);
          }}
          onSignOut={() => setDialog(false)}
        />
      )}
    </>
  );
}

/**
 * @file Taste.tsx
 * @description 웹 세션에 맞춰 내 취향을 보여주고 사진 분석은 여로 앱으로 안내합니다.
 */
'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Image from 'next/image';
import {
  ApiError,
  fetchTasteProfileApi,
  type TasteProfile,
} from '@yeolo/common';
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

type Result = TasteProfile | 'loading' | 'empty' | 'error';

function MyResult({ onExpired }: { onExpired: () => void }) {
  const [result, setResult] = useState<Result>('loading');
  const [pending, setPending] = useState(true);
  useEffect(() => {
    if (!pending) return;
    let current = true;
    void fetchTasteProfileApi(location.origin)
      .then((profile) => {
        if (!current) return;
        setResult(profile);
      })
      .catch((error: unknown) => {
        if (!current) return;
        if (error instanceof ApiError && error.status === 401) {
          onExpired();
          return;
        }
        setResult(
          error instanceof ApiError && error.status === 404 ? 'empty' : 'error',
        );
      })
      .finally(() => {
        if (current) setPending(false);
      });
    return () => {
      current = false;
    };
  }, [pending, onExpired]);

  function reload() {
    setPending(true);
  }

  if (typeof result === 'string') {
    return (
      <Intro>
        {result === 'loading' ? (
          <p role='status'>내 취향을 불러오고 있어요.</p>
        ) : result === 'empty' ? (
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
    if (login !== 'success' && login !== 'error') return;
    url.searchParams.delete('login');
    history.replaceState(history.state, '', url);
    if (login === 'error') {
      setMessage('로그인을 완료하지 못했어요. 다시 시도해 주세요.');
      open();
    }
  }, [open, setMessage]);

  return (
    <>
      <Header active='taste' signedIn={!!userId} onAccount={open} />
      <main id='main-content' tabIndex={-1} className='taste'>
        <div className='site-container'>
          {message && !dialog && <p role='status'>{message}</p>}
          {userId ? (
            <MyResult key={userId} onExpired={auth.expire} />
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
              ) : session ? (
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
              ) : (
                <p role='status'>로그인 정보를 확인하고 있어요.</p>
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

/**
 * @file Account.tsx
 * @description 소셜 로그인과 로그아웃, 회원 탈퇴, 최초 MBTI 등록을 지원합니다.
 */
'use client';
import { useState } from 'react';
import Image from 'next/image';
import { ApiError, updatePreferencesApi } from '@yeolo/common';
import { AppleIcon } from '@/components/Icons';
import type { LoginPage } from '@/lib/server/oauth';
import { Sheet } from './controls';
import { startLogin, useSession } from './SessionProvider';

export { SessionProvider, useSession } from './SessionProvider';

type AccountProps = {
  auth: ReturnType<typeof useSession>;
  from?: LoginPage;
  onClose: () => void;
  onSignOut: () => void;
  onLogin?: () => void;
};

const loginDescriptions = {
  home: '로그인하면 내 취향에 맞는 코스를 만들고 앱에서도 이어서 볼 수 있어요.',
  booking:
    '로그인하면 항공권, 호텔, 티켓을 검색하고 마이리얼트립에서 예약할 수 있어요.',
  taste: '로그인하면 내 여행 취향 분석 결과와 추천 여행지를 확인할 수 있어요.',
};

/** @returns 로그인한 곳으로 돌아올 수 있는 소셜 로그인 창 또는 계정 관리 창 */
export function Account({
  auth,
  from,
  onClose,
  onSignOut,
  onLogin,
}: AccountProps) {
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'account' | 'logout-all' | 'withdraw'>(
    'account',
  );
  const confirming = view === 'logout-all';
  function changeView(next: typeof view) {
    auth.setMessage('');
    setView(next);
  }
  const user = auth.session?.user;
  const title = !user
    ? '여로에 로그인'
    : view === 'withdraw'
      ? '회원 탈퇴를 진행할까요?'
      : confirming
        ? '모든 기기에서 로그아웃할까요?'
        : '내 계정';

  async function withdraw() {
    if (busy) return;
    setBusy(true);
    const result = await auth.withdraw();
    if (result === 'complete') onSignOut();
    if (result === 'changed') setView('account');
    setBusy(false);
  }

  async function signOut() {
    if (busy) return;
    setBusy(true);
    if (await auth.signOut(confirming)) onSignOut();
    setBusy(false);
  }

  return (
    <Sheet
      key={title}
      title={title}
      onClose={() => {
        if (!busy) onClose();
      }}>
      {auth.message && (
        <p role='alert' className='plan-warning'>
          {auth.message}
        </p>
      )}
      {user && view === 'withdraw' ? (
        <WithdrawalConfirmation
          name={user.displayName || '여행자'}
          busy={busy}
          onCancel={() => changeView('account')}
          onConfirm={withdraw}
        />
      ) : user ? (
        <div className='mt-4 grid gap-3'>
          {confirming ? (
            <p className='mb-3 text-muted'>
              이 기기를 포함해 로그인한 모든 기기에서 로그아웃돼요. 저장된
              코스와 여행 취향은 그대로 유지돼요.
            </p>
          ) : (
            <strong className='mb-3'>{user.displayName || '여행자'}님</strong>
          )}
          <button
            className={confirming ? 'plan-primary' : 'plan-secondary'}
            disabled={busy}
            type='button'
            onClick={signOut}>
            {busy
              ? '로그아웃 중…'
              : confirming
                ? '전체 기기 로그아웃'
                : '로그아웃'}
          </button>
          <button
            className='plan-secondary'
            disabled={busy}
            type='button'
            onClick={() => changeView(confirming ? 'account' : 'logout-all')}>
            {confirming ? '취소' : '전체 기기 로그아웃'}
          </button>
          {!confirming && (
            <div className='mt-2 border-t border-card-border pt-2 text-center'>
              <button
                type='button'
                className='min-h-11 px-4 text-sm font-medium text-muted underline underline-offset-4 hover:text-red-700'
                disabled={busy}
                onClick={() => changeView('withdraw')}>
                회원 탈퇴
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <p className='mt-3 mb-6 text-muted'>
            {loginDescriptions[from ?? 'home']}
          </p>
          {auth.failed ? (
            <button
              type='button'
              className='plan-secondary'
              onClick={auth.reload}>
              로그인 정보 다시 불러오기
            </button>
          ) : !auth.session ? (
            <p role='status'>로그인 방법을 확인하고 있어요.</p>
          ) : auth.session.providers.length ? (
            <div className='grid gap-3'>
              {auth.session.providers.map((provider) => (
                <a
                  key={provider}
                  className={
                    provider === 'apple'
                      ? 'plan-secondary plan-apple-login'
                      : 'plan-secondary'
                  }
                  href={
                    '/api/session/' + provider + (from ? '?from=' + from : '')
                  }
                  onClick={(event) => {
                    onLogin?.();
                    if (
                      !event.metaKey &&
                      !event.ctrlKey &&
                      !event.shiftKey &&
                      !event.altKey
                    )
                      startLogin(provider);
                  }}>
                  {provider === 'google' ? (
                    <>
                      <Image
                        alt=''
                        src='/planner/google.png'
                        width={22}
                        height={22}
                      />
                      구글로 시작하기
                    </>
                  ) : (
                    <>
                      <AppleIcon
                        aria-hidden='true'
                        size={22}
                        className='shrink-0'
                      />
                      Apple로 시작하기
                    </>
                  )}
                </a>
              ))}
            </div>
          ) : (
            <p role='status' className='plan-warning'>
              지금은 웹 로그인을 사용할 수 없어요. 잠시 후 다시 시도해 주세요.
            </p>
          )}
          <p className='mt-6 text-sm text-muted'>
            <a
              className='underline'
              href='/terms'
              target='_blank'
              rel='noopener'>
              서비스 이용약관
            </a>{' '}
            ·{' '}
            <a
              className='underline'
              href='/privacy'
              target='_blank'
              rel='noopener'>
              개인정보처리방침
            </a>
          </p>
        </>
      )}
    </Sheet>
  );
}

export function Preference({
  onClose,
  onSave,
  onExpired,
}: {
  onClose: () => void;
  onSave: () => void;
  onExpired: () => void;
}) {
  const [letters, setLetters] = useState(['', '', '', '']);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const mbti = letters.join('');
  async function submit() {
    setSaving(true);
    try {
      await updatePreferencesApi(location.origin, 'web-session', { mbti });
      onSave();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setError('MBTI를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet
      title='여행 취향을 알려주세요'
      onClose={() => {
        if (!saving) onClose();
      }}>
      <p className='text-muted mt-2'>
        MBTI를 계정에 저장해 맞춤 코스를 추천해 드려요.
      </p>
      <div className='mbti-options'>
        {['EI', 'SN', 'TF', 'JP'].map((pair, i) => (
          <div
            key={pair}
            role='group'
            aria-label={pair.split('').join(' 또는 ')}>
            {Array.from(pair, (letter) => (
              <button
                type='button'
                key={letter}
                disabled={saving}
                aria-pressed={letters[i] === letter}
                onClick={() =>
                  setLetters(letters.map((v, j) => (i === j ? letter : v)))
                }>
                {letter}
              </button>
            ))}
          </div>
        ))}
      </div>
      {error && (
        <p role='alert' className='plan-warning'>
          {error}
        </p>
      )}
      <button
        type='button'
        className='plan-primary'
        disabled={saving || mbti.length !== 4}
        onClick={submit}>
        {saving ? '저장 중…' : '저장하고 코스 만들기'}
      </button>
    </Sheet>
  );
}

/** 탈퇴 화면을 벗어나면 삭제 확인도 초기화합니다. */
function WithdrawalConfirmation({
  name,
  busy,
  onCancel,
  onConfirm,
}: {
  name: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [checked, setChecked] = useState(false);
  return (
    <div className='mt-5 grid gap-3'>
      <p className='leading-relaxed text-muted'>
        <strong className='text-foreground'>{name}님</strong>의 회원 정보와 여행
        취향이 삭제돼요. 저장한 여행 코스를 더 이상 볼 수 없고, 모든 기기에서
        로그아웃돼요.
      </p>
      <a
        className='justify-self-start text-sm font-medium text-blue-ink underline underline-offset-4'
        href='/data-deletion#web-deletion'
        target='_blank'
        rel='noopener'>
        데이터 삭제 안내 보기
      </a>
      <label className='my-2 flex cursor-pointer items-start gap-3 rounded-xl bg-bg-soft p-4 text-sm font-medium leading-5'>
        <input
          type='checkbox'
          className='size-5 shrink-0 accent-red-700'
          checked={checked}
          disabled={busy}
          onChange={(event) => setChecked(event.target.checked)}
        />
        삭제된 정보는 복구할 수 없다는 점을 확인했어요.
      </label>
      <button
        type='button'
        className='min-h-14 rounded-2xl bg-red-700 px-4 font-semibold text-white enabled:hover:bg-red-800 disabled:cursor-default disabled:bg-surface disabled:text-muted'
        disabled={!checked || busy}
        onClick={onConfirm}>
        {busy ? '탈퇴 처리 중…' : '탈퇴하기'}
      </button>
      <button
        type='button'
        className='plan-secondary'
        disabled={busy}
        onClick={onCancel}>
        취소
      </button>
    </div>
  );
}

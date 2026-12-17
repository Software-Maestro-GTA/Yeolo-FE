/**
 * @file TicketCoupons.tsx
 * @description 투어·티켓 예약 시 사용할 수 있는 제휴 쿠폰을 조회하고 복사를 지원합니다.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import {
  createMyRealTripClient,
  MyRealTripError,
  type BookingCoupon,
} from '@yeolo/common';
import { Sheet } from '../Planner/controls';

function CouponList({ coupons }: { coupons: BookingCoupon[] }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [manual, setManual] = useState(false);

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      setManual(false);
    } catch {
      setCopied(null);
      setManual(true);
    }
  }

  return (
    <>
      <p className='mt-2 text-sm leading-relaxed text-muted'>
        마이리얼트립 결제 화면에 복사한 코드를 입력해 주세요. 적용 여부는 상품과
        결제 조건에 따라 달라져요.
      </p>
      <ul className='mt-5 space-y-3'>
        {coupons.map(({ code, minimumPrice, discount }) => (
          <li
            key={code}
            className='rounded-2xl border border-mint-light bg-bg-soft p-4'>
            <strong className='text-xl text-blue-ink'>
              {discount.toLocaleString('ko-KR')}원 할인
            </strong>
            <p className='mt-0.5 text-sm text-muted'>
              {minimumPrice.toLocaleString('ko-KR')}원 이상 구매 시
            </p>
            <div className='mt-3 flex items-center justify-between gap-2 border-t border-dashed border-mint-light pt-3'>
              <code className='min-w-0 font-semibold tracking-wide break-all select-all'>
                {code}
              </code>
              <button
                type='button'
                className='min-h-10 shrink-0 rounded-xl bg-white px-4 text-sm font-semibold text-blue-ink shadow-sm hover:bg-mint-light'
                aria-label={code + ' 복사'}
                onClick={() => copy(code)}>
                <span role='status'>{copied === code ? '복사됨' : '복사'}</span>
              </button>
            </div>
          </li>
        ))}
      </ul>
      {manual && (
        <p role='status' className='mt-3 text-sm text-muted'>
          코드를 선택해 직접 복사해 주세요.
        </p>
      )}
    </>
  );
}

/** @param onExpired 인증 만료 시 재로그인을 안내하는 처리기 */
export function TicketCoupons({ onExpired }: { onExpired: () => void }) {
  const [state, setState] = useState<
    'closed' | 'loading' | 'error' | BookingCoupon[]
  >('closed');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  function close() {
    pending.current?.abort();
    setState('closed');
  }

  async function load() {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setState('loading');
    try {
      const api = createMyRealTripClient(window.location.origin);
      const coupons = await api.getCoupons(controller.signal);
      if (!controller.signal.aborted) setState(coupons);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof MyRealTripError && error.status === 401) {
        close();
        onExpired();
      } else setState('error');
    }
  }

  return (
    <>
      <button
        type='button'
        aria-haspopup='dialog'
        onClick={load}
        className='inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-white px-2 text-sm font-semibold text-blue-ink hover:bg-bg-soft'>
        <svg
          aria-hidden='true'
          width='19'
          height='19'
          viewBox='0 0 24 24'
          fill='none'
          stroke='currentColor'
          strokeWidth='1.8'
          strokeLinecap='round'
          strokeLinejoin='round'>
          <path d='M4 5h16a2 2 0 0 1 2 2v2a3 3 0 0 0 0 6v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2a3 3 0 0 0 0-6V7a2 2 0 0 1 2-2Z' />
          <path d='M15 5v2m0 4v2m0 4v2' />
        </svg>
        할인 쿠폰
      </button>
      {state !== 'closed' && (
        <Sheet title='투어·티켓 할인 쿠폰' onClose={close}>
          {state === 'loading' ? (
            <p role='status' className='mt-5 text-muted'>
              쿠폰을 불러오고 있어요.
            </p>
          ) : state === 'error' ? (
            <div className='mt-5'>
              <p role='alert' className='text-muted'>
                쿠폰을 불러오지 못했어요.
              </p>
              <button
                type='button'
                className='mt-2 min-h-10 font-semibold text-blue-ink underline'
                onClick={load}>
                다시 시도
              </button>
            </div>
          ) : state.length ? (
            <CouponList coupons={state} />
          ) : (
            <p role='status' className='mt-5 text-muted'>
              지금 사용할 수 있는 쿠폰이 없어요.
            </p>
          )}
        </Sheet>
      )}
    </>
  );
}

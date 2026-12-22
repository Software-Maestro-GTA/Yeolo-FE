/**
 * @file Booking.tsx
 * @description 웹 여행 예약 탭과 검색 조건을 관리하고 여로 로그인 후 마이리얼트립에 연결합니다.
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import type { BookingContext, BookingKind } from '@yeolo/common';
import { Header } from '@/components/Header';
import { Account, useSession } from '@/components/Planner/Account';
import { Icon } from '@/components/Planner/controls';
import { DateRangePicker } from '@/components/Planner/DateRangePicker';
import { formatDate } from '@/components/Planner/trip';
import { trackEvent } from '@/lib/analytics';
import { PlaceField } from './PlaceField';
import { TicketCoupons } from './TicketCoupons';
import { Results, ResultsLoading } from './Results';
import {
  createPlaceSearch,
  initialDraft,
  saveBooking,
  takeBooking,
  type Draft,
} from './search';
import { useBookingSearch } from './useBookingSearch';
import { bookingHref, parseBooking, type BookingSource } from './links';
import '../Planner/planner.css';
import './booking.css';

const tabs = {
  flight: {
    title: '항공권',
    image: '/planner/booking-flight.png',
    description: '내 일정에 맞는 왕복 항공권을 찾아보세요.',
  },
  hotel: {
    title: '호텔',
    image: '/about/booking-hotel.png',
    description: '여행지에서 머물기 좋은 숙소를 찾아보세요.',
  },
  ticket: {
    title: '투어·티켓',
    image: '/about/booking-ticket.png',
    description: '현지 투어부터 미술관 입장권까지 찾아보세요.',
  },
};
const destinations = [
  ['jeju', '제주', '대한민국'],
  ['paris', '파리', '프랑스'],
  ['bangkok', '방콕', '태국'],
  ['barcelona', '바르셀로나', '스페인'],
  ['bali', '발리', '인도네시아'],
];

function Hero({ kind }: { kind: BookingKind }) {
  return (
    <div className='reserve-hero'>
      <div>
        <h1>여행 예약</h1>
        <p>{tabs[kind].description}</p>
      </div>
      <div className='reserve-art' aria-hidden>
        <svg viewBox='0 0 420 180' fill='none'>
          <path
            d='M6 150C82 180 169 68 134 69C98 70 133 165 293 43C338 9 393 23 412 37'
            stroke='currentColor'
            strokeWidth='2.8'
            strokeLinecap='round'
            strokeDasharray='5 9'
          />
        </svg>
        <Image
          src='/planner/cloud.png'
          width={116}
          height={116}
          alt=''
          className='reserve-cloud-left'
        />
        <Image
          src='/planner/cloud.png'
          width={130}
          height={130}
          alt=''
          className='reserve-cloud-right'
        />
        <Image
          src={tabs[kind].image}
          width={210}
          height={210}
          alt=''
          className='reserve-art-main'
          priority
        />
      </div>
    </div>
  );
}

function DatesAndGuests({
  draft,
  update,
}: {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
}) {
  const [open, setOpen] = useState(false);
  const hotel = draft.kind === 'hotel';
  const { start } = draft;
  // 당일 왕복에서 호텔 탭으로 옮기면 체크아웃만 새로 선택합니다.
  const end = hotel && draft.end === start ? '' : draft.end;
  const endLabel = hotel ? '체크아웃' : '귀국일';
  return (
    <>
      <button
        type='button'
        className='reserve-field reserve-dates'
        aria-haspopup='dialog'
        onClick={() => setOpen(true)}>
        <span>
          {hotel ? '체크인' : '출발일'} – {endLabel}
          <Icon name='down' size={16} />
        </span>
        <strong>
          {start
            ? formatDate(start) + ' – ' + (end ? formatDate(end) : endLabel)
            : '날짜 선택'}
        </strong>
      </button>
      {open && (
        <DateRangePicker
          mode={hotel ? 'hotel' : 'flight'}
          dates={{ start, end }}
          onClose={() => setOpen(false)}
          select={(dates) => {
            update(dates);
            setOpen(false);
          }}
        />
      )}
      <div
        className='reserve-field reserve-adults'
        role='group'
        aria-label='성인 인원'>
        <span>성인</span>
        <div>
          <button
            type='button'
            aria-label='성인 줄이기'
            disabled={draft.adults <= 1}
            onClick={() => update({ adults: draft.adults - 1 })}>
            −
          </button>
          <output aria-live='polite'>{draft.adults}명</output>
          <button
            type='button'
            aria-label='성인 추가'
            onClick={() => update({ adults: draft.adults + 1 })}>
            +
          </button>
        </div>
      </div>
    </>
  );
}

function Ideas({
  choose,
}: {
  choose: (city: string, country: string) => void;
}) {
  return (
    <section
      className='site-container reserve-below'
      aria-labelledby='booking-ideas'>
      <h2 id='booking-ideas'>여행지로 빠르게 찾기</h2>
      <div className='reserve-ideas'>
        {destinations.map(([slug, city, country]) => (
          <button
            key={slug}
            type='button'
            onClick={() => choose(city, country)}
            aria-label={city + ' 여행지 선택'}>
            <Image
              src={'/images/dest-' + slug + '.png'}
              alt=''
              fill
              sizes='(max-width: 640px) 150px, 220px'
            />
            <span>
              <small>{country}</small>
              <strong>{city}</strong>
            </span>
            <Icon name='arrow' />
          </button>
        ))}
      </div>
    </section>
  );
}

interface Props {
  kind: BookingKind;
  context: BookingContext;
  source?: BookingSource;
  login?: 'success' | 'error' | 'cancelled';
  openPartner?: (url: string) => void;
}
const navigate = (url: string) => window.location.assign(url);

/** @returns 세션을 공유하는 예약 검색 화면. 결제는 검증된 제휴 링크로 연결한 뒤 진행합니다. */
export function Booking({
  kind: initialKind,
  context,
  source,
  login,
  openPartner = navigate,
}: Props) {
  const [draft, setDraft] = useState(() =>
    initialDraft(initialKind, context, source),
  );
  const [dialog, setDialog] = useState(false);
  const resetBooking = useCallback(() => {
    setDraft((previous) => initialDraft(previous.kind, {}, previous.source));
    const current = parseBooking(new URLSearchParams(window.location.search));
    history.replaceState(
      history.state,
      '',
      bookingHref(current.kind, {}, current.source),
    );
  }, []);
  const promptLogin = useCallback(() => {
    resetBooking();
    setDialog(true);
  }, [resetBooking]);
  const auth = useSession(promptLogin);
  const { setMessage, queryClient } = auth;
  const signedIn = !!auth.session?.user;
  const userId = auth.session?.user?.userId;
  const places = useMemo(
    () => createPlaceSearch(queryClient, userId),
    [queryClient, userId],
  );
  const { kind } = draft;
  const flight = kind === 'flight';
  const hotel = kind === 'hotel';
  const initialized = useRef(false);
  const booking = {
    booking_kind: kind,
    entry_source: draft.source ?? 'unknown',
  } as const;
  const search = useBookingSearch({
    places,
    onExpired: auth.expire,
    openPartner,
    booking,
  });
  const { clear } = search;

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    if (!login) {
      trackEvent('booking_open', {
        booking_kind: initialKind,
        entry_source: source ?? 'unknown',
      });
      return;
    }
    const saved = takeBooking();
    if (saved) setDraft(saved);
    history.replaceState(
      history.state,
      '',
      bookingHref(
        saved?.kind || initialKind,
        saved?.trip,
        saved?.source ?? source,
      ),
    );
    if (login === 'error') {
      setMessage('로그인을 완료하지 못했어요. 다시 시도해 주세요.');
      setDialog(true);
    }
  }, [login, initialKind, source, setMessage]);
  useEffect(() => {
    if (!signedIn) clear();
  }, [signedIn, clear]);

  function update(patch: Partial<Draft>) {
    clear();
    setDraft((previous) => ({ ...previous, ...patch }));
  }
  function switchTab(next: BookingKind) {
    if (next === kind) return;
    update({ kind: next });
    history.replaceState(
      history.state,
      '',
      bookingHref(next, draft.trip, draft.source),
    );
    trackEvent('booking_open', { ...booking, booking_kind: next });
  }
  function choose(city: string, country: string) {
    const trip = { keyword: city, country };
    const fields = initialDraft(kind, trip);
    update({
      trip,
      arrival: fields.arrival,
      region: fields.region,
      domestic: fields.domestic,
      keyword: city,
    });
    document
      .getElementById('booking-form')
      ?.scrollIntoView?.({ block: 'center' });
  }
  function openAccount() {
    setMessage('');
    setDialog(true);
  }
  const locationProps = { places, enabled: signedIn, onExpired: auth.expire };
  return (
    <>
      <Header
        active='booking'
        signedIn={auth.session ? signedIn : undefined}
        sessionFailed={auth.failed}
        onAccount={openAccount}
      />
      <main id='main-content' className='reserve' tabIndex={-1}>
        <div className='reserve-sky'>
          <div className='site-container'>
            <Hero kind={kind} />
            <div className='reserve-card' id='booking-form'>
              <div className='reserve-tabs' role='group' aria-label='예약 종류'>
                {(Object.keys(tabs) as BookingKind[]).map((key) => (
                  <button
                    key={key}
                    type='button'
                    aria-pressed={key === kind}
                    onClick={() => switchTab(key)}>
                    <Image
                      src={tabs[key].image}
                      width={40}
                      height={40}
                      alt=''
                    />
                    {tabs[key].title}
                  </button>
                ))}
              </div>
              <form
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!signedIn) {
                    openAccount();
                    return;
                  }
                  search.search(draft);
                }}>
                <div className='reserve-type'>
                  {flight ? (
                    <span>왕복</span>
                  ) : hotel ? (
                    <div role='group' aria-label='숙박 지역 구분'>
                      {[false, true].map((domestic) => (
                        <button
                          key={String(domestic)}
                          type='button'
                          aria-pressed={draft.domestic === domestic}
                          onClick={() => {
                            if (domestic !== draft.domestic)
                              update({ domestic, region: { text: '' } });
                          }}>
                          {domestic ? '국내' : '해외'}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span>투어 · 액티비티 · 입장권</span>
                  )}
                  {kind === 'ticket' && signedIn && (
                    <TicketCoupons onExpired={auth.expire} />
                  )}
                </div>
                <div className={'reserve-fields reserve-' + kind}>
                  {flight && (
                    <div className='reserve-route'>
                      <PlaceField
                        area='departure'
                        label='출발 공항'
                        placeholder='도시 또는 공항'
                        value={draft.departure}
                        select={(departure) => update({ departure })}
                        {...locationProps}
                      />
                      <PlaceField
                        area='arrival'
                        label='도착 공항'
                        placeholder='어디로 떠나세요?'
                        value={draft.arrival}
                        select={(arrival) => update({ arrival })}
                        {...locationProps}
                      />
                    </div>
                  )}
                  {hotel && (
                    <PlaceField
                      area='region'
                      label='숙박 지역'
                      placeholder='지역 또는 장소 이름'
                      value={draft.region}
                      select={(region) => update({ region })}
                      domestic={draft.domestic}
                      {...locationProps}
                    />
                  )}
                  {kind === 'ticket' ? (
                    <>
                      <label className='reserve-field'>
                        <span>도시 또는 상품명</span>
                        <input
                          type='search'
                          value={draft.keyword}
                          maxLength={100}
                          placeholder='어떤 여행을 즐기고 싶으세요?'
                          onChange={(event) =>
                            update({ keyword: event.target.value })
                          }
                        />
                      </label>
                      <div
                        className='reserve-examples'
                        role='group'
                        aria-label='검색어 예시'>
                        <span>예시</span>
                        {['파리', '미술관', '야경 투어'].map((keyword) => (
                          <button
                            type='button'
                            key={keyword}
                            onClick={() => update({ keyword })}>
                            {keyword}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <DatesAndGuests draft={draft} update={update} />
                  )}
                  <button
                    type='submit'
                    className='reserve-submit'
                    disabled={!!search.busy || (!auth.session && !auth.failed)}>
                    <Icon name='search' />
                    {search.busy === 'search'
                      ? '검색 중…'
                      : tabs[kind].title + ' 검색'}
                  </button>
                </div>
                {search.error && !search.result && (
                  <div role='alert' className='reserve-error'>
                    {search.error}
                    {flight && (
                      <a
                        href='https://www.myrealtrip.com/'
                        rel='noopener noreferrer'
                        onClick={() =>
                          trackEvent('booking_partner_opened', {
                            ...booking,
                            link_type: 'partner_home',
                          })
                        }
                        target='_blank'>
                        마이리얼트립에서 직접 찾기 ↗
                      </a>
                    )}
                  </div>
                )}
              </form>
              <span className='reserve-partner'>마이리얼트립 제휴 광고</span>
            </div>
            {!signedIn && auth.session && (
              <p className='reserve-note'>로그인 후 검색할 수 있어요.</p>
            )}
            {auth.message && !dialog && (
              <p role='status' className='text-center'>
                {auth.message}
              </p>
            )}
          </div>
        </div>
        {search.result ? (
          <Results {...search} />
        ) : !flight && search.busy === 'search' ? (
          <ResultsLoading />
        ) : (
          <Ideas choose={choose} />
        )}
      </main>
      {dialog && (
        <Account
          from='booking'
          auth={auth}
          onLogin={() => saveBooking(draft)}
          onClose={() => {
            setMessage('');
            setDialog(false);
          }}
          onSignOut={() => {
            clear();
            resetBooking();
            setDialog(false);
          }}
        />
      )}
    </>
  );
}

/**
 * @file TripFields.tsx
 * @description 국가·도시 검색, 달력 범위 선택, 원화 예산 조절과 추천 여행지를 제공합니다.
 */
'use client';

import Image from 'next/image';
import { useState } from 'react';
import { DateRangePicker } from './DateRangePicker';
import {
  useCountries,
  useDestinations,
  usePrefetchCountries,
} from './useLocations';
import { Sheet, Icon } from './controls';
import {
  dateKey,
  formatDate,
  budgetLimits,
  money,
  type Destination,
  type Draft,
} from './trip';

const picks: Destination[][] = [
  [
    { country: '일본', city: '도쿄' },
    { country: '프랑스', city: '파리' },
    { country: '태국', city: '방콕' },
    { country: '대한민국', city: '제주' },
    { country: '베트남', city: '다낭' },
  ],
  [
    { country: '이탈리아', city: '로마' },
    { country: '일본', city: '오사카' },
    { country: '미국', city: '뉴욕' },
    { country: '대한민국', city: '부산' },
    { country: '스페인', city: '바르셀로나' },
  ],
  [
    { country: '태국', city: '치앙마이' },
    { country: '영국', city: '런던' },
    { country: '일본', city: '교토' },
    { country: '베트남', city: '하노이' },
    { country: '체코', city: '프라하' },
  ],
];
type PickerProps = { onClose: () => void };
function Places({
  select,
  onClose,
}: PickerProps & { select: (place: Destination) => void }) {
  const [country, setCountry] = useState('');
  const [query, setQuery] = useState('');
  const term = query.trim();
  const countries = useCountries();
  const { items, failed, retry } = useDestinations(country, term);
  const popular = !term && !country;
  const visible = popular ? picks.flat() : items;
  return (
    <Sheet title='어디로 떠날까요?' onClose={onClose} wide>
      <label className='place-search'>
        <Icon name='search' />
        <input
          type='search'
          aria-label='국가, 도시명 검색'
          placeholder='국가, 도시명 검색'
          maxLength={100}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className='place-lists'>
        <div aria-label='국가' className='place-countries'>
          {['', ...(countries.items ?? [])].map((name) => (
            <button
              type='button'
              key={name}
              aria-pressed={!term && name === country}
              onClick={() => {
                setQuery('');
                setCountry(name);
              }}>
              {name || '인기'}
            </button>
          ))}
          {countries.failed && (
            <button type='button' onClick={countries.retry}>
              국가 다시 불러오기
            </button>
          )}
        </div>
        <div key={term || country} aria-label='도시' className='place-cities'>
          {failed && (
            <button type='button' onClick={retry}>
              여행지 다시 불러오기
            </button>
          )}
          {!visible ? (
            !failed && <p role='status'>여행지를 찾고 있어요…</p>
          ) : visible.length ? (
            visible.map((place) => (
              <button
                key={place.country + '-' + place.city}
                type='button'
                onClick={() => select(place)}>
                {place.city} <span>{place.country}</span>
              </button>
            ))
          ) : (
            <p>일치하는 도시가 없어요.</p>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function Budget({
  budget,
  select,
  onClose,
}: PickerProps & { budget: number; select: (n: number) => void }) {
  const [amount, setAmount] = useState(budget);
  return (
    <Sheet title='이번 여행 예산은 얼마인가요?' onClose={onClose}>
      <p className='text-sm text-muted'>1인 기준 여행 전체 예산</p>
      <output htmlFor='budget' className='plan-amount'>
        총 {money(amount)}
      </output>
      <input
        id='budget'
        type='range'
        aria-label='여행 예산'
        aria-valuetext={money(amount)}
        value={amount}
        {...budgetLimits}
        onChange={(e) => setAmount(e.target.valueAsNumber)}
      />
      <div className='flex justify-between text-sm text-muted'>
        <span>50만원</span>
        <span>1,000만원</span>
      </div>
      <div className='flex flex-wrap gap-2 my-6'>
        {[100, 200, 300, 500].map((n) => (
          <button
            key={n}
            type='button'
            className='plan-chip'
            aria-pressed={amount === n * 10000}
            onClick={() => setAmount(n * 10000)}>
            {n}만원
          </button>
        ))}
      </div>
      <button
        type='button'
        className='plan-primary'
        onClick={() => select(amount)}>
        예산 선택
      </button>
    </Sheet>
  );
}

/** @returns 웹에서는 가로로, 좁은 화면에서는 세로로 배치하는 여행 조건 입력 폼 */
export function TripFields({
  draft,
  update,
  onCreate,
}: {
  draft: Draft;
  update: (value: Draft) => void;
  onCreate: () => void;
}) {
  usePrefetchCountries();
  const [dialog, setDialog] = useState<
    'destination' | 'dates' | 'budget' | null
  >(null);
  const [group, setGroup] = useState(0);
  const close = () => setDialog(null);
  const change = (values: Partial<Draft>) => {
    update({ ...draft, ...values });
    close();
  };
  const { destination, start, end, budget } = draft;
  const fields = [
    {
      id: 'destination',
      title: '여행지',
      icon: 'plane',
      value: destination ? destination.country + ' · ' + destination.city : '',
      placeholder: '국가와 도시 선택',
    },
    {
      id: 'dates',
      title: '여행 날짜',
      icon: 'calendar',
      value: start && end ? formatDate(start) + ' – ' + formatDate(end) : '',
      placeholder: '출발일 – 도착일',
    },
    {
      id: 'budget',
      title: '여행 예산',
      icon: 'budget',
      value: '총 ' + money(budget),
      placeholder: '',
    },
  ] as const;
  return (
    <>
      <form
        className='trip-form'
        onSubmit={(e) => {
          e.preventDefault();
          if (!destination) setDialog('destination');
          else if (!start || !end || start < dateKey(new Date()))
            setDialog('dates');
          else onCreate();
        }}>
        <div className='trip-inputs'>
          {fields.map(({ id, title, icon, value, placeholder }) => (
            <button
              key={id}
              type='button'
              className='trip-field'
              aria-haspopup='dialog'
              onClick={() => setDialog(id)}>
              <span className='trip-label'>
                <Image
                  src={`/planner/${icon}.svg`}
                  width={19}
                  height={19}
                  alt=''
                />
                {title}
                {id === 'budget' && <small>(1인 기준)</small>}
              </span>
              <span className='trip-value'>
                <span className={!value ? 'trip-placeholder' : ''}>
                  {value || placeholder}
                </span>
                <Icon name='down' size={18} />
              </span>
            </button>
          ))}
          <button type='submit' className='plan-primary trip-submit'>
            <Icon name='sparkle' size={22} />
            여행 코스 만들기
          </button>
        </div>
        <div className='trip-picks'>
          <span>추천 여행지</span>
          {picks[group].map((place) => (
            <button
              type='button'
              className='plan-chip'
              key={place.city}
              aria-pressed={
                destination?.country === place.country &&
                destination.city === place.city
              }
              onClick={() => change({ destination: place })}>
              {place.city}
            </button>
          ))}
          <button
            type='button'
            className='plan-circle'
            aria-label='다른 여행지 추천'
            onClick={() => setGroup((group + 1) % picks.length)}>
            <Icon name='refresh' size={17} />
          </button>
        </div>
      </form>
      {dialog === 'destination' && (
        <Places
          onClose={close}
          select={(destination) => change({ destination })}
        />
      )}
      {dialog === 'dates' && (
        <DateRangePicker
          mode='trip'
          dates={{ start, end }}
          onClose={close}
          select={change}
        />
      )}
      {dialog === 'budget' && (
        <Budget
          budget={budget}
          onClose={close}
          select={(budget) => change({ budget })}
        />
      )}
    </>
  );
}

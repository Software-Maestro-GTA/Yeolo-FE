/**
 * @file DateRangePicker.tsx
 * @description 코스 생성과 항공권·호텔 검색에서 기간을 선택하고 확정한 날짜만 전달합니다.
 */
'use client';

import { useState } from 'react';
import { bookingToday, calculateTotalDays } from '@yeolo/common';
import { Sheet, Icon } from './controls';
import { dateKey, duration, formatDate, maxDays, type Dates } from './trip';

interface Props {
  mode: 'trip' | 'flight' | 'hotel';
  dates: Dates;
  onClose: () => void;
  select: (dates: Dates) => void;
}

/**
 * @param props 화면별 날짜 기준과 기존 기간, 취소 및 선택 콜백
 * @returns 코스는 최대 29일, 호텔은 1박 이상으로 제한하는 기간 선택창
 */
export function DateRangePicker({ mode, dates, onClose, select }: Props) {
  const hotel = mode === 'hotel';
  const trip = mode === 'trip';
  const today = trip ? dateKey(new Date()) : bookingToday();
  const now = new Date(today + 'T12:00:00');
  const [{ start, end }, setRange] = useState(
    dates.start < today ? { start: '', end: '' } : dates,
  );
  const [month, setMonth] = useState(
    () => new Date((start || today).slice(0, 7) + '-01T12:00:00'),
  );
  const year = month.getFullYear(),
    index = month.getMonth();
  const move = (by: number) => setMonth(new Date(year, index + by, 1));
  const distance = (year - now.getFullYear()) * 12 + index - now.getMonth();
  const [warning, setWarning] = useState('');
  const days = calculateTotalDays(start, end);

  function guidance() {
    if (warning) return warning;
    if (mode === 'flight' && days === 1) return '당일 왕복';
    if (days) return hotel ? `${days - 1}박` : duration(days);
    if (hotel)
      return start
        ? formatDate(start) + ' 체크인 · 체크아웃 선택'
        : '체크인 날짜를 선택해 주세요.';
    return start
      ? formatDate(start) + ' 출발 · 돌아오는 날 선택'
      : '출발일을 선택해 주세요.';
  }

  function confirmLabel() {
    if (days) return formatDate(start) + ' – ' + formatDate(end) + ' 선택';
    if (!start) return '날짜 선택';
    if (hotel) return '체크아웃 선택';
    return trip ? '당일치기로 선택' : '당일 왕복으로 선택';
  }

  function choose(day: string) {
    setWarning('');
    if (!start || day < start || end) {
      setRange({ start: day, end: '' });
      return;
    }
    if (hotel && day === start) {
      setWarning('체크아웃은 체크인 다음 날부터 가능해요.');
      return;
    }
    if (trip && (calculateTotalDays(start, day) ?? 0) > maxDays) {
      setWarning(`여행은 최대 ${maxDays}일까지 선택할 수 있어요.`);
      return;
    }
    setRange({ start, end: day });
  }
  return (
    <Sheet
      title={hotel ? '언제 머무시나요?' : '언제 떠나시나요?'}
      onClose={onClose}>
      <div className='plan-month'>
        <button
          type='button'
          aria-label='이전 달'
          className='plan-circle'
          disabled={distance <= 0}
          onClick={() => move(-1)}>
          <Icon name='back' />
        </button>
        <strong aria-live='polite'>
          {year}년 {index + 1}월
        </strong>
        <button
          type='button'
          aria-label='다음 달'
          className='plan-circle'
          disabled={trip && distance >= 23}
          onClick={() => move(1)}>
          <Icon name='next' />
        </button>
      </div>
      <div className='plan-grid'>
        {Array.from('일월화수목금토', (d) => (
          <span key={d}>{d}</span>
        ))}
        {Array.from({ length: month.getDay() }, (_, i) => (
          <i key={i} />
        ))}
        {Array.from(
          { length: new Date(year, index + 1, 0).getDate() },
          (_, i) => {
            const date = dateKey(new Date(year, index, i + 1));
            return (
              <button
                key={date}
                type='button'
                aria-label={date}
                aria-pressed={date === start || date === end}
                className={date > start && date < end ? 'plan-between' : ''}
                disabled={date < today}
                onClick={() => choose(date)}>
                {i + 1}
              </button>
            );
          },
        )}
      </div>
      <div className='plan-month text-sm text-muted'>
        <span aria-live='polite'>{guidance()}</span>
        <button
          type='button'
          className='underline'
          onClick={() => {
            setRange({ start: '', end: '' });
            setWarning('');
          }}>
          초기화
        </button>
      </div>
      <button
        type='button'
        className='plan-primary'
        disabled={!start || (hotel && !end)}
        onClick={() => select({ start, end: end || start })}>
        {confirmLabel()}
      </button>
    </Sheet>
  );
}

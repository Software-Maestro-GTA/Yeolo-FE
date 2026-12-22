/**
 * @file StopCard.tsx
 * @description 앱 UI v3와 동일한 방문 순서, 메모, 추천 이유, 장소 핀과 도착지 길찾기 카드.
 */
import Image from 'next/image';
import {
  getGoogleMapsUrl,
  getPlaceCategoryLabel,
  type ItineraryPlace,
  type ItineraryStop,
} from '@yeolo/common';

interface StopCardProps {
  stop: ItineraryStop;
  previous?: ItineraryPlace;
}

/** 선택한 날에 속하는 직전 장소가 있을 때만 도착지 길찾기를 제공합니다. */
export function StopCard({ stop, previous }: StopCardProps) {
  const { place, sequence, stayMinutes, cost, arrivalTime } = stop;
  const name = place.placeName || '장소명 없음';
  const search = getGoogleMapsUrl([place]);
  const route = previous ? getGoogleMapsUrl([previous, place]) : null;
  const category = getPlaceCategoryLabel(place.category);
  const reason = stop.reason?.trim();
  const memo = stop.memo?.trim();
  const tips = [
    { text: reason, icon: 'reason', label: '추천 이유' },
    { text: memo !== reason && memo, icon: 'memo', label: '여행 팁' },
  ];
  const action =
    'grid size-11 shrink-0 place-items-center rounded-xl transition hover:bg-surface';
  return (
    <li className='rounded-2xl bg-white px-5 pb-5 pt-3'>
      <div className='-mr-2 flex items-center'>
        <span className='mr-2 flex size-4 shrink-0 items-center justify-center bg-[url(/planner/detail/sequence-circle.svg)] text-xs font-bold text-white'>
          {sequence}
        </span>
        <h3 className='flex-1 py-2 text-base font-semibold leading-snug md:text-lg'>
          {search ? (
            <a
              href={search}
              target='_blank'
              rel='noopener noreferrer'
              className='hover:text-blue-ink'>
              {name}
            </a>
          ) : (
            name
          )}
        </h3>
        {route && (
          <a
            href={route}
            target='_blank'
            rel='noopener noreferrer'
            className={action}
            title='이전 장소에서 길찾기'
            aria-label={`${previous?.placeName || '이전 장소'}에서 ${name}까지 길찾기`}>
            <svg
              width='24'
              height='24'
              viewBox='0 0 24 24'
              className='fill-accent'
              aria-hidden>
              <path
                fillRule='evenodd'
                d='M10.6 2.1a2 2 0 0 1 2.8 0l8.5 8.5a2 2 0 0 1 0 2.8l-8.5 8.5a2 2 0 0 1-2.8 0l-8.5-8.5a2 2 0 0 1 0-2.8ZM14 6.5 18 10.5 14 14.5v-3H10V16H8v-5a1.5 1.5 0 0 1 1.5-1.5H14Z'
              />
            </svg>
          </a>
        )}
        {search && (
          <a
            href={search}
            target='_blank'
            rel='noopener noreferrer'
            className={action}
            title='Google 지도에서 보기'
            aria-label={`${name} 지도에서 보기`}>
            <Image
              src='/planner/detail/map-pin.png'
              width={21}
              height={21}
              alt=''
              unoptimized
            />
          </a>
        )}
      </div>
      <ul className='mb-1 flex flex-wrap gap-x-2 gap-y-1 text-sm text-muted [&>li+li]:border-l [&>li+li]:border-card-border [&>li+li]:pl-2'>
        {arrivalTime && <li>{arrivalTime} 도착</li>}
        {category && <li>{category}</li>}
        {stayMinutes > 0 && <li>{stayMinutes}분</li>}
        {cost != null && <li>₩{cost.toLocaleString('ko-KR')}</li>}
      </ul>
      {tips.map(
        ({ text, icon, label }) =>
          text && (
            <p
              key={icon}
              className='mt-2 flex items-start gap-3 rounded-md bg-surface px-3 py-2.5 text-sm leading-relaxed'>
              <Image
                src={`/planner/detail/${icon}.svg`}
                alt={label}
                width={18}
                height={18}
                className='mt-0.5 shrink-0'
              />
              <span>{text}</span>
            </p>
          ),
      )}
    </li>
  );
}

/**
 * @file DayMap.tsx
 * @description 선택한 일차의 지도와 Google 지도 링크를 렌더링하며 서명 URL은 그대로 사용합니다.
 */
'use client';

import { useState } from 'react';
import Image from 'next/image';
import {
  getCourseDayMapLinks,
  getCourseDayPlaceListUrl,
  getCourseMapImageUrl,
  type ItineraryDay,
} from '@yeolo/common';
import { ArrowRightIcon, MapPinIcon } from '@/components/Icons';

interface DayMapProps {
  day: ItineraryDay;
  coverImageUrl?: string;
  city: string;
}

/**
 * @param props 지도에 표시할 일차와 도시, 지도 부재 시 사용할 도시 사진
 * @returns 날짜별 지도와 방문지 전체 또는 구간별 외부 링크
 */
export function DayMap({ day, city, coverImageUrl }: DayMapProps) {
  const [failed, setFailed] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const map = failed ? null : getCourseMapImageUrl(day.mapImageUrl);
  const cover =
    !coverFailed &&
    (coverImageUrl?.startsWith('/images/') ||
    coverImageUrl?.startsWith('/planner/')
      ? coverImageUrl
      : getCourseMapImageUrl(coverImageUrl));
  const list = getCourseDayPlaceListUrl(day.stops);
  const label = `Google 지도에서 ${day.day}일차 방문지 보기`;
  const links = list
    ? [{ url: list, label }]
    : getCourseDayMapLinks(day.stops).map(({ url, first, last }, _, all) => ({
        url,
        label:
          all.length === 1
            ? label
            : `Google 지도 · ${first === last ? first : first + '–' + last}번째 장소`,
      }));
  if (!map && !cover && !links.length) return null;
  const image = map ? (
    <Image
      src={map}
      unoptimized
      alt={`${day.day}일차 여행 지도`}
      width={1280}
      height={640}
      className='aspect-[2/1] w-full rounded-2xl object-contain'
      onError={() => setFailed(true)}
    />
  ) : (
    cover && (
      <Image
        src={cover}
        unoptimized={!cover.startsWith('/')}
        sizes='(max-width: 767px) 100vw, 420px'
        alt={city}
        width={800}
        height={400}
        className='aspect-[2/1] w-full rounded-2xl object-cover'
        onError={() => setCoverFailed(true)}
      />
    )
  );
  return (
    <div className='grid min-w-0 grid-cols-1 gap-3'>
      {links.length !== 1 && image}
      <div className='flex flex-wrap gap-2 empty:hidden'>
        {links.map(({ url, label }, index) => (
          <a
            key={index}
            href={url}
            target='_blank'
            rel='noopener noreferrer'
            aria-label={label}
            className='group grid min-w-0 flex-auto grid-cols-1 gap-3 rounded-2xl'>
            {links.length === 1 && image}
            <span className='flex min-h-11 items-center justify-center gap-2 rounded-xl bg-bg-soft px-3 text-sm font-semibold text-blue-ink transition group-hover:bg-mint-light'>
              <MapPinIcon className='size-4' aria-hidden />
              {label}
              <ArrowRightIcon className='size-4 -rotate-45' aria-hidden />
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

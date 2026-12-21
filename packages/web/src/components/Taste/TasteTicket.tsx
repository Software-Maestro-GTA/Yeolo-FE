/**
 * @file TasteTicket.tsx
 * @description 사진 분석의 요약, 성향별 지표와 추천 여행지를 여행 티켓 형태로 표시합니다.
 */
'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  getTasteRecord,
  type TasteProfile,
  type TasteProfileTypeItem,
  type TasteRecommendCity,
} from '@yeolo/common';
import { initialDraft, saveForLogin } from '@/components/Planner/trip';
import { Icon } from '@/components/Planner/controls';

function Spectrum({ item }: { item: TasteProfileTypeItem }) {
  const record = getTasteRecord(item);
  if (record) {
    return (
      <li className='taste-axis'>
        <strong>{record.label}</strong>
        <div>{record.value}</div>
      </li>
    );
  }
  // 사진 요약 API가 내려주는 0~100은 성향 축의 위치로, 확률이 아닙니다.
  const position = Math.max(0, Math.min(100, item.score));
  return (
    <li className='taste-axis'>
      <strong>{item.typeName}</strong>
      <div>
        <span>{item.lowName}</span>
        <div
          role='meter'
          aria-label={item.typeName}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={position}
          aria-valuetext={`${item.lowName} 0에서 ${item.highName} 100 사이 ${position}`}>
          <i style={{ left: position + '%' }} />
        </div>
        <span>{item.highName}</span>
      </div>
    </li>
  );
}

function Destination({ city }: { city: TasteRecommendCity }) {
  const [failed, setFailed] = useState(false);
  const image =
    !failed && city.imageUrl?.startsWith('https://') ? city.imageUrl : null;
  return (
    <section className='taste-city' aria-label='추천 여행지'>
      <div className={image ? 'taste-cover' : 'taste-cover taste-map'}>
        <Image
          src={image || '/planner/map.png'}
          fill
          sizes='(max-width: 800px) 90vw, 400px'
          alt=''
          referrerPolicy='no-referrer'
          unoptimized={!!image}
          onError={() => setFailed(true)}
        />
      </div>
      <p className='taste-label'>추천 여행지</p>
      <h3>
        {city.countryName} · {city.cityName}
      </h3>
      {city.reason && <p>{city.reason}</p>}
      <Link
        href='/'
        className='taste-action'
        onNavigate={() =>
          saveForLogin(
            {
              ...initialDraft,
              destination: { country: city.countryName, city: city.cityName },
            },
            false,
          )
        }>
        이 여행지로 코스 만들기 <Icon name='arrow' />
      </Link>
    </section>
  );
}

/**
 * @param props 현재 로그인한 계정의 여행 취향 요약
 * @returns 응답 순서를 유지한 취향 지표와 추천 도시가 있을 때만 표시하는 코스 진입점
 */
export function TasteTicket({ profile }: { profile: TasteProfile }) {
  const { intro, hashtags, types, recommendCity } = profile;
  const hasCity = !!(
    recommendCity?.countryName?.trim() && recommendCity.cityName?.trim()
  );
  return (
    <article className={'taste-ticket' + (hasCity ? ' taste-split' : '')}>
      <div className='taste-summary'>
        <h2>{intro}</h2>
        <ul className='taste-tags' aria-label='여행 취향 키워드'>
          {hashtags.map((tag) => (
            <li key={tag}>{tag.startsWith('#') ? tag : '#' + tag}</li>
          ))}
        </ul>
        <ul className='taste-axes' aria-label='여행 성향'>
          {types.map((item) => (
            <Spectrum key={item.typeCode} item={item} />
          ))}
        </ul>
      </div>
      {hasCity && (
        <Destination key={recommendCity.imageUrl} city={recommendCity} />
      )}
    </article>
  );
}

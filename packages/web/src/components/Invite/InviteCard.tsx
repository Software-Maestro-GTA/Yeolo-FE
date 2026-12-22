/**
 * @file InviteCard.tsx
 * @description 초대된 여행의 대표 사진, 초대한 사람, 여행 기간과 링크 기한을 표시합니다.
 */
import type { ReactNode } from 'react';
import {
  formatYYYYMMDD,
  type ShareLinkDetailResponseData,
} from '@yeolo/common';
import { MapPinIcon, CalendarCheckIcon } from '@/components/Icons';
import { duration } from '@/components/Planner/trip';
import { InviteImage } from './InviteImage';

export interface InviteCardProps {
  data: ShareLinkDetailResponseData;
  children?: ReactNode;
  className?: string;
}

export function InviteCard({
  data,
  children,
  className = '',
}: InviteCardProps) {
  const { course, inviter, expiresAt } = data;
  const name = inviter.displayName?.trim();
  return (
    <article
      className={'invite-card ' + className}
      aria-labelledby='invite-course-title'>
      <div className='invite-cover'>
        <InviteImage
          src={course.coverImageUrl}
          alt={course.destinationCity + ' 코스 대표 사진'}
        />
        <span className='invite-destination'>
          <MapPinIcon className='size-4 shrink-0' aria-hidden />
          {course.destinationCountry} {course.destinationCity}
        </span>
      </div>
      <div className='invite-body'>
        <div className='invite-sender'>
          <div className='invite-avatar'>
            <InviteImage
              avatar
              src={inviter.profileImageUrl}
              alt={name || '여행자'}
            />
          </div>
          <p>
            {name
              ? name + '님이 여행 코스에 초대했습니다!'
              : '여행 코스에 초대받았습니다!'}
          </p>
        </div>
        <h1 id='invite-course-title'>{course.title}</h1>
        <dl className='invite-facts'>
          <div>
            <dt>
              <CalendarCheckIcon className='size-4' aria-hidden />
              출발일
            </dt>
            <dd>
              <time dateTime={course.startDate}>{course.startDate}</time>
            </dd>
          </div>
          <div>
            <dt>
              <svg
                aria-hidden
                width='16'
                height='16'
                viewBox='0 0 24 24'
                fill='none'
                stroke='currentColor'
                strokeWidth='1.8'
                strokeLinecap='round'>
                <circle cx='12' cy='12' r='9' />
                <path d='M12 7v5l3 2' />
              </svg>
              여행 기간
            </dt>
            <dd>{duration(course.totalDays)}</dd>
          </div>
        </dl>
        {children}
        {expiresAt && (
          <p className='invite-expiry'>
            이 초대 링크는{' '}
            <time dateTime={expiresAt}>{formatYYYYMMDD(expiresAt)}</time>까지
            유효해요.
          </p>
        )}
      </div>
    </article>
  );
}

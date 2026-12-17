/**
 * @file InviteContent.tsx
 * @description 초대된 일정을 먼저 보여주고 앱 열기와 설치 경로를 한곳에 제공합니다.
 */
import Image from 'next/image';
import type { ShareLinkDetailResponseData } from '@yeolo/common';
import { InviteCard } from './InviteCard';
import { DeepLinkBridge } from './DeepLinkBridge';
import { StoreDownloadCTA } from './StoreDownloadCTA';
import './invite.css';

interface InviteContentProps {
  data: ShareLinkDetailResponseData;
  shareToken: string;
}

export function InviteContent({ data, shareToken }: InviteContentProps) {
  return (
    <div className='invite-layout'>
      <div className='invite-wrap'>
        <div className='invite-heading'>
          <Image
            alt=''
            src='/about/booking-ticket.png'
            width={64}
            height={64}
          />
          <p>여행 코스 초대장</p>
        </div>
        <div className='invite-sky' aria-hidden>
          <Image
            alt=''
            src='/planner/cloud.png'
            width={1024}
            height={1024}
            sizes='132px'
          />
          <Image
            alt=''
            src='/planner/booking-flight.png'
            width={1024}
            height={1024}
            sizes='156px'
          />
        </div>
        <InviteCard data={data}>
          <DeepLinkBridge shareToken={shareToken} />
        </InviteCard>
        <StoreDownloadCTA shareToken={shareToken} />
      </div>
    </div>
  );
}

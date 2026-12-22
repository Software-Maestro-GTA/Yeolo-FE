/**
 * @file HeroSection.tsx
 * @description 여로 앱의 홈 화면과 스토어 및 웹 코스 만들기 진입점을 소개합니다.
 */
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRightIcon } from '@/components/Icons';
import { StoreButtons } from '@/components/StoreButtons/StoreButtons';
import { ProductPreview } from '@/components/ProductPreview/ProductPreview';

export function HeroSection() {
  return (
    <section className='about-hero' aria-labelledby='hero-title'>
      <div className='site-container about-hero-inner'>
        <div className='about-copy'>
          <h1 id='hero-title'>
            나도 몰랐던
            <br />내 안의 <span>여행 취향.</span>
          </h1>
          <p>
            여행지와 날짜, 예산을 고르면
            <br />
            여로가 내 취향에 맞는 코스를 만들어 드려요.
          </p>
          <StoreButtons compact />
          <Link className='about-start' href='/'>
            웹에서 코스 만들기 <ArrowRightIcon aria-hidden className='size-5' />
          </Link>
        </div>
        <div className='about-scene'>
          <svg
            aria-hidden
            viewBox='0 0 600 590'
            fill='none'
            className='flight-trail'>
            <path
              d='M3 325 C 112 308 129 151 65 201 S 187 386 476 123'
              stroke='currentColor'
              strokeWidth='2.5'
              strokeDasharray='5 10'
              strokeLinecap='round'
            />
          </svg>
          <Image
            className='about-cloud far'
            src='/planner/cloud.png'
            alt=''
            width={1024}
            height={1024}
            sizes='104px'
          />
          <ProductPreview />
          <Image
            className='about-cloud near'
            src='/planner/cloud.png'
            alt=''
            width={1024}
            height={1024}
            sizes='138px'
          />
          <Image
            className='about-plane'
            src='/planner/booking-flight.png'
            alt=''
            width={1024}
            height={1024}
            sizes='180px'
            priority
          />
          <Image
            className='about-pin'
            src='/planner/map-marker.png'
            alt=''
            width={1024}
            height={1024}
            sizes='138px'
            priority
          />
        </div>
      </div>
      <a
        className='about-explore'
        href='#how-it-works'
        aria-label='여로와 여행하는 방법'>
        <svg width='30' height='30' viewBox='0 0 24 24' fill='none' aria-hidden>
          <path
            d='m6 9 6 6 6-6'
            stroke='currentColor'
            strokeWidth='1.8'
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        </svg>
      </a>
    </section>
  );
}

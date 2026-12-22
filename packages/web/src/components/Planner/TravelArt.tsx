/**
 * @file TravelArt.tsx
 * @description 홈과 여행지 탐색 상단에서 공통으로 쓰는 여로 여행 일러스트입니다.
 */
import Image from 'next/image';

/** @returns 구름과 비행기, 지도를 조합한 장식용 이미지 */
export function TravelArt() {
  return (
    <div className='travel-art' aria-hidden='true'>
      <svg viewBox='0 0 500 220' fill='none'>
        <path
          d='M93 175C174 181 291 57 218 71C148 85 247 219 380 83'
          stroke='currentColor'
          strokeLinecap='round'
          strokeWidth='2.7'
          strokeDasharray='5 9'
        />
      </svg>
      <Image
        src='/planner/cloud.png'
        alt=''
        width={1024}
        height={1024}
        className='plan-cloud small'
        sizes='90px'
      />
      <Image
        src='/planner/cloud.png'
        alt=''
        width={1024}
        height={1024}
        className='plan-cloud large'
        sizes='128px'
      />
      <Image
        src='/planner/map.png'
        alt=''
        width={1024}
        height={1024}
        className='plan-map'
        sizes='(max-width: 540px) 22vw, (max-width: 1200px) 15vw, 178px'
      />
      <Image
        src='/planner/map-marker.png'
        alt=''
        width={1024}
        height={1024}
        className='plan-marker'
        sizes='(max-width: 540px) 11vw, (max-width: 1200px) 7vw, 90px'
      />
      <Image
        src='/planner/booking-flight.png'
        alt=''
        width={1024}
        height={1024}
        className='plan-flight'
        sizes='(max-width: 540px) 31vw, (max-width: 1200px) 19vw, 214px'
        priority
      />
    </div>
  );
}

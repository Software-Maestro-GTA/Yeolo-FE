/**
 * @file ExampleCard.tsx
 * @description 홈과 여행지 탐색에 같은 기간·예상 경비와 추천 코스 링크를 표시합니다.
 */
import Image from 'next/image';
import Link from 'next/link';
import type { Example } from './examples';
import { duration } from './trip';
import { Icon } from './controls';

/** @param props 공개 예시 정보와 탐색용 주제 표시 여부, 홈에서 이동 시 조건 보관 동작 */
export function ExampleCard({
  item,
  explore,
  onOpen,
}: {
  item: Example;
  explore?: boolean;
  onOpen?: () => void;
}) {
  return (
    <Link
      href={item.path}
      prefetch={false}
      className='example-card'
      onNavigate={onOpen}
      aria-label={`${item.destinationCity} ${duration(item.totalDays)}${explore ? ' ' + item.theme : ''} 예상 경비 ₩${item.totalCost.toLocaleString('ko-KR')} 코스 보기`}>
      <span className='example-photo'>
        <Image
          src={item.coverImageUrl}
          alt=''
          fill
          loading='lazy'
          sizes={
            explore
              ? '(max-width: 639px) 95vw, (max-width: 1023px) 48vw, 380px'
              : '(max-width: 540px) 76vw, (max-width: 700px) 48vw, (max-width: 940px) 32vw, (max-width: 1200px) 24vw, 290px'
          }
        />
        <span>{duration(item.totalDays)}</span>
      </span>
      <span className='example-name'>
        {item.destinationCity} <span>{item.destinationCountry}</span>
        <Icon name='arrow' />
      </span>
      {explore && (
        <span className='mt-2 text-base font-medium'>{item.theme}</span>
      )}
      <span className='example-desc'>
        예상 경비 ₩{item.totalCost.toLocaleString('ko-KR')}
      </span>
    </Link>
  );
}

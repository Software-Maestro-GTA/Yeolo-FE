/**
 * @file ProductPreview.tsx
 * @description UI v3 홈의 취향 분석, 코스 만들기, 최근 일정과 예약 메뉴를 소개하는 휴대폰 모형입니다.
 */
import Image from 'next/image';
import styles from './ProductPreview.module.css';

const bookings = [
  ['항공', '/planner/booking-flight.png'],
  ['숙소', '/about/booking-hotel.png'],
  ['티켓', '/about/booking-ticket.png'],
] as const;

/** 앱 HomeFeatureArtwork와 같은 레이어를 카드 폭에 맞춰 표시합니다. */
function FeatureArt({ taste = false }: { taste?: boolean }) {
  return (
    <div className={styles.art}>
      {taste ? (
        <>
          <Image
            alt=''
            className={styles.phoneShadow}
            src='/about/phone-shadow.png'
            width={102}
            height={55}
          />
          <Image
            alt=''
            className={styles.handset}
            src='/about/phone.png'
            width={118}
            height={118}
          />
          <Image
            alt=''
            className={styles.lens}
            src='/about/magnifier.png'
            width={78}
            height={78}
          />
          <Image
            alt=''
            className={styles.bubble}
            src='/about/bubble.png'
            width={59}
            height={59}
          />
          <Image
            alt=''
            className={styles.smallBubble}
            src='/about/bubble.png'
            width={50}
            height={50}
          />
          {[1, 2, 3, 4].map((n) => (
            <i key={n} className={styles['line' + n]}>
              <Image alt='' src={'/about/bubble-line-' + n + '.svg'} fill />
            </i>
          ))}
        </>
      ) : (
        <>
          <Image
            alt=''
            className={styles.mapShadow}
            src='/about/map-shadow.png'
            width={157}
            height={62}
          />
          <Image
            alt=''
            className={styles.map}
            src='/planner/map.png'
            width={136}
            height={136}
          />
          <Image
            alt=''
            className={styles.pinShadow}
            src='/about/marker-shadow.png'
            width={15}
            height={11}
          />
          <Image
            alt=''
            className={styles.pin}
            src='/planner/map-marker.png'
            width={66}
            height={66}
          />
        </>
      )}
    </div>
  );
}

function Chevron() {
  return (
    <Image
      alt=''
      src='/about/chevron.svg'
      width={24}
      height={24}
      className={styles.chevron}
    />
  );
}

/** 장식용 미리보기는 하나의 이미지로 읽고 내부 메뉴는 탐색 대상에서 제외합니다. */
export function ProductPreview() {
  return (
    <div
      className={styles.device}
      role='img'
      aria-label='여로 서비스 소개 화면. 여행 취향 분석, 코스 만들기, 최근 일정과 예약 메뉴'>
      <div className={styles.screen} aria-hidden='true'>
        <div className={styles.status}>
          <span>9:41</span>
          <Image alt='' src='/about/signal.svg' width={20} height={20} />
          <Image alt='' src='/about/wifi.svg' width={20} height={20} />
          <Image alt='' src='/about/battery.svg' width={28} height={20} />
        </div>
        <div className={styles.brand}>
          <Image
            alt=''
            src='/branding/yeolo-logo.svg'
            width={588}
            height={188}
          />
          <span>
            <Image alt='' src='/about/person.svg' width={20} height={22} />
          </span>
        </div>
        <p>여행자님의 여행 취향은?</p>
        <div className={styles.actions}>
          <div>
            <FeatureArt taste />
            <span>
              사진으로 간단하게
              <br />
              여행 취향 알아보기
            </span>
          </div>
          <div>
            <FeatureArt />
            <span>
              쉽고 빠르게
              <br />
              여행 코스 생성하기
            </span>
          </div>
        </div>
        <div className={styles.reel}>
          최근 다녀온 여행지 릴스 제작하기 <Chevron />
        </div>
        <p>
          최근 생성한 코스{' '}
          <span>
            코스 전체보기 <Chevron />
          </span>
        </p>
        <div className={styles.recent}>
          <div>
            <b>일본</b>도쿄
            <div>26.07.15 - 26.07.15</div>
            {['모리 미술관', '팀랩 플래닛'].map((name) => (
              <span key={name}>
                <Image src='/about/pin.svg' width={14} height={14} alt='' />
                {name}
              </span>
            ))}
          </div>
          <Image alt='' src='/about/castle.png' width={120} height={83} />
        </div>
        <p>여행 예약</p>
        <div className={styles.bookings}>
          {bookings.map(([name, src]) => (
            <div key={name}>
              <div>
                <Image src={src} alt='' width={60} height={60} />
              </div>
              {name}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

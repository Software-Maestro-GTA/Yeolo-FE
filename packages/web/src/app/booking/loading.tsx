/**
 * @file loading.tsx
 * @description 예약 조건을 읽는 동안 헤더와 검색 패널의 자리를 먼저 표시합니다.
 */
import { Header } from '@/components/Header';
import '@/components/Booking/booking.css';

/** @returns 계정이나 검색 조건을 가정하지 않는 여행 예약 페이지의 첫 화면. */
export default function BookingLoading() {
  return (
    <>
      <Header active='booking' accountPending />
      <main id='main-content' className='reserve' aria-busy='true'>
        <div className='reserve-sky'>
          <div className='site-container'>
            <div className='reserve-hero'>
              <div>
                <h1>여행 예약</h1>
                <p role='status'>예약 조건을 불러오고 있어요.</p>
              </div>
            </div>
            <div className='reserve-card' aria-hidden>
              <div className='col-span-full motion-safe:animate-pulse'>
                <div className='reserve-tabs h-16 md:h-20'>
                  {[0, 1, 2].map((index) => (
                    <div
                      className='h-7 w-24 rounded-lg bg-bg-soft'
                      key={index}
                    />
                  ))}
                </div>
                <div className='reserve-type'>
                  <div className='h-10 w-16 rounded-full bg-bg-soft' />
                </div>
                <div className='reserve-fields'>
                  <div className='reserve-route h-20 rounded-2xl bg-bg-soft' />
                  <div className='h-20 rounded-2xl bg-bg-soft' />
                  <div className='h-20 rounded-2xl bg-bg-soft' />
                  <div className='min-h-14 rounded-2xl bg-mint-light' />
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

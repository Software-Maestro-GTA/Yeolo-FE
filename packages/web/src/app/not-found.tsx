/**
 * @file not-found.tsx
 * @description 없는 주소에서 여로 홈으로 돌아갈 수 있는 안내를 제공합니다.
 */
import Link from 'next/link';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { PageNotice } from '@/components/PageNotice';

export default function NotFound() {
  return (
    <>
      <Header />
      <main id='main-content' tabIndex={-1} className='flex-1'>
        <PageNotice
          title='페이지를 찾을 수 없어요'
          image='map'
          description='주소를 다시 확인하거나 여로 홈에서 여행 코스를 찾아보세요.'>
          <Link className='notice-primary' href='/'>
            여로 홈으로 이동
          </Link>
        </PageNotice>
      </main>
      <Footer />
    </>
  );
}

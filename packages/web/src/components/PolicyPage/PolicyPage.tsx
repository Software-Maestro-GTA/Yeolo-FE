/**
 * @file PolicyPage.tsx
 * @description 서비스 이용 문서의 제목, 문서 전환, 목차 및 조항 본문을 표시합니다.
 */
import type { ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { PolicyContents } from './PolicyContents';
import './policy.css';

const documents = {
  terms: { title: '서비스 이용약관', short: '이용약관', path: '/terms' },
  privacy: {
    title: '개인정보처리방침',
    short: '개인정보처리방침',
    path: '/privacy',
  },
  deletion: {
    title: '사용자 데이터 삭제 안내',
    short: '데이터 삭제 안내',
    path: '/data-deletion',
  },
};

interface PolicyPageProps {
  name: keyof typeof documents;
  subtitle: string;
  intro: ReactNode;
  sections: { id: string; title: string; label: string; content: ReactNode }[];
}

export function PolicyPage({
  name,
  subtitle,
  intro,
  sections,
}: PolicyPageProps) {
  const current = documents[name];
  return (
    <>
      <Header />
      <main id='main-content' className='policy-page flex-1' tabIndex={-1}>
        <div className='policy-banner'>
          <div className='policy-wrap'>
            <div>
              <span className='policy-category'>
                여로 서비스 이용 약관 &amp; 정책
              </span>
              <h1 id={name + '-title'}>{current.title}</h1>
              <p>{subtitle}</p>
            </div>
            <div className='policy-art' aria-hidden>
              <Image
                className='policy-cloud left'
                alt=''
                src='/planner/cloud.png'
                width={1024}
                height={1024}
                sizes='80px'
              />
              <Image
                className='policy-icon'
                alt=''
                src={'/policy/' + name + '.svg'}
                width={200}
                height={200}
                priority
              />
              <Image
                className='policy-cloud right'
                alt=''
                src='/planner/cloud.png'
                width={1024}
                height={1024}
                sizes='114px'
              />
            </div>
          </div>
        </div>
        <nav className='policy-switch' aria-label='이용 안내 문서'>
          <div className='policy-wrap'>
            {Object.values(documents).map((doc) => (
              <Link
                key={doc.path}
                href={doc.path}
                aria-label={doc.title}
                aria-current={doc === current ? 'page' : undefined}>
                <span>{doc.title}</span>
                <span>{doc.short}</span>
              </Link>
            ))}
          </div>
        </nav>
        <div className='policy-wrap policy-columns'>
          <PolicyContents
            items={sections.map(({ id, label }) => ({ id, label }))}
          />
          <div className='min-w-0'>
            <article className='policy-body' aria-labelledby={name + '-title'}>
              <p className='policy-intro'>{intro}</p>
              {sections.map(({ id, title, content }) => (
                <section key={id} aria-labelledby={id}>
                  <h2 id={id} tabIndex={-1}>
                    {title}
                  </h2>
                  {content}
                </section>
              ))}
            </article>
            <div className='policy-end'>
              <a href='#main-content'>
                맨 위로{' '}
                <svg
                  width='18'
                  height='18'
                  viewBox='0 0 24 24'
                  fill='none'
                  aria-hidden>
                  <path
                    d='M5 12l7-7 7 7M12 5v15'
                    stroke='currentColor'
                    strokeWidth='1.8'
                    strokeLinecap='round'
                    strokeLinejoin='round'
                  />
                </svg>
              </a>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

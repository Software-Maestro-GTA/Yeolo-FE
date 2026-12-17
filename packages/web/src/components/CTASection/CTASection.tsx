/**
 * @file CTASection.tsx
 * @description 앱과 웹에서 코스 이용 시 자주 묻는 질문과 기기별 설치 링크를 제공합니다.
 */
import Image from 'next/image';
import { StoreButtons } from '@/components/StoreButtons/StoreButtons';

const questions = [
  [
    '여로는 어떤 앱인가요?',
    '여행 취향과 예산에 맞춰 일정을 만들어 주는 여행 앱이에요. 날짜별로 방문할 장소를 살펴보고, 여행을 마치면 사진을 모아 릴스로 남길 수 있어요.',
  ],
  [
    '웹에서 만든 코스를 앱에서도 볼 수 있나요?',
    '네. 웹에서 코스를 만들 때 사용한 계정으로 앱에 로그인하세요. 최근 생성한 코스에서 일정을 이어서 볼 수 있어요.',
  ],
  [
    '사진을 선택하지 않아도 이용할 수 있나요?',
    '네. 웹과 앱 모두 MBTI를 등록해 코스를 만들 수 있어요. 사진으로 취향을 알아보고 싶다면 앱에서 사진 분석을 선택하세요.',
  ],
  [
    '친구에게 여행 코스를 공유할 수 있나요?',
    '코스 상세 화면에서 공유 링크를 복사해 친구에게 보내세요. 친구가 웹에서 코스 개요를 확인한 뒤 여로 앱에서 초대를 받을 수 있어요.',
  ],
];

export function CTASection() {
  return (
    <>
      <section className='site-container about-faq' aria-labelledby='faq-title'>
        <h2 id='faq-title'>자주 묻는 질문</h2>
        <div>
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
      <section
        id='download'
        className='site-container about-download'
        aria-labelledby='download-title'>
        <div>
          <Image
            src='/branding/apple-touch-icon.png'
            width={64}
            height={64}
            alt=''
          />
          <h2 id='download-title'>
            다음 여행은
            <br />
            조금 더 나답게.
          </h2>
        </div>
        <StoreButtons compact />
      </section>
    </>
  );
}

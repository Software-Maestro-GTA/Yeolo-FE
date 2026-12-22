/**
 * @file TasteTicket.test.tsx
 * @description 사진 취향과 기록 요약이 섞여 있을 때 실제 점수만 눈금에 표시하는지 검증합니다.
 */
import { render, screen } from '@testing-library/react';
import { TasteTicket } from './TasteTicket';

it('기록 수와 예전 미확인 항목을 실제 50점과 구분한다', () => {
  const axis = { score: 50, lowName: '가끔', highName: '자주' };
  render(
    <TasteTicket
      profile={{
        intro: '사진으로 돌아본 여행',
        hashtags: ['#기록'],
        types: [
          { ...axis, typeCode: 'CULTURE', typeName: '문화·예술 관람 · 1회' },
          { ...axis, typeCode: 'RECORD_DAYS', typeName: '촬영 일수 · 2일' },
          { ...axis, typeCode: 'CAFE_DESSERT', typeName: '카페 취향 미확인' },
        ],
        recommendCity: {
          countryName: '',
          cityName: '',
          imageUrl: '',
          reason: '',
        },
      }}
    />,
  );
  expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '50');
  expect(screen.getByText('촬영 일수')).toBeInTheDocument();
  expect(screen.getByText('2일')).toBeInTheDocument();
  expect(screen.getByText('기록 부족')).toBeInTheDocument();
  expect(screen.queryByText(/미확인/)).toBeNull();
});

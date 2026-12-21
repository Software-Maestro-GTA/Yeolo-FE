/**
 * @file TasteProfileScreen.test.tsx
 * @description Unit test for TasteProfileScreen component matching Figma UI specifications.
 */
import React from 'react';
import { fireEvent, act } from '@testing-library/react-native';
import * as yeoloCommon from '@yeolo/common';
import { TasteProfileScreen } from '../src/screens/TasteProfileScreen';
import { TasteTicket } from '../src/components/taste/TasteTicket';
import { renderWithQueryClient as render } from './test-utils';

describe('TasteProfileScreen UI v3 & API-PREF-4 Integration', () => {
  const mockOnGenerateCourse = jest.fn();
  const mockOnReanalyze = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(yeoloCommon, 'fetchTasteProfileApi').mockResolvedValue({
      intro: '쉬엄쉬엄 다니면서 사진은 야무지게 찍는 타입',
      hashtags: ['여유로운여행', '인생샷', '포근한날씨'],
      types: [
        {
          typeCode: 'TRAVEL_PACE',
          typeName: '여행페이스',
          lowName: '여유',
          highName: '빠름',
          score: 0,
        },
        {
          typeCode: 'PHOTO_PREFERENCE',
          typeName: '사진 취향',
          lowName: '기록',
          highName: '감성',
          score: 50,
        },
        {
          typeCode: 'WEATHER_PREFERENCE',
          typeName: '날씨 취향',
          lowName: '추운',
          highName: '더운',
          score: 100,
        },
      ],
      recommendCity: {
        countryName: '포르투갈',
        cityName: '리스본',
        imageUrl: 'https://cdn.yeolo.com/cities/lisbon.jpg',
        reason: '따뜻한 햇살과 골목 풍경이 매력적인 여행지예요',
      },
    });
  });

  it('Figma UI v3 타이틀, 티켓형 취향 카드(intro, hashtags, types 스펙트럼), 추천 여행지 카드가 정상 렌더링되어야 한다', async () => {
    const { findByText, getByText, getByTestId } = await render(
      <TasteProfileScreen
        tasteProfileId='550e8400-e29b-41d4-a716-446655440001'
        onGenerateCourse={mockOnGenerateCourse}
        onReanalyze={mockOnReanalyze}
      />,
    );

    await findByText('쉬엄쉬엄 다니면서 사진은 야무지게 찍는 타입');

    expect(getByText('여행 취향 분석 결과예요!')).toBeTruthy();
    expect(getByTestId('taste-ticket-card')).toBeTruthy();
    expect(getByText(/#여유로운여행/)).toBeTruthy();
    expect(getByText(/#인생샷/)).toBeTruthy();
    expect(getByText('여행페이스')).toBeTruthy();
    expect(getByText('사진 취향')).toBeTruthy();
    expect(getByText('날씨 취향')).toBeTruthy();

    expect(getByTestId('recommend-city-card')).toBeTruthy();
    expect(getByText('추천 여행지')).toBeTruthy();
    expect(getByText(/포르투갈.*리스본/)).toBeTruthy();
    expect(
      getByText('따뜻한 햇살과 골목 풍경이 매력적인 여행지예요'),
    ).toBeTruthy();
  });

  it('사진 취향 0·50·100점을 눈금 양 끝과 중앙에 표시한다', async () => {
    const screen = await render(<TasteProfileScreen />);
    const middle = await screen.findByTestId(
      'spectrum-marker-PHOTO_PREFERENCE',
    );
    // 너비 160에서 지름 15인 점의 이동 가능 거리는 145다.
    expect(middle).toHaveStyle({ left: 72.5 });
    expect(screen.getByTestId('spectrum-marker-TRAVEL_PACE')).toHaveStyle({
      left: 0,
    });
    expect(
      screen.getByTestId('spectrum-marker-WEATHER_PREFERENCE'),
    ).toHaveStyle({
      left: 145,
    });
    await fireEvent(middle, 'layout', {
      nativeEvent: { layout: { width: 215 } },
    });
    expect(middle).toHaveStyle({ left: 100 });
  });

  it('기록 수와 기존 미확인 유형은 선호 점수로 표시하지 않는다', async () => {
    const axis = { lowName: '가끔', highName: '자주', score: 50 };
    const screen = await render(
      <TasteTicket
        variant='photo'
        intro='사진으로 돌아본 여행'
        hashtags={[]}
        types={[
          { ...axis, typeCode: 'CAFE_DESSERT', typeName: '카페·디저트' },
          { ...axis, typeCode: 'RECORD_PLACES', typeName: '촬영 장소 · 1곳' },
          { ...axis, typeCode: 'BEACH', typeName: '해변 취향 미확인' },
        ]}
      />,
    );
    expect(screen.getByText('촬영 장소')).toBeTruthy();
    expect(screen.getByText('1곳')).toBeTruthy();
    expect(screen.queryByText(/미확인/)).toBeNull();
    expect(screen.getByText('기록 부족')).toBeTruthy();
    expect(screen.getAllByTestId(/^spectrum-marker-/)).toHaveLength(1);
    expect(screen.getByTestId('spectrum-marker-CAFE_DESSERT')).toHaveStyle({
      left: 72.5,
    });
  });

  it('코스 추천은 바로 진행하고 재분석은 안내 시트에서 확인한 뒤 진행한다', async () => {
    const { findByTestId, getByTestId, getByText, queryByTestId } =
      await render(
        <TasteProfileScreen
          tasteProfileId='550e8400-e29b-41d4-a716-446655440001'
          onGenerateCourse={mockOnGenerateCourse}
          onReanalyze={mockOnReanalyze}
        />,
      );

    const generateButton = await findByTestId('generate-course-button');
    await act(async () => {
      fireEvent.press(generateButton);
    });
    expect(mockOnGenerateCourse).toHaveBeenCalledTimes(1);
    expect(mockOnGenerateCourse).toHaveBeenCalledWith(
      expect.objectContaining({ countryName: '포르투갈', cityName: '리스본' }),
    );

    expect(queryByTestId('taste-reanalysis-sheet')).toBeNull();
    const reanalyzeButton = getByTestId('reanalyze-button');
    await act(async () => {
      fireEvent.press(reanalyzeButton);
    });
    expect(getByTestId('taste-reanalysis-sheet')).toBeTruthy();
    expect(
      getByText(
        '갤러리에 새 사진이 없다면\n분석 결과가 이전과 비슷할 수 있어요.',
      ),
    ).toBeTruthy();
    expect(mockOnReanalyze).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(getByText('내 여행 취향 다시 알아보기'));
    });
    expect(mockOnReanalyze).toHaveBeenCalledTimes(1);
    expect(queryByTestId('taste-reanalysis-sheet')).toBeNull();
  });

  it.each(['close', 'backdrop', 'back'])(
    '%s로 안내 시트를 닫으면 재분석 없이 결과를 유지하고 다시 열 수 있다',
    async (dismissal) => {
      const screen = await render(
        <TasteProfileScreen
          tasteProfileId='550e8400-e29b-41d4-a716-446655440001'
          onReanalyze={mockOnReanalyze}
        />,
      );
      const reanalyzeButton = await screen.findByTestId('reanalyze-button');
      await act(async () => {
        fireEvent.press(reanalyzeButton);
      });
      expect(screen.getByTestId('taste-reanalysis-sheet')).toBeTruthy();

      await act(async () => {
        if (dismissal === 'back') {
          fireEvent(
            screen.getByTestId('taste-reanalysis-modal'),
            'requestClose',
          );
        } else {
          fireEvent.press(
            screen.getByTestId(`taste-reanalysis-${dismissal}`, {
              includeHiddenElements: true,
            }),
          );
        }
      });

      expect(screen.queryByTestId('taste-reanalysis-sheet')).toBeNull();
      expect(screen.getByTestId('taste-ticket-card')).toBeTruthy();
      expect(mockOnReanalyze).not.toHaveBeenCalled();
      await act(async () => {
        fireEvent.press(screen.getByTestId('reanalyze-button'));
      });
      expect(screen.getByTestId('taste-reanalysis-sheet')).toBeTruthy();
    },
  );
});

/**
 * @file CourseMiniMapView.test.tsx
 * @description 일차별 정적 지도의 로딩, 전체 이미지 표시, 재시도 및 오류 복구를 검증합니다.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { CourseMiniMapView } from '../src/components/course/CourseMiniMapView';
import { COURSE_UI } from '../src/constants/courseUiStrings';
import { UI_STRINGS } from '../src/constants/strings';

const firstMap =
  'https://maps.example.com/day1?markers=place_id%3Afirst&signature=a%2Bb';
const nextMap = 'https://maps.example.com/day2';

describe('CourseMiniMapView', () => {
  it('서버 URL과 이미지 전체를 보존하고 로딩 완료 시 안내를 숨긴다', async () => {
    const screen = await render(<CourseMiniMapView mapImageUrl={firstMap} />);
    const map = screen.getByTestId('course-map-image');
    expect(map).toHaveProp('source', { uri: firstMap });
    expect(map).toHaveProp('contentFit', 'contain');
    expect(
      screen.getByLabelText(UI_STRINGS.COURSE_DETAIL.MAP_LOADING),
    ).toBeTruthy();
    await fireEvent(map, 'load');
    expect(
      screen.queryByLabelText(UI_STRINGS.COURSE_DETAIL.MAP_LOADING),
    ).toBeNull();
    expect(screen.queryByText(COURSE_UI.MAP_ERROR)).toBeNull();
  });

  it.each([null, ' ', 'file:///private/map.png'])(
    'URL이 %p이면 이미지를 요청하지 않고 대체 화면을 유지한다',
    async (mapImageUrl) => {
      const screen = await render(
        <CourseMiniMapView mapImageUrl={mapImageUrl} />,
      );
      expect(screen.getByText(COURSE_UI.MAP_ERROR)).toBeTruthy();
      expect(screen.queryByTestId('course-map-image')).toBeNull();
      expect(screen.queryByRole('button')).toBeNull();
    },
  );

  it('이미지 로드 실패 시 해당 URL만 다시 시도할 수 있다', async () => {
    const screen = await render(<CourseMiniMapView mapImageUrl={firstMap} />);
    await fireEvent(screen.getByTestId('course-map-image'), 'error');
    expect(screen.queryByTestId('course-map-image')).toBeNull();
    expect(screen.getByText(COURSE_UI.MAP_ERROR)).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', { name: COURSE_UI.RETRY }),
    );
    expect(screen.getByTestId('course-map-image')).toHaveProp('source', {
      uri: firstMap,
    });
    await fireEvent(screen.getByTestId('course-map-image'), 'load');
    expect(screen.queryByText(COURSE_UI.MAP_ERROR)).toBeNull();
  });

  it('다른 날짜로 전환하면 실패한 이미지 상태를 초기화하고 새 날짜의 지도만 보여준다', async () => {
    const screen = await render(<CourseMiniMapView mapImageUrl={firstMap} />);
    await fireEvent(screen.getByTestId('course-map-image'), 'error');
    await screen.rerender(<CourseMiniMapView mapImageUrl={nextMap} />);
    expect(screen.queryByText(COURSE_UI.MAP_ERROR)).toBeNull();
    expect(screen.getByTestId('course-map-image')).toHaveProp('source', {
      uri: nextMap,
    });
    await screen.rerender(<CourseMiniMapView mapImageUrl={firstMap} />);
    expect(screen.getByTestId('course-map-image')).toHaveProp('source', {
      uri: firstMap,
    });
  });
});

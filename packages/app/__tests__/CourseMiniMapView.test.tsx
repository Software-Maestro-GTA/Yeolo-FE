/**
 * @file CourseMiniMapView.test.tsx
 * @description 일차별 정적 지도의 전체 이미지 표시, 외부 지도 열기 및 오류 복구를 검증합니다.
 */
import React from 'react';
import { Alert, Linking } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { CourseMiniMapView } from '../src/components/course/CourseMiniMapView';
import { COURSE_UI } from '../src/constants/courseUiStrings';
import { UI_STRINGS } from '../src/constants/strings';
import { reelCourse, reelStop } from './mocks/reel-fixtures';

const firstMap =
  'https://maps.example.com/day1?markers=place_id%3Afirst&signature=a%2Bb';
const nextMap = 'https://maps.example.com/day2';

describe('CourseMiniMapView', () => {
  it('서버 URL과 이미지 전체를 보존하고 로딩 완료 시 안내를 숨긴다', async () => {
    const screen = await render(<CourseMiniMapView mapImageUrl={firstMap} />);
    const map = screen.getByTestId('course-map-image');
    expect(map).toHaveProp('source', { uri: firstMap });
    expect(map).toHaveProp('contentFit', 'contain');
    expect(screen.queryByRole('link')).toBeNull();
    expect(
      screen.getByLabelText(UI_STRINGS.COURSE_DETAIL.MAP_LOADING),
    ).toBeTruthy();
    await fireEvent(map, 'load');
    expect(
      screen.queryByLabelText(UI_STRINGS.COURSE_DETAIL.MAP_LOADING),
    ).toBeNull();
    expect(screen.queryByText(COURSE_UI.MAP_ERROR)).toBeNull();
  });

  it('실제 이미지 경계를 둥글게 유지하고 Google 지도를 열지 못해도 이미지를 보존한다', async () => {
    const open = jest
      .spyOn(Linking, 'openURL')
      .mockRejectedValue(new Error('unavailable'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    try {
      const screen = await render(
        <CourseMiniMapView
          mapImageUrl={firstMap}
          stops={[reelStop('ChIJ_a', 1), reelStop('ChIJ_b', 2)]}
        />,
      );
      const map = screen.getByTestId('course-map-image');
      await fireEvent(map, 'load', { source: { width: 1280, height: 640 } });
      const link = screen.getByRole('link', {
        name: /Google 지도에서.*방문지/,
      });
      expect(link).toHaveStyle({
        aspectRatio: 2,
        borderRadius: 16,
        overflow: 'hidden',
      });
      await fireEvent.press(map);
      await waitFor(() =>
        expect(alert).toHaveBeenCalledWith(COURSE_UI.MAP_ERROR),
      );
      expect(screen.getByTestId('course-map-image')).toHaveProp('source', {
        uri: firstMap,
      });
    } finally {
      open.mockRestore();
      alert.mockRestore();
    }
  });

  it.each([null, ' ', 'file:///private/map.png', 'http://maps.test/day1'])(
    'URL이 %p이고 방문지가 없으면 빈 지도와 오류 카드를 모두 생략한다',
    async (mapImageUrl) => {
      const screen = await render(
        <CourseMiniMapView mapImageUrl={mapImageUrl} />,
      );
      expect(screen.queryByTestId('mini-map-card')).toBeNull();
      expect(screen.queryByText(COURSE_UI.MAP_ERROR)).toBeNull();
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

  it('경유지가 많은 날짜는 구간별로 선택한 Google 지도 경로를 연다', async () => {
    const [first] = reelCourse.itinerary.days[0].stops;
    const stops = Array.from({ length: 7 }, (_, index) => ({
      ...first,
      sequence: index + 1,
      place: { ...first.place, placeId: `ChIJ_test_${index + 1}` },
    }));
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    try {
      const screen = await render(
        <CourseMiniMapView mapImageUrl={null} stops={stops} />,
      );
      const links = screen.getAllByRole('link');
      expect(links).toHaveLength(2);
      expect(links[0]).toHaveAccessibleName(/1–5/);
      expect(links[1]).toHaveAccessibleName(/5–7/);
      await fireEvent.press(links[1]);
      const url = new URL(open.mock.calls[0][0]);
      expect(url.searchParams.get('origin_place_id')).toBe('ChIJ_test_5');
      expect(url.searchParams.get('destination_place_id')).toBe('ChIJ_test_7');
    } finally {
      open.mockRestore();
    }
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

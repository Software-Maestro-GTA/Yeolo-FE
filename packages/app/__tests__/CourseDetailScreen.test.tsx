/**
 * @file CourseDetailScreen.test.tsx
 * @description Verifies the course timeline, daily maps and recovery, currency, booking, and sharing.
 */
import React from 'react';
import { fireEvent, waitFor, act, within } from '@testing-library/react-native';
import {
  Share,
  Alert,
  Linking,
  StyleSheet,
  FlatList,
  Animated,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { CourseDetailScreen } from '../src/screens/CourseDetailScreen';
import * as commonApi from '@yeolo/common';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderWithQueryClient as render } from './test-utils';
import { AuthContext, type AuthContextType } from '../src/context/AuthContext';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getCourseDetailQueryKey } from '../src/hooks/queries/useCourseDetailQuery';

jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: jest.fn(),
  getString: jest.fn().mockResolvedValue(''),
}));

jest.mock('../src/components/navigation/BottomNavBar', () => ({
  BottomNavBar: () => null,
}));

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    WebView: (props: any) =>
      React.createElement(View, {
        ...props,
        testID: props.testID || 'in-app-webview',
      }),
  };
});

const mockCourseDetail: commonApi.CourseDetail = {
  courseId: 'test-course-id-123',
  userId: 'test-user-id',
  title: '2박 3일 서귀포 감성 힐링 코스',
  destinationCountry: '대한민국',
  destinationCity: '제주',
  coverImageUrl: 'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf',
  startDate: '2026-08-01',
  totalDays: 2,
  totalCost: 350000,
  totalCostExRate: 250,
  exRateIcon: '$',
  tags: ['힐링', '카페', '자연'],
  recommendationReason:
    '자연과 카페 선호도가 높아 힐링 중심의 짧은 동선으로 추천합니다.',

  itinerary: {
    days: [
      {
        day: 1,
        date: '2026-08-01',
        mapImageUrl: 'https://maps.example.com/day1.png',
        memo: '1일차: 서귀포 도심 감성 카페 투어',
        stops: [
          {
            sequence: 1,
            arrivalTime: '10:00',
            stayMinutes: 90,
            memo: '오픈런 추천',
            reason: '바다 전망 추천',
            cost: 0,
            place: {
              placeId: 'place-1',
              placeName: '함덕 해수욕장',
              category: '해변',
            },
            transportToNext: {
              type: 'transit',
              distance: 15000,
              minutes: 30,
              cost: 0,
              memo: '대중교통 이동',
            },
          },
          {
            sequence: 2,
            arrivalTime: '12:00',
            stayMinutes: 60,
            memo: '시그니처 라떼 추천',
            reason: '커피 품질 및 바다 뷰 우수',
            cost: 15000,
            place: {
              placeId: 'place-2',
              placeName: '감성 카페 델문도',
              category: '카페',
            },
            transportToNext: {
              type: 'none',
              distance: null,
              minutes: null,
              cost: 15000,
              memo: null,
            },
          },
        ],
      },
      {
        day: 2,
        date: '2026-08-02',
        mapImageUrl: 'https://maps.example.com/day2.png',
        memo: '2일차: 숲길 산책',
        stops: [
          {
            sequence: 1,
            arrivalTime: '10:30',
            stayMinutes: 120,
            memo: '',
            reason: '',
            cost: 0,
            place: {
              placeId: 'place-3',
              placeName: '비자림',
              category: '관광지',
            },
            transportToNext: {
              type: 'none',
              distance: null,
              minutes: null,
              cost: 4000,
              memo: null,
            },
          },
        ],
      },
    ],
  },
};

describe('CourseDetailScreen (FUN-3: 추천 일정 카드/타임라인 상세 표시 & API-SHARE-1)', () => {
  it('does not rewrite the recent course when unrelated user profile context changes', async () => {
    jest.clearAllMocks();
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);
    const setRecentCourseId = jest.fn();
    const session: AuthContextType = {
      isAuthenticated: true,
      user: null,
      isLoading: false,
      recentCourseId: null,
      setRecentCourseId,
      loginWithGoogle: jest.fn(),
      loginWithApple: jest.fn(),
      logout: jest.fn(),
    };
    const screen = (name: string) => (
      <AuthContext.Provider
        value={{ ...session, user: { displayName: name } as commonApi.User }}>
        <CourseDetailScreen courseId={mockCourseDetail.courseId} />
      </AuthContext.Provider>
    );
    let updateProfile!: React.Dispatch<React.SetStateAction<string>>;
    function ProfileHarness() {
      const [name, setName] = React.useState('처음');
      updateProfile = setName;
      return screen(name);
    }
    const { findByTestId } = await render(<ProfileHarness />);
    await findByTestId('course-map-image');
    const recentWrites = () =>
      jest
        .mocked(AsyncStorage.setItem)
        .mock.calls.filter(([key]) => key === 'recentCourseId');
    expect(recentWrites()).toHaveLength(1);
    await act(() => updateProfile('새 이름'));
    expect(recentWrites()).toHaveLength(1);
    expect(setRecentCourseId).toHaveBeenCalledTimes(1);
  });
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(commonApi, 'getCourseDetailApi').mockReset();
    await AsyncStorage.setItem('accessToken', 'mock-token');
  });

  it('스크롤로 지도 전체가 축소되며 지도와 목록의 레이아웃 크기는 유지한다', async () => {
    jest.useFakeTimers();
    // Jest has no native event loop; evaluate the same interpolation in JS.
    const animatedEvent = Animated.event;
    const eventSpy = jest
      .spyOn(Animated, 'event')
      .mockImplementation((mapping, config) =>
        animatedEvent(mapping, { ...config, useNativeDriver: false }),
      );
    try {
      jest
        .spyOn(commonApi, 'getCourseDetailApi')
        .mockResolvedValue(mockCourseDetail);
      const screen = await render(
        <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
      );
      await screen.findByText('함덕 해수욕장');
      await fireEvent(screen.getByTestId('course-detail-header'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 340, height: 120 } },
      });
      await fireEvent(screen.getByTestId('course-sticky-controls'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 340, height: 314 } },
      });
      const height = (id: string) =>
        StyleSheet.flatten(screen.getByTestId(id).props.style).height as number;
      const reservedHeight = height('course-controls-spacer');
      expect(reservedHeight).toBe(314);
      expect(eventSpy).toHaveBeenCalledWith(expect.anything(), {
        useNativeDriver: true,
      });
      const scroll = async (y: number, expectedHeight: number) => {
        await fireEvent.scroll(screen.getByTestId('course-detail-list'), {
          nativeEvent: { contentOffset: { x: 0, y } },
        });
        expect(height('mini-map-card')).toBe(168);
        const overlay = StyleSheet.flatten(
          screen.getByTestId('course-controls-motion').props.style,
        );
        const visibleMapHeight =
          168 + Math.min(0, overlay.top + overlay.transform[0].translateY);
        expect(visibleMapHeight).toBe(expectedHeight);
        const map = StyleSheet.flatten(
          screen.getByTestId('course-map-viewport').props.style,
        );
        expect(map.transformOrigin).toBe('center bottom');
        expect(168 * map.transform[0].scale).toBeCloseTo(visibleMapHeight);
        expect(height('course-controls-spacer')).toBe(reservedHeight);
      };
      await scroll(119, 168);
      await scroll(120, 168);
      await scroll(121, 167);
      await scroll(130, 158);
      await scroll(150, 138);
      await scroll(160, 128);
      await scroll(1800, 128);
      await scroll(150, 138);
      await scroll(130, 158);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(400);
      });
      expect(height('mini-map-card')).toBe(168);
      expect(height('course-controls-spacer')).toBe(reservedHeight);
      await scroll(120, 168);
      await scroll(-20, 168);
    } finally {
      eventSpy.mockRestore();
      jest.useRealTimers();
    }
  });

  it('장소 이름과 지도 아이콘은 장소 상세 API 호출 없이 같은 Google Maps 링크를 연다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);
    const placeLookup = jest.spyOn(commonApi, 'getPlaceDetailApi');
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const screen = await render(
      <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
    );
    await fireEvent.press(await screen.findByText('함덕 해수욕장'));
    await fireEvent.press(screen.getByTestId('map-link-1'));
    expect(openURL).toHaveBeenCalledTimes(2);
    expect(openURL.mock.calls[0][0]).toBe(openURL.mock.calls[1][0]);
    const url = new URL(openURL.mock.calls[0][0]);
    expect(url.searchParams.get('query_place_id')).toBe('place-1');
    expect(placeLookup).not.toHaveBeenCalled();
    expect(screen.getByTestId('course-detail-header')).toBeTruthy();
    placeLookup.mockRestore();
    openURL.mockRestore();
  });

  it('고정 날짜 컨트롤은 목록 바깥에 한 번만 표시되어 이동된 셀의 터치 영역에 의존하지 않는다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);
    const screen = await render(
      <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
    );
    await screen.findByText('함덕 해수욕장');
    const list = screen.getByTestId('course-detail-list');
    expect(within(list).queryByTestId('course-sticky-controls')).toBeNull();
    const overlay = screen.getByTestId('course-controls-overlay');
    expect(overlay).toHaveProp('pointerEvents', 'box-none');
    expect(StyleSheet.flatten(overlay.props.style)).toMatchObject({
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    });
    expect(screen.getAllByTestId('day-tab-2')).toHaveLength(1);
    await fireEvent.scroll(list, {
      nativeEvent: { contentOffset: { x: 0, y: 1800 } },
    });
    await fireEvent.press(screen.getByTestId('day-tab-2'));
    expect(screen.getByText('비자림')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('currency-toggle-local'));
    expect(screen.getByText('$ 250')).toBeTruthy();
  });

  it('아래로 내려간 상태에서 날짜를 바꾸면 새 일정의 처음으로 이동하고 같은 날짜 재선택은 유지한다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);
    const scrollToOffset = jest
      .spyOn(FlatList.prototype, 'scrollToOffset')
      .mockImplementation(() => {});
    const screen = await render(
      <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
    );
    await screen.findByText('함덕 해수욕장');
    await fireEvent.scroll(screen.getByTestId('course-detail-list'), {
      nativeEvent: { contentOffset: { x: 0, y: 1800 } },
    });
    await fireEvent.press(screen.getByTestId('day-tab-2'));
    expect(screen.getByText('비자림')).toBeTruthy();
    expect(screen.getByTestId('course-map-image')).toHaveProp('source', {
      uri: mockCourseDetail.itinerary.days[1].mapImageUrl,
    });
    expect(scrollToOffset).toHaveBeenCalledWith({ offset: 0, animated: true });
    scrollToOffset.mockClear();
    await fireEvent.press(screen.getByTestId('day-tab-2'));
    expect(scrollToOffset).not.toHaveBeenCalled();
    scrollToOffset.mockRestore();
  });

  it('날짜와 통화 선택을 복귀 화면에서 복원할 수 있도록 변경 상태를 전달한다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);
    const onViewStateChange = jest.fn();
    const screen = await render(
      <CourseDetailScreen
        courseId={mockCourseDetail.courseId}
        onViewStateChange={onViewStateChange}
      />,
    );
    await screen.findByText('함덕 해수욕장');

    await fireEvent.press(screen.getByTestId('day-tab-2'));
    expect(onViewStateChange).toHaveBeenLastCalledWith({
      selectedDay: 2,
      currencyMode: 'KRW',
    });
    await fireEvent.press(screen.getByTestId('currency-toggle-local'));
    expect(onViewStateChange).toHaveBeenLastCalledWith({
      selectedDay: 2,
      currencyMode: 'LOCAL',
    });
  });

  it('예약 화면에서 복귀할 때 저장한 날짜와 통화로 상세 화면을 연다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);
    const screen = await render(
      <CourseDetailScreen
        courseId={mockCourseDetail.courseId}
        initialViewState={{ selectedDay: 2, currencyMode: 'LOCAL' }}
      />,
    );

    await screen.findByText('비자림');
    expect(screen.queryByText('함덕 해수욕장')).toBeNull();
    expect(screen.getByTestId('day-tab-2')).toHaveProp('accessibilityState', {
      selected: true,
    });
    expect(screen.getByText(/\$\s*250/)).toBeTruthy();
  });

  it('원화와 외화 모두 통화 기호와 금액 사이에 같은 간격을 사용한다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);
    const screen = await render(
      <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
    );

    await screen.findByText('₩ 350,000');
    await fireEvent.press(screen.getByTestId('currency-toggle-local'));
    expect(screen.getByText('$ 250')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('currency-toggle-krw'));
    expect(screen.getByText('₩ 350,000')).toBeTruthy();
  });

  it.each(['₩', 'KRW', '원', '  krw  ', '￦'])(
    '현지 통화가 %s이면 저장된 외화 선택을 원화로 복구하고 중복 토글을 숨긴다',
    async (exRateIcon) => {
      jest.spyOn(commonApi, 'getCourseDetailApi').mockResolvedValue({
        ...mockCourseDetail,
        exRateIcon,
      });
      const onViewStateChange = jest.fn();
      const screen = await render(
        <CourseDetailScreen
          courseId={mockCourseDetail.courseId}
          initialViewState={{ selectedDay: 2, currencyMode: 'LOCAL' }}
          onViewStateChange={onViewStateChange}
        />,
      );

      await screen.findByText('비자림');
      expect(screen.getByText('₩ 350,000')).toBeTruthy();
      expect(screen.queryByTestId('currency-toggle-krw')).toBeNull();
      expect(screen.queryByTestId('currency-toggle-local')).toBeNull();
      expect(onViewStateChange).toHaveBeenLastCalledWith({
        selectedDay: 2,
        currencyMode: 'KRW',
      });
      await fireEvent.press(screen.getByTestId('day-tab-1'));
      expect(screen.getByText('₩ 350,000')).toBeTruthy();
      expect(onViewStateChange).toHaveBeenLastCalledWith({
        selectedDay: 1,
        currencyMode: 'KRW',
      });
    },
  );

  it('원화가 아닌 현지 통화는 기호 앞뒤 공백을 제거하고 환산 금액을 표시한다', async () => {
    jest.spyOn(commonApi, 'getCourseDetailApi').mockResolvedValue({
      ...mockCourseDetail,
      exRateIcon: ' ¥ ',
      totalCostExRate: 39500,
    });
    const screen = await render(
      <CourseDetailScreen
        courseId={mockCourseDetail.courseId}
        initialViewState={{ selectedDay: 1, currencyMode: 'LOCAL' }}
      />,
    );

    await screen.findByText('함덕 해수욕장');
    expect(screen.getByText('¥ 39,500')).toBeTruthy();
    expect(screen.getByTestId('currency-toggle-local')).toHaveProp(
      'accessibilityState',
      { selected: true },
    );
    await fireEvent.press(screen.getByTestId('currency-toggle-krw'));
    expect(screen.getByText('₩ 350,000')).toBeTruthy();
  });

  it.each([
    { exRateIcon: undefined },
    { exRateIcon: '   ' },
    { totalCostExRate: undefined },
    { totalCostExRate: null },
    { totalCostExRate: Number.NaN },
    { totalCostExRate: -1 },
  ])(
    '현지 통화 정보가 불완전하면 달러나 0을 만들지 않고 원화로 표시한다: %j',
    async (missing) => {
      jest.spyOn(commonApi, 'getCourseDetailApi').mockResolvedValue({
        ...mockCourseDetail,
        ...missing,
      } as commonApi.CourseDetail);
      const screen = await render(
        <CourseDetailScreen
          courseId={mockCourseDetail.courseId}
          initialViewState={{ selectedDay: 1, currencyMode: 'LOCAL' }}
        />,
      );
      await screen.findByText('₩ 350,000');
      expect(screen.queryByTestId('currency-toggle-local')).toBeNull();
    },
  );

  it.each(['KRW', 'LOCAL'] as const)(
    '원화 경비가 있는데 외화가 0이면 %s 선택 상태에서도 원화만 표시한다',
    async (currencyMode) => {
      jest.spyOn(commonApi, 'getCourseDetailApi').mockResolvedValue({
        ...mockCourseDetail,
        exRateIcon: '₫',
        totalCostExRate: 0,
      });
      const onViewStateChange = jest.fn();
      const screen = await render(
        <CourseDetailScreen
          courseId={mockCourseDetail.courseId}
          initialViewState={{ selectedDay: 1, currencyMode }}
          onViewStateChange={onViewStateChange}
        />,
      );

      await screen.findByText('₩ 350,000');
      expect(screen.queryByTestId('currency-toggle-local')).toBeNull();
      expect(screen.queryByTestId('currency-toggle-krw')).toBeNull();
      expect(screen.queryByText('₫ 0')).toBeNull();
      if (currencyMode === 'LOCAL') {
        expect(onViewStateChange).toHaveBeenCalledWith({
          selectedDay: 1,
          currencyMode: 'KRW',
        });
      }
    },
  );

  it('합산한 원화 경비가 있는데 외화가 0이면 원화만 표시한다', async () => {
    jest.spyOn(commonApi, 'getCourseDetailApi').mockResolvedValue({
      ...mockCourseDetail,
      totalCost: undefined,
      totalCostExRate: 0,
    });
    const screen = await render(
      <CourseDetailScreen
        courseId={mockCourseDetail.courseId}
        initialViewState={{ selectedDay: 2, currencyMode: 'LOCAL' }}
      />,
    );

    await screen.findByText('₩ 34,000');
    expect(screen.queryByTestId('currency-toggle-local')).toBeNull();
    expect(screen.queryByTestId('currency-toggle-krw')).toBeNull();
    expect(screen.getByTestId('day-tab-2')).toHaveProp('accessibilityState', {
      selected: true,
    });
  });

  it('원화와 외화가 모두 0이면 무료 금액으로 전환할 수 있다', async () => {
    jest.spyOn(commonApi, 'getCourseDetailApi').mockResolvedValue({
      ...mockCourseDetail,
      exRateIcon: '₫',
      totalCost: 0,
      totalCostExRate: 0,
    });
    const screen = await render(
      <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
    );
    await screen.findByText('₩ 0');
    await fireEvent.press(screen.getByTestId('currency-toggle-local'));
    expect(screen.getByText('₫ 0')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('currency-toggle-krw'));
    expect(screen.getByText('₩ 0')).toBeTruthy();
  });

  it('같은 코스가 다시 조회되어도 아직 존재하는 날짜와 통화 선택을 유지한다', async () => {
    const api = jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValueOnce(mockCourseDetail)
      .mockResolvedValueOnce({
        ...mockCourseDetail,
        title: '갱신된 제주 코스',
      });
    let queryClient!: QueryClient;
    function RefetchHarness() {
      queryClient = useQueryClient();
      return <CourseDetailScreen courseId={mockCourseDetail.courseId} />;
    }
    const screen = await render(<RefetchHarness />);
    await screen.findByText('함덕 해수욕장');
    await fireEvent.press(screen.getByTestId('day-tab-2'));
    await fireEvent.press(screen.getByTestId('currency-toggle-local'));

    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: getCourseDetailQueryKey(mockCourseDetail.courseId),
      });
    });
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByTestId('course-detail-header')).toHaveProp(
        'accessibilityLabel',
        '갱신된 제주 코스',
      ),
    );

    expect(screen.getByText('비자림')).toBeTruthy();
    expect(screen.queryByText('함덕 해수욕장')).toBeNull();
    expect(screen.getByText(/\$\s*250/)).toBeTruthy();
  });

  it('저장한 날짜가 코스에 없으면 첫날로 복구하고 유효한 상태를 전달한다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);
    const onViewStateChange = jest.fn();
    const screen = await render(
      <CourseDetailScreen
        courseId={mockCourseDetail.courseId}
        initialViewState={{ selectedDay: 99, currencyMode: 'LOCAL' }}
        onViewStateChange={onViewStateChange}
      />,
    );

    await screen.findByText('함덕 해수욕장');
    expect(screen.getByTestId('day-tab-1')).toHaveProp('accessibilityState', {
      selected: true,
    });
    expect(screen.getByText(/\$\s*250/)).toBeTruthy();
    expect(onViewStateChange).toHaveBeenLastCalledWith({
      selectedDay: 1,
      currencyMode: 'LOCAL',
    });
  });

  it('공유 왼쪽의 릴스 버튼으로 현재 선택한 날짜의 편집기를 연다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);
    const { findByTestId, getByTestId } = await render(
      <CourseDetailScreen courseId='test-course-id-123' />,
    );
    await findByTestId('btn-share');
    await fireEvent.press(getByTestId('day-tab-2'));
    const actions = getByTestId('course-share-actions');
    expect(
      actions.children
        .filter((node) => typeof node !== 'string')
        .map((node) => (typeof node === 'string' ? '' : node.props.testID)),
    ).toEqual(['btn-reel', 'btn-share']);
    await fireEvent.press(getByTestId('btn-reel'));
    await findByTestId('reel-back');
    expect(getByTestId('reel-day-2').props.accessibilityState.selected).toBe(
      true,
    );
    expect(getByTestId('reel-photo-place-3')).toBeTruthy();
    await fireEvent.press(getByTestId('reel-back'));
    expect(getByTestId('btn-share')).toBeTruthy();
  });

  it('코스 상세 데이터 조회 후 타임라인, 방문지 카드, 추천 이유를 올바르게 렌더링해야 한다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);

    const { getByText, queryByText } = await render(
      <CourseDetailScreen courseId='test-course-id-123' />,
    );

    await waitFor(() => {
      expect(getByText('대한민국')).toBeTruthy();
      expect(getByText('제주')).toBeTruthy();
      expect(getByText('26.08.01 - 26.08.02')).toBeTruthy();
      expect(getByText(/₩\s*350,000/)).toBeTruthy();
      expect(getByText(/90분/)).toBeTruthy();
      expect(getByText(/바다 전망 추천/)).toBeTruthy();
    });
    expect(queryByText(/대중교통 30분/)).toBeNull();
  });

  it('일자별 탭/섹션 선택 시 해당 일자의 일정 스탑 목록이 표시되어야 한다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);

    const { getByTestId, getByText, queryByText } = await render(
      <CourseDetailScreen courseId='test-course-id-123' />,
    );

    await waitFor(() => {
      expect(getByText('함덕 해수욕장')).toBeTruthy();
    });

    const day2Tab = getByTestId('day-tab-2');
    await act(async () => {
      fireEvent.press(day2Tab);
    });

    await waitFor(() => {
      expect(getByText('비자림')).toBeTruthy();
      expect(queryByText('함덕 해수욕장')).toBeNull();
    });
  });

  it('메모나 추천 이유 등의 옵션 정보 누락 시 "정보 없음" 상태가 표시되어야 한다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);

    const { getByTestId, getByText, getAllByText } = await render(
      <CourseDetailScreen courseId='test-course-id-123' />,
    );

    await waitFor(() => {
      expect(getByText('함덕 해수욕장')).toBeTruthy();
    });

    const day2Tab = getByTestId('day-tab-2');
    await act(async () => {
      fireEvent.press(day2Tab);
    });

    await waitFor(() => {
      expect(getByText('비자림')).toBeTruthy();
      expect(getAllByText('정보 없음').length).toBeGreaterThan(0);
    });
  });

  it('API 호출 실패 시 에러 메시지 및 재시도 버튼을 노출하고, 재시도 시 데이터를 다시 요청해야 한다', async () => {
    const apiSpy = jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockRejectedValueOnce(new Error('네트워크 에러가 발생했습니다.'))
      .mockResolvedValueOnce(mockCourseDetail);

    const { getByTestId, getByText } = await render(
      <CourseDetailScreen courseId='test-course-id-123' />,
    );

    await waitFor(() => {
      expect(getByText('코스 상세 조회 오류')).toBeTruthy();
      expect(getByTestId('retry-button')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(getByTestId('retry-button'));
    });

    await waitFor(() => {
      expect(getByText('대한민국')).toBeTruthy();
      expect(getByText('제주')).toBeTruthy();
    });

    expect(apiSpy).toHaveBeenCalledTimes(2);
  });

  it('좌표 없이 정적 지도를 표시하고 탭한 날짜의 방문지만 Google 지도에 전달한다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);

    const { getByTestId, getByText } = await render(
      <CourseDetailScreen courseId='test-course-id-123' />,
    );

    await waitFor(() => {
      expect(getByText('대한민국')).toBeTruthy();
      expect(getByText('제주')).toBeTruthy();
      expect(getByTestId('mini-map-card')).toBeTruthy();
      expect(getByTestId('course-map-image')).toHaveProp('source', {
        uri: mockCourseDetail.itinerary.days[0].mapImageUrl,
      });
    });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    try {
      await fireEvent.press(getByTestId('course-map-image'));
      const first = new URL(open.mock.calls[0][0]);
      expect(first.searchParams.get('map_action')).toBe('shortlist');
      expect(first.searchParams.get('place_ids')).toBe('place-1,place-2');
      await fireEvent.press(getByTestId('day-tab-2'));
      await fireEvent.press(getByTestId('course-map-image'));
      const second = new URL(open.mock.calls[1][0]);
      expect(second.searchParams.get('query_place_id')).toBe('place-3');
      expect(open).toHaveBeenCalledTimes(2);
    } finally {
      open.mockRestore();
    }
  });

  it('지도 URL이 없으면 빈 카드 없이 첫날 경로를 열고 다음 날에는 정적 지도를 표시한다', async () => {
    const [first, second] = mockCourseDetail.itinerary.days;
    jest.spyOn(commonApi, 'getCourseDetailApi').mockResolvedValue({
      ...mockCourseDetail,
      itinerary: { days: [{ ...first, mapImageUrl: null }, second] },
    });
    const screen = await render(
      <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
    );
    await screen.findByText('함덕 해수욕장');
    expect(screen.queryByText('지도를 불러올 수 없습니다.')).toBeNull();
    expect(screen.queryByTestId('mini-map-card')).toBeNull();
    expect(screen.queryByTestId('course-map-image')).toBeNull();
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const link = { name: 'Google 지도에서 보기' };
    await fireEvent.press(screen.getByRole('link', link));
    const url = new URL(open.mock.calls[0][0]);
    expect(url.searchParams.get('origin_place_id')).toBe('place-1');
    expect(url.searchParams.get('destination_place_id')).toBe('place-2');
    open.mockRestore();
    await fireEvent.press(screen.getByTestId('day-tab-2'));
    expect(screen.queryByRole('link', link)).toBeNull();
    expect(screen.getByTestId('course-map-image')).toHaveProp('source', {
      uri: second.mapImageUrl,
    });
    expect(screen.getByText('비자림')).toBeTruthy();
  });

  it('지도가 없는 날짜에는 고정 컨트롤만큼만 공간을 확보하고 스크롤로 링크를 가리지 않는다', async () => {
    const [first, second] = mockCourseDetail.itinerary.days;
    jest.spyOn(commonApi, 'getCourseDetailApi').mockResolvedValue({
      ...mockCourseDetail,
      itinerary: { days: [{ ...first, mapImageUrl: null }, second] },
    });
    const animatedEvent = Animated.event;
    const eventSpy = jest
      .spyOn(Animated, 'event')
      .mockImplementation((mapping, config) =>
        animatedEvent(mapping, { ...config, useNativeDriver: false }),
      );
    try {
      const screen = await render(
        <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
      );
      await screen.findByText('함덕 해수욕장');
      await fireEvent(screen.getByTestId('course-detail-header'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 340, height: 120 } },
      });
      await fireEvent(screen.getByTestId('course-sticky-controls'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 340, height: 190 } },
      });
      await fireEvent.scroll(screen.getByTestId('course-detail-list'), {
        nativeEvent: { contentOffset: { x: 0, y: 1800 } },
      });
      expect(screen.getByTestId('course-controls-spacer')).toHaveStyle({
        height: 190,
      });
      const overlay = StyleSheet.flatten(
        screen.getByTestId('course-controls-motion').props.style,
      );
      expect(overlay.top + overlay.transform[0].translateY).toBe(0);
    } finally {
      eventSpy.mockRestore();
    }
  });

  async function renderCachedCourseWithoutFirstMap(
    stops = mockCourseDetail.itinerary.days[0].stops,
  ) {
    const [first, second] = mockCourseDetail.itinerary.days;
    const key = getCourseDetailQueryKey(mockCourseDetail.courseId);
    let client!: QueryClient;
    function CacheHarness() {
      client = useQueryClient();
      return null;
    }
    const screen = await render(<CacheHarness />);
    client.setQueryDefaults(key, { gcTime: Infinity, staleTime: Infinity });
    client.setQueryData(key, {
      ...mockCourseDetail,
      itinerary: {
        days: [{ ...first, stops, mapImageUrl: null }, second],
      },
    });
    await screen.rerender(
      <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
    );
    return screen;
  }

  it('공항만 있는 날은 일정만 표시하고 지도 복구를 위한 재조회를 생략한다', async () => {
    const [first] = mockCourseDetail.itinerary.days;
    const stop = first.stops[0];
    const airport = {
      ...stop,
      place: { ...stop.place, placeName: '제주국제공항', category: 'AIRPORT' },
    };
    const api = jest.spyOn(commonApi, 'getCourseDetailApi');
    const screen = await renderCachedCourseWithoutFirstMap([airport]);
    expect(screen.getByText('제주국제공항')).toBeTruthy();
    expect(screen.queryByTestId('mini-map-card')).toBeNull();
    expect(
      screen.queryByRole('link', { name: 'Google 지도에서 보기' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: '지도 새로고침' })).toBeNull();
    expect(api).not.toHaveBeenCalled();
  });

  it('상세 재진입 때 캐시에 지도 URL이 누락된 경우 즉시 갱신한다', async () => {
    const [first] = mockCourseDetail.itinerary.days;
    const api = jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);
    const screen = await renderCachedCourseWithoutFirstMap();
    expect(await screen.findByTestId('course-map-image')).toHaveProp('source', {
      uri: first.mapImageUrl,
    });
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('비 HTTPS 주소를 열지 않고 선택한 날의 단일 장소를 검색하며 새로고침으로 지도를 복구한다', async () => {
    const [first, second] = mockCourseDetail.itinerary.days;
    const api = jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValueOnce({
        ...mockCourseDetail,
        itinerary: {
          days: [first, { ...second, mapImageUrl: 'http://maps.test/day2' }],
        },
      })
      .mockResolvedValue(mockCourseDetail);
    const screen = await render(
      <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
    );
    await fireEvent.press(await screen.findByTestId('day-tab-2'));
    expect(screen.queryByTestId('mini-map-card')).toBeNull();
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await fireEvent.press(
      screen.getByRole('link', { name: 'Google 지도에서 보기' }),
    );
    const url = new URL(open.mock.calls[0][0]);
    expect(url.searchParams.get('query')).toBe('비자림');
    expect(url.searchParams.get('query_place_id')).toBe('place-3');
    open.mockRestore();
    await fireEvent.press(
      screen.getByRole('button', { name: '지도 새로고침' }),
    );
    expect(await screen.findByTestId('course-map-image')).toHaveProp('source', {
      uri: second.mapImageUrl,
    });
    expect(api).toHaveBeenCalledTimes(2);
    expect(screen.getByText('비자림')).toBeTruthy();
  });

  it.each([
    mockCourseDetail.itinerary.days[0].mapImageUrl,
    'https://maps.test/day1?signature=renewed',
  ])('이미지 오류 후 상세를 다시 조회해 %s 주소로 로드한다', async (uri) => {
    const [first, second] = mockCourseDetail.itinerary.days;
    const api = jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValueOnce(mockCourseDetail)
      .mockResolvedValueOnce({
        ...mockCourseDetail,
        itinerary: { days: [{ ...first, mapImageUrl: uri }, second] },
      });
    const screen = await render(
      <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
    );
    await fireEvent(await screen.findByTestId('course-map-image'), 'error');
    expect(
      screen.getByRole('link', { name: 'Google 지도에서 보기' }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByTestId('course-map-image')).toHaveProp('source', {
      uri,
    });
    expect(api).toHaveBeenCalledTimes(2);
    expect(screen.getByText('함덕 해수욕장')).toBeTruthy();
  });

  it('재조회 중 네트워크 오류가 발생해도 기존 일정과 지도 링크를 유지한다', async () => {
    const api = jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValueOnce(mockCourseDetail)
      .mockRejectedValueOnce(new Error('offline'));
    const screen = await render(
      <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
    );
    await fireEvent(await screen.findByTestId('course-map-image'), 'error');
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    expect(screen.getByText('함덕 해수욕장')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Google 지도에서 보기' }),
    ).toBeTruthy();
    expect(screen.queryByTestId('retry-button')).toBeNull();
  });

  it('재조회 결과 접근 권한이 사라졌다면 기존 일정과 지도를 숨긴다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValueOnce(mockCourseDetail)
      .mockRejectedValueOnce(new commonApi.ApiError(403, '권한 없음'));
    const screen = await render(
      <CourseDetailScreen courseId={mockCourseDetail.courseId} />,
    );
    await fireEvent(await screen.findByTestId('course-map-image'), 'error');
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('권한 없음')).toBeTruthy();
    expect(screen.queryByText('함덕 해수욕장')).toBeNull();
    expect(screen.queryByTestId('course-map-image')).toBeNull();
  });

  it('총 예상 경비 카드와 원화(₩)/현지통화(exRateIcon) 토글 및 하단 공유 버튼이 정상 작동해야 한다 (UI v3 & API-COURSE-2)', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);

    const { getByText, getByTestId } = await render(
      <CourseDetailScreen courseId='test-course-id-123' />,
    );

    await waitFor(() => {
      expect(getByText('총 예상 경비')).toBeTruthy();
      expect(getByText(/₩\s*350,000/)).toBeTruthy();
      expect(getByTestId('btn-share-bottom')).toBeTruthy();
      expect(getByText('친구에게 코스 공유하기')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(getByTestId('currency-toggle-local'));
    });

    expect(getByText(/\$\s*250/)).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByTestId('currency-toggle-krw'));
    });

    expect(getByText(/₩\s*350,000/)).toBeTruthy();
  });

  it('상단 헤더의 뒤로가기 버튼 클릭 시 onBack 콜백이 호출되어야 한다', async () => {
    const handleBack = jest.fn();
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);

    const { getByTestId, getByText } = await render(
      <CourseDetailScreen courseId='test-course-id-123' onBack={handleBack} />,
    );

    await waitFor(() => {
      expect(getByText('대한민국')).toBeTruthy();
      expect(getByText('제주')).toBeTruthy();
    });

    const backButton = getByTestId('btn-back');
    fireEvent.press(backButton);

    expect(handleBack).toHaveBeenCalledTimes(1);
  });

  it('헤더의 공유 버튼(btn-share) 클릭 시 createShareLinkApi (API-SHARE-1)가 호출되고 Share.share가 구동되어야 한다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);

    const shareApiSpy = jest
      .spyOn(commonApi, 'createShareLinkApi')
      .mockResolvedValue({
        shareUrl: 'https://yeolo.app/share-links/token-123',
        shareToken: 'token-123',
        expiresAt: '2026-08-17T10:00:00.000Z',
      });

    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({
      action: Share.sharedAction,
    });

    const { getByTestId, getByText } = await render(
      <CourseDetailScreen courseId='test-course-id-123' />,
    );

    await waitFor(() => {
      expect(getByText('대한민국')).toBeTruthy();
      expect(getByText('제주')).toBeTruthy();
    });

    const shareButton = getByTestId('btn-share');
    const { Platform } = require('react-native');
    const originalOS = Platform.OS;
    try {
      for (const os of ['ios', 'android']) {
        Platform.OS = os;
        shareSpy.mockClear();
        await act(async () => {
          fireEvent.press(shareButton);
        });

        expect(shareApiSpy).toHaveBeenCalledWith(
          expect.any(String),
          'mock-token',
          'test-course-id-123',
        );
        expect(shareSpy).toHaveBeenCalledTimes(1);
        expect(shareSpy).toHaveBeenCalledWith(
          os === 'ios'
            ? { url: 'https://www.yeolo.app/invite/token-123' }
            : { message: 'https://www.yeolo.app/invite/token-123' },
        );
      }
    } finally {
      Platform.OS = originalOS;
    }
  });

  it('Share.share 실패 시 iOS에서는 Alert, Android에서는 ToastAndroid로 클립보드 복사 완료 알림이 호출되어야 한다', async () => {
    const { Platform, ToastAndroid } = require('react-native');
    const originalOS = Platform.OS;

    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);

    jest.spyOn(commonApi, 'createShareLinkApi').mockResolvedValue({
      shareUrl: 'https://yeolo.app/share-links/token-123',
      shareToken: 'token-123',
      expiresAt: null,
    });

    jest.spyOn(Share, 'share').mockRejectedValue(new Error('Share failed'));
    const setStringSpy = jest.spyOn(Clipboard, 'setString');
    const alertSpy = jest.spyOn(Alert, 'alert');
    const toastSpy = jest.spyOn(ToastAndroid, 'show');

    // iOS Test
    Platform.OS = 'ios';
    const { getByTestId, getByText } = await render(
      <CourseDetailScreen courseId='test-course-id-123' />,
    );

    await waitFor(() => {
      expect(getByText('대한민국')).toBeTruthy();
      expect(getByText('제주')).toBeTruthy();
    });

    const shareButton = getByTestId('btn-share');
    await act(async () => {
      fireEvent.press(shareButton);
    });

    expect(setStringSpy).toHaveBeenCalledWith(
      'https://www.yeolo.app/invite/token-123',
    );
    expect(alertSpy).toHaveBeenCalledWith(
      '공유 링크 복사 완료',
      '공유 링크가 클립보드에 복사되었습니다.',
    );

    // Android Test
    Platform.OS = 'android';
    await act(async () => {
      fireEvent.press(shareButton);
    });

    expect(toastSpy).toHaveBeenCalledWith(
      '공유 링크가 클립보드에 복사되었습니다.',
      ToastAndroid.SHORT,
    );

    Platform.OS = originalOS;
  });

  it.each(['flight', 'hotel', 'ticket'])(
    '코스 %s 예약에 목적지·날짜를 전달하고 자동 검색한다',
    async (kind) => {
      jest
        .spyOn(commonApi, 'getCourseDetailApi')
        .mockResolvedValue(mockCourseDetail);
      const onOpenBooking = jest.fn();
      const { getByTestId, findByText } = await render(
        <CourseDetailScreen
          courseId='test-course-id-123'
          onOpenBooking={onOpenBooking}
        />,
      );
      await findByText('대한민국');
      await findByText('제주');
      await fireEvent.press(getByTestId(`btn-${kind}-cta`));
      expect(onOpenBooking).toHaveBeenCalledWith(kind, {
        keyword: '제주',
        country: '대한민국',
        startDate: '2026-08-01',
        endDate: '2026-08-02',
        autoSearch: true,
      });
    },
  );

  it('다른 날짜를 보고 있어도 첫날 첫 공항을 항공권 도착 공항으로 전달한다', async () => {
    const course = JSON.parse(
      JSON.stringify(mockCourseDetail),
    ) as commonApi.CourseDetail;
    const firstStop = course.itinerary.days[0].stops[0];
    firstStop.place = {
      ...firstStop.place,
      category: 'AIRPORT',
      placeName: '제주국제공항',
    };
    // Day/sequence fields, rather than response ordering or the selected date, identify the entry airport.
    course.itinerary.days[0].stops.reverse();
    course.itinerary.days.reverse();
    jest.spyOn(commonApi, 'getCourseDetailApi').mockResolvedValue(course);
    const onOpenBooking = jest.fn();
    const ui = await render(
      <CourseDetailScreen
        courseId={course.courseId}
        onOpenBooking={onOpenBooking}
      />,
    );
    await ui.findByText('제주');
    await fireEvent.press(ui.getByTestId('day-tab-2'));
    await fireEvent.press(ui.getByTestId('btn-flight-cta'));
    expect(onOpenBooking).toHaveBeenCalledWith('flight', {
      keyword: '제주',
      country: '대한민국',
      startDate: '2026-08-01',
      endDate: '2026-08-02',
      arrivalAirportName: '제주국제공항',
      autoSearch: true,
    });
  });

  it('CourseDetailScreen 마운트 시 AsyncStorage에 recentCourseId를 저장하고 AuthContext 상태를 갱신해야 한다', async () => {
    jest
      .spyOn(commonApi, 'getCourseDetailApi')
      .mockResolvedValue(mockCourseDetail);

    const mockSetRecentCourseId = jest.fn();
    const { AuthContext } = require('../src/context/AuthContext');
    const mockAuthValue = {
      isAuthenticated: true,
      user: { displayName: '테스터' },
      isLoading: false,
      recentCourseId: null,
      setRecentCourseId: mockSetRecentCourseId,
      loginWithGoogle: jest.fn(),
      loginWithApple: jest.fn(),
      logout: jest.fn(),
    };

    await render(
      <AuthContext.Provider value={mockAuthValue}>
        <CourseDetailScreen courseId='test-course-id-123' />
      </AuthContext.Provider>,
    );

    await waitFor(() => {
      expect(mockSetRecentCourseId).toHaveBeenCalledWith('test-course-id-123');
    });

    expect(await AsyncStorage.getItem('recentCourseId')).toBe(
      'test-course-id-123',
    );
  });
});

it('각 날짜의 첫 장소는 길찾기를 숨기고 이후에는 바로 앞 장소에서 출발한다', async () => {
  const course = JSON.parse(
    JSON.stringify(mockCourseDetail),
  ) as commonApi.CourseDetail;
  const [firstDay, secondDay] = course.itinerary.days;
  firstDay.stops.push({ ...secondDay.stops[0], sequence: 3 });
  firstDay.stops[1].transportToNext = undefined;
  jest.spyOn(commonApi, 'getCourseDetailApi').mockResolvedValue(course);
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const screen = await render(
    <CourseDetailScreen courseId={course.courseId} />,
  );
  await screen.findByText('함덕 해수욕장');
  const [first, second, third] = screen.getAllByTestId('place-card');
  expect(within(first).queryByRole('link', { name: /길찾기/ })).toBeNull();
  expect(screen.queryByTestId('transit-card')).toBeNull();
  await fireEvent.press(within(second).getByRole('link', { name: /길찾기/ }));
  await fireEvent.press(within(third).getByRole('link', { name: /길찾기/ }));
  expect(
    open.mock.calls.map(([url]) => {
      const params = new URL(url).searchParams;
      return [
        params.get('origin_place_id'),
        params.get('destination_place_id'),
      ];
    }),
  ).toEqual([
    ['place-1', 'place-2'],
    ['place-2', 'place-3'],
  ]);

  await fireEvent.press(screen.getByTestId('day-tab-2'));
  expect(screen.getByText('비자림')).toBeTruthy();
  expect(screen.queryByRole('link', { name: /길찾기/ })).toBeNull();
  expect(screen.getByTestId('map-link-1')).toBeTruthy();
});

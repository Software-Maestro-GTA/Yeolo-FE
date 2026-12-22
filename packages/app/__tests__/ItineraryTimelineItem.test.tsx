/**
 * @file ItineraryTimelineItem.test.tsx
 * @description 일정 카드의 장소 ID 지도 연결과 도착지 길찾기, 추천 이유·메모 표시를 검증합니다.
 */
import React from 'react';
import { fireEvent, waitFor, within } from '@testing-library/react-native';
import { Alert, Linking } from 'react-native';
import { renderWithQueryClient as render } from './test-utils';
import { ItineraryTimelineItem } from '../src/components/course/ItineraryTimelineItem';
import { COURSE_UI } from '../src/constants/courseUiStrings';
import type { ItineraryStop } from '@yeolo/common';

const baseStop: ItineraryStop = {
  sequence: 1,
  arrivalTime: '10:00',
  stayMinutes: 90,
  memo: '',
  reason: '',
  cost: 0,
  place: {
    placeId: 'ChIJ_yeolo_test_place',
    placeName: '함덕 해수욕장',
    category: 'NATURE',
  },
  transportToNext: {
    type: 'transit',
    distance: 15000,
    minutes: 30,
    cost: 0,
    memo: '대중교통 이동',
  },
};

describe('ItineraryTimelineItem', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('장소 이름·바로가기와 지도 아이콘 모두 같은 Google Place ID 링크를 연다', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const { getByText, getByTestId } = await render(
      <ItineraryTimelineItem stop={baseStop} />,
    );
    await fireEvent.press(getByText('함덕 해수욕장'));
    await fireEvent.press(getByTestId('map-link-1'));
    expect(openURL).toHaveBeenCalledTimes(2);
    expect(openURL.mock.calls[0][0]).toBe(openURL.mock.calls[1][0]);
    const url = new URL(openURL.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe(
      'https://www.google.com/maps/search/',
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      api: '1',
      query: '함덕 해수욕장',
      query_place_id: 'ChIJ_yeolo_test_place',
    });
  });

  it.each([null, ' '])(
    'Place ID가 %p이면 인코딩된 장소명으로 검색한다',
    async (placeId) => {
      const openURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);
      const stop = {
        ...baseStop,
        place: {
          ...baseStop.place,
          placeId,
          placeName: '카페 A&B / 서울',
        },
      };
      const { getByTestId } = await render(
        <ItineraryTimelineItem stop={stop} />,
      );
      await fireEvent.press(getByTestId('map-link-1'));
      const url = new URL(openURL.mock.calls[0][0]);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        api: '1',
        query: '카페 A&B / 서울',
      });
    },
  );

  it('이전 내부 UUID 필드가 남아 있어도 Google ID 대신 전달하지 않는다', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const stop = {
      ...baseStop,
      place: {
        ...baseStop.place,
        placeId: '50b5aac6-a2af-453c-8d77-8e7ae6e266b6',
      },
    };
    const { getByTestId } = await render(<ItineraryTimelineItem stop={stop} />);
    await fireEvent.press(getByTestId('map-link-1'));
    const url = new URL(openURL.mock.calls[0][0]);
    expect(url.searchParams.get('query')).toBe(baseStop.place.placeName);
    expect(url.searchParams.has('query_place_id')).toBe(false);
    expect(openURL.mock.calls[0][0]).not.toContain(stop.place.placeId);
  });

  it('장소명이 없어도 Place ID로 지도 링크를 연다', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const { getByTestId } = await render(
      <ItineraryTimelineItem
        stop={{ ...baseStop, place: { ...baseStop.place, placeName: ' ' } }}
      />,
    );
    await fireEvent.press(getByTestId('map-link-1'));
    const url = new URL(openURL.mock.calls[0][0]);
    expect(url.searchParams.get('query')).toBe('ChIJ_yeolo_test_place');
    expect(url.searchParams.get('query_place_id')).toBe(
      'ChIJ_yeolo_test_place',
    );
  });

  it('Place ID와 장소명이 모두 없으면 빈 검색 대신 안내를 표시한다', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { getByTestId } = await render(
      <ItineraryTimelineItem
        stop={{
          ...baseStop,
          place: { ...baseStop.place, placeId: '', placeName: '' },
        }}
      />,
    );
    await fireEvent.press(getByTestId('map-link-1'));
    expect(openURL).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(COURSE_UI.MAP_ERROR);
  });

  it('지도 링크를 열 수 없으면 기존 오류 안내를 표시한다', async () => {
    jest
      .spyOn(Linking, 'openURL')
      .mockRejectedValue(new Error('Cannot open URL'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { getByTestId } = await render(
      <ItineraryTimelineItem stop={baseStop} />,
    );
    await fireEvent.press(getByTestId('map-link-1'));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(COURSE_UI.MAP_ERROR),
    );
  });

  it('첫 장소는 지도 핀만 제공하고 기존 교통 정보는 숨긴다', async () => {
    const screen = await render(<ItineraryTimelineItem stop={baseStop} />);
    expect(screen.getByText('함덕 해수욕장')).toBeTruthy();
    expect(screen.getByText('자연·산책')).toBeTruthy();
    expect(screen.getByTestId('map-link-1')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /길찾기/ })).toBeNull();
    expect(screen.queryByTestId('transit-card')).toBeNull();
    expect(screen.queryByText(/대중교통|30분 소요|교통비 별도/)).toBeNull();
  });

  it('reason과 memo가 모두 존재할 때 아이콘 구분과 함께 둘 다 노출되어야 한다', async () => {
    const stop: ItineraryStop = {
      ...baseStop,
      reason: '바다 전망 추천',
      memo: '오픈런 추천',
    };

    const { getByText } = await render(<ItineraryTimelineItem stop={stop} />);

    expect(getByText('바다 전망 추천')).toBeTruthy();
    expect(getByText('오픈런 추천')).toBeTruthy();
  });

  it('reason만 존재할 때 reason만 노출되어야 한다', async () => {
    const stop: ItineraryStop = {
      ...baseStop,
      reason: '바다 전망 추천',
      memo: '',
    };

    const { getByText, queryByText } = await render(
      <ItineraryTimelineItem stop={stop} />,
    );

    expect(getByText('바다 전망 추천')).toBeTruthy();
    expect(queryByText('오픈런 추천')).toBeNull();
  });

  it('memo만 존재할 때 memo만 노출되어야 한다', async () => {
    const stop: ItineraryStop = {
      ...baseStop,
      reason: '',
      memo: '오픈런 추천',
    };

    const { getByText, queryByText } = await render(
      <ItineraryTimelineItem stop={stop} />,
    );

    expect(getByText('오픈런 추천')).toBeTruthy();
    expect(queryByText('바다 전망 추천')).toBeNull();
  });

  it('reason과 memo가 모두 비어있을 때 정보 없음이 노출되어야 한다', async () => {
    const stop: ItineraryStop = {
      ...baseStop,
      reason: '',
      memo: '',
    };

    const { getByText } = await render(<ItineraryTimelineItem stop={stop} />);

    expect(getByText('정보 없음')).toBeTruthy();
  });

  it('reason과 memo가 완전히 동일할 때 중복 노출되지 않아야 한다', async () => {
    const stop: ItineraryStop = {
      ...baseStop,
      reason: '바다 전망 추천',
      memo: '바다 전망 추천',
    };

    const { getByText, getAllByText } = await render(
      <ItineraryTimelineItem stop={stop} />,
    );

    expect(getByText('바다 전망 추천')).toBeTruthy();
    expect(getAllByText('바다 전망 추천').length).toBe(1);
  });

  const destination: ItineraryStop = {
    ...baseStop,
    sequence: 2,
    cost: 15000,
    place: {
      ...baseStop.place,
      placeId: 'ChIJ_next_place',
      placeName: '카페 A&B / 제주',
    },
    transportToNext: undefined,
  };

  it.each<ItineraryStop['transportToNext']>([
    undefined,
    { type: 'unknown', distance: null, minutes: null, memo: null },
    {
      type: 'transit',
      distance: 15000,
      minutes: 30,
      cost: 2500,
      memo: '101번 버스',
    },
    { type: 'walking', distance: 500, minutes: 10, cost: 0, memo: '' },
  ])(
    '교통 정보(%p)와 관계없이 도착지 카드에서 핀 왼쪽에 길찾기를 제공한다',
    async (transportToNext) => {
      const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
      const screen = await render(
        <ItineraryTimelineItem
          stop={{ ...destination, transportToNext }}
          previousPlace={baseStop.place}
        />,
      );
      const card = within(screen.getByTestId('place-card'));
      expect(card.getByText('₩15,000')).toBeTruthy();
      expect(screen.queryByTestId('transit-card')).toBeNull();
      expect(
        screen.queryByText(
          /이동 경로|km|분 소요|₩2,500|101번 버스|교통비|도보|추천 동선|길찾기/,
        ),
      ).toBeNull();
      const directions = card.getByRole('link', {
        name: '함덕 해수욕장에서 카페 A&B / 제주까지 Google 지도에서 길찾기',
      });
      const links = card.getAllByRole('link');
      expect(links.indexOf(directions)).toBe(
        links.indexOf(card.getByTestId('map-link-2')) - 1,
      );
      await fireEvent.press(directions);
      const url = new URL(open.mock.calls[0][0]);
      expect(url.origin + url.pathname).toBe(
        'https://www.google.com/maps/dir/',
      );
      expect(Object.fromEntries(url.searchParams)).toEqual({
        api: '1',
        origin: baseStop.place.placeName,
        origin_place_id: baseStop.place.placeId,
        destination: destination.place.placeName,
        destination_place_id: destination.place.placeId,
      });
      await fireEvent.press(card.getByTestId('map-link-2'));
      expect(
        new URL(open.mock.calls[1][0]).searchParams.get('query_place_id'),
      ).toBe(destination.place.placeId);
    },
  );

  it('Place ID가 없는 도착지는 장소명으로 길찾기를 연다', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const screen = await render(
      <ItineraryTimelineItem
        stop={{ ...destination, place: { ...destination.place, placeId: '' } }}
        previousPlace={baseStop.place}
      />,
    );
    await fireEvent.press(screen.getByRole('link', { name: /길찾기/ }));
    const url = new URL(open.mock.calls[0][0]);
    expect(url.searchParams.get('destination')).toBe(
      destination.place.placeName,
    );
    expect(url.searchParams.has('destination_place_id')).toBe(false);
    expect(url.searchParams.get('origin_place_id')).toBe(
      baseStop.place.placeId,
    );
  });

  it('출발지 정보가 부족하면 길찾기만 숨긴다', async () => {
    const screen = await render(
      <ItineraryTimelineItem
        stop={destination}
        previousPlace={{ ...baseStop.place, placeId: '', placeName: '' }}
      />,
    );
    expect(screen.queryByRole('link', { name: /길찾기/ })).toBeNull();
    expect(screen.getByTestId('map-link-2')).toBeTruthy();
  });

  it('길찾기를 열 수 없으면 오류를 안내한다', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('unavailable'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const screen = await render(
      <ItineraryTimelineItem
        stop={destination}
        previousPlace={baseStop.place}
      />,
    );
    await fireEvent.press(screen.getByRole('link', { name: /길찾기/ }));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(COURSE_UI.MAP_ERROR),
    );
  });
});

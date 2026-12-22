/**
 * @file ReelRouteMap.test.tsx
 * @description Static itinerary map caching, fallback, retry and stale loading contracts.
 */
import React from 'react';
import { Image as NativeImage } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { Image } from 'expo-image';
import { ReelRouteMap } from '../src/components/course/ReelRouteMap';
import { renderWithQueryClient as render } from './test-utils';
import { reelCourse } from './mocks/reel-fixtures';
import { UI_STRINGS } from '../src/constants/strings';
import { APP_CONFIG } from '../src/constants/config';

jest.mock('expo-image', () => ({
  Image: { getCachePathAsync: jest.fn(), prefetch: jest.fn() },
}));

const day = reelCourse.itinerary.days[0];
const path = '/cache/map.png';
const snapshot = { uri: 'file:///cache/map.png', points: [] };
const mount = async (mapImageUrl = day.mapImageUrl) => {
  const onReady = jest.fn();
  const ui = await render(
    <ReelRouteMap
      day={{ ...day, mapImageUrl }}
      onReady={onReady}
      disabled={false}
    />,
  );
  return { ...ui, onReady };
};
describe('ReelRouteMap', () => {
  beforeEach(() => {
    jest
      .spyOn(NativeImage, 'getSize')
      .mockImplementation(async () => ({ width: 640, height: 320 }));
    jest.mocked(Image.getCachePathAsync).mockReset().mockResolvedValue(path);
    jest.mocked(Image.prefetch).mockReset().mockResolvedValue(true);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });
  it('상세 화면에서 불러온 지도의 로컬 파일만 전달한다', async () => {
    const { onReady, queryByText } = await mount();
    await waitFor(() => expect(onReady).toHaveBeenLastCalledWith(snapshot));
    expect(queryByText(UI_STRINGS.REEL.MAP_LOADING)).toBeNull();
    expect(Image.getCachePathAsync).toHaveBeenCalledWith(day.mapImageUrl);
    expect(Image.prefetch).not.toHaveBeenCalled();
  });
  it('캐시에 손상된 이미지가 있으면 지도를 생략하고 재시도를 제공한다', async () => {
    jest.mocked(NativeImage.getSize).mockImplementationOnce(async () => {
      throw new Error('corrupt');
    });
    const { onReady, getByTestId } = await mount();
    expect(NativeImage.getSize).toHaveBeenCalledWith(snapshot.uri);
    expect(onReady).toHaveBeenLastCalledWith(null);
    expect(getByTestId('reel-map-retry')).toBeTruthy();
  });
  it('캐시에 없으면 서버가 제공한 일차별 URL로 한 번 불러온다', async () => {
    jest.mocked(Image.getCachePathAsync).mockResolvedValueOnce(null);
    const { onReady, rerender } = await mount();
    await waitFor(() => expect(onReady).toHaveBeenLastCalledWith(snapshot));
    await rerender(
      <ReelRouteMap
        day={{ ...day, memo: '수정' }}
        onReady={onReady}
        disabled={false}
      />,
    );
    expect(Image.prefetch).toHaveBeenCalledTimes(1);
    expect(Image.prefetch).toHaveBeenCalledWith(day.mapImageUrl, 'disk');
    expect(Image.getCachePathAsync).toHaveBeenCalledTimes(2);
  });
  it.each([
    null,
    '',
    'file:///photos/private.png',
    'http://maps.test/first.png',
  ])('지도 URL이 유효하지 않으면 사진만 내보낸다 (%s)', async (url) => {
    const { onReady, queryByText } = await mount(url);
    expect(onReady).toHaveBeenLastCalledWith(null);
    expect(Image.getCachePathAsync).not.toHaveBeenCalled();
    expect(Image.prefetch).not.toHaveBeenCalled();
    expect(queryByText(UI_STRINGS.REEL.MAP_ERROR)).toBeNull();
  });
  it('지도 요청 실패 시 사진만 내보낼 수 있고 재시도할 수 있다', async () => {
    jest.mocked(Image.getCachePathAsync).mockResolvedValueOnce(null);
    jest.mocked(Image.prefetch).mockRejectedValueOnce(new Error('offline'));
    const { onReady, findByText, getByTestId } = await mount();
    await findByText(UI_STRINGS.REEL.MAP_ERROR);
    expect(onReady).toHaveBeenLastCalledWith(null);
    await fireEvent.press(getByTestId('reel-map-retry'));
    expect(onReady).toHaveBeenLastCalledWith(snapshot);
  });
  it('지도 파일이 없는 경우 원격 URL을 네이티브 모듈에 전달하지 않는다', async () => {
    jest.mocked(Image.getCachePathAsync).mockResolvedValue(null);
    const { onReady, findByText } = await mount();
    await findByText(UI_STRINGS.REEL.MAP_ERROR);
    expect(onReady).toHaveBeenLastCalledWith(null);
  });
  it('날짜 변경 후 이전 날 지도가 늦게 도착해도 현재 지도를 유지한다', async () => {
    let resolve!: (uri: string) => void;
    jest.mocked(Image.getCachePathAsync).mockReturnValueOnce(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const { onReady, rerender } = await mount();
    expect(onReady).toHaveBeenLastCalledWith(undefined);
    await rerender(
      <ReelRouteMap
        day={reelCourse.itinerary.days[1]}
        onReady={onReady}
        disabled={false}
      />,
    );
    expect(Image.getCachePathAsync).toHaveBeenLastCalledWith(
      reelCourse.itinerary.days[1].mapImageUrl,
    );
    await act(() => resolve('/cache/old.png'));
    expect(onReady).toHaveBeenLastCalledWith(snapshot);
  });
  it('지도를 기다리다 시간을 넘기면 지도를 생략하고 늦은 응답을 무시한다', async () => {
    jest.useFakeTimers();
    let resolve!: (uri: string) => void;
    jest.mocked(Image.getCachePathAsync).mockReturnValueOnce(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const { onReady, getByTestId } = await mount();
    await act(() => jest.advanceTimersByTime(APP_CONFIG.REEL.MAP_TIMEOUT_MS));
    expect(onReady).toHaveBeenLastCalledWith(null);
    expect(getByTestId('reel-map-retry')).toBeTruthy();
    await act(() => resolve('/cache/late.png'));
    expect(onReady).not.toHaveBeenCalledWith(snapshot);
    expect(onReady).toHaveBeenLastCalledWith(null);
  });
});

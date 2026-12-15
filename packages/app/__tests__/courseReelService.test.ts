/**
 * @file courseReelService.test.ts
 * @description Reel story ordering, validation, picker cancellation and native export/listener contracts.
 */
import { Image } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as ImagePicker from 'expo-image-picker';
import {
  buildReelPlan,
  applyReelDayEdits,
  reelStopKey,
  reelPhotoStops,
  generateReel,
  pickReelPhoto,
  cancelReel,
  saveReel,
  shareReel,
  previewReel,
} from '../src/services/courseReelService';
import { reelCourse, reelStop } from './mocks/reel-fixtures';
import { UI_STRINGS } from '../src/constants/strings';

jest.mock('expo', () => ({ requireOptionalNativeModule: jest.fn() }));
const day = reelCourse.itinerary.days[0];
const photos = [
  { placeId: '바다', uri: 'file:///sea.jpg', caption: '바다와 우리' },
  { placeId: '카페', uri: 'file:///cafe.jpg', caption: '커피 한 잔' },
];

describe('course reel service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(Image, 'getSize')
      .mockImplementation(async () => ({ width: 640, height: 320 }));
  });
  afterEach(() => jest.restoreAllMocks());
  it('장소 ID가 없어도 사진 키를 보존하고 삭제한 장소가 찍힌 정적 지도를 무효화한다', () => {
    const original = {
      ...day,
      stops: day.stops.map((stop) => ({
        ...stop,
        place: { ...stop.place, placeId: '' },
      })),
    };
    const edited = applyReelDayEdits(original, {
      deleted: ['stop:1'],
    });
    expect(edited.stops).toHaveLength(1);
    expect(edited.mapImageUrl).toBeNull();
    const plan = buildReelPlan(
      edited,
      [
        {
          placeId: 'stop:2',
          uri: 'file:///sea.jpg',
          placeName: '바다',
          caption: '간직할 사진',
        },
      ],
      '부산',
      '',
      undefined,
      { uri: 'file:///map.png', points: [{ x: 0.3, y: 0.4, label: '2' }] },
    );
    expect(plan.scenes[1]).toMatchObject({
      title: '바다',
      caption: '간직할 사진',
      number: '1',
    });
    expect(plan.scenes.at(-1)?.points[0]).toMatchObject({
      label: '1',
      name: '바다',
    });
    expect(original.stops).toHaveLength(2);
    expect(original.mapImageUrl).toBe(day.mapImageUrl);
    const order = ['stop:2', 'stop:1'];
    expect(
      reelPhotoStops(original, order).map((stop) => stop.place.placeName),
    ).toEqual(['바다', '카페']);
    const ordered = buildReelPlan(
      original,
      [
        { placeId: 'stop:1', uri: 'file:///cafe.jpg', caption: '커피 한 잔' },
        { placeId: 'stop:2', uri: 'file:///sea.jpg', caption: '바다 산책' },
      ],
      '부산',
      '',
      undefined,
      {
        uri: 'file:///map.png',
        points: [
          { x: 0.1, y: 0.4, label: '1' },
          { x: 0.7, y: 0.4, label: '2' },
        ],
      },
      order,
    );
    expect(
      ordered.scenes
        .filter((scene) => scene.role === 'stop')
        .map((scene) => [scene.uri, scene.caption, scene.number]),
    ).toEqual([
      ['file:///sea.jpg', '바다 산책', '1'],
      ['file:///cafe.jpg', '커피 한 잔', '2'],
    ]);
    expect(
      ordered.scenes.at(-1)?.points.map((point) => [point.label, point.name]),
    ).toEqual([
      ['1', '바다'],
      ['2', '카페'],
    ]);
  });
  it('7곳을 앱의 한 스토리보드로 만들고 사진 다음 완성 지도를 4초 보여준다', () => {
    const stops = Array.from({ length: 7 }, (_, index) =>
      reelStop(String(index), index + 1),
    );
    const selected = stops.map((stop) => ({
      placeId: reelStopKey(stop),
      uri: 'file:///photo.jpg',
      caption: '',
    }));
    const plan = buildReelPlan(
      { ...day, stops },
      selected,
      '서울 하루 코스',
      '저장해 두기',
      undefined,
      { uri: 'file:///map.png', points: [] },
    );
    expect(plan.scenes.map((scene) => scene.kind)).toEqual([
      'photo',
      ...Array(7).fill('photo'),
      'route',
    ]);
    expect(
      plan.scenes
        .filter((scene) => scene.role === 'stop')
        .map((scene) => scene.number),
    ).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(plan.scenes.find((scene) => scene.kind === 'route')?.seconds).toBe(
      4,
    );
    expect(plan.scenes.reduce((sum, scene) => sum + scene.seconds, 0)).toBe(
      26.5,
    );
    expect(plan.textColor).toBe('#FFFFFF');
    expect(
      plan.layout.markerIntervalSeconds * 6 + plan.layout.markerFadeSeconds,
    ).toBeLessThan(3);
  });

  it('캡처한 Google Maps 배경과 SDK 투영 좌표를 그대로 영상에 반영한다', () => {
    const map = {
      uri: 'file:///map.png',
      points: [
        { x: 0.2, y: 0.3, label: '1' },
        { x: 0.6, y: 0.4, label: '2' },
      ],
    };
    const plan = buildReelPlan(
      day,
      [
        {
          ...photos[1],
          placeName: '우리의 카페',
          caption: '기억하고 싶은 순간',
        },
      ],
      '부산',
      '',
      undefined,
      map,
    );
    const route = plan.scenes.find((scene) => scene.kind === 'route')!;
    expect(route.uri).toBe(map.uri);
    expect(route.points).toHaveLength(1);
    expect(route.points[0]).toMatchObject({ label: '1', name: '우리의 카페' });
    expect(route.points[0].x * 720).toBeGreaterThan(plan.layout.mapX);
    expect(route.points[0].x * 720).toBeLessThan(
      plan.layout.mapX + plan.layout.mapSize,
    );
    expect(map.points[0]).toEqual({ x: 0.2, y: 0.3, label: '1' });
    expect(plan.scenes.find((scene) => scene.role === 'stop')).toMatchObject({
      title: '우리의 카페',
      caption: '기억하고 싶은 순간',
    });
  });
  it('소개 설명을 비우면 자동 문구를 넣지 않고 마지막 장면은 지도로 끝난다', () => {
    const plan = buildReelPlan(day, photos, '', '', undefined, {
      uri: 'file:///map.png',
      points: [],
    });
    expect(plan.scenes[0].title).toBe('여행지 여행 코스 2곳');
    expect(plan.scenes[0].caption).toBe('');
    expect(plan.scenes.at(-1)).toMatchObject({
      kind: 'route',
      title: '',
      caption: '2026. 10. 03.',
    });
  });
  it('지도 파일이 없으면 빈 지도 장면 없이 사진만 내보낸다', async () => {
    const generateAsync = jest.fn().mockResolvedValue('file:///video.mp4');
    (requireOptionalNativeModule as jest.Mock).mockReturnValue({
      generateAsync,
      rendererVersion: 7,
      addListener: () => ({ remove: jest.fn() }),
    });
    const plan = buildReelPlan(day, photos, '', '', undefined, null);
    expect(plan.scenes.map((scene) => scene.role)).toEqual([
      'hook',
      'stop',
      'stop',
    ]);
    await expect(generateReel(plan, jest.fn())).resolves.toBe(
      'file:///video.mp4',
    );
    expect(JSON.parse(generateAsync.mock.calls[0][0])).toEqual(plan);
  });
  it('같은 장소를 다시 방문해도 사진을 중복으로 세지 않는다', () => {
    const revisited = {
      ...day,
      stops: [
        ...day.stops,
        ...Array.from({ length: 5 }, (_, i) => reelStop('카페', i + 3)),
      ],
    };
    const plan = buildReelPlan(revisited, photos, '하루', '');
    expect(plan.scenes.filter((s) => s.title === '카페')).toHaveLength(1);
    expect(revisited.stops).toHaveLength(7);
  });
  it.each([undefined, null, '', '   '])(
    'Google 장소 ID가 없어도 서로 다른 일정 장소를 누락하지 않는다 (ID=%s)',
    (placeId) => {
      const missingIds = {
        ...day,
        stops: day.stops.map((stop) => ({
          ...stop,
          place: {
            ...stop.place,
            placeId: placeId as unknown as string,
          },
        })),
      };
      expect(
        reelPhotoStops(missingIds).map((stop) => stop.place.placeName),
      ).toEqual(['카페', '바다']);
    },
  );
  it('선택한 첫 장면을 쓰되 본문 사진은 코스의 방문 순서로 배치한다', () => {
    const plan = buildReelPlan(
      day,
      photos,
      '부산 하루',
      '오래 기억하기',
      '바다',
      { uri: 'file:///map.png', points: [] },
    );
    expect(plan).toMatchObject({ width: 720, height: 1280, fps: 24 });
    expect(plan.scenes.map((s) => s.uri)).toEqual([
      'file:///sea.jpg',
      'file:///cafe.jpg',
      'file:///sea.jpg',
      'file:///map.png',
    ]);
    expect(plan.scenes[0].caption).toBe('오래 기억하기');
    expect(plan.scenes.reduce((n, s) => n + s.seconds, 0)).toBe(11.5);
    expect(day.stops[0].sequence).toBe(2);
  });
  it('현재 날짜와 관계없는 사진이나 빈 사진으로 영상을 만들지 않는다', () => {
    expect(() => buildReelPlan(day, [], '', '')).toThrow(
      UI_STRINGS.REEL.EMPTY_PHOTOS,
    );
    expect(() =>
      buildReelPlan(
        day,
        [{ placeId: '야경', uri: 'file:///night.jpg', caption: '' }],
        '',
        '',
      ),
    ).toThrow(UI_STRINGS.REEL.EMPTY_PHOTOS);
  });
  it('7곳 상한과 문구 길이를 지키고 없는 첫 장소는 첫 방문 사진으로 대체한다', () => {
    const stops = Array.from({ length: 8 }, (_, i) =>
      reelStop(String(i), i + 1),
    );
    const eight = stops.map((s) => ({
      placeId: reelStopKey(s),
      uri: 'file:///photo.jpg',
      caption: '',
    }));
    expect(() => buildReelPlan({ ...day, stops }, eight, '', '')).toThrow(
      UI_STRINGS.REEL.LIMIT,
    );
    const plan = buildReelPlan(
      day,
      photos,
      'a'.repeat(100),
      'b'.repeat(100),
      'missing',
    );
    expect(plan.scenes[0].uri).toBe('file:///cafe.jpg');
    expect(plan.scenes[0].title.length).toBe(40);
    expect(plan.scenes[0].caption.length).toBe(80);
  });
  it('정적 지도 원본에는 새 마커를 덧그리지 않고, 순서를 바꾸면 기존 지도는 내보내지 않는다', () => {
    const snapshot = { uri: 'file:///map.png', points: [] };
    const original = buildReelPlan(day, photos, '', '', undefined, snapshot);
    expect(original.scenes.at(-1)).toMatchObject({
      ...snapshot,
      kind: 'route',
    });
    const changed = buildReelPlan(day, photos, '', '', undefined, snapshot, [
      '바다',
      '카페',
    ]);
    expect(changed.scenes.map((scene) => scene.role)).toEqual([
      'hook',
      'stop',
      'stop',
    ]);
    expect(changed.scenes[1].title).toBe('바다');
  });
  it('사진 선택 취소 시 null을 반환하고 전체 보관함 권한을 요청하지 않는다', async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({
      canceled: true,
      assets: null,
    });
    expect(await pickReelPhoto()).toBeNull();
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
      }),
    );
    expect(
      ImagePicker.requestMediaLibraryPermissionsAsync,
    ).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    '실제 MP4 요청 완료/실패 후 진행 리스너를 제거한다 (실패=%s)',
    async (fail) => {
      let listener: (event: {
        jobId: string;
        progress: number;
      }) => void = () => {};
      const remove = jest.fn();
      const module = {
        rendererVersion: 7,
        addListener: jest.fn((_, cb) => {
          listener = cb;
          return { remove };
        }),
        generateAsync: jest.fn(async (_json, jobId) => {
          listener({ jobId: 'other', progress: 0.5 });
          listener({ jobId, progress: 0.8 });
          if (fail) throw new Error('encoder failed');
          return 'file:///reel.mp4';
        }),
      };
      (requireOptionalNativeModule as jest.Mock).mockReturnValue(module);
      const progress = jest.fn();
      const plan = buildReelPlan(day, photos, '부산', '', undefined, {
        uri: 'file:///map.png',
        points: [],
      });
      if (fail)
        await expect(generateReel(plan, progress)).rejects.toThrow(
          'encoder failed',
        );
      else expect(await generateReel(plan, progress)).toBe('file:///reel.mp4');
      expect(progress).toHaveBeenCalledTimes(1);
      expect(progress).toHaveBeenCalledWith(0.8);
      expect(JSON.parse(module.generateAsync.mock.calls[0][0])).toEqual(plan);
      expect(remove).toHaveBeenCalledTimes(1);
    },
  );
  it('내보내기 전에 지도 캐시가 삭제되면 원본 사진 장면을 유지하고 지도만 생략한다', async () => {
    jest.mocked(Image.getSize).mockImplementationOnce(async () => {
      throw new Error('missing');
    });
    const generateAsync = jest.fn().mockResolvedValue('file:///reel.mp4');
    (requireOptionalNativeModule as jest.Mock).mockReturnValue({
      rendererVersion: 7,
      generateAsync,
      addListener: () => ({ remove: jest.fn() }),
    });
    const plan = buildReelPlan(day, photos, '부산', '', undefined, {
      uri: 'file:///map.png',
      points: [],
    });
    await expect(generateReel(plan, jest.fn())).resolves.toBe(
      'file:///reel.mp4',
    );
    expect(Image.getSize).toHaveBeenCalledWith('file:///map.png');
    expect(JSON.parse(generateAsync.mock.calls[0][0]).scenes).toEqual(
      plan.scenes.filter((s) => s.kind === 'photo'),
    );
    expect(plan.scenes.at(-1)?.kind).toBe('route');
  });
  it('이전 네이티브 렌더러는 다른 디자인으로 내보내지 않고 업데이트를 안내한다', async () => {
    const generateAsync = jest.fn();
    (requireOptionalNativeModule as jest.Mock).mockReturnValue({
      rendererVersion: 1,
      generateAsync,
    });
    const plan = buildReelPlan(day, photos, '', '', undefined, {
      uri: 'file:///map.png',
      points: [],
    });
    await expect(generateReel(plan, jest.fn())).rejects.toThrow(
      UI_STRINGS.REEL.UNAVAILABLE,
    );
    expect(generateAsync).not.toHaveBeenCalled();
  });

  it('모듈 없는 기존 앱에서 성공을 가장하지 않고 업데이트 안내를 반환한다', async () => {
    (requireOptionalNativeModule as jest.Mock).mockReturnValue(null);
    await expect(
      generateReel(buildReelPlan(day, photos, '', ''), jest.fn()),
    ).rejects.toThrow(UI_STRINGS.REEL.UNAVAILABLE);
    expect(() => cancelReel()).not.toThrow();
  });
  it('완성된 MP4 경로를 저장·재생·공유 모듈로 전달한다', async () => {
    const module = {
      saveAsync: jest.fn(),
      shareAsync: jest.fn(),
      previewAsync: jest.fn(),
      cancel: jest.fn(),
    };
    (requireOptionalNativeModule as jest.Mock).mockReturnValue(module);
    await saveReel('file:///reel.mp4');
    await shareReel('file:///reel.mp4');
    await previewReel('file:///reel.mp4');
    cancelReel();
    for (const action of [
      module.saveAsync,
      module.shareAsync,
      module.previewAsync,
    ])
      expect(action).toHaveBeenCalledWith('file:///reel.mp4');
    expect(module.cancel).toHaveBeenCalledTimes(1);
  });
});

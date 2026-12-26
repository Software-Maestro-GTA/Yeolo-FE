/**
 * @file analytics.test.ts
 * @description Firebase로 넘기는 웹 유입 정보와 전환 및 수집 중지 동작을 검증합니다.
 */
import { waitFor } from '@testing-library/react';

const mockInitialize = jest.fn(() => ({}));
const mockLog = jest.fn();
const mockSupported = jest.fn();
const mockCollection = jest.fn();
const mockDefaults = jest.fn();
const mockConsent = jest.fn();
jest.mock('firebase/app', () => ({
  initializeApp: jest.fn(() => ({ name: '[DEFAULT]' })),
}));
jest.mock('firebase/analytics', () => ({
  initializeAnalytics: mockInitialize,
  logEvent: mockLog,
  isSupported: mockSupported,
  setDefaultEventParameters: mockDefaults,
  setAnalyticsCollectionEnabled: mockCollection,
  setConsent: mockConsent,
}));

const env = process.env;
let analytics: typeof import('./analytics');
let choices: typeof import('./analyticsConsent');
beforeEach(async () => {
  jest.resetModules();
  jest.clearAllMocks();
  process.env = {
    ...env,
    NEXT_PUBLIC_FIREBASE_API_KEY: 'test',
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo',
    NEXT_PUBLIC_FIREBASE_APP_ID: '1:123:web:abc',
    NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: 'G-TEST',
  };
  localStorage.clear();
  history.replaceState(null, '', '/');
  mockSupported.mockResolvedValue(true);
  analytics = await import('./analytics');
  choices = await import('./analyticsConsent');
});
afterEach(() => {
  process.env = env;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('동의 전 또는 설정 누락 시 Firebase를 시작하지 않고 탐색을 즉시 계속한다', () => {
  const go = jest.fn();
  analytics.syncAnalyticsPage();
  analytics.trackOutbound('booking_partner_opened', {}, go);
  choices.saveAnalyticsConsent('denied');
  analytics.trackEvent('course_generation_complete');
  choices.saveAnalyticsConsent('granted');
  delete process.env.NEXT_PUBLIC_FIREBASE_APP_ID;
  analytics.trackOutbound('booking_partner_opened', {}, go);
  expect(go).toHaveBeenCalledTimes(2);
  expect(mockSupported).not.toHaveBeenCalled();
  expect(mockLog).not.toHaveBeenCalled();
});

it('웹 성능은 동의한 문서의 시작 화면과 허용된 수치만 전송한다', async () => {
  analytics.reportWebVital({ name: 'LCP', value: 300 });
  expect(mockSupported).not.toHaveBeenCalled();
  history.replaceState(null, '', '/taste?login=private');
  choices.saveAnalyticsConsent('granted');
  analytics.syncAnalyticsPage();
  history.pushState(null, '', '/booking?city=private');
  analytics.syncAnalyticsPage();
  analytics.reportWebVital({ name: 'LCP', value: 321.67 });
  analytics.reportWebVital({ name: 'CLS', value: 0.021 });
  analytics.reportWebVital({ name: 'private', value: 1 });
  analytics.reportWebVital({ name: 'INP', value: NaN });
  await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(4));
  choices.saveAnalyticsConsent('denied');
  analytics.reportWebVital({ name: 'INP', value: 120 });
  await Promise.resolve();
  const metrics = mockLog.mock.calls.filter(
    ([, event]) => event === 'web_vital',
  );
  expect(metrics).toHaveLength(2);
  expect(metrics[0][2]).toMatchObject({
    page_location: location.origin + '/taste',
    metric_name: 'LCP',
    metric_value: 322,
  });
  expect(metrics[1][2]).toMatchObject({
    metric_name: 'CLS',
    metric_value: 0.021,
  });
  expect(JSON.stringify(metrics)).not.toContain('private');
});

it('내 취향을 고정된 화면 이름으로만 집계한다', async () => {
  history.replaceState(null, '', '/taste?login=success&city=private');
  choices.saveAnalyticsConsent('granted');
  analytics.syncAnalyticsPage();
  await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(1));
  expect(mockLog.mock.calls[0][2]).toMatchObject({
    page_location: location.origin + '/taste',
    page_title: '내 취향',
  });
});

it('공개 추천 코스만 구분하고 이전 해시 링크와 새 주소를 한 번만 집계한다', async () => {
  choices.saveAnalyticsConsent('granted');
  for (const path of [
    '/?utm_source=naver#example/jeju',
    '/itineraries/jeju-3-days',
    '/destinations?city=private',
    '/itineraries/kyoto-2-days#private',
    '/itineraries/private-2-days',
  ]) {
    history.replaceState(null, '', path);
    analytics.syncAnalyticsPage();
  }
  await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(4));
  const pages = mockLog.mock.calls.map((row) => row[2]);
  expect(pages.map((page) => page.page_location)).toEqual([
    location.origin + '/itineraries/jeju-3-days?utm_source=naver',
    location.origin + '/destinations',
    location.origin + '/itineraries/kyoto-2-days',
    location.origin + '/other',
  ]);
  expect(pages[1].page_title).toBe('여행지 탐색');
  expect(pages[2].page_title).toContain('교토');
  expect(JSON.stringify(pages)).not.toContain('private');
});

it('유입 출처와 캠페인은 유지하고 공유 토큰, 쿼리, 제목, 검색 조건은 제거한다', async () => {
  jest
    .spyOn(document, 'referrer', 'get')
    .mockReturnValue('https://search.example/private?email=secret');
  history.replaceState(
    null,
    '',
    '/invite/private?utm_source=naver&utm_medium=social&utm_campaign=겨울여행&utm_content=secret%40mail.com&code=secret',
  );
  choices.saveAnalyticsConsent('granted');
  analytics.syncAnalyticsPage();
  analytics.syncAnalyticsPage();
  history.pushState(null, '', '/booking?type=hotel&city=private&start=secret');
  analytics.syncAnalyticsPage();
  analytics.trackEvent('booking_search_result', {
    booking_kind: 'hotel',
    result_count: 2,
    keyword: 'private',
    user_id: 'secret',
  });
  await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(3));
  expect(mockInitialize).toHaveBeenCalledTimes(1);
  expect(mockInitialize).toHaveBeenCalledWith(expect.anything(), {
    config: expect.objectContaining({ send_page_view: false }),
  });
  const data = mockLog.mock.calls;
  expect(data.map((row) => row[1])).toEqual([
    'page_view',
    'page_view',
    'booking_search_result',
  ]);
  const first = new URL(data[0][2].page_location);
  expect(first.pathname).toBe('/invite');
  expect(first.searchParams.get('utm_source')).toBe('naver');
  expect(first.searchParams.get('utm_medium')).toBe('social');
  expect(first.searchParams.get('utm_campaign')).toBe('겨울여행');
  expect(data[0][2].page_referrer).toBe('https://search.example/');
  expect(data[1][2].page_location).toBe(location.origin + '/booking');
  expect(data[1][2].page_referrer).toBe(location.origin + '/invite');
  expect(data[2][2]).toMatchObject({
    booking_kind: 'hotel',
    result_count: 2,
    page_location: location.origin + '/booking',
  });
  expect(
    JSON.stringify([data, mockInitialize.mock.calls, mockDefaults.mock.calls]),
  ).not.toMatch(/secret|private|utm_content|user_id/);
});

it('개인 코스의 기존 해시와 새 주소를 한 번씩만 집계하고 UUID는 전송하지 않는다', async () => {
  const id = 'ca244bcd-8ae9-48cc-918c-728aff34aa7a';
  choices.saveAnalyticsConsent('granted');
  for (const path of [
    '/#my-courses',
    '/my-courses',
    '/#course/' + id,
    '/courses/' + id,
    '/my-courses',
    '/courses/' + id,
  ]) {
    history.replaceState(null, '', path);
    analytics.syncAnalyticsPage();
  }
  await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(4));
  const pages = mockLog.mock.calls.map((row) => row[2]);
  expect(pages.map((page) => page.page_location)).toEqual([
    location.origin + '/my-courses',
    location.origin + '/course',
    location.origin + '/my-courses',
    location.origin + '/course',
  ]);
  expect(pages[2].page_referrer).toBe(location.origin + '/course');
  expect(pages[3].page_title).toBe('코스 상세');
  expect(JSON.stringify([pages, mockDefaults.mock.calls])).not.toContain(id);
});

it('보관함과 상세 이동을 한 번씩 세고 동의 철회 후 전송하지 않는다', async () => {
  choices.saveAnalyticsConsent('granted');
  for (const hash of [
    '',
    '#my-courses',
    '#course/secret-id',
    '#course/secret-id',
    '#my-courses',
  ]) {
    history.pushState(null, '', '/' + hash);
    analytics.syncAnalyticsPage();
  }
  await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(4));
  expect(
    mockLog.mock.calls.map((row) => new URL(row[2].page_location).pathname),
  ).toEqual(['/', '/my-courses', '/course', '/my-courses']);
  choices.saveAnalyticsConsent('denied');
  analytics.syncAnalyticsPage();
  analytics.trackEvent('login', { method: 'google' });
  await waitFor(() =>
    expect(mockCollection).toHaveBeenCalledWith(expect.anything(), false),
  );
  expect(mockLog).toHaveBeenCalledTimes(4);
  expect(JSON.stringify(mockLog.mock.calls)).not.toContain('secret-id');
});

it('SDK 지원 확인 중 거부하면 대기하던 이벤트까지 폐기한다', async () => {
  let release!: (ok: boolean) => void;
  mockSupported.mockImplementationOnce(
    () =>
      new Promise<boolean>((r) => {
        release = r;
      }),
  );
  choices.saveAnalyticsConsent('granted');
  analytics.syncAnalyticsPage();
  await waitFor(() => expect(mockSupported).toHaveBeenCalled());
  choices.saveAnalyticsConsent('denied');
  analytics.syncAnalyticsPage();
  release(true);
  await new Promise((r) => setTimeout(r, 0));
  expect(mockInitialize).not.toHaveBeenCalled();
  expect(mockLog).not.toHaveBeenCalled();
});

it('분석 스크립트 응답이 지연되어도 이동을 한 번만 실행한다', async () => {
  const go = jest.fn();
  choices.saveAnalyticsConsent('granted');
  analytics.syncAnalyticsPage();
  await waitFor(() => expect(mockLog).toHaveBeenCalled());
  jest.useFakeTimers();
  analytics.trackOutbound(
    'booking_partner_opened',
    { link_type: 'product' },
    go,
  );
  expect(go).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(500);
  expect(go).toHaveBeenCalledTimes(1);
  mockLog.mock.calls.at(-1)[2].event_callback();
  expect(go).toHaveBeenCalledTimes(1);
});

it('SDK 실패와 미지원 환경에서도 제휴 페이지 이동은 정상 동작한다', async () => {
  mockSupported.mockRejectedValueOnce(new Error('blocked'));
  choices.saveAnalyticsConsent('granted');
  const go = jest.fn();
  analytics.trackOutbound('booking_partner_opened', {}, go);
  await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
  expect(mockLog).not.toHaveBeenCalled();
});

it('Next의 화면 효과보다 일찍 발생한 예약 진입도 예약 화면으로 집계한다', async () => {
  choices.saveAnalyticsConsent('granted');
  analytics.syncAnalyticsPage();
  history.pushState(null, '', '/booking?type=flight&city=private');
  analytics.trackEvent('booking_open', {
    booking_kind: 'flight',
    entry_source: 'home',
  });
  analytics.syncAnalyticsPage();
  await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(3));
  expect(mockLog.mock.calls.map((row) => row[1])).toEqual([
    'page_view',
    'page_view',
    'booking_open',
  ]);
  expect(mockLog.mock.calls[2][2]).toMatchObject({
    page_location: location.origin + '/booking',
    entry_source: 'home',
  });
});

it('설정 로딩 중 철회하고 다시 동의하면 새 화면부터 기록한다', async () => {
  choices.saveAnalyticsConsent('granted');
  analytics.trackEvent('course_generation_start');
  choices.saveAnalyticsConsent('denied');
  analytics.syncAnalyticsPage();
  history.pushState(null, '', '/privacy');
  choices.saveAnalyticsConsent('granted');
  analytics.syncAnalyticsPage();
  await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(1));
  expect(mockLog.mock.calls[0][1]).toBe('page_view');
  expect(mockLog.mock.calls[0][2].page_location).toBe(
    location.origin + '/privacy',
  );
});

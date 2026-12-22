/**
 * @file Taste.test.tsx
 * @description 계정별 취향 조회와 추천 도시, 앱 다운로드 및 로그인 복귀를 검증합니다.
 * @jest-environment node
 */
import { JSDOM } from 'jsdom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { TasteProfile } from '@yeolo/common';
import { APP_STORE_URL, PLAY_STORE_URL } from '@/lib/download';
import { SessionProvider } from '@/components/Planner/SessionProvider';
import { Taste } from './Taste';

const origin = 'https://yeolo.test';
const dom = new JSDOM('', { url: origin + '/taste' });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
});
const { act, fireEvent, render } = jest.requireActual<
  typeof import('@testing-library/react')
>('@testing-library/react');

const session = origin + '/api/session';
const endpoint = origin + '/api/users/me/taste-profile';
const signedIn = {
  user: { userId: 'demo', displayName: '하늘' },
  providers: ['google'],
};
const guest = { user: null, providers: ['google'] };
const profile: TasteProfile = {
  intro: '동네의 작은 가게를 천천히 둘러보는 여행자예요.',
  hashtags: ['#골목산책', '현지미식', '시장'],
  types: [0, 50, 87.5].map((score, i) => ({
    typeCode: ['SHOPPING', 'CAFE_DESSERT', 'CULTURE'][i],
    typeName: ['쇼핑', '카페 탐방', '문화 체험'][i],
    lowName: '약함',
    highName: '강함',
    score,
  })),
  recommendCity: {
    countryName: '일본',
    cityName: '교토',
    reason: '골목을 따라 오래된 찻집을 만날 수 있어요.',
    imageUrl: 'https://images.example.test/kyoto.png',
  },
};
const ok = (data: TasteProfile) =>
  HttpResponse.json({ status: 200, message: '성공', data });
const failure = (status: number) =>
  HttpResponse.json({ status, message: '오류', data: null }, { status });
const fetchProfile = jest.fn();
const server = setupServer(
  http.get(session, () => HttpResponse.json(signedIn)),
  http.get(endpoint, () => {
    fetchProfile();
    return ok(profile);
  }),
);
beforeAll(() => {
  Object.assign(globalThis, {
    self: dom.window,
    location: dom.window.location,
    history: dom.window.history,
    HTMLImageElement: dom.window.HTMLImageElement,
    sessionStorage: dom.window.sessionStorage,
  });
  dom.window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  dom.window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  fetchProfile.mockClear();
  history.replaceState(null, '', '/taste');
  window.sessionStorage.clear();
  window.localStorage.clear();
});
afterAll(() => {
  server.close();
  dom.window.close();
});

it('로그인 전에는 취향을 요청하지 않고 로그인 후 내 취향으로 복귀하도록 연결한다', async () => {
  server.use(http.get(session, () => HttpResponse.json(guest)));
  const ui = render(<Taste />);
  fireEvent.click(
    await ui.findByRole('button', { name: '로그인하고 결과 보기' }),
  );
  expect(
    ui.getByRole('link', { name: '구글로 시작하기' }).getAttribute('href'),
  ).toBe('/api/session/google?from=taste');
  expect(fetchProfile).not.toHaveBeenCalled();
});

it('로그인 후 최신 결과의 태그와 0~100 성향, 추천 도시 및 앱 다운로드를 제공한다', async () => {
  history.replaceState(null, '', '/taste?login=success');
  const ui = render(<Taste />);
  await ui.findByText(profile.intro);
  expect(location.search).toBe('');
  expect(
    ui.getByRole('link', { name: '내 취향' }).getAttribute('aria-current'),
  ).toBe('page');
  expect(ui.getByText('#골목산책')).toBeTruthy();
  expect(ui.getByText('#현지미식')).toBeTruthy();
  expect(
    ui.getAllByRole('meter').map((node) => node.getAttribute('aria-valuenow')),
  ).toEqual(['0', '50', '87.5']);
  expect(ui.getByText('일본 · 교토')).toBeTruthy();
  expect(ui.getByText(profile.recommendCity.reason)).toBeTruthy();
  expect(
    ui
      .getByRole('link', { name: '이 여행지로 코스 만들기' })
      .getAttribute('href'),
  ).toBe('/');
  expect(
    ui
      .getByRole('link', { name: 'App Store에서 다운로드' })
      .getAttribute('href'),
  ).toBe(APP_STORE_URL);
  expect(
    ui
      .getByRole('link', { name: 'Google Play에서 다운로드' })
      .getAttribute('href'),
  ).toBe(PLAY_STORE_URL);
  expect(ui.container.querySelector('input[type="file"]')).toBeNull();
  expect(fetchProfile).toHaveBeenCalledTimes(1);
  act(() => {
    window.dispatchEvent(
      new dom.window.StorageEvent('storage', {
        key: 'yeolo.session.logout',
        newValue: '1',
      }),
    );
  });
  expect(ui.queryByText(profile.intro)).toBeNull();
  expect(ui.getByRole('dialog', { name: '여로에 로그인' })).toBeTruthy();
});

it('화면을 다시 열면 계정과 취향을 즉시 복원하고 재조회 실패 시 기존 결과를 보존한다', async () => {
  const page = (
    <SessionProvider>
      <Taste />
    </SessionProvider>
  );
  const ui = render(page);
  expect(ui.queryByRole('button', { name: '로그인' })).toBeNull();
  await ui.findByText(profile.intro);
  ui.rerender(
    <SessionProvider>
      <div />
    </SessionProvider>,
  );
  ui.rerender(page);
  expect(ui.getByText(profile.intro)).toBeTruthy();
  expect(fetchProfile).toHaveBeenCalledTimes(1);
  server.use(http.get(endpoint, () => failure(500)));
  fireEvent.click(ui.getByRole('button', { name: '결과 새로고침' }));
  await ui.findByText('최신 결과를 불러오지 못해 이전 결과를 보여드려요.');
  expect(ui.getByText(profile.intro)).toBeTruthy();
  server.use(http.get(endpoint, () => failure(401)));
  fireEvent.click(ui.getByRole('button', { name: '결과 새로고침' }));
  await ui.findByRole('dialog', { name: '여로에 로그인' });
  expect(ui.queryByText(profile.intro)).toBeNull();
});

it('새로고침하는 동안 기존 결과를 유지하고 최신 결과가 도착하면 교체한다', async () => {
  const ui = render(<Taste />);
  await ui.findByText(profile.intro);
  const intro = '숲길에서 여유를 즐기는 여행자예요.';
  server.use(http.get(endpoint, () => ok({ ...profile, intro })));
  const button = ui.getByRole('button', { name: '결과 새로고침' });
  fireEvent.click(button);
  expect(ui.getByText(profile.intro)).toBeTruthy();
  expect(button.hasAttribute('disabled')).toBe(true);
  await ui.findByText(intro);
  expect(ui.queryByText(profile.intro)).toBeNull();
  expect(button.hasAttribute('disabled')).toBe(false);
});

it('저장된 결과가 없으면 사진 분석을 안내하고 앱에서 분석한 결과를 다시 불러온다', async () => {
  server.use(http.get(endpoint, () => failure(404), { once: true }));
  const ui = render(<Taste />);
  await ui.findByText('아직 사진 분석 결과가 없어요.');
  expect(
    ui.getByRole('link', { name: 'Google Play에서 다운로드' }),
  ).toBeTruthy();
  fireEvent.click(ui.getByRole('button', { name: '결과 새로고침' }));
  await ui.findByText(profile.intro);
});

it('서버 오류를 결과 없음과 구분하고 추천 도시 없이도 취향을 볼 수 있다', async () => {
  server.use(
    http.get(endpoint, () => failure(500), { once: true }),
    http.get(endpoint, () =>
      ok({
        ...profile,
        recommendCity: {
          countryName: '',
          cityName: '',
          imageUrl: '',
          reason: '',
        },
      }),
    ),
  );
  const ui = render(<Taste />);
  await ui.findByText('취향 결과를 불러오지 못했어요.');
  fireEvent.click(ui.getByRole('button', { name: '다시 시도' }));
  await ui.findByText(profile.intro);
  expect(
    ui.queryByRole('link', { name: '이 여행지로 코스 만들기' }),
  ).toBeNull();
});

it('취향 조회 권한이 만료되면 결과를 표시하지 않고 로그인 창을 연다', async () => {
  server.use(http.get(endpoint, () => failure(401)));
  const ui = render(<Taste />);
  await ui.findByRole('dialog', { name: '여로에 로그인' });
  expect(ui.getByText(/로그인이 만료/)).toBeTruthy();
  expect(ui.queryByText(profile.intro)).toBeNull();
});

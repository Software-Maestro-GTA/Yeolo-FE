/**
 * @file Locations.test.tsx
 * @description 코스 생성의 국가 사전 조회, 도시 캐시, 재시도 및 검색 결과 전환을 검증합니다.
 * @jest-environment node
 */
import { JSDOM } from 'jsdom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { TripFields } from '../TripFields';
import { initialDraft } from '../trip';

const dom = new JSDOM('', { url: 'https://yeolo.test/' });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  location: dom.window.location,
  self: dom.window,
  HTMLImageElement: dom.window.HTMLImageElement,
});
const { fireEvent, render, waitFor, screen } =
  require('@testing-library/react') as typeof import('@testing-library/react');
const api = location.origin + '/api/locations/';
const ok = (data: unknown) =>
  HttpResponse.json({ status: 200, message: '성공', data });
const countries = ['일본', '프랑스', '태국', '독일', '스페인', '핀란드'].map(
  (countryName) => ({
    countryName,
  }),
);
const cities = (cityName: string) => ok({ cities: [{ cityName }] });
const server = setupServer(
  http.get(api + 'countries', () => ok({ countries })),
);
beforeAll(() => {
  dom.window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  dom.window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  server.listen({ onUnhandledRequest: 'error' });
});
// 같은 탭의 캐시가 이전 테스트 순서에 따라 조회를 생략하지 않도록 한다.
const day = 24 * 60 * 60 * 1000;
let start = Date.now();
beforeEach(() => {
  start += 3 * day;
  jest.spyOn(Date, 'now').mockReturnValue(start);
});
afterEach(() => {
  server.resetHandlers();
  jest.restoreAllMocks();
});
afterAll(() => {
  server.close();
  dom.window.close();
});
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
const open = () => click(/여행지.*국가와 도시 선택/);
const form = () =>
  render(
    <TripFields draft={initialDraft} update={jest.fn()} onCreate={jest.fn()} />,
  );

it('진입할 때 국가를 미리 받고 열기·재진입과 24시간 이내의 재선택에는 요청을 공유한다', async () => {
  const requests: string[] = [];
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get(api + 'countries', async () => {
      requests.push('국가');
      await pending;
      return ok({ countries });
    }),
    http.get(api + 'cities', ({ request }) => {
      const country = new URL(request.url).searchParams.get('countryName')!;
      requests.push(country);
      return cities(country === '일본' ? '교토' : '리옹');
    }),
  );
  form();
  try {
    await waitFor(() => expect(requests).toEqual(['국가']));
    open();
    expect(screen.getByRole('button', { name: '인기' })).toBeVisible();
    click('닫기');
    open();
  } finally {
    release();
  }
  await screen.findByRole('button', { name: '일본' });
  click('일본');
  await screen.findByRole('button', { name: /교토/ });
  click('프랑스');
  await screen.findByRole('button', { name: /리옹/ });
  click('닫기');
  jest.mocked(Date.now).mockReturnValue(start + 23 * 3_600_000);
  open();
  click('일본');
  expect(screen.getByRole('button', { name: /교토/ })).toBeVisible();
  expect(screen.queryByRole('status')).toBeNull();
  expect(requests).toEqual(['국가', '일본', '프랑스']);
});

it('미완료 요청을 공유하고 다른 국가의 늦은 응답이 화면을 바꾸지 않는다', async () => {
  const calls: string[] = [];
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get(api + 'cities', async ({ request }) => {
      const name = new URL(request.url).searchParams.get('countryName')!;
      calls.push(name);
      if (name === '태국') await pending;
      return cities(name === '태국' ? '치앙라이' : '뮌헨');
    }),
  );
  form();
  open();
  await screen.findByRole('button', { name: '태국' });
  click('태국');
  try {
    await waitFor(() => expect(calls).toEqual(['태국']));
    click('독일');
    await screen.findByRole('button', { name: /뮌헨/ });
    click('태국');
    expect(screen.queryByRole('button', { name: /뮌헨/ })).toBeNull();
    click('독일');
  } finally {
    release();
  }
  await screen.findByRole('button', { name: /뮌헨/ });
  click('태국');
  await screen.findByRole('button', { name: /치앙라이/ });
  expect(calls).toEqual(['태국', '독일']);
});

it('만료 후 갱신 실패에도 이전 목록이 보이고 재시도 성공 시 교체한다', async () => {
  let count = 0;
  server.use(
    http.get(api + 'cities', () => {
      count++;
      if (count === 2)
        return HttpResponse.json(
          { status: 400, data: null, message: '국가명을 입력해주세요.' },
          { status: 400 },
        );
      return cities(count === 1 ? '세비야' : '발렌시아');
    }),
  );
  form();
  open();
  await screen.findByRole('button', { name: '스페인' });
  click('스페인');
  await screen.findByRole('button', { name: /세비야/ });
  click('닫기');
  jest.mocked(Date.now).mockReturnValue(start + day);
  open();
  click('스페인');
  expect(screen.getByRole('button', { name: /세비야/ })).toBeVisible();
  await screen.findByRole('button', { name: '여행지 다시 불러오기' });
  expect(screen.getByRole('button', { name: /세비야/ })).toBeVisible();
  click('여행지 다시 불러오기');
  await screen.findByRole('button', { name: /발렌시아/ });
  expect(screen.queryByRole('button', { name: /세비야/ })).toBeNull();
  expect(count).toBe(3);
});

it('검색어 변경은 마지막 검색어만 조회하고 지우면 국가별 목록으로 복귀한다', async () => {
  const terms: string[] = [];
  server.use(
    http.get(api + 'search', ({ request }) => {
      terms.push(new URL(request.url).searchParams.get('keyword')!);
      return ok({
        results: [{ countryName: '일본', cities: [{ cityName: '요코하마' }] }],
      });
    }),
  );
  form();
  open();
  const input = screen.getByRole('searchbox');
  for (const value of ['요', '요코'])
    fireEvent.change(input, { target: { value } });
  await screen.findByRole('button', { name: /요코하마/ });
  expect(terms).toEqual(['요코']);
  fireEvent.change(input, { target: { value: '' } });
  expect(screen.queryByRole('button', { name: /요코하마/ })).toBeNull();
  expect(screen.getByRole('button', { name: '인기' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

it('정상 응답의 빈 도시 목록도 24시간 동안 캐시한다', async () => {
  const load = jest.fn();
  server.use(
    http.get(api + 'cities', () => {
      load();
      return ok({ cities: [] });
    }),
  );
  form();
  open();
  await screen.findByRole('button', { name: '핀란드' });
  click('핀란드');
  await screen.findByText('일치하는 도시가 없어요.');
  click('인기');
  click('핀란드');
  expect(screen.getByText('일치하는 도시가 없어요.')).toBeVisible();
  expect(load).toHaveBeenCalledTimes(1);
});

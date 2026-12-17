/**
 * @file Booking.test.tsx
 * @description 마이리얼트립 예약 검색과 제휴 링크, 로그인 및 오류 처리 통합 테스트
 * @jest-environment node
 */
import { JSDOM } from 'jsdom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { Booking } from '../Booking';

const dom = new JSDOM('', { url: 'https://yeolo.test/booking' });
// React DOM이 change 이벤트 지원 여부를 검사하기 전에 브라우저 환경을 연결한다.
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
});
const { fireEvent, render, waitFor } =
  require('@testing-library/react') as typeof import('@testing-library/react');
const origin = dom.window.location.origin;
const api = origin + '/api/myrealtrip/';
const session = origin + '/api/session';
const context = {
  keyword: '제주',
  country: '대한민국',
  startDate: '2099-03-01',
  endDate: '2099-03-04',
  arrivalAirportName: '제주국제공항',
};
const productUrl = 'https://experiences.myrealtrip.com/products/sample';
const item = { itemName: '제주 정원 입장권', productUrl, salePrice: 25000 };
const ok = (data: unknown) =>
  HttpResponse.json({ status: 200, message: '성공', data });
const denied = () =>
  HttpResponse.json({ status: 401, data: null }, { status: 401 });
const server = setupServer(
  http.get(session, () =>
    HttpResponse.json({
      user: { userId: 'demo', displayName: '하늘' },
      providers: ['google'],
    }),
  ),
  http.get(api + 'airports', ({ request }) => {
    const city = new URL(request.url).searchParams.get('keyword');
    return ok({
      airports:
        city === '인천'
          ? [{ airport: { code: 'ICN', koName: '인천' } }]
          : city === '제주국제공항'
            ? [{ airport: { code: 'CJU', koName: '제주' } }]
            : [],
    });
  }),
  http.get(api + 'regions', ({ request }) => {
    const p = new URL(request.url).searchParams;
    return ok({
      regions:
        p.get('keyword') === '제주' && p.get('isDomestic') === 'true'
          ? [{ regionId: 45, name: '제주' }]
          : [],
    });
  }),
);
beforeAll(() => {
  Object.assign(globalThis, {
    self: dom.window,
    location: dom.window.location,
    history: dom.window.history,
    sessionStorage: dom.window.sessionStorage,
    HTMLImageElement: dom.window.HTMLImageElement,
  });
  dom.window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  dom.window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  window.scrollTo = jest.fn();
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  window.sessionStorage.clear();
  window.localStorage.clear();
  history.replaceState(null, '', '/booking');
});
afterAll(() => {
  server.close();
  dom.window.close();
});

it('코스의 공항과 기간, 선택한 인원으로 왕복 항공권을 연결한다', async () => {
  const link = jest.fn();
  const open = jest.fn();
  server.use(
    http.post(api + 'flights/link', async ({ request }) => {
      link(await request.json());
      return ok({ url: 'https://myrealt.rip/flight' });
    }),
  );
  const ui = render(
    <Booking kind='flight' context={context} openPartner={open} />,
  );
  await ui.findByText('내 계정');
  fireEvent.click(ui.getByRole('button', { name: '성인 추가' }));
  fireEvent.click(ui.getByRole('button', { name: '항공권 검색' }));
  await waitFor(() =>
    expect(open).toHaveBeenCalledWith('https://myrealt.rip/flight'),
  );
  expect(link.mock.calls).toEqual([
    [
      {
        depAirportCd: 'ICN',
        arrAirportCd: 'CJU',
        depDate: context.startDate,
        arrDate: context.endDate,
        adult: 2,
      },
    ],
  ]);
});

it('국내 숙박 지역과 체크인·체크아웃으로 조회하고 비어 있는 결과를 안내한다', async () => {
  const search = jest.fn();
  server.use(
    http.get(api + 'hotels', ({ request }) => {
      search(Object.fromEntries(new URL(request.url).searchParams));
      return ok({ items: [], hasMore: false, totalCount: 0, page: 1 });
    }),
  );
  const ui = render(<Booking kind='hotel' context={context} />);
  await ui.findByText('내 계정');
  fireEvent.click(ui.getByRole('button', { name: '호텔 검색' }));
  await ui.findByText(/검색 결과가 없어요/);
  expect(search).toHaveBeenCalledWith({
    regionId: '45',
    checkIn: context.startDate,
    checkOut: context.endDate,
    adultCount: '1',
    page: '1',
  });
  fireEvent.change(ui.getByLabelText('체크아웃'), {
    target: { value: context.startDate },
  });
  fireEvent.click(ui.getByRole('button', { name: '호텔 검색' }));
  expect(ui.getByRole('alert').textContent).toContain('체크인');
  expect(search).toHaveBeenCalledTimes(1);
});

it('티켓을 더 불러올 때 중복을 제거하고 선택 시에만 검증된 제휴 링크를 연다', async () => {
  const link = jest.fn();
  const open = jest.fn();
  server.use(
    http.get(api + 'tickets', ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page'));
      return ok({
        items:
          page === 1
            ? [item]
            : [
                item,
                {
                  ...item,
                  productUrl: productUrl + '2',
                  itemName: '전시 입장권',
                },
              ],
        hasMore: page === 1,
        totalCount: null,
        page,
      });
    }),
    http.post(api + 'links', async ({ request }) => {
      link(await request.json());
      return ok({ url: 'https://myrealt.rip/garden' });
    }),
  );
  const ui = render(
    <Booking kind='ticket' context={context} openPartner={open} />,
  );
  await ui.findByText('내 계정');
  fireEvent.click(ui.getByRole('button', { name: '투어·티켓 검색' }));
  fireEvent.click(await ui.findByRole('button', { name: /더 보기/ }));
  await ui.findByText('전시 입장권');
  expect(link).not.toHaveBeenCalled();
  fireEvent.click(ui.getByText(item.itemName));
  await waitFor(() =>
    expect(open).toHaveBeenCalledWith('https://myrealt.rip/garden'),
  );
  expect(link.mock.calls).toEqual([[{ targetUrl: productUrl }]]);
});

it('제휴 링크 응답의 유사 도메인을 열지 않고 다시 선택할 수 있다', async () => {
  const open = jest.fn();
  server.use(
    http.get(api + 'tickets', () =>
      ok({ items: [item], hasMore: false, totalCount: 1, page: 1 }),
    ),
    http.post(api + 'links', () =>
      ok({ url: 'https://myrealt.rip.example.com/x' }),
    ),
  );
  const ui = render(
    <Booking kind='ticket' context={context} openPartner={open} />,
  );
  await ui.findByText('내 계정');
  fireEvent.click(ui.getByRole('button', { name: '투어·티켓 검색' }));
  fireEvent.click(await ui.findByText(item.itemName));
  await ui.findByRole('alert');
  expect(open).not.toHaveBeenCalled();
  expect(ui.getByText(item.itemName)).toBeTruthy();
});

it('비로그인 상태에서는 파트너 API에 접근하지 않고 예약 로그인으로 연결한다', async () => {
  const calls = jest.fn();
  server.use(
    http.get(session, () =>
      HttpResponse.json({ user: null, providers: ['google'] }),
    ),
    http.get(api + '*', () => {
      calls();
      return denied();
    }),
  );
  const ui = render(<Booking kind='ticket' context={context} />);
  await ui.findByText('로그인');
  fireEvent.click(ui.getByRole('button', { name: '투어·티켓 검색' }));
  expect((await ui.findByText('구글로 시작하기')).getAttribute('href')).toBe(
    '/api/session/google?from=booking',
  );
  expect(calls).not.toHaveBeenCalled();
});

it('예약 조회 중 세션이 종료되면 재로그인을 안내한다', async () => {
  history.replaceState(null, '', '/booking?type=ticket&city=jeju');
  server.use(http.get(api + 'tickets', denied));
  const ui = render(<Booking kind='ticket' context={context} />);
  await ui.findByText('내 계정');
  fireEvent.click(ui.getByRole('button', { name: '투어·티켓 검색' }));
  await ui.findByText(/다시 로그인/);
  expect(ui.queryByText('내 계정')).toBeNull();
  expect(ui.queryByDisplayValue('제주')).toBeNull();
  expect(window.location.search).not.toContain('city');
});

it('지역 식별자가 0인 호텔도 조회하고, 한도 초과는 로그아웃 없이 안내한다', async () => {
  const search = jest.fn();
  server.use(
    http.get(api + 'regions', () =>
      ok({ regions: [{ regionId: 0, name: '제주' }] }),
    ),
    http.get(api + 'hotels', ({ request }) => {
      search(new URL(request.url).searchParams.get('regionId'));
      return HttpResponse.json({ status: 429, data: null }, { status: 429 });
    }),
  );
  const ui = render(<Booking kind='hotel' context={context} />);
  await ui.findByText('내 계정');
  fireEvent.click(ui.getByRole('button', { name: '호텔 검색' }));
  expect((await ui.findByRole('alert')).textContent).toContain('요청이 많아요');
  expect(search).toHaveBeenCalledWith('0');
  expect(ui.getByText('내 계정')).toBeTruthy();
});

it('출발지와 같은 공항은 링크를 만들지 않고 다른 공항을 선택하도록 안내한다', async () => {
  const open = jest.fn();
  const ui = render(
    <Booking
      kind='flight'
      context={{ ...context, arrivalAirportName: '인천' }}
      openPartner={open}
    />,
  );
  await ui.findByText('내 계정');
  fireEvent.click(ui.getByRole('button', { name: '항공권 검색' }));
  expect((await ui.findByRole('alert')).textContent).toContain('달라야');
  expect(open).not.toHaveBeenCalled();
});

/**
 * @file Booking.test.tsx
 * @description 마이리얼트립 예약 검색과 제휴 링크, 로그인 및 오류 처리 통합 테스트
 * @jest-environment node
 */
import { JSDOM } from 'jsdom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { trackEvent, trackOutbound } from '@/lib/analytics';
import { Booking } from '../Booking';

jest.mock('@/lib/analytics', () => ({
  trackEvent: jest.fn(),
  trackOutbound: jest.fn((_name, _params, navigate) => navigate()),
}));

const dom = new JSDOM('', { url: 'https://yeolo.test/booking' });
// React DOM이 change 이벤트 지원 여부를 검사하기 전에 브라우저 환경을 연결한다.
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
});
const { act, fireEvent, render, waitFor } = jest.requireActual<
  typeof import('@testing-library/react')
>('@testing-library/react');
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
  jest.clearAllMocks();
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
    <Booking
      kind='flight'
      context={context}
      source='course_detail'
      openPartner={open}
    />,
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
  const booking = { booking_kind: 'flight', entry_source: 'course_detail' };
  const search = { ...booking, search_mode: 'manual' };
  expect(jest.mocked(trackEvent).mock.calls).toEqual([
    ['booking_open', booking],
    ['booking_search_started', search],
    ['booking_search_result', { ...search, outcome: 'success' }],
  ]);
  expect(trackOutbound).toHaveBeenCalledWith(
    'booking_partner_opened',
    { ...booking, link_type: 'flight_results' },
    expect.any(Function),
  );
});

it('출발·도착 공항은 병렬로 확인하고 재검색 시 제휴 링크만 새로 발급한다', async () => {
  const lookups: string[] = [];
  const open = jest.fn();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get(api + 'airports', async ({ request }) => {
      const name = new URL(request.url).searchParams.get('keyword')!;
      lookups.push(name);
      await pending;
      return ok({
        airports: [{ airport: { code: name === '인천' ? 'ICN' : 'CJU' } }],
      });
    }),
    http.post(api + 'flights/link', () =>
      ok({ url: 'https://myrealt.rip/flight' }),
    ),
  );
  const ui = render(
    <Booking kind='flight' context={context} openPartner={open} />,
  );
  await ui.findByText('내 계정');
  const search = ui.getByRole('button', { name: '항공권 검색' });
  fireEvent.click(search);
  try {
    await waitFor(() =>
      expect(lookups).toEqual(expect.arrayContaining(['인천', '제주국제공항'])),
    );
  } finally {
    release();
  }
  await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
  const now = Date.now();
  const clock = jest.spyOn(Date, 'now');
  try {
    clock.mockReturnValue(now + 59 * 60_000);
    fireEvent.click(search);
    await waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    expect(lookups).toHaveLength(2);
    clock.mockReturnValue(now + 60 * 60_000);
    fireEvent.click(search);
    await waitFor(() => expect(open).toHaveBeenCalledTimes(3));
    expect(lookups).toHaveLength(4);
  } finally {
    clock.mockRestore();
  }
});

it('자동 완성에서 찾은 지역을 재사용하되 숙박 요금은 매번 다시 조회한다', async () => {
  const regions = jest.fn();
  let price = 0;
  server.use(
    http.get(api + 'regions', ({ request }) => {
      regions(new URL(request.url).searchParams.get('isDomestic'));
      return ok({ regions: [{ regionId: 45, name: '제주' }] });
    }),
    http.get(api + 'hotels', () => {
      price += 1000;
      return ok({
        items: [{ ...item, salePrice: price }],
        hasMore: false,
        page: 1,
        totalCount: 1,
      });
    }),
  );
  const ui = render(<Booking kind='hotel' context={context} />);
  await ui.findByText('내 계정');
  const input = ui.getByRole('combobox', { name: '숙박 지역' });
  fireEvent.focus(input);
  await ui.findByRole('option', { name: '제주' });
  fireEvent.blur(input);
  const search = ui.getByRole('button', { name: '호텔 검색' });
  fireEvent.click(search);
  await ui.findByText('1,000원~');
  fireEvent.click(search);
  await ui.findByText('2,000원~');
  fireEvent.click(ui.getByRole('button', { name: '해외' }));
  fireEvent.change(input, { target: { value: '제주' } });
  fireEvent.blur(input);
  fireEvent.click(search);
  await ui.findByText('3,000원~');
  expect(regions.mock.calls).toEqual([['true'], ['false']]);
});

it('항공권과 호텔은 기간을 공유하고 달력에서 취소한 변경은 적용하지 않는다', async () => {
  const ui = render(<Booking kind='flight' context={context} />);
  await ui.findByText('내 계정');
  const click = (name: string | RegExp) =>
    fireEvent.click(ui.getByRole('button', { name }));
  click(/출발일 – 귀국일 99\.03\.01 – 99\.03\.04/);
  click('2099-03-10');
  click('닫기');
  click(/출발일 – 귀국일 99\.03\.01 – 99\.03\.04/);
  click('2099-03-02');
  click('다음 달');
  click('2099-04-02');
  click('99.03.02 – 99.04.02 선택');
  click('투어·티켓');
  expect(ui.queryByRole('button', { name: /출발일|체크인/ })).toBeNull();
  click('호텔');
  click(/체크인 – 체크아웃 99\.03\.02 – 99\.04\.02/);
  expect(
    ui.getByRole('button', { name: '2099-03-02' }).getAttribute('aria-pressed'),
  ).toBe('true');
});

it('제휴 표시는 남기고 검색창 아래에 수수료 안내 문장을 노출하지 않는다', async () => {
  const ui = render(<Booking kind='ticket' context={{}} />);
  await ui.findByText('내 계정');
  expect(ui.getByText(/마이리얼트립 제휴/)).toBeTruthy();
  expect(ui.queryByText(/예약과 결제는|제휴 수수료/)).toBeNull();
});

it('당일 왕복은 가능하지만 호텔에서는 체크인 다음 날부터 체크아웃을 확정한다', async () => {
  const link = jest.fn();
  const search = jest.fn();
  server.use(
    http.post(api + 'flights/link', async ({ request }) => {
      link(await request.json());
      return ok({ url: 'https://myrealt.rip/flight' });
    }),
    http.get(api + 'hotels', ({ request }) => {
      search(Object.fromEntries(new URL(request.url).searchParams));
      return ok({ items: [], hasMore: false, totalCount: 0, page: 1 });
    }),
  );
  const ui = render(
    <Booking kind='flight' context={context} openPartner={jest.fn()} />,
  );
  await ui.findByText('내 계정');
  const click = (name: string | RegExp) =>
    fireEvent.click(ui.getByRole('button', { name }));
  click(/출발일 – 귀국일/);
  click('2099-03-12');
  click('당일 왕복으로 선택');
  click('항공권 검색');
  await waitFor(() =>
    expect(link).toHaveBeenCalledWith(
      expect.objectContaining({
        depDate: '2099-03-12',
        arrDate: '2099-03-12',
      }),
    ),
  );
  click('호텔');
  const events = jest.mocked(trackEvent).mock.calls.length;
  click('호텔 검색');
  expect(ui.getByRole('alert').textContent).toContain('체크인');
  expect(search).not.toHaveBeenCalled();
  expect(trackEvent).toHaveBeenCalledTimes(events);
  click(/체크인 – 체크아웃/);
  click('2099-03-12');
  expect(
    ui.getByRole('button', { name: '체크아웃 선택' }).hasAttribute('disabled'),
  ).toBe(true);
  click('2099-03-13');
  click('99.03.12 – 99.03.13 선택');
  click('호텔 검색');
  await ui.findByText(/검색 결과가 없어요/);
  expect(search).toHaveBeenCalledTimes(1);
  expect(search).toHaveBeenCalledWith(
    expect.objectContaining({
      checkIn: '2099-03-12',
      checkOut: '2099-03-13',
    }),
  );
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
  expect(search).toHaveBeenCalledTimes(1);
  expect(trackEvent).toHaveBeenCalledTimes(3);
  expect(trackEvent).toHaveBeenLastCalledWith('booking_search_result', {
    booking_kind: 'hotel',
    entry_source: 'unknown',
    search_mode: 'manual',
    outcome: 'empty',
    result_count: 0,
  });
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
  const booking = { booking_kind: 'ticket', entry_source: 'unknown' };
  const search = { ...booking, search_mode: 'manual' };
  expect(jest.mocked(trackEvent).mock.calls).toEqual([
    ['booking_open', booking],
    ['booking_search_started', search],
    [
      'booking_search_result',
      { ...search, outcome: 'success', result_count: 1 },
    ],
    ['booking_product_selected', booking],
  ]);
  expect(trackOutbound).toHaveBeenCalledWith(
    'booking_partner_opened',
    { ...booking, link_type: 'product' },
    expect.any(Function),
  );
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
  expect(trackOutbound).not.toHaveBeenCalled();
  expect(trackEvent).toHaveBeenLastCalledWith('booking_product_selected', {
    booking_kind: 'ticket',
    entry_source: 'unknown',
  });
});

it('로그인 전에는 파트너 API 호출을 막고 로그인 복귀 시 기존 경로와 탭을 중복 집계 없이 유지한다', async () => {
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
  const ui = render(<Booking kind='ticket' context={context} source='home' />);
  await ui.findByText('로그인');
  fireEvent.click(ui.getByRole('button', { name: '투어·티켓 검색' }));
  expect((await ui.findByText('구글로 시작하기')).getAttribute('href')).toBe(
    '/api/session/google?from=booking',
  );
  expect(calls).not.toHaveBeenCalled();
  const google = ui.getByText('구글로 시작하기');
  google.addEventListener('click', (event) => event.preventDefault());
  fireEvent.click(google);
  ui.unmount();
  server.resetHandlers();
  server.use(
    http.get(api + 'tickets', () =>
      ok({ items: [], hasMore: false, totalCount: 0, page: 1 }),
    ),
  );
  const restored = render(
    <Booking kind='flight' context={{}} login='success' />,
  );
  await restored.findByText('내 계정');
  fireEvent.click(restored.getByRole('button', { name: '투어·티켓 검색' }));
  await restored.findByText(/검색 결과가 없어요/);
  const booking = { booking_kind: 'ticket', entry_source: 'home' };
  const search = { ...booking, search_mode: 'manual' };
  expect(jest.mocked(trackEvent).mock.calls).toEqual([
    ['booking_open', booking],
    ['booking_search_started', search],
    ['booking_search_result', { ...search, outcome: 'empty', result_count: 0 }],
  ]);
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

it('출발 공항을 찾지 못해도 도착 공항의 세션 만료를 처리한다', async () => {
  server.use(
    http.get(api + 'airports', ({ request }) =>
      new URL(request.url).searchParams.get('keyword') === '인천'
        ? ok({ airports: [] })
        : denied(),
    ),
  );
  const ui = render(<Booking kind='flight' context={context} />);
  await ui.findByText('내 계정');
  fireEvent.click(ui.getByRole('button', { name: '항공권 검색' }));
  await ui.findByText(/다시 로그인/);
  expect(ui.queryByText('내 계정')).toBeNull();
  expect(trackOutbound).not.toHaveBeenCalled();
});

it('자동 완성의 포커스를 잃어도 같은 지역을 조회 중인 검색이 취소될 때까지 요청을 유지한다', async () => {
  const started = jest.fn();
  const aborted = jest.fn();
  server.use(
    http.get(api + 'regions', async ({ request }) => {
      started();
      await new Promise<void>((resolve) =>
        request.signal.addEventListener('abort', () => {
          aborted();
          resolve();
        }),
      );
      return HttpResponse.error();
    }),
  );
  const ui = render(<Booking kind='hotel' context={context} />);
  await ui.findByText('내 계정');
  const input = ui.getByRole('combobox', { name: '숙박 지역' });
  fireEvent.focus(input);
  await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
  fireEvent.submit(input.closest('form')!);
  fireEvent.blur(input);
  expect(aborted).not.toHaveBeenCalled();
  fireEvent.click(ui.getByRole('button', { name: '항공권' }));
  await waitFor(() => expect(aborted).toHaveBeenCalledTimes(1));
  expect(started).toHaveBeenCalledTimes(1);
  expect(ui.queryByRole('alert')).toBeNull();
});

it.each([
  ['hotel', '호텔 검색'],
  ['flight', '항공권 검색'],
] as const)(
  '%s 검색에서 공항이나 숙박 지역을 찾지 못하면 빈 결과로 집계한다',
  async (kind, button) => {
    const ui = render(
      <Booking
        kind={kind}
        context={{ ...context, keyword: '미등록 지역', arrivalAirportName: '' }}
      />,
    );
    await ui.findByText('내 계정');
    fireEvent.click(ui.getByRole('button', { name: button }));
    await ui.findByRole('alert');
    expect(trackEvent).toHaveBeenLastCalledWith('booking_search_result', {
      booking_kind: kind,
      entry_source: 'unknown',
      search_mode: 'manual',
      outcome: 'empty',
    });
    expect(trackOutbound).not.toHaveBeenCalled();
  },
);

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
  expect(trackEvent).toHaveBeenLastCalledWith('booking_search_result', {
    booking_kind: 'hotel',
    entry_source: 'unknown',
    search_mode: 'manual',
    outcome: 'failure',
  });
});

it('출발지와 같은 공항은 링크를 만들지 않고 다른 공항을 선택하도록 안내한다', async () => {
  const open = jest.fn();
  const lookup = jest.fn();
  server.use(
    http.get(api + 'airports', () => {
      lookup();
      return ok({ airports: [{ airport: { code: 'ICN' } }] });
    }),
  );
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
  expect(lookup).toHaveBeenCalledTimes(1);
  expect(open).not.toHaveBeenCalled();
  const fallback = ui.getByRole('link', { name: /마이리얼트립에서 직접 찾기/ });
  fallback.addEventListener('click', (event) => event.preventDefault());
  fireEvent.click(fallback);
  expect(trackEvent).toHaveBeenLastCalledWith('booking_partner_opened', {
    booking_kind: 'flight',
    entry_source: 'unknown',
    link_type: 'partner_home',
  });
});

it('탭 전환 시 중단한 요청은 검색 결과로 집계하지 않고 새 탭만 한 번 기록한다', async () => {
  const started = jest.fn();
  const aborted = jest.fn();
  server.use(
    http.get(api + 'tickets', async ({ request }) => {
      started();
      await new Promise<void>((resolve) =>
        request.signal.addEventListener('abort', () => {
          aborted();
          resolve();
        }),
      );
      return HttpResponse.error();
    }),
  );
  const ui = render(<Booking kind='ticket' source='home' context={context} />, {
    reactStrictMode: true,
  });
  await ui.findByText('내 계정');
  fireEvent.click(ui.getByRole('button', { name: '투어·티켓 검색' }));
  await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
  expect(ui.getByRole('status', { name: '예약 상품 검색 중' })).toBeTruthy();
  const hotel = ui.getByRole('button', { name: '호텔' });
  fireEvent.click(hotel);
  fireEvent.click(hotel);
  await waitFor(() => expect(aborted).toHaveBeenCalledTimes(1));
  const booking = { booking_kind: 'ticket', entry_source: 'home' };
  expect(jest.mocked(trackEvent).mock.calls).toEqual([
    ['booking_open', booking],
    ['booking_search_started', { ...booking, search_mode: 'manual' }],
    ['booking_open', { ...booking, booking_kind: 'hotel' }],
  ]);
});

it('제휴 이벤트 전송을 기다리는 동안 중복 클릭을 막고 탭 전환 후에는 이전 링크를 열지 않는다', async () => {
  const open = jest.fn();
  server.use(
    http.post(api + 'flights/link', () =>
      ok({ url: 'https://myrealt.rip/flight' }),
    ),
  );
  jest.mocked(trackOutbound).mockImplementationOnce(() => {});
  const ui = render(
    <Booking kind='flight' context={context} openPartner={open} />,
  );
  await ui.findByText('내 계정');
  const button = ui.getByRole('button', { name: '항공권 검색' });
  fireEvent.click(button);
  await waitFor(() => expect(trackOutbound).toHaveBeenCalledTimes(1));
  expect(button).toBeDisabled();
  fireEvent.click(ui.getByRole('button', { name: '호텔' }));
  const navigate = jest.mocked(trackOutbound).mock.calls[0][2];
  await act(async () => navigate());
  expect(open).not.toHaveBeenCalled();
});

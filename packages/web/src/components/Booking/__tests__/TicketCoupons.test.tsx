/**
 * @file TicketCoupons.test.tsx
 * @description 쿠폰 목록 열기, 복사, 닫을 때 요청 취소와 오류 복구를 검증합니다.
 * @jest-environment node
 */
import { fireEvent, render, waitFor } from '@testing-library/react';
import { JSDOM } from 'jsdom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { TicketCoupons } from '../TicketCoupons';

const dom = new JSDOM('', { url: 'https://yeolo.test' });
const endpoint = dom.window.location.origin + '/api/myrealtrip/coupons';
const copy = jest.fn();
const server = setupServer();

beforeAll(() => {
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
  });
  dom.window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  dom.window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: copy },
    configurable: true,
  });
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  copy.mockReset();
});
afterAll(() => {
  server.close();
  dom.window.close();
});

function setup() {
  const expired = jest.fn();
  const ui = render(<TicketCoupons onExpired={expired} />);
  const click = (name: string) =>
    fireEvent.click(ui.getByRole('button', { name }));
  return { ...ui, expired, click };
}

it('버튼을 눌러야 쿠폰을 조회하고 사용 조건과 코드 복사 결과를 표시한다', async () => {
  const load = jest.fn();
  server.use(
    http.get(endpoint, () => {
      load();
      const coupon = {
        code: 'EXAMPLE1000',
        minimumPrice: 50000,
        discount: 1000,
      };
      return HttpResponse.json({
        status: 200,
        message: '쿠폰 정보 조회 성공',
        data: { coupons: [coupon] },
      });
    }),
  );
  const ui = setup();
  expect(load).not.toHaveBeenCalled();
  ui.click('할인 쿠폰');
  expect(ui.getByRole('dialog')).toBeTruthy();
  await ui.findByText('1,000원 할인');
  expect(ui.getByText('50,000원 이상 구매 시')).toBeTruthy();
  expect(ui.getByText(/마이리얼트립 결제 화면/)).toBeTruthy();
  expect(ui.getByText('EXAMPLE1000')).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(1);
  ui.click('EXAMPLE1000 복사');
  await ui.findByText('복사됨');
  expect(copy).toHaveBeenCalledWith('EXAMPLE1000');
  copy.mockRejectedValueOnce(new Error());
  ui.click('EXAMPLE1000 복사');
  await ui.findByText(/직접 복사/);
  ui.click('닫기');
  expect(ui.queryByRole('dialog')).toBeNull();
});

it('일시적인 오류 후 다시 시도해 빈 목록을 안내한다', async () => {
  server.use(
    http.get(
      endpoint,
      () =>
        HttpResponse.json(
          {
            status: 500,
            message: '쿠폰 정보를 불러오지 못했습니다.',
            data: null,
          },
          { status: 500 },
        ),
      { once: true },
    ),
    http.get(endpoint, () =>
      HttpResponse.json({
        status: 200,
        message: '쿠폰 정보 조회 성공',
        data: { coupons: [] },
      }),
    ),
  );
  const ui = setup();
  ui.click('할인 쿠폰');
  await ui.findByRole('alert');
  ui.click('다시 시도');
  await ui.findByText(/사용할 수 있는 쿠폰이 없어요/);
  expect(ui.expired).not.toHaveBeenCalled();
});

it('최종 401은 쿠폰 창을 닫고 로그인 안내로 넘긴다', async () => {
  server.use(
    http.get(endpoint, () =>
      HttpResponse.json(
        { status: 401, message: '인증이 필요합니다.', data: null },
        { status: 401 },
      ),
    ),
  );
  const ui = setup();
  ui.click('할인 쿠폰');
  await waitFor(() => expect(ui.expired).toHaveBeenCalledTimes(1));
  expect(ui.queryByRole('dialog')).toBeNull();
});

it('닫으면 진행 중인 쿠폰 요청을 취소한다', async () => {
  const started = jest.fn();
  const aborted = jest.fn();
  server.use(
    http.get(endpoint, async ({ request }) => {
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
  const ui = setup();
  ui.click('할인 쿠폰');
  await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
  ui.click('닫기');
  await waitFor(() => expect(aborted).toHaveBeenCalledTimes(1));
  expect(ui.expired).not.toHaveBeenCalled();
});

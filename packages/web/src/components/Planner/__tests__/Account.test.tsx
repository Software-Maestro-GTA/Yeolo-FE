/**
 * @file Account.test.tsx
 * @description 계정 창에서 로그아웃, 회원 탈퇴, 만료 후 재로그인과 개인정보 정리를 검증합니다.
 * @jest-environment node
 */
import { fireEvent, render, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { JSDOM } from 'jsdom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { trackEvent } from '@/lib/analytics';
import {
  getAnalyticsConsent,
  isAnalyticsConfigured,
} from '@/lib/analyticsConsent';
import { Planner } from '../Planner';
import { Account, useSession } from '../Account';

jest.mock('@/lib/analytics', () => ({ trackEvent: jest.fn() }));
jest.mock('@/lib/analyticsConsent', () => ({
  getAnalyticsConsent: jest.fn(() => 'granted'),
  isAnalyticsConfigured: jest.fn(() => true),
}));

const origin = 'https://yeolo.test';
const dom = new JSDOM('', { url: origin });
const session = origin + '/api/session';
const calls = jest.fn();
const title = '나의 제주 여행';
function clientHeaders({ headers }: Request) {
  return [headers.get('X-Client-Platform'), headers.get('X-App-Version')];
}
const server = setupServer(
  http.get(origin + '/api/locations/countries', () =>
    HttpResponse.json({ status: 200, data: { countries: [] } }),
  ),
  http.get(session, ({ request }) => {
    calls(request.method, clientHeaders(request));
    return HttpResponse.json({
      user: { userId: 'owner', displayName: '여름' },
      doOnboarding: false,
      providers: ['google'],
    });
  }),
  http.get(origin + '/api/courses', () =>
    HttpResponse.json({
      status: 200,
      message: '목록',
      data: {
        courses: [
          {
            courseId: 'sample',
            title,
            destinationCountry: '대한민국',
            destinationCity: '제주',
            startDate: '2027-05-01',
            totalDays: 3,
          },
        ],
      },
    }),
  ),
  http.post(session + '/:action', ({ request, params }) => {
    calls(request.method, clientHeaders(request), params.action);
    return HttpResponse.json({ status: 200, data: null });
  }),
);
beforeAll(() => {
  Object.assign(globalThis, {
    window: dom.window,
    self: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    history: dom.window.history,
    sessionStorage: dom.window.sessionStorage,
    HTMLImageElement: dom.window.HTMLImageElement,
  });
  window.scrollTo = jest.fn();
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
  calls.mockClear();
  jest.mocked(trackEvent).mockClear();
  jest.mocked(getAnalyticsConsent).mockReturnValue('granted');
  jest.mocked(isAnalyticsConfigured).mockReturnValue(true);
  history.replaceState(null, '', '/');
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterAll(() => {
  server.close();
  dom.window.close();
});

async function beginLogin(method: 'google' | 'apple') {
  server.use(
    http.get(
      session,
      () =>
        HttpResponse.json({
          user: null,
          providers: [method],
          doOnboarding: false,
        }),
      { once: true },
    ),
  );
  const ui = render(<Planner />);
  fireEvent.click(ui.getByRole('button', { name: '로그인' }));
  const link = await ui.findByRole('link', { name: /시작하기/ });
  window.addEventListener('click', (event) => event.preventDefault(), {
    once: true,
  });
  fireEvent.click(link);
  ui.unmount();
}

it('내 취향 로그인은 취향 결과 조회를 안내하고 같은 페이지로 복귀하도록 요청한다', async () => {
  server.use(
    http.get(session, () =>
      HttpResponse.json({ user: null, providers: ['google', 'apple'] }),
    ),
  );
  const close = jest.fn();
  function TasteLogin() {
    const auth = useSession(close);
    return (
      <Account from='taste' auth={auth} onSignOut={close} onClose={close} />
    );
  }
  const ui = render(<TasteLogin />);
  const links = await ui.findAllByRole('link', { name: /시작하기/ });
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '/api/session/google?from=taste',
    '/api/session/apple?from=taste',
  ]);
  expect(ui.getByText(/취향 분석 결과/)).toBeTruthy();
});

it('OAuth 복귀와 회원 세션이 모두 확인된 경우에만 로그인 성공을 한 번 집계한다', async () => {
  await beginLogin('google');
  const events = [['auth_start', { method: 'google', source: 'login' }]];
  expect(jest.mocked(trackEvent).mock.calls).toEqual(events);
  expect(JSON.parse(sessionStorage.getItem('yeolo.analytics.login')!)).toEqual({
    method: 'google',
    startedAt: expect.any(Number),
  });
  history.replaceState(null, '', '/?login=success');
  const ui = render(
    <StrictMode>
      <Planner />
    </StrictMode>,
  );
  await ui.findByText(title);
  expect(location.search).toBe('');
  expect(sessionStorage.getItem('yeolo.analytics.login')).toBeNull();
  ui.unmount();
  history.replaceState(null, '', '/?login=success');
  await render(<Planner />).findByText(title);
  expect(jest.mocked(trackEvent).mock.calls).toEqual([
    ...events,
    ['login', { method: 'google' }],
  ]);
});

it('실패 리디렉션은 기존 로그인 쿠키가 남아 있어도 실패만 기록한다', async () => {
  await beginLogin('apple');
  history.replaceState(null, '', '/?login=error');
  const ui = render(<Planner />);
  await ui.findByText(title);
  expect(location.search).toBe('');
  expect(jest.mocked(trackEvent).mock.calls).toEqual([
    ['auth_start', { method: 'apple', source: 'login' }],
    ['auth_failed', { method: 'apple', source: 'login' }],
  ]);
});

it('성공 리디렉션 뒤 회원 세션이 없으면 실패로 기록한다', async () => {
  await beginLogin('google');
  server.use(
    http.get(session, () =>
      HttpResponse.json({ user: null, providers: ['google'] }),
    ),
  );
  history.replaceState(null, '', '/?login=success');
  const ui = render(<Planner />);
  fireEvent.click(ui.getByRole('button', { name: '로그인' }));
  await ui.findByRole('link', { name: '구글로 시작하기' });
  expect(jest.mocked(trackEvent).mock.calls).toEqual([
    ['auth_start', { method: 'google', source: 'login' }],
    ['auth_failed', { method: 'google', source: 'login' }],
  ]);
});

it.each(['동의 없음', '미설정'])(
  '%s 상태에서는 인증 추적을 저장하지 않는다',
  async (condition) => {
    if (condition === '동의 없음')
      jest.mocked(getAnalyticsConsent).mockReturnValue('denied');
    else jest.mocked(isAnalyticsConfigured).mockReturnValue(false);
    await beginLogin('google');
    expect(sessionStorage.getItem('yeolo.analytics.login')).toBeNull();
    expect(trackEvent).not.toHaveBeenCalled();
  },
);

it.each(['세션 복원', '10분 경과', '동의 철회'])(
  '%s 시 이전 시도를 로그인으로 집계하지 않는다',
  async (condition) => {
    await beginLogin('google');
    if (condition !== '세션 복원')
      history.replaceState(null, '', '/?login=success');
    if (condition === '동의 철회')
      jest.mocked(getAnalyticsConsent).mockReturnValue('denied');
    if (condition === '10분 경과') {
      const entry = JSON.parse(
        sessionStorage.getItem('yeolo.analytics.login')!,
      );
      sessionStorage.setItem(
        'yeolo.analytics.login',
        JSON.stringify({ ...entry, startedAt: Date.now() - 600001 }),
      );
    }
    await render(<Planner />).findByText(title);
    expect(sessionStorage.getItem('yeolo.analytics.login')).toBeNull();
    expect(jest.mocked(trackEvent).mock.calls).toEqual([
      ['auth_start', { method: 'google', source: 'login' }],
    ]);
  },
);

async function openAccount() {
  const ui = render(<Planner />);
  await ui.findByText(title);
  function click(name: string) {
    fireEvent.click(ui.getByRole('button', { name }));
  }
  click('도쿄');
  click('내 계정');
  expect(ui.getByText('여름님')).toBeTruthy();
  return { ...ui, click };
}

it('로그아웃은 기존 경로만 한 번 호출하고 인증 요청마다 웹 플랫폼을 보낸다', async () => {
  const ui = await openAccount();
  ui.click('로그아웃');
  await waitFor(() => expect(ui.queryByRole('dialog')).toBeNull());
  expect(calls.mock.calls).toEqual([
    ['GET', ['web', null]],
    ['POST', ['web', null], 'logout'],
  ]);
  expect(ui.queryByText(title)).toBeNull();
  expect(window.localStorage.getItem('yeolo.session.logout')).toBeTruthy();
});

it('현재 기기만 로그아웃할 때의 502는 브라우저 로그아웃을 유지하고 서버 오류를 알린다', async () => {
  server.use(
    http.post(session + '/logout', () =>
      HttpResponse.json({ status: 502, data: null }, { status: 502 }),
    ),
  );
  const ui = await openAccount();
  ui.click('로그아웃');
  expect((await ui.findByRole('alert')).textContent).toContain(
    '브라우저에서 로그아웃',
  );
  expect(ui.queryByText(title)).toBeNull();
  expect(ui.getByRole('button', { name: '로그인' })).toBeTruthy();
});

it('전체 기기 로그아웃은 안내 후 취소할 수 있고 확인한 경우에만 모든 기기 종료를 요청한다', async () => {
  const ui = await openAccount();
  ui.click('전체 기기 로그아웃');
  expect(ui.getByText(/이 기기를 포함/)).toBeTruthy();
  expect(ui.getByText(/저장된 코스.*유지/)).toBeTruthy();
  ui.click('취소');
  expect(ui.getByText('여름님')).toBeTruthy();
  expect(calls).toHaveBeenCalledTimes(1);
  ui.click('전체 기기 로그아웃');
  ui.click('전체 기기 로그아웃');
  expect(ui.getByRole('button', { name: /로그아웃 중/ })).toBeDisabled();
  await waitFor(() => expect(ui.queryByRole('dialog')).toBeNull());
  expect(calls.mock.calls).toEqual([
    ['GET', ['web', null]],
    ['POST', ['web', null], 'logout-all'],
  ]);
  expect(ui.queryByText(title)).toBeNull();
  expect(ui.queryByRole('button', { name: /여행지.*도쿄/ })).toBeNull();
  expect(ui.getByRole('button', { name: '로그인' })).toBeTruthy();
  expect(window.localStorage.getItem('yeolo.session.logout')).toBeTruthy();
});

it.each([500, 502])(
  '전체 로그아웃이 %s로 실패하면 세션과 조건을 보존하고 재시도할 수 있다',
  async (status) => {
    server.use(
      http.post(
        session + '/logout-all',
        () => HttpResponse.json({ status, data: null }, { status }),
        { once: true },
      ),
    );
    const ui = await openAccount();
    ui.click('전체 기기 로그아웃');
    ui.click('전체 기기 로그아웃');
    expect((await ui.findByRole('alert')).textContent).toContain('다시 시도');
    expect(ui.getByText(title)).toBeTruthy();
    expect(ui.getByRole('button', { name: /여행지.*도쿄/ })).toBeTruthy();
    expect(window.localStorage.getItem('yeolo.session.logout')).toBeNull();
    ui.click('전체 기기 로그아웃');
    await waitFor(() => expect(ui.queryByRole('dialog')).toBeNull());
    expect(ui.queryByText(title)).toBeNull();
    expect(ui.queryByRole('alert')).toBeNull();
  },
);

it('탭 복귀 시 검증을 합치고 일시적인 장애에는 코스를 유지하며 종료가 확인되면 비운다', async () => {
  const ui = await openAccount();
  ui.click('닫기');
  let count = 0;
  server.use(
    http.get(session, () => {
      count++;
      if (count === 1) return new HttpResponse(null, { status: 503 });
      return HttpResponse.json(
        { user: null, providers: ['google'], doOnboarding: false },
        { status: 401 },
      );
    }),
  );
  const visible = jest.spyOn(document, 'visibilityState', 'get');
  function resume() {
    visible.mockReturnValue('hidden');
    fireEvent(document, new dom.window.Event('visibilitychange'));
    visible.mockReturnValue('visible');
    fireEvent(document, new dom.window.Event('visibilitychange'));
  }
  try {
    resume();
    resume();
    await waitFor(() => expect(count).toBe(1));
    expect(ui.getByText(title)).toBeTruthy();
    resume();
    expect((await ui.findByRole('alert')).textContent).toContain('다시 로그인');
    expect(ui.queryByText(title)).toBeNull();
    expect(ui.queryByRole('button', { name: /여행지.*도쿄/ })).toBeNull();
    expect(count).toBe(2);
  } finally {
    visible.mockRestore();
  }
});

it.each(['401', '다른 탭'])(
  '%s에서 세션이 종료되면 코스와 조건을 비우고 로그인 방법을 표시한다',
  async (reason) => {
    const ui = await openAccount();
    if (reason === '401') {
      server.use(
        http.post(session + '/logout-all', () =>
          HttpResponse.json({ status: 401, data: null }, { status: 401 }),
        ),
      );
      ui.click('전체 기기 로그아웃');
      ui.click('전체 기기 로그아웃');
    } else {
      ui.click('닫기');
      fireEvent(
        window,
        new dom.window.StorageEvent('storage', {
          key: 'yeolo.session.logout',
          newValue: String(Date.now()),
        }),
      );
    }
    expect((await ui.findByRole('alert')).textContent).toContain('다시 로그인');
    expect(ui.getByRole('link', { name: '구글로 시작하기' })).toHaveAttribute(
      'href',
      '/api/session/google',
    );
    expect(ui.queryByText('여름님')).toBeNull();
    expect(ui.queryByText(title)).toBeNull();
    expect(ui.queryByRole('button', { name: /여행지.*도쿄/ })).toBeNull();
  },
);

it('회원 탈퇴는 안내를 확인한 후 한 번만 요청하고 완료 시 개인 화면을 정리한다', async () => {
  const remove = jest.fn();
  server.use(
    http.delete(origin + '/api/users/me', ({ request }) => {
      remove(clientHeaders(request), request.headers.get('X-Expected-User-Id'));
      return HttpResponse.json({
        status: 200,
        message: '회원탈퇴 성공',
        data: null,
      });
    }),
  );
  const ui = await openAccount();
  ui.click('회원 탈퇴');
  expect(ui.getByText(/모든 기기에서 로그아웃/)).toBeTruthy();
  expect(ui.getByRole('button', { name: '탈퇴하기' })).toBeDisabled();
  ui.click('취소');
  expect(ui.getByText('여름님')).toBeTruthy();
  expect(remove).not.toHaveBeenCalled();
  ui.click('회원 탈퇴');
  fireEvent.click(ui.getByRole('checkbox', { name: /복구할 수 없/ }));
  ui.click('탈퇴하기');
  expect(ui.getByRole('button', { name: /처리 중/ })).toBeDisabled();
  await ui.findByText('회원 탈퇴가 완료됐어요.');
  expect(remove.mock.calls).toEqual([[['web', null], 'owner']]);
  expect(calls).toHaveBeenCalledTimes(1);
  expect(ui.queryByRole('dialog')).toBeNull();
  expect(ui.queryByText(title)).toBeNull();
  expect(ui.queryByRole('button', { name: /여행지.*도쿄/ })).toBeNull();
  expect(ui.getByRole('button', { name: '로그인' })).toBeTruthy();
  expect(window.localStorage.getItem('yeolo.session.logout')).toBeTruthy();
  ui.click('로그인');
  expect(ui.getByRole('dialog')).toBeTruthy();
  expect(ui.queryByText('회원 탈퇴가 완료됐어요.')).toBeNull();
});

it.each([401, 409, 500])(
  '회원 탈퇴 응답이 %i이면 성공으로 표시하지 않는다',
  async (status) => {
    server.use(
      http.delete(origin + '/api/users/me', () =>
        HttpResponse.json({ status, data: null }, { status }),
      ),
    );
    const ui = await openAccount();
    ui.click('회원 탈퇴');
    fireEvent.click(ui.getByRole('checkbox'));
    ui.click('탈퇴하기');
    const alert = await ui.findByRole('alert');
    expect(ui.queryByText('회원 탈퇴가 완료됐어요.')).toBeNull();
    if (status === 401) {
      expect(alert.textContent).toContain('다시 로그인');
      expect(ui.queryByText(title)).toBeNull();
    } else if (status === 409) {
      expect(alert.textContent).toContain('계정이 변경');
      expect(ui.queryByRole('button', { name: '탈퇴하기' })).toBeNull();
    } else {
      expect(alert.textContent).toContain('다시 시도');
      expect(ui.getByText(title)).toBeTruthy();
      expect(ui.getByRole('button', { name: '탈퇴하기' })).toBeEnabled();
      expect(window.localStorage.getItem('yeolo.session.logout')).toBeNull();
    }
  },
);

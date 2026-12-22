/**
 * @file bookingLogin.test.ts
 * @description 로그인 후 예약·내 취향 화면 복귀와 OAuth state 검증 및 외부 리디렉션 차단을 검증합니다.
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { authorize, finishLogin } from '../oauth';

const origin = 'https://planner.test';
const api = 'https://backend.test';
const env = process.env;
const exchange = jest.fn();
const server = setupServer(
  http.post(api + '/api/auth/:provider', async ({ request, params }) => {
    exchange(await request.json());
    return HttpResponse.json({
      status: 200,
      message: '로그인 성공',
      data: {
        user: {
          userId: '78d8a022-815a-41d1-9bbc-50b3134344db',
          provider: params.provider,
          displayName: '여행자',
          email: null,
          profileImageUrl: null,
          status: 'active',
          lastLoginAt: '2026-12-17T01:00:00Z',
        },
        doOnboarding: false,
        recentCourseId: null,
        accessToken: 'access',
        refreshToken: 'refresh',
      },
    });
  }),
);

beforeAll(() => {
  process.env = {
    ...env,
    NEXT_PUBLIC_SITE_URL: origin,
    NEXT_PUBLIC_API_URL: api,
    GOOGLE_CLIENT_ID: 'google-test',
    APPLE_SERVICES_ID: 'com.yeolo-travel.web',
    WEB_SESSION_SECRET: 'a'.repeat(32),
  };
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  exchange.mockClear();
});
afterAll(() => {
  server.close();
  process.env = env;
});

function start(provider: string, from = 'booking') {
  const url = new URL('/api/session/' + provider, origin);
  url.searchParams.set('from', from);
  const response = authorize(new NextRequest(url), provider);
  const target = new URL(response.headers.get('location')!);
  const state = target.searchParams.get('state')!;
  const { name, value } = response.cookies.getAll()[0];
  const headers = { cookie: name + '=' + value };
  const callback = new URL(url.pathname + '/callback', origin);
  function finish(params: Record<string, string>) {
    const body = new URLSearchParams({ state, code: 'valid', ...params });
    const request =
      provider === 'apple'
        ? new NextRequest(callback, { method: 'POST', headers, body })
        : new NextRequest(callback + '?' + body, { headers });
    return finishLogin(request, provider);
  }
  return { callback, finish, state };
}

it.each([
  ['google', 'booking'],
  ['apple', 'booking'],
  ['google', 'taste'],
  ['apple', 'taste'],
])(
  '%s 로그인 후 시작한 화면(%s)으로 돌아오며 기존 등록된 콜백 주소를 사용한다',
  async (provider, from) => {
    const { callback, finish } = start(provider, from);
    const response = await finish({
      from: 'booking',
      next: 'https://untrusted.test/',
    });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(
      origin + '/' + from + '?login=success',
    );
    expect(response.cookies.has('__Host-yeolo')).toBe(true);
    expect(exchange).toHaveBeenCalledWith({
      code: 'valid',
      redirectUri: callback.href,
    });
  },
);

it.each([
  ['booking', 'cancel'],
  ['booking', 'tamper'],
  ['taste', 'cancel'],
  ['taste', 'tamper'],
])('%s 인증 실패 시 인가 코드를 교환하지 않는다 (%s)', async (from, reason) => {
  const { finish, state } = start('google', from);
  const result = await finish(
    reason === 'cancel'
      ? { error: 'access_denied' }
      : { state: state + 'changed' },
  );
  expect(exchange).not.toHaveBeenCalled();
  expect(result.cookies.has('__Host-yeolo')).toBe(false);
  expect(result.headers.get('location')).toBe(
    origin + '/' + from + '?login=error',
  );
  expect(result.headers.get('set-cookie')).toContain('Max-Age=0');
});

it.each(['', 'booking', 'taste'])(
  'Apple 취소 시 유효한 state로만 원래 화면(%s)에 복귀한다',
  async (from) => {
    const { finish } = start('apple', from);
    const cancel = { error: 'user_cancelled_authorize', code: '' };
    const result = await finish(cancel);
    expect(result.headers.get('location')).toBe(
      origin + '/' + from + '?login=cancelled',
    );
    expect(result.cookies.has('__Host-yeolo')).toBe(false);
    expect(result.headers.get('set-cookie')).toContain('Max-Age=0');
    const invalid = await start('apple', from).finish({
      ...cancel,
      state: 'invalid',
    });
    expect(invalid.headers.get('location')).toBe(
      origin + '/' + from + '?login=error',
    );
    expect(exchange).not.toHaveBeenCalled();
  },
);

it('외부 경로와 콜백의 예약 표시를 무시하고 기본 홈으로 돌아온다', async () => {
  const { finish } = start('google', 'https://untrusted.test/booking');
  const response = await finish({ from: 'booking', next: '//untrusted.test/' });
  expect(response.headers.get('location')).toBe(origin + '/?login=success');
});

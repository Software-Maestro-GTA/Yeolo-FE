/**
 * @file authPlatform.test.ts
 * @description 플랫폼별 인증 계약, 토큰 갱신과 세션 종료 동작을 실제 HTTP 요청으로 검증합니다.
 * @jest-environment-options {"customExportConditions":["node","node-addons"]}
 */
import { http, HttpResponse } from 'msw';
import {
  loginWithGoogleApi,
  loginWithAppleApi,
  logoutApi,
  logoutAllApi,
  refreshTokenApi,
  setAppVersion,
  setClientPlatform,
  setTokenGetter,
  setTokenSetter,
  setUnauthorizedHandler,
} from '@yeolo/common';
import { server } from './mocks/server';

const origin = 'https://auth.test';
const oauth = { code: 'code', redirectUri: 'yeolo://oauth' };
const session = { accessToken: 'access-a', refreshToken: 'refresh-a' };
const rotated = { accessToken: 'access-b', refreshToken: 'refresh-b' };
const login = (provider: 'google' | 'apple') => ({
  ...session,
  user: {
    userId: '550e8400-e29b-41d4-a716-446655440000',
    provider,
    displayName: '테스트',
    email: null,
    profileImageUrl: null,
    status: 'active',
    lastLoginAt: '2026-11-05T11:11:00Z',
  },
  recentCourseId: null,
  doOnboarding: false,
});
const ok = (data: unknown = null) =>
  HttpResponse.json({ status: 200, message: '성공', data });
const fail = (status: number) =>
  HttpResponse.json({ status, message: '인증 오류', data: null }, { status });
const save = jest.fn(async (_access: string, _refresh: string) => {});
const expired = jest.fn();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  jest.clearAllMocks();
  setTokenGetter(async () => session);
  setTokenSetter(save);
  setUnauthorizedHandler(expired);
});
afterEach(() => {
  server.resetHandlers();
  setAppVersion('');
  setClientPlatform('web');
  setTokenGetter(async () => ({}));
  setUnauthorizedHandler(() => {});
});
afterAll(() => server.close());

it('기본 웹 인증 요청에는 web만 보내며 OAuth 요청에 기존 인증을 붙이지 않는다', async () => {
  const received: (string | null)[][] = [];
  server.use(
    http.post('*/api/auth/google', ({ request }) => {
      received.push(
        ['X-Client-Platform', 'X-App-Version', 'Authorization'].map((key) =>
          request.headers.get(key),
        ),
      );
      return ok(login('google'));
    }),
  );
  await loginWithGoogleApi(origin, oauth);
  expect(received).toEqual([['web', null, null]]);
});

it.each(['ios', 'android', 'web'] as const)(
  '%s Google, Apple, 갱신, 로그아웃 두 종류에 일관된 헤더와 본문을 보낸다',
  async (platform) => {
    setClientPlatform(platform);
    setAppVersion('1.2.3');
    const calls: unknown[] = [];
    server.use(
      http.post('*/api/auth/:operation', async ({ request, params }) => {
        const operation = params.operation;
        calls.push([
          operation,
          request.headers.get('X-Client-Platform'),
          request.headers.get('X-App-Version'),
          request.headers.get('Authorization'),
          await request.json(),
        ]);
        if (operation === 'google' || operation === 'apple')
          return ok(login(operation));
        return ok(operation === 'refresh' ? rotated : null);
      }),
    );
    await loginWithGoogleApi(origin, oauth);
    await loginWithAppleApi(origin, { ...oauth, idToken: 'id-token' });
    await refreshTokenApi(origin, session.refreshToken);
    await logoutApi(origin, session.accessToken);
    await logoutAllApi(origin, session.accessToken);
    const version = platform === 'web' ? null : '1.2.3';
    expect(calls).toEqual([
      ['google', platform, version, null, oauth],
      ['apple', platform, version, null, { ...oauth, idToken: 'id-token' }],
      [
        'refresh',
        platform,
        version,
        'Bearer refresh-a',
        { refreshToken: 'refresh-a' },
      ],
      ['logout', platform, version, 'Bearer access-a', {}],
      ['logout-all', platform, version, 'Bearer access-a', {}],
    ]);
  },
);

it('동시에 만료된 인증 요청을 한 번만 갱신하고 갱신한 토큰으로 같은 로그아웃 범위를 재시도한다', async () => {
  const auth: string[] = [];
  let release!: () => void;
  const bothStarted = new Promise<void>((resolve) => {
    release = resolve;
  });
  const refresh = jest.fn(async () => {
    await bothStarted;
    return ok(rotated);
  });
  server.use(
    http.post('*/api/auth/logout-all', ({ request }) => {
      const token = request.headers.get('authorization')!;
      auth.push(token);
      if (auth.length === 2) release();
      return token === 'Bearer access-a' ? fail(401) : ok();
    }),
    http.post('*/api/auth/refresh', refresh),
  );
  await Promise.all([
    logoutAllApi(origin, session.accessToken),
    logoutAllApi(origin, session.accessToken),
  ]);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith(rotated.accessToken, rotated.refreshToken);
  expect(auth).toEqual([
    'Bearer access-a',
    'Bearer access-a',
    'Bearer access-b',
    'Bearer access-b',
  ]);
  expect(expired).not.toHaveBeenCalled();
});

it.each([401, 500])('갱신이 %i일 때 폐기된 세션만 지운다', async (status) => {
  server.use(
    http.post('*/api/auth/logout', () => fail(401)),
    http.post('*/api/auth/refresh', () => fail(status)),
  );
  await expect(logoutApi(origin, session.accessToken)).rejects.toMatchObject({
    status,
  });
  expect(expired).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
  expect(save).not.toHaveBeenCalled();
});

it('전체 로그아웃 중 계정이 바뀌면 이전 갱신 결과로 새 세션을 덮어쓰거나 재시도하지 않는다', async () => {
  let active = session;
  setTokenGetter(async () => active);
  const logout = jest.fn(() => fail(401));
  server.use(
    http.post('*/api/auth/logout-all', logout),
    http.post('*/api/auth/refresh', () => {
      active = { accessToken: 'other-access', refreshToken: 'other-refresh' };
      return ok(rotated);
    }),
  );
  await expect(logoutAllApi(origin, session.accessToken)).rejects.toMatchObject(
    { name: 'AbortError' },
  );
  expect(save).not.toHaveBeenCalled();
  expect(expired).not.toHaveBeenCalled();
  expect(logout).toHaveBeenCalledTimes(1);
});

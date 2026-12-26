/**
 * @file session.test.ts
 * @description 웹 인증과 세션 종료, 취향 조회, 코스 스트림 및 예약 제휴 API의 요청 전달을 검증합니다.
 * @jest-environment node
 */
import { NextRequest, type NextResponse } from 'next/server';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { GET as session } from '@/app/api/session/route';
import { GET as start } from '@/app/api/session/[provider]/route';
import {
  GET as google,
  POST as apple,
} from '@/app/api/session/[provider]/callback/route';
import { DELETE as withdraw } from '@/app/api/users/me/route';
import { POST as logout } from '@/app/api/session/logout/route';
import { POST as logoutAll } from '@/app/api/session/logout-all/route';
import { GET, POST, PATCH, DELETE } from '@/app/api/[...path]/route';

const api = 'https://backend.test';
const origin = 'https://planner.test';
const validation = api + '/api/users/me/language';
const server = setupServer(
  http.get(validation, () =>
    HttpResponse.json({ status: 200, data: { language: 'ko' } }),
  ),
);
const forwarded: Headers[] = [];
const env = process.env;
const user = { userId: 'user1', displayName: '여행자' };
const tokens = { accessToken: 'access', refreshToken: 'refresh' };
const context = (provider: string) => ({
  params: Promise.resolve({ provider }),
});

beforeAll(() => {
  process.env = {
    ...env,
    NEXT_PUBLIC_API_URL: api,
    NEXT_PUBLIC_SITE_URL: origin,
    GOOGLE_CLIENT_ID: 'google-test',
    APPLE_SERVICES_ID: 'com.yeolo-travel.web',
    WEB_SESSION_SECRET: 'a'.repeat(32),
  };
  server.events.on('request:start', ({ request }) => {
    forwarded.push(request.headers);
  });
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  for (const headers of forwarded.splice(0)) {
    expect(headers.get('X-Client-Platform')).toBe('web');
    expect(headers.has('X-App-Version')).toBe(false);
  }
});
afterAll(() => {
  server.close();
  process.env = env;
});

function request(
  path: string,
  cookie = '',
  method = 'GET',
  body?: string,
  extra?: Record<string, string>,
) {
  return new NextRequest(origin + '/api/' + path, {
    method,
    body,
    headers: {
      cookie,
      origin,
      'content-type': 'application/json',
      'X-Client-Platform': 'android',
      'X-App-Version': '99.0.0',
      ...extra,
    },
  });
}

function cookies(res: NextResponse) {
  return res.cookies
    .getAll()
    .filter((c) => c.maxAge !== 0)
    .map((c) => c.name + '=' + c.value)
    .join('; ');
}

async function login(credentials = tokens, identity = user) {
  let payload: unknown;
  server.use(
    http.post(api + '/api/auth/google', async ({ request }) => {
      payload = await request.json();
      return HttpResponse.json({
        status: 200,
        message: '성공',
        data: {
          user: { ...identity, email: 'private@example.org' },
          doOnboarding: true,
          ...credentials,
        },
      });
    }),
  );
  const auth = await start(request('session/google'), context('google'));
  const target = new URL(auth.headers.get('location')!);
  expect(target.origin).toBe('https://accounts.google.com');
  expect(target.searchParams.get('client_id')).toBe('google-test');
  const callback = 'session/google/callback';
  const state = target.searchParams.get('state');
  expect(state).toBeTruthy();
  const response = await google(
    request(callback + '?state=' + state + '&code=code', cookies(auth)),
    context('google'),
  );
  expect(payload).toEqual({
    code: 'code',
    redirectUri: origin + '/api/' + callback,
  });
  expect(response.headers.get('location')).toBe(origin + '/?login=success');
  const sessionCookie = cookies(response);
  expect(sessionCookie).not.toContain(tokens.refreshToken);
  expect(sessionCookie).not.toContain(tokens.accessToken);
  expect(response.headers.get('set-cookie')).toMatch(/HttpOnly/i);
  return sessionCookie;
}

it('Google 리디렉션 주소는 개발 서버의 로컬 주소와 포트를 유지한다', async () => {
  const host = '127.0.0.1:3111';
  const login = await start(
    new NextRequest('http://' + host + '/api/session/google', {
      headers: { host },
    }),
    context('google'),
  );
  expect(
    new URL(login.headers.get('location')!).searchParams.get('redirect_uri'),
  ).toBe('http://' + host + '/api/session/google/callback');
});

it('운영 설정이 미완성일 때는 로그인 공급자를 노출하지 않는다', async () => {
  const secret = process.env.WEB_SESSION_SECRET;
  try {
    process.env.WEB_SESSION_SECRET = 'short';
    expect(await (await session(request('session'))).json()).toEqual({
      user: null,
      doOnboarding: false,
      providers: [],
    });
    expect(
      (await start(request('session/google'), context('google'))).headers.get(
        'location',
      ),
    ).toBe(origin + '/?login=error');
  } finally {
    process.env.WEB_SESSION_SECRET = secret;
  }
});

it('계정 식별 정보와 등록 여부만 반환하고 MBTI 저장 직후 새로고침에도 반영한다', async () => {
  const cookie = await login();
  const data = await session(request('session', cookie));
  expect(data.headers.get('cache-control')).toContain('no-store');
  expect(await data.json()).toEqual({
    user,
    providers: ['google', 'apple'],
    doOnboarding: true,
  });
  const invalid = await session(request('session', cookie + 'bad'));
  expect((await invalid.json()).user).toBeNull();
  server.use(
    http.patch(api + '/api/users/me/preferences', async ({ request }) => {
      if (
        request.headers.get('authorization') !== 'Bearer access' ||
        (await request.text()) !== '{"mbti":"ISFP"}'
      )
        return HttpResponse.error();
      return HttpResponse.json({
        status: 200,
        message: '수정 성공',
        data: null,
      });
    }),
  );
  const saved = await PATCH(
    request('users/me/preferences', cookie, 'PATCH', '{"mbti":"ISFP"}'),
  );
  expect(saved.status).toBe(200);
  expect(
    await (await session(request('session', cookies(saved)))).json(),
  ).toMatchObject({ user, doOnboarding: false });
});

it.each([
  'SESSION_REVOKED',
  'ACCOUNT_WITHDRAWN',
  'INVALID_REFRESH_TOKEN',
  null,
])(
  '종료된 웹 세션은 쿠키를 제거하고 상세 사유가 있으면 갱신하지 않는다 (%s)',
  async (code) => {
    const cookie = await login();
    const refresh = jest.fn();
    server.use(
      http.get(validation, () =>
        HttpResponse.json(
          { status: 401, data: code ? { code } : null },
          { status: 401 },
        ),
      ),
      http.post(api + '/api/auth/refresh', () => {
        refresh();
        return HttpResponse.json({ status: 401 }, { status: 401 });
      }),
    );
    const res = await session(request('session', cookie));
    expect(res.status).toBe(401);
    expect((await res.json()).user).toBeNull();
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(refresh).toHaveBeenCalledTimes(code ? 0 : 1);
  },
);

it('웹 검증 중 토큰 만료는 한 번 갱신하고 새 쿠키로 다음 요청을 인증한다', async () => {
  const cookie = await login();
  const calls: (string | null)[] = [];
  server.use(
    http.get(validation, ({ request }) => {
      const token = request.headers.get('authorization');
      calls.push(token);
      return token === 'Bearer rotated'
        ? HttpResponse.json({ status: 200 })
        : HttpResponse.json(
            { status: 401, data: { code: 'ACCESS_TOKEN_EXPIRED' } },
            { status: 401 },
          );
    }),
    http.post(api + '/api/auth/refresh', () =>
      HttpResponse.json({
        status: 200,
        data: { accessToken: 'rotated', refreshToken: 'new' },
      }),
    ),
  );
  const res = await session(request('session', cookie));
  expect((await res.json()).user).toEqual(user);
  const next = await session(request('session', cookies(res)));
  expect((await next.json()).user).toEqual(user);
  expect(calls).toEqual(['Bearer access', 'Bearer rotated', 'Bearer rotated']);
});

it.each([0, 503])(
  '웹 세션 확인 중 장애(%i)에는 쿠키를 지우지 않는다',
  async (status) => {
    const cookie = await login();
    server.use(
      http.get(validation, () =>
        status ? new HttpResponse(null, { status }) : HttpResponse.error(),
      ),
    );
    const res = await session(request('session', cookie));
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(res.headers.get('set-cookie')).toBeNull();
  },
);

it('잘못된 state로 인증 코드를 교환하지 않는다', async () => {
  const spy = jest.fn();
  server.use(
    http.post(api + '/api/auth/google', () => {
      spy();
      return HttpResponse.error();
    }),
  );
  const auth = await start(request('session/google'), context('google'));
  const failure = await google(
    request('session/google/callback?state=bad&code=code', cookies(auth)),
    context('google'),
  );
  expect(failure.headers.get('location')).toBe(origin + '/?login=error');
  expect(spy).not.toHaveBeenCalled();
});

it.each([
  ['https://www.yeolo.app', ''],
  ['https://www.yeolo.app', '   '],
  ['https://www.yeolo.app', 'ios.apps.googleusercontent.com'],
  ['http://www.yeolo.app', 'com.yeolo-travel.web'],
  ['https://localhost:3000', 'com.yeolo-travel.web'],
  ['https://127.0.0.1', 'com.yeolo-travel.web'],
])(
  'Apple 웹 로그인 설정이 유효하지 않으면 Google만 제공한다 (%s, %s)',
  async (site, id) => {
    const previous = process.env;
    process.env = {
      ...previous,
      NEXT_PUBLIC_SITE_URL: site,
      APPLE_SERVICES_ID: id,
    };
    try {
      const providers = await (await session(request('session'))).json();
      expect(providers.providers).toEqual(['google']);
      const result = await start(request('session/apple'), context('apple'));
      expect(result.headers.get('location')).toBe(site + '/?login=error');
      expect(result.headers.has('set-cookie')).toBe(false);
    } finally {
      process.env = previous;
    }
  },
);

it('Apple form_post가 사용한 state를 지우고 POST 본문을 재전송하지 않는다', async () => {
  const auth = await start(request('session/apple'), context('apple'));
  const url = new URL(auth.headers.get('location')!);
  expect(url.origin + url.pathname).toBe(
    'https://appleid.apple.com/auth/authorize',
  );
  expect(url.searchParams.get('client_id')).toBe('com.yeolo-travel.web');
  expect(url.searchParams.get('redirect_uri')).toBe(
    origin + '/api/session/apple/callback',
  );
  expect(url.searchParams.get('response_type')).toBe('code');
  expect(url.searchParams.get('response_mode')).toBe('form_post');
  expect(auth.headers.get('set-cookie')).toMatch(/SameSite=None/i);
  server.use(
    http.post(api + '/api/auth/apple', async ({ request }) => {
      expect(await request.json()).toEqual({
        code: 'code',
        redirectUri: origin + '/api/session/apple/callback',
      });
      return HttpResponse.json({
        status: 200,
        data: {
          user: { ...user, displayName: null, provider: 'apple' },
          doOnboarding: false,
          ...tokens,
        },
      });
    }),
  );
  const form = new URLSearchParams({
    state: url.searchParams.get('state')!,
    code: 'code',
    user: '{"name":{"firstName":"테스트"}}',
    id_token: 'untrusted',
  });
  const callback = await apple(
    request('session/apple/callback', cookies(auth), 'POST', form.toString(), {
      'content-type': 'application/x-www-form-urlencoded',
      origin: 'https://appleid.apple.com',
    }),
    context('apple'),
  );
  expect(callback.status).toBe(303);
  expect(callback.headers.get('location')).toBe(origin + '/?login=success');
  expect(callback.headers.get('set-cookie')).toContain('Max-Age=0');
  expect(callback.cookies.has('__Host-yeolo')).toBe(true);
  const data = await (
    await session(request('session', cookies(callback)))
  ).json();
  expect(data.user).toEqual({ userId: user.userId, displayName: null });
});

it('코스 삭제는 동일 출처에서 확인한 계정과 단일 코스 UUID만 허용한다', async () => {
  const cookie = await login();
  const path = 'courses/fe892cde-3626-48c9-8577-46680382a422';
  const sent = jest.fn();
  server.use(
    http.delete(api + '/api/' + path, ({ request }) => {
      sent(
        request.url,
        request.headers.get('authorization'),
        request.headers.has('X-Expected-User-Id'),
      );
      return HttpResponse.json({
        status: 200,
        message: '여행 코스 삭제 성공',
        data: null,
      });
    }),
  );
  const headers = { 'X-Expected-User-Id': user.userId };
  for (const invalid of [
    'courses',
    'courses/generation',
    path + '/share-links',
    'users/me/preferences',
  ]) {
    expect(
      (await DELETE(request(invalid, cookie, 'DELETE', undefined, headers)))
        .status,
    ).toBe(404);
  }
  expect(
    (await DELETE(request(path, '', 'DELETE', undefined, headers))).status,
  ).toBe(401);
  expect(
    (
      await DELETE(
        request(path, cookie, 'DELETE', undefined, {
          ...headers,
          origin: 'https://other.test',
        }),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await DELETE(
        request(path, cookie, 'DELETE', undefined, {
          'X-Expected-User-Id': 'other',
        }),
      )
    ).status,
  ).toBe(409);
  expect((await DELETE(request(path, cookie, 'DELETE'))).status).toBe(409);
  expect(sent).not.toHaveBeenCalled();
  const result = await DELETE(
    request(path + '?extra=1', cookie, 'DELETE', undefined, {
      ...headers,
      authorization: 'Bearer ignored',
    }),
  );
  expect(result.status).toBe(200);
  expect(sent.mock.calls).toEqual([
    [api + '/api/' + path, 'Bearer ' + tokens.accessToken, false],
  ]);
});

it('세션 없는 요청, 외부 사이트의 변경 요청과 허용하지 않은 경로를 차단한다', async () => {
  expect(
    (
      await GET(
        request('courses', '', 'GET', undefined, {
          authorization: 'Bearer untrusted',
        }),
      )
    ).status,
  ).toBe(401);
  expect(
    (
      await POST(
        request('courses', '', 'POST', '{}', { origin: 'https://other.test' }),
      )
    ).status,
  ).toBe(403);
  expect((await GET(request('users/me/consents'))).status).toBe(404);
  expect((await POST(request('auth/refresh', '', 'POST', '{}'))).status).toBe(
    404,
  );
  expect(
    (
      await logout(
        request('session/logout', '', 'POST', '{}', {
          origin: 'https://other.test',
        }),
      )
    ).status,
  ).toBe(403);
});

it('공개 여행지 조회에는 인증 헤더와 쿠키를 전달하지 않는다', async () => {
  let headers: Headers | undefined;
  server.use(
    http.get(api + '/api/locations/cities', ({ request }) => {
      headers = request.headers;
      return HttpResponse.json({
        status: 200,
        data: {
          cities: [
            { cityName: new URL(request.url).searchParams.get('countryName') },
          ],
        },
      });
    }),
  );
  const response = await GET(
    request(
      'locations/cities?countryName=Japan',
      'other=secret',
      'GET',
      undefined,
      { authorization: 'Bearer bad' },
    ),
  );
  expect(await response.json()).toMatchObject({
    data: { cities: [{ cityName: 'Japan' }] },
  });
  expect(headers?.has('cookie')).toBe(false);
  expect(headers?.has('authorization')).toBe(false);
});

it('취향 조회는 로그인한 본인의 세션만 사용하며 사진 분석 요청은 허용하지 않는다', async () => {
  const target = 'users/me/taste-profile';
  const cookie = await login();
  const calls = jest.fn();
  const data = { intro: '골목을 즐기는 여행자', hashtags: ['산책'] };
  server.use(
    http.get(api + '/api/' + target, ({ request }) => {
      calls(
        request.url,
        request.headers.get('authorization'),
        request.headers.get('cookie'),
      );
      return HttpResponse.json({ status: 200, data });
    }),
  );
  const lookup = request(target + '?userId=ignored', cookie);
  lookup.headers.delete('origin');
  lookup.headers.set('authorization', 'Bearer ignored');
  const result = await GET(lookup);
  expect(result.status).toBe(200);
  expect(result.headers.get('cache-control')).toContain('no-store');
  expect(await result.json()).toEqual({ status: 200, data });
  expect((await GET(request(target))).status).toBe(401);
  const otherSite = request(target, cookie, 'GET', undefined, {
    origin: 'https://other.test',
  });
  expect((await GET(otherSite)).status).toBe(403);
  expect(
    (await POST(request(target + '/analysis', cookie, 'POST', '{}'))).status,
  ).toBe(404);
  expect(calls.mock.calls).toEqual([
    [api + '/api/' + target, 'Bearer access', null],
  ]);
});

it('저장된 취향이 없으면 백엔드의 404 안내를 유지한다', async () => {
  const target = 'users/me/taste-profile';
  const response = {
    status: 404,
    message: '저장된 성향 프로필이 없습니다.',
    data: null,
  };
  server.use(
    http.get(api + '/api/' + target, () =>
      HttpResponse.json(response, { status: 404 }),
    ),
  );
  const result = await GET(request(target, await login()));
  expect(result.status).toBe(404);
  expect(await result.json()).toEqual(response);
});

const emptyPage = { items: [], page: 2, totalCount: 0, hasMore: false };

it.each([
  ['airports', 'keyword=인천', { airports: [] }],
  ['regions', 'keyword=도쿄&isDomestic=false', { regions: [] }],
  [
    'hotels',
    'regionId=12&checkIn=2027-03-01&checkOut=2027-03-03&adultCount=2&page=2',
    emptyPage,
  ],
  ['tickets', 'keyword=도쿄+투어%26티켓&page=2', emptyPage],
  ['coupons', '', { coupons: [] }],
] as const)(
  '마이리얼트립 %s 조회에 검색 조건과 웹 세션 인증만 전달한다',
  async (path, query, data) => {
    const cookie = await login();
    const target = 'myrealtrip/' + path;
    const calls = jest.fn();
    server.use(
      http.get(api + '/api/' + target, ({ request }) => {
        calls(
          new URL(request.url).searchParams.toString(),
          request.headers.get('authorization'),
          request.headers.get('cookie'),
        );
        return HttpResponse.json({ status: 200, message: '조회 성공', data });
      }),
    );
    expect((await GET(request(target))).status).toBe(401);
    const search = new URLSearchParams(query);
    search.set('userId', 'ignored');
    const lookup = request(target + '?' + search, cookie);
    lookup.headers.delete('origin');
    lookup.headers.set('authorization', 'Bearer ignored');
    const result = await GET(lookup);
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toContain('no-store');
    expect((await result.json()).data).toEqual(data);
    expect(calls.mock.calls).toEqual([
      [new URLSearchParams(query).toString(), 'Bearer access', null],
    ]);
  },
);

it.each([
  [
    'flights/link',
    {
      depAirportCd: 'ICN',
      arrAirportCd: 'NRT',
      depDate: '2027-03-01',
      arrDate: '2027-03-03',
      adult: 2,
    },
  ],
  [
    'links',
    { targetUrl: 'https://experiences.myrealtrip.com/products/example' },
  ],
] as const)(
  '마이리얼트립 %s 생성은 같은 출처의 인증된 JSON 요청만 허용한다',
  async (path, input) => {
    const cookie = await login();
    const target = 'myrealtrip/' + path;
    const body = JSON.stringify(input);
    const calls = jest.fn();
    const data = { url: 'https://myrealt.rip/example' };
    server.use(
      http.post(api + '/api/' + target, async ({ request }) => {
        calls(await request.json(), request.headers.get('authorization'));
        return HttpResponse.json({
          status: 200,
          message: '제휴 링크 생성 성공',
          data,
        });
      }),
    );
    expect((await POST(request(target, '', 'POST', body))).status).toBe(401);
    const submit = (headers?: Record<string, string>) =>
      POST(request(target, cookie, 'POST', body, headers));
    const foreign = await submit({ origin: 'https://other.test' });
    const plain = await submit({ 'content-type': 'text/plain' });
    expect(foreign.status).toBe(403);
    expect(plain.status).toBe(415);
    const result = await submit();
    expect(result.status).toBe(200);
    expect((await result.json()).data).toEqual(data);
    expect(calls.mock.calls).toEqual([[input, 'Bearer access']]);
  },
);

it('예약 API의 허용되지 않은 경로와 메서드를 차단하고 요청 제한 시 재시도 시간을 전달한다', async () => {
  const cookie = await login();
  expect((await GET(request('myrealtrip/links', cookie))).status).toBe(404);
  const foreign = request('myrealtrip/airports?keyword=서울', cookie);
  foreign.headers.set('origin', 'https://other.test');
  expect((await GET(foreign)).status).toBe(403);
  expect((await GET(request('myrealtrip/hotels/extra', cookie))).status).toBe(
    404,
  );
  expect(
    (await POST(request('myrealtrip/airports', cookie, 'POST', '{}'))).status,
  ).toBe(404);
  server.use(
    http.get(api + '/api/myrealtrip/tickets', () =>
      HttpResponse.json(
        { status: 429, message: '요청 한도 초과', data: null },
        { status: 429, headers: { 'Retry-After': '30' } },
      ),
    ),
  );
  const res = await GET(request('myrealtrip/tickets?keyword=서울', cookie));
  expect(res.status).toBe(429);
  expect(res.headers.get('retry-after')).toBe('30');
});

it('401 시 갱신 후 같은 생성 키로 한 번만 재시도하고 SSE 본문과 새 세션을 전달한다', async () => {
  const cookie = await login();
  const calls: string[] = [];
  const event =
    'event: progress\ndata: {"step":"GENERATING_COURSE","message":"생성 중"}\n\n';
  server.use(
    http.post(api + '/api/auth/refresh', async ({ request }) => {
      if ((await request.text()) !== '{"refreshToken":"refresh"}')
        return HttpResponse.error();
      return HttpResponse.json({
        status: 200,
        data: { accessToken: 'new', refreshToken: 'also-new' },
      });
    }),
    http.post(api + '/api/courses', async ({ request }) => {
      calls.push(
        [
          request.headers.get('authorization'),
          request.headers.get('idempotency-key'),
          await request.text(),
        ].join('/'),
      );
      if (calls.length === 1)
        return HttpResponse.json({ status: 401 }, { status: 401 });
      return new HttpResponse(event, {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }),
    http.get(api + '/api/courses', ({ request }) =>
      HttpResponse.json(
        { status: 200, data: { courses: [] } },
        {
          status:
            request.headers.get('authorization') === 'Bearer new' ? 200 : 401,
        },
      ),
    ),
  );
  const result = await POST(
    request('courses', cookie, 'POST', '{}', { 'Idempotency-Key': 'job' }),
  );
  expect(calls).toEqual(['Bearer access/job/{}', 'Bearer new/job/{}']);
  expect(result.headers.get('content-type')).toContain('text/event-stream');
  expect(await result.text()).toBe(event);
  expect((await GET(request('courses', cookies(result)))).status).toBe(200);
});

it('코스 재연결 스트림에서 완료 이벤트 전까지 버퍼링하지 않고 공유 링크 요청을 전달한다', async () => {
  const cookie = await login();
  const event =
    'event: progress\ndata: {"step":"GENERATING_COURSE","message":"생성 중"}\n\n';
  const encoder = new TextEncoder();
  let close: () => void;
  const calls = jest.fn();
  server.use(
    http.get(api + '/api/courses/generation/job-1/events', ({ request }) => {
      calls(request.headers.get('authorization'));
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(event));
          close = () => controller.close();
        },
      });
      return new HttpResponse(body, {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }),
    http.post(
      api + '/api/courses/new-course/share-links',
      async ({ request }) => {
        calls(request.headers.get('authorization'), await request.json());
        return HttpResponse.json({
          status: 200,
          message: '성공',
          data: {
            shareToken: 'token',
            shareUrl: origin + '/invite/token',
            expiresAt: null,
          },
        });
      },
    ),
  );
  const stream = await GET(request('courses/generation/job-1/events', cookie));
  const reader = stream.body!.getReader();
  try {
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe(event);
    expect(first.done).toBe(false);
  } finally {
    close!();
  }
  const link = await POST(
    request('courses/new-course/share-links', cookie, 'POST', '{}'),
  );
  expect(await link.json()).toMatchObject({
    status: 200,
    data: { shareUrl: origin + '/invite/token' },
  });
  expect(calls.mock.calls).toEqual([['Bearer access'], ['Bearer access', {}]]);
});

it('갱신 직후 코스 재요청이 실패해도 교체된 토큰으로 다음 요청을 보낸다', async () => {
  const cookie = await login();
  const attempts = jest.fn();
  server.use(
    http.get(api + '/api/courses', ({ request }) => {
      attempts(request.headers.get('authorization'));
      if (attempts.mock.calls.length === 1)
        return HttpResponse.json({ status: 401 }, { status: 401 });
      if (attempts.mock.calls.length === 2) return HttpResponse.error();
      return HttpResponse.json({ status: 200, data: { courses: [] } });
    }),
    http.post(api + '/api/auth/refresh', () =>
      HttpResponse.json({
        status: 200,
        data: { accessToken: 'new', refreshToken: 'new-refresh' },
      }),
    ),
  );
  const failure = await GET(request('courses', cookie));
  expect(failure.status).toBe(502);
  const retry = await GET(request('courses', cookies(failure)));
  expect(retry.status).toBe(200);
  expect(attempts.mock.calls).toEqual([
    ['Bearer access'],
    ['Bearer new'],
    ['Bearer new'],
  ]);
});

it('만료된 갱신 토큰과 로그아웃 시 로컬 쿠키를 삭제한다', async () => {
  const cookie = await login();
  const logoutRequest = jest.fn();
  server.use(
    http.get(api + '/api/courses', () =>
      HttpResponse.json({ status: 401 }, { status: 401 }),
    ),
    http.post(api + '/api/auth/refresh', () =>
      HttpResponse.json({ status: 401 }, { status: 401 }),
    ),
    http.post(api + '/api/auth/logout', async ({ request }) => {
      logoutRequest(request.headers.get('authorization'), await request.text());
      return HttpResponse.json({ status: 200, data: null });
    }),
  );
  const denied = await GET(request('courses', cookie));
  expect(denied.status).toBe(401);
  expect(denied.headers.get('set-cookie')).toContain('Max-Age=0');
  const end = await logout(request('session/logout', cookie, 'POST'));
  expect(logoutRequest).toHaveBeenCalledWith('Bearer access', '{}');
  expect(end.ok).toBe(true);
  expect(end.headers.get('set-cookie')).toContain('Max-Age=0');
});

const logoutAllPath = 'session/logout-all';
const loggedOut = {
  status: 200,
  message: '전체 기기 로그아웃 성공',
  data: null,
};
const denied = () =>
  HttpResponse.json(
    { status: 401, message: '인증이 필요합니다.', data: null },
    { status: 401 },
  );
const rotated = () =>
  HttpResponse.json({
    status: 200,
    data: { accessToken: 'rotated', refreshToken: 'rotated-refresh' },
  });

it('보호 API의 최종 401은 응답 본문이 없어도 401과 쿠키 삭제를 전달한다', async () => {
  const cookie = await login();
  server.use(
    http.get(
      api + '/api/courses',
      () => new HttpResponse(null, { status: 401 }),
    ),
    http.post(api + '/api/auth/refresh', denied),
  );
  const failure = await GET(request('courses', cookie));
  expect(failure.status).toBe(401);
  expect(failure.headers.get('set-cookie')).toContain('Max-Age=0');
});

it('전체 로그아웃은 브라우저가 보낸 토큰과 계정 정보를 무시하고 본인 세션의 Bearer와 빈 객체만 사용한다', async () => {
  const cookie = await login();
  const sent = jest.fn();
  server.use(
    http.post(api + '/api/auth/logout-all', async ({ request }) => {
      sent(request.headers.get('authorization'), await request.text());
      return HttpResponse.json(loggedOut);
    }),
  );
  const blocked = await logoutAll(
    request(logoutAllPath, cookie, 'POST', '{}', {
      origin: 'https://foreign.test',
    }),
  );
  expect(blocked.status).toBe(403);
  expect(blocked.headers.has('set-cookie')).toBe(false);
  const anonymous = await logoutAll(request(logoutAllPath, '', 'POST'));
  expect(anonymous.status).toBe(401);
  expect(sent).not.toHaveBeenCalled();
  const success = await logoutAll(
    request(logoutAllPath, cookie, 'POST', '{"userId":"other"}', {
      authorization: 'Bearer bad',
    }),
  );
  expect(sent.mock.calls).toEqual([['Bearer access', '{}']]);
  expect(success.status).toBe(200);
  expect(await success.json()).toMatchObject(loggedOut);
  expect(success.headers.get('set-cookie')).toContain('Max-Age=0');
});

it.each(['refresh', 'retry'])(
  '전체 로그아웃 %s 단계에서 인증이 최종 거절되면 401을 반환하고 쿠키를 삭제한다',
  async (stage) => {
    const cookie = await login();
    const attempts = jest.fn();
    const refresh = jest.fn();
    server.use(
      http.post(api + '/api/auth/logout-all', ({ request }) => {
        attempts(request.headers.get('authorization'));
        return denied();
      }),
      http.post(api + '/api/auth/refresh', () => {
        refresh();
        return stage === 'refresh' ? denied() : rotated();
      }),
    );
    const result = await logoutAll(request(logoutAllPath, cookie, 'POST'));
    expect(result.status).toBe(401);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(attempts.mock.calls).toEqual(
      stage === 'refresh'
        ? [['Bearer access']]
        : [['Bearer access'], ['Bearer rotated']],
    );
    expect(result.headers.get('set-cookie')).toContain('Max-Age=0');
  },
);

it.each(['server', 'network', 'bad-response', 'refresh-error'])(
  '전체 로그아웃 %s 오류에는 유효한 쿠키를 유지한다',
  async (reason) => {
    const cookie = await login();
    server.use(
      http.post(api + '/api/auth/refresh', () => HttpResponse.error()),
      http.post(api + '/api/auth/logout-all', () => {
        if (reason === 'refresh-error') return denied();
        if (reason === 'network') return HttpResponse.error();
        return HttpResponse.json(
          { status: 500, message: '실패', data: null },
          { status: reason === 'server' ? 500 : 200 },
        );
      }),
    );
    const result = await logoutAll(request(logoutAllPath, cookie, 'POST'));
    expect(result.status).toBeGreaterThanOrEqual(500);
    expect(result.headers.has('set-cookie')).toBe(false);
  },
);

it('전체 로그아웃 실패 후 재시도할 때 갱신한 토큰을 사용한다', async () => {
  const cookie = await login();
  const calls = jest.fn();
  server.use(
    http.post(api + '/api/auth/refresh', rotated),
    http.post(api + '/api/auth/logout-all', ({ request }) => {
      calls(request.headers.get('authorization'));
      if (calls.mock.calls.length === 1) return denied();
      if (calls.mock.calls.length === 2)
        return new HttpResponse(null, { status: 500 });
      return HttpResponse.json(loggedOut);
    }),
  );
  const failure = await logoutAll(request(logoutAllPath, cookie, 'POST'));
  expect(failure.status).toBe(500);
  expect(cookies(failure)).toBeTruthy();
  const retry = await logoutAll(
    request(logoutAllPath, cookies(failure), 'POST'),
  );
  expect(retry.status).toBe(200);
  expect(calls.mock.calls).toEqual([
    ['Bearer access'],
    ['Bearer rotated'],
    ['Bearer rotated'],
  ]);
});

function gate() {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

it('같은 세션 요청이 겹치면 뒤늦은 401도 진행 중인 요청에서 갱신한 토큰을 공유한다', async () => {
  const cookie = await login();
  const started = gate();
  const release = gate();
  const refresh = jest.fn();
  server.use(
    http.post(api + '/api/auth/refresh', () => {
      refresh();
      return refresh.mock.calls.length === 1 ? rotated() : denied();
    }),
    http.get(api + '/api/courses', ({ request }) =>
      request.headers.get('authorization') === 'Bearer access'
        ? denied()
        : HttpResponse.json({ status: 200, data: { courses: [] } }),
    ),
    http.get(api + '/api/courses/second', async ({ request }) => {
      if (request.headers.get('authorization') === 'Bearer access') {
        started.open();
        await release.wait;
        return denied();
      }
      return HttpResponse.json({
        status: 200,
        data: { course: { courseId: 'second' } },
      });
    }),
  );
  const slow = GET(request('courses/second', cookie));
  await started.wait;
  const fast = await GET(request('courses', cookie));
  release.open();
  expect(fast.status).toBe(200);
  expect((await slow).status).toBe(200);
  expect(refresh).toHaveBeenCalledTimes(1);
});

it.each([
  { action: 'logout', target: 'self', expected: 'ignore' },
  { action: 'logout-all', target: 'self', expected: 'ignore' },
  { action: 'logout', target: 'another-device', expected: 'renew' },
  { action: 'logout-all', target: 'another-device', expected: 'remove' },
  { action: 'logout-all', target: 'another-user', expected: 'renew' },
])(
  '$action 직전에 시작된 $target 요청의 갱신 결과를 처리한다 ($expected)',
  async ({ action, target, expected }) => {
    const cookie = await login();
    const otherCookie =
      target === 'self'
        ? cookie
        : await login(
            { accessToken: 'other', refreshToken: 'other-refresh' },
            target === 'another-user' ? { ...user, userId: 'user2' } : user,
          );
    const started = gate();
    const release = gate();
    server.use(
      http.post(api + '/api/auth/refresh', async () => {
        started.open();
        await release.wait;
        return rotated();
      }),
      http.get(api + '/api/courses', ({ request }) =>
        request.headers.get('authorization') === 'Bearer rotated'
          ? HttpResponse.json({ status: 200, data: { courses: [] } })
          : denied(),
      ),
      http.post(api + '/api/auth/' + action, () =>
        HttpResponse.json(loggedOut),
      ),
    );
    const late = GET(request('courses', otherCookie));
    await started.wait;
    const end = await (action === 'logout' ? logout : logoutAll)(
      request('session/' + action, cookie, 'POST'),
    );
    release.open();
    const result = await late;
    expect(end.status).toBe(200);
    expect(result.status).toBe(expected === 'renew' ? 200 : 401);
    if (expected === 'ignore')
      expect(result.headers.has('set-cookie')).toBe(false);
    if (expected === 'remove')
      expect(result.headers.get('set-cookie')).toContain('Max-Age=0');
    if (expected === 'renew') expect(cookies(result)).toBeTruthy();
  },
);

const withdrawUrl = api + '/api/users/me';
const withdrawRequest = (cookie: string, headers?: Record<string, string>) =>
  request('users/me', cookie, 'DELETE', undefined, {
    'X-Expected-User-Id': user.userId,
    ...headers,
  });

it('웹 탈퇴는 같은 출처에서 확인한 본인만 요청할 수 있고 성공 시 쿠키를 지운다', async () => {
  const cookie = await login();
  const sent = jest.fn();
  server.use(
    http.delete(withdrawUrl, async ({ request }) => {
      sent(
        request.headers.get('authorization'),
        request.headers.get('X-Expected-User-Id'),
        await request.json(),
      );
      return HttpResponse.json({
        status: 200,
        message: '회원탈퇴 성공',
        data: null,
      });
    }),
  );
  expect(
    (
      await withdraw(
        withdrawRequest(cookie, { origin: 'https://foreign.test' }),
      )
    ).status,
  ).toBe(403);
  expect((await withdraw(withdrawRequest(''))).status).toBe(401);
  expect((await withdraw(request('users/me', cookie, 'DELETE'))).status).toBe(
    409,
  );
  const stale = await withdraw(
    withdrawRequest(cookie, { 'X-Expected-User-Id': 'another' }),
  );
  expect(stale.status).toBe(409);
  expect(stale.headers.has('set-cookie')).toBe(false);
  expect(sent).not.toHaveBeenCalled();
  const response = await withdraw(
    withdrawRequest(cookie, { authorization: 'Bearer ignored' }),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
  expect(sent.mock.calls).toEqual([['Bearer access', null, {}]]);
});

it.each([404, 500, 502])(
  '탈퇴 실패 %i 또는 잘못된 응답에는 세션을 유지한다',
  async (status) => {
    const cookie = await login();
    const remove = jest.fn(() =>
      status === 502
        ? HttpResponse.text('잘못된 응답')
        : HttpResponse.json({ status, data: null }, { status }),
    );
    server.use(http.delete(withdrawUrl, remove));
    const response = await withdraw(withdrawRequest(cookie));
    expect(response.status).toBe(status);
    expect(response.headers.has('set-cookie')).toBe(false);
    expect(remove).toHaveBeenCalledTimes(1);
  },
);

it('탈퇴 요청과 갱신이 모두 거절되면 만료된 쿠키를 삭제한다', async () => {
  const cookie = await login();
  server.use(
    http.delete(withdrawUrl, denied),
    http.post(api + '/api/auth/refresh', denied),
  );
  const response = await withdraw(withdrawRequest(cookie));
  expect(response.status).toBe(401);
  expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
});

it('재발급 이후 탈퇴만 실패하면 새 쿠키로 직접 재시도할 수 있다', async () => {
  const cookie = await login();
  const tokens: string[] = [];
  server.use(
    http.post(api + '/api/auth/refresh', rotated),
    http.delete(withdrawUrl, ({ request }) => {
      tokens.push(request.headers.get('authorization')!);
      if (tokens.length === 1) return denied();
      if (tokens.length === 2)
        return HttpResponse.json({ status: 500, data: null }, { status: 500 });
      return HttpResponse.json({
        status: 200,
        message: '회원탈퇴 성공',
        data: null,
      });
    }),
  );
  const first = await withdraw(withdrawRequest(cookie));
  expect(first.status).toBe(500);
  const retry = await withdraw(withdrawRequest(cookies(first)));
  expect(retry.status).toBe(200);
  expect(retry.headers.get('set-cookie')).toContain('Max-Age=0');
  expect(tokens).toEqual(['Bearer access', 'Bearer rotated', 'Bearer rotated']);
});

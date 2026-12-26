/**
 * @file route.ts
 * @description 여행지, 취향 조회, 코스 및 예약 API를 같은 출처에서 연결하고 코스 생성 스트림을 전달합니다.
 */
import { NextRequest, NextResponse } from 'next/server';
import { isCourseId } from '@/components/Planner/trip';
import { authenticated, backend, failure } from '@/lib/server/backend';
import {
  noStore,
  readSession,
  siteOrigin,
  writeSession,
} from '@/lib/server/session';

const preferences = '/api/users/me/preferences';
const tasteProfile = '/api/users/me/taste-profile';
const courseDetail = /^\/api\/courses\/[\w-]+$/;
const courseEvents = /^\/api\/courses\/generation\/[\w-]+\/events$/;
const bookingQueries = new Map([
  ['/api/myrealtrip/airports', ['keyword']],
  ['/api/myrealtrip/regions', ['keyword', 'isDomestic']],
  [
    '/api/myrealtrip/hotels',
    ['regionId', 'checkIn', 'checkOut', 'adultCount', 'page'],
  ],
  ['/api/myrealtrip/tickets', ['keyword', 'page']],
  ['/api/myrealtrip/coupons', []],
]);

function allowed(method: string, path: string) {
  switch (method) {
    case 'GET':
      return (
        path === tasteProfile ||
        path === '/api/courses' ||
        courseDetail.test(path) ||
        courseEvents.test(path) ||
        bookingQueries.has(path)
      );
    case 'POST':
      return (
        path === '/api/courses' ||
        /^\/api\/courses\/[\w-]+\/share-links$/.test(path) ||
        path === '/api/myrealtrip/flights/link' ||
        path === '/api/myrealtrip/links'
      );
    case 'PATCH':
      return path === preferences;
    case 'DELETE':
      return (
        path.startsWith('/api/courses/') &&
        isCourseId(path.slice('/api/courses/'.length))
      );
    default:
      return false;
  }
}

function relay(response: Response) {
  const type = response.headers.get('content-type') || '';
  if (!/^(application\/json|text\/event-stream)(;|$)/i.test(type)) {
    if (response.status === 401) return failure(401, '로그인이 필요합니다.');
    return failure(502, '서버 응답을 확인할 수 없어요.');
  }
  const retryAfter =
    response.status === 429 && response.headers.get('retry-after');
  return new NextResponse(response.body, {
    status: response.status,
    headers: {
      ...noStore,
      ...(retryAfter && { 'Retry-After': retryAfter }),
      'Content-Type': type,
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function proxy(request: NextRequest) {
  const { method, signal } = request;
  const { pathname: path, search } = request.nextUrl;
  const headers = new Headers();
  const origin = request.headers.get('origin');
  const checkReadOrigin = path === tasteProfile || bookingQueries.has(path);
  if (
    (method !== 'GET' || (checkReadOrigin && origin !== null)) &&
    origin !== siteOrigin(request)
  )
    return failure(403, '허용되지 않은 요청입니다.');
  try {
    if (
      method === 'GET' &&
      /^\/api\/locations\/(countries|cities|search)$/.test(path)
    ) {
      return relay(
        await backend(path + search, {
          signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
        }),
      );
    }
    if (!allowed(method, path))
      return failure(404, '요청한 API를 찾을 수 없습니다.');
    const session = readSession(request);
    if (!session) return failure(401, '로그인이 필요합니다.');
    // 같은 코스를 공유받은 계정과 소유 계정의 삭제 범위가 다릅니다.
    if (
      method === 'DELETE' &&
      request.headers.get('X-Expected-User-Id') !== session.user.userId
    )
      return failure(
        409,
        '로그인한 계정이 변경됐어요. 계정을 다시 확인해 주세요.',
      );

    // 예약 검색에는 명세에 정의된 조건만 전달하고 인증 정보는 서버 세션에서 얻는다.
    const query = new URLSearchParams();
    for (const name of bookingQueries.get(path) ?? []) {
      const value = request.nextUrl.searchParams.get(name);
      if (value !== null) query.set(name, value);
    }
    const endpoint = query.size ? path + '?' + query : path;
    let body: string | undefined;
    if (method === 'POST' || method === 'PATCH') {
      if (
        request.headers.get('content-type')?.split(';')[0] !==
        'application/json'
      )
        return failure(415, 'JSON 요청이 필요합니다.');
      body = await request.text();
      headers.set('Content-Type', 'application/json');
    }
    const creating = path === '/api/courses' && method === 'POST';
    const jobId = request.headers.get('idempotency-key');
    if (creating && jobId) headers.set('Idempotency-Key', jobId);
    const streaming = creating || courseEvents.test(path);
    if (streaming) headers.set('Accept', 'text/event-stream, application/json');

    const result = await authenticated(session, (token) => {
      headers.set('Authorization', 'Bearer ' + token);
      return backend(endpoint, {
        method,
        headers,
        body,
        signal: streaming
          ? signal
          : AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      });
    });
    const response = relay(result.response);
    if (path === preferences && response.ok && result.session) {
      writeSession(request, response, {
        ...result.session,
        doOnboarding: false,
      });
    } else if (session !== result.session) {
      writeSession(request, response, result.session);
    }
    return response;
  } catch {
    return failure(502, '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.');
  }
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as DELETE };

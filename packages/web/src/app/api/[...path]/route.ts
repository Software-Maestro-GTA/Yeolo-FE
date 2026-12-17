/**
 * @file route.ts
 * @description 여행지와 코스 관련 API만 같은 출처에서 연결하고 SSE 스트림을 그대로 전달합니다.
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticated, backend, failure } from '@/lib/server/backend';
import {
  noStore,
  readSession,
  siteOrigin,
  writeSession,
} from '@/lib/server/session';

const preferences = '/api/users/me/preferences';
const courseDetail = /^\/api\/courses\/[\w-]+$/;
const courseEvents = /^\/api\/courses\/generation\/[\w-]+\/events$/;

function allowed(method: string, path: string) {
  switch (method) {
    case 'GET':
      return (
        path === '/api/courses' ||
        courseDetail.test(path) ||
        courseEvents.test(path)
      );
    case 'POST':
      return (
        path === '/api/courses' ||
        /^\/api\/courses\/[\w-]+\/share-links$/.test(path)
      );
    case 'PATCH':
      return path === preferences;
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
  return new NextResponse(response.body, {
    status: response.status,
    headers: {
      ...noStore,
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
  if (method !== 'GET' && request.headers.get('origin') !== siteOrigin(request))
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
      return backend(path, {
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

export { proxy as GET, proxy as POST, proxy as PATCH };

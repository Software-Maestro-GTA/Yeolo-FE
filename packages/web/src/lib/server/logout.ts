/**
 * @file logout.ts
 * @description 로그아웃 범위와 서버의 인증 결과에 맞춰 웹 세션을 종료하거나 재시도를 허용합니다.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { authenticated, backend, failure, invalidateRequests } from './backend';
import { noStore, readSession, siteOrigin, writeSession } from './session';

type Scope = 'logout' | 'logout-all';
const retryMessage =
  '전체 기기 로그아웃을 완료하지 못했어요. 다시 시도해 주세요.';

async function revoke(scope: Scope, token: string) {
  const response = await backend('/api/auth/' + scope, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: '{}',
    signal: AbortSignal.timeout(10000),
  });
  if (response.status !== 200 || scope === 'logout') return response;
  const body = await response.json().catch(() => null);
  return body?.status === 200 ? response : failure(502, retryMessage);
}

/**
 * @param request 웹 브라우저에서 보낸 동일 출처 요청
 * @param scope 현재 세션 또는 전체 기기
 * @returns 전체 기기 종료는 서버 확인 후에만 성공하며, 일시적 오류에는 유효한 세션을 유지합니다.
 */
export async function endSession(request: NextRequest, scope: Scope) {
  if (request.headers.get('origin') !== siteOrigin(request))
    return failure(403, '허용되지 않은 요청입니다.');
  const all = scope === 'logout-all';
  const session = readSession(request);
  let status = session ? 502 : 401;
  let current = session;
  if (session) {
    try {
      const result = await authenticated(session, (token) =>
        revoke(scope, token),
      );
      current = result.session;
      status = result.response.status;
    } catch {
      status = 502;
    }
  }
  const success = status === 200;
  if (all && !success && status !== 401) {
    const retry = failure(status >= 400 ? status : 502, retryMessage);
    // 액세스 토큰 갱신에 성공하고 종료에만 실패했으면 교체한 토큰 쌍을 사용한다.
    if (current && current !== session) writeSession(request, retry, current);
    return retry;
  }
  if (session) invalidateRequests(session, all && success);
  let response: NextResponse;
  if (all && status === 401) {
    response = failure(401, '로그인이 필요합니다.');
  } else if (!success && status !== 401) {
    response = failure(
      502,
      '브라우저에서 로그아웃했지만 서버 세션 종료를 확인하지 못했어요.',
    );
  } else {
    response = NextResponse.json(
      {
        status: 200,
        message: all ? '전체 기기 로그아웃 성공' : '로그아웃 성공',
        data: null,
      },
      { headers: noStore },
    );
  }
  writeSession(request, response, null);
  return response;
}

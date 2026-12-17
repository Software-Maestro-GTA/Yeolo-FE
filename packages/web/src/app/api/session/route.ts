/**
 * @file route.ts
 * @description 백엔드 세션을 검증하고 브라우저에 공개할 사용자 정보와 로그인 방식만 반환합니다.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_CHECK_PATH } from '@yeolo/common';
import { authenticated, backend, failure } from '@/lib/server/backend';
import { providers } from '@/lib/server/oauth';
import { noStore, readSession, writeSession } from '@/lib/server/session';

/** @returns 비로그인은 일반 조회, 인증 거절은 401, 검증 불가는 쿠키를 보존한 502 */
export async function GET(request: NextRequest) {
  const previous = readSession(request);
  let session = previous;
  let status = 200;
  if (previous) {
    try {
      const result = await authenticated(previous, (token) =>
        backend(SESSION_CHECK_PATH, {
          headers: { Authorization: 'Bearer ' + token },
          signal: AbortSignal.timeout(10000),
        }),
      );
      session = result.session;
      status = result.response.status;
      void result.response.body?.cancel().catch(() => undefined);
    } catch {
      status = 502;
    }
  }
  const response =
    status !== 200 && status !== 401
      ? failure(502, '세션을 확인하지 못했어요. 다시 시도해 주세요.')
      : NextResponse.json(
          {
            user: status === 200 ? (session?.user ?? null) : null,
            doOnboarding: status === 200 && !!session?.doOnboarding,
            providers: providers(request),
          },
          { status, headers: noStore },
        );
  // 갱신이 성공한 뒤 조회만 실패한 경우에도 새 토큰 쌍을 보존한다.
  if (session !== previous) writeSession(request, response, session);
  return response;
}

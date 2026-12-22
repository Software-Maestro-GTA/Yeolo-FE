/**
 * @file route.ts
 * @description 웹에서 확인한 본인 계정만 탈퇴시키고 API-USER-2의 처리 결과에 맞춰 쿠키를 정리합니다.
 */
import type { WithdrawResponse } from '@yeolo/common';
import { NextResponse, type NextRequest } from 'next/server';
import {
  authenticated,
  backend,
  failure,
  invalidateRequests,
} from '@/lib/server/backend';
import {
  noStore,
  readSession,
  siteOrigin,
  writeSession,
} from '@/lib/server/session';

const retryMessage =
  '회원 탈퇴를 완료하지 못했어요. 잠시 후 다시 시도해 주세요.';

/** 브라우저의 인증 정보나 요청 본문을 전달하지 않고 서버 세션의 토큰으로만 탈퇴합니다. */
async function removeAccount(token: string) {
  const response = await backend('/api/users/me', {
    method: 'DELETE',
    headers: {
      authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: '{}',
    signal: AbortSignal.timeout(10000),
  });
  if (response.status !== 200) return response;
  const body: WithdrawResponse | null = await response.json().catch(() => null);
  return body?.status === 200 && body.data === null
    ? response
    : failure(502, retryMessage);
}

/**
 * @param request 탈퇴 확인 시점의 계정과 세션 쿠키를 담은 동일 출처 요청
 * @returns 탈퇴 확정 또는 인증 만료 시 쿠키를 지우고 일시적인 오류에는 세션을 보존합니다.
 */
export async function DELETE(request: NextRequest) {
  if (request.headers.get('origin') !== siteOrigin(request))
    return failure(403, '허용되지 않은 요청입니다.');
  const session = readSession(request);
  if (!session) {
    const response = failure(401, '로그인이 필요합니다.');
    writeSession(request, response, null);
    return response;
  }
  // 확인 창이 열린 뒤 다른 탭에서 로그인한 계정을 대신 삭제하지 않습니다.
  if (request.headers.get('X-Expected-User-Id') !== session.user.userId)
    return failure(
      409,
      '로그인한 계정이 변경됐어요. 계정을 다시 확인해 주세요.',
    );

  try {
    const result = await authenticated(session, removeAccount);
    const status = result.response.status;
    if (status === 200) {
      invalidateRequests(session, true);
      const response = NextResponse.json<WithdrawResponse>(
        { status: 200, message: '회원탈퇴 성공', data: null },
        { headers: noStore },
      );
      writeSession(request, response, null);
      return response;
    }
    const error =
      status === 401
        ? failure(401, '로그인이 필요합니다.')
        : failure(status >= 400 ? status : 502, retryMessage);
    if (result.session !== session)
      writeSession(request, error, result.session);
    return error;
  } catch {
    return failure(502, retryMessage);
  }
}

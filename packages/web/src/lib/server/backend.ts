/**
 * @file backend.ts
 * @description 웹 세션의 토큰을 Yeolo 서버에만 전달하고, 세션별로 만료된 토큰을 한 번 갱신합니다.
 */
import { createHash } from 'node:crypto';
import {
  isTerminalSessionError,
  type RefreshTokenResponse,
} from '@yeolo/common';
import { NextResponse } from 'next/server';
import { newSession, noStore, type WebSession } from './session';

/** @returns 공통 API 오류 형식의 캐시 금지 응답 */
export function failure(status: number, message: string) {
  return NextResponse.json(
    { status, message, data: null },
    { status, headers: noStore },
  );
}

/** @returns 앱과 동일한 백엔드의 응답. 인증 헤더가 다른 주소로 전달되지 않게 리디렉션은 거부한다. */
export function backend(path: string, init: RequestInit) {
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  if (!base) throw new Error('Missing API URL');
  const headers = new Headers(init.headers);
  headers.set('Accept-Language', 'ko');
  headers.set('X-Client-Platform', 'web');
  headers.delete('X-App-Version');
  return fetch(base + path, {
    ...init,
    headers,
    redirect: 'error',
    cache: 'no-store',
  });
}

// 공통 클라이언트의 전역 토큰 훅이나 개발 로그에 서버의 인증 정보가 섞이지 않게 한다.
async function refresh(refreshToken: string) {
  const response = await backend('/api/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Refresh failed');
  const result: RefreshTokenResponse = await response.json();
  if (
    result.status !== 200 ||
    !result.data?.accessToken ||
    !result.data.refreshToken
  )
    throw new Error('Missing credentials');
  return result.data;
}

interface ActiveRequests {
  userId: string;
  count: number;
  ended?: 'local' | 'remote';
  renewal?: ReturnType<typeof refresh>;
  rotatedKey?: string;
}

// Next가 같은 프로세스 안에서도 라우트별로 모듈을 따로 로드할 수 있다.
const runtime = globalThis as typeof globalThis & {
  yeoloActiveRequests?: Map<string, ActiveRequests>;
};
const requests: Map<string, ActiveRequests> = (runtime.yeoloActiveRequests ??=
  new Map());

function tokenKey(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

/** @param all 같은 계정에서 진행 중인 다른 웹 요청도 종료할지 여부 */
export function invalidateRequests(session: WebSession, all: boolean) {
  const key = tokenKey(session.refreshToken);
  const rotatedKey = requests.get(key)?.rotatedKey;
  for (const [id, group] of requests) {
    if (id === key || group.rotatedKey === key || id === rotatedKey) {
      group.ended = 'local';
    } else if (all && group.userId === session.user.userId) {
      group.ended ??= 'remote';
    }
  }
}

/** @returns 서비스 응답과 회전된 세션. 인증 거절 시에만 한 번 재요청한다. */
export async function authenticated(
  session: WebSession,
  send: (token: string) => Promise<Response>,
) {
  const key = tokenKey(session.refreshToken);
  const group: ActiveRequests = requests.get(key) ?? {
    userId: session.user.userId,
    count: 0,
  };
  requests.set(key, group);
  group.count++;
  try {
    const result = await sendWithRefresh(session, send, group);
    if (group.ended) {
      void result.response.body?.cancel().catch(() => undefined);
      // 현재 브라우저는 로그아웃 응답에서 이미 쿠키를 지웠다. 다른 기기만 여기서 지운다.
      return {
        response: failure(401, '로그인이 필요합니다.'),
        session: group.ended === 'local' ? session : null,
      };
    }
    return result;
  } finally {
    // 늦게 도착한 401도 이미 갱신한 쌍을 사용할 수 있도록 동시 요청이 끝날 때 비운다.
    if (--group.count === 0) requests.delete(key);
  }
}

async function sendWithRefresh(
  session: WebSession,
  send: (token: string) => Promise<Response>,
  group: ActiveRequests,
) {
  let response = await send(session.accessToken);
  if (response.status !== 401 || group.ended) return { response, session };
  if (await isTerminalSessionError(response))
    return { response, session: null };
  if (group.ended) return { response, session: null };
  group.renewal ??= refresh(session.refreshToken);
  const tokens = await group.renewal;
  if (!tokens || group.ended) return { response, session: null };
  group.rotatedKey = tokenKey(tokens.refreshToken);
  // 스트림이 복제되어 있으면 cancel()은 다른 소비자까지 종료되어야 완료된다.
  // 폐기하는 응답 때문에 재시도를 지연시키지 않는다.
  void response.body?.cancel().catch(() => undefined);
  // BE는 갱신과 동시에 이전 토큰을 폐기한다. 재요청만 실패해도 새 쌍은 저장해야 한다.
  try {
    response = await send(tokens.accessToken);
  } catch {
    response = failure(
      502,
      '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.',
    );
  }
  return {
    response,
    session:
      response.status === 401 ? null : newSession({ ...session, ...tokens }),
  };
}

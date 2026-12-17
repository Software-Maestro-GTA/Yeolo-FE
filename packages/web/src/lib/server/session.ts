/**
 * @file session.ts
 * @description 로그인 사용자와 토큰 쌍을 서버에서만 해독할 수 있는 웹 세션 쿠키로 보관합니다.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import type { GoogleLoginResponse } from '@yeolo/common';

type Identity = GoogleLoginResponse['data'];
export type WebSession = Pick<
  Identity,
  'accessToken' | 'refreshToken' | 'doOnboarding'
> & {
  user: Pick<Identity['user'], 'userId' | 'displayName'>;
  expiresAt: number;
};

export const noStore = { 'Cache-Control': 'private, no-store, no-transform' };
const lifetime = 14 * 24 * 60 * 60;

function cookieKey() {
  const secret = process.env.WEB_SESSION_SECRET;
  if (secret && Buffer.byteLength(secret) >= 32)
    return createHash('sha256').update(secret).digest();
  if (process.env.NODE_ENV === 'production' || secret) return null;
  // 개발 서버의 여러 라우트와 HMR이 하나의 임시 키를 공유한다.
  const runtime = globalThis as typeof globalThis & {
    yeoloDevelopmentKey?: Buffer;
  };
  return (runtime.yeoloDevelopmentKey ??= randomBytes(32));
}

/** @returns OAuth 및 변경 요청을 허용할 원본 주소. 개발 중에는 로컬 서버 포트를 따른다. */
export function siteOrigin(request: NextRequest) {
  if (
    process.env.NODE_ENV !== 'production' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(request.nextUrl.hostname)
  ) {
    // NextURL은 127.0.0.1과 ::1을 localhost로 정규화한다. 쿠키의 원래 호스트를 유지한다.
    const host = request.headers.get('host');
    if (host && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) {
      return request.nextUrl.protocol + '//' + host;
    }
    return request.nextUrl.origin;
  }
  return new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://www.yeolo.app')
    .origin;
}

/** @returns 운영 환경에서 필요한 OAuth 및 웹 세션 설정이 준비되었는지 여부 */
export function canStartSession(request: NextRequest) {
  return Boolean(
    cookieKey() &&
    process.env.NEXT_PUBLIC_API_URL &&
    (process.env.NODE_ENV !== 'production' ||
      siteOrigin(request).startsWith('https:')),
  );
}

function cookieOptions(request: NextRequest) {
  const secure = siteOrigin(request).startsWith('https:');
  return {
    name: secure ? '__Host-yeolo' : 'yeolo-local',
    secure,
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
  };
}

/** @returns 발급된 웹 세션. 손상된 쿠키와 만료된 세션은 익명 처리한다. */
export function readSession(request: NextRequest): WebSession | null {
  const value = request.cookies.get(cookieOptions(request).name)?.value;
  const key = cookieKey();
  if (!value || !key) return null;
  try {
    const bytes = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      bytes.subarray(0, 12),
    );
    decipher.setAuthTag(bytes.subarray(12, 28));
    const data = Buffer.concat([
      decipher.update(bytes.subarray(28)),
      decipher.final(),
    ]);
    const session = JSON.parse(data.toString('utf8')) as WebSession;
    return session.expiresAt > Date.now() ? session : null;
  } catch {
    return null;
  }
}

/** @returns 로그인 또는 토큰 갱신 후 새 만료 시각을 적용한 세션 */
export function newSession(
  identity: Omit<WebSession, 'expiresAt'>,
): WebSession {
  const { user, accessToken, refreshToken, doOnboarding } = identity;
  return {
    user: { userId: user.userId, displayName: user.displayName ?? null },
    accessToken,
    refreshToken,
    doOnboarding,
    expiresAt: Date.now() + lifetime * 1000,
  };
}

/** @param session 응답 쿠키에 기록할 세션. null이면 삭제한다. */
export function writeSession(
  request: NextRequest,
  response: NextResponse,
  session: WebSession | null,
) {
  const options = cookieOptions(request);
  const key = cookieKey();
  if (!session || !key) {
    response.cookies.set({ ...options, value: '', maxAge: 0 });
    return;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(session)),
    cipher.final(),
  ]);
  const value = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString(
    'base64url',
  );
  response.cookies.set({
    ...options,
    value,
    maxAge: Math.max(0, Math.floor((session.expiresAt - Date.now()) / 1000)),
  });
}

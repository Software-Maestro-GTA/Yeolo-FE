/**
 * @file oauth.ts
 * @description 제공자별 인가 코드 요청과 일회성 state 검증 후 Yeolo 세션 발급을 담당합니다.
 */
import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { GoogleLoginResponse, AppleLoginResponse } from '@yeolo/common';
import {
  canStartSession,
  newSession,
  noStore,
  siteOrigin,
  writeSession,
} from './session';
import { backend } from './backend';

export type ProviderContext = { params: Promise<{ provider: string }> };

/** @returns 웹 및 백엔드에 설정된 소셜 로그인 목록 */
export function providers(request: NextRequest) {
  const configured: string[] = [];
  if (!canStartSession(request)) return configured;
  if (process.env.GOOGLE_CLIENT_ID) configured.push('google');
  if (process.env.APPLE_SERVICES_ID && siteOrigin(request).startsWith('https:'))
    configured.push('apple');
  return configured;
}

function oauthConfig(request: NextRequest, provider: string) {
  const origin = siteOrigin(request);
  const secure = origin.startsWith('https:');
  return {
    redirectUri: origin + '/api/session/' + provider + '/callback',
    stateCookie: {
      name: (secure ? '__Host-' : '') + 'yeolo-state-' + provider,
      path: '/',
      secure,
      httpOnly: true,
      sameSite: provider === 'apple' ? ('none' as const) : ('lax' as const),
    },
  };
}

function redirect(url: string | URL) {
  return NextResponse.redirect(url, {
    status: 303,
    headers: { ...noStore, 'Referrer-Policy': 'no-referrer' },
  });
}

/** @returns 브라우저에 새 state를 발급하고 인증 제공자로 이동하는 응답 */
export function authorize(request: NextRequest, provider: string) {
  if (!providers(request).includes(provider))
    return redirect(siteOrigin(request) + '/?login=error');
  const { redirectUri, stateCookie } = oauthConfig(request, provider);
  const apple = provider === 'apple';
  const target = new URL(
    apple
      ? 'https://appleid.apple.com/auth/authorize'
      : 'https://accounts.google.com/o/oauth2/v2/auth',
  );
  const state = randomBytes(32).toString('base64url');
  target.search = new URLSearchParams({
    client_id: apple
      ? process.env.APPLE_SERVICES_ID!
      : process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: apple ? 'name email' : 'openid email profile',
    ...(apple ? { response_mode: 'form_post' } : {}),
    state,
  }).toString();
  const response = redirect(target);
  response.cookies.set({ ...stateCookie, value: state, maxAge: 600 });
  return response;
}

/** @returns 인증 완료 후 홈으로 이동한다. 실패 시 클라이언트에 코드나 토큰을 전달하지 않는다. */
export async function finishLogin(request: NextRequest, provider: string) {
  const origin = siteOrigin(request);
  const error = redirect(origin + '/?login=error');
  if (!providers(request).includes(provider)) return error;
  const { redirectUri, stateCookie } = oauthConfig(request, provider);
  const expired = { ...stateCookie, value: '', maxAge: 0 };
  error.cookies.set(expired);
  try {
    const apple = provider === 'apple';
    if (apple !== (request.method === 'POST')) return error;
    const params = apple
      ? await request.formData()
      : request.nextUrl.searchParams;
    const code = params.get('code');
    const state = params.get('state');
    if (
      params.has('error') ||
      !state ||
      state !== request.cookies.get(stateCookie.name)?.value ||
      typeof code !== 'string' ||
      !code
    )
      return error;
    const result = await backend('/api/auth/' + provider, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, redirectUri }),
      signal: AbortSignal.timeout(10000),
    });
    if (!result.ok) return error;
    const { status, data }: GoogleLoginResponse | AppleLoginResponse =
      await result.json();
    if (
      status !== 200 ||
      !data?.user?.userId ||
      !data.accessToken ||
      !data.refreshToken ||
      typeof data.doOnboarding !== 'boolean'
    )
      return error;
    const response = redirect(origin + '/');
    response.cookies.set(expired);
    writeSession(request, response, newSession(data));
    return response;
  } catch {
    return error;
  }
}

/**
 * @file oauth.ts
 * @description 일회성 OAuth state를 검증하고 Yeolo 세션 발급 후 홈, 예약 또는 내 취향 화면으로 복귀합니다.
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
const loginPages = ['booking', 'taste'] as const;
export type LoginPage = (typeof loginPages)[number];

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

function loginRedirect(
  origin: string,
  from: LoginPage | undefined,
  result: 'success' | 'error',
) {
  return redirect(origin + '/' + (from ?? '') + '?login=' + result);
}

/** @returns 브라우저에 새 state를 발급하고 인증 제공자로 이동하는 응답 */
export function authorize(request: NextRequest, provider: string) {
  const source = request.nextUrl.searchParams.get('from');
  const from = loginPages.find((page) => page === source);
  if (!providers(request).includes(provider))
    return loginRedirect(siteOrigin(request), from, 'error');
  const { redirectUri, stateCookie } = oauthConfig(request, provider);
  const apple = provider === 'apple';
  const target = new URL(
    apple
      ? 'https://appleid.apple.com/auth/authorize'
      : 'https://accounts.google.com/o/oauth2/v2/auth',
  );
  const state =
    (from ? from + '.' : '') + randomBytes(32).toString('base64url');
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

/** @returns 로그인 시작 시 결정한 경로로만 이동하며 코드나 토큰을 URL에 포함하지 않는다. */
export async function finishLogin(request: NextRequest, provider: string) {
  const origin = siteOrigin(request);
  if (!providers(request).includes(provider))
    return redirect(origin + '/?login=error');
  const { redirectUri, stateCookie } = oauthConfig(request, provider);
  const expected = request.cookies.get(stateCookie.name)?.value;
  // 로그인 시작 시 서버가 발급한 state 쿠키에서 허용된 화면만 복원한다.
  const from = loginPages.find((page) => expected?.startsWith(page + '.'));
  const error = loginRedirect(origin, from, 'error');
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
      state !== expected ||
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
    const response = loginRedirect(origin, from, 'success');
    response.cookies.set(expired);
    writeSession(request, response, newSession(data));
    return response;
  } catch {
    return error;
  }
}

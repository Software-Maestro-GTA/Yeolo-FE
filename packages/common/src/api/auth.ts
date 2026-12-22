/**
 * @file auth.ts
 * @description Common authentication API services shared across Web and Mobile (API-AUTH-1, API-AUTH-2, API-AUTH-4, API-AUTH-5).
 */
import { createHttpClient, createPublicHttpClient } from './kyClient';
import type {
  GoogleLoginPayload,
  GoogleLoginResponse,
  AppleLoginPayload,
  AppleLoginResponse,
  LogoutResponse,
} from '../types/auth';
import { ApiError } from './errors';
import { logger } from '../utils/logger';

/**
 * Sends authorization code to backend to complete Google OAuth login (API-AUTH-1).
 *
 * @param apiUrl Base backend URL
 * @param payload Google OAuth login payload (code, redirectUri)
 * @returns Promise resolving to GoogleLoginResponse
 */
export async function loginWithGoogleApi(
  apiUrl: string,
  payload: GoogleLoginPayload,
): Promise<GoogleLoginResponse> {
  const client = createPublicHttpClient(apiUrl);
  const response = await client.post('api/auth/google', {
    json: payload,
  });

  const result = (await response
    .json()
    .catch(() => null)) as GoogleLoginResponse | null;

  if (!response.ok || !result || result.status !== 200) {
    const errorStatus = result?.status || response.status;
    const errorMessage =
      result?.message || '유효하지 않은 Google OAuth 인가 코드입니다.';
    logger.error(
      `[AuthAPI] loginWithGoogleApi error (${errorStatus}):`,
      errorMessage,
    );
    throw new ApiError(errorStatus, errorMessage);
  }

  return result;
}

/**
 * Sends authorization code and idToken to backend to complete Apple OAuth login (API-AUTH-2).
 *
 * @param apiUrl Base backend URL
 * @param payload Apple OAuth login payload (code, redirectUri, idToken)
 * @returns Promise resolving to AppleLoginResponse
 */
export async function loginWithAppleApi(
  apiUrl: string,
  payload: AppleLoginPayload,
): Promise<AppleLoginResponse> {
  const client = createPublicHttpClient(apiUrl);
  const response = await client.post('api/auth/apple', {
    json: payload,
  });

  const result = (await response
    .json()
    .catch(() => null)) as AppleLoginResponse | null;

  if (!response.ok || !result || result.status !== 200) {
    const errorStatus = result?.status || response.status;
    const errorMessage =
      result?.message || '유효하지 않은 Apple OAuth 인가 코드입니다.';
    logger.error(
      `[AuthAPI] loginWithAppleApi error (${errorStatus}):`,
      errorMessage,
    );
    throw new ApiError(errorStatus, errorMessage);
  }

  return result;
}

/** 현재 세션을 종료합니다. 유효하지 않은 토큰이나 서버 오류는 ApiError로 전달합니다. */
export function logoutApi(
  apiUrl: string,
  token: string,
): Promise<LogoutResponse> {
  return endSession(apiUrl, token, 'logout');
}

/** 호출한 기기를 포함해 계정의 모든 세션을 종료합니다. 계정과 여행 정보는 유지됩니다. */
export function logoutAllApi(
  apiUrl: string,
  token: string,
): Promise<LogoutResponse> {
  return endSession(apiUrl, token, 'logout-all');
}

async function endSession(
  apiUrl: string,
  token: string,
  action: 'logout' | 'logout-all',
): Promise<LogoutResponse> {
  if (!token?.trim()) throw new ApiError(401, '인증이 필요합니다.');
  const response = await createHttpClient(apiUrl).post('api/auth/' + action, {
    headers: { Authorization: 'Bearer ' + token },
    json: {},
  });
  const result = await response.json<LogoutResponse>().catch(() => null);
  if (response.status !== 200 || result?.status !== 200) {
    throw new ApiError(
      response.ok ? result?.status || 502 : response.status,
      result?.message || '로그아웃에 실패했습니다.',
    );
  }
  return result;
}

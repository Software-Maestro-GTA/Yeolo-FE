/**
 * @file kyClient.ts
 * @description Shared platform, language and version headers, HTTP 426 update handling, and single-flight authentication refresh.
 */
import ky, { type KyInstance, type Options } from 'ky';
import type { ClientPlatform, RefreshTokenResponse } from '../types/auth';
import { ApiError, AppVersionMismatchError } from './errors';
import { logger } from '../utils/logger';

export type TokenGetter = () => Promise<{
  accessToken?: string | null;
  refreshToken?: string | null;
}>;
export type TokenSetter = (
  accessToken: string,
  refreshToken: string,
) => Promise<void>;
export type UnauthorizedHandler = () => void | Promise<void>;

let globalTokenGetter: TokenGetter | null = null;
let globalTokenSetter: TokenSetter | null = null;
let globalUnauthorizedHandler: UnauthorizedHandler | null = null;
let globalAcceptLanguage = 'ko';
let globalAppVersion = '';
let clientPlatform: ClientPlatform = 'web';
let globalVersionMismatchHandler:
  ((error: AppVersionMismatchError) => void | Promise<void>) | null = null;

/** 웹은 기본값을 사용하고 네이티브 앱은 첫 요청 전 실행 환경을 등록합니다. */
export function setClientPlatform(platform: ClientPlatform): void {
  clientPlatform = platform;
}

/** ky 외에 프로필 업로드와 스트림에서도 동일한 실행 환경을 전달합니다. */
export function getClientHeaders(): Record<string, string> {
  const version = getAppVersion();
  return {
    'X-Client-Platform': clientPlatform,
    ...(version ? { 'X-App-Version': version } : {}),
  };
}

/** Sets the running platform's release version before its first API request. */
export function setAppVersion(version: string): void {
  globalAppVersion = version.trim();
}

/** Returns the configured release version for native upload and streaming transports. */
export function getAppVersion(): string {
  return clientPlatform === 'web' ? '' : globalAppVersion;
}

/** Registers platform update guidance; null removes the handler on teardown. */
export function setVersionMismatchHandler(
  handler: ((error: AppVersionMismatchError) => void | Promise<void>) | null,
): void {
  globalVersionMismatchHandler = handler;
}

function injectClientHeaders(request: Request, skipVersion = false): void {
  request.headers.set('X-Client-Platform', clientPlatform);
  if (clientPlatform === 'web' || skipVersion) {
    request.headers.delete('X-App-Version');
  } else if (globalAppVersion && !request.headers.has('X-App-Version')) {
    request.headers.set('X-App-Version', globalAppVersion);
  }
}

async function checkAppVersion(response: Response): Promise<void> {
  if (response.status !== 426) return;
  const result: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  await assertCompatibleAppVersion(response.status, result);
}

/**
 * Applies the same HTTP 426 contract to transports that cannot use ky (native uploads/SSE).
 * @param status HTTP response status, independent of a JSON envelope's status field.
 * @param result Parsed error body, or null when the server did not send JSON.
 * @throws AppVersionMismatchError after notifying the platform update handler on HTTP 426.
 */
export async function assertCompatibleAppVersion(
  status: number,
  result?: unknown,
): Promise<void> {
  if (status !== 426) return;
  const message =
    result &&
    typeof result === 'object' &&
    'message' in result &&
    typeof result.message === 'string' &&
    result.message.trim()
      ? result.message
      : undefined;
  const error = new AppVersionMismatchError(message);
  try {
    await globalVersionMismatchHandler?.(error);
  } catch (handlerError) {
    logger.error('[HttpClient] Update notice handler failed:', handlerError);
  }
  throw error;
}

type Tokens = RefreshTokenResponse['data'];
const pendingRefreshes = new Map<string, Promise<Tokens>>();

/**
 * Configure global token getter callback.
 * @param getter Function returning stored access and refresh tokens.
 */
export function setTokenGetter(getter: TokenGetter): void {
  globalTokenGetter = getter;
}

/**
 * Configure global token setter callback.
 * @param setter Function updating stored access and refresh tokens.
 */
export function setTokenSetter(setter: TokenSetter): void {
  globalTokenSetter = setter;
}

/**
 * Configure global 401 unauthorized error callback handler.
 * @param handler Function executing session cleanup and redirect to login.
 */
export function setUnauthorizedHandler(handler: UnauthorizedHandler): void {
  globalUnauthorizedHandler = handler;
}

/**
 * Configure default Accept-Language header value for API requests.
 * @param language BCP 47 language code (defaults to 'ko').
 */
export function setAcceptLanguage(language: string): void {
  globalAcceptLanguage = language || 'ko';
}

/**
 * Retrieve current default Accept-Language header value.
 * @returns Current BCP 47 language code.
 */
export function getAcceptLanguage(): string {
  return globalAcceptLanguage;
}

/**
 * Execute POST /api/auth/refresh API request to renew access token using refresh token (API-AUTH-3).
 *
 * @param apiUrl Base backend URL
 * @param refreshToken Stored JWT refresh token
 * @returns Promise resolving to RefreshTokenResponse
 */
export async function refreshTokenApi(
  apiUrl: string,
  refreshToken: string,
): Promise<RefreshTokenResponse> {
  const normalizedApiUrl = apiUrl.replace(/\/$/, '');
  const targetUrl = `${normalizedApiUrl}/api/auth/refresh`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${refreshToken}`,
    'Content-Type': 'application/json',
    'Accept-Language': globalAcceptLanguage,
    ...getClientHeaders(),
  };

  const response = await ky.post(targetUrl, {
    headers,
    json: { refreshToken },
    throwHttpErrors: false,
  });

  await checkAppVersion(response);

  const result = (await response
    .json()
    .catch(() => null)) as RefreshTokenResponse | null;

  if (!response.ok || result?.status !== 200) {
    throw new ApiError(
      response.ok ? result?.status || 502 : response.status,
      result?.message || '토큰을 갱신하지 못했습니다.',
    );
  }
  if (!result.data?.accessToken || !result.data.refreshToken) {
    throw new ApiError(502, '갱신한 인증 정보를 확인할 수 없습니다.');
  }
  return result;
}

/** 로그아웃 또는 계정 전환 중 끝난 갱신은 현재 세션을 변경하지 않습니다. */
async function verifySession(refreshToken: string) {
  if (
    globalTokenGetter &&
    (await globalTokenGetter()).refreshToken !== refreshToken
  ) {
    throw new DOMException('로그인 세션이 변경되었습니다.', 'AbortError');
  }
}

/**
 * 앱 복원과 인증 만료 처리가 겹쳐도 같은 세션의 토큰 쌍을 한 번만 교체합니다.
 * @param apiUrl 여로 API 주소
 * @param refreshToken 갱신을 시작한 세션의 토큰
 * @returns 저장 처리를 마친 새 토큰 쌍
 * @throws 세션이 변경되면 AbortError, 인증이 거절되면 ApiError
 */
export function refreshSession(
  apiUrl: string,
  refreshToken: string,
): Promise<Tokens> {
  const existing = pendingRefreshes.get(refreshToken);
  if (existing) return existing;
  const pending = refreshTokenApi(apiUrl, refreshToken)
    .then(async ({ data }) => {
      await verifySession(refreshToken);
      await globalTokenSetter?.(data.accessToken, data.refreshToken);
      return data;
    })
    .finally(() => pendingRefreshes.delete(refreshToken));
  pendingRefreshes.set(refreshToken, pending);
  return pending;
}

/** API-USER-3은 로그인 필수인 읽기 전용 요청이다. 검증할 때는 언어 설정을 변경하지 않는다. */
export const SESSION_CHECK_PATH = '/api/users/me/language';

/** @returns API-AUTH-3에서 갱신 없이 종료할 수 있는 401인지 여부. 구버전 응답은 일반 갱신 경로로 보낸다. */
export async function isTerminalSessionError(
  response: Response,
): Promise<boolean> {
  if (response.status !== 401) return false;
  try {
    const body = await response.clone().json();
    const code = body?.data?.code;
    return (
      code === 'SESSION_REVOKED' ||
      code === 'ACCOUNT_WITHDRAWN' ||
      code === 'INVALID_REFRESH_TOKEN'
    );
  } catch {
    return false;
  }
}

/**
 * Creates an HTTP client (ky instance) configured with Accept-Language header, 401 interceptor, and Silent Refresh logic.
 *
 * @param baseUrl Base API URL
 * @param customOptions Additional ky configuration options
 * @returns KyInstance
 */
export function createHttpClient(
  baseUrl?: string,
  customOptions?: Options,
): KyInstance {
  const options: Options = {
    throwHttpErrors: false,
    ...customOptions,
    hooks: {
      beforeRequest: [
        async ({ request }) => {
          injectClientHeaders(request);
          if (!request.headers.has('Accept-Language') && globalAcceptLanguage) {
            request.headers.set('Accept-Language', globalAcceptLanguage);
          }
          if (!request.headers.has('Authorization') && globalTokenGetter) {
            try {
              const tokens = await globalTokenGetter();
              if (tokens.accessToken) {
                request.headers.set(
                  'Authorization',
                  `Bearer ${tokens.accessToken}`,
                );
              }
            } catch (err) {
              logger.error('[HttpClient] Error getting access token:', err);
            }
          }
        },
        ...(customOptions?.hooks?.beforeRequest ?? []),
      ],
      afterResponse: [
        async ({ request, response, options: requestOptions }) => {
          await checkAppVersion(response);
          if (
            response.status === 401 &&
            !request.url.includes('/api/auth/refresh')
          ) {
            const ended = await isTerminalSessionError(response);
            if (request.signal.aborted) return response;
            const current = await globalTokenGetter?.();
            const currentRefreshToken = current?.refreshToken;
            if (
              current?.accessToken &&
              request.headers.get('Authorization') !==
                'Bearer ' + current.accessToken
            ) {
              throw new DOMException(
                '로그인 세션이 변경되었습니다.',
                'AbortError',
              );
            }
            let expectedRefreshToken = currentRefreshToken;
            try {
              if (currentRefreshToken && !ended) {
                const targetApiUrl =
                  (baseUrl && baseUrl.replace(/\/$/, '')) ||
                  new URL(request.url).origin;
                const newTokens = await refreshSession(
                  targetApiUrl,
                  currentRefreshToken,
                );

                expectedRefreshToken = newTokens.refreshToken;
                // Retry original request with new access token
                const newHeaders: Record<string, string> = {};
                request.headers.forEach((value, key) => {
                  newHeaders[key.toLowerCase()] = value;
                });
                newHeaders.authorization = `Bearer ${newTokens.accessToken}`;
                const retriedResponse = await ky(request.url, {
                  method: request.method,
                  headers: newHeaders,
                  body: requestOptions.body ?? null,
                  signal: request.signal,
                  credentials: request.credentials,
                  timeout: customOptions?.timeout ?? 10000,
                  retry: 0,
                  throwHttpErrors: false,
                });
                await checkAppVersion(retriedResponse);
                if (retriedResponse.status !== 401) return retriedResponse;
              }
            } catch (refreshError) {
              // 네트워크 오류와 서버 장애는 세션 만료의 근거가 아닙니다.
              if (
                !(refreshError instanceof ApiError) ||
                refreshError.status !== 401 ||
                request.signal.aborted
              ) {
                throw refreshError;
              }
            }
            if (expectedRefreshToken) await verifySession(expectedRefreshToken);
            // 인증이 거절된 세션만 정리합니다.
            if (globalUnauthorizedHandler) {
              try {
                await globalUnauthorizedHandler();
              } catch (e) {
                logger.error(
                  '[HttpClient] Error executing unauthorized handler:',
                  e,
                );
              }
            }
          }

          return response;
        },
        ...(customOptions?.hooks?.afterResponse ?? []),
      ],
    },
  };

  if (baseUrl) {
    options.prefix = baseUrl.replace(/\/$/, '');
  }

  return ky.create(options);
}

/**
 * Creates an HTTP client (ky instance) for public endpoints that do not require Authorization header.
 *
 * @param baseUrl Base API URL
 * @param options Additional ky configuration. skipAppVersionCheck omits the version header and update handling.
 * @returns KyInstance
 */
export function createPublicHttpClient(
  baseUrl?: string,
  {
    skipAppVersionCheck = false,
    ...customOptions
  }: Options & {
    skipAppVersionCheck?: boolean;
  } = {},
): KyInstance {
  const options: Options = {
    throwHttpErrors: false,
    ...customOptions,
    hooks: {
      ...customOptions.hooks,
      beforeRequest: [
        ({ request }) => {
          injectClientHeaders(request, skipAppVersionCheck);
          if (!request.headers.has('Accept-Language') && globalAcceptLanguage) {
            request.headers.set('Accept-Language', globalAcceptLanguage);
          }
        },
        ...(customOptions.hooks?.beforeRequest ?? []),
      ],
      afterResponse: [
        async ({ response }) => {
          if (!skipAppVersionCheck) await checkAppVersion(response);
        },
        ...(customOptions.hooks?.afterResponse ?? []),
      ],
    },
  };

  if (baseUrl) {
    options.prefix = baseUrl.replace(/\/$/, '');
  }

  return ky.create(options);
}

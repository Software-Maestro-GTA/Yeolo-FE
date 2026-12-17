/**
 * @file authService.ts
 * @description Native sign-in, local session storage and deduplicated session expiry notifications.
 */
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import * as AppleAuthentication from 'expo-apple-authentication';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createHttpClient, logger, SESSION_CHECK_PATH } from '@yeolo/common';
import { APP_CONFIG, UI_STRINGS } from '../constants';

/** 인증 거절과 토큰 갱신은 공통 인터셉터가 처리한다. 일시적 장애에는 현재 세션을 유지한다. */
export async function checkStoredSession(signal?: AbortSignal): Promise<void> {
  const client = createHttpClient(
    process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL,
    { retry: 0 },
  );
  try {
    await client.get(SESSION_CHECK_PATH.slice(1), {
      signal,
      cache: 'no-store',
    });
  } catch (error) {
    if (
      !signal?.aborted &&
      !(error instanceof Error && error.name === 'AbortError')
    )
      logger.warn('[AuthService] 세션 확인을 완료하지 못했습니다.');
  }
}

/**
 * Configure the native Google Sign-in SDK.
 * @param webClientId - The OAuth client ID configured in the Google Developer Console for web/backend communication.
 * @param iosClientId - The OAuth client ID configured specifically for iOS client bundling.
 */
export const initializeGoogleSignin = (
  webClientId?: string,
  iosClientId?: string,
): void => {
  logger.info(
    '[AuthService] Initializing GoogleSignin with webClientId:',
    webClientId,
  );
  try {
    if (!webClientId) {
      logger.warn(
        '[AuthService] webClientId가 설정되지 않아 GoogleSignin 구성을 건너뜁니다.',
      );
      return;
    }
    GoogleSignin.configure({
      webClientId,
      iosClientId,
      offlineAccess: true,
    });
  } catch (error) {
    logger.error('[AuthService] GoogleSignin initialize error:', error);
  }
};

/**
 * Execute native Google login and extract the authorization code.
 * Cleans up any residual session prior to login to guarantee a fresh authorization code.
 * @returns Promise<string> representing the Google server auth code.
 * @throws An error with code SIGN_IN_CANCELLED when the user dismisses native login,
 * or the original authentication error when sign-in fails.
 */
export const signInWithGoogle = async (): Promise<string> => {
  await GoogleSignin.hasPlayServices();

  try {
    await GoogleSignin.signOut();
  } catch (error) {
    logger.debug(
      '[AuthService] No prior Google session to clear before signIn:',
      error,
    );
  }

  try {
    const response = await GoogleSignin.signIn();
    if (response.type === 'cancelled') {
      throw Object.assign(new Error('Google sign-in cancelled'), {
        code: 'SIGN_IN_CANCELLED',
      });
    }
    const code = response.data?.serverAuthCode;

    if (!code) {
      throw new Error(UI_STRINGS.AUTH.MISSING_AUTH_CODE_ERROR);
    }

    return code;
  } catch (error) {
    try {
      await GoogleSignin.signOut();
    } catch (_) {
      // Ignore cleanup error on failed sign in
    }
    throw error;
  }
};

/**
 * Check if Apple authentication is available on the current device.
 */
export const isAppleAuthAvailable = async (): Promise<boolean> => {
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch (error) {
    logger.warn('[AuthService] isAvailableAsync check failed:', error);
    return false;
  }
};

/**
 * Execute native Apple login and extract authorization code & identity token.
 * @returns Promise<{ code: string; idToken: string | null }> representing authorization credentials.
 */
export const signInWithApple = async (): Promise<{
  code: string;
  idToken: string | null;
}> => {
  logger.info('[AuthService] Executing signInWithApple...');
  const isAvailable = await isAppleAuthAvailable();
  if (!isAvailable) {
    throw new Error('Apple 로그인을 이용할 수 없는 환경 또는 빌드입니다.');
  }

  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
  });

  const code = credential.authorizationCode;
  const idToken = credential.identityToken;

  if (!code) {
    throw new Error(UI_STRINGS.AUTH.MISSING_APPLE_CODE_ERROR);
  }

  return { code, idToken };
};

/**
 * Terminate native Google session on logout.
 */
export const signOutGoogle = async (): Promise<void> => {
  try {
    await GoogleSignin.signOut();
  } catch (error) {
    logger.warn('[AuthService] Google signout warning:', error);
  }
};

export const SESSION_STORAGE_KEYS = [
  'accessToken',
  'refreshToken',
  'user',
  'recentCourseId',
  'hasCompletedOnboarding',
];

/** Removes only data belonging to the signed-in session. */
export const clearLocalSession = (): Promise<void> =>
  AsyncStorage.multiRemove(SESSION_STORAGE_KEYS);

type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

/**
 * Register a listener to be called when 401 Unauthorized occurs.
 */
export const onUnauthorized = (
  listener: UnauthorizedListener,
): (() => void) => {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
};

let pendingExpiry: Promise<void> | undefined;

/** Coalesces simultaneous 401s from the HTTP client and the React Query fallback. */
export const notifyUnauthorized = (): Promise<void> => {
  pendingExpiry ??= expireSession().finally(() => {
    pendingExpiry = undefined;
  });
  return pendingExpiry;
};

async function expireSession(): Promise<void> {
  // The HTTP client may have completed cleanup before React Query sees the same error.
  const stored = await AsyncStorage.multiGet([
    'accessToken',
    'refreshToken',
    'user',
  ]);
  if (!stored.some(([, value]) => value)) return;
  logger.warn(
    '[AuthService] 401 Unauthorized detected! Clearing local session and redirecting to login...',
  );
  await clearLocalSession();
  unauthorizedListeners.forEach((listener) => {
    try {
      listener();
    } catch (e) {
      logger.error('[AuthService] Error executing 401 listener:', e);
    }
  });
}

/**
 * @file AuthContext.tsx
 * @description Session restoration, scoped logout, expiry, private query cleanup and GA4 auth milestones.
 */
import React, {
  createContext,
  useState,
  ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import { Alert, AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutationState, useQueryClient } from '@tanstack/react-query';
import {
  type User,
  type UpdateUserProfilePayload,
  ApiError,
  analyticsService,
  logger,
  setTokenGetter,
  setTokenSetter,
  setUnauthorizedHandler,
  refreshSession,
} from '@yeolo/common';
import {
  initializeGoogleSignin,
  signOutGoogle,
  onUnauthorized,
  notifyUnauthorized,
  checkStoredSession,
  clearLocalSession,
  SESSION_STORAGE_KEYS,
} from '../services/authService';
import { APP_CONFIG, UI_STRINGS } from '../constants';
import {
  registerCoursePushDevice,
  revokeCoursePushDevice,
} from '../services/courseCompletionPush';
import { appAnalyticsTracker } from '../analytics/firebaseTracker';

import {
  useGoogleLoginMutation,
  useAppleLoginMutation,
  useLogoutMutation,
  type LogoutScope,
} from '../hooks/queries/useAuthMutations';

type OnboardingMethod = 'photo' | 'mbti';

export interface AuthContextType {
  isAuthenticated: boolean;
  user: User | null;
  isLoading: boolean;
  recentCourseId?: string | null;
  hasCompletedOnboarding?: boolean | null;
  setRecentCourseId?: React.Dispatch<React.SetStateAction<string | null>>;
  setHasCompletedOnboarding?: (
    completed: boolean,
    method?: OnboardingMethod,
  ) => Promise<void>;
  loginWithGoogle: (code: string) => Promise<{
    user: User;
    isNewUser: boolean;
    doOnboarding: boolean;
    recentCourseId?: string | null;
  }>;
  loginWithApple: (payload: {
    code: string;
    idToken?: string | null;
  }) => Promise<{
    user: User;
    isNewUser: boolean;
    doOnboarding: boolean;
    recentCourseId?: string | null;
  }>;
  /** Defaults to this device. All-device logout requires server confirmation. */
  logout: (scope?: LogoutScope) => Promise<void>;
  resetAuthState?: () => Promise<void>;
  updateUser?: (updatedFields: Partial<User>, expectedUserId?: string) => void;
}

// These endpoints return the same public data regardless of the signed-in user.
const PUBLIC_QUERY_KEYS = new Set([
  'destination-countries',
  'destination-cities',
  'destination-search',
  'shareLinkDetail',
]);

const PROFILE_UPDATE_MUTATION_KEY = ['update-user-profile'] as const;

/** Scopes a pending profile save to the account that submitted it. */
export const getProfileUpdateMutationKey = (userId?: string) => [
  ...PROFILE_UPDATE_MUTATION_KEY,
  userId,
];

export const AuthContext = createContext<AuthContextType | undefined>(
  undefined,
);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const queryClient = useQueryClient();
  const clearPrivateQueries = useCallback(() => {
    // Removing a query also cancels its retryer, so an old in-flight result
    // cannot repopulate the cache after another account signs in.
    queryClient.removeQueries({
      predicate: (query) => !PUBLIC_QUERY_KEYS.has(String(query.queryKey[0])),
    });
  }, [queryClient]);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isRestoring, setIsRestoring] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [recentCourseId, setRecentCourseId] = useState<string | null>(null);
  const [hasCompletedOnboarding, setHasCompletedOnboardingState] = useState<
    boolean | null
  >(null);
  const onboardingStatus = useRef<boolean | null>(null);
  const sessionRevision = useRef(0);
  const analyticsUserId = useRef<string | null | undefined>(undefined);
  const pendingTutorialCompletion = useRef<{
    userId: string;
    method: OnboardingMethod | undefined;
  } | null>(null);

  const { mutateAsync: googleLogin, isPending: googleLoginPending } =
    useGoogleLoginMutation();
  const { mutateAsync: appleLogin, isPending: appleLoginPending } =
    useAppleLoginMutation();
  const { mutateAsync: logoutUser, isPending: logoutPending } =
    useLogoutMutation();

  const syncAnalyticsUserId = useCallback((id?: string | null) => {
    const normalizedId = id == null ? null : String(id);
    if (analyticsUserId.current === normalizedId) return;
    analyticsUserId.current = normalizedId;
    pendingTutorialCompletion.current = null;
    void analyticsService.setUserId(normalizedId);
  }, []);

  useLayoutEffect(() => {
    syncAnalyticsUserId(user?.userId);
  }, [syncAnalyticsUserId, user?.userId]);

  const pushUserId = isAuthenticated ? user?.userId : undefined;
  useEffect(() => {
    if (pushUserId) return registerCoursePushDevice(pushUserId);
  }, [pushUserId]);

  const setOnboardingStatus = useCallback((status: boolean | null) => {
    onboardingStatus.current = status;
    if (status !== true) pendingTutorialCompletion.current = null;
    setHasCompletedOnboardingState(status);
  }, []);

  const endLocalSession = useCallback(() => {
    sessionRevision.current++;
    revokeCoursePushDevice();
    clearPrivateQueries();
    setIsAuthenticated(false);
    setUser(null);
    setRecentCourseId(null);
    setOnboardingStatus(null);
  }, [clearPrivateQueries, setOnboardingStatus]);

  const setHasCompletedOnboarding = useCallback(
    async (completed: boolean, method?: OnboardingMethod) => {
      const userId = analyticsUserId.current;
      if (completed && onboardingStatus.current === false && userId) {
        pendingTutorialCompletion.current = { userId, method };
      }
      const completion = completed ? pendingTutorialCompletion.current : null;
      setOnboardingStatus(completed);
      await AsyncStorage.setItem(
        'hasCompletedOnboarding',
        completed ? 'true' : 'false',
      );
      if (
        completion &&
        pendingTutorialCompletion.current === completion &&
        analyticsUserId.current === completion.userId
      ) {
        // Preserve the pending milestone on a failed write. The first
        // successful write consumes it, even when the user retries.
        pendingTutorialCompletion.current = null;
        void appAnalyticsTracker.logEvent(
          'tutorial_complete',
          completion.method ? { method: completion.method } : undefined,
        );
      }
    },
    [setOnboardingStatus],
  );

  useEffect(() => {
    clearPrivateQueries();
    setTokenGetter(async () => {
      const { accessToken, refreshToken } = Object.fromEntries(
        await AsyncStorage.multiGet(['accessToken', 'refreshToken']),
      );
      return { accessToken, refreshToken };
    });

    setTokenSetter(async (newAccessToken, newRefreshToken) => {
      await AsyncStorage.multiSet([
        ['accessToken', newAccessToken],
        ['refreshToken', newRefreshToken],
      ]);
    });

    setUnauthorizedHandler(notifyUnauthorized);

    const unsubscribe = onUnauthorized(() => {
      endLocalSession();
      void signOutGoogle();
      Alert.alert(UI_STRINGS.AUTH.SESSION_EXPIRED, UI_STRINGS.AUTH.LOGIN_AGAIN);
    });

    const webClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
    const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    initializeGoogleSignin(webClientId, iosClientId);

    const restoreSession = async () => {
      const revision = sessionRevision.current;
      logger.info('[AuthContext] Restoring and validating session...');
      const apiUrl =
        process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;
      try {
        const {
          accessToken: token,
          refreshToken,
          user: savedUser,
          recentCourseId: savedRecentCourseId,
          hasCompletedOnboarding: savedOnboarding,
        } = Object.fromEntries(
          await AsyncStorage.multiGet(SESSION_STORAGE_KEYS),
        );
        if (revision !== sessionRevision.current) return;

        if (savedRecentCourseId) {
          setRecentCourseId(savedRecentCourseId);
        }

        if (savedOnboarding !== null) {
          setOnboardingStatus(savedOnboarding === 'true');
        }

        if (token && refreshToken) {
          try {
            await refreshSession(apiUrl, refreshToken);
            if (revision !== sessionRevision.current) return;
            setIsAuthenticated(true);
            if (savedUser) {
              setUser(JSON.parse(savedUser));
            }
            logger.info(
              '[AuthContext] Session refreshed and validated successfully on startup',
            );
          } catch (refreshErr) {
            if (
              revision !== sessionRevision.current ||
              (refreshErr instanceof Error && refreshErr.name === 'AbortError')
            )
              return;
            const status =
              refreshErr instanceof ApiError ? refreshErr.status : null;
            if (status === 401) {
              logger.warn(
                '[AuthContext] Refresh token expired or invalid on startup. Resetting local session:',
                refreshErr,
              );
              await notifyUnauthorized();
            } else {
              logger.warn(
                `[AuthContext] Refresh API returned status ${status || 'network error'}, falling back to existing token session:`,
                refreshErr instanceof Error ? refreshErr.message : refreshErr,
              );
              setIsAuthenticated(true);
              if (savedUser) {
                setUser(JSON.parse(savedUser));
              }
            }
          }
        } else if (token) {
          await checkStoredSession();
          if (revision !== sessionRevision.current) return;
          setIsAuthenticated(true);
          if (savedUser) {
            setUser(JSON.parse(savedUser));
          }
          logger.info('[AuthContext] Session restored with existing token');
        } else {
          setIsAuthenticated(false);
          setUser(null);
          setRecentCourseId(null);
          setOnboardingStatus(null);
        }
      } catch (error) {
        logger.error('[AuthContext] 세션 복원 실패:', error);
        setIsAuthenticated(false);
        setUser(null);
        setRecentCourseId(null);
        setOnboardingStatus(null);
      } finally {
        setIsRestoring(false);
      }
    };

    restoreSession();

    return () => {
      unsubscribe();
    };
  }, [clearPrivateQueries, endLocalSession, setOnboardingStatus]);

  useEffect(() => {
    if (!isAuthenticated || isRestoring) return;
    let backgrounded = AppState.currentState === 'background';
    let checking = false;
    const controller = new AbortController();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') backgrounded = true;
      // iOS는 백그라운드 복귀 중 inactive를 거칠 수 있다.
      if (state !== 'active' || !backgrounded) return;
      backgrounded = false;
      if (checking) return;
      checking = true;
      void checkStoredSession(controller.signal).finally(() => {
        checking = false;
      });
    });
    return () => {
      subscription.remove();
      controller.abort();
    };
  }, [isAuthenticated, isRestoring, user?.userId]);

  const loginWithGoogle = useCallback(
    async (
      code: string,
    ): Promise<{
      user: User;
      isNewUser: boolean;
      doOnboarding: boolean;
      recentCourseId?: string | null;
    }> => {
      logger.info('[AuthContext] Executing loginWithGoogle...');
      clearPrivateQueries();
      try {
        const result = await googleLogin(code);
        sessionRevision.current++;
        clearPrivateQueries();
        syncAnalyticsUserId(result.user.userId);
        void appAnalyticsTracker.logEvent('login', { method: 'google' });
        setUser(result.user);
        setRecentCourseId(result.recentCourseId || null);
        setOnboardingStatus(!result.doOnboarding);
        setIsAuthenticated(true);
        logger.info('[AuthContext] Google login successful');
        return result;
      } catch (error) {
        clearPrivateQueries();
        logger.error('[AuthContext] Login flow API error:', error);
        await signOutGoogle();
        await clearLocalSession();
        setIsAuthenticated(false);
        setUser(null);
        setRecentCourseId(null);
        setOnboardingStatus(null);
        throw error;
      }
    },
    [
      googleLogin,
      clearPrivateQueries,
      setOnboardingStatus,
      syncAnalyticsUserId,
    ],
  );

  const loginWithApple = useCallback(
    async (payload: {
      code: string;
      idToken?: string | null;
    }): Promise<{
      user: User;
      isNewUser: boolean;
      doOnboarding: boolean;
      recentCourseId?: string | null;
    }> => {
      logger.info('[AuthContext] Executing loginWithApple...');
      clearPrivateQueries();
      try {
        const result = await appleLogin(payload);
        sessionRevision.current++;
        clearPrivateQueries();
        syncAnalyticsUserId(result.user.userId);
        void appAnalyticsTracker.logEvent('login', { method: 'apple' });
        setUser(result.user);
        setRecentCourseId(result.recentCourseId || null);
        setOnboardingStatus(!result.doOnboarding);
        setIsAuthenticated(true);
        logger.info('[AuthContext] Apple login successful');
        return result;
      } catch (error) {
        clearPrivateQueries();
        logger.error('[AuthContext] Apple login flow API error:', error);
        await clearLocalSession();
        setIsAuthenticated(false);
        setUser(null);
        setRecentCourseId(null);
        setOnboardingStatus(null);
        throw error;
      }
    },
    [appleLogin, clearPrivateQueries, setOnboardingStatus, syncAnalyticsUserId],
  );

  const resetAuthState = useCallback(async () => {
    try {
      await clearLocalSession();
    } finally {
      endLocalSession();
      await signOutGoogle();
    }
  }, [endLocalSession]);

  const logout = useCallback(
    async (scope: LogoutScope = 'current') => {
      const revision = sessionRevision.current;
      try {
        await logoutUser(scope);
      } catch (error) {
        // The HTTP interceptor normally handles 401. Missing credentials fail before HTTP.
        if (error instanceof ApiError && error.status === 401) {
          if (revision === sessionRevision.current) await notifyUnauthorized();
          throw error;
        }
        if (
          scope === 'all' ||
          (error instanceof Error && error.name === 'AbortError') ||
          (error instanceof ApiError && error.status === 426)
        ) {
          throw error;
        }
        // Keep this device's offline sign-out available even when the server cannot be reached.
        logger.warn(
          '[AuthContext] Logging out locally after a failed session revocation',
        );
      }
      // An old response must not clear a login completed while the request was pending.
      if (revision !== sessionRevision.current) {
        throw new DOMException('Session changed', 'AbortError');
      }
      await resetAuthState();
    },
    [logoutUser, resetAuthState],
  );

  const updateUser = useCallback(
    (updatedFields: Partial<User>, expectedUserId?: string) => {
      setUser((currentUser) =>
        currentUser &&
        (!expectedUserId || expectedUserId === currentUser.userId)
          ? { ...currentUser, ...updatedFields }
          : currentUser,
      );
    },
    [],
  );

  const pendingPhotos = useMutationState({
    filters: { mutationKey: PROFILE_UPDATE_MUTATION_KEY, status: 'pending' },
    select: (mutation) => ({
      userId: mutation.options.mutationKey?.[1],
      image: (mutation.state.variables as UpdateUserProfilePayload | undefined)
        ?.profileImage,
    }),
  });
  const pendingPhoto = pendingPhotos
    .filter(
      (photo) =>
        photo.userId === user?.userId &&
        typeof photo.image === 'string' &&
        photo.image,
    )
    .at(-1)?.image;
  const displayedUser = useMemo(
    () =>
      user && typeof pendingPhoto === 'string'
        ? { ...user, profileImageUrl: pendingPhoto }
        : user,
    [user, pendingPhoto],
  );

  const isLoading =
    isRestoring || googleLoginPending || appleLoginPending || logoutPending;

  const contextValue = useMemo<AuthContextType>(
    () => ({
      isAuthenticated,
      user: displayedUser,
      isLoading,
      recentCourseId,
      hasCompletedOnboarding,
      setRecentCourseId,
      setHasCompletedOnboarding,
      loginWithGoogle,
      loginWithApple,
      logout,
      resetAuthState,
      updateUser,
    }),
    [
      isAuthenticated,
      displayedUser,
      isLoading,
      recentCourseId,
      hasCompletedOnboarding,
      setHasCompletedOnboarding,
      loginWithGoogle,
      loginWithApple,
      logout,
      resetAuthState,
      updateUser,
    ],
  );

  return (
    <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>
  );
};

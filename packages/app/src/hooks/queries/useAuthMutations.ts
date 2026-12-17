/**
 * @file useAuthMutations.ts
 * @description Auth, current-session and all-device logout, withdrawal and preference mutations.
 */
import { useMutation, UseMutationOptions } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  loginWithGoogleApi,
  loginWithAppleApi,
  ApiError,
  logoutApi,
  logoutAllApi,
  withdrawApi,
  updatePreferencesApi,
  savePhotoConsentApi,
  logger,
  type User,
  type LogoutResponse,
  type WithdrawResponse,
  type UpdatePreferencesPayload,
  type UpdatePreferencesResponse,
  type SavePhotoConsentPayload,
  type SavePhotoConsentResponse,
} from '@yeolo/common';
import { APP_CONFIG, UI_STRINGS } from '../../constants';

export interface LoginMutationResult {
  user: User;
  isNewUser: boolean;
  doOnboarding: boolean;
  recentCourseId?: string | null;
}

export interface UseGoogleLoginMutationOptions {
  options?: UseMutationOptions<LoginMutationResult, Error, string>;
}

export function useGoogleLoginMutation({
  options,
}: UseGoogleLoginMutationOptions = {}) {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;
  const redirectUri = process.env.EXPO_PUBLIC_REDIRECT_URI || '';

  return useMutation<LoginMutationResult, Error, string>({
    mutationFn: async (code: string) => {
      const response = await loginWithGoogleApi(apiUrl, { code, redirectUri });
      const fetchedUser = response.data.user;
      const isNewUser = !fetchedUser.lastLoginAt;
      const doOnboarding = response.data.doOnboarding;
      const recentCourseId = response.data.recentCourseId || null;

      await AsyncStorage.setItem('accessToken', response.data.accessToken);
      await AsyncStorage.setItem('refreshToken', response.data.refreshToken);
      await AsyncStorage.setItem('user', JSON.stringify(fetchedUser));
      await AsyncStorage.setItem(
        'hasCompletedOnboarding',
        doOnboarding ? 'false' : 'true',
      );

      if (recentCourseId) {
        await AsyncStorage.setItem('recentCourseId', recentCourseId);
      } else {
        await AsyncStorage.removeItem('recentCourseId');
      }

      logger.info(
        '[AuthMutation] Google auth credentials and flags persisted to AsyncStorage',
      );
      return { user: fetchedUser, isNewUser, doOnboarding, recentCourseId };
    },
    ...options,
  });
}

export interface AppleAuthPayloadInput {
  code: string;
  idToken?: string | null;
}

export interface UseAppleLoginMutationOptions {
  options?: UseMutationOptions<
    LoginMutationResult,
    Error,
    AppleAuthPayloadInput
  >;
}

export function useAppleLoginMutation({
  options,
}: UseAppleLoginMutationOptions = {}) {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;
  const redirectUri = process.env.EXPO_PUBLIC_REDIRECT_URI || '';

  return useMutation<LoginMutationResult, Error, AppleAuthPayloadInput>({
    mutationFn: async ({ code, idToken }: AppleAuthPayloadInput) => {
      const response = await loginWithAppleApi(apiUrl, {
        code,
        redirectUri,
        idToken,
      });
      const fetchedUser = response.data.user;
      const isNewUser = !fetchedUser.lastLoginAt;
      const doOnboarding = response.data.doOnboarding;
      const recentCourseId = response.data.recentCourseId || null;

      await AsyncStorage.setItem('accessToken', response.data.accessToken);
      await AsyncStorage.setItem('refreshToken', response.data.refreshToken);
      await AsyncStorage.setItem('user', JSON.stringify(fetchedUser));
      await AsyncStorage.setItem(
        'hasCompletedOnboarding',
        doOnboarding ? 'false' : 'true',
      );

      if (recentCourseId) {
        await AsyncStorage.setItem('recentCourseId', recentCourseId);
      } else {
        await AsyncStorage.removeItem('recentCourseId');
      }

      logger.info(
        '[AuthMutation] Apple auth credentials and flags persisted to AsyncStorage',
      );
      return { user: fetchedUser, isNewUser, doOnboarding, recentCourseId };
    },
    ...options,
  });
}

export type LogoutScope = 'current' | 'all';

export interface UseLogoutMutationOptions {
  options?: UseMutationOptions<LogoutResponse, Error, LogoutScope>;
}

/**
 * @param options TanStack mutation callbacks for the requested logout scope.
 * @returns A mutation sending just the session's access token (API-AUTH-4/5).
 * @throws ApiError if authentication is missing or the server rejects logout.
 */
export function useLogoutMutation({ options }: UseLogoutMutationOptions = {}) {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;

  return useMutation<LogoutResponse, Error, LogoutScope>({
    networkMode: 'always',
    retry: false,
    mutationFn: async (scope) => {
      const token = await AsyncStorage.getItem('accessToken');
      if (!token) throw new ApiError(401, UI_STRINGS.AUTH.SESSION_EXPIRED);
      return scope === 'all'
        ? logoutAllApi(apiUrl, token)
        : logoutApi(apiUrl, token);
    },
    ...options,
  });
}

export interface UseWithdrawMutationOptions {
  options?: UseMutationOptions<WithdrawResponse, Error, string | void>;
}

export function useWithdrawMutation({
  options,
}: UseWithdrawMutationOptions = {}) {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;

  return useMutation<WithdrawResponse, Error, string | void>({
    mutationFn: async (reason) => {
      const token = await AsyncStorage.getItem('accessToken');
      return await withdrawApi(apiUrl, token || undefined, {
        reason:
          (typeof reason === 'string' && reason) ||
          UI_STRINGS.PROFILE.WITHDRAW_REASON_DEFAULT,
      });
    },
    ...options,
  });
}

export interface UseUpdatePreferencesMutationOptions {
  options?: UseMutationOptions<
    UpdatePreferencesResponse,
    Error,
    UpdatePreferencesPayload
  >;
}

export function useUpdatePreferencesMutation({
  options,
}: UseUpdatePreferencesMutationOptions = {}) {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;

  return useMutation<
    UpdatePreferencesResponse,
    Error,
    UpdatePreferencesPayload
  >({
    mutationFn: async (payload: UpdatePreferencesPayload) => {
      const token = await AsyncStorage.getItem('accessToken');
      return await updatePreferencesApi(apiUrl, token || undefined, payload);
    },
    ...options,
  });
}

export interface UseSavePhotoConsentMutationOptions {
  options?: UseMutationOptions<
    SavePhotoConsentResponse,
    Error,
    SavePhotoConsentPayload
  >;
}

export function useSavePhotoConsentMutation({
  options,
}: UseSavePhotoConsentMutationOptions = {}) {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;

  return useMutation<SavePhotoConsentResponse, Error, SavePhotoConsentPayload>({
    mutationFn: async (payload: SavePhotoConsentPayload) => {
      const token = await AsyncStorage.getItem('accessToken');
      return await savePhotoConsentApi(apiUrl, token || undefined, payload);
    },
    ...options,
  });
}

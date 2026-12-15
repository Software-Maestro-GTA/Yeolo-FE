/**
 * @file useUserProfileMutation.ts
 * @description Custom TanStack Query mutation for updating user profile details like displayName and profileImageUrl (API-USER-1).
 */
import { useContext } from 'react';
import { useMutation, UseMutationOptions } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  updateUserProfileApi,
  logger,
  type User,
  type UpdateUserProfilePayload,
  type UpdateUserProfileResponse,
} from '@yeolo/common';
import { APP_CONFIG, UI_STRINGS } from '../../constants';
import {
  AuthContext,
  getProfileUpdateMutationKey,
} from '../../context/AuthContext';

export interface UseUpdateUserProfileMutationOptions {
  options?: UseMutationOptions<
    UpdateUserProfileResponse,
    Error,
    UpdateUserProfilePayload
  >;
}

export function useUpdateUserProfileMutation({
  options,
}: UseUpdateUserProfileMutationOptions = {}) {
  const auth = useContext(AuthContext);
  const userId = auth?.user?.userId;
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;

  return useMutation<
    UpdateUserProfileResponse,
    Error,
    UpdateUserProfilePayload
  >({
    ...options,
    mutationKey: getProfileUpdateMutationKey(userId),
    scope: { id: `update-user-profile:${userId ?? ''}` },
    mutationFn:
      options?.mutationFn ??
      (async (payload) => {
        const session = Object.fromEntries(
          await AsyncStorage.multiGet(['user', 'accessToken']),
        );
        if (
          userId &&
          (!session.user || JSON.parse(session.user).userId !== userId)
        ) {
          throw new Error(UI_STRINGS.PROFILE_INPUT.UPDATE_FAILED_MESSAGE);
        }
        return updateUserProfileApi(
          apiUrl,
          session.accessToken || undefined,
          payload,
        );
      }),
    onSuccess: async (...args) => {
      const [response, payload] = args;
      const saved = response?.data?.user;
      if (saved && (!userId || saved.userId === userId)) {
        const profile = {
          displayName: saved.displayName || payload.displayName || null,
          profileImageUrl: saved.profileImageUrl,
        };
        if (userId) {
          auth?.updateUser?.(profile, userId);
          try {
            const stored = await AsyncStorage.getItem('user');
            const sessionUser = stored ? (JSON.parse(stored) as User) : null;
            if (sessionUser?.userId === userId) {
              await AsyncStorage.setItem(
                'user',
                JSON.stringify({ ...sessionUser, ...profile }),
              );
            }
          } catch (error) {
            logger.warn('Could not cache the saved profile', error);
          }
        } else {
          auth?.updateUser?.(profile);
        }
      }
      await options?.onSuccess?.(...args);
    },
  });
}

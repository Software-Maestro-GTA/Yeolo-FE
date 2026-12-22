/**
 * @file useCourseMutations.ts
 * @description Course mutations and GA4 outcomes for accepted generation requests, independent of screen lifecycle.
 */
import { useContext } from 'react';
import {
  useMutation,
  useQueryClient,
  UseMutationOptions,
} from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ApiError,
  CourseStreamError,
  JobStreamTerminalError,
  type CourseCreateRequest,
  type CourseSummary,
  useCourseStore,
  deleteCourseApi,
  logger,
} from '@yeolo/common';
import { APP_CONFIG, UI_STRINGS } from '../../constants';
import { COURSE_UI } from '../../constants/courseUiStrings';
import {
  COURSE_LIST_QUERY_KEY,
  getCourseDeleteMutationKey,
  getCourseListQueryKey,
} from './useCourseListQuery';
import { getCourseDetailQueryKey } from './useCourseDetailQuery';
import { AuthContext } from '../../context/AuthContext';
import { createBackgroundCourseStreamApi } from '../../services/courseBackgroundService';
import { appAnalyticsTracker } from '../../analytics/firebaseTracker';

function generationFailureReason(
  error: unknown,
  reconnecting: boolean,
): string {
  if (error instanceof CourseStreamError) return error.reason;
  if (!(error instanceof ApiError)) return 'client_error';

  switch (error.status) {
    case 400:
      return 'invalid_input';
    case 401:
    case 403:
      return 'auth_required';
    case 404:
      return reconnecting && !(error instanceof JobStreamTerminalError)
        ? 'job_expired'
        : 'taste_required';
    case 426:
      return 'unsupported_version';
    default:
      return error.status >= 500 ? 'server_error' : 'request_error';
  }
}

/** Runs after the store accepts the attempt and follows its terminal SSE outcome. */
const createTrackedCourseStream: typeof createBackgroundCourseStreamApi =
  async (apiUrl, accessToken, payload, callbacks) => {
    const track = appAnalyticsTracker.captureEventLogger();
    track('course_generation_start');

    let outcomeReported = false;
    let reconnecting = false;
    const reportCompletion = () => {
      if (outcomeReported) return;
      outcomeReported = true;
      track('course_generation_complete');
    };

    try {
      const courseId = await createBackgroundCourseStreamApi(
        apiUrl,
        accessToken,
        payload,
        {
          onProgress: callbacks?.onProgress,
          onReconnect: (job) => {
            reconnecting = true;
            // A different POST owns the adopted job's completion or failure.
            if (job === 'adopted' && !outcomeReported) {
              outcomeReported = true;
              track('course_generation_resumed');
            }
          },
          onComplete: (event) => {
            reportCompletion();
            callbacks?.onComplete?.(event);
          },
        },
      );
      reportCompletion();
      return courseId;
    } catch (error) {
      if (!outcomeReported) {
        track('course_generation_failed', {
          failure_reason: generationFailureReason(error, reconnecting),
        });
      }
      throw error;
    }
  };

export interface UseCourseCreateMutationOptions {
  options?: UseMutationOptions<string | null, Error, CourseCreateRequest>;
}

export function useCourseCreateMutation({
  options,
}: UseCourseCreateMutationOptions = {}) {
  const queryClient = useQueryClient();
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;

  return useMutation<string | null, Error, CourseCreateRequest>({
    mutationFn: async (data: CourseCreateRequest) => {
      try {
        const token = (await AsyncStorage.getItem('accessToken')) || '';
        return await useCourseStore
          .getState()
          .createCourse(apiUrl, data, token, createTrackedCourseStream);
      } catch (err: unknown) {
        logger.error('Failed to trigger createCourse store action:', err);
        useCourseStore
          .getState()
          .setError(UI_STRINGS.COURSE_GENERATING.BACKGROUND_START_ERROR);
        throw err;
      }
    },
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: COURSE_LIST_QUERY_KEY });
      options?.onSuccess?.(...args);
    },
    ...options,
  });
}

export interface UseCourseDeleteMutationOptions {
  options?: UseMutationOptions<void, Error, string>;
}

export function useCourseDeleteMutation({
  options,
}: UseCourseDeleteMutationOptions = {}) {
  const queryClient = useQueryClient();
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;

  const auth = useContext(AuthContext);
  const userId = auth?.user?.userId;
  const listKey = getCourseListQueryKey(userId);

  return useMutation<void, Error, string>({
    ...options,
    mutationKey: getCourseDeleteMutationKey(userId),
    // API-COURSE-4 returns 403 for a course the session cannot delete.
    meta: { ...options?.meta, preserveSessionOnForbidden: true },
    mutationFn: async (courseId: string) => {
      const session = Object.fromEntries(
        await AsyncStorage.multiGet(['user', 'accessToken']),
      );
      if (
        userId &&
        (!session.user || JSON.parse(session.user).userId !== userId)
      ) {
        throw new Error(COURSE_UI.DELETE_ERROR);
      }
      await deleteCourseApi(apiUrl, session.accessToken || '', courseId);
    },
    onSuccess: async (...args) => {
      const [, courseId] = args;
      // Stop a list fetch started before the successful deletion from restoring the card.
      await queryClient.cancelQueries({ queryKey: listKey, exact: true });
      queryClient.setQueryData<CourseSummary[]>(listKey, (courses) =>
        courses?.filter((course) => course.courseId !== courseId),
      );
      void queryClient.invalidateQueries({
        queryKey: listKey,
        exact: true,
        refetchType: 'none',
      });

      try {
        const session = Object.fromEntries(
          await AsyncStorage.multiGet(['user', 'recentCourseId']),
        );
        if (
          userId &&
          (!session.user || JSON.parse(session.user).userId !== userId)
        ) {
          return;
        }
        auth?.setRecentCourseId?.((current) =>
          current === courseId ? null : current,
        );
        if (session.recentCourseId === courseId) {
          await AsyncStorage.removeItem('recentCourseId');
        }
      } catch (error) {
        logger.warn(
          'Deleted course could not be removed from local recent history',
          error,
        );
      }
      queryClient.removeQueries({
        queryKey: getCourseDetailQueryKey(courseId),
        exact: true,
      });
      await options?.onSuccess?.(...args);
    },
  });
}

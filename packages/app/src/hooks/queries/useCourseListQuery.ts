/**
 * @file useCourseListQuery.ts
 * @description Custom TanStack Query hook for fetching generated travel course list (FUN-7, API-FB-10).
 */
import { useCallback, useContext } from 'react';
import {
  useMutationState,
  useQuery,
  UseQueryOptions,
} from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCourseListApi, type CourseSummary, ApiError } from '@yeolo/common';
import { UI_STRINGS, APP_CONFIG } from '../../constants';
import { AuthContext } from '../../context/AuthContext';

export const COURSE_LIST_QUERY_KEY = ['courses'];
export const getCourseListQueryKey = (userId?: string) =>
  userId ? [...COURSE_LIST_QUERY_KEY, userId] : COURSE_LIST_QUERY_KEY;
const COURSE_DELETE_MUTATION_KEY = ['delete-course'] as const;
export const getCourseDeleteMutationKey = (userId?: string) => [
  ...COURSE_DELETE_MUTATION_KEY,
  userId,
];

export interface UseCourseListQueryOptions {
  options?: Omit<
    UseQueryOptions<CourseSummary[], Error>,
    'queryKey' | 'queryFn'
  >;
}

export function useCourseListQuery({
  options,
}: UseCourseListQueryOptions = {}) {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;

  const userId = useContext(AuthContext)?.user?.userId;
  const pendingDeletes = useMutationState({
    filters: {
      mutationKey: COURSE_DELETE_MUTATION_KEY,
      status: 'pending',
    },
    select: (mutation) => ({
      userId: mutation.options.mutationKey?.[1],
      courseId: mutation.state.variables,
    }),
  });
  const selectCourses = options?.select;
  const select = useCallback(
    (data: CourseSummary[]) => {
      // The server list stays intact until DELETE succeeds, so a failed request
      // restores only its own card even if the list refetched in the meantime.
      const removedIds = new Set(
        pendingDeletes
          .filter((deletion) => deletion.userId === userId)
          .map((deletion) => deletion.courseId),
      );
      const visible = removedIds.size
        ? data.filter((course) => !removedIds.has(course.courseId))
        : data;
      return selectCourses ? selectCourses(visible) : visible;
    },
    [pendingDeletes, selectCourses, userId],
  );

  return useQuery<CourseSummary[], Error>({
    queryKey: getCourseListQueryKey(userId),
    queryFn: async () => {
      try {
        const token = (await AsyncStorage.getItem('accessToken')) || '';
        return await getCourseListApi(apiUrl, token);
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          throw err;
        }
        const errorObj = err as { message?: string };
        throw new Error(
          errorObj?.message || UI_STRINGS.COURSE_LIST.ERROR_DEFAULT,
        );
      }
    },
    staleTime: APP_CONFIG.QUERY_STALE_TIME,
    ...options,
    select,
  });
}

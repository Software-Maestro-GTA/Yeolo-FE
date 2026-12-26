/**
 * @file useCourses.ts
 * @description 현재 웹 세션의 코스 목록, 생성 스트림 재연결과 상세 조회를 관리합니다.
 */
'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { isServer, type QueryClient, useQuery } from '@tanstack/react-query';
import {
  ApiError,
  CourseStreamError,
  JobAlreadyRunningError,
  JobStreamTerminalError,
  createCourseStreamApi,
  getCourseDetailApi,
  getCourseListApi,
  reconnectCourseGenerationStream,
  useCourseStore,
  type CourseCreateRequest,
  type CourseDetail,
  type CourseStreamCallbacks,
} from '@yeolo/common';
import { trackEvent } from '@/lib/analytics';

// The same-origin route handler supplies the actual bearer token from HttpOnly cookies.
const SESSION = 'web-session';
const LIST_FRESH_MS = 5 * 60_000;
const DETAIL_FRESH_MS = 30 * 60_000;
const INACTIVE_CACHE_MS = isServer ? Infinity : 60 * 60_000;
const detailKey = (userId: string, id: string) => [
  'courses',
  userId,
  'detail',
  id,
];

function listQuery(userId: string | null) {
  return {
    queryKey: ['courses', userId, 'list'],
    queryFn: () => getCourseListApi(window.location.origin, SESSION),
    staleTime: LIST_FRESH_MS,
    gcTime: INACTIVE_CACHE_MS,
    retry: false,
  };
}

// A 409 can attach this tab to a job started elsewhere. Only its original
// submitter counts the outcome, even if the subscriber reloads mid-stream.
type PendingJob = { id: string; adopted: boolean };

function readJob(key: string): PendingJob | null {
  try {
    const ownId = window.sessionStorage.getItem(key);
    const id = ownId ?? window.sessionStorage.getItem('adopted.' + key);
    return id && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
      ? { id, adopted: ownId === null }
      : null;
  } catch {
    return null;
  }
}

function writeJob(key: string, job: PendingJob | null) {
  try {
    if (job && !job.adopted) window.sessionStorage.setItem(key, job.id);
    else window.sessionStorage.removeItem(key);
    if (job?.adopted) window.sessionStorage.setItem('adopted.' + key, job.id);
    else window.sessionStorage.removeItem('adopted.' + key);
  } catch {
    // Browsers can deny storage. The active tab retains its own in-memory ID.
  }
}

function canReconnect(error: unknown) {
  return (
    error instanceof CourseStreamError ||
    (error instanceof ApiError &&
      !(error instanceof JobStreamTerminalError) &&
      (error.status === 408 || error.status >= 500))
  );
}

// Only a user submission can start a POST. Reopening an existing job always uses GET.
async function streamCourse(
  payload: CourseCreateRequest | undefined,
  pendingId: string | null,
  remember: (job: PendingJob) => void,
  onConditionsIgnored: () => void,
  callbacks: CourseStreamCallbacks,
  signal: AbortSignal,
) {
  const origin = window.location.origin;
  let jobId = pendingId;
  let progress = {
    step: 'RECONNECTING',
    message: '기존 코스에 다시 연결하고 있어요.',
  };
  if (jobId && payload) onConditionsIgnored();
  if (payload && !jobId) {
    jobId = crypto.randomUUID();
    remember({ id: jobId, adopted: false });
    trackEvent('course_generation_start');
    try {
      return await createCourseStreamApi(origin, SESSION, payload, callbacks, {
        signal,
        jobId,
      });
    } catch (error) {
      if (signal.aborted) throw error;
      if (error instanceof JobAlreadyRunningError) {
        jobId = error.jobId;
        remember({ id: jobId, adopted: true });
        trackEvent('course_generation_resumed');
        onConditionsIgnored();
        if (error.progress?.message) progress = error.progress;
      } else if (!canReconnect(error)) throw error;
    }
  }
  if (!jobId) throw new Error('진행 중인 코스가 없어요.');
  callbacks.onProgress?.(progress);
  try {
    return await reconnectCourseGenerationStream(
      origin,
      SESSION,
      jobId,
      callbacks,
      { signal },
    );
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 404 &&
      !(error instanceof JobStreamTerminalError)
    ) {
      throw new ExpiredJob(404, error.message);
    }
    throw error;
  }
}

// A 404 before subscription means the job expired. An SSE error may instead require onboarding.
class ExpiredJob extends ApiError {}

function generationFailureReason(error: unknown) {
  if (error instanceof ExpiredJob) return 'job_expired';
  if (!(error instanceof ApiError)) return 'client_error';
  switch (error.status) {
    case 400:
      return 'invalid_input';
    case 401:
    case 403:
      return 'auth_required';
    case 404:
      return 'taste_required';
    case 426:
      return 'unsupported_version';
    default:
      return error.status >= 500 ? 'server_error' : 'request_error';
  }
}

/**
 * @param userId 로그인한 계정. 비로그인 시 네트워크 요청을 시작하지 않습니다.
 * @param onUnauthorized 웹 세션이 만료됐을 때 실행할 처리기.
 * @param client 화면 전환 간 재사용하며 세션 종료 시 비워지는 브라우저 캐시.
 * @param listView 홈과 내 코스에서만 목록을 조회합니다.
 * @param autoResume 사용자가 생성 화면을 떠난 경우 수동으로 이어서 볼 수 있습니다.
 * @returns 목록, 코스 생성 및 상세 조회 상태와 사용자 동작별 콜백.
 */
export function useCourses(
  userId: string | null,
  onUnauthorized: () => void,
  client: QueryClient,
  listView: 'home' | 'library' | null = 'home',
  autoResume = true,
) {
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const [needsPreference, setNeedsPreference] = useState(false);
  const [canResume, setCanResume] = useState(false);
  const [conditionsIgnored, setConditionsIgnored] = useState(false);
  const detailRequest = useRef(0);
  const stream = useRef<AbortController | null>(null);
  const pending = useRef<PendingJob | null>(null);
  const unopenedResult = useRef<string | null>(null);
  const previousJobKey = useRef<string | null>(null);
  const jobKey = 'yeolo.course.job.' + userId;
  const unauthorized = useRef(onUnauthorized);
  useEffect(() => {
    unauthorized.current = onUnauthorized;
  }, [onUnauthorized]);

  const state = useSyncExternalStore(
    useCourseStore.subscribe,
    useCourseStore.getState,
    useCourseStore.getInitialState,
  );

  const {
    data: courses = [],
    isPending,
    isFetching,
    error: listFailure,
    refetch,
  } = useQuery({ ...listQuery(userId), enabled: false }, client);
  const loadingList = isFetching || (!!userId && !!listView && isPending);
  // 홈과 내 코스에 진입할 때 세션에서 공유하는 목록 캐시의 유효시간을 확인합니다.
  useEffect(() => {
    if (userId && listView) void client.prefetchQuery(listQuery(userId));
  }, [client, userId, listView]);

  useEffect(() => {
    if (listFailure instanceof ApiError && listFailure.status === 401)
      unauthorized.current();
  }, [listFailure]);

  const refreshList = useCallback(async () => {
    if (!userId) return;
    // 생성 직전 시작된 첫 목록 요청이 새 코스를 누락하지 않도록 분리합니다.
    void client.cancelQueries({ queryKey: listQuery(userId).queryKey });
    await refetch();
  }, [client, refetch, userId]);

  const fetchDetail = useCallback(
    async (account: string, id: string) => {
      if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
        throw new ApiError(400, '올바른 코스 주소가 아니에요.');
      }
      const queryKey = detailKey(account, id);
      try {
        return await client.fetchQuery({
          queryKey,
          queryFn: () =>
            getCourseDetailApi(window.location.origin, SESSION, id),
          staleTime: DETAIL_FRESH_MS,
          gcTime: INACTIVE_CACHE_MS,
          retry: false,
        });
      } catch (error) {
        // 미리 읽기와 클릭이 같은 요청을 기다려도 세션 만료는 한 번만 처리합니다.
        if (
          error instanceof ApiError &&
          error.status < 500 &&
          client.getQueryState(queryKey)?.error === error
        ) {
          client.removeQueries({ queryKey });
          if (error.status === 401) unauthorized.current();
        }
        throw error;
      }
    },
    [client],
  );
  const prefetchCourse = useCallback(
    async (id: string) => {
      if (!userId || stream.current) return;
      // 미리 읽기에 실패해도 현재 목록은 유지하고 실제 선택 시 재시도합니다.
      await fetchDetail(userId, id).catch(() => undefined);
    },
    [fetchDetail, userId],
  );

  const openCourse = useCallback(
    async (id: string) => {
      if (!userId || stream.current) return;
      const request = ++detailRequest.current;
      const cached = client.getQueryData<CourseDetail>(detailKey(userId, id));
      setCourse(cached ?? null);
      setDetailError(null);
      setNeedsPreference(false);
      setLoadingDetail(!cached);
      useCourseStore.getState().resetCourseState();
      try {
        const data = await fetchDetail(userId, id);
        if (request !== detailRequest.current) return;
        setCourse(data);
        if (unopenedResult.current === id) {
          unopenedResult.current = null;
          trackEvent('course_result_opened', {
            entry_source: 'generation_screen',
          });
        }
      } catch (error) {
        if (request !== detailRequest.current) return;
        if (cached && (!(error instanceof ApiError) || error.status >= 500))
          return;
        setCourse(null);
        setDetailError({
          id,
          message:
            error instanceof ApiError && error.status < 500
              ? error.message
              : '여행 코스를 불러오지 못했어요. 다시 시도해 주세요.',
        });
      } finally {
        if (request === detailRequest.current) setLoadingDetail(false);
      }
    },
    [client, fetchDetail, userId],
  );

  const clearCourse = useCallback(() => {
    detailRequest.current++;
    unopenedResult.current = null;
    stream.current?.abort();
    stream.current = null;
    useCourseStore.getState().resetCourseState();
    setCourse(null);
    setLoadingDetail(false);
    setDetailError(null);
    setNeedsPreference(false);
    setCanResume(Boolean(pending.current));
  }, []);

  const run = useCallback(
    async (payload?: CourseCreateRequest) => {
      if (!userId || stream.current || (!payload && !pending.current)) return;
      const controller = new AbortController();
      const { signal } = controller;
      stream.current = controller;
      detailRequest.current++;
      unopenedResult.current = null;
      setCourse(null);
      setDetailError(null);
      setNeedsPreference(false);
      setLoadingDetail(false);
      setCanResume(false);
      setConditionsIgnored(false);

      const remember = (job: PendingJob | null) => {
        if (signal.aborted) return;
        pending.current = job;
        writeJob(jobKey, job);
      };

      const id = await useCourseStore
        .getState()
        .resumeCourse(async (callbacks) => {
          try {
            return await streamCourse(
              payload,
              pending.current?.id ?? null,
              remember,
              () => setConditionsIgnored(true),
              callbacks,
              signal,
            );
          } catch (error) {
            if (signal.aborted) throw error;
            if (canReconnect(error)) {
              throw new ApiError(
                503,
                '연결이 끊어졌어요. 진행 중인 코스에 다시 연결해 주세요.',
              );
            }
            if (
              error instanceof ApiError &&
              error.status === 404 &&
              !(error instanceof ExpiredJob)
            ) {
              setNeedsPreference(true);
            }
            if (!(
              error instanceof ApiError &&
              error.status === 401 &&
              !payload
            )) {
              if (pending.current && !pending.current.adopted) {
                trackEvent('course_generation_failed', {
                  failure_reason: generationFailureReason(error),
                });
              }
              remember(null);
            }
            throw error;
          }
        }, signal);
      if (signal.aborted) return;
      stream.current = null;
      if (!id) {
        setCanResume(Boolean(pending.current));
        if (useCourseStore.getState().errorCode === 401) unauthorized.current();
        return;
      }
      if (pending.current && !pending.current.adopted)
        trackEvent('course_generation_complete');
      unopenedResult.current = id;
      remember(null);
      void refreshList();
      void openCourse(id);
    },
    [jobKey, openCourse, refreshList, userId],
  );

  const resumeCourse = useCallback(() => void run(), [run]);
  const createCourse = useCallback(
    (payload: CourseCreateRequest) => void run(payload),
    [run],
  );

  const resumeOnEntry = !!listView && autoResume;
  useEffect(() => {
    // 상세 주소로 들어오면 진행 중인 다른 코스 대신 요청한 일정만 엽니다.
    if (previousJobKey.current && previousJobKey.current !== jobKey)
      writeJob(previousJobKey.current, null);
    previousJobKey.current = userId ? jobKey : null;
    pending.current = userId ? readJob(jobKey) : null;
    clearCourse();
    if (userId && resumeOnEntry) resumeCourse();
    return () => {
      detailRequest.current++;
      stream.current?.abort();
      stream.current = null;
      useCourseStore.getState().resetCourseState();
    };
  }, [clearCourse, jobKey, resumeCourse, resumeOnEntry, userId]);

  return {
    courses,
    loadingList,
    listError:
      listFailure && !loadingList
        ? '코스 목록을 불러오지 못했어요. 다시 시도해 주세요.'
        : null,
    refreshList,
    course,
    loadingDetail,
    prefetchCourse,
    openCourse,
    clearCourse,
    generating: state.isGenerating,
    conditionsIgnored: state.isGenerating && conditionsIgnored,
    progress: state.progressMessage ?? '',
    error: detailError?.message ?? state.error,
    failedCourseId: detailError?.id ?? null,
    needsPreference,
    errorCode: state.errorCode,
    createCourse,
    canResume: !!listView && canResume,
    resumeCourse,
  };
}

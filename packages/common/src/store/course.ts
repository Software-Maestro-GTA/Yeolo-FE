/**
 * @file course.ts
 * @description Screen-independent course creation state with duplicate submission protection, terminal completion and local interruption reasons.
 */
import { create } from 'zustand';
import type { CourseCreateRequest, CourseState } from '../types/course';
import {
  CourseStreamError,
  type CourseStreamCallbacks,
  type CourseStreamErrorReason,
} from '../api/course';
import { ApiError } from '../api/errors';

type CourseStreamFetcher = (
  apiUrl: string,
  accessToken: string,
  payload: CourseCreateRequest,
  callbacks: CourseStreamCallbacks,
) => Promise<string>;

export interface CourseStoreState extends CourseState {
  errorReason: CourseStreamErrorReason | null;
  /** Last public milestone reached. The current AI step can be arbitrary or repeated. */
  progressStage: 'LOADING_TASTE_PREFERENCE' | 'GENERATING_COURSE' | null;
  setProgress: (step: string, message: string) => void;
  setComplete: (courseId: string) => void;
  setError: (error: string, errorCode?: number) => void;
  resetCourseState: () => void;
  createCourse: (
    apiUrl: string,
    payload: CourseCreateRequest,
    accessToken: string,
    fetcher: CourseStreamFetcher,
  ) => Promise<string | null>;
  resumeCourse: (
    fetcher: (callbacks: CourseStreamCallbacks) => Promise<string>,
    signal?: AbortSignal,
  ) => Promise<string | null>;
}

export const useCourseStore = create<CourseStoreState>((set, get) => {
  let activeRun: symbol | null = null;

  const runCourse = async (
    fetcher: (callbacks: CourseStreamCallbacks) => Promise<string>,
    signal?: AbortSignal,
  ): Promise<string | null> => {
    if (activeRun || get().isGenerating || signal?.aborted) return null;
    const run = Symbol();
    activeRun = run;
    const ownsRun = () => activeRun === run && !signal?.aborted;
    let completedId: string | null = null;
    set({
      isGenerating: true,
      error: null,
      errorCode: null,
      errorReason: null,
      createdCourseId: null,
      progressStep: 'INIT',
      progressStage: null,
      progressMessage: '코스 생성 준비 중...',
    });

    try {
      const courseId = await fetcher({
        onProgress: (event) => {
          if (!ownsRun() || completedId) return;
          get().setProgress(event.step, event.message);
        },
        onComplete: (event) => {
          if (!ownsRun()) return;
          completedId = event.data.courseId;
          get().setComplete(completedId);
        },
      });

      if (!ownsRun()) return null;
      set({
        createdCourseId: courseId,
        isGenerating: false,
      });
      return courseId;
    } catch (error: unknown) {
      if (!ownsRun()) return null;
      // A terminal complete event wins over any subsequent transport cleanup error.
      if (completedId) return completedId;

      set({
        isGenerating: false,
        error:
          (error instanceof Error && error.message) ||
          '여행 조건 입력값이 올바르지 않습니다.',
        errorCode: error instanceof ApiError ? error.status : 400,
        errorReason: error instanceof CourseStreamError ? error.reason : null,
      });
      return null;
    } finally {
      if (activeRun === run) {
        activeRun = null;
        if (signal?.aborted) set({ isGenerating: false });
      }
    }
  };

  return {
    createdCourseId: null,
    isGenerating: false,
    progressStep: null,
    progressStage: null,
    progressMessage: null,
    error: null,
    errorCode: null,
    errorReason: null,

    setProgress: (step: string, message: string) => {
      const previous = get().progressStage;
      set({
        isGenerating: true,
        progressStep: step,
        progressStage:
          step === 'GENERATING_COURSE' || previous === 'GENERATING_COURSE'
            ? 'GENERATING_COURSE'
            : step === 'LOADING_TASTE_PREFERENCE'
              ? step
              : previous,
        progressMessage: message,
        error: null,
        errorCode: null,
        errorReason: null,
      });
    },

    setComplete: (courseId: string) => {
      set({
        createdCourseId: courseId,
        isGenerating: false,
        error: null,
        errorCode: 200,
        errorReason: null,
      });
    },

    setError: (error: string, errorCode: number = 400) => {
      set({
        isGenerating: false,
        error,
        errorCode,
        errorReason: null,
      });
    },

    resetCourseState: () => {
      activeRun = null;
      set({
        createdCourseId: null,
        isGenerating: false,
        progressStep: null,
        progressStage: null,
        progressMessage: null,
        error: null,
        errorCode: null,
        errorReason: null,
      });
    },

    createCourse: (apiUrl, payload, accessToken, fetcher) =>
      runCourse((callbacks) =>
        fetcher(apiUrl, accessToken, payload, callbacks),
      ),

    resumeCourse: runCourse,
  };
});

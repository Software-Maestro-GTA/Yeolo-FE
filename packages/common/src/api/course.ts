/**
 * @file course.ts
 * @description Course generation and reconnection streams (API-COURSE-1 and API-JOB-2), plus course detail, list, and delete requests.
 */
import { createHttpClient } from './kyClient';
import { ApiError, JobStreamTerminalError } from './errors';
import { createJobSubscription, streamJobEvents } from './jobStream';
import { logger } from '../utils/logger';
import type {
  CourseCreateRequest,
  CourseProgressEvent,
  CourseCompleteEvent,
  CourseDetail,
  CourseDetailApiResponse,
  CourseSummary,
  CourseListApiResponse,
} from '../types/course';

export interface CourseStreamCallbacks {
  onProgress?: (event: CourseProgressEvent) => void;
  onComplete?: (event: CourseCompleteEvent) => void;
}

export interface CourseStreamOptions {
  signal?: AbortSignal;
  jobId: string;
}

export type CourseStreamErrorReason =
  'connection_lost' | 'background_interrupted';

/** Identifies local stream interruptions without misclassifying server API errors. */
export class CourseStreamError extends ApiError {
  constructor(
    status: number,
    message: string,
    public readonly reason: CourseStreamErrorReason,
  ) {
    super(status, message);
  }
}

const COURSE_STREAM_FAILURE_MESSAGE = '여행 코스 생성에 실패했습니다.';

async function readCourseStream(
  request: (signal: AbortSignal) => Promise<Response>,
  callbacks: CourseStreamCallbacks | undefined,
  signal: AbortSignal | undefined,
  responseFormat: 'legacy-course' | 'subscription',
): Promise<string> {
  const events = streamJobEvents(request, {
    signal,
    responseFormat,
    failureMessage:
      responseFormat === 'subscription'
        ? '여행 코스 생성에 다시 연결할 수 없습니다.'
        : '국가, 도시, 일정, 예산 등 필수 여행 조건을 확인해주세요.',
    timeoutMessage: '여행 코스 생성 응답이 지연되고 있어요.',
    connectionError: (status, message) =>
      new CourseStreamError(status, message, 'connection_lost'),
  });

  for await (const { type, data } of events) {
    if (
      type === 'progress' &&
      typeof data.step === 'string' &&
      typeof data.message === 'string'
    ) {
      try {
        callbacks?.onProgress?.({ step: data.step, message: data.message });
      } catch (error) {
        logger.warn('[CourseAPI] Course progress callback failed:', error);
      }
    }
    if (type === 'error') {
      throw new JobStreamTerminalError(
        data.status || 500,
        data.message || COURSE_STREAM_FAILURE_MESSAGE,
      );
    }
    if (type === 'complete') {
      const courseId = data.data?.courseId;
      if (
        data.status !== 200 ||
        typeof courseId !== 'string' ||
        !courseId.trim()
      ) {
        throw new JobStreamTerminalError(
          data.status && data.status !== 200 ? data.status : 500,
          data.message || COURSE_STREAM_FAILURE_MESSAGE,
        );
      }
      try {
        callbacks?.onComplete?.({
          status: 200,
          message: data.message || '여행 코스 생성 성공',
          data: { courseId },
        });
      } catch (error) {
        logger.warn('[CourseAPI] Course completion callback failed:', error);
      }
      return courseId;
    }
  }

  throw new CourseStreamError(
    400,
    '여행 코스 생성 중 Course ID를 수신하지 못했습니다.',
    'connection_lost',
  );
}

/**
 * Starts a course generation stream (API-COURSE-1).
 * @param apiUrl Base backend URL
 * @param accessToken User JWT access token
 * @param payload Course creation parameters
 * @param callbacks Event listeners for progress and completion
 * @param options Required job UUID sent as Idempotency-Key and optional cancellation signal
 * @returns The generated course ID
 * @throws ApiError for rejection and CourseStreamError for connection loss
 */
export function createCourseStreamApi(
  apiUrl: string,
  accessToken: string,
  payload: CourseCreateRequest,
  callbacks: CourseStreamCallbacks | undefined,
  options: CourseStreamOptions,
): Promise<string> {
  logger.info(
    '[CourseAPI] createCourseStreamApi request:',
    payload.destinationCity,
  );
  const client = createHttpClient(apiUrl, { timeout: false, retry: 0 });
  return readCourseStream(
    (signal) =>
      client.post('api/courses', {
        json: {
          destinationCountry: payload.destinationCountry,
          destinationCity: payload.destinationCity,
          startDate: payload.startDate,
          totalDays: payload.totalDays,
          budget: payload.budget,
        },
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Idempotency-Key': options.jobId,
        },
        signal,
      }),
    callbacks,
    options.signal,
    'legacy-course',
  );
}

/**
 * Subscribes to a course generation job identified by the original Idempotency-Key (API-JOB-2).
 * @param apiUrl Base backend URL
 * @param accessToken User JWT access token
 * @param jobId UUID sent when starting generation
 * @param callbacks Event listeners for progress and completion
 * @param options Optional owner cancellation signal
 * @returns The generated course ID, including a replayed completion
 * @throws ApiError for rejection and CourseStreamError for connection loss
 */
export function reconnectCourseGenerationStream(
  apiUrl: string,
  accessToken: string,
  jobId: string,
  callbacks?: CourseStreamCallbacks,
  options?: Pick<CourseStreamOptions, 'signal'>,
): Promise<string> {
  return readCourseStream(
    createJobSubscription(
      apiUrl,
      accessToken,
      `api/courses/generation/${encodeURIComponent(jobId)}/events`,
    ),
    callbacks,
    options?.signal,
    'subscription',
  );
}

/**
 * Sends GET /api/courses/{courseId} request to retrieve course details and full itinerary (API-COURSE-2).
 *
 * @param apiUrl Base backend URL
 * @param accessToken User JWT access token
 * @param courseId Unique ID of the course to retrieve
 * @returns Promise resolving to CourseDetail object
 */
export async function getCourseDetailApi(
  apiUrl: string,
  accessToken: string,
  courseId: string,
): Promise<CourseDetail> {
  try {
    logger.info(
      `[CourseAPI] getCourseDetailApi request, courseId: ${courseId}`,
    );
    const client = createHttpClient(apiUrl);
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const response = await client.get(`api/courses/${courseId}`, {
      headers,
    });

    const json = (await response
      .json()
      .catch(() => null)) as CourseDetailApiResponse | null;

    if (response.ok && json && json.data) {
      if (json.data.course) {
        return json.data.course;
      }
      // Fallback: If server returns course directly inside json.data without { course: ... }
      if ((json.data as any).courseId || (json.data as any).itinerary) {
        return json.data as unknown as CourseDetail;
      }
    }

    const errorStatus = json?.status || response.status || 500;
    const errorMessage = json?.message || '여행 코스를 찾을 수 없습니다.';
    throw new ApiError(errorStatus, errorMessage);
  } catch (error: any) {
    logger.error(`[CourseAPI] getCourseDetailApi error:`, error);
    if (error instanceof ApiError) {
      throw error;
    }
    if (error?.response) {
      let status = error.response.status || 400;
      let message = '여행 코스를 찾을 수 없습니다.';
      try {
        const json = await error.response.json();
        if (json?.message) message = json.message;
      } catch (_) {
        // Fallback message
      }
      throw new ApiError(status, message);
    }
    throw new ApiError(500, error?.message || '네트워크 오류가 발생했습니다.');
  }
}

/**
 * Sends GET /api/courses request to retrieve list of user's previously generated course recommendations (API-COURSE-3).
 *
 * @param apiUrl Base backend URL
 * @param accessToken Optional user JWT access token
 * @returns Promise resolving to array of CourseSummary objects
 */
export async function getCourseListApi(
  apiUrl: string,
  accessToken?: string,
): Promise<CourseSummary[]> {
  try {
    logger.info('[CourseAPI] getCourseListApi request');
    const client = createHttpClient(apiUrl);
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const response = await client.get('api/courses', {
      headers,
    });

    const json = (await response
      .json()
      .catch(() => null)) as CourseListApiResponse | null;
    logger.info(
      '[CourseAPI] getCourseListApi response status:',
      response.status,
      'body:',
      json,
    );

    if (response.ok && (json?.status === 200 || response.status === 200)) {
      if (Array.isArray(json?.data?.courses)) {
        return json.data.courses;
      }
      if (Array.isArray(json?.data)) {
        return json.data as unknown as CourseSummary[];
      }
      if (!json?.data || json?.data?.courses === null) {
        return [];
      }
    }

    const errorStatus = json?.status || response.status || 500;
    const errorMessage = json?.message || '여행 코스 목록 조회 실패';
    throw new ApiError(errorStatus, errorMessage);
  } catch (error: any) {
    logger.error('[CourseAPI] getCourseListApi error:', error);
    if (error instanceof ApiError) {
      throw error;
    }
    if (error?.response) {
      let status = error.response.status || 400;
      let message = '여행 코스 목록 조회 실패';
      try {
        const json = await error.response.json();
        if (json?.message) message = json.message;
      } catch (_) {
        // Fallback message
      }
      throw new ApiError(status, message);
    }
    throw new ApiError(500, error?.message || '네트워크 오류가 발생했습니다.');
  }
}

/**
 * Sends DELETE /api/courses/{courseId} request to delete a saved travel course (API-COURSE-4).
 *
 * @param apiUrl Base backend URL
 * @param accessToken User JWT access token
 * @param courseId Unique ID of the course to delete
 * @param expectedUserId 웹에서 삭제를 확인한 계정. 프록시가 현재 쿠키의 계정과 대조합니다.
 * @returns Promise resolving to void upon successful deletion
 * @throws ApiError 삭제가 거절되거나 성공을 확인할 수 없는 응답
 */
export async function deleteCourseApi(
  apiUrl: string,
  accessToken: string,
  courseId: string,
  expectedUserId?: string,
): Promise<void> {
  try {
    logger.info('[CourseAPI] deleteCourseApi request, courseId:', courseId);
    const client = createHttpClient(apiUrl);
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    if (expectedUserId) headers['X-Expected-User-Id'] = expectedUserId;
    const response = await client.delete(`api/courses/${courseId}`, {
      headers,
      retry: 0,
    });

    const json = (await response.json().catch(() => null)) as {
      status?: number;
      message?: string;
    } | null;
    logger.info(
      '[CourseAPI] deleteCourseApi response status:',
      response.status,
      'body:',
      json,
    );

    if (response.status === 200 && json?.status === 200) return;
    const errorStatus = response.ok ? json?.status || 502 : response.status;
    const errorMessage =
      json?.message || '코스를 삭제하지 못했어요. 다시 시도해 주세요.';
    throw new ApiError(errorStatus, errorMessage);
  } catch (error: any) {
    logger.error(
      `[CourseAPI] deleteCourseApi error (courseId: ${courseId}):`,
      error,
    );
    if (error instanceof ApiError) {
      throw error;
    }
    if (error?.response) {
      let status = error.response.status || 400;
      let message = '해당 여행 코스를 삭제할 권한이 없습니다.';
      try {
        const json = await error.response.json();
        if (json?.message) message = json.message;
      } catch (_) {
        // Fallback message
      }
      throw new ApiError(status, message);
    }
    throw new ApiError(500, error?.message || '네트워크 오류가 발생했습니다.');
  }
}

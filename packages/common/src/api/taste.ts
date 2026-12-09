/**
 * @file taste.ts
 * @description Shared taste analysis API with cancellable analysis and reconnection streams (API-PREF-3 and API-JOB-1), plus profile retrieval (API-PREF-4).
 */
import { createHttpClient, getAcceptLanguage, getAppVersion } from './kyClient';
import type {
  AnalyzeTastePayload,
  StreamCallbacks,
  TasteProfile,
  TasteProfileApiResponse,
} from '../types/taste';
import { ApiError, JobStreamTerminalError } from './errors';
import { createJobSubscription, streamJobEvents } from './jobStream';
import { logger } from '../utils/logger';

export type { TasteProfileApiResponse } from '../types/taste';

const TASTE_STREAM_FAILURE_MESSAGE =
  '사진 분석에 실패했습니다. 잠시 후 다시 시도해 주세요.';
const TASTE_STREAM_TIMEOUT_MESSAGE =
  '취향 분석 응답이 지연되고 있어요. 잠시 후 다시 시도해 주세요.';

export interface TasteStreamOptions {
  signal?: AbortSignal;
  jobId?: string;
}

/** Identifies a transport interruption before the taste job reports its outcome. */
export class TasteStreamError extends ApiError {
  readonly reason = 'connection_lost';
}

async function readTasteStream(
  request: (signal: AbortSignal) => Promise<Response>,
  callbacks: StreamCallbacks,
  signal: AbortSignal | undefined,
  responseFormat: 'legacy-taste' | 'subscription',
): Promise<string> {
  const events = streamJobEvents(request, {
    signal,
    responseFormat,
    failureMessage:
      responseFormat === 'subscription'
        ? '취향 분석에 다시 연결할 수 없습니다.'
        : TASTE_STREAM_FAILURE_MESSAGE,
    timeoutMessage: TASTE_STREAM_TIMEOUT_MESSAGE,
    connectionError: (status, message) => new TasteStreamError(status, message),
  });
  const legacy = responseFormat === 'legacy-taste';

  for await (const { type, data } of events) {
    if (type === 'error') {
      throw new JobStreamTerminalError(
        data.status || 500,
        data.message || TASTE_STREAM_FAILURE_MESSAGE,
      );
    }
    if (
      (type === 'progress' || legacy) &&
      typeof data.step === 'string' &&
      typeof data.message === 'string'
    ) {
      callbacks.onProgress?.({ step: data.step, message: data.message });
    }

    const tasteProfileId = legacy
      ? data.data?.tasteProfileId ||
        data.tasteProfileId ||
        data.data?.id ||
        data.id
      : data.data?.tasteProfileId;
    if (type === 'complete' || (legacy && tasteProfileId)) {
      const status = legacy ? (data.status ?? 200) : data.status;
      if (status !== 200) {
        throw new JobStreamTerminalError(
          status || 500,
          data.message || TASTE_STREAM_FAILURE_MESSAGE,
        );
      }
      if (typeof tasteProfileId !== 'string' || !tasteProfileId.trim()) {
        throw new JobStreamTerminalError(
          400,
          '성향 분석 중 Profile ID를 수신하지 못했습니다.',
        );
      }
      callbacks.onComplete?.({
        status,
        message: data.message || '행동 데이터 기반 취향 분석 생성 성공',
        data: { tasteProfileId },
      });
      return tasteProfileId;
    }
  }

  throw new TasteStreamError(
    400,
    '성향 분석 중 Profile ID를 수신하지 못했습니다.',
  );
}

/**
 * Starts a taste analysis stream based on photo metadata (API-PREF-3).
 * @param apiUrl Base backend URL
 * @param accessToken User JWT access token
 * @param payload Photo metadata array
 * @param callbacks Event listeners for stream updates
 * @param options Optional owner cancellation and job ID sent as Idempotency-Key
 * @returns The generated profile ID
 * @throws ApiError for rejection and TasteStreamError for connection loss
 */
export function analyzeTastePreferenceStream(
  apiUrl: string,
  accessToken: string,
  payload: AnalyzeTastePayload,
  callbacks: StreamCallbacks,
  options?: TasteStreamOptions,
): Promise<string> {
  logger.info(
    '[TasteAPI] analyzeTastePreferenceStream request, images count:',
    payload.images?.length,
  );
  const normalizedUrl = apiUrl.replace(/\/$/, '');
  const appVersion = getAppVersion();
  const headers: Record<string, string> = {
    'Accept-Language': getAcceptLanguage(),
    'Content-Type': 'application/json',
    ...(appVersion ? { 'X-App-Version': appVersion } : {}),
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(options?.jobId ? { 'Idempotency-Key': options.jobId } : {}),
  };
  const requestBody: AnalyzeTastePayload = {
    images: (payload.images || []).map((img) => ({
      sourceImageId: img.sourceImageId,
      capturedAt: img.capturedAt,
      latitude: img.latitude,
      longitude: img.longitude,
    })),
  };

  return readTasteStream(
    (signal) =>
      fetch(`${normalizedUrl}/api/users/me/taste-profile/analysis`, {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody),
        signal,
      }),
    callbacks,
    options?.signal,
    'legacy-taste',
  );
}

/**
 * Subscribes to a taste analysis job identified by the original Idempotency-Key (API-JOB-1).
 * @param apiUrl Base backend URL
 * @param accessToken User JWT access token
 * @param jobId UUID sent when starting analysis
 * @param callbacks Event listeners for progress and completion
 * @param options Optional owner cancellation signal
 * @returns The generated profile ID, including a replayed completion
 * @throws ApiError for rejection and TasteStreamError for connection loss
 */
export function reconnectTasteAnalysisStream(
  apiUrl: string,
  accessToken: string,
  jobId: string,
  callbacks: StreamCallbacks,
  options?: Pick<TasteStreamOptions, 'signal'>,
): Promise<string> {
  return readTasteStream(
    createJobSubscription(
      apiUrl,
      accessToken,
      `api/users/me/taste-profile/analysis/${encodeURIComponent(jobId)}/events`,
    ),
    callbacks,
    options?.signal,
    'subscription',
  );
}

/**
 * Fetches user taste profile from backend (API-PREF-4).
 *
 * @param apiUrl Base backend URL
 * @param accessToken User JWT access token
 */
export async function fetchTasteProfileApi(
  apiUrl: string,
  accessToken?: string,
  _tasteProfileId?: string,
): Promise<TasteProfile> {
  try {
    logger.info('[TasteAPI] fetchTasteProfileApi request');
    const client = createHttpClient(apiUrl);
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const response = await client.get('api/users/me/taste-profile', {
      headers,
    });

    const result = (await response
      .json()
      .catch(() => null)) as TasteProfileApiResponse | null;

    if (response.ok && result?.status === 200 && result.data) {
      logger.info('[TasteAPI] Successfully retrieved TasteProfile');
      return result.data;
    }

    const errorStatus = result?.status || response.status || 400;
    const errorMessage = result?.message || '저장된 성향 프로필이 없습니다.';
    throw new ApiError(errorStatus, errorMessage);
  } catch (error: unknown) {
    logger.error('[TasteAPI] fetchTasteProfileApi error:', error);
    if (error instanceof ApiError) throw error;

    const err = error as { response?: Response; message?: string };
    if (err?.response) {
      const status = err.response.status;
      let message = '저장된 성향 프로필이 없습니다.';
      try {
        const body = await err.response.json();
        if (body?.message) message = body.message;
      } catch (_) {
        // Fallback message
      }
      throw new ApiError(status, message);
    }

    throw new ApiError(500, err?.message || '네트워크 오류가 발생했습니다.');
  }
}

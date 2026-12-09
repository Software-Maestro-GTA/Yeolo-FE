/**
 * @file jobStream.ts
 * @description Shared SSE transport, cancellation, idle timeout, and subscriptions for API-JOB-1 and API-JOB-2.
 */
import { parseServerSentEvents, type ServerSentEvent } from 'parse-sse';
import { ApiError } from './errors';
import { assertCompatibleAppVersion, createHttpClient } from './kyClient';
import { logger } from '../utils/logger';

interface JobEventData {
  status?: number;
  step?: string;
  message?: string;
  tasteProfileId?: unknown;
  id?: unknown;
  data?: {
    courseId?: unknown;
    tasteProfileId?: unknown;
    id?: unknown;
  } | null;
}

interface JobStreamSettings {
  signal: AbortSignal | undefined;
  failureMessage: string;
  timeoutMessage: string;
  connectionError: (status: number, message: string) => ApiError;
  responseFormat: 'subscription' | 'legacy-taste' | 'legacy-course';
}

const STREAM_IDLE_TIMEOUT_MS = 120_000;

function abortError(): DOMException {
  return new DOMException('SSE request was canceled.', 'AbortError');
}

async function waitForStream<T>(
  read: () => Promise<T>,
  signal: AbortSignal,
  timeoutError: () => ApiError,
): Promise<T> {
  if (signal.aborted) throw abortError();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rejectOnAbort: (() => void) | undefined;

  const interrupted = new Promise<never>((_, reject) => {
    rejectOnAbort = () => reject(abortError());
    signal.addEventListener('abort', rejectOnAbort, { once: true });
    timer = setTimeout(() => reject(timeoutError()), STREAM_IDLE_TIMEOUT_MS);
  });

  try {
    return await Promise.race([Promise.resolve().then(read), interrupted]);
  } finally {
    clearTimeout(timer);
    if (rejectOnAbort) signal.removeEventListener('abort', rejectOnAbort);
  }
}

/**
 * Opens a stream and yields decoded event payloads until the caller consumes a terminal event.
 * Canceling consumption releases the reader and aborts the request without waiting for server EOF.
 */
export async function* streamJobEvents(
  request: (signal: AbortSignal) => Promise<Response>,
  settings: JobStreamSettings,
): AsyncGenerator<{ type: string; data: JobEventData }> {
  const {
    signal,
    failureMessage,
    timeoutMessage,
    connectionError,
    responseFormat,
  } = settings;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });

  const wait = <T>(read: () => Promise<T>) =>
    waitForStream(read, controller.signal, () =>
      connectionError(504, timeoutMessage),
    );
  let reader: ReadableStreamDefaultReader<ServerSentEvent> | undefined;
  try {
    const response = await wait(() => request(controller.signal));
    const contentType =
      response.headers.get('content-type')?.toLowerCase() ?? '';
    const jsonCourse =
      responseFormat === 'legacy-course' &&
      contentType.includes('application/json');

    if (!response.ok || jsonCourse) {
      const json = (await wait(() =>
        response.json().catch(() => null),
      )) as JobEventData | null;
      await assertCompatibleAppVersion(response.status, json);

      if (response.status === 200 && jsonCourse && json?.data?.courseId) {
        yield { type: 'complete', data: { ...json, status: 200 } };
        return;
      }

      const status =
        responseFormat === 'subscription'
          ? response.status
          : json?.status || response.status;
      throw new ApiError(status, json?.message || failureMessage);
    }

    if (
      responseFormat === 'subscription' &&
      (response.status !== 200 || !contentType.includes('text/event-stream'))
    ) {
      throw connectionError(502, failureMessage);
    }

    const eventReader = parseServerSentEvents(response).getReader();
    reader = eventReader;
    while (true) {
      const { done, value } = await wait(() => eventReader.read());
      if (done) return;
      if (!value.data) continue;

      let data: unknown;
      try {
        data = JSON.parse(value.data);
      } catch (error) {
        logger.warn('[JobStream] Could not decode SSE event:', error);
      }

      if (data && typeof data === 'object') {
        yield { type: value.type, data: data as JobEventData };
      } else if (value.type === 'error' || value.type === 'complete') {
        yield { type: value.type, data: {} };
      }
    }
  } catch (error) {
    if (controller.signal.aborted) throw abortError();
    if (error instanceof ApiError) throw error;
    throw connectionError(
      500,
      error instanceof Error ? error.message : failureMessage,
    );
  } finally {
    signal?.removeEventListener('abort', abort);
    if (reader) {
      try {
        void reader.cancel().catch(() => undefined);
        reader.releaseLock();
      } catch (error) {
        logger.warn('[JobStream] Could not release SSE reader:', error);
      }
    }
    controller.abort();
  }
}

/** Creates a subscription request with the shared authorization and app version hooks. */
export function createJobSubscription(
  apiUrl: string,
  accessToken: string,
  path: string,
): (signal: AbortSignal) => Promise<Response> {
  const client = createHttpClient(apiUrl, { timeout: false, retry: 0 });
  return (signal) =>
    client.get(path, {
      headers: {
        Accept: 'text/event-stream',
        Authorization: `Bearer ${accessToken}`,
      },
      signal,
    });
}

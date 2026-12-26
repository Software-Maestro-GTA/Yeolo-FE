/**
 * @jest-environment node
 * @file sseReconnectApi.test.ts
 * @description Verifies job identity, SSE replay, and error handling for API-JOB-1 and API-JOB-2 through HTTP.
 */
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  CourseStreamError,
  createCourseStreamApi,
  reconnectCourseGenerationStream,
} from '../../common/src/api/course';
import {
  analyzeTastePreferenceStream,
  reconnectTasteAnalysisStream,
  TasteStreamError,
} from '../../common/src/api/taste';
import { ApiError, AppVersionMismatchError } from '../../common/src/api/errors';
import {
  setAcceptLanguage,
  setAppVersion,
  setClientPlatform,
  setVersionMismatchHandler,
} from '../../common/src/api/kyClient';

// Use the same stream implementation for Node's response body and the SSE parser.
jest.mock('parse-sse', () => {
  Object.assign(globalThis, require('node:stream/web'));
  return jest.requireActual('parse-sse');
});

const server = setupServer();
const apiUrl = 'https://api.test';
const token = 'test-token';
const appVersion = '9.8.7';
const jobId = '1e4b6650-8a4d-484a-97c7-002d1b6c5317';
const resultId = '14b13018-b8b8-4681-90f3-7d0084b124ee';
const progress = { step: 'GENERATING_SUMMARY', message: '최신 진행 상태' };
const progressEvent = `event: progress\ndata: ${JSON.stringify(progress)}\n\n`;

const tastePayload = {
  images: [
    {
      sourceImageId: 'test-image',
      capturedAt: '2026-10-01T00:00:00Z',
      latitude: 37.5665,
      longitude: 126.978,
    },
  ],
};
const coursePayload = {
  destinationCountry: '일본',
  destinationCity: '도쿄',
  startDate: '2026-10-06',
  totalDays: 2,
  budget: 1600000,
};

function stream(events: string) {
  return new HttpResponse(events, {
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  setClientPlatform('ios');
  setAppVersion(appVersion);
  setAcceptLanguage('ko');
});
afterEach(() => {
  jest.useRealTimers();
  server.resetHandlers();
  setAppVersion('');
  setClientPlatform('web');
  setVersionMismatchHandler(null);
});
afterAll(() => server.close());

describe.each([
  {
    spec: 'API-JOB-1',
    jobType: 'TASTE_ANALYSIS',
    startPath: '/api/users/me/taste-profile/analysis',
    reconnectPath: '/api/users/me/taste-profile/analysis/:jobId/events',
    payload: tastePayload,
    resultData: { tasteProfileId: resultId },
    start: () =>
      analyzeTastePreferenceStream(apiUrl, token, tastePayload, {}, { jobId }),
    reconnect: reconnectTasteAnalysisStream,
    interruption: TasteStreamError,
  },
  {
    spec: 'API-JOB-2',
    jobType: 'COURSE_GENERATION',
    startPath: '/api/courses',
    reconnectPath: '/api/courses/generation/:jobId/events',
    payload: coursePayload,
    resultData: { courseId: resultId },
    start: () =>
      createCourseStreamApi(apiUrl, token, coursePayload, {}, { jobId }),
    reconnect: reconnectCourseGenerationStream,
    interruption: CourseStreamError,
  },
])(
  '$spec',
  ({
    startPath,
    jobType,
    reconnectPath,
    payload,
    resultData,
    start,
    reconnect,
    interruption,
  }) => {
    it.each(['POST', 'GET'])(
      'keeps a %s stream open across 370s of heartbeat comments',
      async (method) => {
        jest.useFakeTimers();
        const encoder = new TextEncoder();
        const onProgress = jest.fn();
        const complete = { status: 200, message: '완료', data: resultData };
        const respond = () => {
          let heartbeat: ReturnType<typeof setInterval>;
          let finish: ReturnType<typeof setTimeout>;
          const body = new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(encoder.encode(progressEvent));
              heartbeat = setInterval(() => {
                controller.enqueue(encoder.encode(':keepalive\n\n'));
              }, 15_000);
              finish = setTimeout(() => {
                clearInterval(heartbeat);
                controller.enqueue(
                  encoder.encode(
                    `event: complete\ndata: ${JSON.stringify(complete)}\n\n`,
                  ),
                );
                controller.close();
              }, 370_000);
            },
            cancel() {
              clearInterval(heartbeat);
              clearTimeout(finish);
            },
          });
          return new HttpResponse(body, {
            headers: { 'Content-Type': 'text/event-stream' },
          });
        };
        server.use(
          http.post(`${apiUrl}${startPath}`, respond),
          http.get(`${apiUrl}${reconnectPath}`, respond),
        );
        const request =
          method === 'POST'
            ? start()
            : reconnect(apiUrl, token, jobId, { onProgress });
        const outcome = request.catch((error) => error);
        await jest.advanceTimersByTimeAsync(370_000);
        expect(await outcome).toBe(resultId);
        if (method === 'GET') {
          expect(onProgress).toHaveBeenCalledTimes(1);
          expect(onProgress).toHaveBeenCalledWith(progress);
        }
      },
    );

    it('exposes the existing ID and progress only for a matching running job', async () => {
      const message = '이미 진행 중인 작업이 있습니다.';
      const data = {
        code: 'JOB_ALREADY_RUNNING',
        jobId: resultId,
        jobType,
        jobStatus: 'RUNNING',
        ...progress,
      };
      const rejectStart = (body: typeof data | null) =>
        http.post(`${apiUrl}${startPath}`, () =>
          HttpResponse.json(
            { status: 409, message, data: body },
            { status: 409 },
          ),
        );
      server.use(rejectStart(data));
      await expect(start()).rejects.toMatchObject({
        status: 409,
        message,
        jobId: resultId,
        progress,
      });

      for (const conflict of [
        null,
        { ...data, code: 'OTHER' },
        { ...data, jobId: 'bad-id' },
        { ...data, jobStatus: 'FAILED' },
        { ...data, jobType: 'OTHER' },
      ]) {
        server.use(rejectStart(conflict));
        const request = start();
        await expect(request).rejects.toMatchObject({ status: 409 });
        await expect(request).rejects.not.toHaveProperty('jobId');
      }
    });

    it('resubscribes with the creation key and replays progress and the saved ID', async () => {
      const complete = { status: 200, message: '완료', data: resultData };
      const onProgress = jest.fn();
      const onComplete = jest.fn();
      const post = jest.fn();
      const get = jest.fn();
      server.use(
        http.post(`${apiUrl}${startPath}`, async ({ request }) => {
          post(request.headers.get('Idempotency-Key'), await request.json());
          return stream(progressEvent);
        }),
        http.get(`${apiUrl}${reconnectPath}`, ({ params, request }) => {
          get(params.jobId, request);
          return stream(
            `${progressEvent}event: complete\ndata: ${JSON.stringify(complete)}\n\n`,
          );
        }),
      );

      await expect(start()).rejects.toBeInstanceOf(interruption);
      await expect(
        reconnect(apiUrl, token, jobId, { onProgress, onComplete }),
      ).resolves.toBe(resultId);

      expect(post).toHaveBeenCalledTimes(1);
      expect(post).toHaveBeenCalledWith(jobId, payload);
      expect(get).toHaveBeenCalledTimes(1);
      const [requestedJobId, request] = get.mock.calls[0];
      expect(requestedJobId).toBe(jobId);
      expect(new URL(request.url).search).toBe('');
      expect(request.body).toBeNull();
      expect(request.headers.get('Idempotency-Key')).toBeNull();
      expect(request.headers.get('Last-Event-ID')).toBeNull();
      expect(request.headers.get('Authorization')).toBe(`Bearer ${token}`);
      expect(request.headers.get('Accept')).toBe('text/event-stream');
      expect(request.headers.get('Accept-Language')).toBe('ko');
      expect(request.headers.get('X-Client-Platform')).toBe('ios');
      expect(request.headers.get('X-App-Version')).toBe(appVersion);
      expect(onProgress).toHaveBeenCalledTimes(1);
      expect(onProgress).toHaveBeenCalledWith(progress);
      expect(onComplete).toHaveBeenCalledTimes(1);
      expect(onComplete).toHaveBeenCalledWith(complete);
    });

    it('surfaces HTTP 404 without starting a replacement job', async () => {
      const post = jest.fn();
      const missing = {
        status: 404,
        message: '재연결할 작업을 찾을 수 없습니다.',
        data: null,
      };
      server.use(
        http.post(`${apiUrl}${startPath}`, () => {
          post();
          return HttpResponse.error();
        }),
        http.get(`${apiUrl}${reconnectPath}`, () =>
          HttpResponse.json(missing, { status: 404 }),
        ),
      );

      await expect(reconnect(apiUrl, token, jobId, {})).rejects.toMatchObject({
        status: missing.status,
        message: missing.message,
      });
      expect(post).not.toHaveBeenCalled();
    });

    it('surfaces a replayed server error as the terminal outcome', async () => {
      const error = {
        status: 500,
        message: '작업 처리 중 오류가 발생했습니다.',
        data: null,
      };
      const onComplete = jest.fn();
      server.use(
        http.get(`${apiUrl}${reconnectPath}`, () =>
          stream(`event: error\ndata: ${JSON.stringify(error)}\n\n`),
        ),
      );

      const pending = reconnect(apiUrl, token, jobId, { onComplete });
      await expect(pending).rejects.toBeInstanceOf(ApiError);
      await expect(pending).rejects.not.toBeInstanceOf(interruption);
      await expect(pending).rejects.toMatchObject({
        status: error.status,
        message: error.message,
      });
      expect(onComplete).not.toHaveBeenCalled();
    });

    it('reports a connection interruption when replay ends without a terminal event', async () => {
      const onComplete = jest.fn();
      server.use(
        http.get(`${apiUrl}${reconnectPath}`, () => stream(progressEvent)),
      );

      await expect(
        reconnect(apiUrl, token, jobId, { onComplete }),
      ).rejects.toBeInstanceOf(interruption);
      expect(onComplete).not.toHaveBeenCalled();
    });

    it('retains the app update flow when replay is rejected with HTTP 426', async () => {
      const update = jest.fn();
      setVersionMismatchHandler(update);
      const error = {
        status: 426,
        message: '새 앱 버전이 필요합니다.',
        data: null,
      };
      server.use(
        http.get(`${apiUrl}${reconnectPath}`, () =>
          HttpResponse.json(error, { status: 426 }),
        ),
      );

      await expect(reconnect(apiUrl, token, jobId, {})).rejects.toBeInstanceOf(
        AppVersionMismatchError,
      );
      expect(update).toHaveBeenCalledTimes(1);
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          status: error.status,
          message: error.message,
        }),
      );
    });
  },
);

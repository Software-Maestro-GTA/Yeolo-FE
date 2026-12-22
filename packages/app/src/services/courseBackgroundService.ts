/**
 * @file courseBackgroundService.ts
 * @description Protects course generation with native execution and reconnects interrupted jobs before reporting failure.
 */
import { requireOptionalNativeModule } from 'expo';
import { randomUUID } from 'expo-crypto';
import { AppState, Platform } from 'react-native';
import {
  ApiError,
  JobAlreadyRunningError,
  JobStreamTerminalError,
  createCourseStreamApi,
  reconnectCourseGenerationStream,
  CourseStreamError,
  logger,
  type CourseStreamCallbacks,
  type CourseCreateRequest,
} from '@yeolo/common';
import { UI_STRINGS } from '../constants/strings';
import {
  clearPendingSseJob,
  isFinishedSseJob,
  readSseJobSession,
  savePendingSseJob,
} from './sseJobStorage';
import { adoptRunningSseJob, recoverSseJob, trackSseJob } from './sseRecovery';

interface CourseBackgroundModule {
  startAsync(
    jobId: string,
    title: string,
    message: string,
    channel: string,
  ): Promise<string>;
  updateAsync(
    jobId: string,
    message: string,
    completed: number,
    total: number,
  ): Promise<void>;
  finishAsync(jobId: string, success: boolean): Promise<void>;
  addListener(
    event: 'onExpired',
    listener: (event: { jobId: string }) => void,
  ): { remove(): void };
}

async function forgetCourseJob(userId: string | null, jobId: string) {
  if (!userId) return;
  try {
    await clearPendingSseJob('course', userId, jobId);
  } catch (error) {
    logger.warn('[CourseBackground] Could not clear the pending job:', error);
  }
}

/**
 * Subscribes to an existing course job and removes its local ID after a
 * definitive outcome. An interrupted subscription remains resumable.
 */
export async function reconnectPendingCourseStream(
  apiUrl: string,
  accessToken: string,
  userId: string | null,
  jobId: string,
  callbacks?: CourseStreamCallbacks,
  signal: AbortSignal = new AbortController().signal,
): Promise<string> {
  try {
    const courseId = await recoverSseJob(async () => {
      if (userId) {
        const session = await readSseJobSession();
        if (
          session.userId !== userId ||
          !session.accessToken ||
          signal.aborted
        ) {
          throw new Error(UI_STRINGS.COURSE_GENERATING.SESSION_CHANGED);
        }
        accessToken = session.accessToken;
      }
      return reconnectCourseGenerationStream(
        apiUrl,
        accessToken,
        jobId,
        callbacks,
        { signal },
      );
    }, signal);
    await forgetCourseJob(userId, jobId);
    return courseId;
  } catch (error) {
    if (isFinishedSseJob(error)) await forgetCourseJob(userId, jobId);
    throw error;
  }
}

/**
 * Starts one course job and resubscribes to it if the initial SSE disconnects.
 * @returns The saved course ID.
 * @throws The server error or the existing background interruption error if recovery fails.
 */
export async function createBackgroundCourseStreamApi(
  apiUrl: string,
  accessToken: string,
  payload: CourseCreateRequest,
  callbacks?: CourseStreamCallbacks & {
    onReconnect?: (job: 'requested' | 'adopted') => void;
  },
): Promise<string> {
  const jobId = randomUUID();
  const session = await readSseJobSession();
  const { userId } = session;
  const strings = UI_STRINGS.COURSE_GENERATING;
  if (session.accessToken && session.accessToken !== accessToken) {
    throw new Error(strings.SESSION_CHANGED);
  }
  let reconnecting = false;
  const owner = new AbortController();

  const start = async (
    streamCallbacks: CourseStreamCallbacks | undefined,
    signal: AbortSignal,
  ): Promise<string> => {
    if (userId) {
      const current = await readSseJobSession();
      if (current.userId !== userId || !current.accessToken) {
        throw new Error(strings.SESSION_CHANGED);
      }
      accessToken = current.accessToken;
      await savePendingSseJob('course', userId, jobId);
    }
    if (signal.aborted || owner.signal.aborted) {
      await forgetCourseJob(userId, jobId);
      throw new Error(strings.BACKGROUND_EXPIRED);
    }
    try {
      const courseId = await createCourseStreamApi(
        apiUrl,
        accessToken,
        payload,
        streamCallbacks,
        { signal, jobId },
      );
      await forgetCourseJob(userId, jobId);
      return courseId;
    } catch (error) {
      if (owner.signal.aborted) throw error;
      const interrupted =
        error instanceof CourseStreamError ||
        (signal.aborted && !(error instanceof ApiError));
      // Keep the native execution lease on the original ID until finishAsync.
      let resumeId = jobId;
      const adopted = error instanceof JobAlreadyRunningError;
      if (adopted) {
        resumeId = await adoptRunningSseJob(
          'course',
          userId,
          error,
          owner.signal,
        );
        if (error.progress) streamCallbacks?.onProgress?.(error.progress);
      } else if (!interrupted) {
        await forgetCourseJob(userId, jobId);
        throw error;
      }
      reconnecting = true;
      callbacks?.onReconnect?.(adopted ? 'adopted' : 'requested');
      // Native expiration cancels the POST stream, so the GET needs a fresh signal.
      return reconnectPendingCourseStream(
        apiUrl,
        accessToken,
        userId,
        resumeId,
        streamCallbacks,
        owner.signal,
      );
    }
  };

  if (Platform.OS === 'web') {
    const release = trackSseJob(userId, owner);
    return start(callbacks, owner.signal).finally(release);
  }
  const native = requireOptionalNativeModule<CourseBackgroundModule>(
    'YeoloCourseBackground',
  );
  if (!native) throw new Error(strings.BACKGROUND_UNAVAILABLE);

  const controller = new AbortController();
  const release = trackSseJob(userId, owner);
  const abortPost = () => controller.abort();
  owner.signal.addEventListener('abort', abortPost, { once: true });
  let expired = false;
  let completed = false;
  let units = 0;
  let mode = '';
  let wasBackgrounded = AppState.currentState === 'background';
  const appStateSubscription = AppState.addEventListener('change', (state) => {
    if (state === 'background') wasBackgrounded = true;
  });
  const subscription = native.addListener('onExpired', (event) => {
    if (event.jobId !== jobId || completed) return;
    expired = true;
    controller.abort();
  });

  try {
    try {
      mode = await native.startAsync(
        jobId,
        strings.BACKGROUND_TITLE,
        strings.BACKGROUND_MESSAGE,
        strings.BACKGROUND_CHANNEL,
      );
    } catch (error) {
      logger.error('[CourseBackground] Could not acquire execution:', error);
      throw new Error(strings.BACKGROUND_START_ERROR);
    }
    if (expired) throw new Error(strings.BACKGROUND_EXPIRED);
    logger.info('[CourseBackground] Started', jobId, Platform.OS, mode);
    const courseId = await start(
      {
        onProgress: (event) => {
          callbacks?.onProgress?.(event);
          if (expired) return;
          if (event.step === 'GENERATING_COURSE') units = 1;
          void native
            .updateAsync(jobId, event.message, units, 2)
            .catch((error) => {
              logger.warn(
                '[CourseBackground] Could not update progress:',
                error,
              );
            });
        },
        onComplete: (event) => {
          completed = true;
          callbacks?.onComplete?.(event);
        },
      },
      controller.signal,
    );
    completed = true;
    return courseId;
  } catch (error) {
    if (
      reconnecting &&
      wasBackgrounded &&
      !(error instanceof JobStreamTerminalError) &&
      (error instanceof CourseStreamError ||
        (error instanceof ApiError && error.status >= 500))
    ) {
      throw new CourseStreamError(
        500,
        strings.BACKGROUND_INTERRUPTED_MESSAGE,
        'background_interrupted',
      );
    }
    throw error;
  } finally {
    release();
    owner.signal.removeEventListener('abort', abortPost);
    subscription.remove();
    appStateSubscription.remove();
    // Cleanup failures must not overwrite the API outcome.
    try {
      await native.finishAsync(jobId, completed);
    } catch (error) {
      logger.error('[CourseBackground] Could not release execution:', error);
    }
    logger.info('[CourseBackground] Finished', jobId, completed);
  }
}

/**
 * @file sseRecovery.ts
 * @description Resumes existing SSE jobs in the foreground after network recovery, with bounded retries for transient GET failures.
 */
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { Alert, AppState } from 'react-native';
import {
  ApiError,
  CourseStreamError,
  type JobAlreadyRunningError,
  JobStreamTerminalError,
  TasteStreamError,
} from '@yeolo/common';
import { APP_CONFIG } from '../constants/config';
import { UI_STRINGS } from '../constants/strings';
import { savePendingSseJob, type JobKind } from './sseJobStorage';
import { waitForAppActive } from './waitForAppActive';

const runningJobs = new Map<AbortController, string | null>();

/**
 * Replaces the rejected POST's local key before reconnecting to the server's
 * active job. Explain that the new inputs did not change the existing job.
 * @param kind Account-scoped local storage namespace.
 * @param userId Current signed-in owner, when available.
 * @param job Validated 409 response from the start request.
 * @param signal Owner cancellation while waiting for the foreground.
 * @returns The ID to use for all subsequent GETs and cleanup.
 * @throws On persistence failure or cancellation.
 */
export async function adoptRunningSseJob(
  kind: JobKind,
  userId: string | null,
  job: JobAlreadyRunningError,
  signal: AbortSignal,
): Promise<string> {
  if (signal.aborted) throw new Error('SSE reconnection cancelled');
  if (userId) await savePendingSseJob(kind, userId, job.jobId);
  await waitForAppActive(signal);
  const strings =
    kind === 'course'
      ? UI_STRINGS.COURSE_GENERATING
      : UI_STRINGS.TASTE_ANALYSIS;
  Alert.alert(job.message, strings.ALREADY_RUNNING);
  return job.jobId;
}

/** Register an operation that survives screen changes until its owner signs out. */
export function trackSseJob(
  userId: string | null,
  controller: AbortController,
) {
  runningJobs.set(controller, userId);
  return () => runningJobs.delete(controller);
}

/** Cancel active requests, timers and network waits without deleting resumable job IDs. */
export function cancelSseJobs(userId: string | null): void {
  for (const [controller, owner] of runningJobs) {
    if (owner === userId) controller.abort();
  }
}

function offline(state: NetInfoState) {
  return state.isConnected === false || state.isInternetReachable === false;
}

// NetInfo may deliver the latest state synchronously during registration.
async function waitUntilOnline(signal: AbortSignal): Promise<void> {
  let unsubscribe: (() => void) | undefined;
  let foreground: ReturnType<typeof AppState.addEventListener> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      onAbort = () => reject(new Error('SSE reconnection cancelled'));
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
      const onChange = (state: NetInfoState) => {
        if (state.isConnected && !offline(state)) resolve();
      };
      unsubscribe = NetInfo.addEventListener(onChange);
      // iOS may miss network changes while the app is suspended.
      foreground = AppState.addEventListener('change', (state) => {
        if (state === 'active')
          void NetInfo.refresh().then(onChange, () => resolve());
      });
    });
  } finally {
    unsubscribe?.();
    foreground?.remove();
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

// Recheck the network on foreground entry and after each delay. A confirmed
// outage pauses the job and starts a new retry window when service returns.
async function waitForConnection(signal: AbortSignal): Promise<boolean> {
  await waitForAppActive(signal);
  const state = await NetInfo.refresh().catch(() => null);
  const disconnected = state !== null && offline(state);
  if (disconnected) await waitUntilOnline(signal);
  await waitForAppActive(signal);
  return disconnected;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new Error('SSE reconnection cancelled'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}

function transient(error: unknown): boolean {
  return (
    !(error instanceof JobStreamTerminalError) &&
    (error instanceof CourseStreamError ||
      error instanceof TasteStreamError ||
      (error instanceof ApiError &&
        (error.status === 408 || error.status >= 500)))
  );
}

/**
 * Run a single subscription at a time. Only a confirmed offline state blocks
 * the GET; a failed or inconclusive connectivity check lets the API decide.
 * @param subscribe GET for the original job, including a fresh session check.
 * @param signal Account or recovery cancellation.
 * @returns The completed course or taste profile ID.
 * @throws The final API error or cancellation.
 */
export async function recoverSseJob(
  subscribe: () => Promise<string>,
  signal: AbortSignal,
): Promise<string> {
  let retries = 0;
  await waitForConnection(signal);
  for (;;) {
    if (signal.aborted) throw new Error('SSE reconnection cancelled');
    try {
      return await subscribe();
    } catch (error) {
      if (signal.aborted || !transient(error)) throw error;
      if (await waitForConnection(signal)) {
        retries = 0;
        continue;
      }
      const ms = APP_CONFIG.SSE_RETRY_DELAYS_MS[retries];
      if (ms === undefined) throw error;
      retries++;
      await delay(ms, signal);
      if (await waitForConnection(signal)) retries = 0;
    }
  }
}

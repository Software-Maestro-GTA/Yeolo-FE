/**
 * @file sseJobStorage.ts
 * @description Stores unfinished SSE job IDs by account and job type.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ApiError,
  CourseStreamError,
  JobAlreadyRunningError,
  JobStreamTerminalError,
  TasteStreamError,
} from '@yeolo/common';

export type JobKind = 'course' | 'taste';

function storageKey(kind: JobKind, userId: string): string {
  return `sse-job:${kind}:${userId}`;
}

/** Reads the account and access token together before continuing a job. */
export async function readSseJobSession(): Promise<{
  userId: string | null;
  accessToken: string | null;
}> {
  const session = Object.fromEntries(
    await AsyncStorage.multiGet(['user', 'accessToken']),
  );
  const user = session.user
    ? (JSON.parse(session.user) as { userId?: string } | null)
    : null;
  return { userId: user?.userId || null, accessToken: session.accessToken };
}

const writes = new Map<string, Promise<void>>();

function writeJob(key: string, write: () => Promise<void>): Promise<void> {
  const pending = (writes.get(key) ?? Promise.resolve())
    .catch(() => undefined)
    .then(write);
  writes.set(key, pending);
  return pending.finally(() => {
    if (writes.get(key) === pending) writes.delete(key);
  });
}

/** Returns the account's unfinished job of the requested type, if any. */
export function readPendingSseJob(
  kind: JobKind,
  userId: string,
): Promise<string | null> {
  return AsyncStorage.getItem(storageKey(kind, userId));
}

/** Persists the job ID before the start request is sent. */
export function savePendingSseJob(
  kind: JobKind,
  userId: string,
  jobId: string,
): Promise<void> {
  const key = storageKey(kind, userId);
  return writeJob(key, () => AsyncStorage.setItem(key, jobId));
}

/** Clears the pending job if it still belongs to this execution. */
export function clearPendingSseJob(
  kind: JobKind,
  userId: string,
  jobId: string,
): Promise<void> {
  const key = storageKey(kind, userId);
  return writeJob(key, async () => {
    if ((await AsyncStorage.getItem(key)) === jobId) {
      await AsyncStorage.removeItem(key);
    }
  });
}

/** A server terminal event or a definitive rejection ends local recovery. */
export function isFinishedSseJob(error: unknown): boolean {
  if (
    error instanceof CourseStreamError ||
    error instanceof TasteStreamError ||
    error instanceof JobAlreadyRunningError
  ) {
    return false;
  }
  return (
    error instanceof JobStreamTerminalError ||
    (error instanceof ApiError && [400, 403, 404, 409].includes(error.status))
  );
}

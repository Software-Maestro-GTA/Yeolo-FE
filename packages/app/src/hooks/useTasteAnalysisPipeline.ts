/**
 * @file useTasteAnalysisPipeline.ts
 * @description Shares photo analysis across screen re-entry and resumes stored jobs over SSE.
 */
import { useState, useCallback, useEffect, useRef } from 'react';
import { randomUUID } from 'expo-crypto';
import {
  analyzeTastePreferenceStream,
  JobAlreadyRunningError,
  logger,
  reconnectTasteAnalysisStream,
  TasteStreamError,
  type TasteStreamFetcher,
  useTasteStore,
} from '@yeolo/common';
import { fetchPhotosWithExifData } from '../services/photoService';
import {
  clearPendingSseJob,
  isFinishedSseJob,
  readPendingSseJob,
  readSseJobSession,
  savePendingSseJob,
} from '../services/sseJobStorage';
import {
  adoptRunningSseJob,
  recoverSseJob,
  trackSseJob,
} from '../services/sseRecovery';
import { APP_CONFIG, UI_STRINGS } from '../constants';
import { appAnalyticsTracker } from '../analytics/firebaseTracker';

export type StepStatus = 'IDLE' | 'IN_PROGRESS' | 'COMPLETED';
type AnalysisAccessMode = 'full' | 'limited';

export interface ProgressState {
  step1Status: StepStatus;
  step2Status: StepStatus;
  step3Status: StepStatus;
  currentMessage: string;
}

export interface UseTasteAnalysisPipelineResult {
  runPipeline: (accessMode?: AnalysisAccessMode) => Promise<string | null>;
  isLoading: boolean;
  error: string | null;
  needsMorePhotos: boolean;
  reconnectFailed: boolean;
  progress: ProgressState;
}

type AnalysisSnapshot = Omit<UseTasteAnalysisPipelineResult, 'runPipeline'>;
interface AnalysisRun {
  token: string;
  userId: string | null;
  controller: AbortController;
  snapshot: AnalysisSnapshot;
  listeners: Set<(snapshot: AnalysisSnapshot) => void>;
  promise: Promise<string | null>;
}

const initialSnapshot: AnalysisSnapshot = {
  isLoading: false,
  error: null,
  needsMorePhotos: false,
  reconnectFailed: false,
  progress: {
    step1Status: 'IDLE',
    step2Status: 'IDLE',
    step3Status: 'IDLE',
    currentMessage: '분석 준비 중입니다.',
  },
};

// Screen re-entry attaches to the same collection or subscription in this process.
let activeRun: AnalysisRun | undefined;

function updateRun(run: AnalysisRun, update: Partial<AnalysisSnapshot>) {
  run.snapshot = { ...run.snapshot, ...update };
  run.listeners.forEach((listener) => listener(run.snapshot));
}

function startRun(
  token: string,
  userId: string | null,
  accessMode: AnalysisAccessMode,
): AnalysisRun {
  const run: AnalysisRun = {
    token,
    userId,
    controller: new AbortController(),
    snapshot: {
      ...initialSnapshot,
      isLoading: true,
    },
    listeners: new Set(),
    promise: Promise.resolve(null),
  };
  activeRun = run;
  const track = appAnalyticsTracker.captureEventLogger();
  useTasteStore.getState().resetTasteState();
  const unsubscribe = useTasteStore.subscribe((state) => {
    if (!state.isAnalyzing || !state.progressStep) return;
    const current = run.snapshot.progress;
    const analyzing =
      state.progressStep === 'ANALYZING_PREFERENCE' ||
      current.step3Status === 'IN_PROGRESS';
    const preprocessing = state.progressStep === 'PREPROCESSING_IMAGE_METADATA';
    updateRun(run, {
      progress: {
        step1Status: 'COMPLETED',
        step2Status: analyzing
          ? 'COMPLETED'
          : preprocessing
            ? 'IN_PROGRESS'
            : current.step2Status,
        step3Status: analyzing
          ? 'IN_PROGRESS'
          : preprocessing
            ? 'IDLE'
            : current.step3Status,
        currentMessage: state.progressMessage || current.currentMessage,
      },
    });
  });
  run.promise = (async () => {
    let completed = false;
    let startedHere = false;
    const { signal } = run.controller;
    const release = trackSseJob(userId, run.controller);
    try {
      const pendingJobId = userId
        ? await readPendingSseJob('taste', userId)
        : null;
      let images: Awaited<ReturnType<typeof fetchPhotosWithExifData>> = [];
      if (!pendingJobId) {
        startedHere = true;
        track('taste_analysis_start', { access_mode: accessMode });
        updateRun(run, {
          progress: {
            ...initialSnapshot.progress,
            step1Status: 'IN_PROGRESS',
            currentMessage:
              '사진 데이터의 위치 및 시간 메타데이터를 추출 중입니다.',
          },
        });
        images = await fetchPhotosWithExifData();
      }
      if (signal.aborted || run.listeners.size === 0) return null;

      if (!pendingJobId) {
        updateRun(run, {
          progress: {
            step1Status: 'COMPLETED',
            step2Status: 'IN_PROGRESS',
            step3Status: 'IDLE',
            currentMessage:
              '메타데이터 추출 완료. 장소 정보 수집을 시작합니다.',
          },
        });
      }

      const apiUrl =
        process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL;
      let jobId = pendingJobId ?? randomUUID();
      const clearJob = async () => {
        if (userId) {
          await clearPendingSseJob('taste', userId, jobId).catch((error) => {
            logger.warn(
              '[TasteAnalysis] Could not clear the pending job:',
              error,
            );
          });
        }
      };
      let reconnecting = false;
      const fetcher: TasteStreamFetcher = async (
        url,
        accessToken,
        payload,
        callbacks,
      ) => {
        const getSessionToken = async () => {
          if (!userId) return accessToken;
          const { userId: currentUserId, accessToken: currentToken } =
            await readSseJobSession();
          if (signal.aborted || currentUserId !== userId || !currentToken) {
            throw new Error(UI_STRINGS.TASTE_ANALYSIS.SESSION_CHANGED);
          }
          return currentToken;
        };
        const reconnect = async (conflict?: JobAlreadyRunningError) => {
          reconnecting = true;
          if (conflict) {
            jobId = await adoptRunningSseJob('taste', userId, conflict, signal);
          }
          if (conflict?.progress) {
            callbacks.onProgress?.(conflict.progress);
          } else {
            updateRun(run, {
              progress: {
                ...run.snapshot.progress,
                step1Status: 'COMPLETED',
                currentMessage: UI_STRINGS.TASTE_ANALYSIS.RECONNECTING,
              },
            });
          }
          return recoverSseJob(
            async () =>
              reconnectTasteAnalysisStream(
                url,
                await getSessionToken(),
                jobId,
                callbacks,
                { signal },
              ),
            signal,
          );
        };

        let posted = false;
        try {
          if (pendingJobId) return await reconnect();

          if (userId) await savePendingSseJob('taste', userId, jobId);
          const startToken = await getSessionToken();
          if (signal.aborted || run.listeners.size === 0) {
            throw new Error(UI_STRINGS.TASTE_ANALYSIS.SESSION_CHANGED);
          }
          posted = true;
          try {
            return await analyzeTastePreferenceStream(
              url,
              startToken,
              payload,
              callbacks,
              {
                jobId,
                signal,
              },
            );
          } catch (error) {
            if (signal.aborted) throw error;
            if (error instanceof JobAlreadyRunningError)
              return await reconnect(error);
            if (error instanceof TasteStreamError) return await reconnect();
            throw error;
          }
        } catch (error) {
          if ((!pendingJobId && !posted) || isFinishedSseJob(error)) {
            await clearJob();
          }
          throw error;
        }
      };
      const profileId = await useTasteStore
        .getState()
        .analyzeTaste(apiUrl, token, { images }, fetcher);
      if (!profileId) {
        const { error, errorCode } = useTasteStore.getState();
        updateRun(run, {
          needsMorePhotos:
            errorCode === 400 &&
            error === '분석 가능한 이미지 메타데이터가 부족합니다.',
          reconnectFailed: reconnecting,
          error:
            error ||
            '사진 분석 결과를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.',
        });
        return null;
      }
      updateRun(run, {
        progress: {
          step1Status: 'COMPLETED',
          step2Status: 'COMPLETED',
          step3Status: 'COMPLETED',
          currentMessage: '사용자 취향 분석 완료!',
        },
      });
      completed = true;
      if (run.listeners.size > 0) await clearJob();
      return profileId;
    } catch (error: unknown) {
      updateRun(run, {
        needsMorePhotos:
          error instanceof Error &&
          [
            UI_STRINGS.TASTE_ANALYSIS.NO_PHOTOS_ERROR,
            UI_STRINGS.TASTE_ANALYSIS.NO_EXIF_ERROR,
            UI_STRINGS.TASTE_ANALYSIS.INSUFFICIENT_PHOTOS_ERROR,
            UI_STRINGS.TASTE_ANALYSIS.LIMITED_PHOTOS_ERROR,
          ].some((message) => message === error.message),
        error:
          error instanceof Error
            ? error.message
            : '사진 분석 중 오류가 발생했습니다.',
      });
      return null;
    } finally {
      if (startedHere && run.listeners.size > 0) {
        const outcome = completed
          ? 'success'
          : run.snapshot.needsMorePhotos
            ? 'insufficient_photos'
            : 'failed';
        track('taste_analysis_result', { access_mode: accessMode, outcome });
      }
      release();
      unsubscribe();
      updateRun(run, { isLoading: false });
      if (activeRun === run) activeRun = undefined;
    }
  })();
  return run;
}

/**
 * Returns progress and a shared analysis result; unmount detaches the consumer.
 * If every consumer leaves during collection, the subsequent server request is skipped.
 * An already-started server request completes once and can be resumed on re-entry.
 */
export function useTasteAnalysisPipeline(): UseTasteAnalysisPipelineResult {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const mounted = useRef(true);
  const requestId = useRef(0);
  const detach = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestId.current++;
      detach.current?.();
    };
  }, []);

  const runPipeline = useCallback(
    async (accessMode: AnalysisAccessMode = 'full'): Promise<string | null> => {
      const id = ++requestId.current;
      const isCurrent = () => mounted.current && requestId.current === id;
      detach.current?.();
      setSnapshot({ ...initialSnapshot, isLoading: true });
      try {
        const { accessToken: storedToken, userId } = await readSseJobSession();
        const token = storedToken ?? '';
        if (!isCurrent()) return null;
        // Never attach another signed-in user's screen to an older request.
        while (
          activeRun &&
          (activeRun.userId !== userId ||
            (!userId && activeRun.token !== token))
        ) {
          activeRun.controller.abort();
          await activeRun.promise;
          if (!isCurrent()) return null;
        }
        const run = activeRun ?? startRun(token, userId, accessMode);
        const listener = (next: AnalysisSnapshot) => {
          if (isCurrent()) setSnapshot(next);
        };
        run.listeners.add(listener);
        detach.current = () => run.listeners.delete(listener);
        listener(run.snapshot);
        const result = await run.promise;
        run.listeners.delete(listener);
        return isCurrent() ? result : null;
      } catch (error: unknown) {
        if (isCurrent())
          setSnapshot({
            ...initialSnapshot,
            error:
              error instanceof Error
                ? error.message
                : '사진 분석 중 오류가 발생했습니다.',
          });
        return null;
      }
    },
    [],
  );

  return { ...snapshot, runPipeline };
}

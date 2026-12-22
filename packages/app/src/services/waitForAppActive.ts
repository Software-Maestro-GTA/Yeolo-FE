/**
 * @file waitForAppActive.ts
 * @description Defers stream reconnection while the native app is backgrounded.
 */
import { AppState } from 'react-native';

/** Waits for the next active state when suspended; abort cancels the wait. */
export async function waitForAppActive(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw new Error('SSE reconnection cancelled');
  if (AppState.currentState !== 'background') return;

  await new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      subscription.remove();
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      cleanup();
      reject(new Error('SSE reconnection cancelled'));
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      cleanup();
      resolve();
    });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

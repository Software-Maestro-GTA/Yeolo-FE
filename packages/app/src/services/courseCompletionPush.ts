/**
 * @file courseCompletionPush.ts
 * @description Routes FCM course notifications and manages the signed-in device registration.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AuthorizationStatus,
  deleteToken,
  getInitialNotification,
  getMessaging,
  getToken,
  isDeviceRegisteredForRemoteMessages,
  onNotificationOpenedApp,
  onTokenRefresh,
  registerDeviceForRemoteMessages,
  requestPermission,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { PermissionsAndroid, Platform } from 'react-native';
import { createHttpClient, logger } from '@yeolo/common';
import { APP_CONFIG } from '../constants/config';

const COURSE_COMPLETION_TYPE = 'course_generation_completed';
const COURSE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export interface CourseNotificationOpen {
  courseId: string;
  userId: string;
}

let initialNotification: Promise<RemoteMessage | null> | undefined;
let activeRegistration: AbortController | undefined;
let tokenRevocation: Promise<void> | undefined;

function isNative(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

/** Subscribes to notification taps from a stopped or backgrounded app. */
export function listenForCourseNotificationOpens(
  openCourse: (open: CourseNotificationOpen) => void,
): (() => void) | undefined {
  if (!isNative()) return;
  let active = true;
  let receivedTap = false;
  const seenMessages = new Set<string>();
  const open = (message: RemoteMessage | null) => {
    const data = message?.data;
    if (
      !active ||
      data?.type !== COURSE_COMPLETION_TYPE ||
      typeof data.courseId !== 'string' ||
      !COURSE_ID.test(data.courseId) ||
      typeof data.userId !== 'string' ||
      !data.userId
    ) {
      return;
    }
    if (message?.messageId) {
      if (seenMessages.has(message.messageId)) return;
      seenMessages.add(message.messageId);
    }
    receivedTap = true;
    openCourse({ courseId: data.courseId, userId: data.userId });
  };

  try {
    const messaging = getMessaging();
    const unsubscribe = onNotificationOpenedApp(messaging, open);
    // Native reads consume the initial tap. Share the pending read if the
    // navigation root remounts before the result comes back.
    initialNotification ??= Promise.resolve().then(() =>
      getInitialNotification(messaging),
    );
    void initialNotification
      .then((message) => {
        if (!active) return;
        initialNotification = undefined;
        if (!receivedTap) open(message);
      })
      .catch(() => {
        initialNotification = undefined;
        logger.warn('[CoursePush] Could not read the launch notification');
      });
    return () => {
      active = false;
      unsubscribe();
    };
  } catch {
    logger.warn('[CoursePush] Notification listener unavailable');
  }
}

async function allowNotifications(
  messaging: ReturnType<typeof getMessaging>,
): Promise<boolean> {
  if (Platform.OS === 'ios') {
    const status = await requestPermission(messaging);
    return (
      status === AuthorizationStatus.AUTHORIZED ||
      status === AuthorizationStatus.PROVISIONAL
    );
  }
  if (Number(Platform.Version) < 33) return true;
  const status = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  );
  return status === PermissionsAndroid.RESULTS.GRANTED;
}

/** Registers and refreshes the Firebase token when a registration API is configured. */
export function registerCoursePushDevice(
  userId: string,
): (() => void) | undefined {
  const path = process.env.EXPO_PUBLIC_PUSH_REGISTRATION_PATH?.trim();
  if (!isNative() || !path || !/^\/?api\/[\w/-]+$/.test(path)) return;

  const controller = new AbortController();
  const { signal } = controller;
  activeRegistration?.abort();
  activeRegistration = controller;
  const platform = Platform.OS;
  let unsubscribe: (() => void) | undefined;
  let refreshed = false;
  let pending = Promise.resolve();
  const syncToken = (token: string) => {
    pending = pending
      .then(async () => {
        if (signal.aborted) return;
        const session = Object.fromEntries(
          await AsyncStorage.multiGet(['user', 'accessToken']),
        );
        const owner = session.user ? JSON.parse(session.user)?.userId : null;
        if (signal.aborted || owner !== userId || !session.accessToken) return;
        const client = createHttpClient(
          process.env.EXPO_PUBLIC_API_URL || APP_CONFIG.DEFAULT_API_URL,
          { retry: 0 },
        );
        const response = await client.put(path.replace(/^\//, ''), {
          headers: { Authorization: `Bearer ${session.accessToken}` },
          json: { token, platform },
          signal,
        });
        if (!response.ok) {
          logger.warn(
            '[CoursePush] Device registration returned',
            response.status,
          );
        }
      })
      .catch(() => {
        if (!signal.aborted)
          logger.warn('[CoursePush] Device registration failed');
      });
  };

  const register = async () => {
    await tokenRevocation;
    if (signal.aborted) return;
    const messaging = getMessaging();
    if (!(await allowNotifications(messaging)) || signal.aborted) return;
    if (
      Platform.OS === 'ios' &&
      !isDeviceRegisteredForRemoteMessages(messaging)
    ) {
      await registerDeviceForRemoteMessages(messaging);
    }
    if (signal.aborted) return;
    unsubscribe = onTokenRefresh(messaging, (token) => {
      refreshed = true;
      syncToken(token);
    });
    const token = await getToken(messaging);
    if (!refreshed) syncToken(token);
  };

  void register().catch(() => {
    if (!signal.aborted)
      logger.warn('[CoursePush] Could not initialize Firebase Messaging');
  });
  return () => {
    controller.abort();
    if (activeRegistration === controller) activeRegistration = undefined;
    unsubscribe?.();
  };
}

/** Stops registration and invalidates the current device token when signing out. */
export function revokeCoursePushDevice(): void {
  if (!isNative() || !process.env.EXPO_PUBLIC_PUSH_REGISTRATION_PATH?.trim())
    return;
  activeRegistration?.abort();
  tokenRevocation ??= Promise.resolve()
    .then(() => deleteToken(getMessaging()))
    .catch(() =>
      logger.warn('[CoursePush] Could not revoke the Firebase token'),
    )
    .finally(() => {
      tokenRevocation = undefined;
    });
}

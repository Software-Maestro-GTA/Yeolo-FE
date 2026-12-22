/**
 * @jest-environment node
 * @file courseCompletionPush.test.ts
 * @description Verifies account-scoped FCM token registration and token refresh against a mocked backend.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  deleteToken,
  getToken,
  onTokenRefresh,
  requestPermission,
} from '@react-native-firebase/messaging';
import { waitFor } from '@testing-library/react-native';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  registerCoursePushDevice,
  revokeCoursePushDevice,
} from '../src/services/courseCompletionPush';

const server = setupServer();
const previousApiUrl = process.env.EXPO_PUBLIC_API_URL;
const previousRegistrationPath = process.env.EXPO_PUBLIC_PUSH_REGISTRATION_PATH;
let stop: (() => void) | undefined;

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.test';
  process.env.EXPO_PUBLIC_PUSH_REGISTRATION_PATH = '/api/device-registration';
  await AsyncStorage.multiSet([
    ['user', JSON.stringify({ userId: 'owner' })],
    ['accessToken', 'owner-session'],
  ]);
});
afterEach(async () => {
  stop?.();
  stop = undefined;
  server.resetHandlers();
  await AsyncStorage.multiRemove(['user', 'accessToken']);
  if (previousApiUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = previousApiUrl;
  if (previousRegistrationPath === undefined)
    delete process.env.EXPO_PUBLIC_PUSH_REGISTRATION_PATH;
  else
    process.env.EXPO_PUBLIC_PUSH_REGISTRATION_PATH = previousRegistrationPath;
  jest.clearAllMocks();
});

it('registers the initial and refreshed token for the signed-in owner', async () => {
  const received: unknown[] = [];
  server.use(
    http.put(
      'https://api.test/api/device-registration',
      async ({ request }) => {
        received.push([
          request.headers.get('authorization'),
          await request.json(),
        ]);
        return new HttpResponse(null, { status: 204 });
      },
    ),
  );
  let refresh: (token: string) => void = () => {};
  const unsubscribe = jest.fn();
  jest.mocked(onTokenRefresh).mockImplementationOnce((_messaging, callback) => {
    refresh = callback;
    return unsubscribe;
  });
  jest.mocked(getToken).mockResolvedValueOnce('initial-device');

  stop = registerCoursePushDevice('owner');
  await waitFor(() =>
    expect(received).toEqual([
      ['Bearer owner-session', { token: 'initial-device', platform: 'ios' }],
    ]),
  );
  refresh('new-device');
  await waitFor(() =>
    expect(received.at(-1)).toEqual([
      'Bearer owner-session',
      { token: 'new-device', platform: 'ios' },
    ]),
  );

  revokeCoursePushDevice();
  await waitFor(() => expect(deleteToken).toHaveBeenCalledTimes(1));
  stop?.();
  stop = undefined;
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

it('leaves token collection disabled when no registration path is configured', async () => {
  delete process.env.EXPO_PUBLIC_PUSH_REGISTRATION_PATH;
  expect(registerCoursePushDevice('owner')).toBeUndefined();
  expect(requestPermission).not.toHaveBeenCalled();
  expect(getToken).not.toHaveBeenCalled();
});

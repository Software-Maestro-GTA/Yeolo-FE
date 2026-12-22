/**
 * @file AuthContext.test.tsx
 * @description Validates login, session recovery, expiry and logout against the MSW auth API.
 * @jest-environment-options {"customExportConditions":["node","node-addons"]}
 */
import React from 'react';
import { Alert, AppState, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from './test-utils';
import { notifyUnauthorized } from '../src/services/authService';
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { logEvent, setUserId } from '@react-native-firebase/analytics';
import { analyticsService } from '@yeolo/common';
import { appAnalyticsTracker } from '../src/analytics/firebaseTracker';

import { AuthProvider, AuthContext } from '../src/context/AuthContext';
import { server } from './mocks/server';
import { http, HttpResponse } from 'msw';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  analyticsService.registerTracker(appAnalyticsTracker);
  server.use(
    http.post('*/api/auth/google', () =>
      HttpResponse.json({
        status: 200,
        message: '로그인 성공',
        data: {
          user: {
            userId: '550e8400-e29b-41d4-a716-446655440000',
            provider: 'google',
            email: 'user@gmail.com',
            displayName: '최고민수',
            profileImageUrl: 'https://lh3.googleusercontent.com/avatar',
            status: 'active',
            lastLoginAt: '2026-07-16T11:00:00Z',
          },
          doOnboarding: true,
          recentCourseId: '550e8400-e29b-41d4-a716-446655440030',
          accessToken: 'mock-access-token',
          refreshToken: 'mock-refresh-token',
        },
      }),
    ),
    http.post('*/api/auth/logout', () =>
      HttpResponse.json({ status: 200, message: '로그아웃 성공', data: null }),
    ),
    http.post('*/api/auth/logout-all', () =>
      HttpResponse.json({
        status: 200,
        message: '전체 기기 로그아웃 성공',
        data: null,
      }),
    ),
  );
});

afterEach(() => {
  server.resetHandlers();
  analyticsService.unregisterTracker(appAnalyticsTracker);
  jest.restoreAllMocks();
});

afterAll(() => server.close());

describe('AuthContext', () => {
  const createWrapper = (queryClient = createTestQueryClient()) => {
    return ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    );
  };

  it('기본 상태는 비인증 상태(isAuthenticated: false)여야 한다', async () => {
    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('keeps the context value stable when a parent renders with the same session', async () => {
    const { result, rerender } = await renderHook(
      () => React.useContext(AuthContext)!,
      {
        wrapper: createWrapper(),
      },
    );
    const session = result.current;
    await rerender({});
    expect(result.current).toBe(session);
  });

  it('loginWithGoogle 호출 시 인가 코드를 서버에 전송하고 성공하면 사용자 정보와 토큰을 저장해야 한다', async () => {
    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let res: any;
    await act(async () => {
      res = await result.current.loginWithGoogle('mock-code');
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user?.displayName).toBe('최고민수');
    expect(result.current.recentCourseId).toBe(
      '550e8400-e29b-41d4-a716-446655440030',
    );
    expect(result.current.hasCompletedOnboarding).toBe(false);
    expect(res?.doOnboarding).toBe(true);
    expect(res?.recentCourseId).toBe('550e8400-e29b-41d4-a716-446655440030');
    expect(await AsyncStorage.getItem('recentCourseId')).toBe(
      '550e8400-e29b-41d4-a716-446655440030',
    );
    expect(await AsyncStorage.getItem('hasCompletedOnboarding')).toBe('false');
    expect(logEvent).toHaveBeenCalledWith(expect.anything(), 'login', {
      method: 'google',
    });
    const identityCall = jest
      .mocked(setUserId)
      .mock.calls.findIndex(([, id]) => id === result.current.user?.userId);
    const loginCall = jest
      .mocked(logEvent)
      .mock.calls.findIndex(([, name]) => name === 'login');
    expect(identityCall).toBeGreaterThanOrEqual(0);
    expect(
      jest.mocked(setUserId).mock.invocationCallOrder[identityCall],
    ).toBeLessThan(jest.mocked(logEvent).mock.invocationCallOrder[loginCall]);

    jest
      .mocked(AsyncStorage.setItem)
      .mockRejectedValueOnce(new Error('disk unavailable'));
    await act(async () => {
      await expect(
        result.current.setHasCompletedOnboarding?.(true, 'photo'),
      ).rejects.toThrow('disk unavailable');
    });
    expect(await AsyncStorage.getItem('hasCompletedOnboarding')).toBe('false');
    expect(logEvent).not.toHaveBeenCalledWith(
      expect.anything(),
      'tutorial_complete',
      expect.anything(),
    );
    await act(async () => {
      const complete = result.current.setHasCompletedOnboarding!;
      await Promise.all([complete(true), complete(true)]);
    });
    expect(await AsyncStorage.getItem('hasCompletedOnboarding')).toBe('true');
    expect(
      jest
        .mocked(logEvent)
        .mock.calls.filter(([, name]) => name === 'tutorial_complete'),
    ).toEqual([[expect.anything(), 'tutorial_complete', { method: 'photo' }]]);
  });

  it('loginWithApple 호출 시 인가 코드를 서버에 전송하고 성공하면 사용자 정보와 토큰, recentCourseId를 저장해야 한다', async () => {
    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let res: any;
    await act(async () => {
      res = await result.current.loginWithApple({
        code: 'mock-apple-code',
        idToken: 'mock-apple-id-token',
      });
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user?.displayName).toBe('Apple User');
    expect(result.current.user?.provider).toBe('apple');
    expect(result.current.recentCourseId).toBe(
      '550e8400-e29b-41d4-a716-446655440030',
    );
    expect(result.current.hasCompletedOnboarding).toBe(true);
    expect(res?.recentCourseId).toBe('550e8400-e29b-41d4-a716-446655440030');
    expect(await AsyncStorage.getItem('recentCourseId')).toBe(
      '550e8400-e29b-41d4-a716-446655440030',
    );
    expect(await AsyncStorage.getItem('hasCompletedOnboarding')).toBe('true');
    expect(logEvent).toHaveBeenCalledWith(expect.anything(), 'login', {
      method: 'apple',
    });
    await act(async () => {
      await result.current.setHasCompletedOnboarding?.(true, 'photo');
    });
    expect(logEvent).not.toHaveBeenCalledWith(
      expect.anything(),
      'tutorial_complete',
      expect.anything(),
    );
  });

  it('loginWithGoogle 호출 시 서버가 에러를 반환하면 로그인이 실패하고 세션 정리(signOut)가 수행되어야 한다', async () => {
    const {
      GoogleSignin,
    } = require('@react-native-google-signin/google-signin');
    const signOutSpy = jest.spyOn(GoogleSignin, 'signOut');
    server.use(
      http.post('*/api/auth/google', () =>
        HttpResponse.json(
          {
            status: 400,
            message: '인가 코드가 유효하지 않습니다.',
            data: null,
          },
          { status: 400 },
        ),
      ),
    );

    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await expect(
        result.current.loginWithGoogle('invalid-code'),
      ).rejects.toThrow('인가 코드가 유효하지 않습니다.');
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
    expect(signOutSpy).toHaveBeenCalled();
  });

  it('기존에 저장된 세션 복원 시 AsyncStorage의 recentCourseId 및 hasCompletedOnboarding을 복원해야 한다', async () => {
    await AsyncStorage.setItem('accessToken', 'mock-valid-token');
    await AsyncStorage.setItem('refreshToken', 'mock-valid-refresh-token');
    await AsyncStorage.setItem(
      'user',
      JSON.stringify({ userId: 'u1', email: 'test@example.com' }),
    );
    await AsyncStorage.setItem(
      'recentCourseId',
      '550e8400-e29b-41d4-a716-446655440030',
    );
    await AsyncStorage.setItem('hasCompletedOnboarding', 'false');

    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.recentCourseId).toBe(
      '550e8400-e29b-41d4-a716-446655440030',
    );
    expect(result.current.hasCompletedOnboarding).toBe(false);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('setHasCompletedOnboarding 호출 시 상태와 AsyncStorage가 업데이트되어야 한다', async () => {
    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.setHasCompletedOnboarding?.(true);
    });

    expect(result.current.hasCompletedOnboarding).toBe(true);
    expect(await AsyncStorage.getItem('hasCompletedOnboarding')).toBe('true');
  });

  it('resetAuthState 호출 시 recentCourseId, hasCompletedOnboarding 및 세션 데이터가 모두 초기화되어야 한다', async () => {
    await AsyncStorage.setItem('accessToken', 'mock-token');
    await AsyncStorage.setItem('refreshToken', 'mock-refresh-token');
    await AsyncStorage.setItem(
      'user',
      JSON.stringify({ userId: 'u1', email: 'test@example.com' }),
    );
    await AsyncStorage.setItem(
      'recentCourseId',
      '550e8400-e29b-41d4-a716-446655440030',
    );
    await AsyncStorage.setItem('hasCompletedOnboarding', 'false');

    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.recentCourseId).toBe(
      '550e8400-e29b-41d4-a716-446655440030',
    );
    expect(result.current.hasCompletedOnboarding).toBe(false);

    await act(async () => {
      await result.current.resetAuthState?.();
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.recentCourseId).toBeNull();
    expect(result.current.hasCompletedOnboarding).toBeNull();
    expect(await AsyncStorage.getItem('recentCourseId')).toBeNull();
    expect(await AsyncStorage.getItem('hasCompletedOnboarding')).toBeNull();
  });

  it('401 Unauthorized 이벤트(notifyUnauthorized) 발생 시 토큰을 비우고 비인증 상태로 초기화되어야 한다', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await AsyncStorage.setItem('recentCourseId', 'course');
    await AsyncStorage.setItem('hasCompletedOnboarding', 'true');
    await AsyncStorage.setItem('accessToken', 'mock-expired-token');
    await AsyncStorage.setItem('refreshToken', 'mock-refresh-token');
    await AsyncStorage.setItem(
      'user',
      JSON.stringify({ userId: 'u1', email: 'test@example.com' }),
    );

    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.isAuthenticated).toBe(true);

    await act(async () => {
      await Promise.all([notifyUnauthorized(), notifyUnauthorized()]);
      await notifyUnauthorized();
    });

    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining('다시 로그인'),
    );
    expect(await AsyncStorage.getItem('recentCourseId')).toBeNull();
    expect(await AsyncStorage.getItem('hasCompletedOnboarding')).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
    expect(await AsyncStorage.getItem('accessToken')).toBeNull();
  });

  it.each([401, 500, 426])(
    '복원 중 토큰 재발급이 %i이면 인증 만료일 때만 로그인 정보를 지운다',
    async (status) => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      await AsyncStorage.multiSet([
        ['accessToken', 'session-token'],
        ['refreshToken', 'session-refresh'],
        ['user', JSON.stringify({ userId: 'me' })],
        ['recentCourseId', 'course'],
        ['hasCompletedOnboarding', 'true'],
      ]);
      server.use(
        http.post('*/api/auth/refresh', () =>
          HttpResponse.json({ status, data: null }, { status }),
        ),
      );
      const { result } = await renderHook(
        () => React.useContext(AuthContext)!,
        {
          wrapper: createWrapper(),
        },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.isAuthenticated).toBe(status !== 401);
      expect(alert).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
      expect(await AsyncStorage.getItem('refreshToken')).toBe(
        status === 401 ? null : 'session-refresh',
      );
    },
  );

  it.each([
    [401, 'SESSION_REVOKED', true, 0],
    [401, 'ACCOUNT_WITHDRAWN', true, 0],
    [401, undefined, true, 1],
    [401, 'ACCESS_TOKEN_EXPIRED', false, 1],
    [503, undefined, false, 0],
    [0, undefined, false, 0],
  ] as const)(
    '백그라운드 복귀 시 세션을 한 번만 확인한다 (%i, %s)',
    async (status, code, expired, refreshCount) => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const listeners = new Set<(s: AppStateStatus) => void>();
      jest.spyOn(AppState, 'addEventListener').mockImplementation((_, fn) => {
        listeners.add(fn);
        return { remove: () => listeners.delete(fn) };
      });
      const calls: string[] = [];
      const refresh = jest.fn();
      server.use(
        http.get('*/api/users/me/language', ({ request }) => {
          const auth = request.headers.get('authorization')!;
          calls.push(auth);
          if (auth === 'Bearer rotated')
            return HttpResponse.json({ status: 200 });
          if (!status) return HttpResponse.error();
          return HttpResponse.json(
            { status, data: code ? { code } : null },
            { status },
          );
        }),
        http.post('*/api/auth/refresh', () => {
          refresh();
          return code === 'ACCESS_TOKEN_EXPIRED'
            ? HttpResponse.json({
                status: 200,
                data: { accessToken: 'rotated', refreshToken: 'new' },
              })
            : HttpResponse.json({ status: 401, data: null }, { status: 401 });
        }),
      );
      const { result } = await renderHook(
        () => React.useContext(AuthContext)!,
        {
          wrapper: createWrapper(),
        },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      function resume() {
        for (const listener of listeners) {
          listener('background');
          listener('inactive');
          listener('active');
        }
      }
      await act(async () => {
        resume();
      });
      await act(async () => {
        await result.current.loginWithGoogle('code');
      });
      expect(calls).toEqual([]);
      await act(async () => {
        resume();
        resume();
      });
      await waitFor(() => {
        expect(calls).toEqual(
          code === 'ACCESS_TOKEN_EXPIRED'
            ? ['Bearer mock-access-token', 'Bearer rotated']
            : ['Bearer mock-access-token'],
        );
        expect(result.current.isAuthenticated).toBe(!expired);
      });
      expect(refresh).toHaveBeenCalledTimes(refreshCount);
      expect(alert).toHaveBeenCalledTimes(expired ? 1 : 0);
      expect(await AsyncStorage.getItem('accessToken')).toBe(
        expired
          ? null
          : code === 'ACCESS_TOKEN_EXPIRED'
            ? 'rotated'
            : 'mock-access-token',
      );
    },
  );

  it('앱 시작 중 만료된 세션을 늦은 갱신 응답으로 복구하지 않는다', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await AsyncStorage.multiSet([
      ['accessToken', 'startup-token'],
      ['refreshToken', 'startup-refresh'],
      ['user', JSON.stringify({ userId: 'me' })],
    ]);
    server.use(
      http.post('*/api/auth/refresh', async () => {
        await notifyUnauthorized();
        return HttpResponse.json({
          status: 200,
          message: '토큰 재발급 성공',
          data: { accessToken: 'late-token', refreshToken: 'late-refresh' },
        });
      }),
    );
    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
    expect(await AsyncStorage.getItem('refreshToken')).toBeNull();
  });

  it('전체 기기 로그아웃 후 같은 계정으로 새 세션을 시작할 수 있다', async () => {
    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });
    await act(async () => {
      await result.current.loginWithGoogle('first-code');
    });
    const userId = result.current.user?.userId;
    await act(async () => {
      await result.current.logout('all');
    });
    expect(result.current.isAuthenticated).toBe(false);
    await act(async () => {
      await result.current.loginWithGoogle('new-code');
    });
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user?.userId).toBe(userId);
    expect(await AsyncStorage.getItem('accessToken')).toBe('mock-access-token');
    expect(await AsyncStorage.getItem('refreshToken')).toBe(
      'mock-refresh-token',
    );
  });

  it('이전 로그아웃의 늦은 성공 응답이 새 계정을 종료하지 않는다', async () => {
    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });
    await act(async () => {
      await result.current.loginWithGoogle('mock-code');
    });
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const respond = jest.fn(async () => {
      await pending;
      return HttpResponse.json({ status: 200, data: null });
    });
    server.use(http.post('*/api/auth/logout-all', respond));
    let oldLogout!: Promise<void>;
    await act(async () => {
      oldLogout = result.current.logout('all');
    });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    await act(async () => {
      await result.current.loginWithApple({ code: 'new-account' });
      finish();
      await expect(oldLogout).rejects.toMatchObject({ name: 'AbortError' });
    });
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user?.provider).toBe('apple');
    expect(await AsyncStorage.getItem('accessToken')).toBe(
      'mock-apple-access-token',
    );
  });

  it('현재 기기 로그아웃에 늦게 도착한 401이 새 토큰을 지우지 않는다', async () => {
    const { result } = await renderHook(() => React.useContext(AuthContext)!, {
      wrapper: createWrapper(),
    });
    await act(async () => {
      await result.current.loginWithGoogle('mock-code');
    });
    server.use(
      http.post('*/api/auth/logout', async () => {
        await AsyncStorage.multiSet([
          ['accessToken', 'new-session'],
          ['refreshToken', 'new-refresh'],
        ]);
        return HttpResponse.json({ status: 401, data: null }, { status: 401 });
      }),
    );
    await act(async () => {
      await expect(result.current.logout()).rejects.toMatchObject({
        name: 'AbortError',
      });
    });
    expect(result.current.isAuthenticated).toBe(true);
    expect(await AsyncStorage.getItem('accessToken')).toBe('new-session');
    expect(await AsyncStorage.getItem('refreshToken')).toBe('new-refresh');
  });

  it('전체 기기 로그아웃 중 갱신 서버가 응답하지 않아도 개인 쿼리와 로그인을 유지한다', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { gcTime: Infinity } },
    });
    const { result, unmount } = await renderHook(
      () => React.useContext(AuthContext)!,
      {
        wrapper: createWrapper(client),
      },
    );
    await act(async () => {
      await result.current.loginWithGoogle('mock-code');
    });
    client.setQueryData(['courses'], ['내 여행 코스']);
    server.use(
      http.post('*/api/auth/logout-all', () =>
        HttpResponse.json({ status: 401, data: null }, { status: 401 }),
      ),
      http.post('*/api/auth/refresh', () =>
        HttpResponse.json({ status: 500, data: null }, { status: 500 }),
      ),
    );
    await act(async () => {
      await expect(result.current.logout('all')).rejects.toMatchObject({
        status: 500,
      });
    });
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user?.displayName).toBe('최고민수');
    expect(await AsyncStorage.getItem('refreshToken')).toBe(
      'mock-refresh-token',
    );
    expect(client.getQueryData(['courses'])).toEqual(['내 여행 코스']);
    await unmount();
    client.clear();
  });

  it.each(['logout', 'logout-all', 'reset', 'unauthorized'] as const)(
    '%s clears private queries and discards late results while preserving public destinations',
    async (action) => {
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: Infinity } },
      });
      const { result, unmount } = await renderHook(
        () => React.useContext(AuthContext)!,
        { wrapper: createWrapper(client) },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      await act(async () => {
        await result.current.loginWithGoogle('mock-code');
      });
      client.setQueryData(['tasteProfile', 'me'], { intro: 'Previous user' });
      client.setQueryData(['destination-countries', 'api'], ['Korea']);
      client.setQueryData(['shareLinkDetail', 'public-link'], { id: 'shared' });
      let completePreviousRequest!: (value: string[]) => void;
      const pending = client
        .fetchQuery({
          queryKey: ['courses'],
          queryFn: () =>
            new Promise<string[]>((resolve) => {
              completePreviousRequest = resolve;
            }),
        })
        .catch(() => undefined);

      await act(async () => {
        if (action === 'logout') await result.current.logout();
        else if (action === 'logout-all') await result.current.logout('all');
        else if (action === 'reset') await result.current.resetAuthState?.();
        else {
          await notifyUnauthorized();
        }
      });

      expect(result.current.isAuthenticated).toBe(false);
      expect(result.current.user).toBeNull();
      expect(await AsyncStorage.getItem('refreshToken')).toBeNull();
      expect(client.getQueryData(['tasteProfile', 'me'])).toBeUndefined();
      expect(client.getQueryData(['courses'])).toBeUndefined();
      expect(client.getQueryData(['destination-countries', 'api'])).toEqual([
        'Korea',
      ]);
      expect(client.getQueryData(['shareLinkDetail', 'public-link'])).toEqual({
        id: 'shared',
      });
      client.setQueryData(['courses'], ['Next user course']);
      completePreviousRequest(['Previous user course']);
      await pending;
      expect(client.getQueryData(['courses'])).toEqual(['Next user course']);
      await unmount();
      client.clear();
    },
  );

  it.each(['google', 'apple'] as const)(
    '%s login clears previous private caches before the new account is used',
    async (provider) => {
      const client = new QueryClient({
        defaultOptions: { queries: { gcTime: Infinity } },
      });
      const { result, unmount } = await renderHook(
        () => React.useContext(AuthContext)!,
        { wrapper: createWrapper(client) },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      client.setQueryData(['tasteProfile', 'me'], { intro: 'Previous user' });
      client.setQueryData(['courseDetail', 'old-course'], { id: 'old-course' });
      await act(async () => {
        if (provider === 'google')
          await result.current.loginWithGoogle('mock-code');
        else await result.current.loginWithApple({ code: 'mock-code' });
      });
      expect(result.current.isAuthenticated).toBe(true);
      expect(client.getQueryData(['tasteProfile', 'me'])).toBeUndefined();
      expect(
        client.getQueryData(['courseDetail', 'old-course']),
      ).toBeUndefined();
      await unmount();
      client.clear();
    },
  );
});

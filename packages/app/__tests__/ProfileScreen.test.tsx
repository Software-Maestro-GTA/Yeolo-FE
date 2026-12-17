/**
 * @file ProfileScreen.test.tsx
 * @description Profile settings, device logout and withdrawal flows with the real auth provider and MSW.
 * @jest-environment-options {"customExportConditions":["node","node-addons"]}
 */
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { http, HttpResponse } from 'msw';
import { server } from './mocks/server';
import { AuthProvider } from '../src/context/AuthContext';
import { renderWithQueryClient as render } from './test-utils';
import { ProfileScreen } from '../src/screens/ProfileScreen';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

async function renderSignedIn() {
  const navigate = jest.fn();
  await AsyncStorage.multiSet([
    ['accessToken', 'access'],
    ['refreshToken', 'refresh'],
    ['user', JSON.stringify({ userId: 'user', displayName: '여로 여행자' })],
    ['recentCourseId', 'latest'],
    ['hasCompletedOnboarding', 'true'],
    ['unrelated', 'preserve'],
  ]);
  const ui = await render(
    <AuthProvider>
      <ProfileScreen onNavigateToLogin={navigate} />
    </AuthProvider>,
  );
  await ui.findByText('여로 여행자');
  return { ui, navigate };
}

describe('ProfileScreen (FUN-11: 프로필 화면 개편 및 마이페이지 연동)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  afterEach(() => {
    server.resetHandlers();
    jest.restoreAllMocks();
  });

  it('Figma UI 스펙 요소들이 정상 렌더링되어야 하며 하드코딩된 DEFAULT 값이 없어야 한다', async () => {
    const { findByText, findByTestId, queryByText } = await render(
      <ProfileScreen />,
    );

    expect(await findByTestId('profile-screen')).toBeTruthy();
    expect(await findByTestId('btn-edit-profile')).toBeTruthy();

    // Check that default hardcoded user values ('김선규', 'ksk85628781@gmail.com') are removed
    expect(queryByText('김선규')).toBeNull();
    expect(queryByText('ksk85628781@gmail.com')).toBeNull();

    expect(await findByText('설정')).toBeTruthy();
    expect(await findByText('이용')).toBeTruthy();
    expect(await findByText('앱 정보')).toBeTruthy();
    expect(await findByText('1:1 문의하기')).toBeTruthy();
    expect(await findByText('여로 인스타그램 바로가기')).toBeTruthy();

    expect(await findByTestId('settings-section')).toBeTruthy();
    expect(await findByText('이용약관')).toBeTruthy();
    expect(await findByText('개인정보 처리방침')).toBeTruthy();
    expect(await findByText('고객 지원')).toBeTruthy();

    expect(await findByText('로그아웃')).toBeTruthy();
    expect(await findByText('전체 기기 로그아웃')).toBeTruthy();
    expect(await findByText('탈퇴하기')).toBeTruthy();
  });

  it.each([
    ['logout', /이 기기에서만/],
    ['logout-all', /이 기기를 포함한 모든 기기와 브라우저/],
  ] as const)(
    '%s 취소 시 요청하지 않고 확인 시 해당 세션만 한 번 종료한다',
    async (action, scope) => {
      const requests: unknown[] = [];
      const { ui, navigate } = await renderSignedIn();
      server.use(
        http.post('*/api/auth/:action', async ({ request, params }) => {
          const body = await request.text();
          requests.push({
            action: params.action,
            authorization: request.headers.get('authorization'),
            body: body ? JSON.parse(body) : {},
          });
          return HttpResponse.json({ status: 200, data: null });
        }),
      );
      await fireEvent.press(ui.getByTestId(`btn-${action}`));
      expect(ui.getByText(scope)).toBeTruthy();
      if (action === 'logout-all')
        expect(ui.getByText(/저장한 코스와 취향 정보는 유지/)).toBeTruthy();
      await fireEvent.press(ui.getByTestId('btn-cancel-action'));
      expect(requests).toEqual([]);
      expect(navigate).not.toHaveBeenCalled();
      expect(await AsyncStorage.getItem('accessToken')).toBeTruthy();
      await fireEvent.press(ui.getByTestId(`btn-${action}`));
      await fireEvent.press(ui.getByTestId('btn-confirm-action'));
      await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
      expect(requests).toEqual([
        {
          action,
          authorization: 'Bearer new-refreshed-access-token',
          body: {},
        },
      ]);
      for (const key of [
        'accessToken',
        'refreshToken',
        'user',
        'recentCourseId',
        'hasCompletedOnboarding',
      ]) {
        expect(await AsyncStorage.getItem(key)).toBeNull();
      }
      expect(await AsyncStorage.getItem('unrelated')).toBe('preserve');
    },
  );

  it.each(['network', 'server'])(
    '현재 기기 로그아웃은 %s 오류여도 기기에 저장한 로그인 정보를 지운다',
    async (failure) => {
      const logout = jest.fn(() =>
        failure === 'network'
          ? HttpResponse.error()
          : HttpResponse.json({ status: 500, data: null }, { status: 500 }),
      );
      server.use(http.post('*/api/auth/logout', logout));
      const { ui, navigate } = await renderSignedIn();
      await fireEvent.press(ui.getByTestId('btn-logout'));
      await fireEvent.press(ui.getByTestId('btn-confirm-action'));
      await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
      expect(logout).toHaveBeenCalledTimes(1);
      expect(await AsyncStorage.getItem('accessToken')).toBeNull();
      expect(await AsyncStorage.getItem('refreshToken')).toBeNull();
    },
  );

  it.each(['network', 'server'])(
    '전체 기기 로그아웃 %s 오류 시 로그인과 코스를 유지한 채 재시도한다',
    async (failure) => {
      let attempts = 0;
      server.use(
        http.post('*/api/auth/logout-all', () => {
          attempts++;
          if (attempts === 1 && failure === 'network')
            return HttpResponse.error();
          return attempts === 1
            ? HttpResponse.json({ status: 500, data: null }, { status: 500 })
            : HttpResponse.json({ status: 200, data: null });
        }),
      );
      const { ui, navigate } = await renderSignedIn();
      await fireEvent.press(ui.getByTestId('btn-logout-all'));
      await fireEvent.press(ui.getByTestId('btn-confirm-action'));
      expect(await ui.findByText(/로그아웃하지 못했어요/)).toBeTruthy();
      expect(attempts).toBe(1);
      expect(navigate).not.toHaveBeenCalled();
      expect(await AsyncStorage.getItem('accessToken')).toBe(
        'new-refreshed-access-token',
      );
      expect(await AsyncStorage.getItem('refreshToken')).toBe(
        'new-refreshed-refresh-token',
      );
      expect(await AsyncStorage.getItem('recentCourseId')).toBe('latest');
      await fireEvent.press(ui.getByText('다시 시도'));
      await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
      expect(attempts).toBe(2);
    },
  );

  it.each(['logout', 'logout-all'])(
    '%s 426 응답은 로그인 상태를 유지하고 업데이트 안내에 맡긴다',
    async (action) => {
      const { ui, navigate } = await renderSignedIn();
      server.use(
        http.post(`*/api/auth/${action}`, () =>
          HttpResponse.json({ status: 426, data: null }, { status: 426 }),
        ),
      );
      await fireEvent.press(ui.getByTestId(`btn-${action}`));
      await fireEvent.press(ui.getByTestId('btn-confirm-action'));
      await waitFor(() =>
        expect(ui.queryByTestId('profile-confirm-modal-card')).toBeNull(),
      );
      expect(navigate).not.toHaveBeenCalled();
      expect(await AsyncStorage.getItem('accessToken')).toBe(
        'new-refreshed-access-token',
      );
      expect(await AsyncStorage.getItem('refreshToken')).toBe(
        'new-refreshed-refresh-token',
      );
    },
  );

  it('로그아웃 요청 중에는 확인과 취소를 막고 401 재발급 실패 시 재로그인을 안내한다', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { ui } = await renderSignedIn();
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const logout = jest.fn(async () => {
      await pending;
      return HttpResponse.json({ status: 401, data: null }, { status: 401 });
    });
    server.use(
      http.post('*/api/auth/logout-all', logout),
      http.post('*/api/auth/refresh', () =>
        HttpResponse.json({ status: 401, data: null }, { status: 401 }),
      ),
    );
    await fireEvent.press(ui.getByTestId('btn-logout-all'));
    await fireEvent.press(ui.getByTestId('btn-confirm-action'));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(ui.getByTestId('btn-confirm-action')).toBeDisabled();
    expect(ui.getByTestId('btn-cancel-action')).toBeDisabled();
    await fireEvent.press(ui.getByTestId('btn-confirm-action'));
    finish();
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem('accessToken')).toBeNull();
    expect(await AsyncStorage.getItem('refreshToken')).toBeNull();
    expect(ui.queryByText('다시 시도')).toBeNull();
  });

  it('수정 버튼 클릭 시 onEditProfile 콜백이 직접 호출되어야 한다', async () => {
    const mockOnEditProfile = jest.fn();
    const { findByTestId } = await render(
      <ProfileScreen onEditProfile={mockOnEditProfile} />,
    );

    const btnEdit = await findByTestId('btn-edit-profile');
    await fireEvent.press(btnEdit);

    expect(mockOnEditProfile).toHaveBeenCalledTimes(1);
  });

  it('탈퇴하기 링크 클릭 시 바텀시트 모달이 표시되며, 확인 버튼 선택 시 withdrawApi(API-USER-2) 호출 후 로그인 화면으로 이동해야 한다', async () => {
    const mockOnNavigateToLogin = jest.fn();
    const spyWithdraw = jest.fn();
    server.use(
      http.delete('*/api/users/me', async ({ request }) => {
        spyWithdraw(await request.json());
        return HttpResponse.json({
          status: 200,
          message: '회원탈퇴 성공',
          data: null,
        });
      }),
    );

    const { findByTestId, findByText } = await render(
      <ProfileScreen onNavigateToLogin={mockOnNavigateToLogin} />,
    );

    const btnWithdraw = await findByTestId('btn-withdraw');
    await fireEvent.press(btnWithdraw);

    expect(await findByTestId('profile-confirm-modal-card')).toBeTruthy();
    expect(await findByText('회원탈퇴')).toBeTruthy();

    const btnConfirm = await findByTestId('btn-confirm-action');
    await fireEvent.press(btnConfirm);

    await waitFor(() => {
      expect(spyWithdraw).toHaveBeenCalledWith({
        reason: '서비스 이용 불편',
      });
      expect(mockOnNavigateToLogin).toHaveBeenCalledTimes(1);
    });
  });

  it('이용약관 및 개인정보 처리방침 클릭 시 웹 페이지 URL로 Linking.openURL을 호출해야 한다', async () => {
    const spyOpenURL = jest
      .spyOn(require('react-native').Linking, 'openURL')
      .mockResolvedValue(undefined as any);

    const { findByTestId } = await render(<ProfileScreen />);

    const btnTerms = await findByTestId('btn-terms');
    await fireEvent.press(btnTerms);
    expect(spyOpenURL).toHaveBeenCalledWith('https://www.yeolo.app/terms');

    const btnPrivacy = await findByTestId('btn-privacy');
    await fireEvent.press(btnPrivacy);
    expect(spyOpenURL).toHaveBeenCalledWith('https://www.yeolo.app/privacy');
    await fireEvent.press(await findByTestId('btn-instagram'));
    expect(spyOpenURL).toHaveBeenCalledWith(
      'https://www.instagram.com/yeolo_my_trip/',
    );
  });
});

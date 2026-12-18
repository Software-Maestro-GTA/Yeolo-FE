/**
 * @file AnalyticsConsent.test.tsx
 * @description 웹 통계 수집 안내, 선택과 철회, 다른 탭의 설정 변경 반영을 검증합니다.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import PrivacyPolicyPage from '@/app/privacy/page';
import { AnalyticsConsent } from './AnalyticsConsent';
import {
  ANALYTICS_CONSENT_EVENT,
  ANALYTICS_CONSENT_KEY,
  getAnalyticsConsent,
  isAnalyticsConfigured,
  saveAnalyticsConsent,
} from '@/lib/analyticsConsent';

jest.mock('next/navigation', () => ({ usePathname: jest.fn() }));
jest.mock('@/lib/analyticsConsent', () => ({
  ANALYTICS_CONSENT_EVENT: 'analytics-consent',
  ANALYTICS_CONSENT_KEY: 'consent',
  getAnalyticsConsent: jest.fn(),
  isAnalyticsConfigured: jest.fn(),
  saveAnalyticsConsent: jest.fn(),
}));

function storageChanged(key: string | null) {
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key }));
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(usePathname).mockReturnValue('/');
  jest.mocked(isAnalyticsConfigured).mockReturnValue(true);
  jest.mocked(getAnalyticsConsent).mockReturnValue(null);
  jest.mocked(saveAnalyticsConsent).mockImplementation((choice) => {
    jest.mocked(getAnalyticsConsent).mockReturnValue(choice);
    window.dispatchEvent(new Event(ANALYTICS_CONSENT_EVENT));
  });
});

it.each([
  ['거부', 'denied'],
  ['허용', 'granted'],
])('미선택 상태에서만 안내하고 %s 선택을 즉시 반영한다', (label, choice) => {
  render(<AnalyticsConsent />);
  expect(
    screen.getByRole('link', { name: '개인정보처리방침' }),
  ).toHaveAttribute('href', '/privacy#analytics-preferences');
  expect(saveAnalyticsConsent).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: label }));
  expect(saveAnalyticsConsent).toHaveBeenCalledTimes(1);
  expect(saveAnalyticsConsent).toHaveBeenCalledWith(choice);
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
});

it('통계 수집 설정이 없는 환경에서는 배너와 동의 변경 버튼을 표시하지 않는다', () => {
  jest.mocked(isAnalyticsConfigured).mockReturnValue(false);
  render(
    <>
      <AnalyticsConsent />
      <PrivacyPolicyPage />
    </>,
  );
  expect(
    screen.queryByRole('button', { name: '허용' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: '거부' }),
  ).not.toBeInTheDocument();
});

it('다른 탭에서 분석을 거부하거나 저장소를 비우면 배너를 갱신한다', () => {
  jest.mocked(getAnalyticsConsent).mockReturnValue('granted');
  render(<AnalyticsConsent />);
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  jest.mocked(getAnalyticsConsent).mockReturnValue(null);
  storageChanged('other');
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  storageChanged(null);
  expect(screen.getByRole('complementary')).toBeVisible();
  jest.mocked(getAnalyticsConsent).mockReturnValue('denied');
  storageChanged(ANALYTICS_CONSENT_KEY);
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  expect(saveAnalyticsConsent).not.toHaveBeenCalled();
});

it('개인정보처리방침에서 수집 내용을 확인하고 분석 허용을 철회하거나 다시 허용한다', () => {
  jest.mocked(usePathname).mockReturnValue('/privacy');
  render(
    <>
      <AnalyticsConsent />
      <PrivacyPolicyPage />
    </>,
  );
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  expect(screen.getByText(/Google Firebase Analytics\(GA4\)/)).toBeVisible();
  const grant = screen.getByRole('button', { name: '허용' });
  const deny = screen.getByRole('button', { name: '거부' });
  expect(grant).toHaveAttribute('aria-pressed', 'false');
  jest.mocked(getAnalyticsConsent).mockReturnValue('granted');
  storageChanged(ANALYTICS_CONSENT_KEY);
  expect(grant).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(deny);
  expect(deny).toHaveAttribute('aria-pressed', 'true');
  expect(grant).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(grant);
  expect(grant).toHaveAttribute('aria-pressed', 'true');
  expect(jest.mocked(saveAnalyticsConsent).mock.calls).toEqual([
    ['denied'],
    ['granted'],
  ]);
});

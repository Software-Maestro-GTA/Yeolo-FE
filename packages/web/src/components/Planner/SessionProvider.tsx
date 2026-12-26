/**
 * @file SessionProvider.tsx
 * @description 탭 안에서 세션 검증과 개인 쿼리 캐시를 공유하고 계정 종료 시 함께 정리합니다.
 */
'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { ApiError, getClientHeaders } from '@yeolo/common';
import { clearDraft, initialDraft } from './trip';
import { trackEvent } from '@/lib/analytics';
import {
  getAnalyticsConsent,
  isAnalyticsConfigured,
} from '@/lib/analyticsConsent';

interface Session {
  user: { userId: string; displayName: string | null } | null;
  doOnboarding: boolean;
  providers: ('google' | 'apple')[];
}
const logoutKey = 'yeolo.session.logout';
const revalidateAfter = 5 * 60_000;
type LoginMethod = Session['providers'][number];
const loginKey = 'yeolo.analytics.login';
const loginLifetime = 10 * 60 * 1000;

/** @param method OAuth 복귀 시 로그인 결과를 연결할 소셜 로그인 방식 */
export function startLogin(method: LoginMethod) {
  if (!isAnalyticsConfigured() || getAnalyticsConsent() !== 'granted') return;
  if (method !== 'google' && method !== 'apple') return;
  try {
    sessionStorage.setItem(
      loginKey,
      JSON.stringify({ method, startedAt: Date.now() }),
    );
  } catch {
    // 로그인 자체는 브라우저의 저장소 권한과 무관하게 진행합니다.
  }
  trackEvent('auth_start', { method, source: 'login' });
}

// 로그인 복귀 화면이 리디렉션 상태를 주소창에서 지우기 전에 현재 탭의 시도만 소비합니다.
function takeLoginMethod(): LoginMethod | null {
  try {
    const raw = sessionStorage.getItem(loginKey);
    if (!raw) return null;
    sessionStorage.removeItem(loginKey);
    if (!isAnalyticsConfigured() || getAnalyticsConsent() !== 'granted')
      return null;
    const { method, startedAt } = JSON.parse(raw);
    if (method !== 'google' && method !== 'apple') return null;
    if (!Number.isFinite(startedAt)) return null;
    const age = Date.now() - startedAt;
    if (age < 0 || age >= loginLifetime) return null;
    const status = new URLSearchParams(location.search).get('login');
    if (status === 'error')
      trackEvent('auth_failed', { method, source: 'login' });
    return status === 'success' ? method : null;
  } catch {
    return null;
  }
}

async function readWebSession(signal: AbortSignal) {
  const res = await fetch('/api/session', {
    headers: getClientHeaders(),
    cache: 'no-store',
    signal,
  });
  if (!res.ok && res.status !== 401) throw new Error();
  const body: Session = await res.json();
  return { body, expired: res.status === 401 };
}

type Snapshot = { session: Session | null; failed: boolean };

/** @returns 현재 레이아웃에만 속하는 세션과 쿼리 캐시 */
function createSessionStore() {
  // 플래너 페이지가 바뀌어도 현재 탭에서만 여행 조건과 상세 진입 위치를 유지합니다.
  const planner = {
    draft: initialDraft,
    entry: null as { courseId: string; library: boolean } | null,
    promptLogin: false,
    message: '',
    paused: false,
  };
  const queryClient = new QueryClient({
    // 화면을 떠난 뒤 도착한 401도 해당 세션에서 처리합니다.
    queryCache: new QueryCache({
      onError(error) {
        if (
          snapshot.session?.user &&
          error instanceof ApiError &&
          error.status === 401
        )
          clear('expired');
      },
    }),
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
  const listeners = new Set<() => void>();
  const expiredListeners = new Set<() => void>();
  let snapshot: Snapshot = { session: null, failed: false };
  let pending: AbortController | null = null;
  let checkedAt = 0;
  let loginMethod: LoginMethod | null | undefined;

  function publish(session: Session | null, failed = false) {
    snapshot = { session, failed };
    listeners.forEach((notify) => notify());
  }

  function reset() {
    pending?.abort();
    pending = null;
    // 진행 중인 쿼리의 signal도 취소하여 이전 계정 응답이 캐시에 다시 남지 않게 합니다.
    queryClient.clear();
  }

  function clear(
    reason: 'logout' | 'expired' | 'other-tab',
    session = snapshot.session,
  ) {
    reset();
    planner.draft = initialDraft;
    planner.entry = null;
    planner.promptLogin = false;
    planner.message = '';
    planner.paused = false;
    clearDraft();
    publish(session && { ...session, user: null, doOnboarding: false });
    if (reason !== 'other-tab') {
      try {
        // 같은 브라우저에서 쿠키를 공유하는 탭에는 종료 시각만 전달합니다.
        window.localStorage.setItem(logoutKey, String(Date.now()));
      } catch {
        // 저장소가 차단된 탭도 다음 보호 요청의 401로 만료를 감지합니다.
      }
    }
    if (reason !== 'logout') expiredListeners.forEach((notify) => notify());
  }

  async function check() {
    if (pending) return;
    const controller = new AbortController();
    pending = controller;
    if (snapshot.failed) publish(null);
    try {
      // Strict Mode의 첫 이펙트가 즉시 정리되면 중복 요청을 보내지 않습니다.
      await Promise.resolve();
      if (controller.signal.aborted) return;
      const { body, expired } = await readWebSession(controller.signal);
      if (controller.signal.aborted) return;
      checkedAt = Date.now();
      const method = loginMethod;
      loginMethod = null;
      if (method) {
        if (!expired && body.user?.userId) trackEvent('login', { method });
        else trackEvent('auth_failed', { method, source: 'login' });
      }
      const previous = snapshot.session?.user;
      if (expired || (previous && !body.user)) {
        clear('expired', body);
      } else if (previous && body.user?.userId !== previous.userId) {
        // 다른 탭에서 변경한 계정의 쿠키는 보존하고 이전 계정의 화면과 캐시를 비웁니다.
        clear('other-tab');
        window.location.reload();
      } else if (!snapshot.session || (!previous && body.user)) {
        if (snapshot.session) queryClient.clear();
        publish(body);
      }
    } catch {
      // 재검증 장애만으로 기존 사용자를 로그아웃하지 않습니다.
      if (!controller.signal.aborted && !snapshot.session) {
        loginMethod = null;
        publish(null, true);
      }
    } finally {
      if (pending === controller) pending = null;
    }
  }

  // 타이머 없이 다음 화면 진입 때만 오래된 인증을 백그라운드에서 검증합니다.
  function checkIfStale() {
    if (snapshot.session?.user && Date.now() - checkedAt >= revalidateAfter)
      void check();
  }

  function mount() {
    function revalidate() {
      if (snapshot.session && document.visibilityState === 'visible')
        void check();
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) revalidate();
    }
    function sync(event: StorageEvent) {
      if (event.key !== logoutKey || !event.newValue) return;
      if (snapshot.session?.user) clear('other-tab');
      else if (pending) {
        reset();
        void check();
      }
    }
    document.addEventListener('visibilitychange', revalidate);
    window.addEventListener('pageshow', restored);
    window.addEventListener('storage', sync);
    return () => {
      document.removeEventListener('visibilitychange', revalidate);
      window.removeEventListener('pageshow', restored);
      window.removeEventListener('storage', sync);
      reset();
    };
  }

  return {
    queryClient,
    planner,
    mount,
    getSnapshot: () => snapshot,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    register(onExpired: () => void) {
      expiredListeners.add(onExpired);
      if (loginMethod === undefined) loginMethod = takeLoginMethod();
      if (!snapshot.session && !snapshot.failed) void check();
      else checkIfStale();
      return () => {
        expiredListeners.delete(onExpired);
      };
    },
    clear,
    reload: () => void check(),
    registered() {
      if (snapshot.session)
        publish({ ...snapshot.session, doOnboarding: false });
    },
  };
}

type SessionStore = ReturnType<typeof createSessionStore>;
const SessionContext = createContext<SessionStore | null>(null);

function useSessionStore(shared: SessionStore | null) {
  const [store] = useState(() => shared ?? createSessionStore());
  useEffect(() => (shared ? undefined : store.mount()), [shared, store]);
  return store;
}

/** @param children 최초 세션 소비 시 검증을 시작하고 화면 간에 결과를 공유하는 웹 화면 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const store = useSessionStore(null);
  return (
    <SessionContext.Provider value={store}>
      <QueryClientProvider client={store.queryClient}>
        {children}
      </QueryClientProvider>
    </SessionContext.Provider>
  );
}

const noSession = () => undefined;
const noSubscription = () => noSession;

/** @returns 세션을 조회하지 않고 이미 확인된 로그인 여부만 반환합니다. */
export function useSessionPreview(): boolean | undefined {
  const store = useContext(SessionContext);
  const snapshot = useSyncExternalStore(
    store?.subscribe ?? noSubscription,
    store?.getSnapshot ?? noSession,
    noSession,
  );
  return snapshot?.session ? !!snapshot.session.user : undefined;
}

/** @param onExpired 개인 화면을 정리하고 로그인 창을 다시 여는 처리기 */
export function useSession(onExpired: () => void) {
  const store = useSessionStore(useContext(SessionContext));
  const { session, failed } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  const [message, setMessage] = useState('');
  useEffect(
    () =>
      store.register(() => {
        setMessage('로그인이 만료됐어요. 다시 로그인해 주세요.');
        onExpired();
      }),
    [store, onExpired],
  );
  // 같은 사용자로 재로그인해도 이전 세션의 지연된 응답은 새 세션을 종료할 수 없습니다.
  const user = session?.user;
  const isCurrent = useCallback(
    () => !!user && store.getSnapshot().session?.user === user,
    [store, user],
  );
  const expire = useCallback(
    (reason?: 'account-changed') => {
      if (!isCurrent()) return;
      if (reason === 'account-changed') {
        // 다른 탭에서 로그인한 계정의 쿠키를 보존하고 이전 계정의 화면만 비웁니다.
        store.clear('other-tab');
        setMessage('로그인한 계정이 변경됐어요. 계정을 다시 확인해 주세요.');
        store.reload();
      } else store.clear('expired');
    },
    [isCurrent, store],
  );
  const signOut = async (allDevices: boolean) => {
    if (!isCurrent()) return false;
    setMessage('');
    try {
      const endpoint = allDevices
        ? '/api/session/logout-all'
        : '/api/session/logout';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: getClientHeaders(),
      });
      if (!isCurrent()) return false;
      if (response.status === 401) {
        expire();
        return false;
      }
      // 현재 기기 로그아웃만 서버 연결 실패 시에도 브라우저 쿠키를 지웁니다.
      const localOnly = !allDevices && response.status === 502;
      if (response.status !== 200 && !localOnly) throw new Error();
      store.clear('logout');
      if (localOnly)
        setMessage(
          '브라우저에서 로그아웃했지만 서버 연결을 확인하지 못했어요.',
        );
      return true;
    } catch {
      if (!isCurrent()) return false;
      setMessage('로그아웃에 실패했어요. 연결을 확인하고 다시 시도해 주세요.');
      return false;
    }
  };
  async function withdraw() {
    if (!user || !isCurrent()) return;
    setMessage('');
    try {
      const response = await fetch('/api/users/me', {
        method: 'DELETE',
        headers: {
          ...getClientHeaders(),
          'X-Expected-User-Id': user.userId,
        },
        redirect: 'error',
      });
      if (!isCurrent()) return;
      if (response.status === 401) {
        expire();
        return;
      }
      if (response.status === 409) {
        expire('account-changed');
        return 'changed';
      }
      if (response.status !== 200 || (await response.json()).status !== 200)
        throw new Error();
      if (!isCurrent()) return;
      store.clear('logout');
      setMessage('회원 탈퇴가 완료됐어요.');
      return 'complete';
    } catch {
      if (!isCurrent()) return;
      setMessage('회원 탈퇴를 완료하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
  }
  return {
    session,
    failed,
    queryClient: store.queryClient,
    planner: store.planner,
    reload: store.reload,
    message,
    setMessage,
    expire,
    signOut,
    withdraw,
    registered: () => {
      if (isCurrent()) store.registered();
    },
  };
}

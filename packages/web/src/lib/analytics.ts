/**
 * @file analytics.ts
 * @description 웹 화면 조회와 앱 공통 전환 이벤트를 한 Firebase Analytics 스트림으로 전달합니다.
 */
import { getAnalyticsConsent, isAnalyticsConfigured } from './analyticsConsent';
import { readAnalyticsPage, type AnalyticsPage } from './analyticsPage';

type Params = Record<string, string | number>;
type Connection = ReturnType<typeof import('./firebaseAnalytics').connect>;
type EventName =
  | 'auth_start'
  | 'auth_failed'
  | 'login'
  | 'course_generation_start'
  | 'course_generation_resumed'
  | 'course_generation_complete'
  | 'course_generation_failed'
  | 'course_result_opened'
  | 'course_share_started'
  | 'course_share_link_created'
  | 'course_share_failed'
  | 'booking_open'
  | 'booking_search_started'
  | 'booking_search_result'
  | 'booking_product_selected'
  | 'booking_partner_opened'
  | 'app_store_opened';

const allowed: Record<string, readonly string[]> = {
  method: ['google', 'apple'],
  source: ['login'],
  failure_reason: [
    'job_expired',
    'client_error',
    'invalid_input',
    'auth_required',
    'taste_required',
    'unsupported_version',
    'server_error',
    'request_error',
  ],
  entry_source: [
    'generation_screen',
    'status_card',
    'home',
    'course_detail',
    'unknown',
  ],
  booking_kind: ['flight', 'hotel', 'ticket'],
  search_mode: ['manual', 'automatic'],
  outcome: ['success', 'empty', 'failure'],
  link_type: ['flight_results', 'product', 'partner_home'],
  store: ['ios', 'android'],
  trigger: ['click', 'redirect'],
};

// 응답 객체나 URL이 실수로 전달돼도 정해진 분류와 결과 개수만 내보냅니다.
function safeParams(params: Params) {
  const safe: Params = {};
  for (const [key, values] of Object.entries(allowed)) {
    const value = params[key];
    if (typeof value === 'string' && values.includes(value)) safe[key] = value;
  }
  const count = params.result_count;
  if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0)
    safe.result_count = count;
  return safe;
}

let connection: Connection | undefined;
let page: AnalyticsPage | undefined;
let landingPage: AnalyticsPage | undefined;
let generation = 0;

function permitted() {
  return isAnalyticsConfigured() && getAnalyticsConsent() === 'granted';
}

// 초기화 지연 시에도 호출 순서를 유지하고 거부·철회 전에 쌓인 이벤트는 다시 보내지 않습니다.
function send(
  name: EventName | 'page_view' | 'web_vital',
  screen: AnalyticsPage,
  params: Record<string, unknown>,
  fallback?: () => void,
) {
  const token = generation;
  const active = () => generation === token && permitted();
  connection ??= import('./firebaseAnalytics')
    .then(({ connect }) => connect(screen, active))
    .catch(() => null);
  void connection
    .then((sdk) => {
      if (!sdk || !active()) {
        fallback?.();
        return;
      }
      sdk.send(name, screen, params);
    })
    .catch(() => fallback?.());
}

/** 최초 로드와 실제 화면 전환만 셉니다. React 재실행과 동일한 해시 알림은 건너뜁니다. */
export function syncAnalyticsPage() {
  if (!permitted()) {
    if (page) {
      generation++;
      page = undefined;
      landingPage = undefined;
      void connection?.then((sdk) => sdk?.disable()).catch(() => {});
      connection = undefined;
    }
    return;
  }
  if (page && window.location.hash === '#main-content') return;
  const next = readAnalyticsPage(page);
  if (page?.page_location.split('?')[0] === next.page_location) return;
  page = next;
  landingPage ??= next;
  send('page_view', page, {});
}

/** 문서 단위 성능은 탭이 숨겨질 때 열려 있던 화면 대신 최초 진입 화면에 연결합니다. */
export function reportWebVital({
  name,
  value,
}: {
  name: string;
  value: number;
}) {
  if (
    !landingPage ||
    !permitted() ||
    !Number.isFinite(value) ||
    value < 0 ||
    !['LCP', 'INP', 'CLS', 'TTFB', 'FCP'].includes(name)
  )
    return;
  send('web_vital', landingPage, {
    metric_name: name,
    metric_value: name === 'CLS' ? Number(value.toFixed(4)) : Math.round(value),
  });
}

/** @param params 사용자 입력 원문이나 식별자를 제외한 집계 분류 */
export function trackEvent(name: EventName, params: Params = {}) {
  // 하위 화면의 효과가 루트 라우터의 효과보다 먼저 실행될 수 있습니다.
  syncAnalyticsPage();
  if (page) send(name, page, safeParams(params));
}

/** 외부로 이동할 때만 짧게 전송을 기다립니다. 차단·실패·지연 중에도 이동은 한 번만 실행합니다. */
export function trackOutbound(
  name: EventName,
  params: Params,
  navigate: () => void,
) {
  syncAnalyticsPage();
  if (!page) return navigate();
  let done = false;
  function finish() {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    navigate();
  }
  const timer = window.setTimeout(finish, 300);
  send(
    name,
    page,
    { ...safeParams(params), event_callback: finish, event_timeout: 300 },
    finish,
  );
}

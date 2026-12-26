# 여로의 유입·이탈·전환 분석

[Firebase 프로젝트](https://console.firebase.google.com/project/yeolo-gta/overview)의 Android, iOS와 여로 웹이 [GA4 속성](https://analytics.google.com/analytics/web/#/a323441017p547126621/reports/explorer?r=top-events)을 공유합니다. 웹 SDK가 동일한 GA4 스트림으로 보내므로 별도의 Google 태그를 설치할 필요가 없습니다.

## 지표 확인

| 확인할 내용 | 보고서에서 보는 방법 |
| --- | --- |
| 처음 방문한 사용자가 어디에서 왔는지 | 사용자 획득 보고서에서 첫 사용자 소스/매체별 신규 사용자를 봅니다. |
| 이번 방문이 어디에서 시작됐는지 | [트래픽 획득 보고서](https://support.google.com/analytics/answer/12923437?hl=ko)에서 세션 소스/매체 또는 세션 캠페인별 세션 수를 봅니다. |
| 참여 없이 끝난 세션의 비율 | 세부 보고서에 참여율과 [이탈률](https://support.google.com/analytics/answer/12195621?hl=ko)을 표시합니다. GA4는 참여 세션에 해당하지 않는 세션의 비율을 이탈률로 계산합니다. 창 닫기 이벤트를 별도로 보내지 않습니다. |
| 코스를 만들거나 예약처로 이동한 비율 | [주요 이벤트](https://analytics.google.com/analytics/web/#/a323441017p547126621/admin/events/hub)에서 각각 `course_generation_complete`, `booking_partner_opened`를 선택해 세션별 주요 이벤트 발생 비율을 비교합니다. 해당 행동이 한 번 이상 발생한 세션 수를 전체 세션 수로 나눕니다. |
| 어느 단계에서 멈췄는지 | 탐색의 유입경로 탐색 분석에 아래 단계별 이벤트를 순서대로 넣습니다. 플랫폼을 웹, Android, iOS로 나눠 봅니다. |

두 주요 이벤트 모두 금액을 부여하지 않고 이벤트당 한 번으로 설정했습니다. 같은 세션에서 두 번 이동해도 해당 행동을 한 세션은 하나입니다. GA4에서 주요 이벤트를 지정한 시점부터 참여율과 이탈률에도 영향을 주므로 변경 전후를 구분합니다. [Google 주요 이벤트 안내](https://support.google.com/analytics/answer/13128484?hl=ko)

[맞춤 측정기준](https://analytics.google.com/analytics/web/#/a323441017p547126621/admin/customdefinitions/hub)에서 **예약 종류**(`booking_kind`)는 `flight`, `hotel`, `ticket`으로 나뉩니다. **진입 경로**(`entry_source`)는 예약 관련 이벤트를 필터링한 뒤 `home`, `course_detail`, `unknown`을 비교합니다. 코스 결과 열람도 같은 매개변수를 사용합니다.

## 이벤트 해석

- **웹 화면**은 최초 로드와 화면 전환에 `page_view`를 한 번 보냅니다. 홈과 내 코스는 각각 `/`와 `/my-courses`로 집계합니다. 개인 코스 상세(`/courses/{UUID}`)는 식별자를 제외하고 기존처럼 `/course`로 집계합니다. 여행지 탐색은 `/destinations`, 공개 추천 코스는 `/itineraries/jeju-3-days`처럼 등록된 경로별로 확인합니다. 내 코스, 개인 코스 상세, 공개 추천 코스의 기존 해시 링크가 새 주소로 이동할 때도 화면 조회는 한 번만 집계합니다. 예약 탭은 같은 `/booking` 화면의 `booking_open`으로 구분합니다. 앱은 수동 `screen_view`를 사용합니다.
- **로그인**은 `auth_start` → `login` 또는 `auth_failed`로 봅니다. 웹은 같은 탭에서 10분 이내에 시도한 OAuth의 복귀 결과와 서버 세션을 확인합니다. 저장된 로그인 상태를 불러오는 동작은 제외합니다.
- **코스 생성**은 `course_generation_start` → `course_generation_complete` → `course_result_opened` 순입니다. 최종 실패는 `course_generation_failed`에 사유 분류를 붙입니다. 이미 진행 중인 생성 요청에 합류하면 `course_generation_resumed`로 구분하고 합류한 쪽에서 생성 완료와 실패를 중복 집계하지 않습니다. 사용자가 기기를 떠나 결과를 받지 못하면 서버의 완료 건수와 다를 수 있습니다.
- **예약**은 `booking_open` → `booking_search_started` → `booking_search_result` → `booking_partner_opened` 순입니다. 호텔·티켓은 상품을 고른 경우 `booking_product_selected`가 추가됩니다. 항공권은 검색 결과로 바로 이동할 수 있습니다. `booking_partner_opened`는 제휴 링크 이동 시도까지 측정합니다. 결제 완료나 매출을 확인하려면 제휴사의 예약 확정 데이터가 필요합니다.
- **공유 링크**는 `course_share_started` → `course_share_link_created` 또는 `course_share_failed`로 봅니다. 웹의 `app_store_opened`는 스토어 이동을 뜻하며 설치 여부는 알 수 없습니다.

## 웹 성능 확인

문서를 열 때 이미 분석에 동의한 브라우저에서 [Next.js 성능 지표](https://nextjs.org/docs/app/api-reference/functions/use-report-web-vitals)를 `web_vital` 이벤트로 보냅니다. 동의가 철회되면 전송을 중단합니다. 문서가 처음 열린 화면에 연결되며, 내부 메뉴 클릭부터 콘텐츠 표시까지의 시간은 별도 벤치마크에서 확인합니다.

- `metric_name`별로 `metric_value`를 분리합니다. LCP, INP, TTFB, FCP는 밀리초, CLS는 단위 없는 점수입니다. 요소 정보, 원본 URL이나 지표 ID는 추가하지 않습니다.
- 배포 후 테스트 브라우저에서 동의한 뒤 새로고침하고 화면을 조작한 다음 탭을 전환합니다. GA4에서 이벤트 수신을 확인하고 필요하면 이름은 이벤트 범위 맞춤 측정기준, 값은 맞춤 측정항목으로 등록합니다. 단위가 다른 지표를 합산하지 않습니다.

## 배포 설정과 검증

1. Vercel Production에만 등록한 `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`, `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID`가 다음 빌드부터 사용됩니다. Firebase 콘솔의 웹 앱 SDK 구성에서 복사하는 공개 값입니다. 설정이 빠지면 웹 분석을 시작하지 않습니다. 개발용 실험은 별도 테스트 프로젝트의 값으로 빌드합니다. [로그인 환경 변수](./README.md#웹-로그인과-코스-생성)도 준비되어야 인증이 필요한 전환을 검증할 수 있습니다.
2. 새 웹 스트림의 향상된 측정은 꺼져 있습니다. 자동 수집으로 주소나 검색 조건이 노출되거나 페이지 조회가 중복되지 않도록 이 설정을 유지합니다. [GA4 페이지 조회 안내](https://developers.google.com/analytics/devguides/collection/ga4/views)
3. 웹은 분석을 허용한 브라우저에서 SDK를 불러옵니다. 개인정보처리방침의 **웹 이용 분석 설정**에서 선택을 바꿀 수 있습니다. 거부·미선택, 차단기와 미지원 브라우저는 집계에서 빠집니다. 웹에서는 계정 ID를 보내지 않으므로 같은 사람의 여러 기기가 별도 사용자로 잡힐 수 있습니다.
4. 캠페인 예시는 `/?utm_source=newsletter&utm_medium=email&utm_campaign=winter`입니다. 첫 수집 화면에서 유입 사이트의 원본 주소와 형식 검사를 통과한 `utm_source`, `utm_medium`, `utm_campaign`, `utm_id`, `utm_content`만 유지합니다. [캠페인 태그](https://support.google.com/analytics/answer/10917952?hl=ko)에 이름·연락처·개인 식별자를 넣지 않습니다. 여행 조건, 원본 초대 경로, 코스 ID, OAuth 응답값은 보내지 않습니다.
5. 테스트 환경에서 허용 전 요청이 없는지 확인한 뒤 동의하고 홈 → 내 코스 → 뒤로 가기, 코스 생성과 예약 이동을 검증합니다. GA4 실시간 보고서에서 웹 스트림으로 필터링해 각 화면 조회와 전환을 확인합니다. 거부한 뒤에는 추가 이벤트 전송이 중단돼야 합니다.
6. 앱은 [네이티브 자동 화면 수집 설정](https://rnfirebase.io/analytics/usage#disable-screenview-tracking)이 반영된 Android·iOS 새 빌드에서 화면마다 한 번씩 기록되는지 DebugView로 확인합니다.

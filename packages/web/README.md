# @yeolo/web

여로(Yeolo)의 Next.js 기반 웹 서비스 패키지입니다.  
Next.js App Router와 Tailwind CSS를 활용하며, `@yeolo/common` 모듈과 연동하여 공통 API 및 타입 정의를 공유합니다.

---

## 폴더 구조

```text
packages/web/
├── src/
│   ├── app/          # Next.js App Router 페이지 및 레이아웃 구조
│   ├── components/   # 웹 서비스 전용 재사용 UI 컴포넌트
│   └── styles/       # Tailwind CSS 및 전역 스타일 시트
├── public/           # 정적 파일 (파비콘, 이미지 등)
├── next.config.ts    # Next.js 환경 설정
├── package.json
└── tsconfig.json
```

---

## 유입과 전환 분석

웹은 [Firebase Analytics](https://firebase.google.com/docs/analytics/get-started?platform=web) 한 곳으로 이벤트를 보내고 앱과 같은 GA4 속성에서 집계합니다. [분석 설정과 보고서 읽는 법](./ANALYTICS.md)에 운영 설정, 지표 정의와 점검 순서를 정리했습니다.

## 웹 로그인과 코스 생성

`packages/web/.env.example`을 기준으로 `.env.local`을 설정합니다. 로그인 없이 추천 코스를 열고 날짜와 예산을 선택할 수 있습니다. 국가·도시 검색에는 백엔드 연결이 필요합니다. 로컬에서 Yeolo-BE를 8080 포트에 띄운 경우 `.env.development.local`에 `NEXT_PUBLIC_API_URL=http://localhost:8080`을 설정할 수 있습니다.

| 환경 변수 | 설정 |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Yeolo 백엔드 주소. `/api` 앞까지 입력합니다. |
| `NEXT_PUBLIC_SITE_URL` | 웹의 공개 원본 주소. 운영에서는 HTTPS 주소를 사용합니다. |
| `GOOGLE_CLIENT_ID` | 백엔드의 Google 코드 교환에 쓰는 웹 클라이언트 ID |
| `APPLE_SERVICES_ID` | 선택 항목. 백엔드가 동일한 Services ID로 코드 교환과 토큰 검증을 지원할 때 설정합니다. |
| `WEB_SESSION_SECRET` | 운영 서버 전용 세션 키. `openssl rand -hex 32`로 생성한 값을 모든 웹 인스턴스에 동일하게 설정합니다. |

[Google 웹 클라이언트](https://developers.google.com/identity/protocols/oauth2/web-server)의 승인된 리디렉션 URI에 `{NEXT_PUBLIC_SITE_URL}/api/session/google/callback`을 추가합니다. 로컬에서 `yarn dev`를 사용하면 현재 로컬 서버 주소와 포트에 맞게 등록합니다. 예를 들어 `http://localhost:3000/api/session/google/callback`을 사용할 수 있습니다. Google 클라이언트 보안 비밀번호는 백엔드에서만 사용합니다.

`redirect_uri_mismatch`가 표시되면 Google Cloud에서 `GOOGLE_CLIENT_ID`와 일치하는 웹 클라이언트를 선택합니다. 승인된 리디렉션 URI에 접속한 웹 주소의 프로토콜, 호스트, 포트와 위 콜백 경로가 정확히 일치하는지 확인합니다. 로컬 주소와 운영 주소를 각각 등록하고, 로그인 후 코스 만들기 화면에서 여행 조건이 복원되는지 확인합니다.

[Apple 웹 로그인](https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web)은 여로 앱의 Primary App ID에 연결된 Services ID를 사용합니다. 운영 도메인은 `www.yeolo.app`, Return URL은 `https://www.yeolo.app/api/session/apple/callback`입니다. Apple의 `form_post` 콜백에는 등록된 HTTPS 도메인이 필요해 localhost와 IP 주소에서는 Apple 버튼을 숨깁니다.

1. Yeolo-BE의 GitHub Actions `production` 환경에 `APPLE_SERVICES_ID=com.yeolo-travel.web`과 `APPLE_WEB_REDIRECT_URIS=https://www.yeolo.app/api/session/apple/callback`을 등록합니다. 기존 허용 주소가 있으면 쉼표로 추가합니다. 기존 앱의 `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`와 Secret인 `APPLE_PRIVATE_KEY`를 유지하고 서버를 배포합니다.
2. Vercel Production에 `APPLE_SERVICES_ID=com.yeolo-travel.web`을 설정하고 `NEXT_PUBLIC_SITE_URL=https://www.yeolo.app` 및 기존 API 주소와 웹 세션 키를 확인한 뒤 재배포합니다. 개인키는 웹에 등록하지 않습니다. 서버 준비 전에는 웹의 Services ID를 비워 둡니다.
3. 로그아웃한 브라우저로 홈, 예약, 내 취향에서 Apple 로그인을 시작합니다. 취소 시 원래 화면에 오류 없이 복귀하고, 로그인 시 기존 앱 계정의 코스와 취향이 표시되는지 확인합니다.

Yeolo-BE의 `GOOGLE_WEB_REDIRECT_URIS`와 `APPLE_WEB_REDIRECT_URIS`에도 각 공급자에 등록한 콜백 주소를 정확히 입력합니다. 주소가 여러 개이면 쉼표로 구분합니다.

서버는 로그인 응답의 토큰 쌍과 최소 사용자 정보를 암호화해 HttpOnly 쿠키에 보관합니다. 개발 전용 임시 키는 프로세스를 재시작하면 바뀝니다. 운영 환경에서 세션 키가 없거나 32바이트보다 짧으면 로그인을 제공하지 않습니다. Next.js 서버가 백엔드에 보내는 요청에는 `X-Client-Platform: web`을 지정합니다. 브라우저가 보낸 플랫폼과 앱 버전 헤더는 전달하지 않습니다.

웹과 앱은 같은 계정으로 동시에 로그인할 수 있습니다. 세션 ID(`sid`) 도입 전에 발급된 토큰은 다시 로그인해 교체해야 합니다. 두 로그아웃 경로 모두 동일 출처에서만 호출할 수 있습니다.

- `POST /api/session/logout`은 현재 세션만 종료합니다. 서버에 연결할 수 없어도 이 브라우저의 쿠키는 삭제합니다.
- `POST /api/session/logout-all`은 백엔드가 해당 계정의 모든 세션 종료를 확인해야 성공합니다. 토큰 갱신 후에도 인증이 거절되면 쿠키를 삭제하고 401을 반환합니다. 일시적인 서버 오류에는 유효한 세션을 유지하므로 다시 시도할 수 있습니다.

같은 Next.js 프로세스에서 동일한 갱신 토큰을 사용한 동시 요청은 갱신 결과를 공유합니다. 로그아웃 시 진행 중이던 요청은 종료된 세션의 쿠키를 다시 발급하지 않습니다. 여러 프로세스에 걸친 세션 무효화는 백엔드의 인증 검사에 의존합니다.

브라우저의 코스 요청은 동일한 출처의 `/api`를 통해 전송합니다. 프록시를 별도로 운영하면 코스 생성 및 재연결 응답의 SSE 버퍼링을 끄고 원래 `Origin` 헤더를 유지합니다. 첫 로그인 시 `doOnboarding`이 참이면 코스 생성 전 MBTI를 저장합니다.

## 실행 및 배포 명령어

### 1. 개발용 로컬 서버 실행 (Dev)

```bash
# 최상위(Root) 폴더에서 실행 시
yarn web:dev

# packages/web 폴더 내에서 실행 시
yarn dev
```

Next.js 16의 Turbopack 번들러를 통해 개발 서버를 가동합니다.

### 2. 프로덕션 빌드 (Build)

```bash
# 최상위(Root) 폴더에서 실행 시
yarn web:build

# packages/web 폴더 내에서 실행 시
yarn build
```

### 3. 프로덕션 서버 실행 (Start)

```bash
# 최상위(Root) 폴더에서 실행 시
yarn web:start

# packages/web 폴더 내에서 실행 시
yarn start
```

### 4. Vercel 배포 (Deploy)

```bash
# 최상위(Root) 폴더에서 실행 시 (프리뷰 배포)
npx vercel

# 최상위(Root) 폴더에서 실행 시 (프로덕션 배포)
npx vercel --prod
```

`@yeolo/common` 워크스페이스 참조 및 `.vercelignore` 설정 적용을 위해 최상위(Root) 폴더에서 실행합니다.

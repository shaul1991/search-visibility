# 변경 이력

## 1.10.0 (2026-12-11)

- **자동 주간 모니터링 및 추이 대시보드(`--init-monitor`)**: 기존 파일을 덮어쓰지 않고 `.github/workflows/search-visibility-monitor.yml`을 생성합니다. 매주 크롤링 점검·히스토리 누적·최근 10회 추이 대시보드 빌드·Slack/Discord 알림·선택적 BYOK `--probe`를 운영자 서버 비용 $0으로 자동 실행합니다. 웹 체크리스트와 Chrome 확장 팝업에서도 5개 언어로 모니터링 YAML을 1클릭 복사할 수 있습니다.
- **화이트라벨 클라이언트 리포트(PDF/HTML) 및 다중 사이트 포트폴리오**: CLI(`--brand-name`, `--brand-logo`, `--accent-color`)와 오프라인 HTML 리포트에 화이트라벨 브랜딩(HTTPS 로고·hex 액센트 검증)과 A4 Print-to-PDF(`@media print`) 최적화를 추가하고, 다중 사이트 포트폴리오 요약 모듈(`buildPortfolioSummary`·`renderPortfolioTable`)을 5개 언어로 제공합니다.
- **Chrome 확장 AI 프롬프트 플레이리스트(API 키 0원 추적)**: 추적할 질문을 로컬에 저장하고 Perplexity·ChatGPT·Google AI·Naver 검색 탭을 1클릭으로 열어 AI 인용 클리퍼와 연계 수집할 수 있습니다.

## 1.9.0 (2026-12-10)

- Chrome 확장 팝업에 **봇 뷰(원본 SSR vs 브라우저 DOM) 실시간 대조**를 추가했습니다. 공개 URL에서 Worker `/api/audit` 원본 응답과 현재 탭 DOM을 비교해 CSR 전용 `<title>`·`meta description`·`JSON-LD`·본문 누락 및 DOM에서 미관측되는 HTTP `X-Robots-Tag` 헤더 차단을 표시하고 AI 수정 프롬프트에 반영합니다.
- Chrome 확장에 **AI 인용 클리퍼(AI Citation Clipper)**를 추가했습니다. API 키 없이 ChatGPT Search·Perplexity·Gemini·Claude·Microsoft Copilot·Google AI Overviews·Naver AI Briefing 탭에서 질문·답변·외부 인용 URL을 로컬 수집하고 `observations.config.json`으로 내보내 SoV·Citation Gap 분석에 바로 사용할 수 있습니다.
- Cloudflare Worker에 **실시간 `/api/badge.svg?url=...` 엔드포인트**(SSRF 방어·레이트 리밋·10분 Edge 캐시·XML 이스케이프)를 추가하고, 웹 체크리스트와 Chrome 확장 팝업에 5개 언어 **배지 Markdown 복사** 버튼을 추가했습니다.

## 1.8.0 (2026-12-10)

- 웹 체크리스트와 Chrome 확장에 5개 플랫폼(X·LinkedIn·Slack·Discord·카카오톡) 소셜 카드 비주얼 미리보기를 추가했습니다. `http:`/`https:` 외 이미지 스킴과 비정상 `theme-color`를 차단하고 모든 텍스트를 이스케이프합니다.
- 웹 체크리스트와 Chrome 확장 팝업에서 1클릭 Markdown 요약 복사, 단일 오프라인 HTML 리포트 내보내기, 로컬 스냅샷 저장 및 이전 점검 대비 Diff 비교를 지원합니다. URL 쿼리 스트링을 구분하고 5개 국어 전환 시에도 실제 대상 변경만 정확히 감지합니다.
- Next.js, Nuxt, Astro, SvelteKit, Remix, Gatsby, Vite, WordPress, Shopify, Webflow 프레임워크 감지를 네 채널(CLI·MCP·웹·Chrome 확장)에 추가하고, 웹과 확장의 5개 언어 AI 수정 프롬프트에 프레임워크별 수정 가이드를 반영했습니다.
- Chrome 확장에 `storage` 최소 권한을 추가해 `localhost`/로컬 개발 URL 자동 배지 알림과 공개 도메인 배지 고정 토글을 지원합니다.

## 1.7.1 (2026-12-09)

- 크롤링 CI가 하위 HTML 페이지의 색인 차단, canonical 누락, AI 크롤러 차단을 규칙 판정과 점수에 반영합니다. 같은 최종 URL은 한 번만 집계하고, 리디렉션 중간 주소에 지정한 색인 예외도 적용합니다.
- 로컬 디렉터리를 반복 점검할 때 이전에 생성한 HTML 보고서를 건너뜁니다. 같은 디렉터리의 원본 HTML은 계속 점검합니다.
- MCP에서 유료 AI 요청을 취소하면 실행 중인 공급자 호출과 재시도 대기를 중단하고, 대기 중인 요청과 남은 질문의 호출을 막습니다.
- GitHub Release에 Chrome 확장 ZIP을 첨부합니다. 웹 체크리스트의 다운로드 링크에서 받을 수 있습니다.

## 1.7.0 (2026-12-09)

- 네 채널(CLI·MCP·웹·Chrome 확장)과 5개 언어에 국가·지역별 검색엔진 5종(`Baiduspider`, `360Spider`, `YisouSpider`, `YandexBot`, `Qwantbot`)과 메신저·SNS 미리보기 4종(`Linespider`, `HatenaBookmark`, `WhatsApp`, `Bluesky Cardyb`)을 추가했습니다(차단 시 WARN).
- `baidu-site-verification`과 `yandex-verification` 소유 확인 메타 태그 감지 및 5개 언어 도움말을 네 채널에 추가했습니다.
- 웹 체크리스트(`search-visibility.js.org`) 상단·하단에 현재 릴리스 버전(`v1.7.0`) 표시와 공식 SNS·커뮤니티 채널(GitHub·Discussions·Discord·npm·Glama·X·Threads·LinkedIn·Dev.to·Reddit·GeekNews·Disquiet) footer를 추가했습니다.
- 웹 체크리스트 자체의 `<title>` 반복과 상대 경로 파비콘 경고를 수정해 자체 `seo-check` 0 FAIL / 0 WARN을 달성했습니다.

## 1.6.0 (2026-12-04)

- 웹과 Chrome 확장, HTML 보고서에 각 평가 항목을 누가 어디서 어떻게 사용하는지 보여주는 도움말과 공식 자료 링크를 추가합니다. 웹과 확장은 5개 언어를 지원하며, CLI·MCP·웹 API 결과는 항목 식별자와 구조화된 도움말을 함께 제공합니다.
- 네 채널에서 `/llms.txt`와 `/llms-full.txt`가 HTTP 200과 함께 HTML을 반환하면 파일 형식 오류(FAIL)로 표시합니다. 실제 HTTP 상태를 보존하고, 웹과 확장의 AI 수정 프롬프트는 두 경로가 SPA 공통 라우팅보다 먼저 텍스트 파일을 제공하도록 안내합니다.
- 선택 파일의 응답 본문을 읽지 못해도 관측한 HTTP 상태를 보존하고 파일 존재 여부를 미확인으로 표시합니다.
- 제안 문서와 배포 사례를 바탕으로 권장 경로인 `/llms.txt`와 선택 확장 경로인 `/llms-full.txt`를 문서에 명시했습니다.

## 1.5.2 (2026-12-04)

- 최종 페이지의 HTTP 오류, 확인된 접근 화면 또는 빈 응답을 콘텐츠 미확인으로 처리합니다. 웹과 Chrome 확장은 종합 점수를 미산정으로 표시하고, AI 프롬프트는 접근 원인 확인과 재점검을 안내합니다.
- CLI·MCP·웹·확장의 콘텐츠 진단과 내부 크롤에서 차단 응답의 제목, 색인 지시, 링크를 제외합니다. 실제 HTTP 상태와 별도로 관측한 robots.txt·llms.txt 결과는 보고서에 표시합니다.
- 이전에 저장한 실패 응답 보고서를 HTML로 다시 열 때 오류 문서의 진단을 숨기고, 전후 비교에서는 콘텐츠 진단 증감을 미확인으로 표시합니다.

## 1.5.1 (2026-12-04)

- `/llms.txt`와 `/llms-full.txt`의 HTTP 403을 접근 거부로 표시하고 파일 존재 여부는 미확인으로 기록합니다. 두 파일의 응답 경로에서 직접 반환된 404·410은 선택 파일 미게시로 분류합니다.
- 웹·Chrome 확장의 AI 수정 프롬프트는 파일 존재 여부가 미확인이면 접근 원인 확인을 안내합니다. 두 선택 파일의 미게시가 확인됐을 때만 인덱스 추가를 제안합니다.

## 1.5.0 (2026-12-04)

- v2 호환 CLI 옵션, GitHub Actions용 어노테이션 및 CI 워크플로 초기화, 마크다운 기반 초안과 robots 규칙 diff를 추가합니다.
- MCP에서 외부 검색·유입 지표 병합, 정적 응답과 렌더링 후 HTML 비교, 프로젝트 내 초안·로그 작업, 리소스 및 워크플로 프롬프트를 지원합니다.
- 저장 리포트를 단일 오프라인 HTML로 출력하고, 최대 열 건의 추이 및 내부 링크 탐색 결과를 시각화합니다.
- 확인한 사이트에서 `llms.txt`, `llms-full.txt`, JSON-LD와 robots 정책 검토용 초안을 생성합니다.
- 공통 CI 점수 임계값과 SARIF 출력을 지원합니다.
- 네 공급자의 API 답변을 사용자 키로 수집하고 언급 순서, 인용 출처와 사실 불일치 단서를 분석합니다.
- 로컬 액세스 로그에서 AI 크롤러 User-Agent를 집계하고, 선택한 robots.txt 스냅샷과 403 응답을 대조합니다.

## 1.4.0 (2026-12-04)

- 검색 대상 페이지의 `noindex`, canonical 선언 누락, AI 검색 크롤러 차단을 각각 선택해 CI 게이트로 평가합니다. CLI는 JSON·Markdown 요약과 종료 코드를 제공하며, MCP·웹·확장도 같은 규칙과 관측 근거를 사용합니다.
- 웹과 확장의 가져오기 화면에서 저장한 리포트 한 건을 브라우저에서 열거나 두 건을 비교할 수 있습니다. 파일 선택과 끌어다 놓기를 지원합니다.

## 1.3.1 (2026-12-03)

- 네 채널의 robots.txt 점검에 Kimi 검색 색인(`Kimi-SearchBot`, WARN), 사용자 요청(`Kimi-User`, WARN), 학습(`KimiBot`, INFO)을 추가했습니다. 사이트 점검 규칙 버전은 4입니다. DeepSeek은 공개된 크롤러 식별자·robots.txt 정책을 확인할 수 없어 접근 판정을 제공하지 않습니다.
- README 5종에서 npm 빠른 시작과 MCP 설치 방법을 앞쪽에 배치했습니다.
- 공식 MCP 레지스트리용 `server.json`과 npm 소유 확인용 `mcpName`을 추가했습니다. 릴리스 워크플로는 npm에 패키지가 보이면 GitHub OIDC로 레지스트리에 버전을 게시합니다.
- 릴리스 워크플로가 npm 게시 뒤 Cloudflare Worker를 배포합니다(`CLOUDFLARE_API_TOKEN` 시크릿이 있을 때). 토큰이 없으면 경고만 남깁니다. 일반 머지는 GitHub Pages만 배포합니다.

## 1.3.0 (2026-12-02)

### 채널 일치(CLI·MCP·웹·확장)

- `AGENTS.md`에 기능 변경은 네 채널에 같은 PR에서 반영한다는 규칙을 추가했습니다. 채널별 범위와 제한은 `docs/channel-parity.md`에 기록합니다.
- MCP `build_report`: CLI 설정과 같은 항목과 파일 내용으로 `report.json`을 만듭니다. `audit_url`의 페이지 한도는 `audit_site`와 같습니다.
- 웹(`/import/`)과 확장의 가져오기 화면: Search Console, URL 검사, Google·Bing AI, 네이버, AI 답변·유입 자료로 보고서를 만들고 `report.json` 두 개를 비교합니다. 파일은 브라우저에서만 처리합니다.
- 모든 채널이 같은 크롤러 28종과 차단 수준을 사용합니다(웹·확장에서 Googlebot 등의 차단은 FAIL). robots.txt는 500KiB까지 읽습니다.
- 복사하는 확인 명령의 URL을 따옴표로 감싸 셸이 URL의 문자를 명령으로 실행하지 않도록 고쳤습니다.
- CLI: 다른 출처로 리다이렉트되는 robots.txt를 따라 읽고, `--crawl`은 429를 제외한 4xx를 robots.txt 없음으로 처리합니다. 확인할 수 없는 페이지의 제외 의도는 INFO입니다. `--expect-excluded`를 지정해도 함께 발견한 다른 페이지는 색인 대상으로 점검합니다.
- 웹: 2MiB를 넘어 잘린 페이지는 "없음" 항목을 미확인으로 표시합니다. 확장: robots.txt와 llms.txt를 페이지 출처에서 읽습니다.
- `compare` 결과에 비교하지 않은 입력(`notCompared`)을 표시합니다. 사이트 점검 규칙 버전은 3입니다.

### 판정 변경(기존 결과가 달라질 수 있음)

- robots.txt를 읽지 못한 경우(429·5xx·타임아웃·네트워크 오류) 웹·확장·CLI가 봇 접근을 **미확인**으로 표시합니다(`decision: "unknown"`, `allowed: null`). 이전 버전의 확장은 미확인 봇의 토글을 표시하지 않습니다.
- 웹·확장이 CLI와 같은 규칙으로 최종 URL의 경로와 **쿼리**에 robots.txt를 적용합니다. 웹의 404 robots.txt 항목은 WARN에서 INFO로 바뀝니다.
- 웹의 색인·canonical 상세 자리에 채널명이 표시되던 문제와 hreflang 언어가 비어 보이던 문제를 고쳤습니다. 색인 차단 근거를 점수 위에 표시합니다. 확장의 현재 탭은 응답 헤더를 미관측으로 표시합니다.
- `compare`는 Search Console 조회 조건과 AI 답변 수집 조건이 확인된 경우에만 증감을 계산합니다. 조건이 없는 이전 보고서는 `delta: null`과 사유를 반환합니다.
- JSON-LD를 블록별로 판정하며 `{}`는 통과가 아닙니다. Google 필수 속성인 BreadcrumbList `position`·`item`(2개 이상), WebSite `url`을 WARN으로 검사합니다.
- 웹 API의 `crawlerMatrix`는 판정한 봇만 담고, 미확인 봇은 `crawlerUnverified`로 분리합니다.
- 사이트 FAIL·WARN 증감은 같은 색인 목표·점검 규칙 버전(`site.ruleset`)이고 robots.txt를 읽었으며 429·5xx 응답이 없을 때만 계산합니다.
- 웹에서 합쳐진 `X-Robots-Tag` 때문에 대상 봇을 구분할 수 없으면 "대상 범위 미확인"으로 표시합니다.
- 같거나 겹치는 조회 기간, 행이 없는 Search Console 내보내기, 선언 기간 밖 날짜가 있는 자료는 증감을 비웁니다.
- 지난 `unavailable_after`는 색인 제외로 판정합니다. 제외를 의도한 페이지를 robots.txt가 막으면 경고합니다.
- Event 장소를 모두 검사하고 `@id` 참조를 해석합니다. 형식이 깨진 날짜는 FAIL입니다. JSON `structuredData`는 블록별 요약(`checks`에 횟수)을 담습니다.
- 확장의 canonical 판정은 CLI·웹과 같습니다(상대 경로·중복 WARN, 충돌·빈 값·`<head>` 밖 FAIL).
- 관측 파일의 `status`가 `failed`·`no-answer`인 레코드는 `answer`·`sources`를 넣으면 오류입니다. 형식이 맞지 않는 `mode`·`region`·`run`은 기록하지 않습니다.
- 지나치게 많은 canonical·hreflang 선언은 보고서에서 일부만 남기고 생략 수를 표시합니다.
- `x-default`가 없는 hreflang은 WARN 대신 INFO입니다. HTTP `Link` 헤더 canonical을 인정하고 HTML과 다르면 FAIL입니다.

### 추가

- `urlInspection`, `googleAiPerformance`, `bingAiPerformance`, `naverSearchAdvisor` 입력과 HTML·JSON 섹션, 합성 예제.
- `searchConsole` 객체 형식(조회 조건), 관측 필드 `mode`·`region`·`run`·`status`.
- `intentionallyExcluded`, `--expect-excluded`, MCP `expectExcluded`·`intentionallyExcluded`, 웹·확장의 제외 의도 체크박스.
- HTTP `Link` 헤더·XML 사이트맵 hreflang 수집과 자기 참조·반환 링크·충돌·대상 상태 점검.

## 1.2.1 (2026-12-01)

- CLI `seo-check.mjs`에 `google-site-verification`, `msvalidate.01`, `theme-color`, `apple-mobile-web-app-title` 및 SNS·메신저 공유 크롤러(`TelegramBot`, `Discordbot`, `facebookexternalhit`, `Twitterbot`, `Slackbot-LinkExpanding`, `LinkedInBot`) 점검을 추가했습니다.
- Manifest V3 크롬 익스텐션(`extension/`)을 추가했습니다: 현재 탭(`localhost` 포함) 및 드래그 선택한 URL·우클릭 링크 즉시 점검, 16개 크롤러 On/Off 토글 → AI 수정 프롬프트 복사, 헤더 버전 배지(`v1.2.1`) 및 최신 릴리즈 업데이트 안내 버튼 지원.

## 1.2.0 (2026-12-01)

- npm 공식 패키지(`npx search-visibility`) 배포를 지원합니다.
- `--notify-discord`, `--notify-telegram`, `--notify-slack`, `--notify-on (always|warn|fail)` 옵션으로 외부 의존성 없이 진단 요약을 Discord·Telegram·Slack으로 전송할 수 있습니다.
- 라이브 웹 체크리스트(`https://search-visibility.js.org/`)를 5개 국어(`EN · KO · JA · ES · ZH`) + 브라우저 언어 자동 감지로 제공하고, Telegram·Discord·Threads/Meta·X·Slack·LinkedIn 공유 미리보기 크롤러 점검과 실시간 **크롤러 On/Off 토글 → AI 수정 프롬프트 자동 생성** 기능을 추가했습니다.
- 5개 국어 README(`README.md`, `README.ko.md`, `README.ja.md`, `README.es.md`, `README.zh.md`), `SECURITY.md`, `CODE_OF_CONDUCT.md`, `AGENTS.md`, OIDC 릴리즈·웹 자동 배포 워크플로를 추가했습니다.

## 1.1.0 (2026-11-29)

- AI 답변 관측의 언급률·인용률에 Wilson 95% 신뢰구간을 계산하고 한영 HTML에 표본 신뢰도와 함께 표시합니다.

- `--ai-referrals`로 GA4 CSV와 서버 액세스 로그를 가져와 AI 엔진별 세션·조회수 또는 유입 요청과 랜딩 경로를 집계하고 한영 보고서에 인용 관측과 함께 표시합니다.

- `search-visibility mcp`로 URL·사이트 감사, 보고서 전후 비교, AI 답변 관측 분석을 한영 stdio MCP 도구로 호출할 수 있습니다.

- `--crawl`과 `--max-pages`로 동일 출처 내부 링크를 탐색하고 깨진 링크, 리다이렉트 체인·루프, 고아 페이지를 한영 CLI·HTML·JSON에 표시합니다.
- URL 감사에서 루트의 `llms.txt`와 `llms-full.txt`를 검사하고 HTTP 응답, Markdown 구조·크기, 동일 출처 링크 표본을 한영 HTML·JSON과 CLI 진단에 표시합니다.
- 관측한 AI 답변에서 자사와 경쟁사의 언급률·인용률·SoV를 집계하고 경쟁사만 인용된 질문과 출처를 한영 HTML·JSON 및 전후 비교 보고서에 표시합니다.

## 1.0.0 (2026-11-28)

- 사이트를 한 명령으로 감사하고 HTTP 상태, robots.txt, 색인 가능성, canonical, 사이트맵과 주요 페이지의 기술 SEO를 확인합니다. `seo-check`는 배포 점검에 사용할 수 있는 종료 코드와 JSON을 제공합니다.
- Google Search Console의 다국어 CSV와 직접 기록한 AI 답변 출처를 한국어·영어 HTML 및 JSON 보고서로 정리합니다. 공유 플랫폼의 소유 프로필 URL도 인용 집계에 포함할 수 있습니다.
- `search-visibility init`으로 실측 설정을 만들고 `search-visibility compare`로 배포 전후 진단 결과, 검색 실적과 AI 출처 집계를 비교합니다.
- 한영 README에서 검색 콘솔, 구조화 데이터, 공유 미리보기, 성능 도구와 AI 답변 인용 관측 절차를 안내합니다.
- npm 패키지에 CLI 두 개를 제공하고 Agent Skills 개별 설치와 Claude Code 마켓플레이스 설치를 지원합니다. Node.js 18과 24에서 배포 구성을 테스트합니다.

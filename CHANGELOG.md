# 변경 이력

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

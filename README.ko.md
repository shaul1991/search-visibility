# <img src="docs/assets/logo.png" alt="Search Visibility logo" width="36" align="center" /> Search Visibility

[English](README.md) · **한국어** · [日本語](README.ja.md) · [Español](README.es.md) · [简体中文](README.zh.md) · **[무료 웹 체크리스트 바로 해보기 ↗](https://search-visibility.js.org/?lang=ko)**

Search Visibility는 AI 검색 가시성(GEO·AEO)과 기술 SEO를 점검하는 오픈소스 CLI이자 MCP 서버입니다. AI 크롤러의 robots.txt 규칙, 선택 사항인 `llms.txt`, 색인 지시와 JSON-LD를 점검하고, Google Search Console 실적과 직접 기록한 AI 답변의 인용을 살펴볼 수 있습니다.

> **설치 없이 10초 만에 테스트하기**: [https://search-visibility.js.org/](https://search-visibility.js.org/) 에서 공개 URL을 입력하면 실시간 체크리스트 확인과 함께, 검색·AI·SNS 크롤러를 **On/Off 토글**해 맞춤형 `robots.txt` 변경 지시가 포함된 **AI 수정 요청 프롬프트**를 바로 복사할 수 있습니다.

![Search Visibility HTML 보고서 미리보기](docs/assets/report-ko.png)

웹 체크리스트에서 동의하면 30일간 임의의 브라우저 ID로 방문, 수동 진단, 보고서 다운로드, 프롬프트 복사, GitHub 클릭을 집계합니다. 이용 통계에는 URL과 IP를 저장하지 않습니다. 선택을 해제하면 공유가 중단됩니다.

## 최적화 실험실

점검 결과에 우선 조치 세 가지와 근거, 재검사 방법을 표시합니다. 웹과 확장에서 초안을 생성하면 메타데이터 변경안을 볼 수 있습니다. 확장에서는 alt가 없는 이미지와 제목 단계가 건너뛴 위치를 30초간 강조할 수 있습니다.

가져오기 화면에서 최적화 실험실을 열어 URL과 HTML을 넣거나 [예시](examples/demo/lab.json)를 여세요. 목표 질문, 경쟁사 인용, 기준 정보, 검색 실적을 분석합니다. 이전 보고서를 함께 열면 배포 전후를 비교합니다. 관련 문장은 검토 후보이며 신호 충족률로 인용률을 예측할 수 없습니다.

```sh
node skills/seo-orchestrator/scripts/visibility.mjs lab examples/demo/lab.json --html > lab.html
```

MCP · `visibility_lab` → `{ "input": { "pages": [{ "url": "https://example.org/", "html": "<h1>Example</h1>" }] } }`

Git에 등록된 정적 HTML은 `search-visibility review-pr page.html https://example.org/`로 변경안을 확인합니다. 대상과 diff를 검토한 뒤 `--approve <미리보기 해시>`를 추가하면 새 브랜치를 푸시하고 GitHub 초안 PR을 엽니다.

## 1분 퀵스타트

Node.js 18 이상이 필요합니다. `npx -y`는 설치 확인 없이 npm에 게시된 CLI를 실행합니다. 예시 URL을 점검할 페이지로 바꾸세요. `--lang`을 생략하면 보고서는 한국어(또는 설정 파일의 `locale`)로 작성되며, 영어 보고서는 `--lang en`으로 만듭니다.

```sh
npx -y search-visibility https://example.com --lang ko
```

Claude Code에서도 같은 점검 도구를 사용하려면 로컬 MCP 서버를 등록하세요.

```sh
claude mcp add search-visibility -- npx -y search-visibility mcp --lang ko
```

[Codex·Cursor 설정 방법](#로컬-mcp-서버-사용)

`npx -y search-visibility --version`은 설치된 버전을 출력합니다. URL 없이 `npx -y search-visibility`만 실행하면 점검·`mcp`·`--init-monitor`·`--help`·`--version` 예시를 담은 빠른 시작 안내를 보여 주고 종료 코드 2로 끝납니다. `--lang`이 없으면 빠른 시작과 `--help`는 `LC_ALL`, `LC_MESSAGES`, `LANG` 중 먼저 설정된 값이 `ko`로 시작할 때 한국어, 그 밖에는 영어로 나옵니다.

출력 경로의 `index.html`을 열고 우선순위가 높은 FAIL·WARN부터 확인하세요. 같은 설정으로 반복 점검하려면 새 작업 폴더에서 스타터를 만들고 `targets`를 편집합니다.

```sh
npx search-visibility init --lang ko
```

```sh
npx search-visibility ./visibility.config.json --out before --lang ko
```

수정 사항을 배포하고 동일한 조건으로 다시 측정한 뒤 비교합니다. `--out`에는 아직 없는 폴더를 지정하세요.

```sh
npx search-visibility ./visibility.config.json --out after --lang ko
npx search-visibility compare before/report.json after/report.json --out comparison --lang ko
```

한 페이지의 검색 기술 진단을 JSON으로 받으려면 다음을 실행하세요. `--expect-indexable`은 공개 전 색인 대상 페이지에 적용합니다. FAIL이 있으면 종료 코드는 1입니다.

```sh
npx --package=search-visibility seo-check https://example.org/ --expect-indexable --json --lang ko
```

사이트 없이 결과를 살펴보려면 [합성 샘플 HTML 보고서](https://github.com/shaul1991/search-visibility/releases/download/v0.5.0/search-visibility-demo.html)를 다운로드해 여세요.

## AI 유입 분석

GA4 방문 페이지 보고서에 **세션 소스 / 매체**를 보조 측정기준으로 추가하고 CSV를 내보냅니다. **세션**과 **조회수**는 내보내기에 포함된 지표를 각각 집계합니다. 방문 페이지 열이 있으면 엔진별 랜딩 페이지도 표시합니다. [GA4 방문 페이지 보고서](https://support.google.com/analytics/answer/12931766)

```bash
search-visibility site.config.json --ai-referrals ./ga4.csv --lang ko
search-visibility https://example.org/ --ai-referrals ./access.log --lang ko
search-visibility --ai-referrals ./examples/ai-referrals/ga4.csv --lang ko
```

- 설정의 `"aiReferrals": "./ga4.csv"`는 설정 파일 기준으로 해석합니다. CLI 옵션이 우선하며 현재 작업 디렉터리를 기준으로 해석합니다.
- UTF-8 BOM, 쉼표·세미콜론 구분자, 한·영·일 헤더를 지원합니다. ChatGPT의 두 호스트는 합산하고 Perplexity, Gemini, Claude, Copilot, You.com, Phind는 각각 집계합니다.
- 서버 CSV에는 `Referrer,Path`를 넣습니다. 선택적 `Method,Status`가 있으면 각각 `GET`과 2xx로 제한합니다. Apache/Nginx Combined Log는 성공한 GET만 집계합니다. 원시 로그에서 얻은 유입 요청 수에는 봇이나 리소스 요청이 포함될 수 있으며, 실제 세션·조회수는 해당 지표를 담은 CSV가 있어야 표시됩니다.
- HTML은 이름이 일치하는 엔진의 소유 출처 인용률과 유입을 함께 표시합니다. 관측과 유입의 기간은 입력에서 맞춰야 하며, 개별 방문을 특정 답변에 귀속할 수 없습니다. 랜딩 경로와 쿼리 문자열이 보고서에 남습니다.

## 주요 기능

| 기능 | 확인할 수 있는 것 |
| --- | --- |
| 기술 진단 | HTTP 리다이렉트·robots.txt·색인 지시·canonical·사이트맵·hreflang·공유 태그·JSON-LD·이미지 alt |
| `llms.txt` 감사 | 선택 파일인 마크다운 인덱스 `/llms.txt`와 전체 문서 묶음 `/llms-full.txt`(`s` 포함)를 검사합니다. 직접 반환된 HTTP 404·410은 INFO, HTTP 200의 HTML 응답은 FAIL, HTTP 403은 파일 존재 여부 미확인입니다. Google 검색은 AI 기능을 포함해 이 파일을 사용하지 않습니다. [인덱스 제안](https://llmstxt.org/) · [문서 묶음 관례](https://www.mintlify.com/docs/ai/llmstxt#llms-full-txt) · [Google 검색 가이드](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide?hl=ko#mythbusting) |
| 내부 링크 크롤링 (`--crawl`) | 동일 출처 BFS 탐색으로 깨진 링크(4xx/5xx)·리다이렉트 체인/루프·사이트맵 고아 페이지 탐지 |
| CI 게이트 (`--fail-on`) | 배포 전에 선택한 색인·canonical·AI 검색 크롤러 규칙의 통과 여부 확인(PR 게이트는 `--init-ci`, 주간 GitHub Actions 점검·이력·추이 대시보드·선택 알림·선택 BYOK 프로브는 `--init-monitor`, [주간 모니터링](#주간-모니터링---init-monitor) 참고) |
| 검색 · AI 크롤러 robots.txt 점검 | 글로벌·지역 검색(`Googlebot`·Yahoo! JAPAN, `Bingbot`, `Yeti`, `Daum`, `Baiduspider`, `360Spider`, `YisouSpider`, `YandexBot`, `Qwantbot`)과 AI 검색(`Kimi-SearchBot` 등)·사용자 요청(`Kimi-User`)·학습용(`GPTBot`, `KimiBot`) 규칙 및 `google`/`naver`/`msvalidate.01`/`baidu`/`yandex` 소유 확인 메타 |
| SNS · 메신저 공유 미리보기 | 텔레그램(`TelegramBot`), 디스코드(`Discordbot` · `theme-color`), Threads/Meta, X, Slack, LinkedIn, 카카오톡(HTTPS `og:image`), LINE(`Linespider`), Hatena(`HatenaBookmark`), WhatsApp, Bluesky(`Bluesky Cardyb`) 크롤러 및 미리보기 점검 |
| Google 검색 실적 & AI 유입 | Search Console CSV(클릭·노출·CTR) + GA4/서버 로그 AI 엔진 리퍼러 유입 집계 |
| AI 답변 관측 & 경쟁사 비교 | 엔진별 브랜드 언급·소유 출처 인용·경쟁사 Share of Voice(SoV)·Citation Gap·Wilson 95% 신뢰구간 |
| Webhook 알림 & 로컬 MCP 서버 | Discord·Telegram·Slack 알림(`--notify-*`), 전후 비교(`compare`), Claude·Cursor·Codex용 stdio MCP(`mcp`) |
| 화이트라벨 HTML 보고서 (CLI) | 점검·`render`·저장 보고서 `--output`에 `--brand-name`·`--brand-logo`·`--accent-color` 적용, 브라우저 인쇄로 A4 PDF 저장. [자세히](#화이트라벨-보고서) |
| Chrome 익스텐션 (MV3) | 현재 탭(`localhost` 포함) 또는 **드래그 선택한 URL · 링크 우클릭** 1클릭 점검 · 소셜 카드 비주얼 미리보기(X·LinkedIn·Slack·Discord·카카오톡) · Markdown 복사·A4 인쇄용 HTML 내보내기(화이트라벨 브랜딩 없음)·스냅샷 비교 · 봇 뷰(원본 SSR vs DOM) 실시간 대조 · AI 인용 클리퍼(AI 답변을 감지할 때만 클립, API 키 없이 `observations.config.json` 내보내기) 및 프롬프트 플레이리스트(Perplexity·ChatGPT·Google·Naver) · 주간 모니터링 YAML(`--init-monitor`) 및 실시간 SVG 배지 복사 · 로컬/고정 도메인 배지 알림 · 크롤러 On/Off 토글 · 프레임워크별 AI 수정 프롬프트 복사. [GitHub Release ZIP으로 설치](#chrome-확장-설치) |
| 브라우저·MCP 보고서 가져오기 | 브라우저 또는 MCP `build_report`에서 실측 보고서 생성. [웹 가져오기 화면](https://search-visibility.js.org/import/)과 확장에서 저장한 보고서 한 개 열기 또는 최대 열 개 비교. 브라우저에서 고른 파일은 기기 안에서 처리 |

### Discord · Telegram · Slack 알림 전송

```sh
search-visibility https://example.org/ --crawl --notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn --lang ko
search-visibility https://example.org/ --crawl --notify-telegram "$TG_BOT_TOKEN:$TG_CHAT_ID" --notify-on fail --lang ko
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-on always --lang ko
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-baseline previous/report.json --lang ko
```

`--notify-baseline`에 이전 점검의 `report.json`을 주면 새로 생긴 문제와 해결된 문제의 이름과 페이지를 각각 최대 다섯 줄로 알립니다. 읽지 못한 페이지의 문제는 해결로 세지 않습니다. 이전 보고서에 없던 페이지는 따로 알리고 그 문제를 새 문제로 세지 않습니다. 점검 규칙 버전이나 언어가 다른 보고서와는 비교하지 않습니다.

## Chrome 확장 설치

최신 확장은 GitHub Release의 ZIP으로 설치합니다.

1. [`search-visibility-chrome-extension.zip`](https://github.com/shaul1991/search-visibility/releases/latest/download/search-visibility-chrome-extension.zip)을 내려받아 새 폴더에 압축을 풉니다. 폴더 최상위에 `manifest.json`이 있습니다.
2. `chrome://extensions`를 열고 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램을 로드합니다**를 누르고 압축을 푼 폴더를 선택합니다.

ZIP으로 설치한 확장은 자동으로 업데이트되지 않습니다. 새 GitHub 릴리스가 있으면 팝업에 업데이트 링크가 나타납니다. 새 ZIP으로 폴더 내용을 바꾼 뒤 확장 카드의 새로고침 버튼을 누르세요. Chrome 웹 스토어 등록본은 스토어 심사를 거쳐 반영되므로 최신 릴리스보다 늦게 갱신될 수 있습니다.

- **프롬프트 플레이리스트.** 팝업에 질문을 최대 30개 저장하고 Perplexity, ChatGPT, Google, Naver에서 새 탭으로 엽니다. Google 링크는 일반 검색이라 AI 개요가 항상 나오지는 않습니다.
- **AI 인용 클리퍼.** ChatGPT Search, Perplexity, Gemini, Claude, Microsoft Copilot, Google AI Mode, Google AI Overviews, Naver AI Briefing을 인식합니다. 페이지에서 AI 답변 영역을 감지할 때만 클립하며, 감지하지 못하면 'AI 답변 미감지'를 표시하고 클립 버튼을 보여 주지 않습니다. 인용 URL은 답변 영역 안의 링크만 모으고, 플랫폼 자체의 앱·로그인·정책·광고 링크는 빼고 클립당 최대 40개를 저장합니다. 답변이 없는 대화형 AI 화면에서는 직접 선택한 답변 글과 그 안의 링크만 클립합니다.
- **내보내기.** 내보내기 버튼은 팝업에 입력한 브랜드 이름과 소유 도메인(이 브라우저에만 저장)을 담은 `observations.config.json`을 내려받습니다. [가져오기 화면](https://search-visibility.js.org/import/)에서 열거나(브랜드가 비어 있으면 입력을 요청) `npx -y search-visibility observations.config.json --lang ko`로 분석합니다. CLI는 파일에 브랜드가 있어야 실행됩니다.
- **실시간 SVG 배지.** 웹 체크리스트와 확장에서 복사한 배지 Markdown은 Worker API `https://search-visibility-web.shaul1991.workers.dev/api/badge.svg?url=<인코딩한 URL>`을 쓰며, URL의 계정 정보·쿼리·`#` 조각은 지웁니다. `search-visibility.js.org`는 정적 사이트라 `/api/` 경로가 없습니다. 점검 API(`/api/audit?url=`)도 Worker 주소에 있습니다.

## 규칙별 CI 게이트 실행

미리보기 서버를 띄운 뒤 배포 전에 점검을 실행합니다.

```sh
npx search-visibility http://127.0.0.1:4321 --ci \
  --fail-on noindex,missing-canonical,blocked-ai-bots --format markdown --lang ko
```

- `noindex`는 색인을 의도한 페이지에 알려진 검색 크롤러에 적용되는 `noindex` 또는 `none` 지시가 확인됐는지 검사합니다. URL을 직접 지정하면 색인 대상으로 간주합니다. 설정 파일에서는 `expectIndexable: true`를 지정하고 의도적으로 제외한 페이지를 `intentionallyExcluded`에 넣습니다. 색인 의도를 지정하지 않으면 미확인으로 표시하고 의도적 제외 페이지는 건너뜁니다.
- `missing-canonical`은 HTML의 `<head>`와 HTTP `Link` 헤더에 canonical 선언이 없는지 확인합니다. 두 출처를 모두 관측해야 누락을 확정할 수 있습니다. 유효하지 않은 선언은 별도 진단에 표시합니다.
- `blocked-ai-bots`는 최종 URL에서 알려진 AI 검색 크롤러를 차단하는 robots.txt 규칙을 확인합니다. 학습용·사용자 요청용·그라운딩 크롤러는 이 규칙의 대상에서 제외됩니다.

설정 파일에 `"failOn": ["noindex", "blocked-ai-bots"]`를 지정하면 CLI나 MCP `build_report`에서 정책을 재사용할 수 있습니다. 명령줄의 `--fail-on`으로 해당 실행에서 적용할 정책을 선택합니다.

웹 체크리스트와 Chrome 확장의 CI 게이트에서 같은 규칙을 선택할 수 있습니다. 웹 점검 API(`https://search-visibility-web.shaul1991.workers.dev/api/audit`)는 쿼리 매개변수 `failOn=noindex,blocked-ai-bots`를 받습니다. MCP의 `audit_url`·`audit_site`는 선택 인수 `failOn` 배열을 받습니다. `audit_url`에서 색인 대상 페이지의 `noindex`를 확인하려면 `expectIndexable: true`도 지정합니다.

브라우저 가져오기 화면은 설정의 대상 페이지를 가져올 수 없으므로 대상 페이지의 정책 검증은 CLI나 MCP에서 실행합니다. robots.txt를 읽지 못했거나 HTML이 잘렸거나 응답 헤더를 관측하지 못하면 선택한 검사 결과가 미확인으로 남을 수 있습니다. 확장의 현재 탭에서는 DOM의 차단 지시를 확인할 수 있으며, 헤더 지시의 부재를 확인하려면 HTTP 응답을 점검해야 합니다. [채널별 지원 범위와 제한](docs/channel-parity.md)

종료 코드 `0`은 선택한 위반 없이 완료, `1`은 위반 발견, `2`는 입력·수집·쓰기 오류 또는 게이트 미확인을 뜻합니다. 전체 FAIL을 검사하려면 규칙 정책 없이 `--ci`를 실행하거나 기존 `--fail-on-findings`를 사용합니다. 점검은 기존처럼 `report.json`과 `index.html`을 생성합니다. 자동 처리용 요약은 `--format json`, GitHub Actions 단계 요약은 `--format markdown`을 사용합니다.

`--min-score 80`은 공용 CI 규칙 세 가지로 계산한 100점 만점 점수의 통과 기준을 지정합니다. 근거가 부족하면 점수는 미확인입니다. 규칙 또는 점수 게이트는 `--format sarif`로도 출력할 수 있습니다.

`--ci --fail-on warning --ci-format github-annotations`는 심각도와 점수 기준을 함께 적용합니다. 배포 정책의 기본값은 80점과 오류 기준입니다. 출력 형식은 `text` 또는 `json`으로도 지정할 수 있습니다. `--init-ci`로 기존 파일을 덮어쓰지 않고 `.github/workflows/search-visibility.yml`을 생성합니다. 감사할 URL은 저장소 변수 `SEARCH_VISIBILITY_URL`에 지정합니다.

`--crawl`을 사용하면 CI 규칙과 점수에 크롤링으로 확인한 HTML 페이지를 최종 URL별로 한 번씩 반영합니다. 로컬 디렉터리를 다시 검사할 때는 CLI가 앞서 생성한 HTML 보고서를 건너뜁니다.

## 주간 모니터링 (`--init-monitor`)

저장소 최상위에서 실행하면 매주 점검하는 GitHub Actions 워크플로를 만듭니다. 이미 있는 파일은 덮어쓰지 않습니다.

```sh
npx -y search-visibility --init-monitor --url https://example.com --lang ko
```

명령은 `.github/workflows/search-visibility-monitor.yml`을 만들고 stdout에는 그 경로 한 줄만 출력합니다. 다음 단계 안내는 stderr로 나오며, 현재 폴더에 `.git`이 없으면 경고합니다. GitHub는 저장소 최상위의 워크플로만 실행하기 때문입니다. 웹 체크리스트와 Chrome 확장의 '모니터링 YAML 복사'도 점검한 URL로 같은 워크플로를 만듭니다.

- **점검 URL.** `--url` 값은 기본 URL `SEARCH_VISIBILITY_DEFAULT_URL`로 들어가며 출처와 경로만 남습니다. 계정 정보·쿼리·`#` 조각은 빠집니다. 저장소 변수 `SEARCH_VISIBILITY_URL`(Settings → Secrets and variables → Actions → Variables)이 있으면 그 값이 우선합니다. 둘 다 없으면 점검 단계가 이 설정 위치를 안내하고 종료 코드 2로 실패합니다.
- **선택 시크릿.** `SLACK_WEBHOOK_URL`, `DISCORD_WEBHOOK_URL`은 점검 단계의 알림에 쓰입니다. `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `PERPLEXITY_API_KEY`는 AI 프로브 단계에만 전달되며, 이 단계는 저장소 최상위에 `prompts.json`(`--probe` 형식)이 있을 때만 실행됩니다. 프로브가 실패해도 실행은 계속됩니다. 공급자 API 호출에는 비용이 발생할 수 있습니다.
- **권한.** `audit` job은 읽기 전용입니다(`contents: read`, 자격 증명을 남기지 않는 checkout). 점검·선택 프로브·대시보드를 실행하고 `reports/`를 1일 보관 artifact로 `commit` job에 넘깁니다. `contents: write` 권한은 보고서를 커밋하는 `commit` job에만 있습니다. push가 403으로 실패하면 Settings → Actions → General → Workflow permissions에서 Read and write permissions를 허용하고 브랜치 보호 규칙을 확인하세요.
- **버전 고정.** 모든 `npx` 호출은 파일을 만든 릴리스로 고정됩니다(예: `search-visibility@1.11.0`). 올리려면 파일 안의 `@<버전>`을 모두 바꿉니다.
- **일정.** 매주 월요일 00:00 UTC(`cron: "0 0 * * 1"`)에 `--crawl`로 점검합니다. 바로 실행하려면 Actions → Search Visibility Monitor → Run workflow 또는 `gh workflow run search-visibility-monitor.yml`을 사용합니다.
- **결과 보기.** 실행마다 `reports/history/<날짜>/`와 대시보드 `reports/dashboard/index.html`을 커밋합니다. 첫 실행은 그 회차 보고서를 복사하고, 2회차는 두 실행의 전후 비교, 3회차부터는 최근 최대 10회의 추이 보고서가 됩니다. 저장소에 커밋되는 정적 HTML이므로 로컬에서 열거나 GitHub Pages로 게시해서 봅니다.
- **보고서 언어.** `--lang en`과 `--lang ko`만 지원합니다. `--lang`이 없으면 `LC_ALL`, `LC_MESSAGES`, `LANG` 중 먼저 설정된 값이 `ko`로 시작할 때 한국어, 그 밖에는 영어입니다. 웹·확장의 일본어·스페인어·중국어 화면에서 복사한 워크플로는 영어 보고서를 만듭니다.
- **비용.** 공개 저장소에서 표준 GitHub 호스팅 러너로 실행하는 GitHub Actions는 무료입니다. 비공개 저장소에서는 요금제에 포함된 사용량에서 차감됩니다. [GitHub Actions 요금 안내](https://docs.github.com/en/billing/concepts/product-billing/github-actions)(영문)

## 보고서 내보내기와 추가 근거 수집

```bash
npx search-visibility render before/report.json --output audit.html --lang ko
npx search-visibility compare before/report.json middle/report.json after/report.json --output trend.html --lang ko
npx search-visibility https://example.org --generate llms.txt,json-ld --out-dir drafts --lang ko
npx search-visibility --probe prompts.json --dry-run --max-requests 8 --lang ko
npx search-visibility --parse-logs 'logs/*.log.gz' --format nginx --lang ko
```

- **HTML 보고서.** 점검 결과, 저장 보고서 또는 비교 결과를 `--output`으로 오프라인 HTML 한 파일에 저장합니다. 보고서 2~10건을 비교할 수 있습니다. 웹·확장에서도 한 건을 열거나 최대 열 건을 로컬에서 비교합니다. 새 크롤링 보고서에는 내부 링크 발견 트리와 정상 HTML 응답에서 관측한 준비 신호가 표시됩니다.
- **파일 초안.** `llms.txt`, `llms-full.txt`, `json-ld`, `robots-ai`, `all` 중에서 선택합니다. 로컬 HTML 폴더는 `--site-url`로 배포 기준 URL을 지정합니다. robots 초안에는 `--robots-policy search=allow,training=block`처럼 정책을 선택합니다. 기존 출력 파일을 교체하려면 `--force`를 사용합니다. 적용 전에 사이트 내용과 정책에 맞는지 확인합니다.
- **AI 질의 수집.** `{"brand":"Example","domains":["example.org"],"prompts":["어떤 도구를 검토해야 할까?"],"facts":{"가격":"무료"}}`처럼 JSON 파일을 작성합니다. 로컬 프로세스는 설정된 `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `PERPLEXITY_API_KEY`를 사용합니다. 드라이런으로 요청 수와 토큰 추정치를 확인합니다. 실제 실행에서는 API 관측 결과와 브라우저로 가져올 수 있는 `observations.config.json`을 생성합니다. 인용 근거, 감성 추정, 기준 정보 불일치 표시는 답변 검토에 사용합니다. 선택 항목인 `locale`과 `region`은 비교용 기록이며 API 호출 지역을 지정하지 않습니다. [예시 질문 파일](examples/probe/prompts.json)을 참고하세요.
- **크롤러 로그.** `nginx`, `clf`, `cloudflare-json`, `vercel` 형식을 지원합니다. 관측한 HTTP 403과 robots.txt 스냅샷을 비교하려면 `--robots-file robots.txt --robots-url https://example.org/robots.txt`를 함께 지정합니다. User-Agent 집계는 요청이 스스로 밝힌 봇 이름을 기준으로 합니다. 웹·확장 가져오기 화면에서도 파일을 브라우저에서 분석합니다.

로컬 MCP 서버는 `render_report`, `compare_report_history`, `generate_geo_assets`, `probe_ai_answers`, `analyze_crawler_logs`를 제공합니다. 질의 수집은 로컬 프로세스에서 실행하며 MCP에서는 드라이런이 기본입니다.

실행 중인 `probe_ai_answers` 요청을 취소하면 남은 질문과 재시도가 중단됩니다. 현재 요청은 이미 공급자에 도달했을 수 있습니다.

`--html`은 `report.html` 또는 `comparison.html`을 생성합니다. 이름을 지정하려면 `--output`을 사용합니다. 대상 인수 없이 `--generate`를 사용하면 `--format llms|jsonld|all`을 선택할 수 있으며 기본 출력 폴더는 `./search-visibility-patches`입니다. 로컬 HTML과 마크다운에서 제목·설명·지원하는 구조화 데이터를 추출합니다. 크롤러 정책 변경은 `robots-ai-patch.txt`에 검토용 diff로 표시합니다. 생성이나 로그 분석에 `--out`을 지정하면 가져오기용 표준 보고서를 저장합니다.

프로브 설정은 `prompts` 대신 `queries`와 문자열 형태의 경쟁사 이름을 받습니다. 별도 기준 데이터는 `--facts facts.json`으로 지정합니다. HTTP 429 재시도는 `--max-requests`에 포함됩니다. API 키가 없으면 수동 수집한 관측을 가져올 수 있습니다.

```sh
npx search-visibility --compare before/report.json after/report.json --html
npx search-visibility ./dist --site-url https://example.org/ --generate --format all --robots-policy search=allow,training=block --out reports/drafts
npx search-visibility --probe --prompts prompts.json --facts facts.json --dry-run --max-requests 8
npx search-visibility --parse-logs 'logs/*.log.gz' --format nginx --out reports/logs
npx search-visibility --merge-signals before/report.json --gsc pages.csv --ga4 landing.csv --out reports/merged
```

## 화이트라벨 보고서

CLI는 점검 결과, `render`, `--output`으로 다시 출력하는 저장 보고서의 HTML에 브랜드를 입힐 수 있습니다.

```sh
npx -y search-visibility https://example.com --lang ko \
  --brand-name "Acme Agency" --brand-logo https://acme.example/logo.png --accent-color "#2563eb"
npx -y search-visibility render before/report.json --output client.html --brand-name "Acme Agency" --lang ko
```

- `--brand-name <이름>`은 상단에 브랜드명을 표시합니다. 제목과 큰 제목에는 제품명 대신 '검색·AI 가시성 보고서'가 쓰이고, 맨 아래에는 작은 'Search Visibility(MIT)로 생성' 문구가 남습니다.
- `--brand-logo <https URL>`은 로고를 넣습니다. 보고서 CSP는 그 로고 출처의 이미지만 허용하며, 보고서를 열면 로고 서버에 이미지 요청이 갑니다.
- `--accent-color <#hex>`는 헤더 색을 지정합니다. 헤더 글자는 화면에서 명암비 4.5:1 이상이 되도록 흰색 또는 검은색으로 정해집니다.
- 잘못된 값(https가 아니거나 계정 정보가 들었거나 호스트가 도메인 이름·IPv4 주소가 아닌(IPv6 등) 로고, hex가 아닌 색, 빈 이름)은 경고를 출력하고 무시합니다. `report.json`에는 정제된 브랜딩만 저장합니다. 브랜딩된 보고서를 `render`하거나 다시 출력하면 지정한 옵션만 바뀌고 저장된 이름·로고·색은 유지됩니다.
- A4 PDF는 HTML을 브라우저에서 열고 인쇄 → PDF로 저장을 선택해 만듭니다. 인쇄할 때 헤더는 흰 배경, 어두운 글자, 액센트 색 윗선으로 바뀝니다.
- `compare`와 `--compare`는 브랜딩을 지원하지 않습니다. 브랜딩 옵션을 주면 파일을 만들지 않고 종료 코드 2로 끝납니다. 브랜딩은 각 보고서를 점검하거나 `render`할 때 적용하세요.
- 웹 체크리스트와 Chrome 확장의 HTML 내보내기에는 브랜딩 옵션이 없습니다. 두 채널의 가져오기 화면은 CLI `report.json`에 저장된 브랜딩을 표시하며, 미리보기의 외부 로고는 사용자가 불러오기를 선택할 때만 표시합니다.

## MCP 생태계 레시피

`check_ecosystem`으로 프로젝트 파일을 확인하고 Playwright·Google Analytics·GitHub 연동 설정을 받습니다. Search Console은 페이지 내보내기 또는 별도로 설정한 신뢰할 수 있는 MCP를 사용합니다. `merge_external_signals`는 감사 페이지에 GSC·GA4 실측 수치를 연결하고 브라우저 캡처와 정적 근거를 비교합니다. `generate_geo_patches`는 검토용 파일을 저장하고 `parse_bot_logs`는 프로젝트의 로그 한 건을 스트리밍으로 처리합니다. MCP 서버는 리소스 두 개와 워크플로 프롬프트 네 개를 제공합니다. [MCP 설정과 연동 레시피](docs/mcp-ecosystem.ko.md)

## 상용 서비스의 작업을 로컬에서 수행하는 방법

CLI와 가져오기 도구는 오픈소스입니다. BYOK 모델 호출과 외부 호스트에는 비용이 발생할 수 있습니다. 아래 작업은 직접 수집하거나 제공한 근거를 사용합니다.

| 서비스 | 작업 | Search Visibility 활용 |
| --- | --- | --- |
| [Otterly.AI](https://help.otterly.ai/prompt-detail-analysis) | 프롬프트와 인용 추적 | 로컬 BYOK 프로브를 반복하거나 수동 관측을 가져와 같은 조건의 표본을 비교합니다. |
| [Peec AI](https://help.peec.ai/article/what-is-share-of-voice-and-how-is-it-calculated) | 경쟁사 점유율 비교 | 추적 브랜드를 정의하고 표본의 언급 점유율, 인용, 감성 추정을 비교합니다. |
| [AthenaHQ](https://answers.athenahq.ai/athenahq-official-ai-search-visibility-platform-features) | 가시성과 유입 자료 연결 | GSC·GA4 내보내기를 페이지 감사에 연결하고 개선 우선순위가 높은 URL을 검토합니다. |
| [Profound](https://www.tryprofound.com/) | 진단을 검토 가능한 수정으로 연결 | AI 답변을 기준 정보와 비교하고 GEO 파일 초안을 만듭니다. 검토 후 GitHub MCP를 사용합니다. |
| [Semrush](https://www.semrush.com/kb/1626-ai-visibility-features) / [Ahrefs](https://ahrefs.com/brand-radar) | 경쟁사 프롬프트와 인용 격차 분석 | 직접 고른 질문, 인용 URL, 실측 내보내기를 사용합니다. 분석 범위는 입력 표본에 따릅니다. |

## AI 에이전트에게 시키는 법 (프롬프트 예시)

Claude Code, Codex, Cursor, Antigravity 같은 코딩 에이전트에 **스킬**(`npx skills add shaul1991/search-visibility ...`) 또는 **로컬 MCP 서버**(`search-visibility mcp`)를 연결한 뒤, 아래처럼 자연어로 바로 지시하면 진단부터 코드 수정·재검증까지 한 번에 진행할 수 있습니다.

### 1. 배포된 사이트 종합 진단 & 우선순위 수정
```text
search-visibility로 https://example.com 을 점검하고,
FAIL과 WARN 항목을 우선순위대로 정리해 줘.
우리 저장소 코드에서 바로 고칠 수 있는 메타 태그·canonical·robots.txt·JSON-LD 문제가 있으면 수정하고 다시 검증해 줘.
```

### 2. 내부 링크 크롤링 + `llms.txt` 점검
```text
search-visibility https://example.com --crawl --max-pages 40 --lang ko 를 실행해서
깨진 내부 링크(4xx/5xx), 2홉 이상 리다이렉트 체인, 사이트맵 고아 페이지, llms.txt 진단을 확인해 줘.
문제가 있는 경로를 코드베이스에서 찾아 수정안까지 제안해 줘.
```

### 3. 경쟁사 AI 답변 비교 (Share of Voice & Citation Gap)
```text
visibility.config.json에 우리 브랜드와 경쟁사 설정을 넣고 observations.json을 분석해 줘.
경쟁사는 인용됐는데 우리가 빠진 질문(Citation Gap)과 Wilson 95% 신뢰구간을 요약하고,
빠진 질문에 대응할 문서·구조화 데이터 보강 계획을 만들어 줘.
```

### 4. 배포 전후 비교 (`compare`) & AI 유입 연결
```text
배포 전 보고서(before/report.json)와 배포 후 보고서(after/report.json)를 search-visibility compare로 비교해 줘.
ga4.csv의 AI 엔진 유입(ChatGPT, Perplexity, Gemini, Claude)과 함께
실제로 개선된 지표와 아직 남은 과제를 한 페이지로 요약해 줘.
```

### 5. PR마다 깨진 SEO/링크를 막는 CI 게이트 추가
```text
이 저장소의 GitHub Actions 워크플로에 빌드 후 로컬 서버를 띄워
npx search-visibility http://127.0.0.1:4321 --crawl --fail-on-findings 를 실행하는 검색 가시성 게이트를 추가해 줘.
```

> **팁**: AI에게 **목표 URL(또는 로컬 빌드 경로)**, **대상 채널(Google·네이버·카카오·ChatGPT/Perplexity 등)**, **코드 수정까지 할지 / 진단 보고서만 볼지** 세 가지를 함께 알려주면 가장 정확한 결과를 얻을 수 있습니다.

## 검색·AI 가시성 실측 도구

보고서에서 영향을 받는 URL과 근거를 확인한 뒤, 아래 도구에서 공개 URL을 검증하세요. 수정 후 결과를 저장하고 다음 보고서와 비교합니다.

### 검색엔진 공식 콘솔·수집·제출

| 공식 도구 | 보고서에서 이어서 할 일 |
| --- | --- |
| [Google Search Console](https://search.google.com/search-console/about) | URL 검사에서 색인 상태와 Google이 선택한 canonical을 확인합니다. 실적에서 기간·필터를 정하고 CSV를 내보냅니다. |
| [Naver Search Advisor](https://searchadvisor.naver.com/) | 사이트 간단 체크에서 웹페이지 최적화를 확인하고, 소유 확인 후 웹마스터 도구에서 수집을 요청합니다. |
| [Daum 검색등록](https://register.search.daum.net/index.daum) | 사이트나 블로그를 등록하고 접수 상태를 조회합니다. |
| [Bing Webmaster Tools](https://www.bing.com/webmasters/about) | 소유 확인 후 URL 검사와 사이트맵 제출을 이용합니다. |
| [IndexNow](https://www.indexnow.org/) | 참여 검색엔진에 추가·수정·삭제된 URL을 알립니다. 접수 후 색인 상태는 해당 엔진에서 확인합니다. |

### 구조화 데이터·공유 미리보기·성능

| 공식 도구 | 보고서에서 이어서 할 일 |
| --- | --- |
| [Google Rich Results Test](https://search.google.com/test/rich-results) | Google이 지원하는 리치 결과 유형과 필수 속성 오류를 확인합니다. |
| [Schema Markup Validator](https://validator.schema.org/) | Schema.org 타입과 속성을 확인합니다. |
| [Meta Sharing Debugger](https://developers.facebook.com/tools/debug/) | 공유 카드와 수집 정보를 확인하고 Scrape Again으로 다시 가져옵니다. |
| [Kakao Sharing Debugger](https://developers.kakao.com/tool/debugger/sharing) | 카카오 로그인 후 공유 미리보기를 확인하고 수정된 Open Graph 정보가 반영되도록 캐시를 초기화합니다. |
| [PageSpeed Insights](https://pagespeed.web.dev/) / [Lighthouse](https://developer.chrome.com/docs/lighthouse/overview/) | 공개 URL의 실험실 측정과 수집된 현장 데이터가 있는지 PSI에서 확인합니다. 로컬 URL은 Chrome DevTools의 Lighthouse에서 측정합니다. |

### AI 답변 인용 실측

1. 퀵스타트의 `search-visibility init`으로 설정을 만들고 `targets`, `brand`, `domains`를 채웁니다. 공유 플랫폼의 내 계정도 집계하려면 `ownedUrlPrefixes`를 지정합니다.
2. ChatGPT Search, Perplexity, Google AI 개요·AI 모드, 네이버 AI 브리핑, Gemini에서 직접 질문하고 각 답변과 링크를 기록합니다. 엔진·질문·로캘·관측 시각·답변·출처를 `observations` 배열이나 설정 파일 기준 상대 경로의 JSON에 저장합니다. 첫 수집부터 모든 관측에 `mode`·`locale`·`region`(실제 접속 지역)·`run`(반복 회차)을 넣으세요. 전후 비교에는 네 가지가 모두 필요합니다.
3. Search Console 실적을 함께 보려면 기준 보고서를 만들기 전에 `searchConsole`을 `file`·`property`·`reportType`·`searchType`·`aggregation`·`timeZone`·`filters`·`period`(`start`, `end`, `complete: true`)를 담은 객체로 지정합니다([필드](docs/search-console.ko.md)). `search-visibility`로 기준 보고서를 만든 뒤 엔진별 관측 수, 브랜드 언급률, 소유 출처 인용률을 확인합니다.
4. 배포 후 같은 조건으로 답변을 다시 수집합니다. Search Console은 같은 설정으로, 겹치지 않는 같은 길이의 이후 기간을 내보냅니다. 새 보고서를 만들고 `search-visibility compare`를 실행합니다. 조건이 맞는 항목에만 증감이 표시됩니다. 차이와 함께 표본 수를 확인하세요. 답변 변동은 배포 효과를 단독으로 입증하기 어렵습니다.

## 판정 기준

- **항목별 도움말.** 웹 체크리스트, HTML 보고서, Chrome 확장 팝업에서 항목이나 지표 옆의 `?`를 열면 점검 대상, 활용 서비스와 확인 방법을 볼 수 있습니다. CLI·MCP JSON의 진단 항목에 있는 `checkId`로 `checkHelp`에서 해당 언어의 설명과 제공되는 참고 링크를 찾을 수 있습니다. 체크리스트와 CI 점수는 Search Visibility가 관측한 점검 결과로 계산합니다.
- **페이지 접근.** 최종 응답이 HTTP 오류를 반환하거나 알려진 접근 확인 화면(챌린지)이 감지되면 페이지 콘텐츠 점검과 전체 점수는 미확인입니다. 관측한 페이지 HTTP 상태와 별도로 수집한 robots.txt·`llms.txt` 근거는 보고서에 표시합니다. 웹과 확장의 AI 수정 프롬프트는 접근 문제부터 확인하도록 안내합니다. 해당 페이지의 CI 규칙은 미확인이며, `--fail-on error`처럼 심각도를 명시한 정책은 관측된 HTTP 접근 오류로 실패할 수 있습니다. 확장의 현재 탭 점검은 DOM에 나타난 챌린지 신호를 확인할 수 있으며, 페이지 HTTP 상태와 응답 헤더는 미관측으로 표시합니다.
- **robots.txt** 규칙은 최종 URL의 경로와 쿼리에 적용합니다. robots.txt를 읽지 못하면(429·5xx·타임아웃·네트워크 오류) 크롤러 접근은 **미확인**이며 "허용"으로 표시하지 않습니다. 웹 체크리스트와 확장은 토글을 없애고 AI 프롬프트도 robots.txt 변경을 지시하지 않습니다. JSON은 `"decision": "unknown"`, `"allowed": null`입니다(웹 API는 이 봇을 `crawlerMatrix`가 아닌 `crawlerUnverified`에 담습니다). 404는 문서화된 "제한 규칙 없음" 근거를 표시합니다.
- **Kimi·DeepSeek.** `Kimi-SearchBot`(검색)과 `Kimi-User`(사용자 요청)를 차단하는 규칙은 WARN입니다. Kimi는 사용자 요청에는 robots.txt가 직접 적용되지 않을 수 있다고 설명합니다. 학습용 `KimiBot` 차단은 INFO입니다. DeepSeek 검색 문서에는 크롤러 이름과 robots.txt 처리 방식이 없어 접근 여부를 판정할 수 없습니다.
- **색인 차단**(robots 메타·`X-Robots-Tag`의 `noindex`·`none`·날짜가 지난 `unavailable_after`, 해석할 수 없는 날짜는 판정하지 않음)은 대상 봇·출처·지시값과 함께 점수 위에 표시합니다. 의도적으로 제외한 페이지는 `intentionallyExcluded`, `--expect-excluded` 또는 웹·확장 체크박스로 지정합니다. 확장의 현재 탭 점검은 HTTP 상태와 헤더를 미관측으로 표시합니다. 결과가 아주 많으면 차단 근거는 50건, JSON-LD 블록 상세는 200개까지 표시하고 생략한 수를 알립니다.
- **이미지**: 이미지 수와 `alt` 속성이 없는 이미지 수를 표시합니다. 빈 `alt`는 장식용 표시이므로 누락으로 세지 않습니다. 메뉴와 하단에 글자가 많아도 본문이 이미지 위주이고 글자가 적으면 경고합니다. CSS 배경 이미지는 확인하지 않습니다.
- **JSON-LD**는 블록별로 문법 오류, `@type` 없음, 필수 속성 누락, 검사한 속성 확인, 상세 검사 미지원을 구분합니다. 통과는 나열한 속성 범위만 뜻합니다.
- **hreflang**은 HTML, HTTP `Link` 헤더, XML 사이트맵 선언을 인정하고 코드·자기 참조·반환 링크·충돌을 검사합니다. 수집 범위 밖 대상은 미확인, `x-default` 부재는 선택 안내입니다.
- **같은 제목·설명**: 한 번에 여러 페이지를 점검하면(`targets`, 사이트맵, `audit_site`) 같은 사이트의 색인 대상 페이지 중 제목이나 설명이 같은 페이지에 WARN을 표시하고 나머지 페이지를 나열합니다. 색인 제외 페이지, 점검에 실패한 페이지, 언어판, canonical이 다른 URL을 가리키는 페이지는 비교하지 않습니다. 호스트만 다른 canonical(스테이징 사본 등)은 그 페이지 자신으로 봅니다. EUC-KR처럼 UTF-8이 아니어서 글자가 깨진 제목과 설명은 비교하지 않습니다. 한 페이지 점검(웹 체크리스트, 확장, `audit_url`)과 `--crawl` 실행에서는 비교하지 않습니다.
- **`compare`**는 Search Console과 AI 결과에 비교 가능·조건 다름·조건 미확인을 표시하고, 조건이 다르거나 없으면 사유와 함께 `delta: null`을 반환합니다. Search Console은 속성·보고서·검색 유형·집계 단위·시간대·필터와 길이가 같고 겹치지 않는 완료된 기간이 필요합니다. AI 답변은 질문 원문·엔진·`mode`·`locale`·`region`·`run`이 같은 것끼리 짝짓고, 한글 이름의 언급 집계 규칙이 다른 버전의 보고서와는 증감을 계산하지 않습니다. 사이트 FAIL·WARN 증감은 같은 페이지·색인 목표·규칙 버전이고 robots.txt를 읽었을 때만 계산합니다.
- **모든 채널이 같은 판정**을 사용합니다. CLI, MCP, 웹 체크리스트, 확장은 같은 크롤러 목록을 같은 수준으로 점검하고(예: Googlebot 차단은 FAIL), robots.txt는 앞 500KiB(Google 문서의 상한)까지 읽으며, 복사하는 확인 명령의 URL은 따옴표로 감쌉니다. 채널이 관측할 수 없는 항목은 화면에 알립니다([채널 일치 범위와 플랫폼 제한](docs/channel-parity.md)). `compare`가 비교하지 않는 입력은 `notCompared`에 나열합니다.

[판정 기준 문서](docs/page-signals.ko.md) · [Search Console 조건](docs/search-console.ko.md) · [AI 전후 비교](docs/ai-comparison.ko.md) · [다국어 URL](docs/localized-pages.ko.md)

## 검색 콘솔 실측 데이터 가져오기

모두 직접 준비한 로컬 파일이며 계정에 로그인하지 않습니다. 한 가지 입력만으로도 보고서를 만들 수 있습니다.

| 설정 키 | 입력 | 확인할 수 있는 것 |
| --- | --- | --- |
| `urlInspection` | 저장한 Google URL Inspection API 응답 | 현재 canonical(HTML·헤더)과 Google의 마지막 관측 대조. [가이드](docs/url-inspection.ko.md) |
| `googleAiPerformance` | 생성형 AI 실적 CSV | 웹 합계와 분리한 AI 노출, 클릭·CTR은 미제공. [가이드](docs/google-ai.ko.md) |
| `bingAiPerformance` | AI Performance 기록 JSON | Total Citations와 질의별 Citation Share, 각 분모. [가이드](docs/bing-ai.ko.md) |
| `naverSearchAdvisor` | 서치어드바이저 기록 JSON | 수집 오류와 추이, 색인 지표, 웹 검색 노출·클릭, 다음 확인 항목. [가이드](docs/korea-search.ko.md) |

```sh
git clone https://github.com/shaul1991/search-visibility && cd search-visibility
npm run visibility -- examples/url-inspection/config.json
npm run visibility -- examples/google-ai/performance.config.json
npm run visibility -- examples/bing-ai/performance.config.json
npm run visibility -- examples/korea-search/advisor-blocked.config.json
```

**명령줄 없이:** [웹 가져오기 화면](https://search-visibility.js.org/import/)이나 확장 팝업의 가져오기 화면을 엽니다. `report.json` 한 개를 선택하거나 끌어다 놓으면 저장한 보고서를 열고, 최대 열 개까지 비교합니다. CLI `--crawl` 보고서에서는 기록된 깨진 링크, 리디렉션, 탐색에서 도달하지 못한 사이트맵 URL을 확인할 수 있습니다. 새 보고서를 만들려면 설정 파일과 그 설정이 가리키는 파일을 함께 넣거나 내보낸 파일마다 종류를 선택합니다. 파일은 브라우저에서만 읽고 업로드하지 않습니다. 이 화면은 `targets`·`sitemap`의 페이지를 점검하지 않으므로 페이지 점검과 현재 URL 대조는 CLI나 MCP에서 실행하세요. AI 도구에서는 같은 설정과 파일 내용을 MCP `build_report`에 전달합니다.

## 플랫폼별 가이드

| 주제 | 문서 |
| --- | --- |
| CLI 설정과 실제 데이터 입력 | [한국어](docs/workbench.ko.md) |
| Search Console CSV 가져오기 | [한국어](docs/search-console.ko.md) · [English](docs/search-console.en.md) |
| 다국어 URL·canonical·hreflang | [한국어](docs/localized-pages.ko.md) · [English](docs/localized-pages.en.md) |
| robots.txt·색인·JSON-LD 판정 기준 | [한국어](docs/page-signals.ko.md) · [English](docs/page-signals.en.md) |
| Google URL 검사와 현재 페이지 대조 | [한국어](docs/url-inspection.ko.md) · [English](docs/url-inspection.en.md) |
| 네이버·Daum 검색과 네이버 AI 브리핑 | [한국어](docs/korea-search.ko.md) · [English](docs/korea-search.en.md) |
| ChatGPT Search 인용과 유입 | [한국어](docs/chatgpt-search.ko.md) · [English](docs/chatgpt-search.en.md) |
| Perplexity 모드별 관측 | [한국어](docs/perplexity-search.ko.md) · [English](docs/perplexity-search.en.md) |
| Google AI 개요와 AI 모드 | [한국어](docs/google-ai.ko.md) · [English](docs/google-ai.en.md) |
| Gemini 웹 앱 출처 관측 | [한국어](docs/gemini-app.ko.md) · [English](docs/gemini-app.en.md) |
| Bing·Copilot 인용과 콘솔 지표 | [한국어](docs/bing-ai.ko.md) · [English](docs/bing-ai.en.md) |
| AI 관측 조건과 전후 비교 | [한국어](docs/ai-comparison.ko.md) · [English](docs/ai-comparison.en.md) |
| 공개 프로젝트 비교 | [한국어](docs/landscape.ko.md) · [English](docs/landscape.en.md) |

## 개별 Agent Skill 설치

[Agent Skills](https://agentskills.io) 형식을 지원합니다. 아래 명령은 `seo-orchestrator` 하나를 Claude Code와 Codex용으로 설치합니다. 다른 스킬을 선택하려면 `-s` 뒤의 이름을 바꾸거나 추가하세요.

```sh
npx skills add shaul1991/search-visibility -s seo-orchestrator -a claude-code -a codex -y
node .agents/skills/seo-orchestrator/scripts/visibility.mjs https://example.org/ --lang ko
```

수동으로 설치하려면 원하는 스킬 폴더 전체를 `.agents/skills/`(Codex) 또는 `.claude/skills/`(Claude Code) 아래에 복사합니다. 여러 채널을 함께 점검하려면 `seo-orchestrator`로 시작하세요.

| Skill | 다루는 것 |
| --- | --- |
| [`seo-orchestrator`](skills/seo-orchestrator/SKILL.md) | **시작점.** 대상 채널을 정하고 아래 Skill을 순서대로 조합, 보고 형식, 점검 스크립트 |
| [`google-search`](skills/google-search/SKILL.md) | 크롤링·JS·canonical·사이트맵·제목·스니펫·사이트 이름·AI 개요·스팸 정책·Search Console |
| [`naver-search`](skills/naver-search/SKILL.md) | 서치어드바이저: Yeti·robots.txt 응답 코드 해석·소유 확인·로봇 메타(`nosourceinfo`)·og:image 조건·RSS/사이트맵 제출·파비콘·스팸 |
| [`daum-search`](skills/daum-search/SKILL.md) | Daum(카카오): Daum/Daum-Preview 로봇, 검색등록, 웹마스터도구 PIN, 웹문서 미노출 점검, 연관 채널, 카카오톡 채널·카카오맵 |
| [`other-search-engines`](skills/other-search-engines/SKILL.md) | Bing(Edge·Copilot, 2027 AI 학습·그라운딩 설정), Brave Search(Brave 브라우저), DuckDuckGo, Apple(Safari·Spotlight·Siri) |
| [`ai-crawlers`](skills/ai-crawlers/SKILL.md) | **AI 검색 노출 설정**: ChatGPT·Claude·Grok·Gemini·Copilot·Perplexity·Meta AI·Apple·Mistral별 근거 색인과 필요한 robots.txt·WAF/CDN 설정, 학습 차단과의 구분 |
| [`ai-observations`](skills/ai-observations/SKILL.md) | 질문·엔진별 AI 답변에서 브랜드 언급과 소유 도메인·공유 플랫폼의 내 계정 인용을 따로 집계하고 출처를 확인 |
| [`structured-data`](skills/structured-data/SKILL.md) | JSON-LD 템플릿(Event·WebSite·Organization+sameAs·BreadcrumbList·ItemList)과 Google·네이버 지원 차이 |
| [`social-preview`](skills/social-preview/SKILL.md) | Open Graph·X 카드·카카오톡(스크랩 서버 IP·캐시 초기화)·Meta(Facebook·Instagram·Threads 크롤러 요구사항)·Daum 미리보기 |
| [`indexnow`](skills/indexnow/SKILL.md) | 네이버·Bing 등에 변경 URL 알리기(키 파일, GET/POST, 응답 코드) |
| [`scaled-pages`](skills/scaled-pages/SKILL.md) | 지역·월·카테고리 조합 페이지를 대량으로 만들 때 색인·noindex·canonical 기준 |
| [`browser-compat`](skills/browser-compat/SKILL.md) | Brave Shields·De-AMP, 파비콘·apple-touch-icon·theme-color·manifest, 분석 과소 집계 |

Claude Code 플러그인으로 전체 스킬을 설치할 수도 있습니다.

```text
/plugin marketplace add shaul1991/search-visibility
/plugin install seo-skills@seo-skills
```

## FAQ

**보고서에서 크롤링이 허용되면 실제로 색인되나요?**

진단은 점검 시점의 공개 응답과 크롤러 지시를 해석합니다. 실제 색인 상태와 대표 URL은 해당 엔진의 콘솔에서 확인하세요. 수집 요청·IndexNow 알림·마크업 적합 판정으로 노출이 보장되지는 않습니다.

**AI 답변이나 검색 실적은 자동으로 수집하나요?**

CLI가 집계하는 실적과 답변은 사용자가 제공한 데이터입니다. CLI 실행에는 외부 패키지나 API 키가 필요 없고, 소유권이 필요한 콘솔 기능은 해당 서비스에서 로그인합니다.

**몇 페이지를 검사하고 언어는 어떻게 바꾸나요?**

기본 최대 25페이지를 한 번에 4개씩 점검합니다. 사이트맵을 설정하면 해당 사이트맵을 쓰며, 생략하면 최종 URL의 같은 출처 `robots.txt`에 선언된 사이트맵을 찾습니다. 출처가 다르거나 주소가 올바르지 않아 건너뛴 사이트맵은 이유와 함께 보고서 경고로 알립니다. 사이트맵 하나는 압축을 푼 크기로 50 MiB까지 읽고, 합계 100 MiB를 읽으면 나머지는 읽지 않습니다. 웹훅 알림은 읽지 못한 사이트맵을 FAIL로 셉니다. 응답이 없는 서버도 FAIL이지만, 읽는 중에 도구의 시간이 다 되어 확인하지 못한 사이트맵은 보고서 경고로만 알립니다. 보고서는 한국어가 기본이며 `--lang en|ko`가 설정 파일의 `locale`보다 우선합니다. `--lang`이 없으면 `--help`, `--init-ci`, `--init-monitor`와 입력 없는 실행은 `LC_ALL`, `LC_MESSAGES`, `LANG` 중 먼저 설정된 값이 `ko`로 시작할 때 한국어, 그 밖에는 영어로 나옵니다.

**로컬 페이지도 진단할 수 있나요?**

로컬 HTTP URL도 CLI에서 점검할 수 있습니다. 외부 실측 도구에는 해당 서비스가 접근할 수 있는 배포 URL을 사용하세요.

## 출처와 라이선스

[공식 정책과 출처 목록](REFERENCES.md) · [MIT 라이선스](LICENSE). Search Visibility는 독립 오픈소스 프로젝트입니다. 플랫폼 정책을 적용할 때는 최신 원문을 확인하세요.

### AI 답변에서 경쟁사 가시성 비교

설정에 자사 `brand`와 `domains` 또는 `ownedUrlPrefixes`, 수집한 `observations`를 입력하세요. 같은 답변에서 경쟁사를 집계하려면 `competitors`를 추가합니다.

```json
{
  "brand": "가온",
  "domains": ["gaon.example"],
  "observations": "observations.json",
  "competitors": [
    {
      "brand": "노바",
      "aliases": ["Nova Labs"],
      "domains": ["nova.example"],
      "ownedUrlPrefixes": ["https://profiles.example/nova"]
    }
  ]
}
```

언급률과 인용률의 분모는 전체 관측 답변 수입니다. 답변 하나에서 브랜드별 언급과 인용은 각각 최대 한 번 집계합니다. 한글 이름은 `가온에서는`처럼 조사가 붙어도 언급으로 세고, `가온누리`처럼 다른 이름은 제외합니다. SoV의 분모는 자사와 모든 설정 경쟁사의 언급 건수 합계입니다. 인용 격차에는 경쟁사를 인용했지만 자사 출처가 빠진 개별 질문 실행을 기록합니다. 소유 출처 설정이 없는 브랜드의 인용률은 측정 안 됨으로 표시합니다.

HTML과 JSON은 전체·엔진별·브랜드별 언급률과 인용률에 Wilson 95% 신뢰구간을 제공합니다. JSON의 `mentionInterval`과 `citationInterval`은 0~1 범위의 `lower`/`upper` 값을 담습니다. 관측이 없거나 소유 출처를 설정하지 않은 인용률의 구간은 `null`입니다. 표본 신뢰도(`sampleConfidence`)는 답변 수 30개 미만이면 `low`, 30–99개면 `medium`, 100개 이상이면 `high`입니다. 구간은 독립 표본을 가정하며 질문 선택이나 반복 응답의 편향은 반영하지 않습니다.

`search-visibility visibility.config.json --lang ko --out before`를 실행한 후 관측을 갱신하고 `--out after`로 다시 실행하세요. `search-visibility compare before/report.json after/report.json --lang ko --out comparison`으로 양쪽의 인용 격차와 지표 증감을 확인합니다. 비율과 SoV 증감은 브랜드 설정이 같고 모든 답변이 수집 조건으로 짝지어질 때 표시됩니다.

## `llms.txt` 및 `llms-full.txt` 진단

```bash
npx search-visibility https://example.com/docs --lang ko --out docs-audit
npx --package=search-visibility seo-check https://example.com/docs --lang ko --json
```

URL을 감사하면 최종 출처의 루트에서 두 파일을 자동으로 확인합니다. HTML의 **llms.txt 진단**과 JSON의 `llms` 배열에 HTTP 상태, Content-Type, 다운로드 크기, Markdown 제목·설명, 내부 링크 표본을 기록합니다. 여러 페이지를 감사할 때는 출처당 한 번 검사합니다. 로컬 HTML 파일은 HTTP 진단 대상에서 제외합니다.

원 제안은 마크다운 인덱스의 이름을 `/llms.txt`로 정합니다. 일부 문서 서비스는 전체 문서를 하나로 묶은 선택 파일 `/llms-full.txt`도 제공합니다. 점검은 `s`를 포함한 문서화된 경로를 확인합니다. `/llm-full.txt`는 별도 URL입니다. [원 제안](https://github.com/AnswerDotAI/llms-txt/blob/4c5e0282d8307b7edd5c1abf4347ab44f3934f33/nbs/index.md) · [문서 묶음 관례](https://www.mintlify.com/docs/ai/llmstxt#llms-full-txt)

두 파일은 선택 사항이므로 직접 반환된 HTTP 404·410은 INFO입니다. HTTP 200이어도 HTML을 반환하면 요청한 URL에서 기대한 문서를 제공하지 못한 것이므로 FAIL입니다. SPA가 일치하는 경로를 찾지 못해 기본 HTML을 반환하는 설정은 가능한 원인 중 하나입니다. HTTP 403은 파일 존재 여부 미확인이며, 웹과 Chrome 확장의 AI 프롬프트는 접근 여부부터 확인하도록 안내합니다. 그 밖의 미디어 유형 불일치, 깨진 마크다운 링크, 전체 문서만 게시하고 인덱스를 누락한 경우는 WARN으로 표시할 수 있습니다. 파일당 동일 출처의 처음 다섯 개 고유 내부 링크를 검사합니다. 권장 크기는 각각 64 KiB와 1 MiB이고 읽기 상한은 각각 2 MiB입니다. [SPA 경로 재작성](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/#history-pushstate-and-single-page-apps)

## 내부 링크 크롤링

```sh
search-visibility https://example.org/ --crawl --max-pages 40 --lang ko
seo-check https://example.org/ --crawl --json --lang ko
```

`--crawl`은 시작 URL에서 서버 HTML의 `<a href>`를 너비 우선으로 따라갑니다. 동일 출처에서만 순차 요청하며, 시작 URL과 각 리다이렉트 대상에 `robots.txt` 정책을 적용합니다. `--max-pages`는 시작 URL을 포함한 링크 탐색 상한이며 기본값은 40, 허용 범위는 1~100입니다. 한 링크의 리다이렉트는 최대 5홉까지 따라갑니다.

보고서에는 4xx·5xx 링크와 링크가 있던 페이지, 2홉 이상의 리다이렉트 경로 및 루프, 사이트맵에 있지만 탐색에서 도달하지 못한 URL을 표시합니다. 사이트맵은 설정의 `sitemap`, robots.txt의 동일 출처 선언, 루트의 `/sitemap.xml` 순으로 선택합니다. 사이트맵을 읽지 못했거나 탐색이 불완전하면 고아 페이지 판정을 보류합니다. 크롤링을 설정 파일과 함께 실행할 때는 `targets`에 시작 URL 하나를 지정합니다.

시작 페이지의 기술 진단과 크롤링 결과를 같은 HTML·JSON 보고서에서 확인할 수 있습니다. 깨진 링크는 `seo-check`에서 종료 코드 1, `search-visibility`에서는 `--fail-on-findings`와 함께 사용했을 때 종료 코드 1을 반환합니다.

## 로컬 MCP 서버 사용

[![Glama에서 Search Visibility 서버 보기](https://glama.ai/mcp/servers/shaul1991/search-visibility/badges/score.svg)](https://glama.ai/mcp/servers/shaul1991/search-visibility)

Node.js 18 이상에서 `search-visibility mcp --lang ko`를 실행합니다. 서버는 표준 입출력에서 줄바꿈으로 구분된 JSON-RPC를 처리하고 도구 결과를 텍스트 블록 안의 JSON으로 반환합니다. MCP 2025-06-18과 2025-11-25를 지원합니다.

| 도구 | 입력 |
| --- | --- |
| `audit_url` | HTTP(S) `url`, 선택 항목 `expectIndexable` 또는 `expectExcluded`, `failOn`(규칙 ID 배열) |
| `audit_site` | HTTP(S) URL 배열 `targets` 또는 HTTP(S) `sitemap` (함께 지정 가능), 선택 항목 `limit` (1~100, 기본 25), `expectIndexable`, `intentionallyExcluded`(URL 배열), `failOn`(규칙 ID 배열) |
| `build_report` | `config`(CLI 설정과 같은 항목)와 `files`(설정이 가리키는 파일의 내용 문자열). 같은 `report.json`을 반환하며 `targets`·`sitemap`은 HTTP(S) URL만 허용 |
| `compare_reports` | 전후 `report.json` 파일의 내용을 각각 `before`와 `after` 객체로 전달 |
| `analyze_observations` | `observations` 배열, 표본이 있으면 `brand` 필수, 선택 항목 `aliases`, `domains`, `ownedUrlPrefixes`, `competitors` |

Claude Desktop에서는 `claude_desktop_config.json`에 아래 항목을 추가합니다. Cursor에서는 `.cursor/mcp.json`에 같은 항목을 추가하고 서버 객체에 `"type": "stdio"`를 지정합니다. 저장소를 별도로 클론하지 않아도 `npx`로 npm 공식 패키지를 바로 실행할 수 있습니다.

```json
{
  "mcpServers": {
    "search-visibility": {
      "command": "npx",
      "args": ["-y", "search-visibility", "mcp", "--lang", "ko"]
    }
  }
}
```

Codex에서는 다음 명령으로 같은 서버를 등록합니다.

```sh
codex mcp add search-visibility -- npx -y search-visibility mcp --lang ko
```

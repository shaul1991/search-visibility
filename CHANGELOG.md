# 변경 이력

## 1.12.0 (2026-12-29)

- 페이지 점검에 우선 조치, 근거와 재검사 안내를 추가합니다. 웹과 확장의 초안에서 본문과 메타데이터 변경 후보를 검토할 수 있습니다.
- CLI `lab`, MCP `visibility_lab`, 웹과 확장 가져오기 화면에서 질문별 문장 후보, 경쟁사 인용 격차, 기준 정보 불일치, 검색 실적과 배포 전후 변화를 분석합니다. 신호 충족률은 실제 인용률과 구분합니다.
- 확장 현재 탭에서 이미지 대체 텍스트 누락과 제목 단계 문제를 30초간 강조합니다. CLI `review-pr`은 정적 HTML 수정안을 미리 보여주고 명시적인 승인 뒤 GitHub 초안 PR을 생성합니다.

## 1.11.0 (2026-12-28)

- **Fixed — AI 답변 언급률**: 한글 브랜드 이름에 조사가 겹쳐 붙거나 '이다'의 활용이 붙으면(`가온에서는`, `가온만의`, `가온이라는`, `가온이며`) 언급으로 세지 않던 문제를 고쳤습니다. 이름의 받침에 맞는 조사 결합만 인정하고, `가온누리`처럼 다른 이름은 계속 제외합니다. 한글로 끝나지 않는 이름의 판정은 그대로입니다. CLI, MCP, 웹·확장 가져오기 화면에 같은 판정을 적용합니다. **같은 답변이라도 이전 버전보다 언급률이 높게 나올 수 있고**, 경쟁사를 함께 집계하면 SoV와 첫 언급 순서도, AI 프로브 답변에서는 감성 판정도 달라질 수 있습니다. 한글로 끝나는 이름이나 별칭이 있으면 보고서의 `definition.mentionRule`에 집계 규칙 버전을 남기고, `compare`가 이전 버전 보고서와의 해당 브랜드 언급률·인용률 증감과 전체 SoV 증감을 계산하지 않고 이유를 표시합니다. 비교하려면 저장해 둔 관측 파일을 새 버전으로 다시 집계하세요. 한글로 끝나는 이름이 없으면 결과가 같으므로 그대로 비교합니다.
- **Fixed — 사이트맵(CLI·MCP)**: robots.txt나 사이트맵 색인에 적힌 사이트맵을 출처가 다르거나 주소가 올바르지 않아 건너뛸 때 주소와 이유를 보고서 경고로 알립니다. 2 MiB를 넘는 정상 사이트맵을 읽기 실패로 처리하던 문제를 고쳐, 사이트맵 표준 한도인 50 MiB(압축을 푼 크기)까지 읽습니다. 메모리 사용을 제한하기 위해 합계 100 MiB를 읽으면 남은 사이트맵은 읽지 않고 개수를 경고합니다. 다른 출처의 사이트맵은 계속 요청하지 않습니다.
- **Fixed — 웹훅 알림(CLI)**: 읽지 못한 사이트맵을 FAIL 건수에 더하고 알림 본문에 따로 표시합니다. `--notify-on fail`과 `warn`도 이 실패에 반응합니다. 페이지 상한을 채운 뒤의 실패도 세며, `--crawl`이 선언 없이 찾아본 `/sitemap.xml`의 실패는 세지 않습니다. 도구의 시간 제한 때문에 끝까지 읽지 못했거나 요청하지 않은 사이트맵은 실패가 아니라 확인하지 못한 것으로 보고서에 경고합니다. 제한 시간 동안 응답이 없는 서버는 실패로 셉니다. `--crawl`은 모든 사이트맵이 10초를 나눠 쓰는 대신 하나에 15초까지 쓰고, 크롤링 전체가 60초를 넘으면 새 요청을 멈춥니다. `report.json`의 `site`와 `site.crawl.sitemap`에 실패 수 `sitemapsFailed`를 더하고, `failedSitemaps`와 `unreadSitemaps`에 주소와 이유를 남깁니다.
- **Fixed — 형식이 망가진 파일(CLI·MCP·웹·Chrome 확장)**: 형식이 망가진 사이트맵과 HTML, 주소가 올바르지 않은 사이트맵 선언을 읽을 때 점검이 오래 멈추던 문제를 고쳤습니다. 망가진 사이트맵은 바로 읽기 실패로 알리고 나머지 점검을 계속합니다. 정상 사이트맵과 HTML의 점검 결과는 그대로입니다.
- **Fixed — 읽지 못한 페이지의 웹훅 알림(CLI)**: 사이트가 내려가도 알림이 초록색 `FAIL 0`으로 나가거나 `--notify-on warn`·`fail`에서 오지 않던 문제를 고쳤습니다. `--crawl`의 시작 페이지를 읽지 못하면(HTTP 오류, 접속 실패, robots.txt 차단이나 읽기 실패, 다른 출처로 리다이렉트, HTML이 아닌 응답) FAIL 1건으로 세고, 일반 점검에서도 접속 실패처럼 결과 없이 끝난 페이지를 한 건씩 FAIL로 셉니다. 이렇게 결과 없이 끝난 페이지의 수와 주소를 알림 본문에 적습니다. `--notify-baseline`을 주면 장애가 시작될 때 새 문제, 복구되면 해결된 문제로 알리고, 같은 페이지를 계속 읽지 못하는 동안에는 이유가 바뀌어도 다시 새 문제로 세지 않습니다. **이전에는 오지 않던 알림이 오고 FAIL 건수가 늘 수 있습니다.** 일시적인 시간 초과나, 사이트맵에 적힌 페이지가 다른 출처로 리다이렉트되는 경우도 FAIL에 들어갑니다. 종료 코드와 `report.json`은 그대로입니다.
- **Added — 웹훅 알림(CLI)**: `--notify-baseline <report.json>`으로 이전 점검 보고서를 주면 새로 생긴 문제와 해결된 문제의 이름과 페이지를 알림에 넣습니다. 목록은 각각 최대 다섯 줄이며 여러 페이지의 같은 문제는 한 줄로 묶습니다. 접속에 실패했거나 이번에 점검하지 않은 페이지의 문제는 해결로 세지 않고 비교하지 못한 건수로 알립니다. 지난 결과에 없던 페이지의 문제도 전부터 있었는지 알 수 없어 새 문제로 세지 않고 페이지를 따로 알립니다. 페이지 상한을 채운 뒤 읽은 사이트맵의 실패도 주소를 알리며, 시간이나 용량 제한으로 확인하지 못한 사이트맵은 새 문제나 해결로 세지 않습니다. 점검 규칙 버전이나 보고서 언어가 다르면 비교하지 않고 이유를 적습니다. 이 옵션이 없으면 비교 결과를 넣지 않습니다.
- **Fixed — 스냅샷 비교(CLI·웹·확장)**: 세 채널이 함께 쓰는 비교 함수가 HTTP 오류나 접속 실패로 읽지 못한 페이지의 기존 문제를 해결된 것으로 세던 문제를 고쳤습니다. 웹과 확장 화면은 읽지 못한 페이지의 비교를 원래 표시하지 않으므로 보이는 내용은 같습니다.
- **Added — 여러 페이지의 같은 제목·설명 경고**: CLI와 MCP `audit_site`·`build_report`가 한 번에 점검한 같은 사이트의 색인 대상 페이지끼리 제목과 설명을 비교하고, 값이 같으면 각 페이지에 WARN과 나머지 페이지 목록을 표시합니다. 색인 제외 페이지, 점검에 실패한 페이지, 언어판(hreflang으로 연결되거나 언어가 다른 페이지. 언어는 자기 참조 hreflang, 없으면 `<html lang>`을 따름), canonical이 다른 URL을 가리키는 페이지는 비교하지 않습니다. 호스트만 다른 canonical은 스테이징 사본으로 보고 비교합니다. EUC-KR처럼 UTF-8이 아니어서 글자가 깨진 제목과 설명은 비교하지 않습니다. `--crawl` 실행에서는 시작 페이지만 자세히 점검하므로 비교하지 않습니다. 웹 체크리스트와 Chrome 확장은 한 페이지만 읽으므로 비교하지 않았다는 안내를 5개 언어로 표시합니다.
- **Changed — 기존 점검에 미치는 영향**: 같은 제목·설명 경고는 CI 규칙 점수와 `--fail-on error` 결과를 바꾸지 않습니다. 다만 2 MiB를 넘어 읽지 못하던 사이트맵을 새로 읽으면 점검하는 페이지가 늘어, 그 페이지의 문제로 CI 점수와 `--fail-on error` 결과가 달라질 수 있습니다. 제목이나 설명이 같은 페이지가 있으면 WARN 건수가 늘고, `--fail-on warning`(MCP `severity: "warning"`)은 새로 실패할 수 있습니다. `--notify-on warn`을 쓰는 알림도 새로 발송될 수 있습니다. 점검 규칙 버전(`site.ruleset`)이 5로 올라 이전 버전 보고서와는 FAIL·WARN 증감을 계산하지 않습니다.
- **Added — 이미지 점검(CLI·MCP·웹·Chrome 확장)**: 이미지 수, `alt` 속성이 없는 이미지 수, 장식용(빈 alt) 이미지 수를 `images` 필드와 결과에 표시합니다. 본문이 이미지 위주이고 글자가 적으면 "이미지 위주 본문" 경고를 냅니다. 메뉴와 하단 글자는 본문에서 빼고 판정하며, `div`로 만든 메뉴도 본문 앞에 나온 링크 목록이면 뺍니다. 웹과 확장은 5개 언어로 표시하고 AI 수정 프롬프트에 경고를 넣습니다. [판정 기준](docs/page-signals.ko.md)
- **Changed — 경고와 점수**: 이미지 위주 본문에는 CLI의 "서버 HTML 본문" 경고 대신 이미지 경고가 나옵니다. 지금까지 지적이 없던 이미지 위주 페이지는 WARN이 1건 늘어 웹·확장의 체크리스트 점수가 내려갈 수 있습니다. 이 경고 때문에 `--fail-on warning`(MCP·웹·확장의 `warning` 심각도 게이트 포함)이 새로 실패하고, `--notify-on warn` 알림이 새로 발송될 수 있습니다. 내용을 읽은 페이지마다 이미지 수를 알리는 INFO가 1건 늘어 웹훅 알림의 INFO 숫자도 커집니다. 점검 규칙 버전(`site.ruleset`)을 5로 올려, 이전 보고서와는 FAIL·WARN 증감을 계산하지 않습니다. CI 점수와 기존 글자 수(`renderingEvidence.bodyChars`, "서버 HTML 본문"의 글자 수) 계산은 그대로입니다.
- **Added — 웹 체크리스트 이용 통계(선택)**: 웹 화면에 기본으로 꺼진 이용 통계 항목을 추가했습니다. 선택한 브라우저에서만 방문, 점검 시도와 결과, 내려받기, 프롬프트 복사, GitHub 링크 클릭을 셉니다. 날짜와 이벤트 종류, 이벤트 ID, 무작위 브라우저 ID의 해시만 저장하고 점검한 주소와 보고서 내용은 저장하지 않습니다. CLI, MCP, 가져오기 화면, Chrome 확장은 통계를 보내지 않습니다. [집계 항목과 제한](docs/web-usage.md)

## 1.10.1 (2026-12-11)

- **Fixed — 웹 체크리스트(workers.dev)**: Worker 주소에서 점검 결과 대신 `__name is not defined`가 뜨던 문제를 Worker 번들 설정(`keep_names: false`)으로 고쳤습니다. Worker를 workers.dev 주소로 열어도 canonical, `og:url`, JSON-LD `url`, `sitemap.xml`, `robots.txt`의 Sitemap, `llms.txt` 링크는 공식 도메인 `https://search-visibility.js.org/`를 가리키고, 점검·배지 API는 Worker 주소를 그대로 씁니다.
- **Fixed — 화이트라벨 보고서**: 브랜딩 보고서를 인쇄하면 액센트 배경 위 검은 글자로 헤더를 읽을 수 없던 문제를 고쳤습니다. 화면에서는 액센트 색의 상대 휘도로 흰색·검은색 글자를 골라 명암비 4.5:1 이상을 유지하고, 인쇄할 때는 흰 배경·어두운 글자·액센트 윗선으로 바꿉니다(흰색에 가까운 액센트는 `#c7d5cb` 선). `render`와 저장 보고서 `--output`도 `--brand-name`·`--brand-logo`·`--accent-color`를 적용하며, 이미 브랜딩된 보고서에는 지정한 항목만 덮어씁니다. 잘못된 값은 경고 없이 기본값으로 바뀌는 대신 stderr 경고 후 무시합니다. 로고 경고는 호스트가 도메인 이름이나 IPv4 주소여야 한다는 조건(IPv6·특수 문자 불가)까지 안내합니다. `compare`·`--compare`는 브랜딩 옵션을 조용히 무시하는 대신 종료 코드 2로 거부하고, `init`도 전체 사용법 대신 거부 이유를 출력합니다. `--help`의 `--url` 사용법 줄에도 브랜딩 옵션을 적었습니다. 합성 예시(`sample`) 보고서를 인쇄하면 헤더의 예시 안내 문구가 흰 종이 위 옅은 노랑(명암비 1.29:1)으로 거의 보이지 않던 문제도 짙은 갈색(8.56:1)으로 고쳤습니다. 화면 표시와 실제 사이트 보고서는 그대로입니다.
- **Fixed — CLI 첫 실행**: 인자 없이 실행하면 환경과 무관하게 한국어 사용법만 나오던 문제를 고쳐, `npx -y search-visibility https://example.com --lang en`, `mcp --lang en`, `--init-monitor`, `--help`, `--version` 예시를 담은 빠른 시작을 stderr로 보여 줍니다(종료 코드 2 유지). 보고서 3개 이상을 `compare`하면 '추이(이력) 보고서'를 만들었다고 출력합니다.
- **Fixed — 모니터링 워크플로**: 생성된 YAML이 actionlint(shellcheck)에서 SC2012·SC2207로 실패하던 `ls` 파싱을 `mapfile`+`find`로 바꿨습니다. 웹·확장에서 복사한 YAML이 저장소 변수 없이 첫 실행에서 종료 코드 2로 실패하던 문제는 점검 URL을 기본값 `SEARCH_VISIBILITY_DEFAULT_URL`로 넣어 고쳤습니다.
- **Fixed — AI 인용 클리퍼**: 일반 Google·Naver 검색 결과를 AI 개요·AI 브리핑으로 분류하고 페이지의 모든 외부 링크를 인용으로 모으던 문제를 고쳤습니다. 이제 AI 개요·AI 모드(`udm=50`)·AI 브리핑·대화 답변 영역을 감지할 때만 클립하고, 답변 영역 안의 링크만 인용으로 남깁니다(플랫폼 자체 앱·로그인·정책·광고 링크 제외, 최대 40개). 감지하지 못하면 'AI 답변 미감지'를 표시하고 클립 버튼을 숨깁니다. Naver `query=` 질문, Google 국가 도메인, `copilot.com`, 현재 ChatGPT 화면 구조를 인식합니다.
- **Fixed — 클리퍼 내보내기**: 버튼 문구는 `observations.json`인데 실제 파일은 `observations.config.json`이던 불일치를 `observations.config.json`으로 통일했습니다. 내보내기에 `My Brand` 자리표시자 대신 팝업에 입력한 브랜드 이름과 소유 도메인이 들어가며, 브랜드가 빈 파일을 열면 가져오기 화면이 브랜드·도메인 입력란을 보이고, 브랜드를 입력해야 보고서를 만듭니다.
- **Fixed — 프롬프트 플레이리스트**: 정의만 있고 화면에 나오지 않던 Claude 항목을 지워 실행 엔진을 Perplexity·ChatGPT·Google·Naver 4개로 맞췄습니다(라벨 'Google AI' → 'Google'). Enter로 질문을 추가하고(IME 조합 중 제외), 30개가 차면 지워질 질문을 미리 알립니다. 플레이리스트로 연 질문은 페이지에 실제로 보일 때만 클립 질문으로 채웁니다.
- **Fixed — 복사·가져오기 화면**: 웹 체크리스트의 복사 버튼 5종과 확장 팝업의 복사 버튼 4종은 클립보드 쓰기가 실패하면 '복사됨' 대신 실패 문구를 5개 언어로 보여 줍니다. 가져오기 화면은 잘못된 `report.json`을 비교할 때 원시 TypeError 대신 화면 언어의 안내를 보이고, 포트폴리오 표를 검증을 통과한 보고서로만 만들며, 파일을 빼거나 입력을 바꾸면 표를 지우고 화면 언어를 바꾸면 그 언어로 다시 그립니다. 소유 도메인에 URL을 적어도 호스트 이름으로 맞춥니다.
- **Fixed — MCP 서버 단독 설치**: 스킬 폴더(`skills/seo-orchestrator`)만 복사해 쓰면 `mcp`가 `../../../package.json`을 찾지 못해 initialize에서 종료 코드 2로 끝나던 문제를 고쳤습니다. `serverInfo.version`은 `--version`과 같은 `version.mjs` 값을 씁니다(v1.10.0 이전부터 있던 결함).
- **Fixed — 배지 Markdown**: 대상 URL의 괄호 `( )`를 `%28`·`%29`로 인코딩해, URL에 `)`가 있어도 복사한 배지의 Markdown 링크가 깨지지 않습니다.
- **Security — 모니터링 워크플로 권한 분리**: 읽기 전용 `audit` job(`contents: read`, `persist-credentials: false`)과 `contents: write` `commit` job으로 나누고 `reports/`를 1일 보관 artifact로 넘깁니다. 웹훅 시크릿은 Audit 단계에만, AI API 키 4종은 `prompts.json`이 있을 때만 도는 AI probe 단계에만 전달합니다. 모든 `npx` 호출을 `search-visibility@1.10.1`로 고정하고 concurrency 그룹을 둡니다.
- **Security — 모니터링 URL**: `--init-monitor --url`과 웹·확장의 YAML 복사는 점검 URL을 출처와 경로로 줄여 계정 정보·쿼리·`#` 조각을 남기지 않습니다. 경로의 `$ & ' | ^` 같은 문자는 퍼센트 인코딩하고, 안전 문자만 YAML에 넣으며, 실행 스크립트는 변수만 참조합니다.
- **Security — 화이트라벨 로고와 Worker 헤더**: 로고가 있는 CLI 보고서의 CSP를 `img-src https:` 전체에서 로고 출처 하나로 좁혔고, 웹·확장의 독립 HTML 내보내기에도 CSP(`default-src 'none'`)를 넣었습니다. CSP 문법에 맞지 않는 호스트(`" ; , * '` 포함, IPv6)의 로고는 버리고, `report.json`에는 정제한 브랜딩만 저장합니다. 가져오기 미리보기는 외부 로고를 기본으로 불러오지 않고 사용자가 선택할 때만 표시합니다. Worker의 모든 응답에 `X-Content-Type-Options: nosniff`와 `Referrer-Policy`를, 페이지에 `frame-ancestors 'none'`을 붙였습니다. 배지 Markdown은 대상 URL의 계정 정보·쿼리·`#` 조각을 지웁니다.
- **Security — 릴리스 워크플로 시크릿 범위**: Cloudflare API 토큰과 계정 ID는 Worker 배포 단계에만 넘기고, job에는 토큰이 있는지만 둡니다. 배포된 화면을 받아 스크립트를 실행하는 검사는 `node:vm`이 보안 경계가 아니므로 시크릿이 없는 별도 job(`check-worker`)에서 git 자격 증명을 남기지 않고 환경 변수를 비운 채 실행합니다. `scripts/check-web-page.mjs`는 오류 문구의 줄바꿈과 `%`를 이스케이프해 워크플로 명령을 만들지 못하게 하고, `.github/scripts/wait-for-npm.sh`는 `NPM_WAIT_ATTEMPTS`가 1~9999의 정수가 아니면 산술 평가 전에 종료 코드 2로 끝냅니다.
- **Changed — CLI**: `--version`·`-v`를 추가했습니다. `--help`·`--init-ci`·`--init-monitor`와 입력 없는 실행은 `--lang`이 없으면 `LC_ALL`·`LC_MESSAGES`·`LANG`을 따릅니다(URL·설정 점검 보고서의 기본 언어는 그대로 ko). `--init-monitor`는 `--url`과 `--lang en|ko`를 받고, stdout에는 생성 경로 한 줄만, 다음 단계 안내는 stderr로 출력하며, git 저장소 최상위가 아니면 경고합니다. 브랜드 이름을 준 보고서는 제목을 'SEO & AI Visibility Report'(ko '검색·AI 가시성 보고서')로 바꾸고 작은 'Powered by Search Visibility (MIT)' 바닥글을 남깁니다. MCP Registry용 `server.json`은 `mcp --lang en`으로 서버를 시작합니다.
- **Changed — 릴리스·배포 검증**: 릴리스 워크플로는 wrangler 4.173.1 dry-run 번들의 화면 스크립트를 5개 언어로 실행 검사한 뒤에만 Worker를 배포하고, 배포 뒤 루트 페이지의 버전과 `__name` 호출을 확인합니다. 웹 배포 워크플로는 Pages에 올리기 전에 그 버전이 npm에 보일 때까지(최대 약 15분) 기다리고 빌드한 페이지를 검사합니다. merge 뒤 태그를 늦게 밀어 이 대기가 끝나 버려도, 이 저장소의 Release 실행이 성공하면 main으로 Pages를 다시 배포합니다. Pages 배포는 concurrency 그룹으로 묶어 겹친 실행 중 가장 최근 실행만 `gh-pages`에 올립니다. `node scripts/check-web-page.mjs`로 같은 검사를 로컬에서 할 수 있습니다. CI는 actionlint 1.7.12를 설치해 생성 워크플로 lint 테스트를 건너뛰지 않습니다.
- **Docs**: README 5개 언어에서 Chrome 확장·웹에 화이트라벨 내보내기가 있다는 잘못된 기재를 지웠습니다. 주간 모니터링(`--init-monitor`), CLI 화이트라벨 보고서, GitHub Release ZIP으로 Chrome 확장 설치하는 절차, `npx -y` 빠른 시작과 `--version`, Worker 주소의 배지 API를 추가하고, 클리퍼·플레이리스트 설명을 실제 동작에 맞췄습니다. 일본어·스페인어·중국어 README에 v1.10 기능 설명을 보완했고, `docs/channel-parity.md`의 화이트라벨·포트폴리오·클리퍼·배지·모니터링 행과 남은 차이를 고쳤습니다. README 화이트라벨 절에 로고 호스트 조건(도메인 이름·IPv4)을, `AGENTS.md` 릴리스 체크리스트에 버전 리터럴 위치(`version.mjs`, `monitor-template.mjs`, `web/worker.mjs`)와 Pages 배포 대기·재배포 조건을 적었습니다.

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

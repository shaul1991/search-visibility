# 실제 데이터로 검색 가시성 점검하기

저장소를 내려받고 Node.js 18 이상에서 실행합니다. npm 패키지 설치나 API 키가 필요하지 않습니다. 아래 입력 중 가지고 있는 자료부터 넣으세요. 입력 하나만으로도 보고서를 만들 수 있습니다.

| 확인하려는 것 | 입력 | 얻는 결과 |
| --- | --- | --- |
| 페이지를 크롤링하고 색인할 때 걸리는 문제 | `targets`에 HTTP(S) URL 또는 로컬 HTML 경로, 또는 `sitemap`에 사이트맵 URL | 페이지별 문제·근거·관련 스킬, 수집 실패와 범위 |
| Google 검색에서의 실제 노출과 클릭 | Search Console 실적 보고서에서 내보낸 CSV 한 개 | 가져온 행의 노출수·클릭수, 합산 CTR, 주요 행 |
| AI 답변에 브랜드와 출처가 등장하는 빈도 | 직접 수집한 답변, 질문, 엔진, 시각, 출처 URL | 엔진별 표본 수·브랜드 언급률·소유 도메인 인용률과 답변별 근거 |
| Google이 선택한 대표 URL과 재수집 여부 | `urlInspection`에 [URL Inspection 응답](url-inspection.ko.md) | 현재 선언·수집 당시 선언·Google 선택 대조 |
| 검색 콘솔의 AI 노출·인용 | `googleAiPerformance`([Google](google-ai.ko.md)), `bingAiPerformance`([Bing](bing-ai.ko.md)) | 출처별 단위·분모를 구분한 AI 지표 |
| 네이버 수집·색인·웹 검색 현황 | `naverSearchAdvisor`([국내 검색](korea-search.ko.md)) | 단계별 현황과 다음 확인 항목 |

## 처음 실행

```bash
npm run demo
```

별도 계정 없이 예제를 끝까지 실행할 수 있습니다. 콘솔에 표시되는 `index.html`을 브라우저로 여세요. HTML을 열 때는 인터넷 연결이 필요 없습니다. 같은 디렉터리의 `report.json`에서 전체 행과 점검 결과를 읽을 수 있습니다. 예제의 검색 실적과 AI 답변은 합성 자료입니다.

## 내 데이터 연결

`config.json`을 만들고 보유한 입력만 지정하세요. 파일 경로는 설정 파일의 위치를 기준으로 해석합니다. URL과 도메인은 자신의 것으로 바꿉니다.

```json
{
  "brand": "우리 브랜드",
  "aliases": ["Our Brand"],
  "domains": ["example.com"],
  "ownedUrlPrefixes": ["https://blog.naver.com/my-shop"],
  "sitemap": "https://example.com/sitemap.xml",
  "targets": ["./public/launch.html"],
  "expectIndexable": true,
  "limit": 25,
  "searchConsole": "./queries.csv",
  "observations": "./answers.json"
}
```

```bash
npm run visibility -- ./config.json
```

기본 출력은 현재 디렉터리의 `visibility-reports/` 아래에 매 실행마다 생성됩니다. `--out <새 폴더>`로 위치를 지정할 수 있습니다. 같은 이름의 기존 폴더는 보존합니다. 입력 파일 하나의 크기 제한은 설정·관측 JSON·성과 CSV 각각 16 MiB입니다. 개인 데이터는 로컬 파일에서 처리되며, 외부 URL을 지정한 기술 진단은 해당 사이트에 HTTP 요청을 보냅니다.

### 사이트 진단

`targets`는 URL과 HTML을 섞어 쓸 수 있습니다. 로컬 HTML에서는 파일 내용만, URL에서는 robots.txt·HTTP 응답 헤더·이미지도 확인합니다. `expectIndexable`은 공개·색인이 목표인 페이지에서 noindex를 실패로 처리합니다. 검색에서 의도적으로 제외한 페이지는 `intentionallyExcluded` 배열에 `targets`와 같은 표기로 적으면 noindex를 의도한 제외로 설명하고, 제외 지시가 없으면 경고합니다. [색인·robots.txt·JSON-LD 판정 기준](page-signals.ko.md)

사이트맵은 HTTP(S)의 XML urlset, sitemapindex 및 gzip을 지원합니다. 명시한 대상을 먼저 점검하며 중복 페이지는 한 번만 셉니다. 기본 상한은 25페이지, 설정 가능 범위는 1~100페이지입니다. 자동 발견은 시작 사이트맵과 같은 출처(프로토콜·호스트·포트)에 한정됩니다. 다른 출처의 CDN 자산까지 점검하려면 해당 페이지를 `targets`에 명시하세요. robots.txt나 사이트맵 색인에 적혔지만 출처가 달라 건너뛴 사이트맵은 보고서 경고에 표시합니다. 사이트맵은 최대 10개 문서·압축을 푼 크기로 각 50 MiB이며 합계 100 MiB를 읽으면 나머지는 읽지 않습니다. 페이지와 그 부속 리소스는 각각 4 MiB, 네트워크 페이지당 시간 예산은 15초입니다. 상한으로 빠진 대상이나 수집 오류는 보고서에서 확인합니다. [사이트맵 프로토콜](https://www.sitemaps.org/protocol.html)

### Google Search Console 실적

본인이 접근할 수 있는 속성에서 **검색 결과 실적 → 기간과 필터 선택 → 내보내기 → CSV**를 선택합니다. 압축을 풀고 검색어·페이지·날짜 중 한 차원의 표 하나를 `searchConsole`로 지정하세요. 영어·한국어 헤더를 인식합니다. 클릭수와 노출수를 읽고 CTR은 **선택한 행의 클릭수 합 ÷ 노출수 합**으로 계산합니다. 페이지 표와 검색어 표에는 같은 실적이 겹칠 수 있어 한 실행에 한 표만 입력합니다. 날짜나 검색 유형 등의 필터를 비교할 때는 원본 내보내기의 기간과 필터도 보관하세요. 검색어 익명 처리와 내보내기 행 제한 때문에 합계가 Search Console 상단 수치와 다를 수 있습니다. [Google 실적 보고서](https://support.google.com/webmasters/answer/7576553) · [데이터 내보내기](https://support.google.com/webmasters/answer/12919797) · [현지화된 CSV 가져오기](search-console.ko.md)

### AI 답변 관측

`observations`에는 배열이나 동일한 배열을 담은 JSON 파일 경로를 지정합니다. `brand`는 관측이 있는 경우 필수입니다. `aliases`에는 실제 브랜드의 다른 표기를 넣습니다.

인용 범위는 보유한 주소에 맞춰 지정합니다.

- `domains`에는 직접 소유한 호스트명을 넣습니다. 해당 호스트와 모든 하위 도메인이 포함됩니다.
- `ownedUrlPrefixes`에는 공유 플랫폼의 내 계정 URL을 넣습니다. 예를 들어 `https://blog.naver.com/my-shop`은 이 경로 자체와 `/my-shop/123`을 포함합니다. `/my-shop-2/123`처럼 이름이 비슷한 다른 계정은 별개입니다. 프로토콜·호스트·포트가 같아야 하며, 설정에는 인증정보·쿼리·프래그먼트를 제외한 HTTP(S) URL과 계정 경로를 입력합니다.

두 목록 중 한 곳에 일치하면 인용으로 셉니다. 한 블로그만 추적할 때는 `ownedUrlPrefixes`에 계정 주소만 넣으세요. `domains`에 `blog.naver.com`도 넣으면 그 호스트의 모든 블로그가 집계됩니다.

다음은 **합성 예시**입니다.

```json
[
  {
    "engine": "예시 엔진",
    "query": "주말 행사 일정은 어디서 확인하나요?",
    "observedAt": "2026-11-25T10:00:00+09:00",
    "answer": "우리 브랜드에서 지역별 행사 일정을 확인할 수 있습니다.",
    "sources": ["https://example.com/events"],
    "locale": "ko-KR"
  }
]
```

한 행에는 실제로 확인한 답변 한 건을 넣습니다. 답변에서 직접 표시한 출처가 없으면 `sources: []`로 기록합니다. 답변을 얻지 못한 시도는 `status: "failed"` 또는 `"no-answer"`로 남기면 집계에서 제외하고 따로 보여 줍니다. 전후 비교에는 `mode`, `locale`, `region`, `run`도 기록합니다. 언급은 답변 본문의 브랜드·별칭, 인용은 답변에 표시된 출처 URL이 설정한 소유 범위에 속하는지로 셉니다. 표본이 없으면 두 비율 모두 미측정이며, 소유 범위만 지정하지 않았으면 인용률이 미측정입니다. 선택 필드 `evidenceUrl`, `model`, `locale`로 답변을 다시 확인할 맥락을 남길 수 있습니다. 공개할 보고서에는 포함해도 되는 질문·출처·공유 링크만 사용하세요. [관측 스킬](../skills/ai-observations/SKILL.md)

같은 질문과 시장에서 수집한 두 시점을 비교하려면 [변경 전후 AI 출처 인용 비교](ai-comparison.ko.md)의 합성 예제를 실행해 보세요.

## CI에서 실행

```bash
npm run visibility -- ./config.json --out ./release-audit --fail-on-findings
```

| 종료 코드 | 의미 |
| --- | --- |
| 0 | 입력한 범위의 보고서 생성. 기본 모드에서는 진단 결과를 보고서에서 확인 |
| 1 | `--fail-on-findings`에서 페이지 진단 FAIL 확인. 보고서 생성 |
| 2 | 입력·수집·파일 쓰기 오류. 일부 페이지만 수집 실패했거나 사이트맵을 읽을 수 없을 때에도 확보한 결과를 보고서로 저장. 점검 상한을 채운 뒤 언어 선언 확인용으로 읽는 사이트맵의 실패는 경고로만 남김 |

실제 색인·순위를 확인하려면 해당 플랫폼의 진단 도구를 쓰세요. AI 답변 수집은 직접 기록한 표본을 가져오는 방식입니다. 샘플을 늘리거나 시점별로 비교할 때는 질문·엔진·언어와 수집 방법을 일정하게 유지하세요. [네이버 웹마스터 가이드](https://searchadvisor.naver.com/guide) · [Google 검색의 AI 기능](https://developers.google.com/search/docs/appearance/ai-features)

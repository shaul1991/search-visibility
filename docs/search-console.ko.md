# 현지화된 Search Console CSV 가져오기

1. 접근할 수 있는 Google Search Console 속성에서 **실적 → 검색 결과**를 엽니다. 기간과 검색 유형, 국가, 기기 필터를 선택하고 CSV로 내보냅니다.
2. 필요하면 압축을 풀고 검색어·페이지·날짜 중 표 하나를 고릅니다. 영어·한국어·일본어·독일어·프랑스어·스페인어 열 이름을 인식합니다. 다른 언어의 경우 차원 열 하나를 `Queries`, `Pages`, `Date` 중 해당하는 이름으로 바꾸고 지표 열은 `Clicks`와 `Impressions`로 바꿉니다. 검색어 원문과 URL은 그대로 둡니다.
3. UTF-8 파일을 사용합니다. BOM이 있어도 읽을 수 있으며 헤더에서 쉼표 또는 세미콜론 구분자를 감지합니다. 구분자가 포함된 필드는 큰따옴표로 감쌉니다. 클릭수와 노출수는 정수이며, 쉼표·마침표·공백·줄 바꿈 없는 공백으로 세 자리씩 묶은 천 단위 표기도 인식합니다. 쉼표 구분 파일에서 `"1,200"`처럼 숫자 안의 쉼표도 큰따옴표로 보호합니다. CTR은 합계로 계산하므로 선택 열의 `12,5 %` 같은 값과 소수점이 있는 게재순위는 그대로 둘 수 있습니다. 설정의 `searchConsole`에 설정 파일 기준 상대 경로를 입력합니다.

저장소 루트에서 [합성 페이지 예제](../examples/search-console/pages.csv)를 실행합니다.

```sh
npm run visibility -- examples/search-console/config.json
```

출력된 `index.html`에서 국제화 URL 두 개와 **클릭 15회**, **노출 1,250회**, **CTR 1.2%**를 확인할 수 있습니다. 같은 설정은 [SEO Orchestrator 개별 설치](../README.ko.md#개별-설치한-스킬에서-cli-실행)에서도 사용할 수 있습니다.

내보낼 때 속성, 차원, 필터, 기간, 시간 집계 단위를 함께 기록합니다. 한국과 일본을 비교하려면 차원, 기간, 검색 유형, 기기를 맞춰 국가별로 각각 내보냅니다. 한 국가의 두 기간을 비교할 때는 다른 설정을 고정합니다. Search Console 일별 데이터는 미국 태평양 시간 기준이라 서울이나 도쿄의 자정으로 나눈 일별 수치와 집계 구간이 다릅니다. 24시간 보기에는 브라우저의 현지 시간대가 적용됩니다. CLI는 날짜를 텍스트로 보존하므로 원본 시간대를 함께 기록하세요. [Google 차원 및 시간대 안내](https://support.google.com/webmasters/answer/17011259?hl=ko)

CLI는 가져온 행의 클릭수 합을 노출수 합으로 나눠 CTR을 계산합니다. Google의 검색어 익명 처리, 내보내기 행 제한, 페이지별 집계 방식에 따라 속성 차트의 합계와 달라질 수 있습니다. Bing이나 네이버의 지표는 Google 실적과 별도로 비교하세요. [Google 내보내기 제한](https://support.google.com/webmasters/answer/12919797?hl=ko) · [Google 집계 기준](https://support.google.com/webmasters/answer/17011364?hl=ko)

## 전후 비교를 위한 조회 조건

`searchConsole`에 파일 경로 대신 객체를 넣으면 조회 조건을 보고서에 보존합니다. 파일 경로만 지정한 기존 설정도 그대로 동작하지만, 비교에서는 조건 미확인으로 증감을 비웁니다.

```json
{
  "searchConsole": {
    "file": "pages.csv",
    "property": "sc-domain:예시.example",
    "reportType": "search-results",
    "searchType": "web",
    "aggregation": "page",
    "timeZone": "America/Los_Angeles",
    "filters": {},
    "period": {"start": "2026-11-09", "end": "2026-11-15", "complete": true},
    "recordedAt": "2026-11-20"
  }
}
```

| 필드 | 의미 |
| --- | --- |
| `property` | Search Console 속성 |
| `reportType`, `searchType` | 보고서 종류와 검색 유형 |
| `aggregation` | 집계 단위(`property` 또는 `page`) |
| `timeZone` | 날짜 구분 시간대(일별 데이터는 태평양 시간) |
| `filters` | 국가·기기 등. `{}`는 **필터 없음(전체)**, 생략은 **필터 정보 누락** |
| `period` | 시작일·종료일(양끝 포함)과 완료 여부 |

증감은 속성·보고서 종류·차원·검색 유형·집계 단위·시간대·필터가 같고, 길이가 같은 완료된 두 기간이 겹치지 않을 때만 계산합니다. 날짜 차원 CSV에 선언한 기간 밖의 날짜가 있거나 한쪽에 행이 없어도 보류합니다. 하나라도 다르거나 빠지면 양쪽 수치와 사유를 보여 주고 `delta`는 `null`입니다.

```sh
npm run visibility -- examples/search-console/before.config.json --out ./sc-before
npm run visibility -- examples/search-console/after.config.json --out ./sc-after
npm run visibility -- compare ./sc-before/report.json ./sc-after/report.json --out ./sc-diff --lang ko
```

합성 예제는 같은 조건의 두 7일 구간이라 `비교 가능`이며 클릭 +5, 노출 +290입니다.

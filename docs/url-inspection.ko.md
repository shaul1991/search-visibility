# Google URL 검사 결과를 현재 페이지와 대조

[English guide](url-inspection.en.md)

[URL Inspection API](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect)에서 받은 응답을 저장해 `urlInspection`에 파일 경로(또는 경로 배열)를 지정합니다. 계정 연동이나 자동 호출은 하지 않습니다. API는 **Google 색인에 있는 버전**의 정보를 반환하며 실시간 테스트가 아닙니다.

응답에는 요청 URL이 항상 들어 있지 않으므로 `inspectionUrl`과 묶어 기록합니다. 파일에는 레코드 하나 또는 배열을 넣습니다.

```json
{
  "inspectionUrl": "https://example.org/ko/book",
  "inspectedAt": "2026-11-26T09:00:00Z",
  "deployedAt": "2026-11-25T08:00:00Z",
  "response": {"inspectionResult": {"indexStatusResult": {
    "verdict": "PASS", "lastCrawlTime": "2026-11-24T12:00:00Z",
    "userCanonical": "https://example.org/ko/book", "googleCanonical": "https://example.org/book"
  }}}
}
```

- `inspectedAt`은 검사한 시각, `deployedAt`(선택)은 변경을 배포한 시각, `lastCrawlTime`은 Google의 마지막 크롤링 시각입니다. 모두 시간대가 있는 ISO 일시입니다.
- 같은 실행의 `targets`에 **경로와 쿼리까지 같은 URL**이 있으면 현재 HTML과 HTTP `Link` 헤더의 canonical을 함께 대조합니다. 다른 URL로 리다이렉트되거나 200이 아니면 현재 선언 비교를 보류합니다.

| 결과 | 조건 |
| --- | --- |
| 배포 후 재수집 확인 필요 | 마지막 크롤링이 배포 전 |
| 불일치 검토 | 배포 이후 크롤링됐고 현재 선언과 Google 선택이 다름 |
| 현재 선언 충돌 | HTML과 HTTP 헤더(또는 여러 선언)가 서로 다름. 두 출처를 표시 |
| 색인 판정·가져오기 상태 확인 | 위 canonical 문제는 없지만 `verdict`(FAIL·NEUTRAL), `indexingState`(차단), `pageFetchState`(성공 아님), `robotsTxtState`(차단) 또는 현재 페이지의 noindex가 있음 |
| 일치 | 배포 이후 크롤링됐고 현재 선언과 Google 선택 canonical이 같음 |
| 비교 보류 | 시각·canonical·현재 응답이 없어 판단할 수 없음(사유 표시) |

해석할 수 없는 현재 선언(빈 `href`, HTTP(S)가 아닌 주소)은 버리지 않습니다. 정상 선언과 함께 있으면 충돌, 단독이면 비교 보류입니다. 퍼센트 인코딩의 대소문자만 다른 URL은 같은 URL로 봅니다.

```sh
npm run visibility -- examples/url-inspection/config.json --out ./url-inspection-sample
```

계정 없이 실행되는 합성 예제입니다. `/ko/book`은 **배포 후 재수집 확인 필요**, `/en/book`은 배포 시각과 canonical이 없어 canonical 비교는 보류하고, `verdict: NEUTRAL`이어서 **색인 판정·가져오기 상태 확인**입니다. 현재 페이지를 점검하지 않았으므로 저장된 검사 값만 표시합니다. 응답 필드는 [UrlInspectionResult](https://developers.google.com/webmaster-tools/v1/urlInspection.index/UrlInspectionResult), canonical 선언 방법은 [중복 URL 통합](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)을 참고하세요.

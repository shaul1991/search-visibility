# 웹 체크리스트 이용 통계

공식 체크리스트와 Worker의 웹 화면에서 사용자가 선택한 경우에만 집계한다. 체크를 해제하면 현재 출처의 브라우저 ID를 지우고 이후 전송을 중단한다. 동의와 ID는 최초 선택부터 30일간 유효하고 만료 후 다음 방문 때 지운다. 사이트별 저장 공간이 달라 같은 사람이 두 출처를 사용하면 별도로 집계된다. 가져오기 화면·CLI·MCP·확장은 통계를 전송하지 않는다.

## 운영자 조회

저장소 루트에서 Cloudflare D1 조회 권한이 있는 계정으로 실행한다. 여러 계정에 접근할 수 있으면 해당 계정을 선택한다. 통계를 읽는 공개 HTTP 경로는 없다.

```sh
npx wrangler d1 execute search-visibility-metrics --remote --config web/wrangler.jsonc --command="$(cat web/usage-report.sql)"
```

[집계 SQL](../web/usage-report.sql)은 오늘을 포함한 최근 30개 UTC 날짜를 조회한다. 분모가 없으면 비율은 NULL이다.

| 열 | 의미 |
|---|---|
| browsers, returning_browsers, return_pct | 이벤트가 있는 고유 브라우저, 서로 다른 2일 이상 활동한 브라우저, 전체 대비 비율 |
| audit_browsers, audits, completed, failed, completion_pct | 직접 제출한 브라우저, 시도, 결과 표시 성공, 오류, 시도 대비 성공률. 미완료도 분모에 포함 |
| json_downloads, html_downloads | 파일 저장 시작 횟수. 최종 저장 여부는 확인할 수 없다 |
| prompt_copies | 클립보드 쓰기에 성공한 AI 프롬프트 복사 횟수 |
| github_clicks, github_browsers, github_pct | 저장소 홈 링크 클릭, 클릭한 고유 브라우저, 전체 대비 비율. GitHub 도착이나 스타 여부는 알 수 없다 |

## 수집과 제한

- 브라우저는 POST /api/usage에 text/plain 형식으로 이벤트 이름, 무작위 방문자 UUID, 이벤트 UUID만 콜론으로 구분해 보낸다. 시작·종료에 같은 이벤트 ID를 쓴다. 전송 실패 시 진단을 중단하거나 재시도하지 않는다.
- D1에는 UTC 날짜, 브라우저 ID의 SHA-256 해시, 이벤트 ID와 종류만 기록한다. 매일 UTC 00:15에 오래된 행을 삭제한다. 진단 API 자체는 요청 URL을 처리하며 플랫폼의 별도 운영 로그와 이용 통계는 구분한다.
- DNT, GPC, WebDriver, 알려진 봇과 테스트 도구를 제외한다. 내부 검증은 주소에 `?metrics=off`를 사용한다. 예시 및 자체 도메인 진단, 자동 새로고침·공유 링크의 자동 진단은 수동 진단에서 빠진다. 자동화 판별과 중복 제거는 완전하지 않다.
- 원본 출처 제한과 Cloudflare 요청 제한(접속 IP 기준 분당 60회)을 적용한다. 공개 쓰기 경로이므로 조작 가능성이 있고 표본은 동의한 브라우저로 제한된다. 고유 사람 수로 해석하지 않는다.

## 처음 배포할 때

별도 설치에서는 D1을 만든 뒤 web/wrangler.jsonc의 데이터베이스 바인딩과 요청 제한 네임스페이스를 자신의 값으로 지정한다. 허용할 출처와 Pages의 수집 주소도 함께 변경한다. Worker 배포 전에 아래 명령으로 스키마를 적용한다.

```sh
npx wrangler d1 migrations apply search-visibility-metrics --remote --config web/wrangler.jsonc
```

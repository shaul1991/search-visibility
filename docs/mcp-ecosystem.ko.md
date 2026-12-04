# 로컬 MCP 생태계 연동

프로젝트 디렉터리에서 Search Visibility를 실행합니다. MCP 호스트가 진단 보고서, 브라우저 캡처, 분석 도구의 내보내기 자료를 조합합니다. Search Visibility 구독료 없이 오픈소스 도구를 실행할 수 있습니다. 모델 호출·호스트·외부 서비스·인프라에는 각 요금과 쿼터가 적용됩니다. 수동 내보내기, 로컬 보고서 작성, 브라우저 캡처에는 모델 API 키가 필요 없습니다.

## 서버 연결

`check_ecosystem`에 `{"projectDir":".","goal":"all"}`을 전달하면 `.mcp.json`, `package.json`, `.github/workflows`, `robots.txt`, `llms.txt`의 존재 여부를 확인합니다. 도구는 필요한 서버 설정 예시, 연결 절차, 공식 링크를 반환합니다. 목적에 따라 `spa-crawl`, `traffic-analysis`, `auto-fix`를 선택할 수 있습니다.

필요한 서버를 호스트 설정에 추가합니다. 아래는 Claude Code 등에서 사용하는 `mcpServers` 형태입니다. 전송 방식, 설정 위치, 자격 증명 설정은 호스트에 맞춰 조정합니다.

```json
{
  "mcpServers": {
    "search-visibility": {
      "command": "npx",
      "args": ["-y", "search-visibility", "mcp", "--lang", "ko"]
    },
    "playwright": {
      "command": "npx",
      "args": ["-y", "@playwright/mcp@latest", "--isolated"]
    },
    "analytics": {
      "command": "pipx",
      "args": ["run", "analytics-mcp"],
      "env": {
        "GOOGLE_APPLICATION_CREDENTIALS": "/absolute/path/to/local-adc.json",
        "GOOGLE_CLOUD_PROJECT": "YOUR_PROJECT_ID"
      }
    },
    "github": {
      "type": "http",
      "url": "https://api.githubcopilot.com/mcp/"
    }
  }
}
```

- **Playwright.** 정적 감사가 확인한 최종 URL과 동일한 페이지의 렌더링 DOM을 캡처합니다. 예를 들어 `artifacts/rendered.html`에 로컬로 저장합니다. [Microsoft Playwright MCP](https://github.com/microsoft/playwright-mcp)
- **Google Search Console.** 측정 기간의 페이지별 클릭·노출을 내보냅니다. 기존에 신뢰하는 Search Console MCP를 구성했다면 같은 필드로 정규화합니다. 검색어만 있는 행은 페이지별 우선순위를 계산할 수 없습니다. 네이버 서치어드바이저 내보내기는 `build_report`의 별도 네이버 입력으로 처리합니다. [Search Console 내보내기](https://support.google.com/webmasters/answer/12919797?hl=ko) · [네이버 노출·클릭 리포트](https://searchadvisor.naver.com/guide/report-expose-ctr)
- **Google Analytics 4.** 같은 기간의 랜딩 페이지, 세션, 세션 소스 또는 소스/매체를 가져옵니다. 속성에는 읽기 권한을 사용하고 Google Application Default Credentials는 로컬에서 설정합니다. 호스트에서 자격 증명 절대 경로와 프로젝트 ID를 입력합니다. 자격 증명 파일은 저장소 밖에 두세요. AI 리퍼럴 세션 집계에는 소스 차원이 필요합니다. [Google Analytics MCP 설정](https://developers.google.com/analytics/devguides/MCP)
- **GitHub.** OAuth 또는 적절한 범위의 토큰을 호스트에서 설정합니다. 초안을 검토하고 테스트한 뒤 저장소 쓰기·커밋·PR 작업을 요청하세요. 저장소에 공개할 코드나 요약만 전달하고 원본 로그와 분석 내보내기는 로컬에 보관합니다. [GitHub MCP 설치 가이드](https://github.com/github/github-mcp-server)

## 감사 및 자료 병합

정적 URL 감사를 저장하고 페이지 지표 CSV 또는 JSON을 준비합니다. 정적 감사와 Playwright 캡처의 최종 URL을 맞춘 뒤 근거를 병합합니다.

```sh
npx search-visibility https://example.org/docs --out artifacts/static
npx search-visibility --merge-signals artifacts/static/report.json \
  --gsc artifacts/pages.csv --ga4 artifacts/landing.csv \
  --rendered-html artifacts/rendered.html --rendered-url https://example.org/docs \
  --out artifacts/merged --lang ko
```

`--output merged.html`을 지정하면 독립 HTML 한 파일로 저장합니다. `artifacts/merged/report.json`은 웹과 확장의 가져오기 화면에서 열 수 있습니다. 이전 감사에 정적 렌더링 기준이 없다면 같은 URL의 원본 응답 HTML을 `--static-html artifacts/response.html`로 추가합니다. 여러 출처를 감사했고 GA4 페이지 경로가 상대 경로라면 `--ga4-origin https://example.org`로 출처를 지정합니다.

GSC와 GA4 CSV 예시입니다.

```csv
Page,Clicks,Impressions
https://example.org/docs,17,410
```

```csv
Landing page,Session source,Sessions
/docs,chatgpt.com,5
/docs,perplexity.ai,2
```

보고서는 페이지별 실측 자료와 감사 결과를 연결하고, 캡처에서 제목·설명·JSON-LD·본문 차이를 보여 줍니다. 우선순위 표에는 공용 CI 점수의 미달 폭과 상대 노출 수 또는 AI 리퍼럴 세션을 결합해 개선 후보를 최대 열 건 표시합니다. 같은 기간과 필터의 자료를 사용하세요.

## MCP 도구·리소스·프롬프트

| 항목 | 사용법 |
| --- | --- |
| `merge_external_signals` | `auditReportPath`와 `gscDataPath`, `ga4DataPath`, `renderedHtmlPath` 중 필요한 경로를 전달합니다. 캡처에는 `renderedUrl`과 선택 항목 `staticHtmlPath`를 사용할 수 있습니다. 감사 파일 옆에 `merged-report.json`을 저장합니다. 새 `outputPath`를 지정하거나 `save: false`로 결과만 받을 수 있습니다. 인라인 자료는 `report`, `gsc`, `ga4`, `rendered`를 사용합니다. |
| `generate_geo_patches` | `outDir`과 `url` 또는 `sourceDir`을 전달합니다. 로컬 소스에는 `siteUrl`도 지정합니다. 생성 파일을 검토하고 기존 출력 파일을 교체할 때만 `force: true`를 사용합니다. |
| `parse_bot_logs` | 로그 파일 한 건의 `logPath`와 `format`을 전달합니다. `robotsFilePath`와 `robotsUrl`을 함께 제공하면 해당 정책 스냅샷과 HTTP 실패를 비교합니다. |
| `visibility://reports/latest` | 서버 프로젝트에 최근 저장한 감사 보고서를 읽습니다. 먼저 CLI 감사 결과를 저장하세요. |
| `visibility://guides/mcp-ecosystem` | 로컬 MCP 서버에서 마크다운 연결 레시피를 읽습니다. |

서버를 실행하는 프로젝트 안에 분석에 필요한 파일을 둡니다. 파일 경로와 심볼릭 링크의 실제 대상은 해당 프로젝트 내부여야 합니다. 웹과 확장에서는 저장된 보고서와 로컬 파일을 가져옵니다. 공급자 API 자격 증명은 CLI나 MCP 실행 환경에서 관리합니다.

MCP 프롬프트 목록에는 캡처 비교용 `audit-spa-with-browser`, 개선 페이지 우선순위용 `cross-analyze-traffic-and-geo`, 수정 초안과 재검증용 `fix-geo-gaps-in-codebase`, 사실 불일치 검토용 `detect-ai-hallucinations`가 있습니다. 각 프롬프트에는 선택 항목 `target`을 지정할 수 있습니다. 캡처·내보내기·저장소 작업은 호스트와 사용자가 허용한 범위에서 실행됩니다.

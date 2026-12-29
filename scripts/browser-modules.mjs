// 브라우저(확장과 웹 가져오기 화면)가 읽는 공용 모듈. 모두 한 폴더에 평평하게 복사한다.
export const SCRIPTS = "skills/seo-orchestrator/scripts/";

// 판정 모듈
export const JUDGEMENT_MODULES = ["action-plan.mjs", "robots.mjs", "index-status.mjs", "structured-data.mjs", "hreflang.mjs", "link-header.mjs", "canonical.mjs", "command.mjs", "ci-gate.mjs", "ci-gate-copy.mjs", "llms-status.mjs", "page-access.mjs", "audit-help.mjs", "audit-help-technical-copy.mjs", "audit-help-report-copy.mjs", "social-preview.mjs", "popup-export.mjs", "framework-detect.mjs", "bot-view-gap.mjs", "image-content.mjs", "citation-clipper.mjs", "badge-svg.mjs", "monitor-template.mjs"];

// 가져온 자료로 보고서를 만들고 비교하는 모듈
export const REPORT_MODULES = ["publishing.mjs", "content-review.mjs", "change-review.mjs", "visibility-lab.mjs", "lab-ui.mjs", "report-input.mjs", "observations.mjs", "search-performance.mjs", "ai-referrals.mjs", "scope.mjs", "ai-performance.mjs",
  "naver-advisor.mjs", "url-inspection.mjs", "comparison-pairs.mjs", "report-html.mjs", "report-sources.mjs", "crawl-report.mjs",
  "visibility-report.mjs", "visibility-comparison.mjs", "probe-evidence.mjs", "html.mjs", "generate-assets.mjs", "generate-assets-ui.mjs",
  "crawler-logs.mjs", "crawler-logs-ui.mjs", "roadmap-copy.mjs", "roadmap-import.mjs", "rendering-evidence.mjs",
  "external-signals.mjs", "external-signals-ui.mjs", "mcp-ecosystem.mjs"];

// 파일 이름 → 저장소 안의 원본 경로. locale.mjs는 브라우저용 원본을 쓴다.
export const BROWSER_SOURCES = new Map([
  ...[...JUDGEMENT_MODULES, ...REPORT_MODULES].map((name) => [name, SCRIPTS + name]),
  ["locale.mjs", `${SCRIPTS}browser/locale.mjs`],
  ["import-app.mjs", `${SCRIPTS}browser/import-app.mjs`],
]);

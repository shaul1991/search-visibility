import { t } from "./locale.mjs";

export const ECOSYSTEM_GOALS = ["spa-crawl", "traffic-analysis", "auto-fix", "all"];

const links = {
  browser: "https://github.com/microsoft/playwright-mcp",
  search: "https://support.google.com/webmasters/answer/7576553",
  naver: "https://searchadvisor.naver.com/guide/report-expose-ctr",
  analytics: "https://github.com/googleanalytics/google-analytics-mcp",
  github: "https://github.com/github/github-mcp-server",
};

export function ecosystemRecipe(goal = "all") {
  const mcpServers = { "search-visibility": { command: "npx", args: ["-y", "search-visibility", "mcp"] } };
  const steps = [];
  if (["all", "spa-crawl"].includes(goal)) {
    mcpServers.playwright = { command: "npx", args: ["-y", "@playwright/mcp@latest", "--isolated"] };
    steps.push({ id: "spa-crawl", source: links.browser, guidance: t(
      "Playwright MCP에서 렌더링된 DOM HTML을 저장하세요. 같은 최종 URL의 정적 감사와 merge_external_signals로 비교합니다.",
      "Save rendered DOM HTML with Playwright MCP. Compare it with a static audit of the same final URL using merge_external_signals.") });
  }
  if (["all", "traffic-analysis"].includes(goal)) {
    mcpServers.analytics = { command: "pipx", args: ["run", "analytics-mcp"],
      env: { GOOGLE_APPLICATION_CREDENTIALS: "${GOOGLE_APPLICATION_CREDENTIALS}", GOOGLE_CLOUD_PROJECT: "${GOOGLE_CLOUD_PROJECT}" } };
    steps.push(
      { id: "gsc-export", source: links.search, guidance: t(
        "Search Console의 페이지별 클릭·노출을 CSV로 내보내세요. 승인된 별도 MCP를 쓰는 경우 같은 필드로 정규화합니다.",
        "Export page-level clicks and impressions from Search Console. With an approved separate MCP, normalize the result to the same fields.") },
      { id: "naver-export", source: links.naver, guidance: t(
        "네이버 노출·클릭 자료는 기존 네이버 입력으로 가져오고 검색 콘솔 페이지 수치와 구분하세요.",
        "Import Naver exposures and clicks through the existing Naver input and keep them distinct from Search Console page metrics.") },
      { id: "ga4", source: links.analytics, guidance: t(
        "GA4 MCP 또는 내보내기에서 랜딩 페이지, 세션, 리퍼럴 소스를 받으세요. 자격 증명은 호스트 환경에서 관리하세요.",
        "Collect landing page, sessions and referral source through GA4 MCP or an export. Keep credentials in the host environment.") },
    );
  }
  if (["all", "auto-fix"].includes(goal)) {
    mcpServers.github = { type: "http", url: "https://api.githubcopilot.com/mcp/" };
    steps.push({ id: "auto-fix", source: links.github, guidance: t(
      "로컬 권한으로 초안을 검토하고 테스트하세요. GitHub MCP에서 호스트가 승인한 범위의 브랜치·PR 작업을 수행하세요.",
      "Review drafts locally and run tests. Use GitHub MCP for branch and PR actions within the host-approved scope.") });
  }
  return { goal, config: { mcpServers }, steps };
}

export function ecosystemMarkdown(goal) {
  const { config, steps } = ecosystemRecipe(goal);
  return [
    t("# 검색 가시성 MCP 연동", "# Search Visibility MCP ecosystem"),
    t("로컬 감사와 외부 MCP를 호스트에서 조합하세요. 연결과 권한은 사용하는 호스트에서 설정합니다.", "Combine local audits and external MCP servers in the host. Configure connections and permissions in that host."),
    ...steps.map(step => `- ${step.guidance} [${step.id}](${step.source})`),
    "\x60\x60\x60json\n" + JSON.stringify(config, null, 2) + "\n\x60\x60\x60",
    t("CLI와 연동 코드는 오픈소스이며 LLM 호출과 호스트 서비스는 각 공급자의 요금·쿼터를 따릅니다.",
      "The CLI and integration code are open source. Model calls and hosted services follow each provider’s charges and quotas."),
  ].join("\n\n") + "\n";
}

const templates = [
  ["audit-spa-with-browser", "SPA 렌더링 비교", "Compare static and rendered HTML",
    "Playwright MCP에서 같은 최종 URL의 렌더링된 DOM HTML을 확보하세요. Search Visibility audit_site 또는 build_report로 정적 감사 보고서를 만들고 merge_external_signals로 비교하세요. 제목, 설명, JSON-LD, 본문 차이와 확인할 수 없는 부분을 따로 설명하세요.",
    "Use Playwright MCP to capture rendered DOM HTML for the final URL. Build a static report with audit_site or build_report, then compare with merge_external_signals. Explain changes to title, description, JSON-LD and body content, and identify unavailable evidence."],
  ["cross-analyze-traffic-and-geo", "검색·유입·진단 교차 분석", "Cross-analyze traffic and technical findings",
    "GSC·GA4 MCP 또는 로컬 내보내기에서 같은 기간의 페이지 지표를 확보하세요. merge_external_signals로 병합하고 우선 개선 URL, 관측 수치와 개선안을 제시하세요.",
    "Collect page metrics for the same period through GSC/GA4 MCP or local exports. Use merge_external_signals and report the priority URLs, observed metrics, and changes to make."],
  ["fix-geo-gaps-in-codebase", "코드의 검색 가시성 문제 수정", "Fix visibility gaps in the codebase",
    "visibility://reports/latest를 읽고 프로젝트 프레임워크와 진단 근거를 확인하세요. generate_geo_patches로 검토용 초안을 만든 뒤 사용자 범위 안에서 소스에 반영하고 테스트와 재점검을 실행하세요.",
    "Read visibility://reports/latest and check the framework and audit evidence. Create review drafts with generate_geo_patches, apply justified changes within user scope, then run tests and a fresh audit."],
  ["detect-ai-hallucinations", "AI 답변의 사실 불일치 검토", "Review potential factual discrepancies in AI answers",
    "facts.json과 프로브 또는 수동 관측을 로컬에서 비교하세요. 가격·기능·라이선스의 불일치 의심 문장에 출처와 날짜를 붙이고, 확인 가능한 내용을 바탕으로 콘텐츠 수정안을 작성하세요.",
    "Compare facts.json with probe or manual observations locally. Cite sources and dates for suspected discrepancies about pricing, features or licensing, then draft content corrections supported by evidence."],
];

export function ecosystemPrompts() {
  return templates.map(([name, ko, en]) => ({ name, description: t(ko, en), arguments: [
    { name: "target", description: t("대상 URL이나 프로젝트 범위", "Target URL or project scope"), required: false },
  ] }));
}

export function ecosystemPrompt(name, target) {
  const template = templates.find(row => row[0] === name);
  if (!template) return null;
  const [, ko, en, bodyKo, bodyEn] = template;
  return { description: t(ko, en), messages: [{ role: "user", content: { type: "text",
    text: t(bodyKo, bodyEn) + (target ? "\n\n" + t("요청 대상", "Requested target") + " · " + target : ""),
  } }] };
}

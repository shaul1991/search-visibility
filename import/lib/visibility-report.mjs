import { actionView, priorities as topActions } from "./action-plan.mjs";
import { referralMetric } from "./ai-referrals.mjs";
import { crawlLines } from "./crawl-report.mjs";
import { currentLocale, t, withLocale } from "./locale.mjs";
import { REPORT_PREAMBLE, html, number, rateText, sourceLink } from "./report-html.mjs";
import { findingHelpKey, renderAuditHelp } from "./audit-help.mjs";
import { aiPerformanceSection, inspectionSection, naverSection, scopeTable, sourceLinks } from "./report-sources.mjs";
import { rowsOutsidePeriod } from "./scope.mjs";
import { describeBlock, describeIndexing, indexingStatus } from "./index-status.mjs";
import { describePageAccess, pageAccessIssue } from "./page-access.mjs";
import { CRAWLERS, describeRobotsDecision, describeRobotsFetch, evaluateRobots, readRobots } from "./robots.mjs";
import { CI_GATE_COPY } from "./ci-gate-copy.mjs";
import { CI_RULES } from "./ci-gate.mjs";
import { renderCrawlerLogSections } from "./crawler-logs.mjs";
import { brandPalette, sanitizeBranding } from "./popup-export.mjs";

export { html };

const styles = `
  :root { color-scheme: light; --ink: #192c29; --muted: #455d57; --line: #c7d5cb; --paper: #f7f9f5; --accent: #075b45; }
  * { box-sizing: border-box; }
  body { margin: 0; color: var(--ink); background: var(--paper); font: 1rem/1.65 "Atkinson Hyperlegible Next","Apple SD Gothic Neo","Malgun Gothic",sans-serif; overflow-wrap: anywhere; }
  .sheet { width: min(70rem, 100%); margin: 0 auto; padding: 0 clamp(1rem, 4vw, 3rem); }
  header { border-top: .45rem solid #278564; padding: 2rem 0; background: #183b32; color: #fff; }
  .product { font-weight: 700; letter-spacing: .04em; }
  h1 { margin: .65rem 0 .3rem; line-height: 1.25; font-size: clamp(1.85rem, 4.5vw, 3.35rem); }
  h2 { margin: 0 0 .65rem; font-size: clamp(1.35rem, 2.6vw, 1.85rem); line-height: 1.4; }
  h3 { margin: 1.5rem 0 .5rem; font-size: 1.1rem; }
  p { margin: .4rem 0; }
  header p { color: #d5e7dd; }
  .sample { font-weight: 700; color: #ffdf96; }
  header.branded { background: var(--brand-accent); border-top-color: var(--brand-rule); color: var(--brand-ink); }
  header.branded p, header.branded .sample { color: var(--brand-ink); }
  .powered { margin: 2rem 0 0; font-size: .8rem; color: var(--muted); }
  main.sheet { padding-bottom: 3rem; }
  nav { display: flex; flex-wrap: wrap; gap: .4rem 1.15rem; padding: 1rem 0 .65rem; border-bottom: 1px solid var(--line); }
  nav a { font-weight: 600; }
  section { margin: 2.25rem 0 0; }
  .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); gap: .85rem; margin: 1rem 0 0; }
  .metrics > div { background: #fff; border: 1px solid var(--line); border-radius: .7rem; padding: 1rem 1.15rem; }
  dt { color: var(--muted); font-weight: 600; }
  dd { margin: .2rem 0 0; font-size: 1.75rem; font-weight: 700; line-height: 1.4; font-variant-numeric: tabular-nums; }
  dd small { display: block; font-size: .9rem; font-weight: 400; color: var(--muted); }
  details { margin: .55rem 0; padding: .7rem 1rem; border: 1px solid var(--line); border-radius: .55rem; background: #fff; }
  summary { cursor: pointer; font-weight: 600; }
  summary small { font-size: .85rem; font-weight: 400; color: var(--muted); }
  details.audit-help { margin: .25rem 0; padding: .15rem 0; border: 0; background: transparent; font-size: .86rem; font-weight: 400; color: var(--muted); }
  .audit-help > summary { display: inline-grid; place-items: center; width: 1.3rem; height: 1.3rem; border: 1px solid var(--line); border-radius: 50%; cursor: help; font-weight: 600; }
  .audit-help > summary::-webkit-details-marker { display: none; }
  a { color: var(--accent); text-underline-offset: .2em; }
  :focus-visible { outline: 3px solid #0c7154; outline-offset: 3px; }
  ul { margin: .45rem 0; padding-inline-start: 1.4rem; }
  .findings { list-style: none; padding: 0; margin: .75rem 0 0; }
  .findings li { border-top: 1px solid var(--line); padding: .65rem 0; }
  .findings p { margin: .15rem 0 0; }
  .tag { display: inline-block; padding: .05rem .45rem; margin-inline-end: .35rem; border-radius: .3rem; background: #e8efea; color: #364b44; font-size: .75rem; font-weight: 700; }
  .fail { color: #822f2b; background: #f9e5df; }
  .warn { color: #694411; background: #fcf0cf; }
  .muted, .note { color: var(--muted); }
  .notice { padding: .65rem 1rem; border-inline-start: .25rem solid #aa7728; background: #fbf1d9; }
  code { font: .9rem "IBM Plex Mono",ui-monospace,monospace; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; }
  table { width: 100%; border-collapse: collapse; margin: .75rem 0; font-variant-numeric: tabular-nums; }
  caption { text-align: start; font-weight: 700; margin: .25rem 0; }
  th, td { border-bottom: 1px solid var(--line); padding: .6rem; text-align: start; vertical-align: top; }
  thead { background: #e8efea; }
  [hidden] { display: none !important; }
  .severity { display: flex; flex-wrap: wrap; gap: .4rem; list-style: none; padding: 0; }
  .severity .tag { font-size: .9rem; padding: .25rem .7rem; }
  .controls { display: flex; align-items: end; flex-wrap: wrap; gap: .65rem 1rem; margin: 1rem 0; }
  .controls label { display: grid; gap: .2rem; font-weight: 600; }
  .controls select, .controls button { color: var(--ink); font: inherit; background: white; border: 1px solid #71857c; border-radius: .45rem; padding: .4rem .65rem; min-height: 2.75rem; }
  .controls button { cursor: pointer; }
  #share-summary { width: 100%; font: inherit; }
  .action { border-inline-start: .2rem solid var(--line); padding-inline-start: .65rem; }
  .index-alert { margin: .75rem 0; padding: .7rem 1rem; border: 1px solid #52779a; border-inline-start-width: .4rem; border-radius: .55rem; background: #e5eef5; }
  .index-alert.fail { color: #822f2b; background: #f9e5df; border-color: #822f2b; }
  .index-alert.warn { color: #694411; background: #fcf0cf; border-color: #aa7728; }
  .index-alert .muted { color: inherit; }
  .scroll, .table { overflow-x: auto; }
  .scroll th, .scroll td { overflow-wrap: break-word; word-break: keep-all; }
  .scroll a, .scroll code { overflow-wrap: anywhere; }
  @media print { .scroll { overflow: visible; } .scroll th, .scroll td { overflow-wrap: anywhere; } }
  @media (max-width: 35rem) { th, td { padding: .4rem .2rem; font-size: .88rem; } details { padding: .65rem; } }
  @page { size: A4; margin: 14mm; }
  @media print { body { background: white; font-size: 10pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; } header { color: black; background: white; padding: .75rem 0; } header p { color: #444; } section { margin-top: 1rem; } nav, .controls, #share-summary, #copy-status, #no-matches { display: none; } .audit-page[hidden], .findings li[hidden] { display: block !important; } .findings li { break-inside: avoid; } summary, h2, h3 { break-after: avoid; } .metrics > div { break-inside: avoid; } }
  @media print { header .sample { color: #6b4400; } header.branded { background: #fff; color: #000; border-top: .45rem solid var(--brand-rule); } header.branded p, header.branded .sample { color: #444; } }
  td small { display: block; }
  .sample-confidence { display: inline-block; padding: .1rem .4rem; border: 1px solid currentColor; border-radius: .4rem; }
  .rate-bar { display: block; width: 100%; height: .45rem; margin: .25rem 0; }
  .crawl-tree { margin-block: .15rem; padding-inline-start: .9rem; border-inline-start: 1px solid var(--line); }
  .crawl-tree li { margin-block: .2rem; }
  .readiness .status-pass { background: #d9eee2; color: #174433; }
  .readiness .status-fail { background: #f9e5df; color: #822f2b; }
  .readiness .status-unverified { background: #eef0f2; color: #324454; }
`;

const priorities = new Map([["FAIL", 0], ["WARN", 1], ["INFO", 2], ["PASS", 3]]);
const help = (key, label) => renderAuditHelp(key, currentLocale(), html, label);
const crawlerRoles = new Map(CRAWLERS.map(({ agent, role }) => [agent, role]));

function actionFor({ level, item, skill }) {
  if (level !== "FAIL" && level !== "WARN") return "";
  if (/^(?:og:image|og:image response|og:image 응답|twitter:image)$/.test(item)) {
    return t("공개 HTTPS 이미지의 절대 URL을 지정하고 이미지 요청이 200을 반환하는지 확인하세요.", "Set an absolute public HTTPS image URL and verify that the image request returns 200.");
  }
  if (item === "<title>" || item === "<h1>" || item === "meta description") {
    return t("서버가 반환하는 HTML에 페이지 주제에 맞는 고유한 제목·대표 제목·설명을 넣고 다시 점검하세요.", "Give this page a unique, descriptive title, main heading and description in the returned HTML, then rerun the audit.");
  }
  if (/canonical/i.test(item)) {
    return t("문서 head와 HTTP 헤더의 canonical을 확인하고, 색인할 최종 URL 하나로 일치시키세요.", "Check the document head and HTTP headers and align canonical declarations to the single final URL you want indexed.");
  }
  if (item.startsWith("hreflang")) {
    return t("번역 페이지의 HTML 머리말에서 언어별 절대 URL, 반환 링크, 기본 URL을 확인하세요.",
      "Check the language-specific absolute URLs, return links, and fallback URL in each translated page’s HTML head.");
  }
  if (item === "robots meta" || /^x-robots-tag/i.test(item)) {
    return t("검색 노출이 필요한 페이지라면 최종 응답의 meta 및 HTTP 헤더에서 의도하지 않은 색인 제한을 제거하세요.", "If the page should appear in search, remove unintended indexing restrictions from the final response’s meta tags and HTTP headers.");
  }
  if (/robots\.txt/i.test(item) || (skill === "ai-crawlers" && item !== "/llms.txt" && item !== "/llms-full.txt")) {
    return t("최종 URL의 robots.txt 규칙과 크롤러별 지시를 확인해 의도한 접근·인용 정책과 일치시키세요.", "Check robots.txt and crawler-specific directives for the final URL against your intended access and citation policy.");
  }
  if (skill === "structured-data") {
    return t("표시된 JSON-LD 속성을 실제 페이지 내용에 맞게 수정한 뒤 반환된 HTML을 다시 검사하세요.", "Correct the indicated JSON-LD property to match the visible page, then audit the returned HTML again.");
  }
  return "";
}

function severityCounts(pages) {
  const totals = new Map([...priorities.keys()].map((level) => [level, 0]));
  for (const page of pages) {
    for (const { level } of page.results ?? []) {
      if (totals.has(level)) totals.set(level, totals.get(level) + 1);
    }
  }
  return totals;
}

function severityBadges(totals) {
  return `<ul class="severity" aria-label="${t("심각도별 진단 건수", "Checks by severity")}">${[...totals].map(([level, count]) =>
    `<li><span class="tag ${level.toLowerCase()}">${level} ${number(count)}</span>${help(level.toLowerCase(), level)}</li>`).join("")}</ul>`;
}

const interactions = `(() => {
  const controls = document.querySelector('#report-actions');
  const share = document.querySelector('#share-summary');
  const copy = document.querySelector('#copy-status');
  document.querySelector('#print-report').onclick = () => window.print();
  document.querySelector('#copy-overview').onclick = async () => {
    try {
      await navigator.clipboard.writeText(share.value);
      share.hidden = true;
      copy.textContent = copy.dataset.copied;
    } catch {
      share.hidden = false;
      share.focus();
      share.select();
      copy.textContent = copy.dataset.manual;
    }
  };
  controls.hidden = false;

  const list = document.querySelector('#audit-pages');
  if (list) {
    const pages = [...list.children];
    const severity = document.querySelector('#audit-severity');
    const category = document.querySelector('#audit-category');
    const order = document.querySelector('#audit-order');
    const noMatches = document.querySelector('#no-matches');
    const update = () => {
      const level = severity.value;
      const channel = category.value;
      for (const page of pages) {
        const findings = [...page.querySelectorAll('[data-level]')];
        for (const finding of findings) finding.hidden = (level && finding.dataset.level !== level) || (channel && finding.dataset.channel !== channel);
        page.hidden = !!(level || channel) && !findings.some(finding => !finding.hidden);
      }
      noMatches.hidden = pages.some(page => !page.hidden);
    };
    severity.onchange = category.onchange = () => {
      update();
      if (severity.value || category.value) {
        for (const page of pages) if (!page.hidden) page.open = true;
      }
    };
    order.onchange = () => {
      const sorted = [...pages];
      if (order.value === 'severity') {
        sorted.sort((a, b) => Number(b.dataset.error) - Number(a.dataset.error)
          || b.dataset.fails - a.dataset.fails || b.dataset.warnings - a.dataset.warnings);
      }
      list.append(...sorted);
    };
    document.querySelector('#audit-controls').hidden = false;
  }
  let closedForPrint;
  window.addEventListener('beforeprint', () => {
    closedForPrint ??= [...document.querySelectorAll('details:not([open])')];
    for (const details of closedForPrint) details.open = true;
  });
  window.addEventListener('afterprint', () => {
    for (const details of closedForPrint ?? []) details.open = false;
    closedForPrint = undefined;
  });
})();`;

// 위 스크립트의 SHA-256. 브라우저에서도 보고서를 만들 수 있게 값으로 둔다(시험이 스크립트와 대조한다).
const scriptHash = "cWNaGOQH9ZwfwbpSX5Kep70NNYFfxXGWfS9oS76rigc=";

function findingsList(results) {
  const ranked = [...results].sort((a, b) => (priorities.get(a.level) ?? 4) - (priorities.get(b.level) ?? 4));
  return `<ul class="findings">${ranked.map((entry) => {
    const tone = entry.level === "FAIL" ? " fail" : entry.level === "WARN" ? " warn" : "";
    const action = actionFor(entry);
    return `<li data-level="${html(entry.level)}" data-channel="${html(entry.channel)}"><span class="tag${tone}">${html(entry.level)}</span>
      <strong>${html(entry.item)}</strong> <span class="muted">${html(entry.channel)}</span>
      <p>${html(entry.detail)}</p>${action ? `<p class="action"><strong>${t("조치", "Action")}</strong> · ${action}</p>` : ""}${help(findingHelpKey(entry), entry.item)}${entry.skill ? `<small>${t("관련 스킬", "Related skill")} <code>${html(entry.skill)}</code></small>` : ""}</li>`;
  }).join("")}</ul>`;
}

function crawlerDetails(robots) {
  if (!robots?.crawlers?.length) return "";
  const purposes = {
    search: t("검색", "Search"), training: t("학습", "Training"), preview: t("공유 미리보기", "Sharing preview"),
    "user-request": t("사용자 요청", "User request"), grounding: t("답변 근거", "Grounding"),
  };
  const fetched = robots.fetch ? `<p>${html(describeRobotsFetch(robots, currentLocale()))} · ${t("검사 경로", "Inspected path")} <code>${html(robots.path)}</code></p>` : "";
  const list = (title, rows, note) => (rows?.length ? `<details><summary>${title}</summary>${fetched}${help("robots-txt")}${note ? `<p>${html(note)}</p>` : ""}
    <ul>${rows.map((row) => {
      const role = crawlerRoles.get(row.agent);
      return `<li><code>${html(row.agent)}</code> · ${html(purposes[row.purpose])} · ${html(describeRobotsDecision(row, currentLocale()))}${help(role ? `crawler-${role}` : "robots-txt", row.agent)}</li>`;
    }).join("")}</ul></details>` : "");
  return list(t("AI 크롤러의 robots.txt 규칙", "AI crawler rules in robots.txt"), robots.crawlers, robots.scopeNote) +
    list(t("검색·미리보기 크롤러의 robots.txt 규칙", "Search and preview crawler rules in robots.txt"), robots.otherCrawlers);
}

// 웹의 배너처럼 지시가 없는 상태만 빼고 알린다. 다만 미확인은 HTTP 오류 응답이나 잘린 본문이 원인일 때만 알려,
// 응답 헤더를 관측하지 않는 로컬 파일 점검에는 표시하지 않는다.
function flagged(indexing) {
  if (!indexing || indexing.verdict === "open") return false;
  if (indexing.verdict !== "unverified" || indexing.bodyComplete === false) return true;
  const status = indexing.httpStatus;
  return Number.isInteger(status) && (status < 200 || status >= 300);
}

// 차단 근거와 미확인 사유는 요약 맨 위에 둔다. 의도한 제외는 의도를 함께 설명한다.
function indexingAlerts(pages) {
  const alerts = pages.filter((page) => page.pageAccess || flagged(page.indexing));
  if (!alerts.length) return "";
  return alerts.map((page) => {
    if (page.pageAccess && (page.pageAccess.reason !== "page-http-error" || !page.indexing)) {
      return `<div class="index-alert"><p><strong>${html(describePageAccess(page.pageAccess, currentLocale()))}</strong></p><p>${html(page.target)}</p>${help("access")}</div>`;
    }
    const { title, note } = describeIndexing(page.indexing, currentLocale());
    const { verdict, crawlBlocked } = page.indexing;
    const calm = verdict === "unverified" || (verdict === "intended-exclusion" && !crawlBlocked);
    const tone = verdict === "unintended-block" ? " fail" : calm ? "" : " warn";
    return `<div class="index-alert${tone}"><p><strong>${html(title)}</strong></p><p>${html(page.target)}</p>
      ${page.indexing.blocks.length ? `<ul>${page.indexing.blocks.map((block) => `<li>${html(describeBlock(block, currentLocale()))}</li>`).join("")}${page.indexing.omitted ? `<li>… +${html(page.indexing.omitted)}</li>` : ""}</ul>` : ""}
      <p class="muted">${html(note)}</p>${help(page.pageAccess ? "access" : "noindex")}</div>`;
  }).join("");
}

function pageDetails(page) {
  const results = page.results ?? [];
  if (page.error) {
    return `<details class="audit-page" data-error="1" data-fails="0" data-warnings="0" open><summary>${html(page.target)} <small>· ${t("점검 오류", "Audit error")}</small></summary>
      <p class="notice">${html(page.error)}</p></details>`;
  }
  const fails = results.filter((r) => r.level === "FAIL").length;
  const warnings = results.filter((r) => r.level === "WARN").length;
  return `<details class="audit-page" data-error="0" data-fails="${fails}" data-warnings="${warnings}"><summary>${html(page.target)} <small>· ${currentLocale() === "en" ? `${number(fails)} failures · ${number(warnings)} warnings` : `실패 ${fails}건 · 경고 ${warnings}건`}</small></summary>
    ${page.pageAccess ? "" : actionView(page.actions, currentLocale())}
    ${crawlerDetails(page.robots)}
    ${results.length ? findingsList(results) : `<p>${t("수집된 진단 항목이 없습니다.", "No checks were collected.")}</p>`}</details>`;
}

function llmsSection(pages) {
  const files = pages.flatMap(page => page.llms ?? []);
  if (!files.length) return "";
  return `<section aria-labelledby="llms"><h3 id="llms">${t("llms.txt 진단", "llms.txt diagnostics")}</h3>
    ${files.map(file => `<details open><summary>${html(file.url)} · ${file.status == null ? t("응답 없음", "No response") : `HTTP ${html(file.status)}`}</summary>
      ${help(findingHelpKey({ item: file.path ?? (file.url?.endsWith("/llms-full.txt") ? "/llms-full.txt" : "/llms.txt") }), file.path ?? file.url)}
      <p>${html(file.contentType ?? t("Content-Type 없음", "No Content-Type"))}${file.bytes == null ? "" : ` · ${number(file.bytes)} B`}</p>
      <ul>${file.findings.map(finding => `<li>${html(finding.level)} · ${html(finding.detail)}</li>`).join("")}</ul>
      ${file.samples.length ? `<p>${t("내부 링크 표본", "Internal link sample")} (${number(file.samples.length)}/${number(file.internalLinkCount)})</p>
      <ul>${file.samples.map(sample => `<li>${sourceLink(sample.url)} · ${sample.status == null ? html(sample.error) : `HTTP ${html(sample.status)}`}</li>`).join("")}</ul>` : ""}
    </details>`).join("")}</section>`;
}

function crawlTree(topology) {
  const nodes = topology.slice(0, 100);
  const urls = new Set(nodes.map(node => node.url));
  const children = new Map();
  for (const node of nodes) {
    const parent = urls.has(node.parent) ? node.parent : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(node);
  }
  const rendered = new Set();
  const list = (rows, depth = 0) => `<ul class="crawl-tree">${rows.map(node => {
    if (rendered.has(node.url)) return "";
    rendered.add(node.url);
    const childrenOfNode = children.get(node.url) ?? [];
    const label = `<code>${html(node.url)}</code>${node.status == null ? "" : ` · HTTP ${html(node.status)}`}
      ${node.finalUrl && node.finalUrl !== node.url ? ` → <code>${html(node.finalUrl)}</code>` : ""}`;
    return childrenOfNode.length
      ? `<li><details${depth === 0 ? " open" : ""}><summary>${label}</summary>${list(childrenOfNode, depth + 1)}</details></li>`
      : `<li>${label}</li>`;
  }).join("")}</ul>`;
  return list(children.get(null) ?? []);
}

function crawlReadiness(rows) {
  const copy = CI_GATE_COPY[currentLocale()];
  return `<div class="scroll"><table class="readiness"><caption>${t("관측한 페이지별 AI 검색 준비 신호", "Observed AI search readiness by page")}</caption>
    <thead><tr><th scope="col">${t("페이지", "Page")}</th>${CI_RULES.map(rule => `<th scope="col">${html(copy.rules[rule])}${help(rule, copy.rules[rule])}</th>`).join("")}</tr></thead>
    <tbody>${rows.slice(0, 100).map(({ url, checks }) => `<tr><th scope="row">${html(url)}</th>${CI_RULES.map(rule => {
      const lookup = copy.status;
      const verdict = checks?.[rule];
      const status = Object.hasOwn(lookup, verdict?.status) ? verdict.status : "unverified";
      const values = Array.isArray(verdict?.values) ? verdict.values.map(html).join(", ") : "";
      return `<td class="status-${status}">${lookup[status]}${values ? `<small>${values}</small>` : ""}</td>`;
    }).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function crawlSection(report) {
  return `<section aria-labelledby="crawl"><h3 id="crawl">${t("내부 링크 크롤링", "Internal link crawl")}</h3>
      ${help("crawl-coverage", t("크롤 범위", "Crawl coverage"))}${help("crawl-links", t("깨진 링크와 리다이렉트", "Broken links and redirects"))}
      <ul>${crawlLines(report).map(line => `<li>${html(line)}</li>`).join("")}</ul>
      ${report.topology?.length ? `<h4>${t("처음 발견한 내부 링크 경로", "Internal link discovery tree")}</h4>
        <p class="note">${t("각 URL을 처음 발견한 페이지를 표시합니다.", "Each URL is grouped under the page where the crawler first found it.")}</p>${help("crawl-discovery")}${crawlTree(report.topology)}` : ""}
      ${report.readiness?.length ? `<p class="note">${t("준비 신호는 정상 HTML 응답에서 직접 관측한 URL에 대해 표시합니다.",
        "Readiness signals are shown for URLs whose successful HTML responses were observed.")}</p>${help("crawl-readiness")}${crawlReadiness(report.readiness)}` : ""}</section>`;
}

function siteSection(site) {
  const notices = site.warnings ?? [];
  const discoveryErrors = site.discoveryErrors ?? [];
  const categoryCounts = new Map();
  for (const { channel, level } of site.pages.flatMap(page => page.results ?? [])) {
    if (typeof channel !== "string" || !channel || !priorities.has(level)) continue;
    const totals = categoryCounts.get(channel) ?? { PASS: 0, WARN: 0, FAIL: 0, INFO: 0 };
    totals[level]++;
    categoryCounts.set(channel, totals);
  }
  const categories = [...categoryCounts.keys()].sort();
  const levels = ["PASS", "WARN", "FAIL", "INFO"];
  const categorySummary = categories.length ? `<div class="scroll"><table><caption>${t("범주별 진단 건수", "Checks by category")}</caption>
    <thead><tr><th scope="col">${t("범주", "Category")}</th>${levels.map(level => `<th scope="col">${level}</th>`).join("")}</tr></thead>
    <tbody>${categories.map(category => `<tr><th scope="row">${html(category)}</th>
      ${levels.map(level => `<td>${number(categoryCounts.get(category)[level])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : "";
  return `<section aria-labelledby="pages"><h2 id="pages">${t("페이지별 기술 진단", "Technical checks by page")}</h2>
    ${notices.length ? `<div class="notice"><strong>${t("점검 범위 안내", "Audit scope")}</strong><ul>${notices.map((s) => `<li>${html(s)}</li>`).join("")}</ul></div>` : ""}
    ${site.truncated ? `<p class="note">${t("수집 상한에 도달해 일부 대상만 점검했습니다.", "The collection limit was reached. Only some targets were audited.")}</p>` : ""}
    ${discoveryErrors.length ? `<details><summary>${currentLocale() === "en" ? `Sitemap collection errors: ${number(discoveryErrors.length)}` : `사이트맵 수집 오류 ${discoveryErrors.length}건`}</summary>${help("crawl-discovery")}
      <ul>${discoveryErrors.map((entry) => `<li>${html(entry.target)} · ${html(entry.error)}</li>`).join("")}</ul></details>` : ""}
    ${site.crawl ? crawlSection(site.crawl) : ""}
    ${llmsSection(site.pages)}
    ${categorySummary}
    ${site.pages.length ? `<div class="controls" id="audit-controls" hidden>
      <label>${t("심각도", "Severity")}<select id="audit-severity"><option value="">${t("모든 진단", "All checks")}</option>${[...priorities.keys()].map((level) => `<option>${level}</option>`).join("")}</select></label>
      <label>${t("범주", "Category")}<select id="audit-category"><option value="">${t("모든 범주", "All categories")}</option>${categories.map(channel => `<option>${html(channel)}</option>`).join("")}</select></label>
      <label>${t("페이지 정렬", "Page order")}<select id="audit-order"><option value="">${t("점검 순서", "Audit order")}</option><option value="severity">${t("심각도 순", "Highest severity")}</option></select></label>
    </div><p id="no-matches" role="status" hidden>${t("선택한 조건에 해당하는 진단이 없습니다.", "No checks match the selected filters.")}</p>
    <div id="audit-pages">${site.pages.map(pageDetails).join("")}</div>` : `<p>${t("이번 실행에서 점검한 페이지가 없습니다.", "No pages were audited in this run.")}</p>`}</section>`;
}

function countText(count, sample, rate) {
  if (!sample) return t("관측 답변 없음", "No observed answers");
  if (!Number.isFinite(rate)) return t("측정 안 됨", "Not measured");
  return `${number(count)} / ${number(sample)}${t("개 답변", " answers")}`;
}

function rateCell(rate, count, sample) {
  if (!Number.isFinite(rate) || !sample) return t("측정 안 됨", "Not measured");
  return `${rateText(rate)} (${number(count)}/${number(sample)})`;
}

function observationContext(record) {
  return [record.model, record.mode, record.locale, record.region, record.run && `#${record.run}`].filter(Boolean).map(html).join(" · ");
}

function failureList(failures) {
  if (!failures?.length) return "";
  const names = { failed: t("수집 실패", "Collection failed"), "no-answer": t("AI 답변 표시 안 됨", "No AI answer shown") };
  return `<h3>${t("답변을 얻지 못한 시도", "Attempts without an answer")} (${number(failures.length)})</h3>
    <p>${t("언급률·인용률의 표본에서 제외합니다. 답변을 받았지만 인용이 없는 경우와 다릅니다.", "Excluded from mention and citation samples. This differs from an answer that cited no sources.")}</p>
    <ul>${failures.map((row) => `<li>${html(names[row.status])} · ${html(row.engine)} · ${html(row.query)} · <time>${html(row.observedAt)}</time>${observationContext(row) ? ` · ${observationContext(row)}` : ""}${row.reason ? ` · ${html(row.reason)}` : ""}</li>`).join("")}</ul>`;
}

function probeEvidence(probe) {
  if (!probe) return "";
  const sentiments = {
    positive: t("긍정", "Positive"), neutral: t("중립", "Neutral"), negative: t("부정", "Negative"),
  };
  const order = probe.mentionOrder ?? [];
  const mismatches = probe.factMismatches ?? [];
  const missing = probe.missingFacts ?? [];
  return `<p>${t("감성 추정", "Estimated sentiment")} · ${html(sentiments[probe.sentiment] ?? t("미확인", "Unverified"))}</p>
    ${order.length ? `<p>${t("첫 언급 순서", "First mention order")}</p>
    <ol>${order.map(({ brand, position }) => `<li>${html(brand)} · ${html(position)}</li>`).join("")}</ol>` : ""}
    ${mismatches.length ? `<p>${t("기준 정보와 다른 것으로 표시된 값", "Possible mismatches with supplied facts")}</p>
    <ul>${mismatches.map(({ label, value, expected }) =>
      `<li>${html(label)} · ${html(value)} · ${t("예상 값", "Expected values")} ${html(expected.join(", "))}</li>`).join("")}</ul>` : ""}
    ${missing.length ? `<p>${t("답변에서 확인하지 못한 기준 항목", "Supplied facts not detected in this answer")}</p>
    <ul>${missing.map(({ label, expected }) =>
      `<li>${html(label)} · ${t("예상 값", "Expected values")} ${html(expected.join(", "))}</li>`).join("")}</ul>` : ""}`;
}

function probeSummary(probe) {
  if (!probe) return "";
  const domains = probe.citationDomains ?? [];
  return `<h3>${t("API 질의 표본", "API probe sample")}</h3>
    <p>${t("이 표본은 지정한 API와 설정에서 수집했습니다. 감성과 기준 정보 불일치는 검토할 답변을 골라내기 위한 자동 추정입니다.",
      "This sample was collected with the selected APIs and settings. Sentiment and fact mismatch flags are heuristic signals for review.")}</p>
    ${probe.byModel?.length ? `<table><caption>${t("모델별 브랜드 언급", "Brand mentions by model")}</caption>
    <thead><tr><th scope="col">${t("공급자 · 모델", "Provider · model")}</th><th scope="col">${t("답변 수", "Answers")}</th>
      <th scope="col">${t("언급률", "Mention rate")}</th></tr></thead>
    <tbody>${probe.byModel.map(({ engine, model, mode, sampleSize, mentions, mentionRate }) => `<tr>
      <th scope="row">${[engine, model, mode].filter(Boolean).map(html).join(" · ")}</th>
      <td>${number(sampleSize)}</td><td>${rateCell(mentionRate, mentions, sampleSize)}</td></tr>`).join("")}</tbody></table>` : ""}
    ${probe.brands?.length ? `<table><caption>${t("API 표본의 브랜드 언급 점유율", "Share of mentions in the API sample")}</caption>
    <thead><tr><th scope="col">${t("브랜드", "Brand")}</th><th scope="col">${t("언급률", "Mention rate")}</th><th scope="col">SoV</th></tr></thead>
    <tbody>${probe.brands.map(({ brand, own, mentions, mentionRate, shareOfVoice }) => `<tr>
      <th scope="row">${html(brand)}${own ? t(" (자사)", " (own)") : ""}</th>
      <td>${rateCell(mentionRate, mentions, probe.sampleSize)}</td>
      <td>${rateText(shareOfVoice)}${renderPercentBar(shareOfVoice)}</td></tr>`).join("")}</tbody></table>` : ""}
    ${probe.factCheck ? `<p>${t("사실 검토 표시", "Fact review flags")} ·
      ${t("불일치 후보", "Possible mismatches")} ${number(probe.factCheck.mismatches)} ·
      ${t("누락 후보", "Possible omissions")} ${number(probe.factCheck.omissions)}</p>` : ""}
    ${domains.length ? `<table><caption>${t("답변에 인용된 도메인", "Cited domains")}</caption>
    <thead><tr><th scope="col">${t("도메인", "Domain")}</th><th scope="col">${t("답변 수", "Answers")}</th></tr></thead>
    <tbody>${domains.map(({ domain, answers }) => `<tr><th scope="row">${html(domain)}</th><td>${number(answers)}</td></tr>`).join("")}</tbody></table>` : ""}`;
}

function observationRow(record) {
  const mentions = record.mentioned ? t("브랜드 언급 있음", "Brand mentioned") : t("브랜드 언급 없음", "Brand absent");
  const citation = record.cited == null ? t("소유 출처 인용 측정 안 됨", "Owned citations not measured") : record.cited ? t("소유 출처 인용 있음", "Owned source cited") : t("소유 출처 인용 없음", "No owned source cited");
  const context = observationContext(record);
  const matched = new Set(record.matchedSources ?? []);
  const sources = new Set([...(record.sources ?? []), ...matched]);
  return `<details><summary>${html(record.engine)} · ${html(record.query)}</summary>
    <p class="muted">${t("관측 시각", "Observed at")} <time>${html(record.observedAt)}</time>${context ? ` · ${context}` : ""}</p>
    <p>${mentions}${record.matchedTerms?.length ? ` (${record.matchedTerms.map(html).join(", ")})` : ""} · ${citation}</p>
    ${sources.size ? `<p>${t("답변의 인용 출처", "Sources cited in the answer")}</p><ul>${[...sources].map((s) => `<li>${sourceLink(s)}${matched.has(s) ? t(" · 소유 출처", " · Owned source") : ""}</li>`).join("")}</ul>` : `<p>${t("기록한 인용 출처가 없습니다.", "No citations were recorded.")}</p>`}
    ${record.evidenceUrl ? `<p>${t("답변 근거 링크", "Answer evidence")} · ${sourceLink(record.evidenceUrl)}</p>` : ""}
    ${probeEvidence(record.probe)}</details>`;
}

export function renderCitationGaps(competition) {
  if (!competition?.tracksCitationGaps) return `<p>${t("인용 격차를 측정할 소유 출처 설정이 없습니다.", "Citation gaps are unavailable without source ownership settings.")}</p>`;
  if (!competition.citationGaps.length) return `<p>${t("관측된 인용 격차가 없습니다.", "No citation gaps observed.")}</p>`;
  return `<ul>${competition.citationGaps.map(gap =>
    `<li><strong>${html(gap.query)}</strong> · ${html(gap.engine)} · <time>${html(gap.observedAt)}</time>
    ${[gap.model, gap.locale].filter(Boolean).map(value => " · " + html(value)).join("")}
    ${gap.evidenceUrl ? sourceLink(gap.evidenceUrl) : ""}
    <ul>${gap.competitors.map(rival => `<li>${html(rival.brand)} · ${rival.matchedSources.map(sourceLink).join(", ")}</li>`).join("")}</ul></li>`).join("")}</ul>`;
}

function intervalText(interval) {
  if (!interval) return "";
  const range = `${rateText(interval.lower)}–${rateText(interval.upper)}`;
  return `<small>${t("95% 신뢰구간", "95% CI")} ${range}</small>`;
}

function confidenceBadge(row) {
  const labels = { low: t("낮음", "Low"), medium: t("보통", "Medium"), high: t("높음", "High") };
  if (!Object.hasOwn(labels, row.sampleConfidence)) return "";
  return `<small><strong class="sample-confidence">${t("표본 신뢰도", "Sample confidence")} · ${labels[row.sampleConfidence]}</strong></small>`;
}

export function renderPercentBar(value) {
  if (!Number.isFinite(value) || value < 0 || value > 1) return "";
  return `<svg class="rate-bar" aria-hidden="true" viewBox="0 0 100 8" preserveAspectRatio="none">
    <rect width="100" height="8" fill="#e3e9e8"/><rect width="${value * 100}" height="8" fill="#15745b"/></svg>`;
}

function competitionSection(competition) {
  if (!competition) return "";
  const totalCitations = competition.brands.every(row => Number.isFinite(row.citationRate) &&
      Number.isSafeInteger(row.citations) && row.citations >= 0)
    ? competition.brands.reduce((sum, row) => sum + row.citations, 0) : 0;
  return `<section aria-labelledby="competition"><h2 id="competition">${t("경쟁사 가시성", "Competitive visibility")}</h2>
    ${help("ai-competition")}
    <p>${t("SoV는 설정한 전체 브랜드의 언급 건수 중 해당 브랜드의 비중입니다.", "SoV is each brand’s share of mentions across all configured brands.")}</p>
    <table><caption>${t("경쟁사 Share of Voice (SoV)", "Competitive Share of Voice (SoV)")}</caption>
    <thead><tr><th scope="col">${t("브랜드", "Brand")}</th><th scope="col">${t("언급률", "Mention rate")}</th><th scope="col">${t("인용률", "Citation rate")}</th><th scope="col">SoV</th>
      ${totalCitations ? `<th scope="col">${t("인용 점유율", "Citation share")}</th>` : ""}</tr></thead>
    <tbody>${competition.brands.map(row => `<tr><th scope="row">${html(row.brand)}${row.own ? t(" (자사)", " (own)") : ""}</th>
      <td>${rateCell(row.mentionRate, row.mentions, row.sampleSize)}${intervalText(row.mentionInterval)}</td><td>${rateCell(row.citationRate, row.citations, row.sampleSize)}${renderPercentBar(row.citationRate)}${intervalText(row.citationInterval)}</td>
      <td>${rateText(row.shareOfVoice)}${renderPercentBar(row.shareOfVoice)}</td>
      ${totalCitations ? `<td>${rateText(row.citations / totalCitations)}${renderPercentBar(row.citations / totalCitations)}</td>` : ""}</tr>`).join("")}</tbody></table>
    ${totalCitations ? `<p>${t("인용 점유율의 분모는 각 브랜드가 인용된 답변 수를 전체 브랜드에 대해 합한 값입니다. 한 답변이 여러 브랜드를 인용하면 각 브랜드에 집계합니다.",
      "Citation share divides each brand’s cited-answer count by the sum across configured brands. An answer citing several brands contributes to each of them.")}</p>` : ""}
    <h3>${t("인용 격차", "Citation Gap")}</h3>${renderCitationGaps(competition)}</section>`;
}

function observationSection(ai, probe = ai.probe) {
  if (!ai.sampleSize) {
    return `<section aria-labelledby="answers"><h2 id="answers">${t("AI 답변 관측", "AI answer observations")}</h2>${help("ai-observations")}<p>${t("기록한 답변이 없습니다. 관측한 질문·답변과 인용 URL을 추가하면 엔진별 결과를 볼 수 있습니다.", "No answers were recorded. Add observed questions, answers and citation URLs to see results by engine.")}</p>${probeSummary(probe)}${failureList(ai.failures)}</section>`;
  }
  return `<section aria-labelledby="answers"><h2 id="answers">${t("AI 답변 관측", "AI answer observations")}</h2>
    ${help("ai-observations")}
    <p>${currentLocale() === "en" ? `Brand mentions and owned-source citations are counted across ${number(ai.sampleSize)} supplied answers.` : `입력한 답변 ${html(ai.sampleSize)}개를 기준으로 브랜드 언급과 소유 출처 인용을 집계합니다.`}</p>
    ${ai.mentionInterval ? `<p>${confidenceBadge(ai)} ${t("Wilson 95% 신뢰구간은 독립 표본을 가정합니다. 표본 신뢰도는 답변 수로만 정합니다(30개 미만 낮음, 30–99개 보통, 100개 이상 높음). 질문 선택이나 반복 응답에 따른 편향은 반영하지 않습니다.", "Wilson 95% intervals assume independent samples. Sample confidence uses answer count alone (under 30 low, 30–99 medium, 100+ high). Prompt selection bias and repeated answers can affect coverage.")}</p>` : ""}
    ${ai.citationRate == null ? `<p class="notice">${t("인용을 집계할 도메인이나 계정 URL 경로가 지정되지 않았습니다.", "Specify domains or account URL prefixes to measure owned citations.")}</p>` : ""}
    <table><caption>${t("엔진별 관측 결과", "Observations by engine")}</caption><thead><tr><th scope="col">${t("엔진", "Engine")}</th><th scope="col">${t("답변 수", "Answers")}</th><th scope="col">${t("브랜드 언급률", "Brand mention rate")}</th><th scope="col">${t("소유 출처 인용률", "Owned-source citation rate")}</th></tr></thead><tbody>
    ${ai.byEngine.map((row) => `<tr><th scope="row">${html(row.engine)}</th><td>${number(row.sampleSize)}${confidenceBadge(row)}</td>
      <td>${rateCell(row.mentionRate, row.mentions, row.sampleSize)}${intervalText(row.mentionInterval)}</td>
      <td>${rateCell(row.citationRate, row.citations, row.sampleSize)}${intervalText(row.citationInterval)}</td></tr>`).join("")}</tbody></table>
    ${probeSummary(probe)}<h3>${t("질문별 근거", "Evidence by question")}</h3>${ai.records.map(observationRow).join("")}${failureList(ai.failures)}</section>`;
}

function searchSection(performance) {
  const heading = `<h2 id="search">${t("Google 검색 실적", "Google Search performance")}</h2>${help("search-performance")}`;
  if (!performance || !performance.rowCount) {
    const message = performance ? t("가져온 CSV에 집계할 행이 없습니다.", "The imported CSV has no rows.") : t("Search Console 실적 CSV를 추가하면 노출과 클릭을 확인할 수 있습니다.", "Add a Search Console performance CSV to see impressions and clicks.");
    return `<section aria-labelledby="search">${heading}<p>${message}</p></section>`;
  }

  const labels = { page: t("페이지", "Page"), query: t("검색어", "Query"), date: t("날짜", "Date") };
  const dimension = labels[performance.dimension] ?? t("항목", "Entry");
  const ordered = [...performance.rows].sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks);
  const top = ordered.slice(0, 10);
  return `<section aria-labelledby="search">${heading}
    <p>${currentLocale() === "en" ? `Totals cover ${number(performance.rowCount)} imported CSV rows grouped by ${html(dimension.toLowerCase())}.` : `가져온 CSV의 ${html(dimension)}별 ${html(performance.rowCount)}개 행을 합산했습니다.`}</p>
    <dl class="metrics">
      <div><dt>${t("노출", "Impressions")}</dt><dd>${number(performance.impressions)}${t("회", "")}</dd></div>
      <div><dt>${t("클릭", "Clicks")}</dt><dd>${number(performance.clicks)}${t("회", "")}</dd></div>
      <div><dt>${t("클릭률", "CTR")}</dt><dd>${rateText(performance.ctr)}</dd></div>
    </dl>${performance.scope ? scopeTable(t("조회 조건", "Query conditions"), performance.scope)
      : `<p class="note">${t("조회 조건(속성·보고서 종류·검색 유형·집계 단위·시간대·필터·완료된 기간)이 기록되지 않아 전후 비교에서 증감을 보류합니다.", "Query conditions (property, report type, search type, aggregation, time zone, filters and a completed period) are not recorded, so comparisons withhold changes.")}</p>`}
    ${rowsOutsidePeriod(performance) ? `<p class="notice">${currentLocale() === "en" ? `${number(rowsOutsidePeriod(performance))} date rows fall outside the declared period.` : `선언한 조회 기간 밖의 날짜가 ${number(rowsOutsidePeriod(performance))}행 있습니다.`}</p>` : ""}
    <table><caption>${currentLocale() === "en" ? `Top ${number(top.length)} entries by impressions` : `노출 순 ${html(dimension)} ${top.length}개`}</caption>
    <thead><tr><th scope="col">${html(dimension)}</th><th scope="col">${t("노출", "Impressions")}</th><th scope="col">${t("클릭", "Clicks")}</th></tr></thead>
    <tbody>${top.map((row) => `<tr><th scope="row">${html(row.label)}</th><td>${number(row.impressions)}</td><td>${number(row.clicks)}</td></tr>`).join("")}</tbody>
    </table></section>`;
}

function referralSection(referrals, ai) {
  if (!referrals) return "";
  const metrics = Object.keys(referrals.totals);
  const metricHeaders = metrics.map(key => `<th scope="col">${referralMetric(key)}</th>`).join("");
  const cells = row => metrics.map(key => `<td>${number(row[key])}</td>`).join("");
  const engineLabel = t("AI 엔진", "AI engine");
  const citations = t("소유 출처를 인용한 관측 답변", "Observed answers citing owned sources");
  const observed = new Map(ai.byEngine.map(row => [row.engine.normalize("NFKC").toLowerCase(), row]));
  const engineRows = referrals.byEngine.map(row => {
    const observation = observed.get(row.engine.toLowerCase());
    const citation = observation ? rateCell(observation.citationRate, observation.citations, observation.sampleSize) : "—";
    return `<tr><th scope="row">${html(row.engine)}</th><td>${citation}</td>${cells(row)}</tr>`;
  }).join("");
  const pageRows = referrals.byEngine.flatMap(row => row.landingPages.map(page =>
    `<tr><th scope="row">${html(page.page)}</th><td>${html(row.engine)}</td>${cells(page)}</tr>`)).join("");
  const isLog = metrics.includes("requests");
  const landingLabel = isLog ? t("유입 요청 경로", "Referral request paths") : t("랜딩 페이지", "Landing pages");
  return `<section aria-labelledby="referrals"><h2 id="referrals">${t("AI 답변 인용과 실제 유입", "AI answer citations and referral traffic")}</h2>
    ${help("ai-referrals")}
    <p>${t("같은 이름의 엔진별로 관측한 인용과 유입을 나란히 표시합니다. 개별 답변과 방문의 인과관계는 확인할 수 없습니다.",
      "Observed citations and traffic are shown together for matching engine names. These data cannot attribute individual visits to specific answers.")}</p>
    ${isLog ? `<p>${t("로그는 유입 요청 건수를 집계합니다. 세션과 페이지뷰는 측정할 수 없습니다.",
      "Log counts represent referral requests. Session and pageview counts are unavailable.")}</p>` : ""}
    <table><thead><tr><th scope="col">${engineLabel}</th><th scope="col">${citations}</th>${metricHeaders}</tr></thead>
    <tbody>${engineRows}</tbody><tfoot><tr><th scope="row">${t("AI 유입 합계", "Total AI referrals")}</th><td>—</td>${cells(referrals.totals)}</tr></tfoot></table>
    ${pageRows ? `<table><caption>${landingLabel}</caption><thead><tr><th scope="col">${landingLabel}</th><th scope="col">${engineLabel}</th>${metricHeaders}</tr></thead><tbody>${pageRows}</tbody></table>` :
      `<p>${t("표시할 유입 경로가 없습니다.", "No referral paths to display.")}</p>`}
  </section>`;
}

export function renderReport(report) {
  return withLocale(report.locale ?? "ko", () => renderLocalizedReport(report));
}

function isAccessFinding({ item }, robotsDenied) {
  return ["HTTP status", "HTTP 상태", "Redirect", "리다이렉트", "Temporary redirect", "임시 리다이렉트(302/307)",
    "/llms.txt", "/llms-full.txt"].includes(item) || (!robotsDenied && /^robots\.txt(?:$| )/.test(item));
}

function renderableSavedReport(report, lang) {
  // Older reports judged the error response as page content. Only change the HTML view.
  const unavailable = new Map();
  const pages = report.site.pages.map(page => {
    const status = page.status ?? page.indexing?.httpStatus;
    const pageAccess = !page.pageAccess && Number.isInteger(status) && pageAccessIssue({ httpStatus: status });
    if (!pageAccess) return page;
    const { robots } = page;
    const robotsStatus = robots?.fetch?.status;
    const robotsDenied = robotsStatus === 401 || robotsStatus === 403;
    unavailable.set(page.target, robotsDenied);
    if (page.finalUrl) unavailable.set(page.finalUrl, robotsDenied);
    const results = page.results.filter(finding => isAccessFinding(finding, robotsDenied));
    const view = {
      ...page, pageAccess, results,
      indexing: indexingStatus({ rules: [], intent: page.indexing?.intent, headersObserved: false, httpStatus: status }),
    };
    if (robotsDenied) {
      const source = readRobots({ url: robots.fetch.url, status: robotsStatus, pageAccess });
      const rules = rows => rows?.map(row => ({ ...row, ...evaluateRobots(source, row.agent, robots.path) }));
      view.robots = { ...robots, fetch: source.fetch, sitemaps: source.sitemaps, crawlers: rules(robots.crawlers), otherCrawlers: rules(robots.otherCrawlers) };
      results.push({ item: "robots.txt", level: "WARN", channel: t("공통", "General"), detail: describeRobotsFetch(source, lang) });
    }
    return view;
  });
  if (!unavailable.size) return report;
  const { site, ciGate } = report;
  const findings = ciGate?.findings?.filter(finding =>
    !unavailable.has(finding.target) || isAccessFinding(finding, unavailable.get(finding.target)));
  return { ...report, site: { ...site, pages }, ...(findings && { ciGate: { ...ciGate, findings } }) };
}

export function renderSavedReport(report, lang = report?.locale ?? "ko") {
  const invalid = () => new Error(t("유효한 v1 검색 가시성 report.json이 필요합니다.", "Expected a valid v1 Search Visibility report.json."));
  return withLocale(lang, () => {
    if (report?.schemaVersion !== 1 || typeof report.generatedAt !== "string" || !Array.isArray(report.site?.pages) ||
        !report.site.pages.every(page => typeof page?.target === "string" && Array.isArray(page.results)) ||
        !Number.isSafeInteger(report.ai?.sampleSize) || report.ai.sampleSize < 0 || !Array.isArray(report.ai.byEngine)) throw invalid();
    const crawl = report.site.crawl;
    if (crawl && (!["visited", "blocked", "brokenLinks", "redirectChains", "orphanPages", "errors"].every(key => Array.isArray(crawl[key])) ||
        !Array.isArray(crawl.sitemap?.warnings) || typeof crawl.orphanCheckComplete !== "boolean" ||
        ["topology", "readiness"].some(key => crawl[key] !== undefined && !Array.isArray(crawl[key])))) throw invalid();
    try {
      return renderReport({ ...renderableSavedReport(report, lang), locale: lang });
    } catch {
      throw invalid();
    }
  });
}
function ciGateSection(gate) {
  if (!gate) return "";
  const copy = CI_GATE_COPY[currentLocale()];
  return `<section aria-labelledby="ci-gate"><h2 id="ci-gate">${copy.title}</h2>
    ${help("ci-gate")}
    <p><strong>${html(copy.status[gate.status])}</strong>${gate.reason ? ` · <code>${html(gate.reason)}</code>` : ""}</p>
    ${gate.scoreStatus ? `<p>${t("CI 규칙 점수", "CI rule score")} · ${Number.isFinite(gate.score?.value) ? number(gate.score.value) : t("미확인", "Unverified")} /
      ${t("기준", "Minimum")} ${html(gate.minScore)} · ${html(copy.status[gate.scoreStatus])}</p>${help("ci-score")}` : ""}
    ${gate.severity ? `<p>${t("실패 처리 기준", "Failing severity")} · ${gate.severity === "warning" ? "WARN" : "FAIL"}</p>${help("ci-severity")}` : ""}
    ${gate.findings?.length ? `<ul>${gate.findings.map(finding => `<li><span class="tag ${finding.level === "WARN" ? "warn" : "fail"}">${finding.level === "WARN" ? "WARN" : "FAIL"}</span>
      ${html(finding.target)} · ${html(finding.item)} · ${html(finding.detail)}${help(findingHelpKey(finding), finding.item)}</li>`).join("")}</ul>` : ""}
    ${gate.rules.length ? `<p>${gate.rules.map(rule => `<code>${html(rule)}</code>`).join(", ")}</p>` : ""}
    ${gate.status === "unverified" ? `<p>${copy.unverified}</p>` : ""}
    ${gate.checks.length ? `<ul>${gate.checks.map(({ rule, target, status, reason, values }) =>
      `<li><code>${html(rule)}</code> · ${html(target)} · ${html(copy.status[status])} · <code>${html(reason)}</code>${values.length ? ` · ${html(values.join(", "))}` : ""}${help(rule, copy.rules[rule] ?? rule)}</li>`).join("")}</ul>` : ""}
    </section>`;
}

function geoAssetsSection(result) {
  if (!result) return "";
  const limit = 24000;
  return `<section aria-labelledby="geo-assets"><h2 id="geo-assets">${t("검색 가시성 파일 초안", "Search visibility file drafts")}</h2>
    ${help("draft-assets")}
    <p>${t("적용 전에 초안과 기존 정책을 확인하세요.", "Review the drafts and your existing policies before applying changes.")}</p>
    ${result.assets.map(({ path, content, url }) => `<details><summary><code>${html(path)}</code></summary>
      ${url ? `<p>${sourceLink(url)}</p>` : ""}<pre>${html(String(content ?? "").slice(0, limit))}</pre>
      ${typeof content === "string" && content.length > limit ? `<p>${t("미리보기 일부만 표시했습니다. JSON 보고서에 전체 내용이 있습니다.", "This preview is truncated. The JSON report has the complete draft.")}</p>` : ""}
      </details>`).join("")}
    ${result.warnings?.length ? `<ul>${result.warnings.map(({ code, target, url }) => `<li><code>${html(code)}</code>${target ? " · " + html(target) : ""}${url ? " · " + sourceLink(url) : ""}</li>`).join("")}</ul>` : ""}
    </section>`;
}

function renderingSection(rows) {
  if (!rows.length) return "";
  const fields = {
    title: t("제목", "Title"), description: t("메타 설명", "Meta description"),
    "json-ld": "JSON-LD", body: t("본문", "Body text"),
  };
  const messages = {
    "client-only": t("렌더링 후에만 관측", "Observed only after rendering"),
    "removed-on-render": t("렌더링 후 사라짐", "Missing after rendering"),
    "changed-on-render": t("렌더링 후 값이 바뀜", "Value changed after rendering"),
    "client-types-added": t("렌더링 후 유형이 추가됨", "Types added after rendering"),
    "client-content-growth": t("렌더링 후 본문이 크게 늘어남", "Substantially more body text after rendering"),
    "static-evidence-unavailable": t("서버 HTML 근거가 없습니다.", "Server HTML evidence is unavailable."),
    "rendered-evidence-unavailable": t("렌더링 근거가 없습니다.", "Rendered evidence is unavailable."),
    "incomplete-html": t("일부 HTML만 관측했습니다.", "Some HTML was unavailable."),
  };
  const jsonLd = evidence => `${number(evidence.jsonLdBlocks)}${evidence.jsonLdTypes.length ? " · " + html(evidence.jsonLdTypes.join(", ")) : ""}`;
  const side = (evidence, field) => {
    if (!evidence) return "—";
    if (field === "body") return number(evidence.bodyChars);
    if (field === "json-ld") return jsonLd(evidence);
    return html(evidence[field] ?? "—");
  };
  return `<h3>${t("서버 HTML과 렌더링 결과 비교", "Server HTML and rendered DOM comparison")}</h3>
    ${help("rendering-evidence")}
    <p>${t("제공한 렌더링 캡처를 비교합니다. 본문 길이는 앞에서 관측한 최대 6,000자입니다.",
      "Comparisons use supplied rendering captures. Body text lengths cover up to the first 6,000 observed characters.")}</p>
    ${rows.map(row => `<details open><summary>${sourceLink(row.url)}</summary>
      ${row.status !== "compared" ? `<p class="note">${html(messages[row.reason] ?? row.reason)}</p>` :
      `<table><thead><tr><th scope="col">${t("항목", "Signal")}</th><th scope="col">SSR</th><th scope="col">CSR</th></tr></thead>
      <tbody>${Object.entries(fields).map(([field, label]) => `<tr><th scope="row">${label}</th><td>${side(row.before, field)}</td><td>${side(row.after, field)}</td></tr>`).join("")}</tbody></table>
      ${row.findings.length ? `<ul>${row.findings.map(({ field, code, types }) => `<li><span class="tag warn">WARN</span>
        ${html(fields[field] ?? field)} · ${html(messages[code] ?? code)}${types?.length ? " · " + html(types.join(", ")) : ""}</li>`).join("")}</ul>` :
        `<p>${t("비교한 신호에서 차이를 찾지 못했습니다.", "No changes were detected in the compared signals.")}</p>`}`}
      </details>`).join("")}`;
}

function externalSignalsSection(signals) {
  if (!signals) return "";
  const shown = value => Number.isSafeInteger(value) && value >= 0 ? number(value) : "—";
  const dataTable = (rows, ranking) => rows.length ? `<div class="scroll"><table>
    <thead><tr><th scope="col">${t("페이지", "Page")}</th><th scope="col">${t("CI 규칙 점수", "CI rule score")}</th>
      <th scope="col">${t("노출수", "Impressions")}</th><th scope="col">${t("클릭수", "Clicks")}</th>
      <th scope="col">${t("전체 세션", "Total sessions")}</th><th scope="col">${t("AI 유입 세션", "AI referral sessions")}</th>
      ${ranking ? `<th scope="col">${t("상대 우선순위", "Relative priority")}</th>` : ""}</tr></thead>
    <tbody>${rows.map(({ url, score, search, traffic, priority }) => `<tr><th scope="row">${sourceLink(url)}</th><td>${shown(score)}</td>
      <td>${shown(search?.impressions)}</td><td>${shown(search?.clicks)}</td>
      <td>${shown(traffic?.sessions)}</td><td>${shown(traffic?.aiSessions)}
        ${traffic?.observedAiSessions === undefined ? "" : `<small>${t("부분 관측", "Partial observation")} · ${shown(traffic.observedAiSessions)}</small>`}</td>
      ${ranking ? `<td>${rateText(priority)}${renderPercentBar(priority)}</td>` : ""}</tr>`).join("")}</tbody></table></div>` : "";
  const { search, traffic } = signals.coverage ?? {};
  return `<section aria-labelledby="external-signals"><h2 id="external-signals">${t("외부 신호와 우선 개선 페이지", "External signals and priority pages")}</h2>
    ${help("external-signals")}
    ${search ? `<p>Search Console · ${t("점검 URL과 일치한 행", "Rows matched to audited URLs")} ${shown(search.matched)} / ${shown(search.rows)}
      ${search.queryOnly ? `· ${t("페이지 없는 검색어 행", "Query rows without a page")} ${shown(search.queryOnly)}` : ""}</p>` : ""}
    ${traffic ? `<p>GA4 · ${t("점검 URL과 일치한 행", "Rows matched to audited URLs")} ${shown(traffic.matched)} / ${shown(traffic.rows)}</p>` : ""}
    ${signals.priorities.length ? `<p>${t("CI 규칙 점수가 낮고 노출 또는 AI 유입이 많은 페이지를 최대 10개 표시합니다. 우선순위는 점수 부족분과 가장 큰 상대 트래픽 신호를 곱해 계산합니다.",
      "Up to ten pages with lower CI rule scores and observed impressions or AI visits are shown. Priority multiplies the score gap by the stronger relative traffic signal.")}</p>${dataTable(signals.priorities, true)}` :
      `<p>${t("점수와 트래픽 근거가 함께 있는 우선 개선 페이지가 없습니다.", "No priority page has both a lower observed score and matching traffic evidence.")}</p>`}
    ${signals.rows.length ? `<details><summary>${t("URL별 병합 데이터", "Merged data by URL")}</summary>${dataTable(signals.rows, false)}</details>` : ""}
    ${renderingSection(signals.rendering)}</section>`;
}

function renderLocalizedReport(report) {
  const { brand, generatedAt, site, ai, searchPerformance, aiReferrals, sample = false } = report;
  const score = site.score;
  const scoreText = Number.isFinite(score?.value) ? number(score.value) + " / 100" : t("미확인", "Unverified");
  const failedPages = site.pages.filter((p) => p.error).length;
  const unavailablePages = site.pages.filter((p) => !p.error && p.pageAccess).length;
  const branding = report.branding ? sanitizeBranding(report.branding) : null;
  // 화이트라벨이면 제목에서 제품명을 빼고 브랜드를 앞세운다. 제품 표기는 바닥글에 작게 남긴다.
  const title = html(branding?.brandName ? t("검색·AI 가시성 보고서", "SEO & AI Visibility Report") : t("검색 가시성 보고서", "Search Visibility Report"));
  const brandTitle = brand ? `${html(brand)}${t(" ", " · ")}${title}` : title;
  const unavailable = unavailablePages ? t(` · 본문 미확인 ${number(unavailablePages)}개`, ` · ${number(unavailablePages)} with unavailable page content`) : "";
  const audited = t(`대상 ${number(site.pages.length)}개 · 점검 오류 ${number(failedPages)}개`, `${number(site.pages.length)} targets · ${number(failedPages)} audit errors`) + unavailable;
  const counts = severityCounts(site.pages);
  const summary = [
    brandTitle,
    html(generatedAt),
    audited,
    [...counts].map(([level, count]) => `${level} ${number(count)}`).join(" · "),
    `${t("브랜드 언급률", "Brand mention rate")} · ${rateText(ai.mentionRate)} (${countText(ai.mentions, ai.sampleSize, ai.mentionRate)})`,
    `${t("소유 출처 인용률", "Owned-source citation rate")} · ${rateText(ai.citationRate)} (${countText(ai.citations, ai.sampleSize, ai.citationRate)})`,
  ];
  if (score) summary.push(`${t("CI 규칙 점수", "CI rule score")} · ${scoreText}`);
  if (sample === true) summary.push(t("합성 예시 데이터", "Synthetic sample data"));
  const productLabel = branding?.brandName ? html(branding.brandName) : "Search Visibility";
  // 액센트 배경 위 글자색은 명암비로 고르고, 인쇄할 때는 흰 배경과 액센트 윗선으로 바꾼다(print CSS).
  const palette = branding?.accentColor ? brandPalette(branding.accentColor) : null;
  const headerAttrs = palette ? ` class="branded" style="--brand-accent:${html(palette.accent)};--brand-ink:${html(palette.onAccent)};--brand-rule:${html(palette.rule)}"` : "";
  const logoHtml = branding?.brandLogo ? `<img src="${html(branding.brandLogo)}" alt="${productLabel}" referrerpolicy="no-referrer" style="height:28px;max-width:160px;object-fit:contain;margin-bottom:.4rem;display:block">` : "";
  // 로고가 있을 때만 그 출처 하나에서 이미지를 받는다. 호스트 문자는 sanitizeBranding이 CSP 문법으로 제한하고,
  // meta content 속성이 깨지지 않게 한 번 더 이스케이프한다.
  const imgCsp = branding?.brandLogo ? ` img-src ${html(new URL(branding.brandLogo).origin)};` : "";
  const powered = branding?.brandName ? `<p class="powered">${t("Search Visibility(MIT)로 생성", "Powered by Search Visibility (MIT)")}</p>` : "";
  return `${REPORT_PREAMBLE}
<html lang="${currentLocale()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';${imgCsp} style-src 'unsafe-inline'; script-src 'sha256-${scriptHash}'; base-uri 'none'; form-action 'none'">
<title>${brandTitle} · ${productLabel}</title><style>${styles}</style></head>
<body><header${headerAttrs}><div class="sheet">${logoHtml}<div class="product" lang="en">${productLabel}</div><h1>${brandTitle}</h1>
${sample === true ? `<p class="sample">${t("이 보고서는 합성 예시 데이터로 생성했습니다.", "This report uses synthetic sample data.")}</p>` : ""}
<p>${t("생성 시각", "Generated at")} <time>${html(generatedAt)}</time></p></div></header>
<main class="sheet"><nav aria-label="${t("보고서 섹션", "Report sections")}"><a href="#pages">${t("페이지 진단", "Page audit")}</a><a href="#search">${t("Google 검색 실적", "Google Search performance")}</a><a href="#answers">${t("AI 답변 관측", "AI answer observations")}</a>${sourceLinks(report)}${aiReferrals ? `<a href="#referrals">${t("AI 유입", "AI referrals")}</a>` : ""}${report.externalSignals ? `<a href="#external-signals">${t("외부 신호", "External signals")}</a>` : ""}${report.geoAssets ? `<a href="#geo-assets">${t("파일 초안", "File drafts")}</a>` : ""}${report.botLogs ? `<a href="#bot-logs">${t("크롤러 로그", "Crawler logs")}</a>` : ""}</nav>
${actionView(topActions(site.pages), currentLocale())}
<section aria-labelledby="overview"><h2 id="overview">${t("점검 요약", "Overview")}</h2>${indexingAlerts(site.pages)}<dl class="metrics">
  <div><dt>${t("페이지 점검 완료", "Pages audited")}</dt><dd>${number(site.pages.length - failedPages - unavailablePages)}${t("개", "")}<small>${audited}</small></dd></div>
  ${score ? `<div><dt>${t("CI 규칙 점수", "CI rule score")}</dt><dd>${scoreText}<small>
    ${t("관측", "Observed")} ${number(score.observed)} · ${t("미확인", "Unverified")} ${number(score.unavailable)}</small>
    ${Number.isFinite(score.value) ? renderPercentBar(score.value / 100) : ""}${help("ci-score")}</dd></div>` : ""}
  <div><dt>${t("브랜드 언급률", "Brand mention rate")}</dt><dd>${rateText(ai.mentionRate)}<small>${countText(ai.mentions, ai.sampleSize, ai.mentionRate)}</small>${intervalText(ai.mentionInterval)}</dd></div>
  <div><dt>${t("소유 출처 인용률", "Owned-source citation rate")}</dt><dd>${rateText(ai.citationRate)}<small>${countText(ai.citations, ai.sampleSize, ai.citationRate)}</small>${intervalText(ai.citationInterval)}</dd></div>
</dl>${severityBadges(counts)}
<div class="controls" id="report-actions" hidden><button type="button" id="copy-overview">${t("요약 복사", "Copy overview")}</button><button type="button" id="print-report">${t("인쇄 / PDF 저장", "Print / save PDF")}</button></div>
<textarea id="share-summary" aria-label="${t("공유할 점검 요약", "Shareable overview")}" rows="8" readonly hidden>${summary.join("\n")}</textarea>
<p id="copy-status" role="status" data-copied="${t("요약을 복사했습니다.", "Overview copied.")}" data-manual="${t("선택된 요약을 복사하세요.", "Copy the selected overview.")}"></p>
</section>${ciGateSection(report.ciGate)}${siteSection(site)}${externalSignalsSection(report.externalSignals)}${geoAssetsSection(report.geoAssets)}${report.botLogs ? `<div id="bot-logs">${renderCrawlerLogSections(report.botLogs)}</div>` : ""}${searchSection(searchPerformance)}${aiPerformanceSection(report.aiPerformance, searchPerformance, ai)}${naverSection(report.naverSearchAdvisor)}${inspectionSection(report.urlInspection)}${observationSection(ai, report.probe)}${competitionSection(ai.competition)}${referralSection(aiReferrals, ai)}${powered}</main><script>${interactions}</script></body></html>\n`;
}

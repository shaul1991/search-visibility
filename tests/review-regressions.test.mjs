// 판정이 "정상·개선·일치"처럼 잘못 보이던 입력의 회귀 시험.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGoogleAiPerformance } from "../skills/seo-orchestrator/scripts/ai-performance.mjs";
import { checkCanonical, parseHtml } from "../skills/seo-orchestrator/scripts/html.mjs";
import { parseLinkHeader } from "../skills/seo-orchestrator/scripts/link-header.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { parseNaverAdvisor } from "../skills/seo-orchestrator/scripts/naver-advisor.mjs";
import { CRAWLERS } from "../skills/seo-orchestrator/scripts/robots.mjs";
import { parseScope } from "../skills/seo-orchestrator/scripts/scope.mjs";
import { parseSearchPerformance } from "../skills/seo-orchestrator/scripts/search-performance.mjs";
import { checkJsonLd } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { auditSite } from "../skills/seo-orchestrator/scripts/site-audit.mjs";
import { analyzeJsonLd } from "../skills/seo-orchestrator/scripts/structured-data.mjs";
import { analyzeUrlInspections, parseUrlInspections } from "../skills/seo-orchestrator/scripts/url-inspection.mjs";
import { compareReports, renderComparison } from "../skills/seo-orchestrator/scripts/visibility-comparison.mjs";
import { renderReport } from "../skills/seo-orchestrator/scripts/visibility-report.mjs";
import { evaluatePageSnapshot } from "../extension/evaluator.mjs";
import { runWebAudit } from "../web/audit.mjs";
import { startHttpFixture } from "./loopback.mjs";

const ai = { sampleSize: 0, mentions: 0, citations: 0, mentionRate: null, citationRate: null, byEngine: [], records: [] };
const report = (extra = {}) => ({ schemaVersion: 1, generatedAt: "2026-12-01T00:00:00Z", site: { pages: [], discoveryErrors: [], truncated: false }, searchPerformance: null, ai, ...extra });
const scope = {
  property: "sc-domain:example.org", reportType: "search-results", searchType: "web", aggregation: "property",
  timeZone: "America/Los_Angeles", filters: {}, period: { start: "2026-11-02", end: "2026-11-08", complete: true },
};
const search = (overrides) => {
  const result = parseSearchPerformance("Pages,Clicks,Impressions\n/a,1,100");
  result.scope = parseScope({ ...scope, ...overrides }, "searchConsole");
  return result;
};

test("a query or page filter whose value is 'all' or '전체' stays a filter", () => {
  for (const filters of [{ query: "전체" }, { query: "all" }, { page: "all" }]) {
    const result = compareReports(report({ searchPerformance: search({ filters }) }), report({ searchPerformance: search({}) })).searchPerformance;
    assert.equal(result.status, "different", JSON.stringify(filters));
    assert.equal(result.impressions.delta, null);
  }
  const next = { start: "2026-11-09", end: "2026-11-15", complete: true };
  for (const filters of [{ device: "All" }, { country: "전체" }]) {
    assert.equal(compareReports(report({ searchPerformance: search({ filters }) }), report({ searchPerformance: search({ period: next }) })).searchPerformance.status, "comparable");
  }
});

const sitePage = ({ state = "read", intent = "index", status = 200, fails = 2 } = {}) => ({
  target: "https://example.org/", finalUrl: "https://example.org/", status, robots: { fetch: { state } }, indexing: { intent },
  results: Array.from({ length: fails }, () => ({ level: "FAIL" })),
});
const site = (page, ruleset = 4) => report({ site: { ...(ruleset && { ruleset }), pages: [page], discoveryErrors: [], truncated: false } });

test("site finding changes are withheld when observation, intent or rules differ", () => {
  const same = compareReports(site(sitePage({ fails: 3 })), site(sitePage())).site;
  assert.deepEqual([same.comparable, same.fail.delta, same.reasons], [true, -1, []]);
  const cases = [
    ["robots unread", site(sitePage({ fails: 3 })), site(sitePage({ state: "rate-limited" })), "robots-unread"],
    ["server error", site(sitePage({ fails: 3 })), site(sitePage({ status: 503 })), "page-unavailable"],
    ["intent", site(sitePage({ fails: 3 })), site(sitePage({ intent: "exclude" })), "intent-differs"],
    ["legacy report without ruleset", site(sitePage({ fails: 3 }), null), site(sitePage()), "ruleset-differs"],
    ["old and new rules", site(sitePage({ fails: 3 }), 3), site(sitePage()), "ruleset-differs"],
  ];
  for (const [name, before, after, code] of cases) {
    const result = compareReports(before, after);
    assert.deepEqual([result.site.comparable, result.site.fail.delta, result.site.warn.delta], [false, null, null], name);
    assert.ok(result.site.reasons.some((reason) => reason.code === code), `${name}: ${JSON.stringify(result.site.reasons)}`);
    assert.ok(withLocale("ko", () => renderComparison(result)).includes(result.site.reasons[0].message), name);
  }
  // 규칙 표시가 없는 이전 보고서끼리는 기존 비교를 유지한다.
  assert.equal(compareReports(site(sitePage({ fails: 3 }), null), site(sitePage(), null)).site.fail.delta, -1);
});

test("audits record the ruleset used for site comparisons", async () => {
  const result = await auditSite({ targets: ["good.html"], baseDir: new URL("./fixtures/", import.meta.url).pathname });
  assert.equal(result.ruleset, 4);
});

test("two Naver records for the same period are ordered by update date and not treated as two periods", () => {
  const entry = (updatedAt, count) => ({ report: "수집 현황", aggregation: "사이트", updatedAt, period: { start: "2026-11-02", end: "2026-11-08", complete: true }, errors: [{ type: "로봇 비허용", count }] });
  const result = parseNaverAdvisor({ site: "s", crawl: [entry("2026-11-20", 10), entry("2026-11-10", 2)] });
  const [trend] = result.trends;
  assert.deepEqual([trend.latest.updatedAt, trend.previous.updatedAt, trend.status], ["2026-11-20", "2026-11-10", "different"]);
  assert.deepEqual(trend.errors.map((error) => [error.before, error.after, error.delta]), [[2, 10, null]]);
  assert.ok(trend.reasons.some((reason) => reason.code === "same-period"));
});

const deep = (depth, inner = "") => "[".repeat(depth) + inner + "]".repeat(depth);

test("deeply nested JSON-LD is judged per block without stopping the audit", async () => {
  const blocks = [deep(60000), `{"@type":"Event","name":${deep(60000)},"startDate":${deep(60000)},"location":{"name":${deep(60000)}}}`, `{"@graph":${deep(60000, '{"@type":"WebSite","name":"x","url":"https://example.org/"}')}}`];
  const analysis = analyzeJsonLd(blocks);
  assert.deepEqual([analysis.blocks[0].state, analysis.blocks[2].state], ["no-type", "checked"]);
  assert.ok(JSON.stringify(analysis).length > 0);
  assert.doesNotThrow(() => checkJsonLd(blocks, () => {}));
  const html = blocks.map((block) => `<script type="application/ld+json">${block}</script>`).join("");
  const web = await runWebAudit("https://demo.example/", { fetchImpl: async (url) => (url === "https://demo.example/" ? new Response(html, { headers: { "content-type": "text/html" } }) : new Response("", { status: 404 })) });
  assert.ok(JSON.stringify(web).length > 0);
});

test("empty or non-string @type is no type, and impossible calendar dates fail", () => {
  const { blocks } = analyzeJsonLd(['{"@type":[]}', '{"@type":123}', '{"@type":["",null]}']);
  assert.deepEqual(blocks.map((block) => block.state), ["no-type", "no-type", "no-type"]);
  for (const startDate of ["2026-13-45", "2026-02-30", "2026-11-20T25:00:00+09:00"]) {
    const [block] = analyzeJsonLd([JSON.stringify({ "@type": "Event", name: "n", startDate, location: { name: "v", address: "a" } })]).blocks;
    assert.equal(block.level, "FAIL", startDate);
  }
});

const webAudit = (headers, intent) => runWebAudit("https://demo.example/", { lang: "en", intent, fetchImpl: async (url) => (url === "https://demo.example/"
  ? new Response("<title>Demo</title>", { headers: [["content-type", "text/html"], ...headers.map((value) => ["x-robots-tag", value])] })
  : new Response("", { status: 404 })) });

test("merged X-Robots-Tag lines never narrow an unprefixed noindex to one bot", async () => {
  for (const [headers, intent] of [[["googlebot: nofollow", "noindex"], "index"], [["yeti: noarchive", "noindex"], "exclude"]]) {
    const { indexing } = await webAudit(headers, intent);
    assert.deepEqual([indexing.state, indexing.verdict], ["scope-unverified", "scope-unverified"], headers.join(" + "));
    assert.match(indexing.title, /scope is unverified/i);
    assert.doesNotMatch(indexing.title, /Only some bots|other engines/i);
    assert.equal(indexing.blocks[0].ambiguous, true);
  }
  assert.equal((await webAudit(["googlebot: noindex"])).indexing.state, "partial");
  assert.equal((await webAudit(["noindex", "googlebot: nofollow"])).indexing.state, "blocked");
});

test("unverified crawlers are listed apart from the boolean matrix that older clients read", async () => {
  const web = await runWebAudit("https://demo.example/", { fetchImpl: async (url) => (url.endsWith("/robots.txt") ? new Response("", { status: 503 }) : new Response("<title>Demo</title>", { headers: { "content-type": "text/html" } })) });
  const snapshot = evaluatePageSnapshot({ url: "https://demo.example/", meta: {}, robots: { status: 503 } });
  for (const result of [web, snapshot]) {
    assert.deepEqual(result.crawlerMatrix, []);
    assert.equal(result.crawlerUnverified.length, CRAWLERS.length);
    assert.ok(result.crawlerUnverified.every((bot) => bot.allowed === null && bot.decision === "unknown"));
  }
});

const url = "https://example.org/page";
const inspect = (status, page) => analyzeUrlInspections(parseUrlInspections({
  inspectionUrl: url, deployedAt: "2026-11-25T00:00:00Z",
  response: { inspectionResult: { indexStatusResult: { verdict: "PASS", lastCrawlTime: "2026-11-26T00:00:00Z", userCanonical: url, googleCanonical: url, ...status } } },
}), [{ target: url, finalUrl: url, status: 200, indexing: { blocks: [] }, canonical: { html: [{ href: url, url }], header: [] }, ...page }])[0];

test("index verdict, fetch state and current exclusions keep an inspection from reading as consistent", () => {
  assert.equal(inspect({}).status, "consistent");
  for (const [status, page, flag] of [
    [{ verdict: "FAIL" }, {}, "verdict"], [{ verdict: "NEUTRAL" }, {}, "verdict"],
    [{ indexingState: "BLOCKED_BY_HTTP_HEADER" }, {}, "indexingState"], [{ pageFetchState: "SERVER_ERROR" }, {}, "pageFetchState"],
    [{ robotsTxtState: "DISALLOWED" }, {}, "robotsTxtState"], [{}, { indexing: { blocks: [{ scope: "robots", directive: "noindex" }] } }, "currentNoindex"],
  ]) {
    const result = inspect(status, page);
    assert.equal(result.status, "index-review", flag);
    assert.deepEqual(result.indexFlags.map((entry) => entry.field), [flag]);
  }
  assert.equal(inspect({ verdict: "FAIL", lastCrawlTime: "2026-11-24T00:00:00Z" }).status, "recrawl-needed");
});

test("an unusable current declaration is not dropped when comparing with Google's selection", () => {
  for (const html of [[{ href: "ftp://example.org/other", url: null }], [{ href: "", url: null }]]) {
    const mixed = inspect({}, { canonical: { html, header: [{ href: url, url }] } });
    assert.deepEqual([mixed.status, mixed.comparisons.currentVsGoogle.state], ["declaration-conflict", "conflict"]);
    const only = inspect({}, { canonical: { html, header: [] } });
    assert.deepEqual([only.status, only.comparisons.currentVsGoogle.reason], ["held", "invalid-declaration"]);
  }
});

test("percent-encoding case does not make the same URL look different", async () => {
  const declared = "https://example.org/%EA%B0%80";
  const result = analyzeUrlInspections(parseUrlInspections({
    inspectionUrl: "https://example.org/가", deployedAt: "2026-11-25T00:00:00Z",
    response: { inspectionResult: { indexStatusResult: { lastCrawlTime: "2026-11-26T00:00:00Z", googleCanonical: "https://example.org/%ea%b0%80", userCanonical: declared } } },
  }), [{ target: declared, finalUrl: declared, status: 200, canonical: { html: [{ href: "/가", url: declared }], header: [] } }])[0];
  assert.equal(result.status, "consistent");
  const rows = [];
  checkCanonical(parseHtml('<link rel="canonical" href="https://example.org/%ea%b0%80">'), (level) => rows.push(level), declared, parseLinkHeader(`<${declared}>; rel="canonical"`, declared));
  assert.ok(!rows.includes("FAIL"));
});

test("sitemap declarations on a redirecting URL are kept and reported", async (t) => {
  const { origin } = await startHttpFixture(t, (requested) => {
    const at = requested.origin;
    if (requested.pathname === "/map") {
      const links = ["en", "ko"].map((lang) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${at}/${lang}"/>`).join("");
      return { body: `<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml">${["en", "ko"].map((lang) => `<url><loc>${at}/${lang}</loc>${links}</url>`).join("")}</urlset>` };
    }
    if (/^\/(en|ko)$/.test(requested.pathname)) return { status: 301, headers: { location: `${requested.pathname}/` } };
    if (/^\/(en|ko)\/$/.test(requested.pathname)) return { headers: { "content-type": "text/html" }, body: "<title>Page</title>" };
    return { status: 404 };
  });
  const audit = await auditSite({ sitemap: `${origin}/map` });
  for (const page of audit.pages) {
    assert.equal(page.hreflang.declarations.length, 2);
    assert.ok(page.hreflang.declarations.every((entry) => entry.source === "sitemap" && entry.page === page.target));
    assert.ok(page.results.some((row) => row.item === "hreflang target" && row.level === "WARN" && /리다이렉트/.test(row.detail)));
  }
});

test("the extension resolves relative and absolute canonical declarations before calling them conflicting", () => {
  const items = (canonicals) => evaluatePageSnapshot({ url: "https://example.org/a", meta: {}, canonicals }).items.filter((item) => item.label === "canonical");
  // CLI·웹과 같이 상대 경로·중복은 WARN, 서로 다른 대상은 FAIL이다.
  assert.deepEqual(items(["/a", "https://example.org/a"]).map((item) => item.level), ["WARN"]);
  assert.doesNotMatch(items(["/a", "https://example.org/a"])[0].detail, /Conflicting/);
  assert.deepEqual(items(["/a", "/b"]).map((item) => item.level), ["FAIL"]);
  assert.deepEqual(items(["https://example.org/a"]).map((item) => item.level), ["PASS"]);
});

test("a non-Web or incomplete Search Console export is not described as covering the AI scope", () => {
  const google = (searchType) => parseGoogleAiPerformance("Pages,Impressions\n/a,5", { property: scope.property, timeZone: scope.timeZone, filters: {}, period: scope.period, searchType });
  const html = (web, aiScope = "web") => renderReport({ ...report(), locale: "ko", searchPerformance: web, aiPerformance: { google: google(aiScope), bing: null } });
  assert.match(html(search({})), /속성·기간·시간대·필터·검색 유형 기록이 같습니다/);
  const image = html(search({ searchType: "image" }));
  assert.doesNotMatch(image, /기록이 같습니다|AI 기능 노출이 포함되므로/);
  assert.match(image, /웹 검색 유형이 아닌/);
  assert.doesNotMatch(html(search({ period: { ...scope.period, complete: false } })), /기록이 같습니다/);
});

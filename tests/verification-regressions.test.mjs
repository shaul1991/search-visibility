// 검증 워크플로에서 재현한 판정·성능·호환성·문구 결함의 회귀 시험.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { canonicalDeclarations } from "../skills/seo-orchestrator/scripts/canonical.mjs";
import { analyzeHreflang, pageDeclarations } from "../skills/seo-orchestrator/scripts/hreflang.mjs";
import { indexingRules, indexingStatus } from "../skills/seo-orchestrator/scripts/index-status.mjs";
import { parseLinkHeader } from "../skills/seo-orchestrator/scripts/link-header.mjs";
import { parseNaverAdvisor } from "../skills/seo-orchestrator/scripts/naver-advisor.mjs";
import { analyzeObservations } from "../skills/seo-orchestrator/scripts/observations.mjs";
import { evaluateRobots, readRobots } from "../skills/seo-orchestrator/scripts/robots.mjs";
import { parseScope } from "../skills/seo-orchestrator/scripts/scope.mjs";
import { parseSearchPerformance } from "../skills/seo-orchestrator/scripts/search-performance.mjs";
import { checkJsonLd, run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { auditSite } from "../skills/seo-orchestrator/scripts/site-audit.mjs";
import { analyzeJsonLd } from "../skills/seo-orchestrator/scripts/structured-data.mjs";
import { analyzeUrlInspections, parseUrlInspections } from "../skills/seo-orchestrator/scripts/url-inspection.mjs";
import { compareReports, renderComparison } from "../skills/seo-orchestrator/scripts/visibility-comparison.mjs";
import { renderReport } from "../skills/seo-orchestrator/scripts/visibility-report.mjs";
import { buildExtensionPrompt, evaluatePageSnapshot } from "../extension/evaluator.mjs";
import { runWebAudit } from "../web/audit.mjs";
import worker from "../web/worker.mjs";
import { startHttpFixture } from "./loopback.mjs";

const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url));
const url = "https://site.example/";
const extension = (snapshot, options) => evaluatePageSnapshot({ url, meta: {}, robots: { status: 404 }, ...snapshot }, "en", options);
const labelled = (report, label) => report.items.filter((item) => item.label === label);
const webPage = (html, { robots = "", headers = {}, intent, failOn, status = 200 } = {}) => runWebAudit(url, {
  lang: "en", intent, failOn,
  fetchImpl: async (requested) => (requested === url ? new Response(html, { status, headers: { "content-type": "text/html", ...headers } })
    : requested.endsWith("/robots.txt") ? new Response(robots) : new Response("", { status: 404 })),
});
const elapsed = (action) => { const start = Date.now(); action(); return Date.now() - start; };

test("the extension judges canonical declarations like the CLI and web", () => {
  const level = (canonicalLinks) => labelled(extension({ canonicalLinks }), "canonical").map((item) => item.level);
  for (const href of ["javascript:void(0)", "ftp://site.example/a", "https://[broken", ""]) assert.deepEqual(level([{ href, inHead: true }]), ["FAIL"], href);
  assert.deepEqual(level([{ href: url, inHead: false }]), ["FAIL"]);
  assert.deepEqual(level([{ href: "/", inHead: true }]), ["WARN"]);
  assert.deepEqual(level([{ href: url, inHead: true }, { href: `${url}#top`, inHead: true }]), ["FAIL"]);
  assert.deepEqual(level([]), ["INFO"]);
  const other = extension({ url: `${url}ko`, canonicalLinks: [{ href: `${url}en`, inHead: true }], alternates: [{ lang: "ko", href: `${url}ko` }, { lang: "en", href: `${url}en` }] });
  assert.ok(labelled(other, "canonical target").some((item) => item.level === "WARN"));
});

test("a current-tab CI policy preserves unobserved X-Robots-Tag and Link headers", async () => {
  const failOn = ["noindex", "missing-canonical"];
  const web = await webPage("<title>Guide</title>", {
    headers: { "x-robots-tag": "noindex", link: `<${url}>; rel="canonical"` }, failOn,
  });
  assert.deepEqual(web.ciGate.checks.map(check => check.status), ["fail", "pass"]);
  const tab = extension({}, { failOn });
  assert.equal(tab.ciGate.status, "unverified");
  assert.deepEqual(tab.ciGate.checks.map(check => check.status), ["unverified", "unverified"]);
  const visible = extension({
    metaTags: [{ name: "robots", content: "noindex" }], canonical: url,
  }, { failOn });
  assert.deepEqual(visible.ciGate, web.ciGate);
});

test("the extension reports blocked preview bots and empty JSON-LD blocks", () => {
  const report = extension({ robots: { status: 200, body: "User-agent: Twitterbot\nDisallow: /\n" }, jsonLd: ["", '{"@type":"WebSite","name":"n","url":"https://site.example/"}'] });
  assert.ok(labelled(report, "Social & messenger crawlers").some((item) => item.level === "FAIL" && item.detail.includes("Twitterbot")));
  assert.deepEqual(report.structuredData.blocks.map((block) => block.state), ["syntax-error", "checked"]);
  // 팝업이 빈 블록을 버리지 않고 전달한다.
  const popup = readFileSync(new URL("../extension/popup.mjs", import.meta.url), "utf8");
  assert.match(popup, /const jsonLd = \[[^\n]*\.map\(\(s\) => s\.textContent\?\.trim\(\) \|\| ""\);/);
});

test("JSON-LD dates, references and multiple locations are judged", () => {
  const event = (extra) => JSON.stringify({ "@type": "Event", name: "Show", startDate: "2027-01-01", image: "i", eventStatus: "s", location: { name: "Hall", address: "Road" }, ...extra });
  for (const startDate of ["2027-01-01junk", "2027-01-01 99:99", "2027-01-01T99", "2027-01-01/2027-01-02", "2027-01-01T10:00:99+09:00", "2027-01-01T10:00:00+99:99", "2027-01-01 19:30"]) {
    assert.equal(analyzeJsonLd([event({ startDate })]).blocks[0].level, "FAIL", startDate);
  }
  const graph = { "@graph": [{ "@type": "Event", name: "Show", startDate: "2027-01-01", image: "i", eventStatus: "s", location: { "@id": "#venue" } }, { "@type": "Place", "@id": "#venue", name: "Hall", address: "Road" }] };
  assert.equal(analyzeJsonLd([JSON.stringify(graph)]).blocks[0].level, "PASS");
  const crumbs = { "@graph": [{ "@type": "BreadcrumbList", itemListElement: [{ "@id": "#a" }, { "@id": "#b" }] }, { "@type": "ListItem", "@id": "#a", position: 1, name: "A", item: url }, { "@type": "ListItem", "@id": "#b", position: 2, name: "B" }] };
  assert.equal(analyzeJsonLd([JSON.stringify(crumbs)]).blocks[0].checks.filter((check) => !check.ok).length, 0);
  const dangling = analyzeJsonLd([event({ location: { "@id": "#missing" } })]).blocks[0];
  assert.deepEqual([dangling.level, dangling.checks.filter((check) => !check.ok).map((check) => check.code)], ["WARN", ["reference"]]);
  const virtual = { "@type": "VirtualLocation", url };
  assert.equal(analyzeJsonLd([event({ location: [virtual, { name: "Hall", address: "Road" }] })]).blocks[0].level, "PASS");
  assert.equal(analyzeJsonLd([event({ location: [{ name: "Hall", address: "Road" }, { name: "Other" }] })]).blocks[0].level, "FAIL");
  assert.ok(analyzeJsonLd([event({ location: virtual })]).blocks[0].checks.some((check) => check.code === "physical-location"));
});

test("hostile or very large inputs stay fast and bounded", async () => {
  const long = `User-agent: ${"*".repeat(500000)}x\nDisallow: /\n`;
  assert.ok(elapsed(() => evaluateRobots(readRobots({ status: 200, body: long }), "Googlebot", "/")) < 1500);
  assert.ok(elapsed(() => readRobots({ status: 200, body: `a${" ".repeat(250000)} ${" ".repeat(250000)}b` })) < 1500);
  const events = `[${Array(3000).fill('{"@type":"Event"}').join(",")}]`;
  const canonicals = Array.from({ length: 8000 }, (_, index) => `<link rel="canonical" href="https://site.example/${index}">`).join("");
  const alternates = Array.from({ length: 8000 }, (_, index) => `<link rel="alternate" hreflang="zh-Hant" href="https://site.example/h${index}">`).join("");
  const started = Date.now();
  const report = await webPage(`<head>${canonicals}${alternates}<script type="application/ld+json">${events}</script></head>`);
  assert.ok(Date.now() - started < 5000, `${Date.now() - started}ms`);
  assert.ok(JSON.stringify(report).length < 600000, `${JSON.stringify(report).length} bytes`);
  assert.equal(report.hreflang.omitted, 7500);
  assert.equal(report.canonical.omitted, 7950);
});

test("a listing page report stays readable by compare", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "visibility-size-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const events = JSON.stringify(Array.from({ length: 120 }, (_, index) => ({ "@type": "Event", name: `E${index}`, startDate: "2027-01-01", location: { name: "Hall", address: "Road" } })));
  await writeFile(join(dir, "list.html"), `<script type="application/ld+json">${events}</script>`);
  const result = await auditSite({ baseDir: dir, targets: ["list.html"] });
  assert.ok(JSON.stringify(result.pages[0].structuredData).length < 5000);
});

test("sitemap declarations are read beyond the page limit and bounded per URL", async (t) => {
  const { origin } = await startHttpFixture(t, (requested) => {
    const at = requested.origin;
    if (requested.pathname === "/map") {
      const links = Array.from({ length: 900 }, (_, index) => `<xhtml:link rel="alternate" hreflang="en" href="${at}/x${index}"/>`).join("");
      return { body: `<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml">${`<url><loc>${at}/a</loc><xhtml:link rel="alternate" hreflang="en-UK" href="${at}/a"/>${links}</url>`.repeat(3)}</urlset>` };
    }
    if (requested.pathname === "/robots.txt") return { body: `Sitemap: ${at}/map\n` };
    return { headers: { "content-type": "text/html" }, body: "<title>A</title>" };
  });
  const report = await auditSite({ targets: [`${origin}/a`], limit: 1 });
  assert.equal(report.sitemapsRead, 1);
  assert.equal(report.pages[0].hreflang.declarations.length, 500);
  assert.ok(report.pages[0].results.some((row) => row.item === "hreflang" && /en-uk/.test(row.detail)));
  assert.ok(report.warnings.some((warning) => /500개까지/.test(warning)));
});

test("regional variants share a language, expired dates exclude, and blocked exclusions are flagged", async () => {
  const [findings] = analyzeHreflang([{ url: `${url}us`, requested: `${url}us`, status: 200, canonicals: [`${url}gb`],
    declarations: pageDeclarations({ html: [{ lang: "en-US", href: `${url}us` }, { lang: "en-GB", href: `${url}gb` }, { lang: "zh-Hant", href: `${url}zh` }] }) }], { singlePage: true });
  assert.ok(!findings.some((finding) => finding.code === "canonical-language"));
  const status = (content) => indexingStatus({ rules: indexingRules([{ name: "robots", content }], []), intent: "index", now: Date.parse("2026-12-01T00:00:00Z") });
  assert.equal(status("unavailable_after: 2020-01-01").verdict, "unintended-block");
  assert.equal(status("unavailable_after: Wednesday, 01-Jan-20 00:00:00 GMT").verdict, "unintended-block");
  assert.equal(status("unavailable_after: 2030-01-01").verdict, "open");

  const noindex = '<meta name="robots" content="noindex">';
  const web = await webPage(`<head>${noindex}</head>`, { intent: "exclude", robots: "User-agent: *\nDisallow: /\n" });
  assert.deepEqual(web.indexing.crawlBlocked, ["Googlebot", "Yeti", "Daum", "Bingbot"]);
  assert.ok(!web.items.some((item) => item.level === "PASS" && /Exclusion/.test(item.label)));
  const snapshot = extension({ meta: { robots: "noindex" }, robots: { status: 200, body: "User-agent: *\nDisallow: /\n" } }, { intent: "exclude" });
  assert.ok(snapshot.indexing.crawlBlocked.includes("Googlebot"));
});

test("the CLI warns when robots.txt hides an intended exclusion", async (t) => {
  const { origin } = await startHttpFixture(t, (requested) => (requested.pathname === "/robots.txt" ? { body: "User-agent: *\nDisallow: /private\n" }
    : { headers: { "content-type": "text/html" }, body: '<meta name="robots" content="noindex">' }));
  const result = await run(`${origin}/private`, { expectExcluded: true });
  assert.ok(result.indexing.crawlBlocked.includes("Googlebot"));
  assert.ok(result.results.some((row) => row.level === "WARN" && /noindex를 읽지 못할/.test(row.detail)));
});

test("excluded-intent prompts ask for verification with --expect-excluded", async () => {
  const web = await webPage("<title>x</title>", { intent: "exclude" });
  const html = await (await worker.fetch(new Request("https://visibility.example/"), {}, {})).text();
  assert.match(html, /--expect-excluded/);
  const snapshot = extension({}, { intent: "exclude" });
  for (const lang of ["en", "ko", "ja", "es", "zh"]) {
    const prompt = buildExtensionPrompt(snapshot, {}, lang);
    assert.match(prompt, /--fail-on-findings --expect-excluded/, lang);
    assert.match(prompt, /noindex/, lang);
  }
  assert.doesNotMatch(buildExtensionPrompt(extension({}), {}, "en"), /--expect-excluded/);
  assert.equal(web.indexing.verdict, "intended-but-open");
});

test("UTF-8 bytes in a Link header resolve to the same URL as the HTML declaration", () => {
  const raw = Buffer.from('<https://site.example/ko/예약>; rel="canonical"', "utf8").toString("latin1");
  assert.equal(parseLinkHeader(raw, url)[0].url, new URL("https://site.example/ko/예약").href);
});

test("only increasing robots errors are called increasing, per device", () => {
  const entry = (device, start, count, other) => ({ report: "수집 현황", device, aggregation: "사이트", period: { start, end: start.replace(/\d\d$/, (day) => String(Number(day) + 6).padStart(2, "0")), complete: true },
    errors: [{ type: "로봇 비허용", count }, { type: "robots.txt 수집 실패", count: other }] });
  const result = parseNaverAdvisor({ site: "s", crawl: [entry("PC", "2026-11-02", 50, 1), entry("PC", "2026-11-09", 10, 2), entry("Mobile", "2026-11-02", 1, 0), entry("Mobile", "2026-11-09", 3, 0)] });
  const [up, down] = result.actions;
  assert.deepEqual([up.increased, up.types], [true, ["robots.txt 수집 실패 (PC)", "로봇 비허용 (Mobile)"]]);
  assert.deepEqual([down.increased, down.types], [false, ["로봇 비허용 (PC)"]]);
  const single = parseNaverAdvisor({ site: "s", crawl: [entry("PC", "2026-11-02", 1, 0)] });
  assert.deepEqual(single.trends[0].reasons, [{ code: "missing-previous" }]);
});

const scope = { property: "sc-domain:site.example", reportType: "search-results", searchType: "web", aggregation: "property", timeZone: "America/Los_Angeles", filters: {} };
const search = (csv, start, end) => ({ ...parseSearchPerformance(csv), scope: parseScope({ ...scope, period: { start, end, complete: true } }, "searchConsole") });
const ai = (observations = []) => analyzeObservations({ brand: "Acme", domains: ["site.example"], observations });
const report = (extra) => ({ schemaVersion: 1, generatedAt: "2026-12-01", site: { pages: [], discoveryErrors: [], truncated: false }, searchPerformance: null, ai: ai(), ...extra });

test("empty exports and rows outside the declared period withhold search changes", () => {
  const after = search("Date,Clicks,Impressions\n2026-11-09,1,10", "2026-11-09", "2026-11-15");
  const empty = compareReports(report({ searchPerformance: search("Date,Clicks,Impressions\n", "2026-11-02", "2026-11-08") }), report({ searchPerformance: after })).searchPerformance;
  assert.deepEqual([empty.status, empty.impressions.delta, empty.reasons[0].code], ["unverified", null, "missing-data"]);
  const outside = compareReports(report({ searchPerformance: search("Date,Clicks,Impressions\n2026-11-01,1,10\n2026-11-02,1,10", "2026-11-02", "2026-11-08") }), report({ searchPerformance: after })).searchPerformance;
  assert.deepEqual([outside.status, outside.clicks.delta], ["different", null]);
  assert.ok(outside.reasons.some((reason) => reason.code === "date-outside-period"));
  const html = renderReport({ ...report(), locale: "en", searchPerformance: search("Query,Clicks,Impressions\n", "2026-11-02", "2026-11-08"),
    aiPerformance: { google: { totalImpressions: 20, rowImpressions: null, dimension: "page", rowCount: 0, rowsWithoutImpressions: 0, rows: [], scope: parseScope({ ...scope, period: { start: "2026-11-02", end: "2026-11-08", complete: true } }, "googleAiPerformance") }, bing: null } });
  assert.match(html, /Not provided \(no rows\)/);
  assert.doesNotMatch(html, /share the same property/);
});

test("the scope note names the row sum and normalizes values like comparisons do", () => {
  const period = { start: "2026-11-02", end: "2026-11-08", complete: true };
  const web = { ...parseSearchPerformance("Query,Clicks,Impressions\nq,1,150"), scope: parseScope({ ...scope, searchType: "웹", timeZone: "america/los_angeles", filters: { country: "KOR" }, period }, "searchConsole") };
  const google = { totalImpressions: 200, rowImpressions: 1, dimension: "page", rowCount: 1, rowsWithoutImpressions: 0, rows: [], scope: parseScope({ ...scope, filters: { country: "kor" }, period }, "googleAiPerformance") };
  const html = renderReport({ ...report(), searchPerformance: web, aiPerformance: { google, bing: null } });
  assert.match(html, /가져온 CSV의 검색어별 1행 합계/);
  assert.match(html, /기록이 같습니다\. 차원과 집계 단위는 대조하지 않습니다/);
});

test("models are paired separately and unanswered sides are unverified", () => {
  const answer = (extra) => ({ engine: "e", query: "q", observedAt: "2026-11-02", mode: "web", locale: "ko-KR", region: "KR", run: 1, answer: "Acme", sources: [], ...extra });
  const models = compareReports(report({ ai: ai([answer({ model: "m1" }), answer({ model: "m2", answer: "none" })]) }), report({ ai: ai([answer({ model: "m2" }), answer({ model: "m1" })]) })).ai.byEngine[0];
  assert.deepEqual([models.status, models.paired.pairs, models.paired.mentionRate.delta], ["comparable", 2, 0.5]);
  const failed = { engine: "e", query: "q", observedAt: "2026-11-02", mode: "web", locale: "ko-KR", region: "KR", run: 1, status: "failed" };
  const unanswered = compareReports(report({ ai: ai([answer()]) }), report({ ai: ai([failed]) })).ai.byEngine[0];
  assert.deepEqual([unanswered.status, unanswered.reasons.map((reason) => reason.code)], ["unverified", ["missing-answers"]]);
});

test("older observation files with unrelated field values still load", () => {
  const base = { engine: "e", query: "q", observedAt: "2026-11-02", answer: "Acme", sources: [] };
  for (const extra of [{ status: "ok" }, { status: 200 }, { status: "" }, { region: "" }, { mode: null }, { run: 0 }, { run: null }]) {
    assert.equal(ai([{ ...base, ...extra }]).sampleSize, 1, JSON.stringify(extra));
  }
  assert.equal(ai([{ ...base, run: "2" }]).records[0].run, 2);
  assert.equal(ai([{ ...base, run: 0 }]).records[0].run, undefined);
});

test("omitted canonical declarations never let an inspection read as consistent", () => {
  const page = `${url}page`;
  const [result] = analyzeUrlInspections(parseUrlInspections({ inspectionUrl: page, deployedAt: "2026-11-25T00:00:00Z",
    response: { inspectionResult: { indexStatusResult: { verdict: "PASS", lastCrawlTime: "2026-11-26T00:00:00Z", googleCanonical: page } } } }),
  [{ target: page, finalUrl: page, status: 200, canonical: { html: [{ href: page, url: page }], header: [], omitted: 3 } }]);
  assert.deepEqual([result.status, result.comparisons.currentVsGoogle.state], ["declaration-conflict", "conflict"]);
});

test("English summaries describe inspection results and platform examples carry comparison fields", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "visibility-summary-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const example = (path) => fileURLToPath(new URL(`../examples/${path}`, import.meta.url));
  const result = spawnSync(process.execPath, [cli, example("url-inspection/config.json"), "--lang", "en"], { cwd: dir, encoding: "utf8" });
  assert.match(result.stdout, /URL inspections: 2 · Check for a recrawl after deployment \/ Check the index verdict and fetch state/);
  for (const name of ["bing-ai", "chatgpt-search", "gemini-app", "google-ai", "perplexity-search"]) {
    const out = join(dir, name);
    assert.equal(spawnSync(process.execPath, [cli, example(`${name}/config.json`), "--out", out], { cwd: dir }).status, 0);
    const data = JSON.parse(await readFile(join(out, "report.json"), "utf8"));
    assert.ok(compareReports(data, data).ai.byEngine.every((engine) => engine.status === "comparable"), name);
  }
});

test("expired dates and weekday-heavy directive lists stay bounded", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const expired = `${Array(20000).fill("unavailable_after: 2020-01-01").join(", ")}, noindex`;
  const commas = `unavailable_after: Monday${",unavailable_after: Monday".repeat(40000)}`;
  let result;
  assert.ok(elapsed(() => { result = indexingStatus({ rules: indexingRules([{ name: "robots", content: expired }], [expired]), now }); }) < 1500);
  assert.deepEqual(result.blocks.map((block) => [block.source, block.directive.split(":")[0]]),
    [["meta", "unavailable_after"], ["meta", "noindex"], ["X-Robots-Tag", "unavailable_after"], ["X-Robots-Tag", "noindex"]]);
  assert.ok(result.blocks.every((block) => block.raw.length <= 301 && block.directive.length <= 301));
  assert.ok(elapsed(() => indexingRules([{ name: "robots", content: commas }], [commas])) < 1500);
  const broken = [{ name: "robots", content: `unavailable_after:${" ".repeat(200000)}x\ny` }];
  assert.ok(elapsed(() => indexingStatus({ rules: indexingRules(broken, []), now })) < 1500);
});

test("many references to one large definition are judged without copying it", () => {
  const venue = { "@type": Array.from({ length: 20000 }, (_, index) => `Place${index}`), "@id": "#venue", name: "Hall", address: "Road",
    ...Object.fromEntries(Array.from({ length: 20000 }, (_, index) => [`p${index}`, index])) };
  const location = Array(20000).fill({ "@id": "#venue" });
  const graph = JSON.stringify({ "@graph": [{ "@type": "Event", name: "Show", startDate: "2027-01-01", image: "i", eventStatus: "s", location }, venue] });
  let analysis;
  assert.ok(elapsed(() => { analysis = analyzeJsonLd([graph]); }) < 3000);
  assert.equal(analysis.blocks[0].checks.find((check) => check.property === "Event.location.address").count, 20000);
  const padded = " ".repeat(300000);
  const venues = JSON.stringify({ "@graph": [{ "@type": "Event", name: `${padded}Show`, startDate: "2027-01-01", location }, { ...venue, "@type": "Place", name: `${padded}Hall` }] });
  assert.ok(elapsed(() => analyzeJsonLd([venues])) < 3000);
  // 참조된 항목 안의 중첩 객체와 이름도 참조 횟수만큼 다시 읽지 않는다.
  const crumbs = (item) => JSON.stringify({ "@graph": [{ "@type": "BreadcrumbList", itemListElement: location.map(() => ({ "@id": "#crumb" })) }, { "@type": "ListItem", "@id": "#crumb", position: 1, item }] });
  assert.ok(elapsed(() => analyzeJsonLd([crumbs({ "@type": venue["@type"] })])) < 3000);
  assert.ok(elapsed(() => analyzeJsonLd([crumbs({ name: `${padded}Home` })])) < 3000);
});

test("type-only references without a definition stay unverified", () => {
  const event = { "@type": "Event", name: "Show", startDate: "2027-01-01", image: "i", eventStatus: "s", location: { "@type": "Place", "@id": "#elsewhere" } };
  const block = analyzeJsonLd([JSON.stringify(event)]).blocks[0];
  assert.deepEqual([block.level, block.checks.filter((check) => !check.ok).map((check) => check.code)], ["WARN", ["reference"]]);
  const online = { ...event, location: [{ "@id": "#online" }, { "@type": "Place", name: "Hall", address: "Road" }] };
  const defined = { "@graph": [online, { "@type": "VirtualLocation", "@id": "#online", url }] };
  assert.equal(analyzeJsonLd([JSON.stringify(defined)]).blocks[0].level, "PASS");
  // 타입만 선언한 온라인 장소도 참조로 알아본다.
  const typed = { "@graph": [online, { "@type": "VirtualLocation", "@id": "#online" }] };
  assert.equal(analyzeJsonLd([JSON.stringify(typed)]).blocks[0].level, "PASS");
});

test("ISO 8601 hour precision and lowercase designators are valid dates", () => {
  const event = (startDate) => analyzeJsonLd([JSON.stringify({ "@type": "Event", name: "Show", startDate, image: "i", eventStatus: "s", location: { name: "Hall", address: "Road" } })]).blocks[0];
  for (const startDate of ["2027-01-01T19+09:00", "2027-01-01T19Z", "2027-01-01t19:30:00z", "2027-01-01T19:30+0900"]) assert.equal(event(startDate).level, "PASS", startDate);
  for (const startDate of ["2027-01-01T19", "2027-01-01t19:30"]) assert.deepEqual(event(startDate).checks.filter((check) => !check.ok).map((check) => check.code), ["date-offset"], startDate);
});

test("an unreadable sitemap beyond the page limit warns without failing collection", async (t) => {
  const { origin } = await startHttpFixture(t, (requested) => {
    const at = requested.origin;
    if (requested.pathname === "/robots.txt") return { body: `Sitemap: ${at}/map\nSitemap: ${at}/gone\n` };
    if (requested.pathname === "/map") return { body: `<urlset><url><loc>${at}/a</loc></url></urlset>` };
    if (requested.pathname === "/gone") return { status: 500, body: "" };
    return { headers: { "content-type": "text/html" }, body: "<title>A</title>" };
  });
  const limited = await auditSite({ sitemap: `${origin}/map`, targets: [`${origin}/a`], limit: 1 });
  assert.deepEqual(limited.discoveryErrors, []);
  const beyond = await auditSite({ targets: [`${origin}/a`], limit: 1 });
  assert.deepEqual([beyond.discoveryErrors, beyond.truncated], [[], true]);
  assert.ok(beyond.warnings.some((warning) => warning.includes(`${origin}/gone`)));
  const within = await auditSite({ targets: [`${origin}/a`], limit: 5 });
  assert.deepEqual(within.discoveryErrors.map((entry) => entry.target), [`${origin}/gone`]);
});

test("a failure-only engine does not withhold competitor changes, and model names stay visible", () => {
  const answer = (extra) => ({ engine: "e", query: "q", observedAt: "2026-11-02", mode: "web", locale: "ko-KR", region: "KR", run: 1, answer: "Acme", sources: [], ...extra });
  const failed = { engine: "down", query: "q", observedAt: "2026-11-02", mode: "web", locale: "ko-KR", region: "KR", run: 1, status: "failed" };
  const analyzed = (rows) => analyzeObservations({ brand: "Acme", domains: ["site.example"], competitors: [{ brand: "Nova" }], observations: rows });
  const comparison = compareReports(report({ ai: analyzed([answer({ model: "model-one" }), failed]) }), report({ ai: analyzed([answer({ model: "model-one" }), failed]) }));
  assert.equal(comparison.ai.competition.completeSample, true);
  assert.equal(comparison.ai.competition.brands[0].shareOfVoice.delta, 0);
  assert.match(renderComparison(comparison), /#1 · model-one<br>/);
});

test("repeated canonical declarations are one declaration, and reports without rows still compare", () => {
  const page = { canonicalLinks: Array(60).fill({ href: url, inHead: true }) };
  const declarations = canonicalDeclarations(page, url, Array(60).fill({ href: url, url, rels: ["canonical"] }));
  assert.deepEqual([declarations.html.length, declarations.header.length, declarations.omitted], [1, 1, undefined]);
  const { rows, ...withoutRows } = search("Date,Clicks,Impressions\n2026-11-02,1,10", "2026-11-02", "2026-11-08");
  assert.doesNotThrow(() => compareReports(report({ searchPerformance: { ...withoutRows, dimension: "date" } }), report({ searchPerformance: search("Date,Clicks,Impressions\n2026-11-09,1,10", "2026-11-09", "2026-11-15") })));
});

test("the popup web link keeps the exclusion intent", () => {
  const popup = readFileSync(new URL("../extension/popup.mjs", import.meta.url), "utf8");
  assert.match(popup, /search-visibility\.js\.org\/\?url=[^`]*report\.indexing\?\.intent === "exclude" \? "&index=exclude" : ""/);
});

test("an unprefixed directive in a merged header stays ambiguous next to the same bot directive", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  for (const line of ["googlebot: noindex, noindex", "googlebot: unavailable_after: 01 Jan 2020, unavailable_after: 01 Jun 2020"]) {
    const result = indexingStatus({ rules: indexingRules([], [line], { mergedHeaders: true }), intent: "index", now });
    assert.deepEqual([result.verdict, result.blocks.map((block) => Boolean(block.ambiguous))], ["scope-unverified", [false, true]], line);
  }
});

test("long lists of exclusion directives and JSON-LD blocks stay bounded without hiding failures", async () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const line = `${Array.from({ length: 3000 }, (_, index) => `b${index}: noindex`).join(", ")}, googlebot: noindex, otherbot: noindex, noindex`;
  const status = indexingStatus({ rules: indexingRules([], [line], { mergedHeaders: true }), intent: "index", now });
  assert.deepEqual([status.state, status.blocks.length, status.omitted], ["scope-unverified", 50, 2953]);
  assert.ok(status.blocks.some((block) => block.scope === "googlebot") && status.blocks.some((block) => block.ambiguous));

  const script = (body) => `<script type="application/ld+json">${body}</script>`;
  const html = `<head>${'<meta name="robots" content="noindex">'}${script('{"@type":"Event"}').repeat(600)}${script("{")}</head>`;
  const report = await webPage(html, { headers: { "x-robots-tag": line } });
  assert.ok(JSON.stringify(report).length < 600000, `${JSON.stringify(report).length} bytes`);
  assert.deepEqual([report.structuredData.blocks.length, report.structuredData.omittedBlocks], [200, 401]);
  assert.equal(report.structuredData.blocks.at(-1).state, "syntax-error");
  assert.ok(report.items.some((item) => item.category === "structuredData" && /401 more blocks/.test(item.detail)));
  assert.match(report.indexing.evidence.at(-1), /^… \+\d+$/);
  const snapshot = extension({ jsonLd: Array(201).fill('{"@type":"Event"}') });
  assert.equal(snapshot.structuredData.omittedBlocks, 1);
  assert.ok(snapshot.items.some((item) => /1 more blocks/.test(item.detail)));
});

test("shortened lists keep the same counts, scores and failure totals", async () => {
  const valid = '{"@type":"WebSite","name":"n","url":"https://site.example/"}';
  const blocks = (passing) => [...Array(passing).fill(valid), ...Array(100).fill('{"@type":"Event"}')];
  const page = (passing, sources) => webPage(blocks(passing).map((body) => `<script type="application/ld+json">${body}</script>`).join(""),
    { intent: "index", headers: { "x-robots-tag": Array.from({ length: sources }, (_, index) => `b${index}: noindex`).join(", ") } });
  for (const [small, large] of [[await page(40, 40), await page(190, 150)], [extension({ jsonLd: blocks(40) }), extension({ jsonLd: blocks(190) })]]) {
    assert.equal(large.counts.PASS - small.counts.PASS, 150);
    assert.equal(large.counts.WARN, small.counts.WARN);
  }
  assert.equal((await page(40, 150)).counts.FAIL - (await page(40, 40)).counts.FAIL, 110);

  const broken = [...Array(210).fill("{"), ...Array(50).fill("{}")];
  const found = [];
  checkJsonLd(broken, (level, channel, item) => found.push([level, item]));
  assert.deepEqual(["FAIL", "WARN"].map((level) => found.filter(([found, item]) => found === level && /^JSON-LD #/.test(item)).length), [210, 50]);
});

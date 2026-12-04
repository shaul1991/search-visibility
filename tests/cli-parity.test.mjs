// CLI 판정이 웹·확장과 어긋나던 항목의 회귀 시험. 모든 요청은 127.0.0.1의 시험 서버로만 보낸다.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import { indexingStatus } from "../skills/seo-orchestrator/scripts/index-status.mjs";
import { crawlSite } from "../skills/seo-orchestrator/scripts/internal-crawl.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { CRAWLERS, ROBOTS_BYTES } from "../skills/seo-orchestrator/scripts/robots.mjs";
import { run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { auditSite } from "../skills/seo-orchestrator/scripts/site-audit.mjs";
import { compareReports, renderComparison } from "../skills/seo-orchestrator/scripts/visibility-comparison.mjs";
import { renderReport } from "../skills/seo-orchestrator/scripts/visibility-report.mjs";

const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/seo-check.mjs", import.meta.url));
const page = (head = "", body = "") =>
  `<!doctype html><html lang="en"><head><title>Parity fixture page</title>${head}</head><body><h1>Docs</h1>${body}</body></html>`;
const html = (body = page(), extra = {}) => ({ headers: { "content-type": "text/html; charset=utf-8" }, body, ...extra });
const text = (body) => ({ headers: { "content-type": "text/plain" }, body });
const redirect = (location) => ({ status: 302, headers: { location } });
const urlset = (...urls) => ({ body: `<urlset>${urls.map((url) => `<url><loc>${url}</loc></url>`).join("")}</urlset>` });

// 서로 다른 출처(포트)가 필요하므로 항상 TCP 서버를 띄운다.
async function serve(t, route) {
  const requests = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://" + req.headers.host);
    requests.push(url.pathname);
    const response = route(url);
    if (response === "drop") return req.socket.destroy();
    const { status = 200, headers = {}, body = "" } = response;
    res.writeHead(status, headers).end(body);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return { origin: `http://127.0.0.1:${server.address().port}`, requests };
}

const decision = (result, agent) => [...result.robots.crawlers, ...result.robots.otherCrawlers].find((row) => row.agent === agent).decision;
const rowsFor = (result, item) => result.results.filter((row) => row.item === item);

test("a cross-origin robots.txt redirect is read for direct, sitemap-discovered and crawled pages", async (t) => {
  const rules = await serve(t, () => text("User-agent: *\nDisallow: /private\n"));
  const site = await serve(t, (url) => {
    if (url.pathname === "/robots.txt") return redirect(rules.origin + "/shared.txt");
    if (url.pathname === "/map") return urlset(url.origin + "/private");
    if (url.pathname === "/") return html(page("", '<a href="/private">Private</a><a href="/open">Open</a>'));
    return html();
  });
  const target = site.origin + "/private";
  const direct = await run(target);
  const restricted = await run(target, { network: { allowedOrigin: site.origin, allowRequest: () => true } });
  const discovered = (await auditSite({ sitemap: site.origin + "/map" })).pages[0];
  const listed = (await auditSite({ targets: [target] })).pages[0];
  for (const [name, result] of Object.entries({ direct, restricted, discovered, listed })) {
    assert.equal(result.robots.fetch.state, "read", name);
    assert.equal(result.robots.fetch.url, site.origin + "/robots.txt", name);
    assert.equal(decision(result, "Googlebot"), "blocked", name);
    assert.ok(result.results.some((row) => row.item === "robots.txt *" && row.level === "FAIL"), name);
  }

  const { report, seedPage, origin, allowRequest } = await crawlSite(site.origin + "/", 10);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.blocked, [target]);
  assert.ok(report.visited.includes(site.origin + "/open"));
  // 크롤링 범위를 이어받는 페이지 점검도 같은 규칙을 읽는다.
  const crawled = (await auditSite({ targets: [site.origin + "/"], crawlScope: { report, seedPage, origin, allowRequest } })).pages[0];
  assert.equal(crawled.robots.fetch.state, "read");
});

test("the request policy blocks pages but never the robots.txt request itself", async (t) => {
  const { origin, requests } = await serve(t, (url) => (url.pathname === "/robots.txt" ? text("User-agent: *\nDisallow: /\n") : html()));
  const asked = [];
  const result = await run(origin + "/", {
    fetchedPage: { status: 200, headers: {}, robotsHeaders: [], linkHeaders: [], chain: [{ url: origin + "/", status: 200 }], finalUrl: origin + "/", html: page() },
    network: { allowedOrigin: origin, allowRequest: (url) => (asked.push(url.pathname), false) },
  });
  assert.equal(result.robots.fetch.state, "read");
  assert.equal(decision(result, "Googlebot"), "blocked");
  assert.ok(!asked.includes("/robots.txt"));
  assert.ok(asked.includes("/llms.txt"));
  assert.ok(requests.includes("/robots.txt") && !requests.includes("/llms.txt"));
});

test("robots.txt redirects stop at the shared redirect limit", async (t) => {
  let hops = 5;
  const { origin } = await serve(t, (url) => {
    const step = url.pathname === "/robots.txt" ? 0 : Number(/^\/hop\/(\d+)$/.exec(url.pathname)?.[1] ?? NaN);
    if (Number.isNaN(step)) return html();
    return step < hops ? redirect(`/hop/${step + 1}`) : text("User-agent: *\nDisallow: /x\n");
  });
  assert.equal((await run(origin + "/x")).robots.fetch.state, "read");
  hops = 6;
  const over = await run(origin + "/x");
  assert.equal(over.robots.fetch.state, "network-error");
  assert.equal(decision(over, "Googlebot"), "unknown");
});

test("a large robots.txt is truncated at the shared limit even under small page limits", async (t) => {
  const filler = `# ${"x".repeat(1021)}\n`.repeat(3 * 1024);
  const body = `User-agent: *\nDisallow: /early\n${filler}Disallow: /late\n`;
  assert.ok(Buffer.byteLength(body) > 2 * 1024 * 1024 && body.indexOf("/late") > ROBOTS_BYTES);
  let compressed = false;
  const { origin } = await serve(t, (url) => {
    if (url.pathname === "/robots.txt") {
      return compressed ? { headers: { "content-type": "text/plain", "content-encoding": "gzip" }, body: gzipSync(body) } : text(body);
    }
    if (url.pathname === "/") return html(page("", '<a href="/early">Early</a><a href="/late">Late</a>'));
    return html();
  });
  for (compressed of [false, true]) {
    // 2 MiB 페이지 한도는 --crawl 점검의 값이다. robots.txt에는 적용하지 않는다.
    const network = { allowedOrigin: origin, maxBytes: 2 * 1024 * 1024, signal: AbortSignal.timeout(5000) };
    const early = await run(origin + "/early", { network });
    assert.deepEqual([early.robots.fetch.state, early.robots.fetch.truncated], ["read", true]);
    assert.equal(decision(early, "Googlebot"), "blocked");
    const note = rowsFor(early, "robots.txt");
    assert.deepEqual(note.map((row) => row.level), ["INFO"]);
    assert.match(note[0].detail, /500KiB/);
    assert.equal(decision(await run(origin + "/late"), "Googlebot"), "allowed");

    const { report } = await crawlSite(origin + "/", 10);
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.blocked, [origin + "/early"]);
    assert.ok(report.visited.includes(origin + "/late"));
  }
  const english = await withLocale("en", () => run(origin + "/early"));
  assert.match(rowsFor(english, "robots.txt")[0].detail, /beyond 500 KiB was not read/);
});

test("--crawl treats 4xx other than 429 as no robots.txt and keeps other failures unavailable", async (t) => {
  let robots;
  const { origin, requests } = await serve(t, (url) => {
    if (url.pathname === "/robots.txt") return robots;
    if (url.pathname === "/") return html(page("", '<a href="/next">Next</a>'));
    if (url.pathname === "/next") return html();
    return { status: 404 };
  });
  for (const status of [400, 401, 403, 404, 410, 451]) {
    robots = { status, body: "User-agent: *\nDisallow: /\n" };
    const { report } = await crawlSite(origin + "/", 10);
    assert.deepEqual(report.visited, [origin + "/", origin + "/next"], String(status));
    assert.deepEqual([report.errors, report.blocked, report.startStatus], [[], [], 200], String(status));
  }
  const failures = [
    [{ status: 429 }, /HTTP 429/], [{ status: 500 }, /HTTP 500/], [{ status: 503 }, /HTTP 503/],
    [{ status: 302 }, /HTTP 302/], [redirect("/robots.txt"), /5/], ["drop", /socket hang up|ECONNRESET/],
  ];
  for (const [response, error] of failures) {
    robots = response;
    requests.length = 0;
    const { report, allowRequest } = await crawlSite(origin + "/", 10);
    const name = JSON.stringify(response);
    assert.deepEqual([report.visited, report.startStatus], [[], null], name);
    assert.equal(report.errors.length, 1, name);
    assert.equal(report.errors[0].url, origin + "/robots.txt", name);
    assert.match(report.errors[0].error, error, name);
    assert.equal(allowRequest(new URL(origin + "/")), false, name);
    assert.ok(requests.every((path) => path === "/robots.txt"), name);
  }
});

test("seo-check --crawl audits a site whose robots.txt returns 403", async (t) => {
  const { origin } = await serve(t, (url) => (url.pathname === "/" ? html() : { status: url.pathname === "/robots.txt" ? 403 : 404 }));
  const result = await promisify(execFile)(process.execPath, [cli, origin + "/", "--crawl", "--json", "--lang", "en"]).catch((error) => error);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.crawl.visited, [origin + "/"]);
  assert.deepEqual(report.crawl.errors, []);
  assert.equal(report.robots.fetch.state, "no-file");
  assert.notEqual(result.code, 2);
});

test("the intended-exclusion finding follows the indexing verdict", async (t) => {
  const noindex = (name) => `<meta name="${name}" content="noindex">`;
  const { origin } = await serve(t, (url) => {
    if (url.pathname === "/open") return html();
    if (url.pathname === "/partial") return html(page(noindex("googlebot")));
    if (url.pathname === "/blocked") return html(page(noindex("robots")));
    if (url.pathname === "/gone-blocked") return html(page(noindex("robots")), { status: 404 });
    if (url.pathname === "/gone") return html(page(), { status: 404 });
    return { status: 404 };
  });
  const dir = await mkdtemp(join(tmpdir(), "visibility-parity-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "local.html"), page());
  await writeFile(join(dir, "local-partial.html"), page(noindex("googlebot")));
  const cases = [
    [origin + "/open", "intended-but-open", ["WARN"]],
    [origin + "/partial", "intended-partial", ["WARN"]],
    [origin + "/blocked", "intended-exclusion", []],
    [origin + "/gone-blocked", "unverified", ["INFO"]],
    [origin + "/gone", "unverified", ["INFO"]],
    [join(dir, "local.html"), "unverified", ["INFO"]],
    [join(dir, "local-partial.html"), "intended-partial", ["WARN"]],
  ];
  for (const lang of ["ko", "en"]) {
    for (const [target, verdict, levels] of cases) {
      const result = await withLocale(lang, () => run(target, { expectExcluded: true }));
      const rows = rowsFor(result, lang === "ko" ? "색인 제외 의도" : "Exclusion intent");
      assert.deepEqual([result.indexing.verdict, rows.map((row) => row.level)], [verdict, levels], `${lang} ${target}`);
    }
  }
  const gone = await withLocale("en", () => run(origin + "/gone", { expectExcluded: true }));
  assert.match(rowsFor(gone, "Exclusion intent")[0].detail, /HTTP 404.*unverified/);
  assert.doesNotMatch(rowsFor(gone, "Exclusion intent")[0].detail, /no noindex applies/);
  const goneWithNoindex = await withLocale("en", () => run(origin + "/gone-blocked", { expectExcluded: true }));
  assert.deepEqual(goneWithNoindex.indexing.blocks, []);
  assert.deepEqual(goneWithNoindex.pageAccess, { reason: "page-http-error", httpStatus: 404 });
  const local = await withLocale("en", () => run(join(dir, "local.html"), { expectExcluded: true }));
  assert.match(rowsFor(local, "Exclusion intent")[0].detail, /headers were not observed.*unverified/);
});

test("each crawler appears once in findings and in the report", async (t) => {
  const names = CRAWLERS.map((bot) => bot.agent);
  assert.equal(new Set(names).size, names.length);
  const rules = "User-agent: *\nDisallow: /\nUser-agent: Twitterbot\nDisallow: /\n";
  const { origin } = await serve(t, (url) => (url.pathname === "/robots.txt" ? text(rules) : html()));
  const result = await run(origin + "/");
  const reported = [...result.robots.crawlers, ...result.robots.otherCrawlers].map((row) => row.agent);
  assert.deepEqual([...reported].sort(), [...names].sort());
  assert.equal(rowsFor(result, "robots.txt Twitterbot").length, 1);
  const [wildcard, ...rest] = rowsFor(result, "robots.txt *");
  assert.equal(rest.length, 0);
  const listed = wildcard.detail.split("적용 대상: ")[1].split(", ");
  assert.deepEqual(listed.sort(), names.filter((name) => name !== "Twitterbot").sort());
  assert.deepEqual(
    Object.fromEntries(["Applebot", "ChatGPT-User", "Google-Extended", "GPTBot", "facebookexternalhit"]
      .map((agent) => [agent, [...result.robots.crawlers, ...result.robots.otherCrawlers].find((row) => row.agent === agent).purpose])),
    { Applebot: "search", "ChatGPT-User": "user-request", "Google-Extended": "grounding", GPTBot: "training", facebookexternalhit: "preview" },
  );
});

test("single-page audits state that sitemaps and counterpart pages were not read", async (t) => {
  const { origin } = await serve(t, (url) => (url.pathname === "/" ? html() : { status: 404 }));
  const dir = await mkdtemp(join(tmpdir(), "visibility-scope-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "page.html");
  await writeFile(file, page());
  for (const [lang, expected] of [["en", /Sitemaps and counterpart pages were not checked/], ["ko", /사이트맵과 상대 페이지는 확인하지 않음/]]) {
    for (const target of [origin + "/", file]) {
      const rows = rowsFor(await withLocale(lang, () => run(target)), "hreflang scope");
      assert.deepEqual(rows.map((row) => row.level), ["INFO"], `${lang} ${target}`);
      assert.match(rows[0].detail, expected);
      // 로컬 파일은 응답 헤더를 읽었다고 말하지 않는다.
      assert.equal(/HTTP Link/.test(rows[0].detail), target !== file);
    }
  }
  assert.deepEqual(rowsFor(await run(origin + "/", { deferHreflang: true }), "hreflang scope"), []);
  const site = await auditSite({ targets: [origin + "/"] });
  assert.deepEqual(rowsFor(site.pages[0], "hreflang scope"), []);
});

const noAnswers = { sampleSize: 0, mentions: 0, citations: 0, mentionRate: null, citationRate: null, byEngine: [], records: [] };
const reportOf = (pages) => ({
  schemaVersion: 1, locale: "ko", generatedAt: "2026-12-01T00:00:00Z", site: { pages, discoveryErrors: [], truncated: false },
  searchPerformance: null, ai: noAnswers,
});
const firstScreen = (output) => output.slice(output.indexOf('<h2 id="overview">'), output.indexOf('<dl class="metrics">'));
const alerts = (output) => [...firstScreen(output).matchAll(/<div class="index-alert([^"]*)">/g)].map((match) => match[1].trim());

test("the HTML report shows HTTP-error and scope-unverified indexing above the summary", async (t) => {
  const { origin } = await serve(t, (url) => {
    if (url.pathname === "/ok") return html();
    if (url.pathname === "/gone") return html(page(), { status: 404 });
    if (url.pathname === "/down") return html(page(), { status: 503 });
    return { status: 404 };
  });
  const audited = await auditSite({ targets: [origin + "/ok", origin + "/gone", origin + "/down"] });
  const output = renderReport(reportOf(audited.pages));
  // 미확인은 웹의 배너처럼 경고색 없이 알린다.
  assert.deepEqual(alerts(output), ["", ""]);
  assert.match(firstScreen(output), /색인 지시 미확인 — 페이지가 HTTP 404를 반환했습니다/);
  assert.match(firstScreen(output), /HTTP 503를 반환했습니다/);
  assert.ok(!firstScreen(output).includes(origin + "/ok"));
  assert.match(renderReport({ ...reportOf(audited.pages), locale: "en" }), /Indexing directives unverified — the page returned HTTP 404/);

  const local = await auditSite({ targets: ["good.html"], baseDir: fileURLToPath(new URL("./fixtures/", import.meta.url)) });
  assert.equal(local.pages[0].indexing.verdict, "unverified");
  assert.deepEqual(alerts(renderReport(reportOf(local.pages))), []);

  // 본문 일부만 읽은 점검 결과(웹에서 만든 보고서 등)의 미확인 상태도 알린다.
  const truncated = indexingStatus({ rules: [], httpStatus: 200, bodyComplete: false });
  assert.deepEqual(alerts(renderReport(reportOf([{ target: "https://example.org/long", results: [], indexing: truncated }]))), [""]);

  const ambiguous = indexingStatus({ rules: [{ scope: "googlebot", value: "noindex", source: "X-Robots-Tag", raw: "googlebot: nofollow, noindex", ambiguous: true }], httpStatus: 200 });
  assert.equal(ambiguous.verdict, "scope-unverified");
  const scoped = renderReport(reportOf([{ target: "https://example.org/<x>", results: [], indexing: ambiguous }]));
  assert.deepEqual(alerts(scoped), ["warn"]);
  assert.match(firstScreen(scoped), /대상 범위 미확인/);
  assert.ok(firstScreen(scoped).includes("https://example.org/&lt;x&gt;"));
});

const extras = {
  aiPerformance: { google: null, bing: { totalCitations: 1 } },
  naverSearchAdvisor: { site: "https://example.org/", actions: [] },
  urlInspection: [{ inspectionUrl: "https://example.org/", status: "consistent" }],
  aiReferrals: { totals: { sessions: 1 }, byEngine: [] },
};
const crawl = { start: "https://example.org/", visited: [] };

test("compare lists every input it does not compare, on either side", () => {
  const before = { ...reportOf([]), aiPerformance: extras.aiPerformance, aiReferrals: extras.aiReferrals };
  const after = { ...reportOf([]), ...extras, aiPerformance: undefined, site: { ...reportOf([]).site, crawl } };
  const codes = ["aiPerformance", "naverSearchAdvisor", "urlInspection", "aiReferrals", "site.crawl"];
  for (const [lang, label, message] of [["en", "Inputs not compared", /not compared \(present in: /], ["ko", "비교하지 않은 자료", /전후 비교하지 않았습니다/]]) {
    const result = withLocale(lang, () => compareReports(before, after));
    assert.deepEqual(result.notCompared.map((entry) => entry.code), codes);
    assert.deepEqual(result.notCompared.map((entry) => entry.sides),
      [["before"], ["after"], ["after"], ["before", "after"], ["after"]]);
    for (const entry of result.notCompared) assert.match(entry.message, message);
    const output = withLocale(lang, () => renderComparison(result));
    assert.ok(output.includes(`<h2>${label}</h2>`));
    for (const entry of result.notCompared) assert.ok(output.includes(`<li>${entry.message}</li>`), entry.message);
  }
  // 렌더링 언어가 바뀌면 저장된 문구가 아니라 현재 언어로 표시한다.
  const korean = compareReports(before, after);
  const english = withLocale("en", () => renderComparison(korean));
  assert.match(english, /Naver Search Advisor: not compared \(present in: after\)/);
  assert.match(english, /AI referrals: not compared \(present in: before, after\)/);
});

test("older reports without the extra inputs compare as before", () => {
  const empty = { ...reportOf([]), urlInspection: [] };
  const result = compareReports(reportOf([]), empty);
  assert.deepEqual(result.notCompared, []);
  assert.doesNotMatch(renderComparison(result), /비교하지 않은 자료/);
  const { notCompared, ...saved } = result;
  assert.doesNotThrow(() => renderComparison(saved));
});

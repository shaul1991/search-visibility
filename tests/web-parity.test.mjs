// 웹 체크리스트가 CLI·공용 모듈과 같은 판정을 내는지 확인한다. 외부 네트워크는 쓰지 않는다.
import { imageFindings } from "../skills/seo-orchestrator/scripts/image-content.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import vm from "node:vm";
import { AUDIT_CHECK_HELP, AUDIT_HELP_COPY, auditHelp } from "../skills/seo-orchestrator/scripts/audit-help.mjs";
import { CI_GATE_COPY } from "../skills/seo-orchestrator/scripts/ci-gate-copy.mjs";
import { verifyCommand } from "../skills/seo-orchestrator/scripts/command.mjs";
import { describeIndexing, indexingStatus } from "../skills/seo-orchestrator/scripts/index-status.mjs";
import { LLMS_STATUS_COPY } from "../skills/seo-orchestrator/scripts/llms-status.mjs";
import { PAGE_ACCESS_COPY } from "../skills/seo-orchestrator/scripts/page-access.mjs";
import { CRAWLERS, ROBOTS_BYTES } from "../skills/seo-orchestrator/scripts/robots.mjs";
import { run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { analyzeJsonLd, pageFindings } from "../skills/seo-orchestrator/scripts/structured-data.mjs";
import { runWebAudit } from "../web/audit.mjs";
import worker from "../web/worker.mjs";
import { startHttpFixture } from "./loopback.mjs";

const url = "https://demo.example/";
const LOCALES = ["en", "ko", "ja", "es", "zh"];
const PAGE_LIMIT = 2 * 1024 * 1024;

const audit = (html, { robots = () => new Response("User-agent: *\nAllow: /\nSitemap: https://demo.example/s.xml\n"), llms, page, lang = "en", intent } = {}) => runWebAudit(url, {
  lang, intent,
  fetchImpl: async (requested) => {
    if (requested === url) return page ? page() : new Response(html, { headers: { "content-type": "text/html" } });
    if (requested.endsWith("/robots.txt")) return robots();
    if (llms) return llms(new URL(requested).pathname);
    return new Response("", { status: 404 });
  },
});
const disallow = (...agents) => () => new Response(agents.map((agent) => `User-agent: ${agent}\nDisallow: /\n`).join(""));
const item = (report, label) => report.items.find((entry) => entry.label === label);
const searchItem = (report) => item(report, "Search & AI search crawlers");
const socialItem = (report) => item(report, "Social & messenger crawlers");

const home = async () => (await worker.fetch(new Request("https://visibility.example/"), {}, {})).text();
const inlineScript = (html) => html.match(/<script>\n([\s\S]*?)\n {2}<\/script>/)[1];

// 페이지의 인라인 스크립트를 최소한의 DOM 대역에서 실행한다.
async function openPage({ language = "en", search = "" } = {}) {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const listeners = {};
      elements.set(id, {
        value: "", textContent: "", innerHTML: "", href: "", checked: false, listeners,
        classList: { add() {}, remove() {} },
        addEventListener(type, handler) { listeners[type] = handler; },
      });
    }
    return elements.get(id);
  };
  const context = vm.createContext({
    URLSearchParams,
    location: { search, origin: "https://visibility.example" },
    localStorage: { getItem: () => null, setItem() {} },
    navigator: { languages: [language] },
    history: { replaceState() {} },
    document: { documentElement: {}, getElementById: element, querySelectorAll: () => [] },
  });
  vm.runInContext(inlineScript(await home()), context);
  return { context, element };
}
// API 응답처럼 JSON을 거친 값을 화면에 넘긴다.
const served = (report) => JSON.parse(JSON.stringify(report));

test("the Worker validates CI policy input and returns the policy requested despite cached audits", async t => {
  const originalFetch = globalThis.fetch;
  const originalCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");
  const entries = new Map();
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        match: async request => entries.get(request.url)?.clone(),
        put: async (request, response) => entries.set(request.url, response.clone()),
      },
    },
  });
  const fetched = [];
  globalThis.fetch = async requested => {
    fetched.push(requested);
    if (requested === url) return new Response('<title>CI fixture</title><meta name="robots" content="noindex">', {
      headers: { "content-type": "text/html" },
    });
    return new Response(null, { status: 404 });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalCaches) Object.defineProperty(globalThis, "caches", originalCaches);
    else delete globalThis.caches;
  });

  const query = args => worker.fetch(new Request(`https://visibility.example/api/audit?url=${encodeURIComponent(url)}&lang=en${args}`), {}, {});
  const invalid = await query("&failOn=unknown-rule");
  assert.equal(invalid.status, 400);
  assert.deepEqual(fetched, []);

  const pending = [];
  const request = policy => worker.fetch(new Request(`https://visibility.example/api/audit?url=${encodeURIComponent(url)}&lang=en${policy}`), {}, {
    waitUntil: task => pending.push(task),
  });
  const noindex = await request("&failOn=noindex");
  assert.equal(noindex.status, 200);
  assert.equal((await noindex.json()).ciGate.status, "fail");
  await Promise.all(pending);
  const bots = await request("&failOn=blocked-ai-bots");
  assert.equal(bots.status, 200);
  const { ciGate } = await bots.json();
  assert.equal(ciGate.status, "pass");
  assert.deepEqual(ciGate.rules, ["blocked-ai-bots"]);
  await Promise.all(pending);
  const unselected = await query("");
  assert.equal(unselected.status, 200);
  assert.equal((await unselected.json()).ciGate, undefined);
  const threshold = await request("&minScore=80&format=sarif");
  assert.equal(threshold.status, 200);
  const gated = await threshold.json();
  assert.equal(gated.ciScore.value, 33);
  assert.equal(gated.ciGate.reason, "below-min-score");
  assert.equal(gated.sarif.runs[0].results[0].ruleId, "min-score");
  const drafts = await query("&generate=llms.txt");
  assert.equal(drafts.status, 200);
  assert.deepEqual((await drafts.json()).generation.warnings.map(row => row.code), ["page-noindex", "no-publishable-pages"]);
});

test("a checklist share link restores the CI policy and localizes the result and fix prompt", async () => {
  const report = await audit('<title>CI fixture</title><meta name="robots" content="noindex">');
  for (const language of LOCALES) {
    const { context, element } = await openPage({ language, search: "?failOn=noindex" });
    context.renderReport(served(report));
    const markup = element("results").innerHTML;
    const copy = CI_GATE_COPY[language];
    assert.match(markup, /data-ci-rule="noindex" checked/);
    assert.ok(markup.includes(copy.title), language);
    assert.ok(markup.includes(copy.status.fail), language);
    assert.ok(markup.includes(copy.prompt), language);
    assert.match(markup, /--fail-on noindex/);
  }
});

test("the checklist and its fix prompt show image findings in all five languages", async () => {
  const report = await audit('<main><h1>Poster</h1><img src="/poster.png"></main>');
  for (const language of LOCALES) {
    const { context, element } = await openPage({ language });
    context.renderReport(served(report));
    const screen = element("results").innerHTML;
    const [warning, counts] = imageFindings(report.images, language);
    assert.equal(screen.split(warning.detail).length - 1, 2, `${language}: row and prompt`);
    assert.ok(screen.includes(warning.label) && screen.includes(counts.detail), language);
  }
});

test("audit rows, crawler roles, scores, and CI checks expose usage help in all five languages", async () => {
  const report = await audit('<title>Audit help fixture</title><link rel="canonical" href="https://demo.example/"><meta name="robots" content="noindex"><meta property="og:image" content="https://demo.example/photo.png">');
  const blocked = await audit("", { page: () => new Response(null, { status: 403 }), robots: () => new Response(null, { status: 403 }) });
  for (const result of [report, blocked]) {
    assert.ok(result.items.every(item => item.checkId !== "general" && result.checkHelp[item.checkId]?.text));
  }
  for (const [key, entry] of Object.entries(AUDIT_CHECK_HELP)) {
    for (const language of LOCALES) assert.ok(entry[language]?.trim(), `${key}: ${language}`);
    if (entry.source) assert.equal(new URL(entry.source).protocol, "https:");
  }
  const legacy = { ...report, items: report.items.map(({ checkId, ...item }) => item) };
  for (const language of LOCALES) {
    const { context, element } = await openPage({ language, search: "?failOn=noindex" });
    for (const data of [report, legacy, blocked]) {
      context.renderReport(served(data));
      const screen = element("results").innerHTML;
      assert.match(screen, /<details class="audit-help" data-check-help="http-status"><summary aria-label=/);
      assert.match(screen, /data-check-help="crawler-ai-search"/);
      assert.match(screen, /data-check-help="ci-score"/);
      assert.match(screen, /data-check-help="noindex"/);
      assert.ok(screen.includes(AUDIT_HELP_COPY[language].label), language);
      assert.ok(screen.includes(auditHelp("http-status", language).text), language);
      for (const row of screen.matchAll(/<li class="check-row">([\s\S]*?)<\/li>/g)) {
        assert.match(row[1], /data-check-help="(?!general")/);
      }
    }
  }
});

test("the checklist shows access denial without suggesting an llms.txt file when it could not be verified", async () => {
  const failedBody = new ReadableStream({ start(controller) { controller.error(new Error("Fixture body failure")); } });
  const blocked = await audit("<title>Fixture</title>", { llms: path => path === "/llms.txt"
    ? new Response(failedBody, { status: 403 }) : new Response(null, { status: 404 }) });
  assert.deepEqual(blocked.llms.map(({ status, level, present }) => [status, level, present]), [[403, "WARN", false], [404, "INFO", false]]);
  const absent = await audit("<title>Fixture</title>", { llms: path => new Response(null, { status: path === "/llms.txt" ? 404 : 410 }) });
  const unverified = await audit("<title>Fixture</title>", { llms: path => {
    if (path === "/llms.txt") return Response.redirect(`${url}missing`);
    if (path === "/missing") return new Response(null, { status: 404 });
    throw new Error("Fixture network failure");
  } });
  assert.deepEqual(unverified.llms.map(({ status, level }) => [status, level]), [[404, "WARN"], [null, "INFO"]]);

  for (const language of LOCALES) {
    const { context, element } = await openPage({ language });
    const copy = LLMS_STATUS_COPY[language];
    context.renderReport(served(blocked));
    const markup = element("results").innerHTML;
    assert.ok(markup.includes(`HTTP 403 · ${copy.forbidden}`), language);
    assert.ok(markup.includes(`HTTP 404 · ${copy.missing}`), language);
    const blockedPrompt = context.buildAiPrompt(served(blocked), language);
    assert.ok(blockedPrompt.includes(`${copy.checkAccess} /llms.txt (HTTP 403)`), language);
    assert.ok(!blockedPrompt.includes(copy.addOptional), language);
    const unverifiedPrompt = context.buildAiPrompt(served(unverified), language);
    assert.ok(unverifiedPrompt.includes(`${copy.checkAccess} /llms.txt (HTTP 404), /llms-full.txt`), language);
    assert.ok(!unverifiedPrompt.includes(copy.addOptional), language);
    const absentPrompt = context.buildAiPrompt(served(absent), language);
    assert.ok(absentPrompt.includes(copy.addOptional), language);
    assert.ok(!absentPrompt.includes(copy.checkAccess), language);
  }
});

test("HTML on the exact llms file paths is a failure with SPA routing guidance in every language", async () => {
  const shell = '<!doctype html><html><head><title>SPA fixture</title></head><body><div id="app"></div></body></html>';
  const requested = [];
  const paths = ["/llms.txt", "/llms-full.txt"];
  const unreadable = () => new ReadableStream({ start(controller) { controller.error(new Error("Fixture body failure")); } });
  const report = await audit(shell, { llms: path => {
    requested.push(path);
    // Preserve the observed HTTP status when the response headers establish the format.
    return path === paths[0] ? new Response(unreadable(), { headers: { "content-type": "text/html" } })
      : new Response('<!-- fallback -->' + shell, { headers: { "content-type": "text/plain" } });
  } });
  assert.deepEqual(requested.sort(), [...paths].sort());
  assert.deepEqual(report.llms.map(({ status, level, present, reason }) => [status, level, present, reason]),
    paths.map(() => [200, "FAIL", false, "html-response"]));

  const mixed = await audit(shell, { llms: path => path === paths[0]
    ? new Response(shell, { headers: { "content-type": "application/xhtml+xml" } })
    : new Response(shell, { headers: { "content-type": "text/html", "cf-mitigated": "challenge" } }) });
  assert.deepEqual(mixed.llms.map(({ level, reason }) => [level, reason]),
    [["FAIL", "html-response"], ["WARN", "access-challenge"]]);
  const valid = await audit(shell, { llms: () => new Response("# Docs\n\n> Summary\n\n<div>Note</div>", { headers: { "content-type": "text/markdown" } }) });
  assert.ok(valid.llms.every(file => file.present && file.level === "PASS"));

  for (const language of LOCALES) {
    const { context, element } = await openPage({ language });
    const copy = LLMS_STATUS_COPY[language];
    context.renderReport(served(report));
    const markup = element("results").innerHTML;
    for (const path of paths) {
      const row = markup.split('<li class="check-row">').find(part => part.startsWith('<span><span class="badge badge-FAIL">FAIL</span>') && part.includes(`class="check-label">${path}<`));
      assert.ok(row?.includes(`HTTP 200 · ${copy.htmlResponse}`), `${language} ${path}`);
    }
    const prompt = context.buildAiPrompt(served(report), language);
    assert.ok(prompt.includes(`${copy.fixHtml} /llms.txt (HTTP 200), /llms-full.txt (HTTP 200)`), language);
    assert.ok(!prompt.includes(copy.addOptional) && !prompt.includes(copy.checkAccess), language);
    const mixedPrompt = context.buildAiPrompt(served(mixed), language);
    assert.ok(mixedPrompt.includes(`${copy.fixHtml} /llms.txt (HTTP 200)`), language);
    assert.ok(mixedPrompt.includes(`${copy.checkAccess} /llms-full.txt (HTTP 200)`), language);
  }
});

test("unavailable page responses never supply content findings or an overall score", async () => {
  const html = '<title>Attention Required! | Cloudflare</title><meta name="robots" content="noindex"><h1>Only the gateway blocked this request</h1>';
  const blocked = await runWebAudit(url, {
    lang: "en", failOn: ["noindex", "missing-canonical", "blocked-ai-bots"], severity: "error",
    fetchImpl: async requested => requested === url ? new Response(html, {
      status: 403, headers: { "content-type": "text/html", "x-robots-tag": "noindex", link: '<https://fixture.example/>; rel="canonical"' },
    }) : new Response(null, { status: 403 }),
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.score, null);
  assert.deepEqual(blocked.pageAccess, { reason: "page-http-error", httpStatus: 403 });
  assert.deepEqual(blocked.indexing.blocks, []);
  assert.deepEqual(blocked.canonical, { html: [], header: [] });
  assert.deepEqual(blocked.hreflang.sourcesRead, []);
  assert.equal(blocked.preview, null);
  assert.equal(blocked.structuredData, null);
  assert.equal(blocked.robots.fetch.state, "access-denied");
  assert.equal(blocked.robots.fetch.status, 403);
  assert.ok(blocked.crawlerUnverified.every(bot => bot.allowed === null));
  assert.equal(blocked.crawlerMatrix.length, 0);
  assert.deepEqual(blocked.llms.map(file => file.status), [403, 403]);
  assert.ok(blocked.items.every(({ category }) => ["access", "crawlers", "llms"].includes(category)));
  assert.equal(blocked.ciGate.score.value, null);
  assert.equal(blocked.ciGate.status, "fail");
  assert.ok(blocked.ciGate.checks.every(({ status }) => status === "unverified"));
  assert.deepEqual(blocked.ciGate.findings.map(({ detail }) => detail), ["HTTP 403 · The page content could not be verified"]);

  const healthy = await audit(html);
  assert.ok(Number.isInteger(healthy.score));
  assert.equal(healthy.preview.title, "Attention Required! | Cloudflare");
  assert.equal(healthy.indexing.blocks[0].directive, "noindex");
  for (const status of [404, 429, 503]) {
    const response = await audit(html, { page: () => new Response(html, { status }) });
    assert.equal(response.status, status);
    assert.equal(response.score, null);
    assert.equal(response.preview, null);
    assert.deepEqual(response.indexing.blocks, []);
  }
  const challenge = await audit(html, { page: () => new Response(html, { headers: { "cf-mitigated": "challenge" } }) });
  assert.equal(challenge.pageAccess.reason, "page-access-challenge");
  assert.equal(challenge.score, null);
  assert.equal(challenge.ciRules.noindex.status, "unverified");
  const empty = await audit("", { page: () => new Response(null, { status: 204 }) });
  assert.equal(empty.pageAccess.reason, "page-content-unavailable");
  assert.equal(empty.score, null);

  // Pages can briefly be ahead of the Worker. Its old 403 shape also contained error HTML findings.
  const old = { ...healthy, status: 403 };
  for (const language of LOCALES) {
    const { context, element } = await openPage({ language });
    for (const report of [blocked, old]) {
      const copy = PAGE_ACCESS_COPY[language];
      context.renderReport(served(report));
      const screen = element("results").innerHTML;
      assert.ok(screen.includes(copy.scoreUnavailable), language);
      assert.doesNotMatch(screen, /\/ 100|Attention Required!|Only the gateway blocked this request|noindex, nofollow/);
      const prompt = context.buildAiPrompt(served(report), language);
      assert.ok(prompt.includes(copy.retry), language);
      assert.doesNotMatch(prompt.split("\n").slice(0, -1).join("\n"), /Attention Required!|Only the gateway blocked this request|noindex|\/100/);
    }
  }
});

test("a checklist share link restores a score threshold and uses it in the copied verification command", async () => {
  const report = await audit('<title>CI fixture</title><link rel="canonical" href="https://demo.example/">');
  const { context, element } = await openPage({ language: "en", search: "?minScore=80" });
  context.renderReport(served(report));
  const markup = element("results").innerHTML;
  assert.match(markup, /id="ci-min-score"[^>]+value="80"/);
  assert.match(markup, /CI rule score[^<]+100\/100/);
  assert.match(markup, /--ci --min-score 80/);
  assert.match(markup, /Download SARIF/);
});

test("a merged noindex header after an AI bot scope stays unverified while separate headers confirm it", async t => {
  const html = "<title>Header scope fixture</title>";
  const directives = ["GPTBot: noarchive", "noindex"];
  const { origin } = await startHttpFixture(t, requested => requested.pathname === "/" ? {
    headers: { "content-type": "text/html", "x-robots-tag": directives }, body: html,
  } : { status: 404 });
  const cli = await run(origin + "/", { expectIndexable: true });
  const web = await audit(html, { page: () => new Response(html, {
    headers: [["content-type", "text/html"], ...directives.map(value => ["x-robots-tag", value])],
  }) });
  assert.deepEqual(cli.ciRules.noindex, { status: "fail", reason: "indexing-directive", values: ["robots"] });
  assert.deepEqual(web.ciRules.noindex, { status: "unverified", reason: "indexing-evidence-incomplete", values: [] });
});

test("the web judges the shared crawler table and keeps each bot's severity", async () => {
  const report = await audit("<title>x</title>");
  assert.deepEqual(report.crawlerMatrix.map(({ agent, role, level }) => [agent, role, level]), CRAWLERS.map(({ agent, role, level }) => [agent, role, level]));
  for (const field of ["agent", "role", "level", "label", "decision", "allowed", "basis", "rule"]) assert.ok(field in report.crawlerMatrix[0], field);
  const unread = await audit("<title>x</title>", { robots: () => new Response("", { status: 503 }) });
  assert.equal(unread.crawlerUnverified.length, CRAWLERS.length);
  assert.ok(unread.crawlerUnverified.every((bot) => bot.level && bot.allowed === null));
  assert.deepEqual([searchItem(unread).level, socialItem(unread).level], ["INFO", "INFO"]);
});

test("blocked bots get the shared level: FAIL for Googlebot and Twitterbot, WARN for user requests and grounding, none for training", async () => {
  const major = await audit("<title>x</title>", { robots: disallow("Googlebot", "Twitterbot") });
  assert.equal(searchItem(major).level, "FAIL");
  assert.match(searchItem(major).detail, /Blocked bots: Googlebot, Applebot \(/);
  assert.equal(socialItem(major).level, "FAIL");
  assert.match(socialItem(major).detail, /Blocked bots: Twitterbot/);
  for (const agent of ["ChatGPT-User", "Google-Extended", "DuckDuckBot", "MistralAI-Index"]) {
    const report = await audit("<title>x</title>", { robots: disallow(agent) });
    assert.deepEqual([searchItem(report).level, socialItem(report).level], ["WARN", "PASS"], agent);
    assert.ok(searchItem(report).detail.includes(agent), agent);
  }
  const training = await audit("<title>x</title>", { robots: disallow("GPTBot", "meta-externalagent") });
  assert.deepEqual([searchItem(training).level, socialItem(training).level], ["PASS", "PASS"]);
});

test("the AI prompt lists blocked search, AI search and user-request bots only", async () => {
  const report = await audit("<title>x</title>", { robots: disallow("ChatGPT-User", "OAI-SearchBot", "Google-Extended", "Twitterbot", "GPTBot") });
  const { context } = await openPage();
  for (const [lang, start] of [["en", "- Review robots.txt"], ["ko", "- robots.txt 확인"], ["ja", "- robots.txt を確認"], ["es", "- Revisa robots.txt"], ["zh", "- 检查 robots.txt"]]) {
    const line = context.buildAiPrompt(served(report), lang).split("\n").find((entry) => entry.startsWith(start));
    assert.ok(line.endsWith("OAI-SearchBot, ChatGPT-User"), `${lang}: ${line}`);
  }
});

test("a robots.txt 3xx without Location is a redirect state, as in the CLI", async (t) => {
  const report = await audit("<title>x</title>", { robots: () => new Response(null, { status: 302 }) });
  assert.deepEqual([report.robots.fetch.state, report.robots.fetch.status], ["redirect", 302]);
  assert.equal(item(report, "robots.txt").level, "WARN");
  assert.match(item(report, "robots.txt").detail, /HTTP 302 · Redirect not resolved/);
  assert.match(item(report, "robots.txt").detail, /no verified documentation specific to HTTP 302/);
  const fixture = await startHttpFixture(t, (requested) => (requested.pathname === "/robots.txt"
    ? { status: 302 } : { status: requested.pathname === "/" ? 200 : 404, headers: { "content-type": "text/html" }, body: "<title>x</title>" }));
  assert.equal((await run(`${fixture.origin}/`)).robots.fetch.state, "redirect");
});

test("a page 3xx without Location is reported instead of failing the audit", async () => {
  const report = await audit("", { page: () => new Response(null, { status: 302 }) });
  assert.equal(report.status, 302);
  assert.equal(item(report, "HTTP status").level, "WARN");
  assert.equal(item(report, "Redirects").level, "INFO");
  assert.match(item(report, "Redirects").detail, /no Location header/);
  assert.equal(report.indexing.verdict, "unverified");
  assert.match(report.indexing.title, /HTTP 302/);
});

test("redirects with a Location are still validated on every hop", async () => {
  await assert.rejects(audit("", { page: () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/admin" } }) }), /blocked/);
  await assert.rejects(audit("", { page: () => new Response(null, { status: 302, headers: { location: url } }) }), /Too many redirects/);
});

test("robots.txt beyond 500 KiB is not read and the result says so", async () => {
  const filler = (bytes) => "# padding line\n".repeat(Math.ceil(bytes / 15));
  const rules = (bytes) => () => new Response(`User-agent: *\nAllow: /\n${filler(bytes)}User-agent: Googlebot\nDisallow: /\n`);
  // 500~512 KiB 사이와 그보다 큰 파일 모두 같은 상한을 적용한다.
  for (const size of [ROBOTS_BYTES + 100, 900 * 1024]) {
    const report = await audit("<title>x</title>", { robots: rules(size) });
    assert.equal(report.robots.fetch.truncated, true, String(size));
    assert.equal(report.crawlerMatrix.find((bot) => bot.agent === "Googlebot").allowed, true);
    assert.match(item(report, "robots.txt").detail, /Content beyond 500 KiB was not read/);
  }
  const small = await audit("<title>x</title>", { robots: rules(1000) });
  assert.equal(small.robots.fetch.truncated, undefined);
  assert.equal(small.crawlerMatrix.find((bot) => bot.agent === "Googlebot").allowed, false);
});

const oversized = "x".repeat(PAGE_LIMIT);
const absentLabels = [
  "Page title (<title>)", "Meta description", "<h1>", "Canonical", "hreflang", "og:title", "og:description", "og:image", "og:url",
  "twitter:card", "twitter:title", "twitter:image", "theme-color", "JSON-LD", "viewport", "favicon", "apple-touch-icon", "Web Manifest", "Site Verification Meta",
];

test("a truncated page reports everything it did not find as unverified", async () => {
  const hidden = `<title>Hidden after the limit</title><meta name="description" content="d"><meta name="robots" content="noindex"><link rel="canonical" href="${url}"></head><body><h1>H</h1>`;
  const report = await audit(`<html><head><!--${oversized}-->${hidden}`);
  assert.equal(report.truncated, true);
  const size = item(report, "Page size limit");
  assert.deepEqual([size.category, size.level], ["access", "WARN"]);
  assert.match(size.detail, /2 MiB audit limit, so only the first part was read/);
  for (const label of absentLabels) {
    const found = report.items.filter((entry) => entry.label === label);
    assert.equal(found.length, 1, label);
    assert.equal(found[0].level, "INFO", label);
    assert.match(found[0].detail, /Unverified, page truncated/, label);
  }
  assert.deepEqual([report.indexing.state, report.indexing.verdict, report.indexing.bodyComplete], ["unverified", "unverified", false]);
  assert.match(report.indexing.title, /page was truncated/);
  assert.match(report.indexing.note, /Only the first part of the page was read/);
  assert.equal(item(report, "Indexing directive").level, "INFO");
  assert.equal(item(report, "Indexability (robots / X-Robots-Tag)"), undefined);
  assert.equal(report.counts.FAIL, 0);
  const ko = await audit(`<html><head><!--${oversized}-->`, { lang: "ko" });
  assert.match(item(ko, "<h1>").detail, /미확인\(페이지 잘림\)/);
  assert.match(ko.indexing.title, /페이지가 잘려/);
});

test("what a truncated page did show is still judged, and the cut JSON-LD block is not a syntax error", async () => {
  const head = '<title>Truncated fixture page title</title><meta name="robots" content="noindex"><meta property="og:image" content="http://demo.example/a.png">'
    + '<link rel="canonical" href="/relative"><script type="application/ld+json">{"@type":"WebSite","name":"n","url":"https://demo.example/"}</script>';
  const report = await audit(`<head>${head}</head><body><h1>Heading</h1><script type="application/ld+json">{"@type":"Event","name":"${oversized}"}</script>`);
  assert.equal(report.truncated, true);
  assert.equal(item(report, "Page title (<title>)").level, "PASS");
  assert.equal(item(report, "<h1>").level, "PASS");
  assert.equal(item(report, "og:image").level, "WARN");
  assert.equal(item(report, "Canonical").level, "WARN");
  assert.equal(report.indexing.verdict, "unintended-block");
  assert.equal(item(report, "Indexing directive").level, "FAIL");
  assert.deepEqual(report.structuredData.blocks.map((block) => block.state), ["checked"]);
  assert.equal(item(report, "JSON-LD #2"), undefined);
  assert.match(item(report, "JSON-LD").detail, /cut off at the audit limit and was not judged/);
  assert.ok(!report.items.some((entry) => /Invalid JSON/.test(entry.detail)));
});

test("a title, heading or only JSON-LD block cut by the limit is unverified and leaves no marker", async () => {
  for (const [html, label] of [
    [`<head><title>Partial ${oversized}`, "Page title (<title>)"],
    [`<body><h1>Partial ${oversized}`, "<h1>"],
    [`<head><script type="application/ld+json">{"name":"${oversized}`, "JSON-LD"],
  ]) {
    const report = await audit(html);
    const found = report.items.filter((entry) => entry.label === label);
    assert.ok(found.length && found.every((entry) => entry.level === "INFO"), label);
    assert.ok(found.some((entry) => /Unverified, page truncated/.test(entry.detail)), label);
    assert.ok(!JSON.stringify(report).includes("sv-cut"), label);
    assert.deepEqual(report.structuredData.blocks, []);
  }
});

test("truncation withholds hreflang self-reference and exclusion-intent verdicts", async () => {
  const report = await audit(`<head><link rel="alternate" hreflang="ko" href="${url}ko"></head><body>${oversized}`, { intent: "exclude" });
  assert.equal(item(report, "hreflang").level, "INFO");
  assert.equal(item(report, "hreflang self").level, "INFO");
  assert.match(item(report, "hreflang self").detail, /Unverified, page truncated/);
  assert.equal(item(report, "hreflang x-default"), undefined);
  assert.ok(!report.hreflang.findings.some((finding) => ["missing-self", "x-default"].includes(finding.code)));
  assert.equal(report.indexing.verdict, "unverified");
  assert.equal(item(report, "Exclusion intent"), undefined);
});

test("a page exactly at the limit is complete and keeps the normal verdicts", async () => {
  const frame = "<head></head><body><!---->";
  const report = await audit(`<head></head><body><!--${"x".repeat(PAGE_LIMIT - frame.length)}-->`);
  assert.equal(report.truncated, false);
  assert.equal(item(report, "Page size limit"), undefined);
  assert.equal(item(report, "Page title (<title>)").level, "FAIL");
  assert.equal(item(report, "<h1>").level, "WARN");
  assert.equal(report.indexing.verdict, "open");
  assert.equal("bodyComplete" in report.indexing, false);
});

test("indexing status needs a complete body before it says no exclusion exists", () => {
  const cut = indexingStatus({ rules: [], intent: "index", httpStatus: 200, bodyComplete: false });
  assert.deepEqual([cut.state, cut.verdict], ["unverified", "unverified"]);
  assert.match(describeIndexing(cut, "ko").title, /페이지가 잘려/);
  assert.match(describeIndexing(cut, "ko").note, /앞부분만 읽어/);
  assert.match(describeIndexing(cut, "en").title, /truncated/);
  const failed = indexingStatus({ rules: [], httpStatus: 503, bodyComplete: false });
  assert.match(describeIndexing(failed, "en").title, /HTTP 503/);
  const found = indexingStatus({ rules: [{ scope: "robots", value: "noindex", source: "meta" }], intent: "exclude", bodyComplete: false });
  assert.equal(found.verdict, "intended-exclusion");
  assert.equal(indexingStatus({ rules: [] }).verdict, "open");
});

test("page-level JSON-LD findings come from the shared module", async () => {
  const none = await audit("<title>x</title>");
  assert.deepEqual(none.items.filter((entry) => entry.category === "structuredData").map(({ level, label, detail }) => ({ level, item: label, detail })),
    pageFindings(analyzeJsonLd([]), 0, "en"));
  assert.equal(item(none, "JSON-LD").level, "INFO");
  const event = '{"@type":"Event","name":"Show","startDate":"2027-01-01","image":"i","eventStatus":"s","location":{"name":"Hall","address":"Road"}}';
  const two = await audit(`<script type="application/ld+json">${event}</script>`.repeat(2), { lang: "ko" });
  assert.equal(item(two, "Event 개수").level, "WARN");
  assert.equal(item(two, "Event 지역").level, "INFO");
});

test("missing hreflang declarations are reported as not found, not as fine", async () => {
  const en = item(await audit("<title>x</title>"), "hreflang");
  assert.equal(en.level, "INFO");
  assert.match(en.detail, /No declarations found in this response's HTML <head> or HTTP Link header · Scope: .*Sitemaps and counterpart pages were not checked/);
  assert.doesNotMatch(en.detail, /fine/);
  const ko = item(await audit("<title>x</title>", { lang: "ko" }), "hreflang");
  assert.match(ko.detail, /HTML <head>와 HTTP Link 헤더에서 선언을 찾지 못했습니다 · 확인 범위/);
  assert.doesNotMatch(ko.detail, /정상/);
});

const hostile = "https://demo.example/a&true;true|true$(echo pwned)`echo pwned`?q=1&r=$HOME \"x\" \\y !z";

test("the served page parses and builds the verification command with the shared function", async () => {
  const script = inlineScript(await home());
  assert.doesNotThrow(() => new vm.Script(script));
  assert.equal(script.split("npx search-visibility").length - 1, 1, "one command implementation");
  // 바깥 값 없이 단독으로 실행되어야 한다.
  const source = script.slice(script.indexOf("const verifyCommand = "), script.indexOf("const COPY = {"));
  const isolated = vm.runInNewContext(`${source}\nverifyCommand`);
  for (const target of [url, `${url}p?a=1&b=2`, hostile]) {
    for (const lang of LOCALES) {
      for (const excluded of [false, true]) assert.equal(isolated(target, lang, excluded), verifyCommand(target, lang, excluded));
    }
  }
  const report = served(await audit("<title>x</title>", { intent: "exclude" }));
  const { context } = await openPage();
  for (const lang of LOCALES) {
    const prompt = context.buildAiPrompt({ ...report, finalUrl: hostile }, lang);
    assert.equal(prompt.split("\n").at(-1), verifyCommand(hostile, lang, true), lang);
  }
});

test("a POSIX shell reads the verification URL as exactly one argument", { skip: process.platform === "win32" }, () => {
  const command = verifyCommand(hostile, "en", true);
  const prefix = "npx search-visibility ";
  assert.ok(command.startsWith(prefix));
  // npx는 실행하지 않고 인수만 출력한다.
  const output = execFileSync("sh", ["-c", `printf '%s\\n' ${command.slice(prefix.length)}`], { encoding: "utf8" });
  const [target, ...flags] = output.split("\n").slice(0, -1);
  assert.deepEqual(flags, ["--crawl", "--max-pages", "40", "--fail-on-findings", "--expect-excluded", "--lang", "en"]);
  assert.equal(`${prefix}"${target}"`, command.slice(0, prefix.length + target.length + 2));
  assert.equal(decodeURIComponent(target), hostile);
});

test("the checklist links to import and compare in the selected language", async () => {
  const html = await home();
  assert.match(html, /<a class="btn-outline" id="import-link" href="\/import\/\?lang=en">/);
  const { context, element } = await openPage({ language: "ko-KR" });
  assert.equal(element("import-link").href, "/import/?lang=ko");
  for (const lang of LOCALES) {
    element("lang-select").listeners.change({ target: { value: lang } });
    assert.equal(element("import-link").href, `/import/?lang=${lang}`);
    for (const id of ["import-title", "import-sub", "import-link"]) assert.ok(element(id).textContent, `${lang} ${id}`);
    const sentence = element("import-sub").textContent;
    for (const name of ["Search Console", "Google", "Bing", "report.json"]) assert.ok(sentence.includes(name), `${lang} ${name}`);
    assert.equal(sentence, vm.runInContext(`COPY.${lang}.importSub`, context));
  }
});

test("the page explains truncation in every language", async () => {
  const report = served(await audit(`<head><!--${oversized}`));
  const complete = served(await audit("<title>x</title>"));
  const { context, element } = await openPage();
  for (const lang of LOCALES) {
    element("lang-select").listeners.change({ target: { value: lang } });
    const copy = (key) => context.esc(vm.runInContext(`COPY.${lang}.${key}`, context));
    context.renderReport(report);
    assert.ok(element("results").innerHTML.includes(copy("truncatedNote")), lang);
    assert.ok(element("results").innerHTML.includes(`<h2>${copy("indexTitles.truncated")}</h2>`), lang);
    context.renderReport(complete);
    assert.ok(!element("results").innerHTML.includes(copy("truncatedNote")), lang);
  }
});

test("the Worker redirects the import screen to the static site and lists it in llms.txt", async () => {
  const get = (path) => worker.fetch(new Request(`https://visibility.example${path}`), {}, {});
  for (const [path, location] of [
    ["/import", "https://search-visibility.js.org/import/"],
    ["/import/", "https://search-visibility.js.org/import/"],
    ["/import?lang=ja", "https://search-visibility.js.org/import/?lang=ja"],
    ["/import/?lang=zh", "https://search-visibility.js.org/import/?lang=zh"],
    ["/import/?lang=%0d%0aX:1", "https://search-visibility.js.org/import/?lang=%0D%0AX%3A1"],
  ]) {
    const response = await get(path);
    assert.deepEqual([response.status, response.headers.get("location")], [302, location], path);
  }
  // v1.10.1: Worker가 다른 호스트로 열려도 llms.txt는 공식 도메인을 안내한다.
  assert.match(await (await get("/llms.txt")).text(), /\[Import & Compare\]\(https:\/\/search-visibility\.js\.org\/import\/\)/);
});

// 확장이 CLI·웹과 같은 공용 판정을 쓰는지 확인한다. 네트워크는 가짜 fetch와 127.0.0.1만 사용한다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import * as evaluator from "../extension/evaluator.mjs";
import { auditHelp, findingHelpKey, renderAuditHelp } from "../extension/audit-help.mjs";
import { CI_RULES, CI_SEVERITIES, applyCiSeverity, ciGateSarif, ciPageFindings, evaluateCiGate } from "../extension/ci-gate.mjs";
import { CI_GATE_COPY, renderCiGate } from "../extension/ci-gate-copy.mjs";
import { LLMS_STATUS_COPY, localizeLlmsItems } from "../extension/llms-status.mjs";
import { describePageAccess, PAGE_ACCESS_COPY } from "../extension/page-access.mjs";
import { ROADMAP_COPY, renderDrafts } from "../extension/roadmap-copy.mjs";
import { renderSocialPreview } from "../extension/social-preview.mjs";
import { buildMarkdownReport, buildStandaloneHtmlReport, createSnapshotRecord, diffSnapshots, downloadTextFile, EXPORT_COPY, normalizeSnapshotKey, renderSnapshotDiff } from "../extension/popup-export.mjs";
import { BOT_VIEW_COPY, compareBotView, renderBotViewGap } from "../extension/bot-view-gap.mjs";
import { addPlaylistPrompt, buildClippedObservationsExport, buildObservationRecord, CLIP_EXPORT_FILENAME, CLIPPER_COPY, collectAiClip, detectAiEngine, detectAiPlatform, forgetPlaylistLaunch, pickClipQuery, PLAYLIST_MAX, readPlaylistLaunches, rememberPlaylistLaunch, renderCitationClipper, renderPromptPlaylist } from "../extension/citation-clipper.mjs";
import { BADGE_COPY, buildBadgeMarkdown } from "../extension/badge-svg.mjs";
import { buildMonitorWorkflow, MONITOR_COPY } from "../extension/monitor-template.mjs";
import { verifyCommand } from "../skills/seo-orchestrator/scripts/command.mjs";
import { auditLlms } from "../skills/seo-orchestrator/scripts/llms-audit.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { CRAWLERS, CRAWLER_SCOPE_NOTES, ROBOTS_BYTES } from "../skills/seo-orchestrator/scripts/robots.mjs";
import { run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { analyzeJsonLd, pageFindings } from "../skills/seo-orchestrator/scripts/structured-data.mjs";
import { runWebAudit } from "../web/audit.mjs";
import worker from "../web/worker.mjs";
import { startHttpFixture } from "./loopback.mjs";

const { buildExtensionPrompt, evaluatePageSnapshot, evaluateSelectedAudit, INDEX_TITLES, SUPPORTED_LANGS } = evaluator;
const origin = "https://demo.example";
const popupSource = readFileSync(new URL("../extension/popup.mjs", import.meta.url), "utf8");
const popupHtml = readFileSync(new URL("../extension/popup.html", import.meta.url), "utf8");

const SEARCH_LABEL = "Search & AI search crawlers";
const SOCIAL_LABEL = "Social & messenger crawlers";
const blocking = (...agents) => ({ status: 200, body: agents.map((agent) => `User-agent: ${agent}\nDisallow: /\n`).join("\n") });
const audit = (extra = {}, lang = "en", options) => evaluatePageSnapshot({
  url: `${origin}/docs`, title: "Extension parity fixture page", meta: {}, robots: { status: 404 }, ...extra,
}, lang, options);
const labelled = (report, label) => report.items.filter((item) => item.label === label);
const group = (report, label) => {
  const items = labelled(report, label);
  assert.equal(items.length, 1, label);
  return items[0];
};
const plain = (value) => JSON.parse(JSON.stringify(value));

test("the extension judges every shared crawler with the shared role and level", () => {
  const report = audit({ robots: { status: 200, body: "User-agent: *\nAllow: /\n" } });
  assert.deepEqual(report.crawlerMatrix.map(({ agent, role, level }) => [agent, role, level]),
    CRAWLERS.map(({ agent, role, level }) => [agent, role, level]));
  assert.deepEqual(audit({}, "ko").crawlerMatrix.map((bot) => bot.label), CRAWLERS.map((bot) => bot.ko));
  assert.deepEqual(audit({ robots: { status: 503 } }).crawlerUnverified.map((bot) => bot.agent), CRAWLERS.map((bot) => bot.agent));
  assert.deepEqual([group(report, SEARCH_LABEL).level, group(report, SOCIAL_LABEL).level], ["PASS", "PASS"]);

  for (const bot of CRAWLERS) {
    const blocked = audit({ robots: blocking(bot.agent) });
    const social = bot.role === "social";
    const expected = bot.level === "INFO" ? "PASS" : bot.level;
    const own = group(blocked, social ? SOCIAL_LABEL : SEARCH_LABEL);
    assert.equal(own.level, expected, bot.agent);
    assert.equal(own.category, social ? "social" : "crawlers", bot.agent);
    if (expected !== "PASS") assert.match(own.detail, new RegExp(`Blocked bots: .*${bot.agent}.*Inspected path /docs`), bot.agent);
    assert.equal(group(blocked, social ? SEARCH_LABEL : SOCIAL_LABEL).level, "PASS", bot.agent);
  }
});

test("crawler groups report unread rules as unverified and a missing file as unrestricted", () => {
  const unread = audit({ robots: { status: 503 } });
  for (const label of [SEARCH_LABEL, SOCIAL_LABEL]) {
    assert.equal(group(unread, label).level, "INFO");
    assert.match(group(unread, label).detail, /^Unverified/);
    assert.equal(group(audit(), label).level, "PASS");
    assert.match(group(audit(), label).detail, /robots\.txt is missing \(HTTP 404\)/);
  }
});

test("crawler group items match the web checklist for the same robots.txt", async () => {
  const url = `${origin}/docs`;
  const cases = [
    blocking("Googlebot", "Twitterbot"), blocking("ChatGPT-User", "Discordbot"), blocking("Google-Extended", "GPTBot"),
    { status: 200, body: "User-agent: *\nAllow: /\n" }, { status: 404, body: "" }, { status: 503, body: "" },
  ];
  for (const robots of cases) {
    for (const lang of ["en", "ko"]) {
      const web = await runWebAudit(url, {
        lang,
        fetchImpl: async (requested) => (requested === url ? new Response("<title>Parity</title>", { headers: { "content-type": "text/html" } })
          : requested.endsWith("/robots.txt") ? new Response(robots.body, { status: robots.status }) : new Response("", { status: 404 })),
      });
      const labels = lang === "ko" ? ["검색·AI 검색 크롤러", "SNS·메신저 크롤러"] : [SEARCH_LABEL, SOCIAL_LABEL];
      const extension = audit({ robots }, lang);
      for (const label of labels) assert.deepEqual(group(extension, label), group(web, label), `${lang} ${robots.status} ${label}`);
    }
  }
});

test("crawler group levels match the CLI rows for the same robots.txt", async (t) => {
  const agents = ["Googlebot", "ChatGPT-User", "Google-Extended", "GPTBot", "TelegramBot"];
  const { body } = blocking(...agents);
  const { origin: server } = await startHttpFixture(t, (requested) => (requested.pathname === "/robots.txt" ? { body }
    : requested.pathname === "/" ? { headers: { "content-type": "text/html" }, body: "<title>Parity</title>" } : { status: 404 }));
  const cli = await run(`${server}/`);
  const report = audit({ url: `${server}/`, robots: { status: 200, body } });
  const rank = { INFO: 0, WARN: 1, FAIL: 2 };
  for (const [label, social] of [[SEARCH_LABEL, false], [SOCIAL_LABEL, true]]) {
    const rows = agents.filter((agent) => (CRAWLERS.find((bot) => bot.agent === agent).role === "social") === social)
      .map((agent) => cli.results.find((row) => row.item === `robots.txt ${agent}`));
    const worst = rows.map((row) => row.level).sort((a, b) => rank[b] - rank[a])[0];
    assert.equal(group(report, label).level, worst, label);
  }
});

// 팝업의 수집 함수를 페이지 환경처럼 실행한다. 상대 URL은 브라우저처럼 base 기준으로 해석한다.
async function collect({ baseHref = null, robots = "User-agent: *\nAllow: /\n", llms, title = "Collected", selectors = [], draftsOnly = false } = {}) {
  const from = popupSource.indexOf("async function collectInPage(");
  const source = popupSource.slice(from, popupSource.indexOf("\nlet lang = detectLang();", from));
  const page = new URL(`${origin}/docs/page`);
  const requested = [];
  const context = vm.createContext({
    URL, AbortSignal,
    location: { href: page.href, origin: page.origin },
    window: {},
    document: {
      title,
      querySelectorAll: () => [],
      querySelector: (selector) => {
        if (baseHref && selector === "head base[href]") return { getAttribute: () => baseHref };
        return selectors.some(marker => selector.includes(marker)) ? {} : null;
      },
    },
    fetch: async (input) => {
      const url = new URL(input, baseHref ?? page.href);
      requested.push(url.href);
      const own = url.origin === page.origin;
      if (llms && url.pathname === "/llms.txt") return llms;
      if (robots instanceof Response && url.pathname === "/robots.txt") return robots;
      const body = url.pathname === "/robots.txt" ? (own ? robots : "User-agent: *\nDisallow: /\n") : "# Docs\n";
      return new Response(body, { headers: { "content-type": "text/plain" } });
    },
  });
  const snapshot = plain(await vm.runInContext(`${source}\ncollectInPage(${draftsOnly})`, context));
  return { snapshot, requested };
}

test("current-tab collection requires corroborating challenge markers and never fetches the page again", async () => {
  const title = "Attention Required! | Cloudflare";
  const markers = ["#cf-error-details"];
  const { snapshot, requested } = await collect({ title, selectors: markers, robots: new Response("Forbidden", { status: 403 }) });
  assert.equal(snapshot.challengeDom, true);
  assert.deepEqual(requested.sort(), [`${origin}/llms-full.txt`, `${origin}/llms.txt`, `${origin}/robots.txt`]);
  const drafts = await collect({ title, selectors: markers, draftsOnly: true });
  assert.deepEqual(drafts.snapshot, { url: snapshot.url, challengeDom: true });
  assert.deepEqual(drafts.requested, []);
  assert.equal((await collect({ title })).snapshot.challengeDom, false);
  const script = 'script[src^="/cdn-cgi/challenge-platform/"]';
  assert.equal((await collect({ selectors: [script] })).snapshot.challengeDom, false);
  assert.equal((await collect({ selectors: [script, "#challenge-stage"] })).snapshot.challengeDom, true);
  const robotsOnly = await collect({ robots: new Response("Challenge", { headers: { "cf-mitigated": "challenge" } }) });
  const readablePage = evaluatePageSnapshot(robotsOnly.snapshot, "en");
  assert.equal(readablePage.robots.fetch.state, "access-denied");
  assert.equal(readablePage.pageAccess, undefined);
  assert.ok(Number.isInteger(readablePage.score));

  Object.assign(snapshot, { meta: { robots: "noindex", "og:title": "Interstitial" }, draftHtml: "<h1>Interstitial</h1>" });
  const report = evaluatePageSnapshot(snapshot, "en", { failOn: CI_RULES, severity: "warning", generation: { targets: ["llms.txt"] } });
  assert.deepEqual(report.pageAccess, { reason: "page-access-challenge", httpStatus: null });
  assert.equal(report.headersObserved, false);
  assert.equal(report.score, null);
  assert.equal(report.ciScore.value, null);
  assert.equal(report.ciGate.status, "unverified");
  assert.ok(report.ciGate.checks.every(check => check.status === "unverified" && check.reason === "page-access-challenge"));
  assert.deepEqual(report.indexing.blocks, []);
  assert.equal(report.renderedEvidence, undefined);
  assert.equal(report.generation, undefined);
  assert.equal(report.robots.fetch.state, "access-denied");
  assert.equal(group(report, PAGE_ACCESS_COPY.en.scoreUnavailable).checkId, "access");
  assert.ok(report.crawlerUnverified.every(bot => bot.allowed === null));
  assert.equal(group(report, "/llms.txt").level, "PASS");
  assert.equal(labelled(report, "og:title").length, 0);
  assert.doesNotMatch(buildExtensionPrompt(report), /HTTP 403|Interstitial|\/100/);
});

test("the selected URL popup treats a legacy 403 as unverified and renders access guidance in all five languages", async () => {
  const url = `${origin}/docs`;
  const items = [
    { category: "access", level: "FAIL", label: "HTTP status", detail: "HTTP 403" },
    { category: "crawlers", level: "PASS", label: "robots.txt", detail: "No robots.txt file" },
    { category: "social", level: "PASS", label: SOCIAL_LABEL, detail: "No restrictions" },
    { category: "social", level: "WARN", label: "og:title", detail: "Missing og:title" },
    { category: "indexing", level: "FAIL", label: "meta robots", detail: "noindex" },
    { category: "llms", level: "WARN", label: "/llms.txt", detail: "HTTP 403" },
  ];
  const data = {
    finalUrl: url, status: 403, host: "demo.example", score: 59, ciScore: { value: 70 }, items,
    ciRules: Object.fromEntries(CI_RULES.map(rule => [rule, { status: "fail", reason: "page-http-error", values: ["403"] }])),
    indexing: { intent: "exclude", blocks: [{ directive: "noindex" }] },
    robots: { path: "/docs", fetch: { status: 403, state: "no-file" } },
    crawlerMatrix: [{ agent: "Googlebot", label: "Google", allowed: true, decision: "allowed" }], crawlerUnverified: [],
    llms: [{ path: "/llms.txt", status: 403, present: false }],
    generation: { files: ["llms.txt"] }, renderingEvidence: { title: "Access denied" },
  };
  const report = evaluateSelectedAudit(data, url);
  assert.equal(report.status, 403);
  assert.equal(report.score, null);
  assert.equal(report.ciScore.value, null);
  assert.deepEqual(report.indexing.blocks, []);
  assert.equal(report.generation, undefined);
  assert.equal(report.renderingEvidence, undefined);
  assert.equal(report.robots.fetch.state, "access-denied");
  assert.equal(report.crawlerMatrix.length, 0);
  assert.equal(report.crawlerUnverified[0].allowed, null);
  assert.equal(group(report, "/llms.txt").detail, "HTTP 403");
  assert.deepEqual(Object.keys(report.ciRules), CI_RULES);
  assert.ok(Object.values(report.ciRules).every(rule => rule.status === "unverified" && rule.reason === "page-http-error"));
  const { app, byId } = await openPopup({
    tabUrl: `${origin}/overview`, snapshot: { selectedText: url },
    fetchImpl: async requested => new URL(requested).searchParams.get("url") === url
      ? new Response(JSON.stringify(data)) : new Response(null, { status: 404 }),
  });
  byId("ci-min-score").listeners.change({ target: { value: "80" } });
  assert.match(app.innerHTML, /CI rule score · Unverified/);
  for (const locale of SUPPORTED_LANGS) {
    await byId("lang-select").listeners.change({ target: { value: locale } });
    const html = app.innerHTML;
    assert.ok(html.includes(PAGE_ACCESS_COPY[locale].scoreUnavailable), locale);
    assert.ok(html.includes(PAGE_ACCESS_COPY[locale].retry), locale);
    assert.match(html, /HTTP 403/);
    assert.doesNotMatch(html, /og:title|>meta robots<|59<span|generate-drafts|No robots.txt file|data-bot=/);
    const prompt = buildExtensionPrompt(report, { Googlebot: false }, locale);
    assert.ok(prompt.includes(PAGE_ACCESS_COPY[locale].retry), locale);
    assert.match(prompt, /npx search-visibility.* --expect-excluded/);
    assert.doesNotMatch(prompt, /(?:og:title|noindex|Disallow:|null\/100)/);
  }

  const fresh = evaluateSelectedAudit({
    ...data, status: 200, score: null, ciScore: { value: null },
    ciRules: { noindex: { status: "unverified", reason: "page-access-challenge", values: ["200"] } },
    pageAccess: { reason: "page-access-challenge", httpStatus: 200 },
  }, url);
  assert.equal(fresh.status, 200);
  assert.equal(fresh.score, null);
  assert.equal(fresh.ciRules.noindex.reason, "page-access-challenge");
  assert.equal(evaluateSelectedAudit({ ...data, status: 200 }, url).score, 59);
});

test("the popup reads robots.txt and llms files from the page origin despite a cross-origin base href", async () => {
  const { snapshot, requested } = await collect({ baseHref: "https://cdn.example/assets/" });
  assert.deepEqual([...requested].sort(), [`${origin}/llms-full.txt`, `${origin}/llms.txt`, `${origin}/robots.txt`]);
  assert.equal(snapshot.baseHref, "https://cdn.example/assets/");
  const report = evaluatePageSnapshot(snapshot, "en");
  assert.equal(report.crawlerMatrix.find((bot) => bot.agent === "Googlebot").allowed, true);
});

test("the popup passes long robots.txt bodies so the shared 500 KiB limit and its note apply", async () => {
  const filler = "# filler line\n".repeat(Math.ceil((ROBOTS_BYTES + 100 * 1024) / 14));
  const robots = `User-agent: Yeti\nDisallow: /\n${filler}User-agent: Googlebot\nDisallow: /\n`;
  const { snapshot } = await collect({ robots });
  assert.equal(snapshot.robots.body, robots);
  const report = evaluatePageSnapshot(snapshot, "en");
  assert.equal(report.robots.fetch.truncated, true);
  assert.match(group(report, "robots.txt").detail, /beyond 500 KiB was not read/);
  assert.match(group(evaluatePageSnapshot(snapshot, "ko"), "robots.txt").detail, /500KiB를 넘는 부분은 읽지 않음/);
  const allowed = (agent) => report.crawlerMatrix.find((bot) => bot.agent === agent).allowed;
  assert.deepEqual([allowed("Yeti"), allowed("Googlebot")], [false, true]);

  const huge = await collect({ robots: "# x\n".repeat(800 * 1024) });
  assert.equal(huge.snapshot.robots.body.length, 2 * 1024 * 1024);
  assert.equal(evaluatePageSnapshot(huge.snapshot, "en").robots.fetch.truncated, true);
});

test("conflicting canonicals that point to another language are flagged like the web audit", async () => {
  const url = `${origin}/ko`;
  const canonicals = [`${origin}/en`, url];
  const alternates = [{ lang: "ko", href: url }, { lang: "en", href: `${origin}/en` }];
  const html = `<head>${canonicals.map((href) => `<link rel="canonical" href="${href}">`).join("")}${alternates
    .map(({ lang, href }) => `<link rel="alternate" hreflang="${lang}" href="${href}">`).join("")}</head>`;
  const extension = audit({ url, canonicalLinks: canonicals.map((href) => ({ href, inHead: true })), alternates });
  const web = await runWebAudit(url, {
    lang: "en",
    fetchImpl: async (requested) => (requested === url ? new Response(html, { headers: { "content-type": "text/html" } }) : new Response("", { status: 404 })),
  });
  for (const report of [extension, web]) {
    assert.ok(labelled(report, "canonical target").some((item) => item.level === "WARN" && /another language version \(en\)/.test(item.detail)));
    assert.equal(group(report, "hreflang").level, "INFO");
  }
  assert.deepEqual(labelled(extension, "canonical target"), labelled(web, "canonical target"));
  // head 밖의 canonical은 웹과 같이 대상에서 제외한다.
  const ignored = audit({ url, canonicalLinks: [{ href: `${origin}/en`, inHead: false }], alternates });
  assert.equal(labelled(ignored, "canonical target").length, 0);
});

test("missing hreflang declarations are reported as not found in the DOM without calling that fine", () => {
  const english = group(audit(), "hreflang");
  assert.equal(english.level, "INFO");
  assert.match(english.detail, /No hreflang declarations found in the DOM/);
  assert.doesNotMatch(english.detail, /\bok\b|fine|single-language/i);
  const korean = group(audit({}, "ko"), "hreflang");
  assert.match(korean.detail, /DOM <head>에서 hreflang 선언을 찾지 못함/);
  assert.doesNotMatch(korean.detail, /정상|단일 언어/);
});

test("JSON-LD page-level findings come from the shared module", () => {
  const event = JSON.stringify({ "@type": "Event", name: "Expo", startDate: "2027-01-01", location: { name: "Hall", address: "Road" } });
  for (const blocks of [[], [event], [event, event], ['{"@type":"WebSite","name":"n","url":"https://demo.example/"}']]) {
    for (const lang of ["en", "ko"]) {
      const report = audit({ jsonLd: blocks }, lang);
      const page = report.items.filter((item) => item.category === "structuredData" && !item.label.startsWith("JSON-LD #"));
      assert.deepEqual(page.map(({ level, label: item, detail }) => ({ level, item, detail })), pageFindings(analyzeJsonLd(blocks), blocks.length, lang));
    }
  }
  assert.deepEqual(audit().items.filter((item) => item.category === "structuredData").map((item) => [item.level, item.label]), [["INFO", "JSON-LD"]]);
  assert.ok(audit({ jsonLd: [event, event] }).items.some((item) => item.level === "WARN" && item.label === "Event count"));
});

test("the extension prompt ends with the shared, shell-safe verification command", () => {
  const url = `${origin}/p$(pwd)?a=1&b=\`id\``;
  for (const intent of ["index", "exclude"]) {
    const report = { ...audit({}, "en", { intent }), url };
    for (const lang of SUPPORTED_LANGS) {
      const last = buildExtensionPrompt(report, {}, lang).split("\n").at(-1);
      assert.equal(last, verifyCommand(url, lang, intent === "exclude"), lang);
      assert.doesNotMatch(last, /\$\(|`/, lang);
    }
  }
});

// 웹 페이지의 인라인 스크립트를 실행해 웹 프롬프트 함수를 얻는다.
async function webScript() {
  const html = await (await worker.fetch(new Request("https://visibility.example/"), {}, {})).text();
  const element = () => ({
    innerHTML: "", textContent: "", value: "", checked: false,
    classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, getAttribute: () => "", setAttribute() {},
  });
  const elements = new Map();
  const context = vm.createContext({
    URL, URLSearchParams,
    location: { search: "", origin: "https://visibility.example" },
    navigator: { languages: ["en"] },
    localStorage: { getItem: () => null, setItem() {} },
    history: { replaceState() {} },
    document: {
      documentElement: {},
      getElementById: (id) => elements.get(id) ?? elements.set(id, element()).get(id),
      querySelectorAll: () => [],
    },
  });
  vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], context);
  return context;
}

const noLlms = { llmsTxt: { status: 404 }, llmsFullTxt: { status: 404 } };
const hasLlms = { llmsTxt: { status: 200, contentType: "text/markdown", body: "# Docs\n" }, llmsFullTxt: { status: 404 } };

test("the extension prompt adds the same conditional lines as the web prompt in all five languages", async () => {
  const web = await webScript();
  for (const verdictMeta of [[{ name: "googlebot", content: "noindex" }], []]) {
    // DOM만 보는 현재 탭은 지시가 없으면 미확인이므로, 선택 URL 결과처럼 판정값을 지정해 두 경우를 확인한다.
    const base = audit({ ...noLlms, metaTags: verdictMeta, robots: blocking("Googlebot", "OAI-SearchBot", "ChatGPT-User", "GPTBot", "Twitterbot") }, "en", { intent: "exclude" });
    const verdict = verdictMeta.length ? "intended-partial" : "intended-but-open";
    const report = { ...base, indexing: { ...base.indexing, verdict } };
    const quiet = { ...report, llms: [{ present: true }], crawlerMatrix: [], indexing: { ...report.indexing, verdict: "intended-exclusion" } };
    for (const lang of SUPPORTED_LANGS) {
      const without = buildExtensionPrompt(quiet, {}, lang).split("\n");
      const added = buildExtensionPrompt(report, {}, lang).split("\n").filter((line) => !without.includes(line));
      assert.equal(added.length, 3, `${lang} ${verdict}`);
      assert.ok(added[0].endsWith(INDEX_TITLES[lang][verdict]), lang);
      // Applebot은 전용 규칙이 없으면 Googlebot 규칙을 따른다.
      assert.match(added[1], /Googlebot, Applebot, OAI-SearchBot, ChatGPT-User$/, lang);
      assert.match(added[2], /\/llms\.txt/, lang);
      const expected = web.buildAiPrompt(plain({ ...report, finalUrl: report.url }), lang).split("\n");
      for (const line of added) assert.ok(expected.includes(line), `${lang}: ${line}`);
    }
  }
});

test("blocked bot review covers search, AI search and user-request bots, and yields to toggles", () => {
  const report = audit({ ...hasLlms, robots: blocking("Yeti", "Claude-User", "MistralAI-Index", "Google-Extended", "GPTBot", "TelegramBot") });
  const review = (overrides, source = report) => buildExtensionPrompt(source, overrides, "en").split("\n").filter((line) => line.startsWith("- Review robots.txt"));
  assert.deepEqual(review({}), ["- Review robots.txt: these search, AI search and AI user-request bots are blocked: Yeti, Claude-User, MistralAI-Index"]);
  assert.deepEqual(review({ GPTBot: true }), []);
  // 원래 상태와 같은 값은 변경이 아니다.
  assert.equal(review({ GPTBot: false }).length, 1);
  assert.deepEqual(review({}, audit({ robots: blocking("GPTBot", "TelegramBot", "Google-Extended") })), []);
  assert.deepEqual(review({}, audit({ robots: { status: 503 } })), []);
  assert.doesNotMatch(buildExtensionPrompt(report, {}, "en"), /Optional: list key pages in \/llms\.txt|not fully applied/);
  assert.match(buildExtensionPrompt(audit(noLlms), {}, "en"), /Optional: list key pages in \/llms\.txt/);
});

test("index titles exist for the same verdicts in all five languages", () => {
  assert.deepEqual(Object.keys(INDEX_TITLES).sort(), [...SUPPORTED_LANGS].sort());
  for (const lang of SUPPORTED_LANGS) {
    assert.deepEqual(Object.keys(INDEX_TITLES[lang]).sort(), Object.keys(INDEX_TITLES.en).sort(), lang);
    assert.ok(Object.values(INDEX_TITLES[lang]).every((title) => title.length > 0), lang);
  }
});

// 팝업 스크립트를 최소한의 가짜 DOM과 chrome API로 실행한다.
async function openPopup({ tabUrl = `${origin}/docs`, languages = ["en"], snapshot = {}, fetchImpl = async () => ({ ok: false }) } = {}) {
  const element = () => ({
    innerHTML: "", textContent: "", value: "", href: "", listeners: {}, classList: { add() {}, remove() {} },
    addEventListener(type, listener) { this.listeners[type] = listener; },
  });
  const elements = new Map();
  const page = { grid: null, inputs: [], ciInputs: [], focused: null, activeElement: null };
  const app = element();
  let markup = "";
  Object.defineProperty(app, "innerHTML", {
    get: () => markup,
    set(value) {
      markup = value;
      page.grid = value.includes('class="bot-grid"') ? { scrollTop: 0 } : null;
      page.inputs = [...value.matchAll(/<input type="checkbox" data-bot="([^"]+)" aria-label="[^"]+"( checked)? \/>/g)].map(([, agent, checked]) => ({
        ...element(), checked: Boolean(checked), getAttribute: () => agent, focus() { page.focused = this; },
      }));
      page.ciInputs = [...value.matchAll(/<input type="checkbox" data-ci-rule="([^"]+)"( checked)?>/g)].map(([, rule, checked]) => ({
        ...element(), dataset: { ciRule: rule }, checked: Boolean(checked),
        getAttribute: (name) => name === "data-ci-rule" ? rule : null,
        focus() { page.focused = this; },
      }));
    },
  });
  elements.set("app", app);
  const context = vm.createContext({
    ...evaluator, CRAWLERS, CRAWLER_SCOPE_NOTES, CI_RULES, CI_SEVERITIES, CI_GATE_COPY, ciGateSarif, ciPageFindings, applyCiSeverity, evaluateCiGate, renderCiGate,
    findingHelpKey, renderAuditHelp,
    localizeLlmsItems, PAGE_ACCESS_COPY, describePageAccess,
    ROADMAP_COPY, renderDrafts, downloadJson: (data, name) => { page.download = { data, name }; },
    renderSocialPreview, EXPORT_COPY, buildMarkdownReport, buildStandaloneHtmlReport, createSnapshotRecord, diffSnapshots, downloadTextFile, normalizeSnapshotKey, renderSnapshotDiff,
    BOT_VIEW_COPY, compareBotView, renderBotViewGap,
    addPlaylistPrompt, buildClippedObservationsExport, buildObservationRecord, CLIP_EXPORT_FILENAME, CLIPPER_COPY, collectAiClip, detectAiEngine, detectAiPlatform, forgetPlaylistLaunch, pickClipQuery, PLAYLIST_MAX, readPlaylistLaunches, rememberPlaylistLaunch, renderCitationClipper, renderPromptPlaylist,
    BADGE_COPY, buildBadgeMarkdown,
    buildMonitorWorkflow, MONITOR_COPY,
    URL, AbortSignal, setTimeout,
    navigator: { languages },
    localStorage: { getItem: () => null, setItem() {} },
    fetch: fetchImpl,
    chrome: {
      runtime: { getManifest: () => ({ version: "1.0.0" }) },
      tabs: { query: async () => [{ id: 1, url: tabUrl }] },
      scripting: { executeScript: async () => [{ result: { url: tabUrl, selectedText: "", title: "Popup fixture page", meta: {}, robots: { status: 200, body: "User-agent: *\nAllow: /\n" }, ...snapshot } }] },
    },
    document: {
      getElementById: (id) => elements.get(id) ?? elements.set(id, element()).get(id),
      querySelector: (selector) => (selector === ".bot-grid" ? page.grid : null),
      querySelectorAll: (selector) => selector === "[data-bot]" ? page.inputs : selector === "[data-ci-rule]" ? page.ciInputs : [],
      get activeElement() { return page.activeElement; },
    },
  });
  vm.runInContext(popupSource.replace(/^import [^\n]*\n/gm, ""), context);
  await new Promise((resolve) => setImmediate(resolve));
  return { app, page, byId: (id) => context.document.getElementById(id) };
}

const importLabels = {
  en: "Import data & compare reports ↗", ko: "자료 가져오기·보고서 비교 ↗", ja: "データ取り込み・レポート比較 ↗",
  es: "Importar datos y comparar informes ↗", zh: "导入数据与对比报告 ↗",
};

test("every current-tab finding and crawler card can open localized help from the popup", async () => {
  const snapshot = {
    meta: { robots: "noindex", description: "Fixture description" },
    jsonLd: [JSON.stringify({ "@type": "Event", name: "Fixture event" })],
    alternates: [{ lang: "ja", href: `${origin}/ja/docs` }],
    robots: { status: 503 },
  };
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const nativeHelp = (key, lang, label) => renderAuditHelp(key, lang, value => String(value ?? "").replace(/[&<>"']/g, char => entities[char]), label);
  const { app, byId, page } = await openPopup({ snapshot });
  for (const lang of SUPPORTED_LANGS) {
    await byId("lang-select").listeners.change({ target: { value: lang } });
    const report = audit(snapshot, lang);
    const rows = app.innerHTML.split('<div class="check-row">').slice(1);
    assert.equal(rows.length, report.items.length, lang);
    const order = { FAIL: 0, WARN: 1, PASS: 2, INFO: 3 };
    report.items.sort((a, b) => order[a.level] - order[b.level]);
    for (const [i, finding] of report.items.entries()) {
      assert.notEqual(finding.checkId, "general", `${lang} ${finding.label}`);
      assert.ok(auditHelp(finding.checkId, lang)?.text, `${lang} ${finding.label}`);
      const help = nativeHelp(finding.checkId, lang, finding.label);
      assert.match(help, /<details\b[^>]*class="[^"]*\baudit-help\b[^"]*"/);
      assert.match(help, /<summary aria-label="[^"]+ · [^"]+"/);
      assert.ok(rows[i].includes(help), `${lang} ${finding.label}`);
    }
    assert.equal(page.inputs.length, 0, "unverified crawler cards still cannot change rules");
    const crawlerCards = app.innerHTML.split('<div class="bot-pill">').slice(1);
    assert.equal(crawlerCards.length, CRAWLERS.length);
    CRAWLERS.forEach(({ role, agent }, i) => {
      assert.ok(crawlerCards[i].includes(nativeHelp(`crawler-${role}`, lang, agent)), `${lang} ${agent}`);
    });
    for (const key of ["checklist-score", "pass", "warn", "fail", "info", "indexing", "unverified"]) {
      const body = nativeHelp(key, lang).split("</summary>")[1];
      assert.ok(body && app.innerHTML.includes(body), `${lang} ${key}`);
    }
  }
});

test("the popup links to the import page in the selected language, even when the tab cannot be audited", async () => {
  // 점검 결과를 다시 그려도 사라지지 않도록 링크는 #app 밖에 둔다.
  const link = popupHtml.indexOf('id="import-link"');
  assert.ok(link > 0 && link < popupHtml.indexOf('<main id="app">'));
  assert.match(popupHtml, /<a id="import-link"[^>]*href="import\.html\?lang=en" target="_blank" rel="noopener">/);

  const { app, byId } = await openPopup();
  assert.deepEqual([byId("import-link").textContent, byId("import-link").href], [importLabels.en, "import.html?lang=en"]);
  for (const lang of SUPPORTED_LANGS) {
    await byId("lang-select").listeners.change({ target: { value: lang } });
    assert.ok(app.innerHTML.includes(CRAWLER_SCOPE_NOTES[lang]));
    for (const bot of CRAWLERS.filter(row => row.agent.startsWith("Kimi"))) {
      assert.ok(app.innerHTML.includes(bot.labels[lang] || bot[lang]), lang + " " + bot.agent);
    }
    assert.deepEqual([byId("import-link").textContent, byId("import-link").href], [importLabels[lang], `import.html?lang=${lang}`]);
  }
  const blank = await openPopup({ tabUrl: "chrome://newtab/", languages: ["ja-JP"] });
  assert.equal(blank.app.innerHTML, "");
  assert.deepEqual([blank.byId("import-link").textContent, blank.byId("import-link").href], [importLabels.ja, "import.html?lang=ja"]);
});

test("the popup lists every crawler toggle in a scrolling list and keeps the position and focus", async () => {
  assert.match(popupHtml, /\.bot-grid \{[^}]*max-height: \d+px; overflow-y: auto;/);
  const { app, page } = await openPopup();
  assert.deepEqual(page.inputs.map((input) => input.getAttribute()), CRAWLERS.map((bot) => bot.agent));
  const target = page.inputs.at(-1);
  page.grid.scrollTop = 180;
  page.activeElement = target;
  target.checked = false;
  const before = page.grid;
  target.listeners.change();
  assert.notEqual(page.grid, before);
  assert.equal(page.grid.scrollTop, 180);
  assert.equal(page.focused, page.inputs.at(-1));
  assert.equal(page.inputs.at(-1).checked, false);
  assert.match(app.innerHTML, new RegExp(`User-agent: ${CRAWLERS.at(-1).agent}\\nDisallow: /`));
});

test("the popup banner uses the shared index titles", async () => {
  const { app, byId } = await openPopup({ snapshot: { metaTags: [{ name: "googlebot", content: "noindex" }] } });
  await byId("exclude-intent").listeners.change({ target: { checked: true } });
  assert.ok(app.innerHTML.includes(`<strong>${INDEX_TITLES.en["intended-partial"]}</strong>`));
});

test("the popup keeps the selected CI rules while showing the DOM evidence limit in every language", async () => {
  const { app, page, byId } = await openPopup({ snapshot: { metaTags: [{ name: "robots", content: "noindex" }] } });
  assert.deepEqual(page.ciInputs.map(input => input.dataset.ciRule), CI_RULES);
  for (const rule of ["noindex", "missing-canonical"]) {
    const input = page.ciInputs.find(input => input.dataset.ciRule === rule);
    page.activeElement = input;
    input.checked = true;
    input.listeners.change();
    assert.equal(page.focused.dataset.ciRule, rule);
  }
  for (const lang of SUPPORTED_LANGS) {
    await byId("lang-select").listeners.change({ target: { value: lang } });
    const copy = CI_GATE_COPY[lang];
    assert.ok(app.innerHTML.includes(copy.title), lang);
    assert.ok(app.innerHTML.includes(copy.status.fail), lang);
    assert.ok(app.innerHTML.includes(copy.status.unverified), lang);
    assert.ok(app.innerHTML.includes(copy.prompt), lang);
    assert.match(app.innerHTML, /--fail-on noindex,missing-canonical/);
  }
});

test("the popup uses Worker header evidence for a selected URL and re-evaluates after switching to the tab", async () => {
  const selected = `${origin}/selected`;
  const report = await runWebAudit(selected, {
    lang: "en",
    fetchImpl: async requested => requested === selected
      ? new Response("<title>Selected page</title>", { headers: { "x-robots-tag": "noindex" } })
      : new Response(null, { status: 404 }),
  });
  const legacyReport = { ...report, items: report.items.map(({ checkId, ...item }) => item) };
  const { app, page, byId } = await openPopup({
    snapshot: { selectedText: selected },
    fetchImpl: async requested => new URL(requested).searchParams.get("url") === selected
      ? new Response(JSON.stringify(legacyReport))
      : new Response(null, { status: 404 }),
  });
  const titleRow = app.innerHTML.split('<div class="check-row">').find(row => row.includes('class="check-label">Page title'));
  assert.match(titleRow, /<details\b[^>]*class="[^"]*\baudit-help\b[^"]*"/);
  assert.match(titleRow, /<summary\b/);
  const input = page.ciInputs.find(row => row.dataset.ciRule === "noindex");
  input.checked = true;
  input.listeners.change();
  assert.match(app.innerHTML, /<code>noindex<\/code> · Fail/);
  await byId("toggle-mode-btn").listeners.click();
  assert.match(app.innerHTML, /<code>noindex<\/code> · Unverified/);
  assert.match(app.innerHTML, /data-ci-rule="noindex" checked/);
});

test("the popup uses the selected URL's 403 and the tab's 404 and 410 in their respective prompts", async () => {
  const selected = `${origin}/selected`;
  const report = await runWebAudit(selected, {
    lang: "en",
    fetchImpl: async requested => requested === selected ? new Response("<title>Selected page</title>")
      : new Response(null, { status: requested.endsWith("/llms.txt") ? 403 : 404 }),
  });
  const localFiles = { llmsTxt: { status: 404 }, llmsFullTxt: { status: 410 } };
  const failedBody = new ReadableStream({ start(controller) { controller.error(new Error("Fixture body failure")); } });
  const { snapshot } = await collect({ llms: new Response(failedBody, { status: 403 }) });
  const localBlocked = audit({ ...noLlms, llmsTxt: snapshot.llmsTxt });
  assert.deepEqual(localBlocked.llms.map(({ status, level, detail }) => [status, level, detail]),
    report.llms.map(({ status, level, detail }) => [status, level, detail]));

  const { app, byId } = await openPopup({
    snapshot: { selectedText: selected, ...localFiles },
    fetchImpl: async requested => new URL(requested).searchParams.get("url") === selected
      ? new Response(JSON.stringify(report))
      : new Response(null, { status: 404 }),
  });
  await byId("lang-select").listeners.change({ target: { value: "ja" } });
  const copy = LLMS_STATUS_COPY.ja;
  assert.ok(app.innerHTML.includes(`HTTP 403 · ${copy.forbidden}`));
  assert.ok(app.innerHTML.includes(`${copy.checkAccess} /llms.txt (HTTP 403)`));
  assert.ok(!app.innerHTML.includes(copy.addOptional));
  await byId("toggle-mode-btn").listeners.click();
  assert.ok(app.innerHTML.includes(`HTTP 404 · ${copy.missing}`));
  assert.ok(app.innerHTML.includes(`HTTP 410 · ${copy.missing}`));
  assert.ok(app.innerHTML.includes(copy.addOptional));
  assert.ok(!app.innerHTML.includes(copy.checkAccess));
});

test("CLI, Worker and Chrome preserve HTTP 200 when a file body cannot be read", async t => {
  const { origin: fixture } = await startHttpFixture(t, requested => requested.pathname === "/llms.txt"
    ? { headers: { "content-type": "text/plain", "content-encoding": "gzip" }, body: "Invalid gzip" }
    : { status: 404 });
  const [cli] = await withLocale("en", () => auditLlms(fixture, "Fixture"));
  const failedResponse = () => new Response(new ReadableStream({
    start(controller) { controller.error(new Error("Fixture body failure")); },
  }), { headers: { "content-type": "text/plain" } });
  const remote = await runWebAudit(origin, {
    lang: "en",
    fetchImpl: async requested => requested === `${origin}/llms.txt` ? failedResponse() : new Response("<title>Fixture</title>"),
  });
  const { snapshot } = await collect({ llms: failedResponse() });
  const [webFile] = remote.llms;
  assert.deepEqual(audit(snapshot).llms[0], webFile);
  assert.deepEqual([webFile.status, webFile.present, webFile.reason, webFile.level], [200, false, "body-unavailable", "WARN"]);
  assert.deepEqual([cli.status, cli.reason, cli.findings[0].level], [webFile.status, webFile.reason, webFile.level]);
  assert.ok(cli.findings[0].detail.startsWith(webFile.detail));
});

test("the SPA HTML response is a red 200 failure in both popup modes", async () => {
  const selected = `${origin}/selected`;
  const shell = '<!doctype html><html><title>SPA fixture</title><main id="app"></main></html>';
  const html = { status: 200, contentType: "text/html", body: shell };
  const localFiles = { llmsTxt: html, llmsFullTxt: { ...html, contentType: "text/plain" } };
  const remote = await runWebAudit(selected, {
    lang: "en",
    fetchImpl: async requested => {
      if (requested.endsWith("/robots.txt")) return new Response(null, { status: 404 });
      return new Response(shell, { headers: { "content-type": requested.endsWith("/llms-full.txt") ? "text/plain" : "text/html" } });
    },
  });
  const local = audit(localFiles);
  assert.deepEqual(local.llms, remote.llms);
  assert.equal(remote.llms[1].reason, "html-response");
  const { app, byId } = await openPopup({
    snapshot: { selectedText: selected, ...localFiles },
    fetchImpl: async requested => new URL(requested).searchParams.get("url") === selected
      ? new Response(JSON.stringify(remote)) : new Response(null, { status: 404 }),
  });
  for (const mode of ["selected", "tab"]) {
    const row = app.innerHTML.split('<div class="check-row">').find(part => part.includes('class="check-label">/llms-full.txt<'));
    assert.match(row, /badge-FAIL">FAIL/);
    assert.ok(row.includes(`HTTP 200 · ${LLMS_STATUS_COPY.en.htmlResponse}`), mode);
    assert.ok(app.innerHTML.includes(LLMS_STATUS_COPY.en.fixHtml), mode);
    await byId("toggle-mode-btn").listeners.click();
  }
});

test("the popup applies the CI score threshold and exports SARIF using the available evidence", async () => {
  const selected = `${origin}/selected`;
  const report = await runWebAudit(selected, {
    lang: "en",
    fetchImpl: async requested => requested === selected
      ? new Response("<title>Selected page</title>")
      : new Response(null, { status: 404 }),
  });
  const { app, page, byId } = await openPopup({
    snapshot: { selectedText: selected },
    fetchImpl: async requested => new URL(requested).searchParams.get("url") === selected
      ? new Response(JSON.stringify(report))
      : new Response(null, { status: 404 }),
  });
  byId("ci-min-score").listeners.change({ target: { value: "80" } });
  assert.match(app.innerHTML, /CI rule score · 67\/100/);
  assert.match(app.innerHTML, /--min-score 80/);
  byId("download-sarif").listeners.click();
  assert.equal(page.download.name, "search-visibility.sarif");
  assert.deepEqual(plain(page.download.data.runs[0].results), [
    { ruleId: "min-score", level: "error", message: { text: "67 < 80" } },
  ]);
  await byId("toggle-mode-btn").listeners.click();
  assert.match(app.innerHTML, /CI rule score · Unverified/);
  assert.match(app.innerHTML, /id="ci-min-score"[^>]+value="80"/);
});

test("the popup CI severity distinguishes an observed HTTP 403 from a DOM-only challenge", async () => {
  const selected = `${origin}/selected`;
  const worker = await runWebAudit(selected, {
    lang: "en", severity: "error",
    fetchImpl: async requested => requested === selected
      ? new Response("Access denied", { status: 403 })
      : new Response(null, { status: 404 }),
  });
  const { app, page, byId } = await openPopup({
    snapshot: { selectedText: selected, challengeDom: true, robots: { status: 503 } },
    fetchImpl: async requested => new URL(requested).searchParams.get("url") === selected
      ? new Response(JSON.stringify(worker))
      : new Response(null, { status: 404 }),
  });
  const noindex = page.ciInputs.find(row => row.dataset.ciRule === "noindex");
  noindex.checked = true;
  noindex.listeners.change();
  byId("ci-severity").listeners.change({ target: { value: "error" } });
  assert.equal(worker.ciGate.status, "fail");
  assert.match(app.innerHTML, /aria-live="polite">\s*<(?:p|div)>\s*<strong>Fail<\/strong>/);
  assert.match(app.innerHTML, /<code>noindex<\/code> · Unverified · 403/);
  assert.match(app.innerHTML, /CI rule score · Unverified/);
  byId("download-sarif").listeners.click();
  assert.ok(page.download.data.runs[0].results.some(result => result.ruleId === "severity-error" && /HTTP 403/.test(result.message.text)));

  await byId("toggle-mode-btn").listeners.click();
  assert.match(app.innerHTML, /aria-live="polite">\s*<(?:p|div)>\s*<strong>Unverified<\/strong>/);
  assert.match(app.innerHTML, /<code>noindex<\/code> · Unverified(?:\s*<details\b|<\/li>)/);
  assert.match(app.innerHTML, /CI rule score · Unverified/);
});

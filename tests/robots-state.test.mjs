import assert from "node:assert/strict";
import http from "node:http";
import { test } from "node:test";
import vm from "node:vm";
import { CRAWLERS, CRAWLER_SCOPE_NOTES, robotsPathFor, evaluateRobots, readRobots } from "../skills/seo-orchestrator/scripts/robots.mjs";
import { run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { renderReport } from "../skills/seo-orchestrator/scripts/visibility-report.mjs";
import { buildExtensionPrompt, evaluatePageSnapshot } from "../extension/evaluator.mjs";
import { runWebAudit } from "../web/audit.mjs";
import worker from "../web/worker.mjs";
import { startHttpFixture } from "./loopback.mjs";

const origin = "https://demo.example";
const page = '<!doctype html><html lang="en"><head><title>Robots state fixture page</title></head><body><h1>Docs</h1></body></html>';
const timeout = () => { throw Object.assign(new Error("The operation was aborted"), { name: "AbortError" }); };

// 같은 페이지에서 robots.txt 응답만 바꾼다.
const web = (url, robots, lang = "en") => runWebAudit(url, {
  lang,
  fetchImpl: async (requested) => {
    if (requested.endsWith("/robots.txt")) return robots();
    if (requested === url.split("#")[0]) return new Response(page, { headers: { "content-type": "text/html" } });
    return new Response("missing", { status: 404 });
  },
});
const extension = (url, robots, lang = "en") => evaluatePageSnapshot({ url, title: "Robots state fixture page", meta: {}, robots }, lang);
const access = (report) => report.items.find((item) => item.label === "Search & AI search crawlers");
const allBots = (report) => [...report.crawlerMatrix, ...report.crawlerUnverified];
const bot = (report, agent) => allBots(report).find((entry) => entry.agent === agent);

const states = [
  { name: "200", web: () => new Response("User-agent: *\nDisallow: /private\n"), ext: { status: 200, body: "User-agent: *\nDisallow: /private\n" }, state: "read", allowed: true },
  { name: "404", web: () => new Response("none", { status: 404 }), ext: { status: 404, body: "none" }, state: "no-file", allowed: true },
  { name: "429", web: () => new Response("slow", { status: 429 }), ext: { status: 429, body: "slow" }, state: "rate-limited", allowed: null },
  { name: "503", web: () => new Response("down", { status: 503 }), ext: { status: 503, body: "down" }, state: "server-error", allowed: null },
  { name: "timeout", web: timeout, ext: { status: 0, body: "", errorKind: "timeout" }, state: "timeout", allowed: null },
];

test("a ? query rule blocks only the matching URL and ignores the fragment, identically in CLI, web and extension", async (t) => {
  const rules = "User-agent: *\nDisallow: /*?draft=\n";
  assert.equal(robotsPathFor(`${origin}/docs?draft=yes#part`), "/docs?draft=yes");
  for (const [path, allowed] of [["/docs?draft=yes", false], ["/docs?draft=yes#intro", false], ["/docs", true], ["/docs#?draft=yes", true]]) {
    assert.equal(bot(await web(origin + path, () => new Response(rules)), "Googlebot").allowed, allowed, `web ${path}`);
    assert.equal(bot(extension(origin + path, { status: 200, body: rules }), "Googlebot").allowed, allowed, `extension ${path}`);
  }
  const fixture = await startHttpFixture(t, (url) => (url.pathname === "/robots.txt" ? { body: rules } : { headers: { "content-type": "text/html" }, body: page }));
  const blocked = await run(`${fixture.origin}/docs?draft=yes#part`);
  const decision = blocked.robots.otherCrawlers.find((entry) => entry.agent === "Googlebot");
  assert.deepEqual([blocked.robots.path, decision.decision, decision.group, decision.rule], ["/docs?draft=yes", "blocked", "*", { type: "disallow", path: "/*?draft=" }]);
  assert.equal((await run(`${fixture.origin}/docs`)).robots.otherCrawlers.find((entry) => entry.agent === "Googlebot").decision, "allowed");
});

test("web and extension share the CLI group merging, Allow precedence, agent prefix and path normalization rules", async () => {
  const rules = [
    "User-agent: *", "Disallow: /",
    "User-agent: googlebot/2.1", "Disallow: /events/",
    "User-agent: Googlebot*", "Allow: /events/public/", "Disallow: /events/public/",
    "User-agent: Slackbot", "Disallow: /events/",
    "User-agent: Yeti", "Disallow: /서울/", "Disallow: private",
  ].join("\r\n");
  const cases = [
    ["/events/public/a", "Googlebot", true], ["/events/private", "Googlebot", false], ["/other", "Googlebot", true],
    ["/other", "Bingbot", false], ["/events/a", "Slackbot-LinkExpanding", false], ["/%ec%84%9c%ec%9a%b8/a", "Yeti", false], ["/private", "Yeti", true],
  ];
  const source = readRobots({ status: 200, body: rules });
  for (const [path, agent, allowed] of cases) {
    assert.equal(evaluateRobots(source, agent, path).allowed, allowed, `shared ${agent} ${path}`);
    assert.equal(bot(await web(origin + path, () => new Response(rules)), agent).allowed, allowed, `web ${agent} ${path}`);
    assert.equal(bot(extension(origin + path, { status: 200, body: rules }), agent).allowed, allowed, `extension ${agent} ${path}`);
  }
});

test("200, 404, 429, 503 and timeouts stay distinct in the web API and the extension", async () => {
  for (const scenario of states) {
    const report = await web(origin + "/docs", scenario.web);
    const snapshot = extension(origin + "/docs", scenario.ext);
    for (const [surface, result] of [["web", report], ["extension", snapshot]]) {
      assert.equal(result.robots.fetch.state, scenario.state, `${surface} ${scenario.name}`);
      assert.equal(result.robots.path, "/docs");
      assert.equal(allBots(result).length, CRAWLERS.length);
      assert.equal(result.crawlerMatrix.length, scenario.allowed ? CRAWLERS.length : 0, `${surface} ${scenario.name}`);
      assert.ok(allBots(result).every((entry) => entry.allowed === scenario.allowed), `${surface} ${scenario.name}`);
      assert.ok(allBots(result).every((entry) => entry.decision === (scenario.allowed ? "allowed" : "unknown")));
    }
    if (scenario.allowed === null) {
      assert.equal(access(report).level, "INFO", scenario.name);
      assert.match(access(report).detail, /Unverified/);
      assert.ok(!report.items.some((item) => /allowed/i.test(item.detail) && item.level === "PASS" && ["crawlers", "social"].includes(item.category)), `no allow PASS for ${scenario.name}`);
      assert.ok(!snapshot.items.some((item) => item.category === "crawlers" && item.level === "PASS"));
    }
  }
  const missing = await web(origin + "/docs", states[1].web);
  const robotsItem = missing.items.find((item) => item.label === "robots.txt");
  assert.equal(robotsItem.level, "INFO");
  assert.match(robotsItem.detail, /HTTP 404/);
  assert.match(robotsItem.detail, /Google documentation: 4xx responses other than 429 are treated as no crawl restrictions/);
  assert.match(robotsItem.detail, /Naver documentation: 4xx allows all crawling/);
  assert.equal(access(missing).level, "PASS");
  assert.match(access(missing).detail, /No restriction rules because robots\.txt is missing/);
  assert.equal(bot(missing, "Googlebot").reference, "google");
  assert.equal(bot(missing, "Yeti").reference, "naver");
  assert.equal(bot(missing, "OAI-SearchBot").reference, "rfc9309");
});

test("engine-specific failure handling is attributed only to documented engines", async () => {
  const report = await web(origin + "/docs", states[3].web, "ko");
  const detail = report.items.find((item) => item.label === "robots.txt").detail;
  assert.match(detail, /Google 문서: 429·5xx·네트워크 오류·타임아웃은 서버 오류로 처리/);
  assert.match(detail, /네이버 문서: 5xx는 모두 허용하지 않음/);
  assert.match(detail, /그 밖의 봇: 개별 문서 미확인/);
  assert.match(detail, /미관측/);
  const limited = await web(origin + "/docs", states[2].web, "ko");
  assert.match(limited.items.find((item) => item.label === "robots.txt").detail, /네이버: HTTP 429 처리 방식을 따로 설명한 문서를 확인하지 못함/);
});

test("CLI keeps the fetch result and unknown decisions for 404, 429, 503 and a robots.txt timeout", async (t) => {
  let status = 404;
  const fixture = await startHttpFixture(t, (url) => (url.pathname === "/robots.txt"
    ? { status, body: "User-agent: *\nAllow: /\n" } : { headers: { "content-type": "text/html" }, body: page }));
  for (const [code, state, level] of [[404, "no-file", "INFO"], [429, "rate-limited", "WARN"], [503, "server-error", "FAIL"], [200, "read", "INFO"]]) {
    status = code;
    const result = await run(`${fixture.origin}/docs`);
    assert.deepEqual([result.robots.fetch.state, result.robots.fetch.status], [state, code]);
    const decisions = [...result.robots.crawlers, ...result.robots.otherCrawlers];
    assert.ok(decisions.every((entry) => entry.decision === (state === "read" || state === "no-file" ? "allowed" : "unknown")));
    assert.ok(result.results.some((row) => row.item === "robots.txt" && row.level === level), `${code} ${level}`);
    if (state !== "read") assert.ok(!result.results.some((row) => /차단 규칙 없음/.test(row.detail)));
    const html = renderReport({ schemaVersion: 1, generatedAt: "2026-12-01", locale: "ko", site: { pages: [result] },
      ai: { sampleSize: 0, byEngine: [], records: [], mentionRate: null, citationRate: null } });
    assert.equal(/<code>Googlebot<\/code> · 검색 · 미확인/.test(html), decisions[0].decision === "unknown", String(code));
  }

  const server = http.createServer((req, res) => {
    if (req.url !== "/robots.txt") res.writeHead(200, { "content-type": "text/html" }).end(page);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const result = await run(`http://127.0.0.1:${server.address().port}/docs`, { network: { signal: AbortSignal.timeout(1500) } });
  assert.equal(result.robots.fetch.state, "timeout");
  assert.ok(result.robots.crawlers.every((entry) => entry.decision === "unknown"));
  assert.ok(result.results.some((row) => row.item === "robots.txt" && row.level === "WARN" && /시간 초과/.test(row.detail)));
});

// 웹 UI의 인라인 스크립트를 DOM 대역에서 실행해 프롬프트와 화면 생성 함수를 시험한다.
async function webScript() {
  const html = await (await worker.fetch(new Request("https://visibility.example/"), {}, {})).text();
  const elements = new Map();
  const element = () => ({
    value: "", checked: false, innerHTML: "", textContent: "", disabled: false,
    classList: { add() {}, remove() {} }, addEventListener() {}, getAttribute: () => "",
  });
  const context = vm.createContext({
    URLSearchParams,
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
  return { context, elements };
}

test("web checklist and every AI prompt locale keep unverified robots state without change requests", async () => {
  const { context, elements } = await webScript();
  const report = await web(origin + "/docs", states[3].web);
  // 이전 점검에서 켜 둔 토글이 있어도 미확인 상태는 변경 요청이 되지 않는다.
  vm.runInContext('botOverrides = { Googlebot: false, GPTBot: true }', context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.getBotChanges(report))), { toAllow: [], toBlock: [], count: 0 });
  const unverified = {
    en: /crawler access is unverified\. Do not change robots\.txt/, ko: /허용 여부가 미확인이야/, ja: /許可状況は未確認です/,
    es: /sin verificar/, zh: /放行状态未确认/,
  };
  for (const [lang, expected] of Object.entries(unverified)) {
    const prompt = context.buildAiPrompt(report, lang);
    assert.match(prompt, expected, lang);
    assert.match(prompt, /server-error \(HTTP 503\)/, lang);
    assert.doesNotMatch(prompt, /User-agent: |Disallow: \/|Allow: \//, lang);
    assert.doesNotMatch(prompt, /these search\/AI search bots are blocked|현재 차단된/, lang);

    vm.runInContext(`lang = ${JSON.stringify(lang)}`, context);
    context.renderReport(report);
    const screen = elements.get("results").innerHTML;
    assert.doesNotMatch(screen, /data-bot-toggle/, lang);
    assert.ok(screen.includes(vm.runInContext(`COPY[${JSON.stringify(lang)}].unverified`, context)), lang);
    assert.ok(screen.includes(vm.runInContext(`COPY[${JSON.stringify(lang)}].robotsUnread`, context).replace(/"/g, "&quot;")), lang);
  }
  const readable = await web(origin + "/docs", states[0].web);
  vm.runInContext('botOverrides = { GPTBot: false }', context);
  assert.match(context.buildAiPrompt(readable, "en"), /User-agent: GPTBot\nDisallow: \//);
  assert.doesNotMatch(context.buildAiPrompt(readable, "en"), /unverified/);
});

test("extension prompt keeps unverified state across locales and ignores overrides for unknown bots", () => {
  const report = extension(origin + "/docs", { status: 503, body: "" });
  for (const lang of ["en", "ko", "ja", "es", "zh"]) {
    const prompt = buildExtensionPrompt(report, { Googlebot: false, GPTBot: true }, lang);
    assert.match(prompt, /server-error \(HTTP 503\)/, lang);
    assert.doesNotMatch(prompt, /User-agent: |Disallow: \//, lang);
  }
});

test("Kimi toggles generate explicit rules in five locales only when robots.txt was observed", async () => {
  const { context, elements } = await webScript();
  const url = origin + "/docs";
  const rules = "User-agent: Kimi-SearchBot\nDisallow: /\n";
  const reports = [
    [await web(url, () => new Response(rules)), extension(url, { status: 200, body: rules }), true],
    [await web(url, states[3].web), extension(url, states[3].ext), false],
  ];
  const overrides = { "Kimi-SearchBot": true, "Kimi-User": false, KimiBot: false };
  context.overrides = overrides;
  for (const [site, ext, readable] of reports) {
    for (const [lang, note] of Object.entries(CRAWLER_SCOPE_NOTES)) {
      vm.runInContext(`lang = ${JSON.stringify(lang)}; botOverrides = overrides`, context);
      context.renderReport(site);
      const markup = elements.get("results").innerHTML;
      assert.ok(markup.includes(note), lang);
      for (const [agent, allow] of Object.entries(overrides)) {
        assert.equal(markup.includes(`data-bot-toggle="${agent}"`), readable);
        const directive = `User-agent: ${agent}\n${allow ? "Allow" : "Disallow"}: /`;
        for (const prompt of [context.buildAiPrompt(site, lang), buildExtensionPrompt(ext, overrides, lang)]) {
          assert.ok(prompt.includes(note));
          assert.equal(prompt.includes(directive), readable);
        }
      }
    }
  }
});

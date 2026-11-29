import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseAiReferrals } from "../skills/seo-orchestrator/scripts/ai-referrals.mjs";
import { analyzeObservations } from "../skills/seo-orchestrator/scripts/observations.mjs";
import { renderReport } from "../skills/seo-orchestrator/scripts/visibility-report.mjs";

test("GA4 fixture aggregates available metrics and combines ChatGPT host aliases", async () => {
  const input = await readFile(new URL("../examples/ai-referrals/ga4.csv", import.meta.url), "utf8");
  assert.deepEqual(parseAiReferrals(input), {
    format: "analytics-csv", totals: { sessions: 6, views: 11 },
    byEngine: [
      { engine: "ChatGPT", sessions: 5, views: 9, landingPages: [
        { page: "/k8s/vpa", sessions: 3, views: 5 },
        { page: "/k8s/vpa?topic=cpu,memory", sessions: 2, views: 4 },
      ] },
      { engine: "Perplexity", sessions: 1, views: 2, landingPages: [
        { page: "/k8s/vpa/updates", sessions: 1, views: 2 },
      ] },
    ],
  });
});

test("localized CSV preserves missing metrics and groups repeated landing pages", () => {
  const korean = parseAiReferrals("\uFEFF세션 소스/매체;방문 페이지;세션 수\r\nclaude.ai / referral;/가이드;1,200\r\nCLAUDE.AI / referral;/가이드;2\r\nclaude.ai / referral;(not set);3");
  assert.deepEqual(korean.totals, { sessions: 1205 });
  assert.deepEqual(korean.byEngine[0].landingPages, [{ page: "/가이드", sessions: 1202 }]);
  const japanese = parseAiReferrals("セッションの参照元 / メディア,ランディング ページ,表示回数\ngemini.google.com / referral,/設定,4");
  assert.deepEqual(japanese.byEngine, [{ engine: "Gemini", views: 4, landingPages: [{ page: "/設定", views: 4 }] }]);
});

test("referral host matching recognizes all configured engines and rejects lookalikes", () => {
  const sources = ["https://copilot.microsoft.com/", "https://www.you.com", "https://phind.com",
    "https://chatgpt.com.example.org", "https://notchatgpt.com", "https://chatgpt.com@evil.example",
    "https://evil.example/?next=chatgpt.com", "ftp://chatgpt.com", "https://chatgpt.com\\other", "-"];
  const referrals = parseAiReferrals("Referrer,Views\n" + sources.map(source => source + ",1").join("\n"));
  assert.deepEqual(referrals.byEngine.map(row => row.engine), ["Copilot", "You.com", "Phind"]);
  assert.deepEqual(referrals.totals, { views: 3 });
});

test("access CSV counts successful GET requests when method and status are available", () => {
  const data = ["リファラー;リクエスト パス;リクエスト メソッド;ステータス コード",
    "https://chatgpt.com/;/vpa;GET;200", "https://chatgpt.com/;/vpa;GET;206",
    "https://chatgpt.com/;/vpa;HEAD;200", "https://chatgpt.com/;/missing;GET;404",
    "https://example.org/;/vpa;GET;200"].join("\n");
  assert.deepEqual(parseAiReferrals(data), {
    format: "access-csv", totals: { requests: 2 }, byEngine: [
      { engine: "ChatGPT", requests: 2, landingPages: [{ page: "/vpa", requests: 2 }] },
    ],
  });
});

test("Combined logs use referrer and request path without exposing client identifiers", () => {
  const entry = (request, status, referrer) =>
    `192.0.2.1 - alice [29/Nov/2026:04:00:00 +0900] "${request}" ${status} 100 "${referrer}" "Agent \\"quoted\\""`;
  const log = [
    entry("GET /vpa?mode=auto HTTP/1.1", 200, "https://chat.openai.com/private-path"),
    entry("GET /vpa HTTP/2.0", 200, "https://perplexity.ai/"),
    entry("GET /missing HTTP/2.0", 404, "https://claude.ai/"),
    entry("GET /vpa HTTP/2.0", 200, "-"),
  ].join("\n");
  const report = parseAiReferrals(log);
  assert.equal(report.format, "combined-log");
  assert.deepEqual(report.totals, { requests: 2 });
  assert.deepEqual(report.byEngine[0].landingPages, [{ page: "/vpa?mode=auto", requests: 1 }]);
  assert.doesNotMatch(JSON.stringify(report), /192\.0\.2\.1|alice|private-path|Agent/);
  assert.throws(() => parseAiReferrals(log + "\ninvalid"), /5행/);
});

test("bad inputs fail and a valid export with no AI referrals has measured zero", () => {
  assert.deepEqual(parseAiReferrals("Session source,Sessions\ngoogle,22").totals, { sessions: 0 });
  for (const input of [
    "", "source,favorites\nfoo,5", "Session source,Sessions,Sessions\nchatgpt.com,2,2",
    "Session source,Sessions\nchatgpt.com,2,unexpected", 'Session source,Sessions\n"chatgpt.com,2',
    "Session source,Sessions\nchatgpt.com,-3",
    "Session source,Sessions\nchatgpt.com,9007199254740991\nclaude.ai,1",
  ]) assert.throws(() => parseAiReferrals(input));
});

test("HTML places observed citations alongside referrals and escapes landing values", () => {
  const ai = analyzeObservations({ brand: "Example", domains: ["example.org"], observations: [{
    engine: "chatgpt", query: "VPA update modes", observedAt: "2026-11-29",
    answer: "Example", sources: ["https://example.org/vpa"],
  }] });
  const report = {
    brand: "Example", generatedAt: "2026-11-29", site: { pages: [] }, ai,
    aiReferrals: parseAiReferrals("Session source,Landing page,Views\nchatgpt.com,/<script>,7"),
  };
  for (const [locale, heading] of [["ko", "AI 답변 인용과 실제 유입"], ["en", "AI answer citations and referral traffic"]]) {
    const html = renderReport({ ...report, locale });
    assert.ok(html.includes(heading));
    assert.match(html, /ChatGPT<\/th><td>100% \(1\/1\)<\/td><td>7/);
    assert.match(html, /\/&lt;script&gt;/);
    assert.doesNotMatch(html, /\/<script>/);
  }
});

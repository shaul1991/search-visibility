import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { test } from "node:test";
import { mergeExternalSignals } from "../skills/seo-orchestrator/scripts/external-signals.mjs";
import { readExternalSignalFiles } from "../skills/seo-orchestrator/scripts/external-signals-ui.mjs";
import { compareRenderingEvidence, renderingEvidence } from "../skills/seo-orchestrator/scripts/rendering-evidence.mjs";
import { renderSavedReport } from "../skills/seo-orchestrator/scripts/visibility-report.mjs";
import { compareReports } from "../skills/seo-orchestrator/scripts/visibility-comparison.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { runWebAudit } from "../web/audit.mjs";
import { startHttpFixture } from "./loopback.mjs";
import { analyzeCrawlerLog } from "../skills/seo-orchestrator/scripts/crawler-logs.mjs";

const exec = promisify(execFile);
const pageA = "https://example.org/docs";
const pageB = "https://example.org/api?version=2";
const pageC = "https://example.org/private";
const pageD = "https://example.org/old";
const baseHtml = "<html><head><title>Docs</title></head><body><main>Welcome</main></body></html>";
const rendered = `<html><head><title>Docs &lt;script&gt;unsafe&lt;/script&gt;</title>
<meta name="description" content="New client description">
<script type="application/ld+json">{"@type":"Organization","name":"Site"}</script></head>
<body><main>${"Rendered text. ".repeat(30)}</main></body></html>`;

function report(pages) {
  return {
    schemaVersion: 1, locale: "en", generatedAt: "2026-10-01T00:00:00Z",
    searchPerformance: null, ai: { byEngine: [], sampleSize: 0 },
    site: { pages, discoveryErrors: [], truncated: false },
  };
}

function page(target, score, evidence = renderingEvidence(baseHtml)) {
  return { target, ciScore: { value: score }, renderingEvidence: evidence, results: [{ level: "FAIL", channel: "Metadata", item: "Title", detail: "Missing" }] };
}

const gsc = `Page,Clicks,Impressions\n${pageA},6,120\n${pageB},5,60\n${pageC},13,240\n${pageD},3,72\nhttps://other.example/,1,5000\n`;
const ga4 = "Landing page + query string,Session source / medium,Sessions\n/docs,chatgpt.com / referral,9\n/docs,newsletter / email,11\n/api?version=2,perplexity.ai / referral,30\n/api?version=1,claude.ai / referral,100\n";

test("joins only observed audited paths and computes a deterministic top priority", () => {
  const original = report([page(pageA, 33), page(pageB, 66),
    { ...page(pageC, 0), indexing: { intent: "exclude", verdict: "intended-exclusion", blocks: [] } }, page(pageD, null)]);
  const result = mergeExternalSignals({ report: original, gsc, ga4, rendered: { url: pageA, html: rendered } });
  assert.equal(original.externalSignals, undefined);
  assert.deepEqual(result.externalSignals.coverage.search, { rows: 5, matched: 4, queryOnly: 0 });
  assert.deepEqual(result.externalSignals.coverage.traffic, { rows: 4, matched: 3, sourceObserved: true, origin: "https://example.org" });
  assert.deepEqual(result.externalSignals.rows[0].traffic, { sessions: 20, aiSessions: 9 });
  assert.equal(result.externalSignals.rows[2].traffic, null);
  assert.deepEqual(result.externalSignals.priorities.map(row => row.url), [pageA, pageB]);
  assert.equal(result.externalSignals.priorities[0].priority, 0.67);
  assert.deepEqual(result.externalSignals.rendering[0].findings, [
    { field: "title", code: "changed-on-render" }, { field: "description", code: "client-only" },
    { field: "json-ld", code: "client-only" }, { field: "body", code: "client-content-growth" },
  ]);
  const saved = renderSavedReport(result);
  assert.match(saved, /External signals and priority pages/);
  assert.match(saved, /Checks by category/);
  assert.match(saved, /Server HTML and rendered DOM comparison/);
  assert.match(saved, /&lt;script&gt;unsafe&lt;\/script&gt;/);
  assert.doesNotMatch(saved, /<script>unsafe<\/script>/);
  const comparison = withLocale("en", () => compareReports(original, result));
  assert.deepEqual(comparison.notCompared.find(row => row.code === "externalSignals")?.sides, ["after"]);
});

test("accepts Search Console and GA4 formatted API JSON with exact dimension matching", () => {
  const original = report([page(pageA, 33), page(pageB, 66)]);
  const gsc = { dimensions: ["query", "page"], rows: [
    { keys: ["seo", pageA], impressions: 50, clicks: 2 },
    { keys: ["web", pageA], impressions: 30, clicks: 1 },
    { keys: ["seo", pageB], impressions: 40, clicks: 4 },
  ] };
  const ga4 = { dimensionHeaders: [{ name: "sessionSource" }, { name: "landingPagePlusQueryString" }], metricHeaders: [{ name: "sessions" }],
    rows: [{ dimensionValues: [{ value: "gemini.google.com" }, { value: "/docs" }], metricValues: [{ value: "11" }] },
      { dimensionValues: [{ value: "direct" }, { value: pageB }], metricValues: [{ value: "2" }] }] };
  const result = mergeExternalSignals({ report: original, gsc: JSON.stringify(gsc), ga4 });
  assert.deepEqual(result.externalSignals.rows.map(({ search, traffic }) => [search, traffic]), [
    [{ impressions: 80, clicks: 3 }, { sessions: 11, aiSessions: 11 }],
    [{ impressions: 40, clicks: 4 }, { sessions: 2, aiSessions: 0 }],
  ]);
});

test("preserves missing signal status for query-only exports, mixed origins and older reports", () => {
  const old = report([{ ...page(pageA, 0), renderingEvidence: undefined }, page("https://other.example/docs", 50)]);
  const result = mergeExternalSignals({
    report: old, gsc: "Query,Clicks,Impressions\nfixture query,2,10\n", ga4,
    rendered: { url: pageA, html: rendered },
  }).externalSignals;
  assert.deepEqual(result.coverage.search, { rows: 1, matched: 0, queryOnly: 1 });
  assert.equal(result.coverage.traffic.origin, null);
  assert.deepEqual(result.rows, []);
  assert.equal(result.rendering[0].status, "unverified");
  assert.equal(result.rendering[0].reason, "static-evidence-unavailable");
  assert.deepEqual(result.rendering[0].findings, []);
  const restored = mergeExternalSignals({ report: old, ga4, ga4Origin: "https://example.org", rendered: { url: pageA, html: rendered, staticHtml: baseHtml } });
  assert.equal(restored.externalSignals.rows[0].traffic.sessions, 20);
  assert.equal(restored.externalSignals.rendering[0].status, "compared");
  assert.throws(() => withLocale("en", () =>
    mergeExternalSignals({ report: old, rendered: { url: "https://another.example/", html: rendered } })), /audited URL/i);
  assert.equal(compareRenderingEvidence(renderingEvidence(baseHtml, { bodyComplete: false }), renderingEvidence(rendered)).reason, "incomplete-html");
});

test("does not use unlabelled GSC keys or incomplete source attribution as complete evidence", () => {
  const result = mergeExternalSignals({
    report: report([page(pageA, 0)]),
    gsc: { rows: [{ keys: [pageA], impressions: 100, clicks: 2 }] },
    ga4: [{ landingPage: "/docs", sessionSource: "chatgpt.com", sessions: 7 }, { landingPage: "/docs", sessions: 9 }],
  }).externalSignals;
  assert.equal(result.coverage.search.matched, 0);
  assert.deepEqual(result.rows[0].traffic, { sessions: 16, aiSessions: null, observedAiSessions: 7 });
  assert.deepEqual(result.priorities, []);
});

test("makes the same compact SSR evidence for CLI and Web audits", async t => {
  const { origin } = await startHttpFixture(t, url => url.pathname === "/docs"
    ? { headers: { "content-type": "text/html" }, body: baseHtml } : { status: 404 });
  const local = await run(origin + "/docs");
  const web = await runWebAudit(pageA, { fetchImpl(requested) {
    return Promise.resolve(requested === pageA ? new Response(baseHtml, { headers: { "content-type": "text/html" } })
      : new Response(null, { status: 404 }));
  } });
  assert.deepEqual(local.renderingEvidence, web.renderingEvidence);
  assert.deepEqual(local.renderingEvidence, renderingEvidence(baseHtml));
  assert.ok(!JSON.stringify(web.renderingEvidence).includes("Welcome"));
});

test("writes merged data and self-contained HTML through the CLI file adapter", async t => {
  const folder = await mkdtemp(join(tmpdir(), "visibility-merge-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const original = report([page(pageA, 0)]);
  await Promise.all([
    writeFile(join(folder, "audit.json"), JSON.stringify(original)), writeFile(join(folder, "gsc.csv"), gsc),
    writeFile(join(folder, "ga4.csv"), ga4), writeFile(join(folder, "rendered.html"), rendered),
  ]);
  const script = resolve("skills/seo-orchestrator/scripts/visibility.mjs");
  await exec(process.execPath, [script, "--merge-signals", "audit.json", "--gsc", "gsc.csv", "--ga4", "ga4.csv",
    "--rendered-html", "rendered.html", "--out", "merged", "--lang", "en"], { cwd: folder });
  const output = JSON.parse(await readFile(join(folder, "merged", "report.json"), "utf8"));
  assert.deepEqual(output.externalSignals, mergeExternalSignals({ report: original, gsc, ga4, rendered: { html: rendered } }).externalSignals);
  assert.match(await readFile(join(folder, "merged", "index.html"), "utf8"), /External signals and priority pages/);
  assert.deepEqual(JSON.parse(await readFile(join(folder, "audit.json"), "utf8")), original);
});

test("file selection reads external inputs locally and preserves compact capture evidence", async () => {
  const original = report([page(pageA, 0)]);
  const file = value => ({ size: Buffer.byteLength(value), text: async () => value });
  const inputs = await readExternalSignalFiles({
    report: file(JSON.stringify(original)), gsc: file(gsc), ga4: file(ga4), renderedHtml: file(rendered), renderedUrl: pageA,
  });
  const expected = mergeExternalSignals({ report: original, gsc, ga4, rendered: { url: pageA, html: rendered } });
  assert.deepEqual(mergeExternalSignals(inputs), expected);
  assert.ok(!JSON.stringify(expected.externalSignals).includes("Rendered text."));
  await assert.rejects(readExternalSignalFiles({ report: file(JSON.stringify(original)), staticHtml: file(baseHtml) }), { code: "captureError" });
});

test("offline saved reports show draft, probe and log sections without exposing draft markup", () => {
  const reportHtml = renderSavedReport({
    ...report([]),
    geoAssets: { assets: [{ path: "example.json", content: "</pre><script>draftLeak()</script>" }], warnings: [] },
    probe: { citationDomains: [{ domain: "source.example", answers: 1 }], factCheck: { mismatches: 1, omissions: 1 },
      sampleSize: 1, brands: [{ brand: "Fixture", own: true, mentions: 1, mentionRate: 1, shareOfVoice: 1 }] },
    botLogs: analyzeCrawlerLog('127.0.0.1 - - [04/Dec/2026:10:00:00 +0000] "GET /docs HTTP/1.1" 403 12 "-" "GPTBot/1.0"\n'),
  });
  assert.match(reportHtml, /Search visibility file drafts/);
  assert.match(reportHtml, /&lt;\/pre&gt;&lt;script&gt;draftLeak\(\)&lt;\/script&gt;/);
  assert.doesNotMatch(reportHtml, /<script>draftLeak/);
  assert.match(reportHtml, /Share of mentions in the API sample/);
  assert.match(reportHtml, /Crawler access logs/);
  assert.match(reportHtml, /GPTBot/);
});

test("MCP stores a new merged report, preserves its source, and exposes it as latest", async t => {
  const folder = await mkdtemp(join(tmpdir(), "visibility-merge-mcp-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const original = report([page(pageA, 0)]);
  await Promise.all([
    writeFile(join(folder, "audit.json"), JSON.stringify(original)), writeFile(join(folder, "gsc.csv"), gsc),
    writeFile(join(folder, "ga4.csv"), ga4), writeFile(join(folder, "rendered.html"), rendered),
  ]);
  const rpc = (id, method, params) => ({ jsonrpc: "2.0", id, method, params });
  const merge = id => rpc(id, "tools/call", { name: "merge_external_signals", arguments: {
    auditReportPath: "audit.json", gscDataPath: "gsc.csv", ga4DataPath: "ga4.csv", renderedHtmlPath: "rendered.html",
  } });
  const input = [
    rpc(1, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "fixture", version: "1" } }),
    rpc(undefined, "notifications/initialized"), merge(2),
    rpc(3, "resources/read", { uri: "visibility://reports/latest" }), merge(4),
  ].map(row => JSON.stringify(row)).join("\n") + "\n";
  const script = resolve("skills/seo-orchestrator/scripts/visibility.mjs");
  const child = spawnSync(process.execPath, [script, "mcp", "--lang", "en"], { cwd: folder, input, encoding: "utf8", timeout: 15000 });
  assert.equal(child.status, 0, child.stderr);
  const replies = new Map(child.stdout.trim().split("\n").map(row => {
    const reply = JSON.parse(row);
    return [reply.id, reply];
  }));
  const merged = JSON.parse(replies.get(2).result.content[0].text);
  const expected = mergeExternalSignals({ report: original, gsc, ga4, rendered: { html: rendered } });
  assert.equal(merged.outputPath, "merged-report.json");
  assert.deepEqual(merged.report, expected);
  assert.deepEqual(JSON.parse(replies.get(3).result.contents[0].text), expected);
  assert.equal(replies.get(4).result.isError, true);
  assert.deepEqual(JSON.parse(await readFile(join(folder, "audit.json"), "utf8")), original);
});

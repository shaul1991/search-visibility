import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { analyzeCrawlerLog, createCrawlerLogAnalysis, renderCrawlerLogReport } from "../skills/seo-orchestrator/scripts/crawler-logs.mjs";
import { analyzeCrawlerLogFiles } from "../skills/seo-orchestrator/scripts/crawler-logs-cli.mjs";
import { analyzeCrawlerLogSelections } from "../skills/seo-orchestrator/scripts/crawler-logs-ui.mjs";

const access = (target, status, agent) => `192.0.2.1 - - [31/Oct/2026:00:00:00 +0000] "GET ${target} HTTP/1.1" ${status} 9` +
  (agent === undefined ? "" : ` "https://referrer.example/" "${agent}"`);
const snapshot = {
  url: "https://www.example.com/robots.txt",
  text: "User-agent: GPTBot\nDisallow: /products?session=redacted\n",
};
const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url));
const rows = [
  access("/products?session=redacted", 403, "Mozilla/5.0 (compatible; GPTBot/1.0; +https://openai.com/gptbot)"),
  access("/products?session=other", 403, "GPTBot"),
  access("/products?session=other", 301, "OAI-SearchBot/1.0"),
  access("/bad", 503, "Claude-Web/1.0"),
  access("/ratelimit", 429, "PerplexityBot"),
  access("/redirect", 302, "ChatGPT-User/1.0"),
  access("/present", 200, "Bytespider/1.0"),
  access("/missing", 404, "Yeti/1.0"),
  access("/secret", 404, "Google-Extended"),
  access("/secret", 404, "Google-Extended-Fake"),
  access("/human", 200, "Mozilla/5.0; https://example.org/gptbot"),
  access("/unknown", 200),
  "malformed",
];

test("combined logs count crawler UA claims and compare only recorded 403 responses to the supplied policy", () => {
  const report = analyzeCrawlerLog(rows.join("\r\n"), { format: "nginx", robots: snapshot });
  assert.deepEqual(report.records, { total: 13, matched: 8, nonCrawler: 3, withoutUserAgent: 1, invalid: 1 });
  assert.deepEqual(report.topPaths[0], { path: "/products", requests: 3 });
  assert.deepEqual(Object.fromEntries(report.byCrawler.map(({ agent, statuses }) => [agent, Object.keys(statuses).filter(key => statuses[key])])),
    { GPTBot: ["403"], Bytespider: ["200"], "ChatGPT-User": ["301/302"], "Claude-Web": ["5xx"], "OAI-SearchBot": ["301/302"],
      PerplexityBot: ["429"], Yeti: ["404"] });
  assert.deepEqual(report.robotsComparison, {
    snapshotUrl: snapshot.url, snapshotState: "read", scope: "historical-403-vs-user-supplied-snapshot",
    observed403: 2, allowedBySnapshot: 1, blockedBySnapshot: 1, unverified: 0,
  });
  assert.equal(report.attribution, "user-agent-claims");
  assert.doesNotMatch(JSON.stringify(report), /192\.0\.2\.1|session=|Mozilla\/|referrer\.example|Google-Extended/);
  assert.throws(() => analyzeCrawlerLog("", { robots: { ...snapshot, url: "https://www.example.com/?x=1" } }), /robots\.txt/);
  assert.deepEqual(analyzeCrawlerLog(rows[11], { format: "clf" }).records,
    { total: 1, matched: 0, nonCrawler: 0, withoutUserAgent: 1, invalid: 0 });
});

test("Cloudflare logs preserve host and query scope for comparison without storing the raw input", () => {
  const make = (overrides = {}) => JSON.stringify({
    ClientRequestHost: "www.example.com", ClientRequestScheme: "https", ClientRequestURI: "/products?session=redacted",
    ClientRequestUserAgent: "GPTBot/1.0", EdgeResponseStatus: 403, ...overrides,
  });
  const body = [make(), make({ ClientRequestHost: "blog.example.com" }),
    make({ ClientRequestURI: undefined, ClientRequestPath: "/products" }),
    make({ ClientRequestScheme: "http" })].join("\n");
  const report = analyzeCrawlerLog(body, { format: "cloudflare-json", robots: snapshot });
  assert.equal(report.records.matched, 4);
  assert.equal(report.robotsComparison.blockedBySnapshot, 1);
  assert.equal(report.robotsComparison.unverified, 3);
  assert.deepEqual(report.topPaths, [{ path: "/products", requests: 4 }]);
  assert.equal(analyzeCrawlerLog(body, { format: "cloudflare-json", robots: { ...snapshot, text: "<!doctype html>" } })
    .robotsComparison.snapshotState, "unverified");
});

test("Vercel drain arrays and NDJSON agree across varied text chunk boundaries", () => {
  const records = [
    { source: "build", message: 'Unrelated [ ] { } "\\"' },
    { source: "lambda", proxy: { userAgent: ["Mozilla/5.0", "Claude-User/1.0"], statusCode: 200, path: "/api/a?token=123" } },
    { source: "redirect", proxy: { userAgent: ["Perplexity-User"], statusCode: 302, path: "/한글/문서" } },
    { source: "static", proxy: { userAgent: ["Perplexity-User"], statusCode: -1, path: "/docs" } },
  ];
  const options = { format: "vercel" };
  const expected = analyzeCrawlerLog(records.map(JSON.stringify).join("\n"), options);
  for (const size of [1, 2, 23, 97]) {
    const text = JSON.stringify(records, null, 2);
    const analysis = createCrawlerLogAnalysis(options);
    for (let i = 0; i < text.length; i += size) analysis.write(text.slice(i, i + size));
    analysis.endFile();
    assert.deepEqual(analysis.result(), expected);
  }
  assert.equal(expected.records.withoutUserAgent, 1);
  assert.equal(expected.byCrawler[0].statuses.unverified, 1);
  assert.equal(analyzeCrawlerLog('[{"source":"build"}', options).records.invalid, 1);
  assert.equal(analyzeCrawlerLog('[{"source":"build"},]', options).records.invalid, 1);
});

test("latest visit, bounded distinct paths and scoped errors use real request evidence", () => {
  const row = (path, status, agent, timestamp) =>
    access(path, status, agent).replace("31/Oct/2026:00:00:00 +0000", timestamp);
  const report = analyzeCrawlerLog([
    row("/docs?token=secret", 401, "Amazonbot/1.0", "31/Oct/2026:09:00:00 +0900"),
    row("/docs?token=secret", 500, "Amazonbot/1.0", "31/Oct/2026:03:00:00 +0000"),
    row("/closed", 403, "Amazonbot/1.0", "31/Oct/2026:01:00:00 +0000"),
    row("/missing", 404, "CCBot/2.0", "31/Oct/2026:00:00:00 +0000"),
    row("/timeless", 200, "CCBot/2.0", "31/Feb/2026:00:00:00 +0000"),
    row("/policy-only", 200, "Applebot-Extended", "31/Oct/2026:00:00:00 +0000"),
  ].join("\n"), { robots: { ...snapshot, text: "User-agent: *\nDisallow: /closed" } });
  const [amazon, commonCrawl] = report.byCrawler;
  assert.deepEqual([amazon.agent, amazon.distinctPaths, amazon.distinctPathsExact, amazon.latestVisitAt],
    ["Amazonbot", 2, true, "2026-10-31T03:00:00.000Z"]);
  assert.deepEqual([commonCrawl.agent, commonCrawl.distinctPaths, commonCrawl.withoutTimestamp, commonCrawl.latestVisitAt],
    ["CCBot", 2, 1, "2026-10-31T00:00:00.000Z"]);
  assert.ok(!report.byCrawler.some(bot => bot.agent === "Applebot-Extended"));
  assert.deepEqual(report.bottlenecks.paths.map(({ path, status, reason }) => [path, status, reason]), [
    ["/docs", 401, "allowed-by-snapshot"], ["/docs", 500, "allowed-by-snapshot"], ["/missing", 404, "observed-not-found"],
  ]);
  assert.deepEqual(report.bottlenecks.snapshotComparison, { allowedBySnapshot: 2, blockedBySnapshot: 1, unverified: 0 });
  assert.doesNotMatch(JSON.stringify(report), /token=secret/);
  assert.match(renderCrawlerLogReport(report, { locale: "en" }), /Crawl bottlenecks and missing pages/);
});

test("Cloudflare nanoseconds and Vercel UTC milliseconds normalize to a recent visit", () => {
  const latest = "2026-10-31T00:00:00.123Z";
  const epoch = Date.parse(latest);
  const cf = analyzeCrawlerLog(JSON.stringify({
    ClientRequestURI: "/", ClientRequestUserAgent: "GPTBot", EdgeResponseStatus: 200, EdgeStartTimestamp: epoch + "012345",
  }), { format: "cloudflare-json" });
  const vercel = analyzeCrawlerLog(JSON.stringify({
    userAgent: "GPTBot", path: "/", statusCode: 200, timestamp: epoch,
  }), { format: "vercel" });
  assert.equal(cf.byCrawler[0].latestVisitAt, latest);
  assert.equal(vercel.byCrawler[0].latestVisitAt, latest);
});

test("oversized records do not obstruct later records and bounded path counts are identified", () => {
  const oversized = "x".repeat(1100000);
  const all = [oversized, ...Array.from({ length: 1200 }, (_, index) => access(`/catalog/${index}`, 200, "GPTBot")),
    ...Array.from({ length: 100 }, () => access("/high-volume", 200, "GPTBot"))].join("\n");
  const report = analyzeCrawlerLog(all);
  assert.equal(report.records.invalid, 1);
  assert.equal(report.records.matched, 1300);
  assert.deepEqual(report.pathCoverage, { exact: false, maxUndercount: 1, withoutPath: 0 });
  assert.deepEqual(report.topPaths[0], { path: "/high-volume", requests: 100 });
  assert.equal(report.byCrawler[0].distinctPaths, 1024);
  assert.equal(report.byCrawler[0].distinctPathsExact, false);
  const hugeObject = `[{"message":"${oversized}"},{"proxy":{"userAgent":["GPTBot"],"path":"/ok","statusCode":200}}]`;
  const vercel = analyzeCrawlerLog(hugeObject, { format: "vercel" });
  assert.equal(vercel.records.invalid, 1);
  assert.deepEqual(vercel.topPaths, [{ path: "/ok", requests: 1 }]);
});

test("Node, browser and inline analysis share results for plain, gzip and split input", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "sv-crawler-logs-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "nested"));
  const inputs = [rows[0], access("/문서", 200, "GPTBot")];
  const zipped = gzipSync(inputs[1]);
  await writeFile(join(dir, "a.log"), inputs[0]);
  await writeFile(join(dir, "nested", "b.log.gz"), zipped);
  await writeFile(join(dir, "unrelated"), "not a log");
  const options = { format: "nginx", robots: snapshot };
  const expected = analyzeCrawlerLog(inputs.join("\n"), options);
  assert.deepEqual(await analyzeCrawlerLogFiles(join(dir, "**", "?.log*"), options), expected);
  const fromBytes = (name, bytes) => ({
    name, stream() {
      return new ReadableStream({
        start(controller) {
          for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
          controller.close();
        },
      });
    },
  });
  const encoded = new TextEncoder().encode(inputs[0]);
  assert.deepEqual(await analyzeCrawlerLogSelections([fromBytes("a.log", encoded), fromBytes("b.log.gz", zipped)], options), expected);
  await assert.rejects(analyzeCrawlerLogFiles(join(dir, "*.json"), options), /로그|log files/);
});

test("standalone HTML is bilingual, escapes log paths and reports sampling conditions", () => {
  const report = analyzeCrawlerLog(access("/<script>alert(1)</script>", 403, "GPTBot"), { robots: snapshot });
  const en = renderCrawlerLogReport(report, { locale: "en" });
  const ko = renderCrawlerLogReport(report, { locale: "ko" });
  assert.match(en, /User-Agent claims/);
  assert.match(en, /Historical HTTP 403 records/);
  assert.match(en, /&lt;script&gt;/);
  assert.doesNotMatch(en, /<script>|<a href=/);
  assert.match(ko, /크롤러 액세스 로그/);
});

test("CLI and local MCP provide the same crawl log analysis", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "sv-crawler-log-channels-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const accessFile = join(dir, "access.log");
  const robotsFile = join(dir, "robots.txt");
  const htmlFile = join(dir, "crawler-logs.html");
  const logText = rows.join("\n");
  await Promise.all([writeFile(accessFile, logText), writeFile(robotsFile, snapshot.text)]);
  const run = (args, input) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", input, timeout: 15000 });
  const expected = analyzeCrawlerLog(logText, { format: "nginx", robots: snapshot });
  const collected = run(["--parse-logs", accessFile, "--format", "nginx", "--robots-file", robotsFile, "--robots-url", snapshot.url, "--output", htmlFile, "--lang", "en"]);
  assert.equal(collected.status, 0, collected.stderr);
  assert.deepEqual(JSON.parse(collected.stdout), expected);
  const output = await readFile(htmlFile, "utf8");
  assert.match(output, /class="audit-help"/);
  assert.match(output, /Search Visibility groups recorded requests by the User-Agent/);
  const incomplete = run(["--parse-logs", accessFile, "--robots-file", robotsFile]);
  assert.equal(incomplete.status, 2, incomplete.stderr);
  const messages = [
    { method: "initialize", id: 1, params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } } },
    { method: "notifications/initialized" },
    { method: "tools/call", id: 2, params: { name: "analyze_crawler_logs", arguments: { text: logText, format: "nginx", robots: snapshot } } },
  ];
  const input = messages.map(message => JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n").join("");
  const viaMcp = run(["mcp", "--lang", "en"], input);
  assert.equal(viaMcp.status, 0, viaMcp.stderr);
  const reply = viaMcp.stdout.trim().split("\n").map(line => JSON.parse(line)).find(({ id }) => id === 2);
  assert.equal(reply?.result.isError, undefined);
  assert.deepEqual(JSON.parse(reply.result.content[0].text), expected);
});

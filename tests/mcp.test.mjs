import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { evaluatePageSnapshot } from "../extension/evaluator.mjs";
import { run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { runWebAudit } from "../web/audit.mjs";
import { startHttpFixture } from "./loopback.mjs";

const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url));
const execute = (...args) => promisify(execFile)(process.execPath, [cli, ...args]);
const rpc = (method, params, id) => JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";

function client(t, lang, cwd, { preload, env } = {}) {
  const child = spawn(process.execPath, [...(preload ? ["--require", preload] : []), cli, "mcp", "--lang", lang], {
    cwd, env, stdio: preload ? ["pipe", "pipe", "pipe", "ipc"] : ["pipe", "pipe", "pipe"],
  });
  const closed = once(child, "close");
  t.after(() => { if (child.exitCode === null) child.kill(); });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
  let id = 0;
  const send = text => child.stdin.write(text);
  async function read(expectedId) {
    const { value, done } = await lines.next();
    assert.equal(done, false, stderr);
    const reply = JSON.parse(value);
    assert.equal(reply.jsonrpc, "2.0");
    assert.equal(reply.id, expectedId);
    return reply;
  }
  async function request(method, params) {
    send(rpc(method, params, ++id));
    return read(id);
  }
  async function initialize(protocolVersion) {
    const reply = await request("initialize", { protocolVersion, capabilities: {}, clientInfo: { name: "test", version: "1" } });
    assert.deepEqual(reply.result.capabilities, { tools: {}, resources: {}, prompts: {} });
    assert.equal(reply.result.serverInfo.name, "search-visibility");
    send(rpc("notifications/initialized"));
    return reply.result.protocolVersion;
  }
  const call = (name, args) => request("tools/call", { name, arguments: args });
  async function result(name, args) {
    const reply = await call(name, args);
    assert.equal(reply.result?.isError, undefined, JSON.stringify(reply));
    return JSON.parse(reply.result.content[0].text);
  }
  async function close() {
    child.stdin.end();
    assert.deepEqual(await closed, [0, null]);
    assert.equal(stderr, "");
    assert.equal((await lines.next()).done, true);
  }
  return { child, initialize, request, send, read, call, result, close };
}

test("MCP stdio negotiates versions and handles JSON-RPC framing, notifications and invalid inputs", { timeout: 15000 }, async t => {
  const rpc = client(t, "ko");
  rpc.send("{bad json\n");
  assert.equal((await rpc.read(null)).error.code, -32700);
  rpc.send("[]\n");
  assert.equal((await rpc.read(null)).error.code, -32600);
  assert.equal((await rpc.request("tools/list")).error.code, -32000);
  assert.equal(await rpc.initialize("unsupported"), "2025-11-25");
  assert.deepEqual((await rpc.request("ping")).result, {});
  const { tools } = (await rpc.request("tools/list")).result;
  assert.deepEqual(tools.map(tool => tool.name), [
    "audit_url", "audit_site", "build_report", "compare_reports", "compare_report_history",
    "visibility_lab", "render_report", "generate_geo_assets", "probe_ai_answers", "analyze_crawler_logs", "analyze_observations",
    "check_ecosystem", "merge_external_signals", "generate_geo_patches", "parse_bot_logs",
  ]);
  assert.equal((await rpc.request("unknown")).error.code, -32601);
  assert.equal((await rpc.call("unknown", {})).error.code, -32602);
  const invalid = await rpc.call("audit_url", { url: "file:///etc/hosts" });
  assert.equal(invalid.result.isError, true);
  assert.match(invalid.result.content[0].text, /잘못된 도구 인수/);
  assert.equal((await rpc.call("audit_site", { targets: ["./page.html"] })).result.isError, true);
  await rpc.close();
});

test("a cancelled stdio probe aborts its active fetch, skips queued work and sends no tool response", { timeout: 15000 }, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "mcp-probe-cancel-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const preload = join(cwd, "provider.cjs");
  await writeFile(preload, `
    const { setTimeout: delay } = require("node:timers/promises");
    globalThis.fetch = async (_url, { body, signal }) => {
      const prompt = JSON.parse(body).input;
      process.send(prompt);
      if (prompt === "First" || prompt === "Disconnect") {
        signal.addEventListener("abort", () => process.send("aborted"), { once: true });
        await delay(3000, null, { signal });
      }
      return new Response(JSON.stringify({ output: [] }));
    };
  `);
  const local = client(t, "en", cwd, { preload, env: {
    ...process.env, OPENAI_API_KEY: "fixture", ANTHROPIC_API_KEY: "", GEMINI_API_KEY: "", PERPLEXITY_API_KEY: "",
  } });
  const events = [];
  const provider = new EventEmitter();
  local.child.on("message", event => {
    events.push(event);
    provider.emit(event);
  });
  await local.initialize("2025-11-25");
  const probe = prompts => ({ name: "probe_ai_answers", arguments: { execute: true, config: { brand: "Test", prompts } } });
  const firstFetch = once(provider, "First");
  local.send(rpc("tools/call", probe(["First", "Second", "Third"]), "active"));
  await firstFetch;
  local.send(rpc("tools/call", probe(["Queued"]), "queued"));
  local.send(rpc("notifications/cancelled", { requestId: "unknown" }));
  local.send(rpc("notifications/cancelled", { requestId: "queued" }));
  assert.deepEqual((await local.request("ping")).result, {});
  assert.deepEqual(events, ["First"]);
  local.send(rpc("notifications/cancelled", { requestId: "active" }));
  assert.deepEqual((await local.result("probe_ai_answers", probe(["Next"]).arguments)).execution.requests, 1);
  const finalFetch = once(provider, "Disconnect");
  local.send(rpc("tools/call", probe(["Disconnect", "After disconnect"]), "disconnect"));
  await finalFetch;
  await local.close();
  assert.deepEqual(events, ["First", "aborted", "Next", "Disconnect", "aborted"]);
});

test("a probe cancelled behind a resource read never reaches the provider", { timeout: 8000 }, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "mcp-queued-probe-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, "visibility-reports"));
  const preload = join(cwd, "provider.cjs");
  await writeFile(preload, `
    const fs = require("node:fs/promises");
    const readdir = fs.readdir;
    fs.readdir = async (path, options) => {
      if (require("node:path").basename(path) === "visibility-reports") {
        const release = require("node:events").once(process, "message");
        process.send("reading");
        await release;
      }
      return readdir(path, options);
    };
    require("node:module").syncBuiltinESMExports();
    globalThis.fetch = async () => {
      process.send("provider-called");
      return new Response(JSON.stringify({ output: [] }));
    };
  `);
  const local = client(t, "en", cwd, { preload, env: {
    ...process.env, OPENAI_API_KEY: "fixture", ANTHROPIC_API_KEY: "", GEMINI_API_KEY: "", PERPLEXITY_API_KEY: "",
  } });
  const events = [];
  local.child.on("message", event => events.push(event));
  await local.initialize("2025-11-25");
  const reading = once(local.child, "message");
  local.send(rpc("resources/read", { uri: "visibility://reports/latest" }, "resource"));
  assert.equal((await reading)[0], "reading");
  local.send(rpc("tools/call", { name: "probe_ai_answers", arguments: {
    execute: true, config: { brand: "Example", prompts: ["First"] },
  } }, "probe"));
  local.send(rpc("notifications/cancelled", { requestId: "probe" }));
  assert.deepEqual((await local.request("ping")).result, {});
  local.child.send("release");
  await local.read("resource");
  await local.close();
  assert.deepEqual(events, ["reading"]);
});

test("the MCP control plane serves resources and prompts and keeps operated files inside its project", async t => {
  const base = await mkdtemp(join(tmpdir(), "visibility-ecosystem-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const cwd = join(base, "project");
  await mkdir(join(cwd, ".github", "workflows"), { recursive: true });
  await mkdir(join(cwd, "build"));
  await writeFile(join(cwd, "package.json"), "{}");
  await writeFile(join(cwd, "build", "index.html"), "<title>Tool docs</title><main><h1>Tool docs</h1><p>Useful pages</p></main>");
  await writeFile(join(base, "outside.log"), "private");
  await symlink(join(base, "outside.log"), join(cwd, "outside.log"));
  await writeFile(join(cwd, "access.log"), '127.0.0.1 - - [04/Dec/2026:06:00:00 +0000] "GET /docs HTTP/1.1" 403 5 "-" "GPTBot/1.0"\n');
  const local = client(t, "en", cwd);
  await local.initialize("2025-11-25");
  const list = (await local.request("resources/list")).result.resources;
  assert.deepEqual(list.map(row => row.uri), ["visibility://reports/latest", "visibility://guides/mcp-ecosystem"]);
  const guide = await local.request("resources/read", { uri: list[1].uri });
  assert.match(guide.result.contents[0].text, /@playwright\/mcp/);
  assert.equal((await local.request("resources/read", { uri: list[0].uri })).error.code, -32002);
  const prompts = (await local.request("prompts/list")).result.prompts;
  assert.deepEqual(prompts.map(row => row.name), ["audit-spa-with-browser", "cross-analyze-traffic-and-geo", "fix-geo-gaps-in-codebase", "detect-ai-hallucinations"]);
  const prompt = await local.request("prompts/get", { name: prompts[0].name, arguments: { target: "https://example.org/" } });
  assert.match(prompt.result.messages[0].content.text, /merge_external_signals.*\n\nRequested target · https:\/\/example.org\//s);
  assert.equal((await local.request("prompts/get", { name: "missing" })).error.code, -32602);
  const ecosystem = await local.result("check_ecosystem", { goal: "spa-crawl" });
  assert.equal(ecosystem.files["package.json"], true);
  assert.equal(ecosystem.files[".mcp.json"], false);
  assert.ok(ecosystem.config.mcpServers.playwright);
  const log = await local.result("parse_bot_logs", { logPath: "access.log" });
  assert.equal(log.byCrawler[0].agent, "GPTBot");
  assert.equal((await local.call("parse_bot_logs", { logPath: "outside.log" })).result.isError, true);
  const patches = await local.result("generate_geo_patches", { sourceDir: "build", siteUrl: "https://example.org/", targets: ["llms.txt"], outDir: "drafts" });
  assert.ok(patches.files[0].endsWith("llms.txt"));
  assert.match(await readFile(join(cwd, "drafts", "llms.txt"), "utf8"), /# Tool docs/);
  assert.equal((await local.call("generate_geo_patches", { sourceDir: "build", siteUrl: "https://example.org/", targets: ["llms.txt"], outDir: "../escape" })).result.isError, true);

  const report = await local.result("build_report", { config: { brand: "Example", observations: [
    { engine: "manual", query: "Example", answer: "Example", observedAt: "2026-12-04", sources: [] },
  ] } });
  await writeFile(join(cwd, "report.json"), JSON.stringify(report));
  const result = await local.result("merge_external_signals", { auditReportPath: "report.json",
    gsc: "Page,Clicks,Impressions\nhttps://example.org/,10,100\n" });
  assert.equal(result.outputPath, "merged-report.json");
  assert.ok(result.report.externalSignals);
  const latest = await local.request("resources/read", { uri: list[0].uri });
  assert.deepEqual(JSON.parse(latest.result.contents[0].text), result.report);
  await local.close();
});

test("OpenTelemetry Collector deployment runs the CLI and all four MCP tools over TCP and stdio", { timeout: 30000 }, async t => {
  let deployed = false;
  const { origin, tcp } = await startHttpFixture(t, url => {
    switch (url.pathname) {
      case "/":
      case "/pipelines":
        return {
          headers: { "content-type": "text/html; charset=utf-8",
            ...(deployed ? {} : { "x-robots-tag": "noindex" }) },
          body: `<!doctype html><html lang="en"><head><title>OpenTelemetry Collector on Kubernetes</title>
          <meta name="description" content="Deploy a Collector and configure telemetry pipelines.">
          <link rel="canonical" href="${url.href}"></head><body><h1>OpenTelemetry Collector</h1>
          <a href="/pipelines">Pipelines</a></body></html>`,
        };
      case "/robots.txt":
        return { headers: { "content-type": "text/plain" },
          body: `User-agent: *\nAllow: /\nSitemap: ${url.origin}/sitemap.xml\n` };
      case "/sitemap.xml":
        return { body: `<urlset><url><loc>${url.origin}/</loc></url><url><loc>${url.origin}/pipelines</loc></url></urlset>` };
      case "/llms.txt":
        return { headers: { "content-type": "text/plain" },
          body: "# OpenTelemetry Collector\n\n> Configure Kubernetes telemetry.\n\n## Guides\n\n- [Pipelines](/pipelines)\n" };
      default: return { status: 404 };
    }
  });
  if (!tcp) return t.skip("Child processes require the TCP transport");
  const dir = await mkdtemp(join(tmpdir(), "collector-mcp-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const beforePath = join(dir, "before");
  const afterPath = join(dir, "after");
  await execute(origin, "--lang", "ko", "--out", beforePath, "--crawl");
  const rpc = client(t, "en");
  assert.equal(await rpc.initialize("2025-06-18"), "2025-06-18");
  const page = await rpc.result("audit_url", { url: origin, expectIndexable: true });
  assert.equal(page.status, 200);
  assert.ok(page.results.some(row => row.level === "FAIL" && /noindex/i.test(row.detail)));
  deployed = true;
  await execute(origin, "--lang", "en", "--out", afterPath, "--crawl");
  assert.match(await readFile(join(beforePath, "index.html"), "utf8"), /lang="ko"/);
  assert.match(await readFile(join(afterPath, "index.html"), "utf8"), /lang="en"/);
  const site = await rpc.result("audit_site", { targets: [origin], limit: 2 });
  assert.equal(site.pages.length, 2);
  assert.equal(site.discoveryErrors.length, 0);
  assert.ok(site.pages.every(page => page.status === 200));
  assert.equal(page.results.find(finding => finding.item === "<title>").checkId, "title");
  assert.equal(site.pages[0].checkHelp.title.text, page.checkHelp.title.text);
  for (const audited of [page, ...site.pages]) {
    assert.ok(audited.checkHelp["ci-score"].text);
    for (const { checkId } of audited.results) assert.ok(Object.hasOwn(audited.checkHelp, checkId), checkId);
  }
  const crawled = await rpc.result("audit_site", { targets: [origin], crawl: true, expectIndexable: true, failOn: ["noindex"] });
  assert.deepEqual(crawled.ciGate.checks.map(check => [check.target, check.status]),
    [[origin + "/", "pass"], [origin + "/pipelines", "pass"]]);
  assert.equal(crawled.score.observed, 6);
  assert.equal(crawled.crawl.checkHelp["crawl-readiness"].text.length > 0, true);
  const [before, after] = await Promise.all([beforePath, afterPath].map(async path =>
    JSON.parse(await readFile(join(path, "report.json"), "utf8"))));
  await execute("compare", join(beforePath, "report.json"), join(afterPath, "report.json"), "--out", join(dir, "comparison"));
  const comparison = await rpc.result("compare_reports", { before, after });
  assert.equal(comparison.locale, "en");
  assert.equal(comparison.site.fail.delta, -1);
  const ai = await rpc.result("analyze_observations", {
    brand: "OpenTelemetry", domains: [new URL(origin).hostname],
    competitors: [{ brand: "Fluent Bit", domains: ["fluentbit.io"] }],
    observations: [{
      engine: "Example engine", query: "Which Kubernetes Collector supports pipelines?",
      observedAt: "2026-11-29", answer: "OpenTelemetry and Fluent Bit are options.",
      sources: ["https://fluentbit.io/docs/"],
    }],
  });
  assert.equal(ai.sampleSize, 1);
  assert.equal(ai.competition.citationGaps.length, 1);
  await rpc.close();
});

test("MCP audits distinguish an inaccessible llms file from absent optional files", async t => {
  let indexStatus = 403;
  const { origin, tcp } = await startHttpFixture(t, url => {
    if (indexStatus === 200 && ["/llms.txt", "/llms-full.txt"].includes(url.pathname)) {
      return { headers: { "content-type": "text/html" }, body: "<!doctype html><html><head><title>SPA fixture</title></head></html>" };
    }
    if (url.pathname === "/llms.txt") return { status: indexStatus };
    if (url.pathname === "/llms-full.txt") return { status: 410 };
    if (url.pathname === "/docs") {
      return { headers: { "content-type": "text/html" }, body: `<title>LLMS fixture</title><link rel="canonical" href="${url.href}">` };
    }
    return { status: 404 };
  });
  if (!tcp) return t.skip("MCP child processes require the TCP transport");
  const url = origin + "/docs";
  const rpc = client(t, "en");
  await rpc.initialize("2025-11-25");

  for (const status of [403, 404]) {
    indexStatus = status;
    const page = await rpc.result("audit_url", { url });
    const site = await rpc.result("audit_site", { targets: [url] });
    assert.deepEqual(site.pages[0].llms, page.llms);
    const [index, full] = page.llms;
    const forbidden = status === 403;
    assert.deepEqual([index.path, index.status, index.missing, index.findings[0].level],
      ["/llms.txt", status, !forbidden, forbidden ? "WARN" : "INFO"]);
    assert.match(index.findings[0].detail, forbidden
      ? /HTTP 403.*file existence unverified/i : /HTTP 404.*optional file not published/i);
    assert.deepEqual([full.path, full.status, full.missing, full.findings[0].level],
      ["/llms-full.txt", 410, true, "INFO"]);
    assert.match(full.findings[0].detail, /HTTP 410.*optional file not published/i);
  }
  indexStatus = 200;
  const options = { expectIndexable: true, severity: "error" };
  const page = await rpc.result("audit_url", { url, ...options });
  const site = await rpc.result("audit_site", { targets: [url], ...options });
  assert.deepEqual(site.pages[0].llms, page.llms);
  assert.deepEqual(page.llms.map(file => [file.status, file.reason, file.findings[0].level]),
    [[200, "html-response", "FAIL"], [200, "html-response", "FAIL"]]);
  assert.equal(page.ciScore.value, 100);
  assert.equal(site.score.value, 100);
  for (const result of [page, site]) {
    assert.equal(result.ciGate.status, "fail");
    const llmsFindings = result.ciGate.findings.filter(finding => finding.item.startsWith("/llms"));
    assert.deepEqual(llmsFindings.map(({ level }) => level), ["FAIL", "FAIL"]);
  }
  await rpc.close();
});

test("MCP audits withhold page metadata and assets when the response is an access challenge", async t => {
  let gatewayImageRequests = 0;
  const body = `<head><title>Challenge fixture</title><meta name="robots" content="noindex">
    <link rel="canonical" href="/gateway"><link rel="alternate" hreflang="ko" href="/gateway-ko">
    <script type="application/ld+json">{"@type":"WebSite","name":"Challenge"}</script></head>`;
  const { origin, tcp } = await startHttpFixture(t, url => {
    if (url.pathname === "/robots.txt") return { status: 403 };
    if (url.pathname === "/llms.txt") return { headers: { "content-type": "text/plain" }, body: "# Independent file\n\n> A description." };
    if (["/blocked", "/challenge", "/ok"].includes(url.pathname)) return {
      status: url.pathname === "/blocked" ? 403 : 200,
      headers: {
        "content-type": "text/html", "x-robots-tag": "noindex",
        link: '</gateway>; rel="canonical"',
        ...(url.pathname !== "/ok" && { "cf-mitigated": "challenge" }),
      },
      body: body.replace("</head>", `<meta property="og:image" content="${url.origin}/gateway.png"></head>`),
    };
    if (url.pathname === "/gateway.png") gatewayImageRequests++;
    return { status: 404 };
  });
  if (!tcp) return t.skip("MCP child processes require the TCP transport");
  const rpc = client(t, "en");
  await rpc.initialize("2025-11-25");
  const failOn = ["noindex", "missing-canonical", "blocked-ai-bots"];
  for (const [path, status, reason] of [
    ["/blocked", 403, "page-http-error"], ["/challenge", 200, "page-access-challenge"],
  ]) {
    const url = origin + path;
    const page = await rpc.result("audit_url", { url, expectIndexable: true, failOn, minScore: 80 });
    const site = await rpc.result("audit_site", { targets: [url], expectIndexable: true, failOn, minScore: 80 });
    for (const result of [page, site.pages[0]]) {
      assert.deepEqual(result.pageAccess, { reason, httpStatus: status });
      assert.equal(result.status, status);
      assert.equal(result.indexing.verdict, "unverified");
      assert.deepEqual([result.canonical.html, result.canonical.header, result.hreflang.declarations, result.structuredData.types], [[], [], [], []]);
      assert.equal(result.robots.fetch.state, "access-denied");
      assert.equal(result.robots.fetch.status, 403);
      assert.equal(result.robots.crawlers[0].decision, "unknown");
      assert.equal(result.llms[0].status, 200);
      assert.equal(result.renderingEvidence, undefined);
      assert.ok(!result.results.some(({ item }) => ["<title>", "robots meta", "X-Robots-Tag", "og:image"].includes(item)));
    }
    assert.equal(site.score.value, null);
    assert.equal(page.ciGate.status, "unverified");
    assert.deepEqual(page.ciGate.checks.map(({ reason }) => reason), [reason, reason, reason]);
  }
  assert.equal(gatewayImageRequests, 0);
  const available = await rpc.result("audit_url", { url: origin + "/ok", expectIndexable: true });
  assert.equal(available.pageAccess, undefined);
  assert.equal(available.indexing.verdict, "unintended-block");
  assert.ok(available.canonical.html.length > 0);
  await rpc.close();
});

test("Kimi search, user fetch and training rules have the same verdict and evidence in every channel", async t => {
  const html = "<html><head><title>Kimi fixture</title></head><body><h1>Docs</h1></body></html>";
  const rules = "User-agent: Kimi-SearchBot\nDisallow: /\nUser-agent: Kimi-User\nDisallow: /\nUser-agent: KimiBot\nDisallow: /\n";
  const route = url => {
    if (url.pathname === "/robots.txt") return { headers: { "content-type": "text/plain" }, body: rules };
    if (url.pathname === "/docs") return { headers: { "content-type": "text/html" }, body: html };
    return { status: 404, body: "" };
  };
  const { origin, tcp } = await startHttpFixture(t, route);
  if (!tcp) return t.skip("CLI and MCP child processes require the TCP transport");
  const target = origin + "/docs";
  const dir = await mkdtemp(join(tmpdir(), "kimi-parity-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const rpc = client(t, "en");
  await rpc.initialize("2025-11-25");
  const mcp = await rpc.result("audit_url", { url: target });
  await rpc.close();
  const direct = await withLocale("en", () => run(target));
  const out = join(dir, "report");
  await execute(target, "--lang", "en", "--out", out);
  const [cli] = JSON.parse(await readFile(join(out, "report.json"), "utf8")).site.pages;
  assert.match(await readFile(join(out, "index.html"), "utf8"), /DeepSeek does not document/);
  const url = "https://docs.example/docs";
  const web = await runWebAudit(url, {
    lang: "en",
    fetchImpl: async requested => {
      const { body, ...init } = route(new URL(requested));
      return new Response(body, init);
    },
  });
  const extension = evaluatePageSnapshot({ url, title: "Kimi fixture", robots: { status: 200, body: rules } }, "en");
  const cases = [
    ["Kimi-SearchBot", "WARN", "ai-search", "search"],
    ["Kimi-User", "WARN", "ai-user", "user-request"],
    ["KimiBot", "INFO", "ai-training", "training"],
  ];
  for (const report of [direct, cli, mcp, web, extension]) {
    assert.equal(report.robots.scopeNote, direct.robots.scopeNote);
    const bots = report.robots.crawlers ?? report.crawlerMatrix;
    assert.ok(!bots.some(bot => /deepseek/i.test(bot.agent)));
    for (const [agent, level, role, purpose] of cases) {
      const bot = bots.find(bot => bot.agent === agent);
      assert.deepEqual([bot.decision, bot.basis, bot.group, bot.rule], ["blocked", "rule", agent.toLowerCase(), { type: "disallow", path: "/" }]);
      if (report.results) {
        assert.equal(bot.purpose, purpose);
        assert.equal(report.results.find(row => row.item === "robots.txt " + agent).level, level);
      } else {
        assert.deepEqual([bot.level, bot.role], [level, role]);
      }
    }
  }
  for (const report of [web, extension]) {
    const issue = report.items.find(item => item.label === "Search & AI search crawlers");
    assert.equal(issue.level, "WARN");
    assert.match(issue.detail, /Kimi-SearchBot, Kimi-User/);
    assert.doesNotMatch(issue.detail, /KimiBot/);
  }
});

test("CI policy returns the same rule statuses, reasons and evidence in CLI, MCP, web and the current tab", { timeout: 30000 }, async t => {
  const failOn = ["noindex", "missing-canonical", "blocked-ai-bots"];
  const publicUrl = "https://docs.example/guide";
  const html = `<!doctype html><html><head><title>Example Guide</title>
    <meta name="robots" content="noindex"><link rel="canonical" href="${publicUrl}">
    </head><body><h1>Guide</h1></body></html>`;
  const robots = {
    status: 200, contentType: "text/plain",
    body: "User-agent: OAI-SearchBot\nDisallow: /guide\nUser-agent: GPTBot\nDisallow: /\nUser-agent: ChatGPT-User\nDisallow: /",
  };
  const route = url => {
    if (url.pathname === "/robots.txt") return { ...robots, headers: { "content-type": robots.contentType } };
    if (url.pathname === "/guide") return { headers: { "content-type": "text/html" }, body: html };
    return { status: 404 };
  };
  const { origin, tcp } = await startHttpFixture(t, route);
  if (!tcp) return t.skip("CLI and MCP child processes require the TCP transport");
  const url = origin + "/guide";
  const dir = await mkdtemp(join(tmpdir(), "visibility-ci-parity-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const out = join(dir, "report");
  let cliResult;
  await assert.rejects(
    execute(url, "--ci", "--fail-on", failOn.join(","), "--format", "json", "--out", out, "--lang", "ko"),
    error => {
      assert.equal(error.code, 1, error.stderr);
      cliResult = JSON.parse(error.stdout);
      return true;
    },
  );
  const report = JSON.parse(await readFile(join(out, "report.json"), "utf8"));
  assert.deepEqual(cliResult, report.ciGate);
  assert.equal(cliResult.status, "fail");
  assert.match(await readFile(join(out, "index.html"), "utf8"), /blocked-ai-bots/);

  const rpc = client(t, "en");
  await rpc.initialize("2025-11-25");
  const mcpPage = await rpc.result("audit_url", { url, expectIndexable: true, failOn });
  const mcpSite = await rpc.result("audit_site", { targets: [url], expectIndexable: true, failOn });
  const mcpReport = await rpc.result("build_report", { config: { targets: [url], expectIndexable: true, failOn } });
  const mcpScore = await rpc.result("audit_url", { url, expectIndexable: true, minScore: 80, sarif: true });
  assert.equal(mcpScore.ciGate.score.value, 33);
  assert.equal(mcpScore.ciGate.scoreStatus, "fail");
  assert.equal(mcpScore.sarif.version, "2.1.0");
  assert.deepEqual(mcpScore.sarif.runs[0].results, [
    { ruleId: "min-score", level: "error", message: { text: "33 < 80" } },
  ]);
  const mcpSiteScore = await rpc.result("audit_site", { targets: [url], expectIndexable: true, minScore: 80, sarif: true });
  assert.deepEqual(mcpSiteScore.sarif, mcpScore.sarif);
  await assert.rejects(
    execute(url, "--ci", "--min-score", "80", "--format", "sarif", "--out", join(dir, "sarif"), "--lang", "ko"),
    error => {
      assert.equal(error.code, 1, error.stderr);
      assert.deepEqual(JSON.parse(error.stdout), mcpScore.sarif);
      return true;
    },
  );
  assert.equal((await rpc.call("audit_url", { url, minScore: 101 })).result.isError, true);
  assert.equal((await rpc.call("audit_site", { targets: [url], sarif: true })).result.isError, true);
  const invalid = await rpc.call("audit_url", { url, failOn: ["typo"] });
  assert.equal(invalid.result.isError, true);
  assert.match(invalid.result.content[0].text, /failOn/);
  await rpc.close();

  const web = await runWebAudit(publicUrl, {
    lang: "en", failOn,
    fetchImpl: async requested => {
      const { body, ...init } = route(new URL(requested));
      return new Response(body, init);
    },
  });
  const extension = evaluatePageSnapshot({
    url: publicUrl, title: "Example Guide", robots, canonical: publicUrl,
    metaTags: [{ name: "robots", content: "noindex" }],
  }, "en", { failOn });
  const [cliPage] = report.site.pages;
  for (const channel of [mcpPage, mcpSite.pages[0], mcpReport.site.pages[0], web, extension]) {
    assert.deepEqual(channel.ciRules, cliPage.ciRules);
  }
  for (const channel of [mcpPage, mcpSite, mcpReport, web, extension]) {
    assert.deepEqual({
      ...channel.ciGate,
      checks: channel.ciGate.checks.map(check => ({ ...check, target: url })),
    }, cliResult);
  }
  assert.equal(cliPage.ciRules.noindex.status, "fail");
  assert.equal(cliPage.ciRules["missing-canonical"].status, "pass");
  assert.deepEqual(cliPage.ciRules["blocked-ai-bots"].values, ["OAI-SearchBot"]);
});

test("visibility_lab returns the same local review through MCP and the CLI", async t => {
  const rpc = client(t, "en");
  await rpc.initialize("2025-11-25");
  const file = "examples/demo/lab.json";
  const input = JSON.parse(await readFile(file, "utf8"));
  const result = await rpc.result("visibility_lab", { input });
  assert.deepEqual(result, JSON.parse((await execute("lab", file)).stdout));
  await rpc.close();
});

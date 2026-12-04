import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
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

function client(t, lang) {
  const child = spawn(process.execPath, [cli, "mcp", "--lang", lang], { stdio: ["pipe", "pipe", "pipe"] });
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
    assert.deepEqual(reply.result.capabilities, { tools: {} });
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
  return { initialize, request, send, read, call, result, close };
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
  assert.deepEqual(tools.map(tool => tool.name), ["audit_url", "audit_site", "build_report", "compare_reports", "analyze_observations"]);
  assert.equal((await rpc.request("unknown")).error.code, -32601);
  assert.equal((await rpc.call("unknown", {})).error.code, -32602);
  const invalid = await rpc.call("audit_url", { url: "file:///etc/hosts" });
  assert.equal(invalid.result.isError, true);
  assert.match(invalid.result.content[0].text, /잘못된 도구 인수/);
  assert.equal((await rpc.call("audit_site", { targets: ["./page.html"] })).result.isError, true);
  await rpc.close();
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

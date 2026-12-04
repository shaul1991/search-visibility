// 독립 검증에서 재현한 채널 간 불일치와 보안 문제의 회귀 시험. 외부 접속은 하지 않는다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { evaluatePageSnapshot, evaluateSelectedAudit, INDEX_TITLES } from "../extension/evaluator.mjs";
import { planImport, previewHtml, readFileEntry, runImport } from "../extension/import-app.mjs";
import { buildReport } from "../skills/seo-orchestrator/scripts/report-input.mjs";
import { run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { compareReports } from "../skills/seo-orchestrator/scripts/visibility-comparison.mjs";
import { collectReport } from "../skills/seo-orchestrator/scripts/visibility.mjs";
import { runWebAudit, validatePublicUrl } from "../web/audit.mjs";
import { startHttpFixture } from "./loopback.mjs";

const url = "https://site.example/";
const closed = "User-agent: *\nDisallow: /\n";
const noindex = '<meta name="robots" content="noindex">';

test("the same blocked response is unverified in the CLI, Worker, and selected-URL extension audit", async t => {
  const body = `<head><title>Gateway block</title>${noindex}</head>`;
  const headers = { "content-type": "text/html", "x-robots-tag": "noindex" };
  const { origin } = await startHttpFixture(t, requested => requested.pathname === "/"
    ? { status: 403, body, headers } : { status: 403 });
  const cli = await run(origin + "/", { expectIndexable: true });
  const web = await runWebAudit(url, { fetchImpl: async requested => requested === url
    ? new Response(body, { status: 403, headers }) : new Response(null, { status: 403 }) });
  const extension = evaluateSelectedAudit(web, url);
  for (const report of [web, extension]) {
    assert.deepEqual(report.pageAccess, cli.pageAccess);
    assert.deepEqual(report.ciRules, cli.ciRules);
    assert.deepEqual(report.indexing.blocks, []);
    assert.equal(report.indexing.verdict, cli.indexing.verdict);
    assert.equal(report.robots.fetch.state, cli.robots.fetch.state);
    assert.equal(report.score, null);
  }
});

test("a wildcard block on an excluded noindex page is judged the same in CLI, web and extension", async (t) => {
  const { origin } = await startHttpFixture(t, (requested) => (requested.pathname === "/robots.txt" ? { body: closed } : { headers: { "content-type": "text/html" }, body: noindex }));
  const levels = async (intent) => {
    const cli = await run(`${origin}/p`, intent === "exclude" ? { expectExcluded: true } : { expectIndexable: true });
    const web = await runWebAudit(url, { lang: "en", intent, fetchImpl: async (requested) => (requested === url ? new Response(noindex, { headers: { "content-type": "text/html" } })
      : requested.endsWith("/robots.txt") ? new Response(closed) : new Response("", { status: 404 })) });
    const extension = evaluatePageSnapshot({ url, meta: { robots: "noindex" }, robots: { status: 200, body: closed } }, "en", { intent });
    const groups = (report) => ["Search & AI search crawlers", "Social & messenger crawlers"].map((label) => report.items.find((item) => item.label === label).level);
    return { cli: cli.results.some((row) => row.level === "FAIL" && /robots\.txt/.test(row.item)), web: groups(web), extension: groups(extension) };
  };
  assert.deepEqual(await levels("exclude"), { cli: false, web: ["INFO", "INFO"], extension: ["INFO", "INFO"] });
  assert.deepEqual(await levels("index"), { cli: true, web: ["FAIL", "FAIL"], extension: ["FAIL", "FAIL"] });
});

test("the browser builder rejects the same site settings as the CLI and records the ruleset", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "visibility-settings-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const csv = "Query,Clicks,Impressions\nq,1,10\n";
  await writeFile(join(dir, "gsc.csv"), csv);
  const base = { searchConsole: "gsc.csv" };
  const browser = (config) => buildReport(config, { lang: "en", readText: async () => csv, readJson: async () => ({}) });
  const cli = async (config) => {
    await writeFile(join(dir, "config.json"), JSON.stringify(config));
    return collectReport(join(dir, "config.json"), { lang: "en" });
  };
  for (const extra of [{ limit: 1000 }, { limit: "abc" }, { targets: "https://site.example/" }, { targets: [""] }, { expectIndexable: "yes" }, { intentionallyExcluded: "x" }, { sitemap: 5 }]) {
    const config = { ...base, ...extra };
    const expected = await cli(config).then(() => null, (error) => error.message);
    assert.ok(expected, JSON.stringify(extra));
    await assert.rejects(browser(config), { message: expected }, JSON.stringify(extra));
  }
  const [fromCli, fromBrowser] = [await cli(base), await browser(base)];
  assert.equal(fromBrowser.site.ruleset, fromCli.site.ruleset);
  assert.ok(!compareReports(fromCli, fromBrowser).site.reasons.some((reason) => reason.code === "ruleset-differs"));
});

test("a config that only lists pages is explained before and after running", async () => {
  const content = JSON.stringify({ targets: [url], expectIndexable: true });
  const plan = planImport([await readFileEntry({ name: "visibility.config.json", size: content.length, text: async () => content })]);
  assert.deepEqual(plan.problems.map((problem) => problem.code), ["pages-only"]);
  await assert.rejects(runImport(plan, { lang: "en" }));
  await assert.rejects(buildReport(JSON.parse(content), { lang: "en", readText: async () => "", readJson: async () => ({}) }), /cannot be audited here/);
});

test("the preview removes external link addresses so no click can request them", () => {
  const preview = previewHtml('<a href="#a">in</a><a href="https://example.org/x" rel="noreferrer">out</a>');
  assert.equal(preview, '<a href="about:srcdoc#a">in</a><a data-href="https://example.org/x" rel="noreferrer">out</a>');
});

test("hosts written with a trailing dot are blocked like their plain names", () => {
  for (const target of ["http://localhost./", "http://a.localhost./", "http://printer.local./", "http://metadata.google.internal./", "http://db.internal./", "http://intranet./", "http://127.0.0.1./"]) {
    assert.throws(() => validatePublicUrl(target), undefined, target);
  }
  assert.equal(validatePublicUrl("https://example.org./").hostname, "example.org.");
});

test("the popup keeps the truncated state and reads meta tags and JSON-LD like the parser", () => {
  const popup = readFileSync(new URL("../extension/popup.mjs", import.meta.url), "utf8");
  const web = readFileSync(new URL("../web/worker.mjs", import.meta.url), "utf8");
  assert.equal(evaluateSelectedAudit({ truncated: true }, url).truncated, true);
  for (const [lang, titles] of Object.entries(INDEX_TITLES)) assert.ok(web.includes(titles.truncated), lang);
  assert.equal([...popup.matchAll(/truncatedNote:/g)].length, 5);
  assert.match(popup, /el\.getAttribute\("property"\) \|\| el\.getAttribute\("name"\)/);
  assert.match(popup, /!s\.closest\("svg, math"\)/);
});

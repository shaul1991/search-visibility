import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "node:test";
import { startHttpFixture } from "./loopback.mjs";
import { crawlSite } from "../skills/seo-orchestrator/scripts/internal-crawl.mjs";
import { planImport, readFileEntry, runComparison } from "../extension/import-app.mjs";
import { compareHistory, compareReports, renderComparison, renderHistory } from "../skills/seo-orchestrator/scripts/visibility-comparison.mjs";
import { renderSavedReport } from "../skills/seo-orchestrator/scripts/visibility-report.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";

const page = (body = "", head = "") => ({
  headers: { "content-type": "text/html" },
  body: `<html><head><title>Example page</title>${head}</head><body>${body}</body></html>`,
});
const cli = new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url);
const visibility = (...args) => promisify(execFile)(process.execPath, [cli.pathname, ...args]);

function report(index, value, target = "https://example.test/") {
  return {
    schemaVersion: 1, locale: "en", generatedAt: `2026-10-0${index}T00:00:00Z`,
    brand: "Report <image>",
    site: {
      pages: [{ target, results: [{ level: "WARN", channel: "SEO", item: "title", detail: "Check this title" }] }],
      ruleset: 4, truncated: false, discoveryErrors: [], score: { value, ruleset: "ci-rules-v1", observed: 3, unavailable: 0 },
    },
    searchPerformance: null, ai: { sampleSize: 0, byEngine: [] },
  };
}

test("crawl score trends require the same measured URLs and rule scope", () => {
  const target = "https://example.test/";
  const saved = (value, entries) => {
    const result = report(1, value, target);
    result.site.score.ruleset = "ci-crawl-rules-v2";
    result.site.crawl = { readiness: entries.map(([path, status]) => ({
      url: new URL(path, target).href, checks: { noindex: { status } },
    })) };
    return result;
  };
  const first = saved(83, [["a", "fail"], ["b", "pass"]]);
  const better = saved(100, [["b", "pass"], ["a", "pass"]]);
  assert.equal(compareReports(first, better).site.score.delta, 17);
  for (const other of [
    saved(100, [["a", "pass"], ["c", "pass"]]),
    saved(100, [["a", "skipped"], ["b", "pass"]]),
    report(1, 100, target),
  ]) {
    assert.equal(compareReports(first, other).site.score.delta, null);
    assert.equal(compareHistory([first, other]).steps[0].score.delta, null);
  }
});

test("crawl discovery topology and readiness reuse observed HTML and robots rules", async t => {
  const { origin } = await startHttpFixture(t, url => {
    switch (url.pathname) {
      case "/": return page('<a href="/docs">Docs</a><a href="/about">About</a>');
      case "/docs": return { status: 302, headers: { location: "/guide" } };
      case "/guide": return page('<a href="/about">About</a><a href="/private">Private</a>', '<link rel="canonical" href="/guide">');
      case "/about": return page();
      case "/private": return page("", '<meta name="robots" content="noindex">');
      case "/robots.txt": return { headers: { "content-type": "text/plain" }, body: "User-agent: OAI-SearchBot\nDisallow: /private\n" };
      case "/sitemap.xml": return { body: `<urlset><url><loc>${url.origin}/orphan</loc></url></urlset>` };
      default: return { status: 404 };
    }
  });
  const observed = [];
  const { report: crawl } = await crawlSite(origin, 12, { onPage: page => observed.push(page.url) });
  assert.deepEqual(crawl.topology.map(({ url, parent, via }) => [url, parent, via]), [
    [origin + "/", null, undefined],
    [origin + "/docs", origin + "/", origin + "/"],
    [origin + "/about", origin + "/", origin + "/"],
    [origin + "/private", origin + "/docs", origin + "/guide"],
  ]);
  assert.equal(crawl.topology[1].finalUrl, origin + "/guide");
  assert.deepEqual(crawl.orphanPages, [origin + "/orphan"]);
  assert.deepEqual(observed, [origin + "/", origin + "/guide", origin + "/about", origin + "/private"]);
  assert.equal(crawl.readiness[1].checks["missing-canonical"].status, "pass");
  assert.equal(crawl.readiness[3].checks.noindex.status, "fail");
  assert.deepEqual(crawl.readiness[3].checks["blocked-ai-bots"].values, ["OAI-SearchBot"]);
  const stored = report(1, 100);
  stored.site.crawl = crawl;
  const offline = renderSavedReport(stored);
  assert.match(offline, /Internal link discovery tree/);
  assert.match(offline, /Observed AI search readiness by page/);
  assert.match(offline, /class="status-fail">Fail<small>OAI-SearchBot/);
  assert.match(offline, /Orphan page · [^<]+\/orphan/);
  assert.match(offline, /id="audit-category"/);
  assert.match(offline, /data-channel="SEO"/);
  assert.doesNotMatch(offline, /<script[^>]+src=|<image>|<link[^>]+rel="stylesheet"/);
});

test("history charts connect evidence only when site conditions and scoring rules agree", async () => {
  const a = report(1, 67);
  const b = report(2, 100);
  const c = report(3, 33, "https://example.test/different");
  const history = withLocale("en", () => compareHistory([a,b,c]));
  assert.equal(history.steps[0].score.delta, 33);
  assert.equal(history.steps[1].score.delta, null);
  assert.equal(history.steps[1].comparable, false);
  const html = withLocale("en", () => renderHistory(history));
  assert.equal([...html.matchAll(/<line\b/g)].length, 1);
  assert.equal([...html.matchAll(/<circle\b/g)].length, 3);
  assert.match(html, /Report &lt;image&gt;/);
  assert.doesNotMatch(html, /<script\b|<image>/);
  const pair = withLocale("en", () => compareReports(a, b));
  assert.equal(pair.site.score.delta, 33);
  assert.match(withLocale("en", () => renderComparison(pair)), /CI rule score/);
  const asFile = stored => readFileEntry({ name: stored.generatedAt + ".json",
    size: JSON.stringify(stored).length, text: async () => JSON.stringify(stored) });
  const plan = planImport(await Promise.all([c, a, b].map(asFile)));
  const browser = runComparison(plan, { lang:"en" });
  assert.equal(browser.kind, "history");
  assert.deepEqual(browser.report.snapshots.map(row => row.generatedAt), [a.generatedAt, b.generatedAt, c.generatedAt]);
});

test("the CLI reopens saved reports and writes named offline HTML without overwriting", async t => {
  const directory = await mkdtemp(join(tmpdir(), "visibility-report-history-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const examples = [report(1, 67), report(2, 100), report(3, 33)];
  const files = examples.map((_, index) => join(directory, `${index}.json`));
  await Promise.all(examples.map((stored, index) => writeFile(files[index], JSON.stringify(stored))));
  const single = join(directory, "saved-report.html");
  await visibility("render", files[0], "--output", single);
  assert.match(await readFile(single, "utf8"), /<html lang="en">/);
  await assert.rejects(visibility("render", files[1], "--output", single), error => error.code === 2);
  assert.match(await readFile(single, "utf8"), /67 \/ 100/);
  const comparison = join(directory, "comparison.html");
  await visibility("compare", ...files, "--output", comparison, "--lang", "en");
  assert.match(await readFile(comparison, "utf8"), /Search Visibility report history/);
});

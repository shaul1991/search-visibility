import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildMonitorWorkflow, MONITOR_COPY } from "../skills/seo-orchestrator/scripts/monitor-template.mjs";
import { writeMonitorWorkflow } from "../skills/seo-orchestrator/scripts/ci-workflow.mjs";
import { buildPortfolioSummary, buildStandaloneHtmlReport, PORTFOLIO_COPY, renderPortfolioTable, sanitizeBranding } from "../skills/seo-orchestrator/scripts/popup-export.mjs";
import { renderReport } from "../skills/seo-orchestrator/scripts/visibility-report.mjs";
import { planImport, runComparison } from "../extension/import-app.mjs";
import { buildAiSearchUrl, PLAYLIST_COPY, PLAYLIST_ENGINES, renderPromptPlaylist } from "../skills/seo-orchestrator/scripts/citation-clipper.mjs";
import { SUPPORTED_LANGS } from "../extension/evaluator.mjs";
import worker from "../web/worker.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

test("monitor-template generates valid GitHub Actions workflow and writeMonitorWorkflow preserves existing files", async () => {
  for (const lang of SUPPORTED_LANGS) {
    assert.ok(MONITOR_COPY[lang]?.copyMonitor, `missing MONITOR_COPY.${lang}`);
  }
  const yaml = buildMonitorWorkflow({ url: "https://example.org/", lang: "ko" });
  assert.ok(yaml.includes("name: Search Visibility Monitor"));
  assert.ok(yaml.includes('cron: "0 0 * * 1"'));
  assert.ok(yaml.includes("reports/dashboard/index.html"));
  assert.ok(yaml.includes("--lang ko"));
  assert.ok(yaml.includes("https://example.org/"));

  const dir = mkdtempSync(join(tmpdir(), "sv-monitor-"));
  try {
    const outPath = join(dir, ".github/workflows/search-visibility-monitor.yml");
    const written = await writeMonitorWorkflow(outPath, { lang: "en" });
    assert.equal(written, outPath);
    assert.ok(readFileSync(outPath, "utf8").includes("Search Visibility Monitor"));
    await assert.rejects(() => writeMonitorWorkflow(outPath, { lang: "en" }), /already exists|유지/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("white-label branding sanitizes inputs, supports A4 print PDF CSS, and renders multi-site portfolio", () => {
  const safe = sanitizeBranding({
    brandName: "Acme SEO Agency",
    brandLogo: "https://acme.example/logo.png",
    accentColor: "#2563eb",
  });
  assert.equal(safe.brandName, "Acme SEO Agency");
  assert.equal(safe.brandLogo, "https://acme.example/logo.png");
  assert.equal(safe.accentColor, "#2563eb");

  const unsafe = sanitizeBranding({
    brandName: "<b>Bad</b>",
    brandLogo: "http://insecure.example/logo.png",
    accentColor: "red;background:url(x)",
  });
  assert.equal(unsafe.brandLogo, null);
  assert.equal(unsafe.accentColor, "#1b3a2d");
  assert.equal(sanitizeBranding({ brandLogo: "javascript:alert(1)" }).brandLogo, null);

  const html = buildStandaloneHtmlReport({
    url: "https://client.example/",
    score: 92,
    counts: { PASS: 9, WARN: 1, FAIL: 0, INFO: 1 },
    items: [{ category: "indexing", level: "PASS", label: "<title>", detail: "OK" }],
  }, "ko", new Date("2026-12-11T00:00:00Z"), safe);
  assert.ok(html.includes("@page{size:A4"));
  assert.ok(html.includes("@media print"));
  assert.ok(html.includes("Acme SEO Agency"));
  assert.ok(html.includes("#2563eb"));
  assert.ok(html.includes('referrerpolicy="no-referrer"'));

  const cliHtml = renderReport({
    schemaVersion: 1,
    generatedAt: "2026-12-11T00:00:00Z",
    brand: "Client Site",
    branding: safe,
    site: { pages: [], crawl: null, discoveryErrors: [] },
    ai: { sampleSize: 0, mentions: 0, citations: 0, mentionRate: null, citationRate: null, byEngine: [], records: [] },
  });
  assert.ok(cliHtml.includes("Acme SEO Agency"));
  // v1.10.1: 로고 출처 하나만 허용한다(SEC-3).
  assert.ok(cliHtml.includes("img-src https://acme.example;"));
  assert.ok(!cliHtml.includes("img-src https:;"));
  assert.ok(cliHtml.includes("@page { size: A4;"));

  const reportA = { schemaVersion: 1, generatedAt: "2026-12-10T00:00:00Z", brand: "Site A", searchPerformance: null, site: { truncated: false, pages: [{ target: "https://a.example/", finalUrl: "https://a.example/", results: [{ level: "FAIL" }, { level: "WARN" }] }], crawl: null, discoveryErrors: [] }, ai: { sampleSize: 10, mentions: 7, citations: 6, mentionRate: 0.7, citationRate: 0.6, byEngine: [], records: [] } };
  const reportB = { schemaVersion: 1, generatedAt: "2026-12-11T00:00:00Z", brand: "Site B", searchPerformance: null, site: { truncated: false, pages: [{ target: "https://b.example/", finalUrl: "https://b.example/", results: [{ level: "PASS" }] }], crawl: null, discoveryErrors: [] }, ai: { sampleSize: 0, mentions: 0, citations: 0, mentionRate: null, citationRate: null, byEngine: [], records: [] } };
  const cmpPlan = planImport([
    { id: "1", name: "a.json", type: "report", text: JSON.stringify(reportA), size: 200 },
    { id: "2", name: "b.json", type: "report", text: JSON.stringify(reportB), size: 200 },
  ]);
  const cmpOut = runComparison(cmpPlan, { lang: "en", uiLang: "ko" });
  assert.equal(cmpOut.portfolio.length, 2);
  assert.ok(cmpOut.portfolioHtml.includes("Site A") && cmpOut.portfolioHtml.includes("Site B"));

  const rows = buildPortfolioSummary([
    { brand: "Site A", generatedAt: "2026-12-10T00:00:00Z", site: { pages: [{ results: [{ level: "FAIL" }, { level: "WARN" }] }] }, ai: { sampleSize: 10, citations: 6 } },
    { brand: "Site B", generatedAt: "2026-12-11T00:00:00Z", site: { pages: [{ results: [{ level: "PASS" }] }] }, ai: { sampleSize: 0, citations: 0 } },
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].fail, 1);
  assert.equal(rows[0].aiText, "6/10");
  for (const lang of SUPPORTED_LANGS) {
    assert.ok(PORTFOLIO_COPY[lang]?.title, `missing PORTFOLIO_COPY.${lang}`);
    const table = renderPortfolioTable(rows, lang, esc);
    assert.ok(table.includes("Site A"));
    assert.ok(table.includes("6/10"));
  }
});

test("AI prompt playlist builds valid search URLs and renders safely across all 5 languages", async () => {
  for (const eng of PLAYLIST_ENGINES) {
    const url = buildAiSearchUrl(eng.id, "best open-source seo tool");
    assert.ok(url && url.startsWith("https://"));
    assert.ok(url.includes("best%20open-source%20seo%20tool"));
  }
  assert.equal(buildAiSearchUrl("unknown", "hello"), null);

  for (const lang of SUPPORTED_LANGS) {
    assert.ok(PLAYLIST_COPY[lang]?.title, `missing PLAYLIST_COPY.${lang}`);
    const html = renderPromptPlaylist({ prompts: ["<script>xss</script> query"], lang, esc });
    assert.ok(html.includes('id="prompt-playlist-section"'));
    assert.ok(!html.includes("<script>xss</script>"));
    assert.ok(html.includes("&lt;script&gt;xss&lt;/script&gt;"));
    assert.ok(html.includes("perplexity.ai/search?q="));
  }

  const pageHtml = await (await worker.fetch(new Request("https://search-visibility.js.org/"))).text();
  assert.ok(pageHtml.includes("buildMonitorWorkflow"));
  assert.ok(pageHtml.includes("MONITOR_COPY"));
});

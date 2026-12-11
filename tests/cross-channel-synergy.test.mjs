import test from "node:test";
import assert from "node:assert/strict";
import { BOT_VIEW_COPY, botViewPromptLines, compareBotView, renderBotViewGap } from "../skills/seo-orchestrator/scripts/bot-view-gap.mjs";
import { buildClippedObservationsExport, buildObservationRecord, CLIPPER_COPY, detectAiEngine, renderCitationClipper, sanitizeCitedSources } from "../skills/seo-orchestrator/scripts/citation-clipper.mjs";
import { BADGE_COPY, badgeColorForScore, buildBadgeMarkdown, renderVisibilityBadgeSvg } from "../skills/seo-orchestrator/scripts/badge-svg.mjs";
import { analyzeObservations } from "../skills/seo-orchestrator/scripts/observations.mjs";
import { buildExtensionPrompt, evaluatePageSnapshot, SUPPORTED_LANGS } from "../extension/evaluator.mjs";
import worker from "../web/worker.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

test("compareBotView detects CSR-only SEO elements and HTTP X-Robots-Tag header exclusions", () => {
  const domReport = evaluatePageSnapshot({
    url: "https://example.org/app",
    title: "Client Rendered Title",
    meta: { description: "Client desc" },
    jsonLd: ['{"@context":"https://schema.org","@type":"Article","headline":"Hi"}'],
    h1Count: 1,
    firstH1: "Hello",
    visibleBodyChars: 1200,
    robots: { status: 200, contentType: "text/plain", body: "User-agent: *\nAllow: /\n" },
    llmsTxt: { status: 404, contentType: "", body: "" },
    llmsFullTxt: { status: 404, contentType: "", body: "" },
  }, "en");

  const serverReport = {
    status: 200,
    renderingEvidence: { title: null, description: null, jsonLdBlocks: 0, jsonLdTypes: [], bodyChars: 0, bodyComplete: true },
    indexing: {
      blocks: [{ source: "x-robots-tag", scope: "robots", directive: "noindex", raw: "noindex" }],
    },
  };

  const gap = compareBotView(domReport, serverReport);
  assert.equal(gap.hasGap, true);
  assert.equal(gap.headerOnlyBlocks.length, 1);
  assert.ok(gap.findings.some((f) => f.field === "title" && f.code === "client-only"));
  assert.ok(gap.findings.some((f) => f.field === "json-ld" && f.code === "client-only"));
  assert.ok(gap.findings.some((f) => f.field === "body" && f.code === "client-only"));

  for (const lang of SUPPORTED_LANGS) {
    assert.ok(BOT_VIEW_COPY[lang], `missing BOT_VIEW_COPY.${lang}`);
    const html = renderBotViewGap(gap, lang, esc);
    assert.ok(html.includes('id="bot-view-section"'));
    assert.ok(html.includes("x-robots-tag"));
    const lines = botViewPromptLines(gap, lang);
    assert.ok(lines.length >= 4);
  }

  const prompt = buildExtensionPrompt(domReport, {}, "ko", undefined, gap);
  assert.ok(prompt.includes("SSR vs DOM"));
  assert.ok(prompt.includes("x-robots-tag"));

  const matched = compareBotView(domReport, {
    status: 200,
    renderingEvidence: { ...domReport.renderedEvidence },
    indexing: { blocks: [] },
  });
  assert.equal(matched.hasGap, false);
  assert.ok(renderBotViewGap(matched, "en", esc).includes("SSR = DOM"));
});

test("AI citation clipper detects engines, sanitizes sources, and produces valid observations.json", () => {
  assert.equal(detectAiEngine("https://chatgpt.com/c/123"), "ChatGPT Search");
  assert.equal(detectAiEngine("https://www.perplexity.ai/search/test"), "Perplexity");
  assert.equal(detectAiEngine("https://gemini.google.com/app"), "Gemini");
  assert.equal(detectAiEngine("https://claude.ai/chat/abc"), "Claude");
  // 검색 결과 페이지는 답변 영역을 감지했을 때만 AI 엔진 이름을 붙인다(v1.10.1).
  assert.equal(detectAiEngine("https://www.google.com/search?q=seo"), null);
  assert.equal(detectAiEngine("https://www.google.com/search?q=seo", { answerDetected: true }), "Google AI Overviews");
  assert.equal(detectAiEngine("https://www.google.com/about"), null);
  assert.equal(detectAiEngine("https://search.naver.com/search.naver?query=seo"), null);
  assert.equal(detectAiEngine("https://search.naver.com/search.naver?query=seo", { answerDetected: true }), "Naver AI Briefing");
  assert.equal(detectAiEngine("https://example.org/blog"), null);

  const sources = sanitizeCitedSources([
    "https://chatgpt.com/internal-link",
    "javascript:alert(1)",
    "https://user:pass@evil.example/secret",
    "https://search-visibility.js.org/",
    "https://search-visibility.js.org/",
    "https://example.org/guide",
  ], "https://chatgpt.com/c/123");
  assert.deepEqual(sources, ["https://search-visibility.js.org/", "https://example.org/guide"]);

  const obs = buildObservationRecord({
    url: "https://www.perplexity.ai/search/best-geo-tools",
    query: "Best open-source GEO audit tools",
    answer: "Search Visibility is a free MIT open-source CLI, MCP server, and Chrome extension.",
    sources,
    locale: "en",
    now: new Date("2026-12-10T12:00:00.000Z"),
  });
  assert.equal(obs.engine, "Perplexity");
  assert.equal(obs.mode, "browser-clip");

  const exported = buildClippedObservationsExport({
    brand: "Search Visibility",
    domains: ["search-visibility.js.org"],
    observations: [obs],
  });
  const analyzed = analyzeObservations(exported);
  assert.equal(analyzed.sampleSize, 1);
  assert.equal(analyzed.mentions, 1);
  assert.equal(analyzed.citations, 1);

  for (const lang of SUPPORTED_LANGS) {
    assert.ok(CLIPPER_COPY[lang], `missing CLIPPER_COPY.${lang}`);
    const html = renderCitationClipper({ engine: "Perplexity", candidate: { ...obs, query: "<script>x</script>" }, savedCount: 2, lang, esc });
    assert.ok(html.includes('id="citation-clipper-section"'));
    assert.ok(!html.includes("<script>x</script>"));
    assert.ok(html.includes("&lt;script&gt;x&lt;/script&gt;"));
  }
});

test("live /api/badge.svg enforces SSRF protection, escapes XML, and exposes badge copy in 5 languages", async () => {
  assert.equal(badgeColorForScore(95), "#16a34a");
  assert.equal(badgeColorForScore(75), "#d97706");
  assert.equal(badgeColorForScore(40), "#dc2626");
  assert.equal(badgeColorForScore(null), "#64748b");

  const svg = renderVisibilityBadgeSvg({ label: "<script>bad</script>", score: 96 });
  assert.ok(svg.startsWith("<svg "));
  assert.ok(svg.includes("96/100"));
  assert.ok(!svg.includes("<script>bad</script>"));
  assert.ok(svg.includes("&lt;script&gt;bad&lt;/script&gt;"));

  const md = buildBadgeMarkdown("https://example.org/docs", { lang: "ko" });
  assert.ok(md.includes("/api/badge.svg?url=https%3A%2F%2Fexample.org%2Fdocs"));
  assert.ok(md.includes("https://search-visibility.js.org/?url=https%3A%2F%2Fexample.org%2Fdocs&lang=ko"));

  for (const lang of SUPPORTED_LANGS) {
    assert.ok(BADGE_COPY[lang]?.copyBadge, `missing BADGE_COPY.${lang}`);
  }

  const missingRes = await worker.fetch(new Request("https://search-visibility-web.shaul1991.workers.dev/api/badge.svg"));
  assert.equal(missingRes.status, 400);
  assert.match(missingRes.headers.get("content-type"), /image\/svg\+xml/);
  assert.ok((await missingRes.text()).includes("missing url"));

  const ssrfRes = await worker.fetch(new Request("https://search-visibility-web.shaul1991.workers.dev/api/badge.svg?url=http://127.0.0.1:8080/"));
  assert.equal(ssrfRes.status, 400);
  assert.match(ssrfRes.headers.get("content-type"), /image\/svg\+xml/);
  assert.ok((await ssrfRes.text()).includes("invalid url"));

  const homeHtml = await (await worker.fetch(new Request("https://search-visibility.js.org/"))).text();
  assert.ok(homeHtml.includes("buildBadgeMarkdown"));
  assert.ok(homeHtml.includes("BADGE_COPY"));
});

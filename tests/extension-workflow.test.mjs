import test from "node:test";
import assert from "node:assert/strict";
import { extractSocialPreview, renderSocialPreview, SOCIAL_PREVIEW_COPY, SOCIAL_PREVIEW_PLATFORMS } from "../skills/seo-orchestrator/scripts/social-preview.mjs";
import { buildMarkdownReport, buildStandaloneHtmlReport, createSnapshotRecord, diffSnapshots, EXPORT_COPY, normalizeSnapshotKey, renderSnapshotDiff } from "../skills/seo-orchestrator/scripts/popup-export.mjs";
import { detectFramework, FRAMEWORK_SPECS, frameworkPromptLine } from "../skills/seo-orchestrator/scripts/framework-detect.mjs";
import { buildExtensionPrompt, evaluatePageSnapshot, SUPPORTED_LANGS } from "../extension/evaluator.mjs";
import { badgeForCounts, isLocalDevUrl } from "../extension/background.mjs";
import { run as runCliAudit } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { runWebAudit } from "../web/audit.mjs";
import worker from "../web/worker.mjs";
import { startHttpFixture } from "./loopback.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

test("extractSocialPreview resolves safe URLs and strips hazardous image schemes and CSS injection", () => {
  const safe = extractSocialPreview({
    url: "https://example.org/blog/post",
    title: "Fallback Title",
    meta: {
      "og:title": "OG Title",
      "og:description": "OG Desc",
      "og:image": "/assets/card.png",
      "twitter:card": "summary_large_image",
      "theme-color": "#1b3a2d",
    },
    favicon: "/favicon.ico",
  });
  assert.equal(safe.title, "OG Title");
  assert.equal(safe.image, "https://example.org/assets/card.png");
  assert.equal(safe.twitterCard, "summary_large_image");
  assert.equal(safe.themeColor, "#1b3a2d");
  assert.equal(safe.favicon, "https://example.org/favicon.ico");

  const unsafe = extractSocialPreview({
    url: "https://example.org/",
    meta: {
      "og:title": "<script>alert(1)</script>",
      "og:image": "javascript:alert(1)",
      "twitter:image": "data:text/html,<script>",
      "theme-color": "red; background:url(javascript:alert(1))",
    },
  });
  assert.equal(unsafe.image, null);
  assert.equal(unsafe.twitterImage, null);
  assert.equal(unsafe.themeColor, null);
});

test("renderSocialPreview renders all 5 platforms and 5 languages with HTML escaping", () => {
  const preview = extractSocialPreview({
    url: "https://example.org/post",
    meta: {
      "og:title": "<b>Unsafe</b> Title",
      "og:description": "Desc & more",
      "og:image": "https://example.org/og.png",
      "twitter:card": "summary_large_image",
      "theme-color": "#2563eb",
    },
  });
  for (const lang of SUPPORTED_LANGS) {
    assert.ok(SOCIAL_PREVIEW_COPY[lang], `missing SOCIAL_PREVIEW_COPY.${lang}`);
    for (const platform of SOCIAL_PREVIEW_PLATFORMS) {
      const html = renderSocialPreview(preview, lang, esc, platform);
      assert.match(html, new RegExp(`data-preview-platform="${platform}"`));
      assert.ok(!html.includes("<b>Unsafe</b>"), "untrusted title must be escaped");
      assert.ok(html.includes("&lt;b&gt;Unsafe&lt;/b&gt;"));
      assert.ok(html.includes('referrerpolicy="no-referrer"'));
    }
  }
});

test("Markdown and standalone HTML exports escape untrusted text and cover all 5 languages", () => {
  const report = {
    url: "https://example.org/docs",
    host: "example.org",
    score: 85,
    framework: { id: "nextjs", name: "Next.js" },
    counts: { PASS: 8, WARN: 2, FAIL: 1, INFO: 1 },
    items: [
      { category: "indexing", level: "FAIL", label: "<title>", detail: "Missing | <script>alert(1)</script>\nline2" },
      { category: "social", level: "PASS", label: "og:title", detail: "Clean title" },
    ],
    crawlerMatrix: [{ agent: "Googlebot", allowed: true }, { agent: "GPTBot", allowed: false }],
    crawlerUnverified: [],
  };

  for (const lang of SUPPORTED_LANGS) {
    assert.ok(EXPORT_COPY[lang], `missing EXPORT_COPY.${lang}`);
    const md = buildMarkdownReport(report, lang, new Date("2026-12-10T00:00:00.000Z"));
    assert.ok(md.includes("https://example.org/docs"));
    assert.ok(md.includes("Next.js"));
    assert.ok(md.includes("Missing \\| <script>alert(1)</script> line2"));

    const html = buildStandaloneHtmlReport(report, lang, new Date("2026-12-10T00:00:00.000Z"));
    assert.ok(html.startsWith("<!doctype html>"));
    assert.ok(!html.includes("<script>alert(1)</script>"));
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  }
});

test("snapshot diff detects score delta, resolved issues, and new regressions", () => {
  assert.equal(normalizeSnapshotKey("https://example.org/docs?a=1#top"), "https://example.org/docs?a=1");
  assert.notEqual(
    normalizeSnapshotKey("https://example.org/docs?page=1"),
    normalizeSnapshotKey("https://example.org/docs?page=2"),
  );
  const prev = createSnapshotRecord({
    url: "https://example.org/docs",
    score: 70,
    counts: { PASS: 6, WARN: 2, FAIL: 1, INFO: 0 },
    items: [
      { category: "indexing", level: "FAIL", label: "<title>", detail: "Missing", checkId: "title" },
      { category: "social", level: "WARN", label: "og:image", detail: "Missing", checkId: "og-image" },
      { category: "llms", level: "WARN", label: "/llms.txt", detail: "Missing heading", checkId: "llms-txt" },
    ],
  }, 1700000000000);
  const curr = createSnapshotRecord({
    url: "https://example.org/docs",
    score: 88,
    counts: { PASS: 8, WARN: 1, FAIL: 1, INFO: 0 },
    items: [
      { category: "indexing", level: "PASS", label: "<title>", detail: "Fixed", checkId: "title" },
      { category: "social", level: "WARN", label: "og:image", detail: "Missing", checkId: "og-image" },
      { category: "indexing", level: "FAIL", label: "meta robots", detail: "noindex", checkId: "indexing" },
    ],
  }, 1700000060000);

  const diff = diffSnapshots(prev, curr);
  assert.equal(diff.scoreDelta, 18);
  assert.equal(diff.resolved.length, 2);
  assert.equal(diff.regressed.length, 1);
  assert.equal(diff.regressed[0].label, "meta robots");
  assert.equal(diff.unchangedCount, 1);

  const html = renderSnapshotDiff(diff, "ko", esc);
  assert.ok(html.includes("+18"));
  assert.ok(html.includes("meta robots"));

  // Switching UI language on the exact same page must not create false resolved/regressed diffs
  const snapInput = {
    url: "https://example.org/docs",
    title: "Test Page",
    meta: {},
    robots: { status: 200, contentType: "text/plain", body: "User-agent: Googlebot\nDisallow: /\nUser-agent: Twitterbot\nDisallow: /\n" },
    llmsTxt: { status: 404, contentType: "", body: "" },
    llmsFullTxt: { status: 404, contentType: "", body: "" },
  };
  const enSnap = createSnapshotRecord(evaluatePageSnapshot(snapInput, "en"), 1700000000000);
  const koSnap = createSnapshotRecord(evaluatePageSnapshot(snapInput, "ko"), 1700000060000);
  const crossLangDiff = diffSnapshots(enSnap, koSnap);
  assert.equal(crossLangDiff.scoreDelta, 0);
  assert.equal(crossLangDiff.resolved.length, 0);
  assert.equal(crossLangDiff.regressed.length, 0);
  assert.equal(crossLangDiff.changed, false);

  // Changing the blocked bot under the same checkId must be detected as a change
  const googleNoindex = createSnapshotRecord(evaluatePageSnapshot({
    ...snapInput,
    metaTags: [{ name: "googlebot", content: "noindex" }],
  }, "en"), 1700000000000);
  const bingNoindex = createSnapshotRecord(evaluatePageSnapshot({
    ...snapInput,
    metaTags: [{ name: "bingbot", content: "noindex" }],
  }, "en"), 1700000060000);
  const botSwapDiff = diffSnapshots(googleNoindex, bingNoindex);
  assert.equal(botSwapDiff.changed, true);
  assert.equal(botSwapDiff.resolved.length, 1);
  assert.equal(botSwapDiff.regressed.length, 1);

  // Even across different UI languages, swapping the blocked bot must be detected
  const bingNoindexKo = createSnapshotRecord(evaluatePageSnapshot({
    ...snapInput,
    metaTags: [{ name: "bingbot", content: "noindex" }],
  }, "ko"), 1700000120000);
  const crossLangBotSwap = diffSnapshots(googleNoindex, bingNoindexKo);
  assert.equal(crossLangBotSwap.changed, true);
  assert.equal(crossLangBotSwap.resolved.length, 1);
  assert.equal(crossLangBotSwap.regressed.length, 1);

  // Conflicting canonical URL changes must be detected even across UI languages
  const canonAB = createSnapshotRecord(evaluatePageSnapshot({
    ...snapInput,
    canonicalLinks: [{ href: "https://example.org/a", inHead: true }, { href: "https://example.org/b", inHead: true }],
  }, "en"), 1700000000000);
  const canonAC = createSnapshotRecord(evaluatePageSnapshot({
    ...snapInput,
    canonicalLinks: [{ href: "https://example.org/a", inHead: true }, { href: "https://example.org/c", inHead: true }],
  }, "ko"), 1700000060000);
  const canonDiff = diffSnapshots(canonAB, canonAC);
  assert.equal(canonDiff.changed, true);
  assert.equal(canonDiff.resolved.length, 1);
  assert.equal(canonDiff.regressed.length, 1);

  // Switching across all 5 languages with llms.txt 503/403 warnings must not produce false diffs
  const llmsInput = {
    ...snapInput,
    llmsTxt: { status: 503, contentType: "", body: "" },
    llmsFullTxt: { status: 403, contentType: "", body: "" },
  };
  const llmsEn = createSnapshotRecord(evaluatePageSnapshot(llmsInput, "en"), 1700000000000);
  for (const targetLang of ["ko", "ja", "es", "zh"]) {
    const other = createSnapshotRecord(evaluatePageSnapshot(llmsInput, targetLang), 1700000060000);
    const d = diffSnapshots(llmsEn, other);
    assert.equal(d.changed, false, `en -> ${targetLang} should have no false diff`);
  }
});

test("detectFramework identifies major frameworks and returns null on plain HTML", () => {
  assert.equal(detectFramework({ html: '<script id="__NEXT_DATA__">{}</script>' })?.id, "nextjs");
  assert.equal(detectFramework({ html: '<div id="__nuxt"></div>' })?.id, "nuxt");
  assert.equal(detectFramework({ meta: { generator: "Astro v4.15.0" } })?.id, "astro");
  assert.equal(detectFramework({ html: '<body data-sveltekit-preload-data="hover"></body>' })?.id, "sveltekit");
  assert.equal(detectFramework({ domHints: { hasVite: true } })?.id, "vite");
  assert.equal(detectFramework({ html: "<html><head><title>Plain</title></head><body>Hi</body></html>" }), null);

  for (const spec of Object.values(FRAMEWORK_SPECS)) {
    for (const lang of SUPPORTED_LANGS) {
      assert.ok(frameworkPromptLine(spec, lang), `missing hint for ${spec.id} (${lang})`);
    }
  }
});

test("channel parity: CLI/MCP, web audit, and extension evaluator share preview and framework detection", async (t) => {
  const html = `<!doctype html><html><head>
    <title>Next App</title>
    <meta name="description" content="Next.js SEO test" />
    <meta property="og:title" content="Next OG Title" />
    <meta property="og:description" content="Next OG Desc" />
    <meta property="og:image" content="https://example.org/og.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="theme-color" content="#0f766e" />
  </head><body><h1>Hello</h1><script id="__NEXT_DATA__" type="application/json">{}</script></body></html>`;

  const { origin: loopbackOrigin } = await startHttpFixture(t, (reqUrl) => {
    if (reqUrl.pathname === "/robots.txt") return { headers: { "content-type": "text/plain" }, body: "User-agent: *\nAllow: /\n" };
    if (reqUrl.pathname === "/llms.txt" || reqUrl.pathname === "/llms-full.txt") return { status: 404, body: "Not Found" };
    return { headers: { "content-type": "text/html; charset=utf-8" }, body: html };
  });
  const cliReport = await runCliAudit(`${loopbackOrigin}/`);

  const fetchImpl = async (url) => {
    const href = String(url);
    if (href.endsWith("/robots.txt")) return new Response("User-agent: *\nAllow: /\n", { status: 200, headers: { "content-type": "text/plain" } });
    if (href.endsWith("/llms.txt") || href.endsWith("/llms-full.txt")) return new Response("Not Found", { status: 404 });
    return new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  };

  const webReport = await runWebAudit("https://example.org/", { lang: "en", fetchImpl });
  const extReport = evaluatePageSnapshot({
    url: "https://example.org/",
    title: "Next App",
    meta: {
      description: "Next.js SEO test",
      "og:title": "Next OG Title",
      "og:description": "Next OG Desc",
      "og:image": "https://example.org/og.png",
      "twitter:card": "summary_large_image",
      "theme-color": "#0f766e",
    },
    domHints: { hasNextData: true },
    h1Count: 1,
    firstH1: "Hello",
    robots: { status: 200, contentType: "text/plain", body: "User-agent: *\nAllow: /\n" },
    llmsTxt: { status: 404, contentType: "", body: "" },
    llmsFullTxt: { status: 404, contentType: "", body: "" },
  }, "en");

  assert.equal(cliReport.framework?.id, "nextjs");
  assert.equal(webReport.framework?.id, "nextjs");
  assert.equal(extReport.framework?.id, "nextjs");
  assert.equal(cliReport.preview.title, extReport.preview.title);
  assert.equal(cliReport.preview.image, extReport.preview.image);
  assert.equal(cliReport.preview.twitterCard, extReport.preview.twitterCard);
  assert.equal(cliReport.preview.themeColor, extReport.preview.themeColor);
  assert.equal(webReport.preview.title, extReport.preview.title);
  assert.equal(webReport.preview.image, extReport.preview.image);
  assert.equal(webReport.preview.twitterCard, extReport.preview.twitterCard);
  assert.equal(webReport.preview.themeColor, extReport.preview.themeColor);

  const prompt = buildExtensionPrompt(extReport, {}, "ko");
  assert.ok(prompt.includes("Next.js"));
  assert.ok(prompt.includes("Metadata API"));

  // Worker HTML embeds the shared preview, export, and framework helpers cleanly
  const pageRes = await worker.fetch(new Request("https://search-visibility.js.org/"));
  const pageHtml = await pageRes.text();
  assert.ok(pageHtml.includes("renderSocialPreview"));
  assert.ok(pageHtml.includes("buildMarkdownReport"));
  assert.ok(pageHtml.includes("frameworkPromptLine"));
});

test("background badge helpers classify local URLs and severity counts", () => {
  assert.equal(isLocalDevUrl("http://localhost:3000/"), true);
  assert.equal(isLocalDevUrl("http://127.0.0.1:4321/about"), true);
  assert.equal(isLocalDevUrl("https://example.org/"), false);
  assert.equal(isLocalDevUrl("chrome://extensions"), false);

  assert.deepEqual(badgeForCounts({ FAIL: 2, WARN: 3, PASS: 5 }), { text: "2", color: "#dc2626" });
  assert.deepEqual(badgeForCounts({ FAIL: 0, WARN: 4, PASS: 5 }), { text: "4", color: "#d97706" });
  assert.deepEqual(badgeForCounts({ FAIL: 0, WARN: 0, PASS: 9 }), { text: "✓", color: "#16a34a" });
  assert.deepEqual(badgeForCounts({ FAIL: 120, WARN: 0, PASS: 0 }), { text: "99+", color: "#dc2626" });
});

test("issues on a page that could not be read are not counted as resolved in the CLI, web and extension copies", async () => {
  const page = (extra, items) => ({ url: "https://example.org/docs", ...extra, items });
  const title = { category: "indexing", level: "FAIL", label: "<title>", detail: "Missing", checkId: "title" };
  const http500 = { category: "access", level: "FAIL", label: "HTTP status", detail: "HTTP 500", checkId: "http-status" };
  const extension = await import("../extension/popup-export.mjs");
  const { default: worker } = await import("../web/worker.mjs");
  const served = await (await worker.fetch(new Request("https://checker.example/"), {})).text();
  const inlined = (name, next) => served.slice(served.indexOf(`const ${name} = `), served.indexOf(`const ${next} = `));
  const web = new Function(`${inlined("normalizeSnapshotKey", "createSnapshotRecord")}${inlined("createSnapshotRecord", "diffSnapshots")}${inlined("diffSnapshots", "renderSnapshotDiff")}
    return { createSnapshotRecord, diffSnapshots };`)();

  for (const api of [{ createSnapshotRecord, diffSnapshots }, extension, web]) {
    const readable = api.createSnapshotRecord(page({ status: 200 }, [title]));
    for (const failure of [{ status: 500, pageAccess: { reason: "page-http-error", httpStatus: 500 } }, { status: 500 }, { error: "timeout" }]) {
      const failed = api.createSnapshotRecord(page(failure, failure.status ? [http500] : []));
      const down = api.diffSnapshots(readable, failed);
      assert.deepEqual(down.resolved, []);
      assert.deepEqual(down.unverified.map(item => item.label), ["<title>"]);
      assert.deepEqual(down.regressed.map(item => item.label), failure.status ? ["HTTP status"] : []);

      // The page was unread before, so its content issues are not known to be new.
      const back = api.diffSnapshots(failed, readable);
      assert.deepEqual(back.regressed, []);
      assert.deepEqual(back.unverified.map(item => item.label), ["<title>"]);
      assert.deepEqual(back.resolved.map(item => item.label), failure.status ? ["HTTP status"] : []);
    }
    const fixed = api.diffSnapshots(readable, api.createSnapshotRecord(page({ status: 200 }, [])));
    assert.deepEqual([fixed.resolved.length, fixed.unverified.length], [1, 0]);
  }
});

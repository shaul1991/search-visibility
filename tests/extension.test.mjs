import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildExtensionPrompt,
  evaluatePageSnapshot,
  extractUrlFromSelection,
  isNewerVersion,
  isPublicHttpUrl,
  SUPPORTED_LANGS,
} from "../extension/evaluator.mjs";
import { CRAWLERS } from "../extension/robots.mjs";

test("extension manifest.json is valid Manifest V3 with minimal permissions", () => {
  const manifest = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["activeTab", "scripting", "contextMenus", "storage"]);
  assert.equal(manifest.background.service_worker, "background.mjs");
  assert.equal(manifest.action.default_popup, "popup.html");
});

test("extractUrlFromSelection parses explicit URLs and bare domains safely", () => {
  assert.equal(extractUrlFromSelection("https://ai-team.shaul.kr/ko/"), "https://ai-team.shaul.kr/ko/");
  assert.equal(extractUrlFromSelection("Check out https://example.org/docs."), "https://example.org/docs");
  assert.equal(extractUrlFromSelection("ai-team.shaul.kr/en/"), "https://ai-team.shaul.kr/en/");
  assert.equal(extractUrlFromSelection("just plain text without a url"), null);
  assert.equal(extractUrlFromSelection(""), null);
});

test("isNewerVersion compares semver tags accurately", () => {
  assert.equal(isNewerVersion("v1.3.0", "1.2.1"), true);
  assert.equal(isNewerVersion("v1.2.2", "1.2.1"), true);
  assert.equal(isNewerVersion("v1.2.1", "1.2.1"), false);
  assert.equal(isNewerVersion("v1.2.0", "1.2.1"), false);
});

test("evaluatePageSnapshot supports localhost dev URLs and scores every shared crawler", () => {
  const report = evaluatePageSnapshot(
    {
      url: "http://localhost:3000/docs",
      title: "Local Dev Docs — Acme Cloud",
      meta: {
        description: "Local testing docs page",
        "og:title": "Local Dev Docs",
        "og:description": "Local testing",
        "og:image": "/og.png",
        "twitter:card": "summary_large_image",
        "theme-color": "#1b3a2d",
      },
      canonical: "http://localhost:3000/docs",
      hreflangs: ["en", "ko"],
      h1Count: 1,
      firstH1: "Local Dev Docs",
      jsonLd: ['{"@context":"https://schema.org","@type":"WebPage","name":"Docs"}'],
      robots: { status: 200, body: "User-agent: *\nAllow: /\nUser-agent: GPTBot\nDisallow: /\nSitemap: http://localhost:3000/sitemap.xml\n" },
      llmsTxt: { status: 200, contentType: "text/markdown", body: "# Local Docs\n- [Home](http://localhost:3000/)\n" },
      llmsFullTxt: { status: 404, contentType: "text/plain", body: "" },
    },
    "en"
  );

  assert.equal(report.isPublic, false);
  assert.equal(isPublicHttpUrl("http://localhost:3000/docs"), false);
  assert.equal(isPublicHttpUrl("https://search-visibility.js.org/"), true);
  assert.equal(report.counts.FAIL, 0);
  assert.equal(report.crawlerMatrix.length, CRAWLERS.length);
  assert.equal(report.crawlerMatrix.find((b) => b.agent === "GPTBot").allowed, false);
  assert.equal(report.crawlerMatrix.find((b) => b.agent === "TelegramBot").allowed, true);
});

test("buildExtensionPrompt includes robots.txt overrides across all 5 languages", () => {
  const report = evaluatePageSnapshot(
    {
      url: "https://example.org/",
      title: "Example Site — Guide",
      meta: { description: "Desc", "og:title": "Ex", "og:description": "Desc", "og:image": "https://example.org/og.png" },
      canonical: "https://example.org/",
      h1Count: 1,
      firstH1: "Example",
      jsonLd: ['{"@context":"https://schema.org","@type":"WebSite"}'],
      robots: { status: 200, body: "User-agent: *\nAllow: /\nUser-agent: Google-Extended\nDisallow: /\nSitemap: https://example.org/sitemap.xml\n" },
      llmsTxt: { status: 404, contentType: "", body: "" },
      llmsFullTxt: { status: 404, contentType: "", body: "" },
    },
    "en"
  );

  for (const lang of SUPPORTED_LANGS) {
    const prompt = buildExtensionPrompt(report, { "Google-Extended": true, GPTBot: false }, lang);
    assert.match(prompt, /User-agent: Google-Extended\nAllow: \//);
    assert.match(prompt, /User-agent: GPTBot\nDisallow: \//);
    assert.match(prompt, /npx search-visibility "https:\/\/example\.org\/" --crawl/);
  }
});

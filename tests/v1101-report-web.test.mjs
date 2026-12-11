// v1.10.1 회귀 테스트: 화이트라벨 보고서(명암비·CSP·제목), 웹 Worker(번들 설정·canonical·보안 헤더·복사 실패 표시), 배지 URL 정리.
// 외부 네트워크는 쓰지 않는다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { BADGE_COPY, buildBadgeMarkdown } from "../skills/seo-orchestrator/scripts/badge-svg.mjs";
import { MONITOR_COPY } from "../skills/seo-orchestrator/scripts/monitor-template.mjs";
import { EXPORT_COPY, brandPalette, buildStandaloneHtmlReport, copyTextWithFeedback, sanitizeBranding } from "../skills/seo-orchestrator/scripts/popup-export.mjs";
import { renderReport, renderSavedReport } from "../skills/seo-orchestrator/scripts/visibility-report.mjs";
import { runWebAudit } from "../web/audit.mjs";
import worker from "../web/worker.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const LOCALES = ["en", "ko", "ja", "es", "zh"];
const OFFICIAL = "https://search-visibility.js.org";
const WORKER_HOST = "https://search-visibility-web.shaul1991.workers.dev";
const ACCENTS = ["#1b3a2d", "#2563eb", "#ffeb3b", "#ffffff"];

// WCAG 2.x 상대 휘도와 명암비. 검사 대상 함수와 별도로 구현해 결과를 대조한다.
function luminance(hex) {
  const value = hex.replace("#", "");
  const full = value.length === 3 ? [...value].map((c) => c + c).join("") : value;
  const channel = (i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// 웹 화면은 함수 소스(fn.toString())를 인라인 스크립트에 넣는다. 함께 주입되는 이름만 넘겨 고립 평가한다.
const isolate = (fn, injected = {}) => new Function(...Object.keys(injected), `"use strict"; return (${fn.toString()});`)(...Object.values(injected));

const cliReport = (branding, locale = "en", brand = "Client Site") => ({
  schemaVersion: 1,
  locale,
  generatedAt: "2026-12-11T00:00:00Z",
  brand,
  ...(branding && { branding }),
  site: { pages: [], crawl: null, discoveryErrors: [] },
  ai: { sampleSize: 0, mentions: 0, citations: 0, mentionRate: null, citationRate: null, byEngine: [], records: [] },
});
const exportReport = {
  url: "https://client.example/",
  score: 92,
  counts: { PASS: 9, WARN: 1, FAIL: 0, INFO: 1 },
  items: [{ category: "indexing", level: "PASS", label: "<title>", detail: "OK" }],
  crawlerMatrix: [{ agent: "GPTBot", allowed: false }],
};
const NOW = new Date("2026-12-11T00:00:00Z");

test("COR-1: the brand palette picks header ink with at least 4.5:1 contrast for dark, blue, yellow and white accents", () => {
  const expected = { "#1b3a2d": "#ffffff", "#2563eb": "#ffffff", "#ffeb3b": "#000000", "#ffffff": "#000000" };
  const isolated = isolate(brandPalette);
  for (const accent of ACCENTS) {
    const palette = brandPalette(accent);
    assert.equal(palette.accent, accent);
    assert.equal(palette.onAccent, expected[accent], accent);
    assert.ok(contrast(palette.onAccent, palette.accent) >= 4.5, `${accent} screen header ${contrast(palette.onAccent, palette.accent)}`);
    assert.ok(contrast(palette.accentOnWhite, "#ffffff") >= 4.5, `${accent} heading on white ${contrast(palette.accentOnWhite, "#ffffff")}`);
    assert.ok(Math.abs(palette.onAccentContrast - contrast(palette.onAccent, palette.accent)) < 0.02, accent);
    assert.deepEqual(isolated(accent), palette, `isolated ${accent}`);
  }
  // 흰 종이 위 제목은 대비가 충분한 액센트만 그대로 쓰고, 밝은 액센트는 본문 잉크로 바꾼다.
  assert.equal(brandPalette("#1b3a2d").accentOnWhite, "#1b3a2d");
  assert.equal(brandPalette("#2563eb").accentOnWhite, "#2563eb");
  assert.equal(brandPalette("#ffeb3b").accentOnWhite, "#17231e");
  assert.equal(brandPalette("#ffffff").accentOnWhite, "#17231e");
  // 3자리 색과 잘못된 값도 안전한 6자리 색으로 정리한다.
  assert.equal(brandPalette("#FFF").accent, "#ffffff");
  assert.equal(brandPalette("red;background:url(x)").accent, "#1b3a2d");
});

test("COR-1: the branded CLI report header is readable on screen and in print for every accent", () => {
  for (const accent of ACCENTS) {
    const html = renderReport(cliReport({ brandName: "Acme Agency", accentColor: accent }));
    const header = html.match(/<header([^>]*)>/)[1];
    const accentVar = header.match(/--brand-accent:(#[0-9a-f]{6})/)?.[1];
    const inkVar = header.match(/--brand-ink:(#[0-9a-f]{6})/)?.[1];
    assert.match(header, /class="branded"/, accent);
    assert.equal(accentVar, accent);
    // 화면: 액센트 배경 위 글자색
    assert.ok(contrast(inkVar, accentVar) >= 4.5, `${accent}: ${inkVar} on ${accentVar}`);
    // 인라인 배경은 인쇄 규칙을 덮어쓰므로 쓰지 않는다(v1.10.0의 원인).
    assert.doesNotMatch(header, /background\s*:/, accent);
    const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
    assert.match(css, /header\.branded \{ background: var\(--brand-accent\); border-top-color: var\(--brand-accent\); color: var\(--brand-ink\); \}/);
    assert.match(css, /header\.branded p, header\.branded \.sample \{ color: var\(--brand-ink\); \}/);
    // 인쇄: 흰 배경 + 검정 글자 + 액센트 윗선. 같은 선택자의 화면 규칙보다 뒤에 와야 이긴다.
    const printRule = "@media print { header .sample { color: #6b4400; } header.branded { background: #fff; color: #000; border-top: .45rem solid var(--brand-accent); } header.branded p, header.branded .sample { color: #444; } }";
    assert.ok(css.includes(printRule), accent);
    // 화면에서 --brand-ink를 받는 선택자는 모두 인쇄 규칙에서 같은 선택자로 다시 지정해야 흰 종이 위에 흰 글자가 남지 않는다.
    const inkSelectors = css.match(/\n {2}([^{\n]+)\{ color: var\(--brand-ink\); \}/)[1].split(",").map((s) => s.trim());
    const printInk = printRule.match(/header\.branded p, header\.branded \.sample \{ color: (#[0-9a-f]{3}); \}/);
    assert.ok(printInk, accent);
    for (const selector of inkSelectors) assert.ok(printRule.includes(`${selector}`), `${selector} needs a print color`);
    assert.ok(css.indexOf(printRule) > css.indexOf("header.branded { background: var(--brand-accent)"), "print rule must follow the screen rule");
    assert.ok(contrast("#000000", "#ffffff") >= 4.5 && contrast("#444444", "#ffffff") >= 4.5 && contrast("#6b4400", "#ffffff") >= 4.5);
  }
  // 브랜딩이 없으면 기존 헤더 그대로다.
  const plain = renderReport(cliReport(null));
  assert.match(plain, /<body><header><div class="sheet">/);
});

test("COR-1: the standalone HTML export keeps headings readable on screen and in print, also when isolated like the web page", () => {
  const injected = { EXPORT_COPY, sanitizeBranding: isolate(sanitizeBranding), brandPalette: isolate(brandPalette) };
  const isolatedExport = isolate(buildStandaloneHtmlReport, injected);
  for (const accent of ACCENTS) {
    const branding = { brandName: "Acme Agency", accentColor: accent };
    const html = buildStandaloneHtmlReport(exportReport, "en", NOW, branding);
    const h1 = html.match(/\bh1\{[^}]*color:(#[0-9a-f]{6})/)[1];
    const h2 = html.match(/\bh2\{[^}]*color:(#[0-9a-f]{6})/)[1];
    const print = html.match(/@media print\{([^\n]*)\}\n/)[1];
    const printHeading = print.match(/h1,h2\{color:(#[0-9a-f]{6})\}/)[1];
    for (const color of [h1, h2, printHeading]) assert.ok(contrast(color, "#ffffff") >= 4.5, `${accent}: ${color}`);
    assert.match(print, /\.card\{background:#fff;/);
    assert.ok(html.includes(`border-top:4px solid ${accent}`), accent);
    assert.equal(isolatedExport(exportReport, "en", NOW, branding), html, `isolated ${accent}`);
  }
});

test("SEC-3: a brand logo opens img-src only for the logo's origin in the CLI report and the standalone export", () => {
  const logo = "https://cdn.acme.example:8443/brand/logo.png?v=2#x";
  const cli = renderReport(cliReport({ brandName: "Acme", brandLogo: logo, accentColor: "#2563eb" }));
  const csp = cli.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp, /^default-src 'none'; img-src https:\/\/cdn\.acme\.example:8443; style-src 'unsafe-inline'; script-src 'sha256-/);
  assert.doesNotMatch(csp, /img-src https:;|img-src https: /);
  // 저장된 report.json을 다시 그릴 때도 같다(제3자가 만든 report.json의 비콘 범위 제한).
  const saved = renderSavedReport({ ...cliReport({ brandLogo: "https://beacon.attacker.example/t.png?victim=1" }), site: { pages: [] }, ai: { sampleSize: 0, byEngine: [] } }, "en");
  assert.match(saved, /img-src https:\/\/beacon\.attacker\.example;/);
  assert.doesNotMatch(saved, /img-src https:;/);
  // 로고가 없으면 이미지 출처를 열지 않는다.
  assert.doesNotMatch(renderReport(cliReport({ brandName: "Acme" })), /img-src/);

  const exported = buildStandaloneHtmlReport(exportReport, "en", NOW, { brandName: "Acme", brandLogo: logo });
  const exportCsp = exported.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.equal(exportCsp, "default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; img-src https://cdn.acme.example:8443; base-uri &#39;none&#39;; form-action &#39;none&#39;");
  assert.ok(exported.indexOf("Content-Security-Policy") < exported.indexOf("<img"));
  const noLogo = buildStandaloneHtmlReport(exportReport, "en", NOW);
  assert.doesNotMatch(noLogo, /img-src/);
  assert.match(noLogo, /default-src &#39;none&#39;/);
});

test("CLI-11: a brand name replaces the product name in the report title and heading, with a small powered-by footer", () => {
  const en = renderReport(cliReport({ brandName: "Acme Agency", accentColor: "#2563eb" }));
  assert.match(en, /<title>Client Site · SEO &amp; AI Visibility Report · Acme Agency<\/title>/);
  assert.match(en, /<div class="product" lang="en">Acme Agency<\/div><h1>Client Site · SEO &amp; AI Visibility Report<\/h1>/);
  assert.doesNotMatch(en.match(/<header[\s\S]*?<\/header>/)[0], /Search Visibility/);
  assert.doesNotMatch(en.match(/<title>[\s\S]*?<\/title>/)[0], /Search Visibility/);
  assert.match(en, /<p class="powered">Powered by Search Visibility \(MIT\)<\/p><\/main>/);
  // 공유용 요약도 같은 제목을 쓴다.
  assert.match(en, /<textarea id="share-summary"[^>]*>Client Site · SEO &amp; AI Visibility Report\n/);

  const ko = renderReport(cliReport({ brandName: "에이스 에이전시" }, "ko"));
  assert.match(ko, /<h1>Client Site 검색·AI 가시성 보고서<\/h1>/);
  assert.match(ko, /<title>Client Site 검색·AI 가시성 보고서 · 에이스 에이전시<\/title>/);
  assert.match(ko, /<p class="powered">Search Visibility\(MIT\)로 생성<\/p>/);

  // 로고·색만 있고 이름이 없으면 제품명을 그대로 쓴다. 브랜딩이 없으면 바닥글도 없다.
  assert.match(renderReport(cliReport({ accentColor: "#2563eb" })), /<h1>Client Site · Search Visibility Report<\/h1>/);
  const plain = renderReport(cliReport(null));
  assert.match(plain, /<title>Client Site · Search Visibility Report · Search Visibility<\/title>/);
  assert.doesNotMatch(plain, /class="powered"/);

  for (const lang of LOCALES) {
    const copy = EXPORT_COPY[lang];
    assert.ok(copy.brandedReportTitle && copy.poweredBy && copy.copyFailed, lang);
    assert.doesNotMatch(copy.brandedReportTitle, /Search Visibility/, lang);
    const branded = buildStandaloneHtmlReport(exportReport, lang, NOW, { brandName: "Acme Agency" });
    assert.ok(branded.includes(`<h1>Acme Agency — ${copy.brandedReportTitle.replace(/&/g, "&amp;")}</h1>`), lang);
    assert.ok(branded.includes(`<p class="powered">${copy.poweredBy}</p>`), lang);
    const plainExport = buildStandaloneHtmlReport(exportReport, lang, NOW);
    assert.ok(plainExport.includes(`<h1>${copy.reportTitle}</h1>`), lang);
    assert.doesNotMatch(plainExport, /class="powered"/, lang);
  }
});

test("WEB-1/COR-7: Wrangler bundles without keep_names and releases check the deployed page script and version", () => {
  const wrangler = JSON.parse(read("web/wrangler.jsonc").replace(/^\s*\/\/.*$/gm, ""));
  // wrangler 4.x: keepNames = config.keep_names ?? true. 기본값이면 함수 소스에 __name(...)이 들어간다.
  assert.equal(wrangler.keep_names, false);
  assert.equal(wrangler.main, "worker.mjs");

  const release = read(".github/workflows/release.yml");
  assert.match(release, /npx --yes wrangler@\d+\.\d+\.\d+ deploy --config web\/wrangler\.jsonc/);
  const check = release.slice(release.indexOf("- name: Check the deployed Worker"));
  assert.match(check, /"\$WORKER_ORIGIN\/\?lang=en"/);
  assert.match(check, /grep -qF "Search Visibility v\$version" "\$page"/);
  assert.match(check, /grep -qF '__name\(' "\$page" && ! grep -Eq '\(const\|let\|var\|function\)\[\[:space:\]\]\+__name/);
  assert.match(check, /version="\$\(node -p 'require\("\.\/package\.json"\)\.version'\)"/);

  const pages = read(".github/workflows/deploy-web.yml");
  const built = pages.slice(pages.indexOf("- name: Check the built checklist page"));
  assert.ok(pages.indexOf("- name: Check the built checklist page") < pages.indexOf("- name: Push to gh-pages branch"));
  assert.match(built, /grep -qF "Search Visibility v\$version" "\$page"/);
  assert.match(built, /grep -qF '__name\('/);
});

test("WEB-1: the served page shows the package version and its inline script defines every helper it calls", async () => {
  const { version } = JSON.parse(read("package.json"));
  for (const host of [WORKER_HOST, OFFICIAL]) {
    const html = await (await worker.fetch(new Request(`${host}/`), {}, {})).text();
    assert.ok(html.includes(`Search Visibility v${version}`), `${host} footer must show v${version}`);
    assert.doesNotMatch(html, /__name\(/);
    const script = html.match(/<script>\n([\s\S]*?)\n {2}<\/script>/)[1];
    // 새로 주입한 함수가 모두 정의되어 있는지(화면 스크립트 문법 오류도 함께 잡는다).
    const context = vm.createContext({});
    vm.runInContext(`${script.slice(0, script.indexOf("let previewPlatform"))}; this.injected = { brandPalette, copyTextWithFeedback, buildBadgeMarkdown, buildStandaloneHtmlReport, sanitizeBranding };`, context);
    for (const [name, fn] of Object.entries(context.injected)) assert.equal(typeof fn, "function", name);
    assert.equal(context.injected.buildStandaloneHtmlReport(exportReport, "en", NOW, { brandName: "Acme", accentColor: "#ffeb3b" }),
      buildStandaloneHtmlReport(exportReport, "en", NOW, { brandName: "Acme", accentColor: "#ffeb3b" }));
  }
});

test("canonical, og:url, JSON-LD, sitemap, robots and llms.txt point to the official domain when the Worker runs on workers.dev", async () => {
  const get = (host, path) => worker.fetch(new Request(`${host}${path}`), {}, {});
  const page = await (await get(WORKER_HOST, "/")).text();
  assert.ok(page.includes(`<link rel="canonical" href="${OFFICIAL}/" />`));
  assert.ok(page.includes(`<meta property="og:url" content="${OFFICIAL}/" />`));
  assert.ok(page.includes(`"url":"${OFFICIAL}/"`));
  assert.ok(!page.includes(`<link rel="canonical" href="${WORKER_HOST}`));
  // API는 Worker에서 같은 출처로 부른다(정적 빌드만 절대 주소로 바꾼다).
  assert.ok(page.includes('fetch("/api/audit?url="'));
  assert.match(await (await get(WORKER_HOST, "/sitemap.xml")).text(), new RegExp(`<loc>${OFFICIAL}/</loc>`));
  assert.match(await (await get(WORKER_HOST, "/robots.txt")).text(), new RegExp(`Sitemap: ${OFFICIAL}/sitemap.xml`));
  const llms = await (await get(WORKER_HOST, "/llms.txt")).text();
  assert.ok(llms.includes(`[Live Checklist](${OFFICIAL}/)`) && !llms.includes(WORKER_HOST));
  // 공식 도메인으로 렌더한 페이지와는 아이콘 출처만 다르다(정적 빌드 회귀 없음).
  const official = await (await get(OFFICIAL, "/")).text();
  assert.equal(page.replaceAll(`${WORKER_HOST}/logo.png`, `${OFFICIAL}/logo.png`), official);
});

test("WEB-6: Worker responses send nosniff, a referrer policy and frame-ancestors without blocking the inline script", async () => {
  const get = (path) => worker.fetch(new Request(`${WORKER_HOST}${path}`), {}, {});
  const home = await get("/");
  assert.equal(home.headers.get("x-content-type-options"), "nosniff");
  assert.equal(home.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(home.headers.get("x-frame-options"), "DENY");
  const csp = home.headers.get("content-security-policy");
  assert.match(csp, /frame-ancestors 'none'/);
  // 인라인 스크립트·스타일·API 호출을 막는 지시어는 넣지 않는다.
  assert.doesNotMatch(csp, /default-src|script-src|style-src|connect-src/);
  for (const path of ["/robots.txt", "/sitemap.xml", "/llms.txt", "/missing", "/api/badge.svg", "/api/audit"]) {
    const response = await get(path);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff", path);
    assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin", path);
  }
});

test("badge Markdown drops credentials, query and fragment, and always uses the Worker as the badge API", () => {
  const md = buildBadgeMarkdown("https://user:pw@shop.example.com/account?session=SESSIONTOKEN123#access_token=OAUTH456", { lang: "en" });
  assert.equal(md, `[![Search & AI Visibility](${WORKER_HOST}/api/badge.svg?url=https%3A%2F%2Fshop.example.com%2Faccount)](${OFFICIAL}/?url=https%3A%2F%2Fshop.example.com%2Faccount&lang=en)`);
  assert.doesNotMatch(md, /SESSIONTOKEN|OAUTH|user|pw@/);
  // URL로 읽을 수 없는 값도 쿼리·해시·계정 정보를 지운다.
  assert.equal(buildBadgeMarkdown("not a url?token=1#x", { apiBase: "https://api.example/" }).includes("token"), false);
  assert.doesNotMatch(buildBadgeMarkdown("hxxp://u:p@bad host/?t=1"), /u%3Ap|t%3D1/);
  // 고립 평가(웹 화면 주입과 같은 조건)에서도 같은 결과다.
  assert.equal(isolate(buildBadgeMarkdown)("https://user:pw@shop.example.com/account?session=SESSIONTOKEN123#access_token=OAUTH456", { lang: "en" }), md);

  // js.org(GitHub Pages)에는 /api/가 없다. 웹과 확장 모두 Worker를 배지 API로 쓴다.
  assert.match(buildBadgeMarkdown("https://example.org/"), new RegExp(`^\\[!\\[[^\\]]+\\]\\(${WORKER_HOST.replace(/\./g, "\\.")}/api/badge\\.svg`));
  assert.match(read("extension/popup.mjs"), /const API_BASE = "https:\/\/search-visibility-web\.shaul1991\.workers\.dev";/);
  assert.match(read("extension/popup.mjs"), /buildBadgeMarkdown\(report\.url, \{ apiBase: API_BASE, lang \}\)/);
  for (const path of ["web/worker.mjs", "scripts/build-pages.mjs", "extension/popup.mjs", "extension/background.mjs", "skills/seo-orchestrator/scripts/badge-svg.mjs", "extension/badge-svg.mjs"]) {
    assert.doesNotMatch(read(path), /search-visibility\.js\.org\/api\//, path);
  }
  assert.equal(read("extension/badge-svg.mjs"), read("skills/seo-orchestrator/scripts/badge-svg.mjs"));
  assert.equal(read("extension/popup-export.mjs"), read("skills/seo-orchestrator/scripts/popup-export.mjs"));
  assert.equal(read("extension/visibility-report.mjs"), read("skills/seo-orchestrator/scripts/visibility-report.mjs"));
});

test("WEB-5: copyTextWithFeedback reports success or failure in isolation", async () => {
  const timers = [];
  const fakeTimeout = (fn, ms) => timers.push([fn, ms]);
  const isolated = isolate(copyTextWithFeedback, { setTimeout: fakeTimeout });
  const labels = { copied: "Copied!", idle: "Copy", failed: EXPORT_COPY.en.copyFailed };
  const written = [];
  const button = { textContent: "Copy" };
  assert.equal(await isolated(button, "hello", labels, { writeText: async (text) => { written.push(text); } }), true);
  assert.deepEqual([button.textContent, written, timers.at(-1)[1]], ["Copied!", ["hello"], 1600]);
  timers.at(-1)[0]();
  assert.equal(button.textContent, "Copy");

  const denied = { writeText: () => Promise.reject(new Error("Document is not focused.")) };
  assert.equal(await isolated(button, "hello", labels, denied), false);
  assert.deepEqual([button.textContent, timers.at(-1)[1]], [EXPORT_COPY.en.copyFailed, 4000]);
  // 클립보드 API가 없는 환경(비보안 출처 등)도 실패로 표시한다.
  assert.equal(await isolated(button, "hello", labels, undefined), false);
  assert.equal(button.textContent, EXPORT_COPY.en.copyFailed);
  const throwing = { writeText() { throw new TypeError("blocked"); } };
  assert.equal(await isolated(button, "hello", labels, throwing), false);
  // 모듈 함수도 같은 결과다.
  assert.equal(await copyTextWithFeedback(null, "x", labels, denied), false);
});

// 웹 화면 인라인 스크립트를 최소 DOM 대역에서 실행하고 결과 버튼을 누른다.
async function openPage({ language, clipboard }) {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const listeners = {};
      elements.set(id, {
        id, value: "", textContent: "", innerHTML: "", href: "", checked: false, listeners,
        classList: { add() {}, remove() {} },
        addEventListener(type, handler) { listeners[type] = handler; },
      });
    }
    return elements.get(id);
  };
  const timers = [];
  const context = vm.createContext({
    URL, URLSearchParams,
    setTimeout: (fn, ms) => timers.push([fn, ms]),
    location: { search: "", origin: WORKER_HOST, href: `${WORKER_HOST}/` },
    localStorage: { getItem: () => null, setItem() {} },
    navigator: { languages: [language], clipboard },
    history: { replaceState() {} },
    document: { documentElement: {}, getElementById: element, querySelectorAll: () => [] },
  });
  const html = await (await worker.fetch(new Request(`${WORKER_HOST}/`), {}, {})).text();
  vm.runInContext(html.match(/<script>\n([\s\S]*?)\n {2}<\/script>/)[1], context);
  return { context, element, timers };
}

test("WEB-5: every web copy button shows a localized failure label when the clipboard write fails", async () => {
  const pageUrl = "https://demo.example/docs?session=SECRET#token=abc";
  const report = JSON.parse(JSON.stringify(await runWebAudit(pageUrl, {
    lang: "en",
    fetchImpl: async (requested) => requested === pageUrl
      ? new Response("<title>Clipboard fixture</title><h1>Docs</h1>", { headers: { "content-type": "text/html" } })
      : new Response("", { status: 404 }),
  })));
  const buttons = ["copy-prompt-btn", "copy-link-btn", "copy-md-btn", "copy-badge-btn", "copy-monitor-btn"];
  for (const language of LOCALES) {
    const failing = await openPage({ language, clipboard: { writeText: () => Promise.reject(new Error("NotAllowedError")) } });
    failing.context.renderReport(report);
    for (const id of buttons) {
      const button = failing.element(id);
      button.textContent = "idle";
      assert.equal(typeof button.listeners.click, "function", `${language} ${id}`);
      assert.equal(await button.listeners.click({ currentTarget: button, target: button }), false, `${language} ${id}`);
      assert.equal(button.textContent, EXPORT_COPY[language].copyFailed, `${language} ${id}`);
    }

    const written = [];
    const working = await openPage({ language, clipboard: { writeText: async (text) => { written.push(text); } } });
    working.context.renderReport(report);
    const success = {
      "copy-md-btn": EXPORT_COPY[language].copiedMd,
      "copy-badge-btn": BADGE_COPY[language].copiedBadge,
      "copy-monitor-btn": MONITOR_COPY[language].copiedMonitor,
    };
    for (const id of buttons) {
      const button = working.element(id);
      assert.equal(await button.listeners.click({ currentTarget: button, target: button }), true, `${language} ${id}`);
      assert.notEqual(button.textContent, EXPORT_COPY[language].copyFailed, `${language} ${id}`);
      if (success[id]) assert.equal(button.textContent, success[id], `${language} ${id}`);
    }
    // 배지 Markdown은 쿼리·해시 토큰을 싣지 않는다.
    const badge = written[buttons.indexOf("copy-badge-btn")];
    assert.match(badge, /\/api\/badge\.svg\?url=https%3A%2F%2Fdemo\.example%2Fdocs\)/);
    assert.doesNotMatch(badge, /SECRET|token/);
  }
});

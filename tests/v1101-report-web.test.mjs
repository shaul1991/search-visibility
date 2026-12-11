// v1.10.1 회귀 테스트: 화이트라벨 보고서(명암비·CSP·제목), 웹 Worker(번들 설정·canonical·보안 헤더·복사 실패 표시), 배지 URL 정리.
// 외부 네트워크는 쓰지 않는다.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { checkWebPage, fixtureReport, undefinedHelpers } from "../scripts/check-web-page.mjs";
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
  // RVB-5: 흰 종이 위 액센트 선. 흰색에 가까운 액센트만 옅은 회녹색으로 바꾸고, 노랑처럼 색이 보이는 액센트는 그대로 둔다.
  assert.deepEqual(ACCENTS.map((accent) => brandPalette(accent).rule), ["#1b3a2d", "#2563eb", "#ffeb3b", "#c7d5cb"]);
  assert.equal(brandPalette("#f8f8f8").rule, "#c7d5cb");
  for (const accent of [...ACCENTS, "#f8f8f8", "#fff59d"]) assert.ok(contrast(brandPalette(accent).rule, "#ffffff") >= 1.1, accent);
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
    const ruleVar = header.match(/--brand-rule:(#[0-9a-f]{6})/)?.[1];
    assert.equal(ruleVar, brandPalette(accent).rule, accent);
    assert.match(header, /class="branded"/, accent);
    assert.equal(accentVar, accent);
    // 화면: 액센트 배경 위 글자색
    assert.ok(contrast(inkVar, accentVar) >= 4.5, `${accent}: ${inkVar} on ${accentVar}`);
    // 인라인 배경은 인쇄 규칙을 덮어쓰므로 쓰지 않는다(v1.10.0의 원인).
    assert.doesNotMatch(header, /background\s*:/, accent);
    const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
    assert.match(css, /header\.branded \{ background: var\(--brand-accent\); border-top-color: var\(--brand-rule\); color: var\(--brand-ink\); \}/);
    assert.match(css, /header\.branded p, header\.branded \.sample \{ color: var\(--brand-ink\); \}/);
    // 인쇄: 흰 배경 + 검정 글자 + 액센트 윗선(흰색 액센트는 옅은 회녹색 선). 같은 선택자의 화면 규칙보다 뒤에 와야 이긴다.
    const printRule = "@media print { header .sample { color: #6b4400; } header.branded { background: #fff; color: #000; border-top: .45rem solid var(--brand-rule); } header.branded p, header.branded .sample { color: #444; } }";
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
    // 브랜드 선은 흰 카드 위에 그려지므로 흰색 액센트는 옅은 회녹색으로 바뀐다(RVB-5).
    const rule = brandPalette(accent).rule;
    assert.equal(html.match(/border-top:4px solid (#[0-9a-f]{6})/g).length, 2, accent);
    assert.ok(html.match(/border-top:4px solid (#[0-9a-f]{6})/g).every((decl) => decl.endsWith(rule)), accent);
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
  // 본문 없는 응답(CORS 사전 요청, 302 리다이렉트)에도 같은 헤더를 붙인다(RVB-6). 리다이렉트 대상과 CORS 헤더는 그대로다.
  const preflight = await worker.fetch(new Request(`${WORKER_HOST}/api/audit`, { method: "OPTIONS" }), {}, {});
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
  const redirects = [
    ["/import?lang=ko", `${OFFICIAL}/import/?lang=ko`],
    ["/logo.png", "https://raw.githubusercontent.com/shaul1991/search-visibility/main/docs/assets/logo.png"],
  ];
  for (const [path, location] of redirects) {
    const response = await get(path);
    assert.deepEqual([response.status, response.headers.get("location")], [302, location], path);
  }
  for (const response of [preflight, ...await Promise.all(redirects.map(([path]) => get(path)))]) {
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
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
  // SEC-7: 대상 URL의 괄호가 Markdown 링크 주소를 일찍 끝내지 않는다. 이미지·링크 주소에는 괄호가 남지 않는다.
  const parens = "https://a.example/x)](https://evil.example/phish)";
  for (const badge of [buildBadgeMarkdown(parens), isolate(buildBadgeMarkdown)(parens), buildBadgeMarkdown("https://en.wikipedia.org/wiki/Foo_(bar)")]) {
    const [, image, link] = badge.match(/^\[!\[Search & AI Visibility\]\(([^()\s]+)\)\]\(([^()\s]+)\)$/) ?? [];
    assert.ok(image && link, badge);
    assert.ok(new URL(image).searchParams.get("url").includes(")"), badge);
  }
  assert.match(buildBadgeMarkdown("https://en.wikipedia.org/wiki/Foo_(bar)"), /url=https%3A%2F%2Fen\.wikipedia\.org%2Fwiki%2FFoo_%28bar%29\)/);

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
    // 대상 URL에 쿼리·#이 있으면 지우고 복사했다는 문구를 보여 준다(RVB-4).
    assert.match(report.finalUrl, /\?session=SECRET/);
    const success = {
      "copy-md-btn": EXPORT_COPY[language].copiedMd,
      "copy-badge-btn": BADGE_COPY[language].copiedBadgeTrimmed,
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

    // 쿼리·#이 없는 URL은 기존 성공 문구 그대로다.
    const plain = await openPage({ language, clipboard: { writeText: async () => {} } });
    plain.context.renderReport({ ...report, finalUrl: "https://demo.example/docs" });
    const badgeButton = plain.element("copy-badge-btn");
    assert.equal(await badgeButton.listeners.click({ currentTarget: badgeButton, target: badgeButton }), true, language);
    assert.equal(badgeButton.textContent, BADGE_COPY[language].copiedBadge, language);
  }
  for (const language of LOCALES) {
    const copy = BADGE_COPY[language];
    assert.ok(copy.copiedBadgeTrimmed && copy.copiedBadgeTrimmed !== copy.copiedBadge, language);
  }
  assert.equal(read("extension/badge-svg.mjs"), read("skills/seo-orchestrator/scripts/badge-svg.mjs"));
});

test("RVB-1: logo hosts outside the CSP host-source grammar are dropped, so a saved report.json cannot break or extend the CSP", () => {
  const plainCsp = (html) => html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/)[1];
  const savedReport = (brandLogo) => ({ ...cliReport({ brandName: "Acme", brandLogo }), site: { pages: [] }, ai: { sampleSize: 0, byEngine: [] } });
  const baseline = plainCsp(renderSavedReport(savedReport(""), "en"));
  assert.match(baseline, /^default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-[^']+'; base-uri 'none'; form-action 'none'$/);
  const isolatedSanitize = isolate(sanitizeBranding);
  const rejected = [
    'https://a"b.example/x.png', // meta content 속성을 닫는다
    "https://a.example;style-src;script-src/x.png", // 앞선 중복 지시어로 스타일·스크립트를 막는다
    "https://a.example%3Bscript-src/x.png",
    "https://a'b.example/x.png",
    "https://*.com/x.png", // 단일 출처보다 넓다
    "https://a.example,b.example/x.png",
    "https://a.example&quot;/x.png",
    "https://[::1]/x.png", // CSP host-source는 IPv6 리터럴을 받지 않는다
  ];
  for (const logo of rejected) {
    assert.equal(sanitizeBranding({ brandLogo: logo }).brandLogo, null, logo);
    assert.equal(isolatedSanitize({ brandLogo: logo }).brandLogo, null, `isolated ${logo}`);
    const html = renderSavedReport(savedReport(logo), "en");
    assert.equal(plainCsp(html), baseline, logo);
    assert.doesNotMatch(html.match(/<header[\s\S]*?<\/header>/)[0], /<img/, logo);
    const exported = buildStandaloneHtmlReport(exportReport, "en", NOW, { brandLogo: logo });
    assert.doesNotMatch(exported, /img-src|<img/, logo);
  }
  const accepted = [
    ["https://bücher.example/logo.png", "https://xn--bcher-kva.example"],
    ["https://CDN.Acme.example:8443/logo.png?v=1", "https://cdn.acme.example:8443"],
    ["https://127.0.0.1/logo.png", "https://127.0.0.1"],
  ];
  for (const [logo, origin] of accepted) {
    assert.equal(isolatedSanitize({ brandLogo: logo }).brandLogo, sanitizeBranding({ brandLogo: logo }).brandLogo, logo);
    const csp = plainCsp(renderSavedReport(savedReport(logo), "en"));
    assert.equal(csp, baseline.replace("default-src 'none';", `default-src 'none'; img-src ${origin};`), logo);
  }
});

test("RVB-3: the page check runs the inline script and catches undefined identifiers that only a bundler leaves behind", async () => {
  const report = await fixtureReport();
  assert.match(report.finalUrl, /^https:\/\/demo\.example\/docs\?ref=check$/);
  assert.ok(report.crawlerMatrix.some((bot) => bot.allowed === false), "the fixture blocks a crawler, so the bot toggles render");
  const page = await (await worker.fetch(new Request(`${WORKER_HOST}/?lang=en`), {}, {})).text();
  assert.deepEqual(await checkWebPage(page, { report }), []);

  // v1.6.0~v1.10.0: esbuild keepNames가 함수 소스에 __name(...)을 넣었다. 결과 화면을 그리는 순간 ReferenceError다.
  const withName = page.replace(/(const renderSnapshotDiff = function renderSnapshotDiff\([^\n]*\) \{)/, '$1\n__name(renderSnapshotDiff, "renderSnapshotDiff");');
  assert.notEqual(withName, page);
  assert.deepEqual(undefinedHelpers(withName), ["__name"]);
  const nameProblems = await checkWebPage(withName, { report });
  assert.ok(nameProblems.includes("__name(...) is called but never defined"));
  assert.ok(nameProblems.some((problem) => /^en, clipboard granted: ReferenceError: __name is not defined$/.test(problem)), nameProblems.join("\n"));
  // 번들러가 이름을 바꾼 모듈 식별자(status2 등)는 grep으로 못 잡는다. 버튼을 눌러야만 도는 경로도 실행해서 잡는다.
  for (const fn of ["buildBadgeMarkdown", "buildStandaloneHtmlReport", "createSnapshotRecord"]) {
    const broken = page.replace(new RegExp(`(const ${fn} = function ${fn}\\([^\\n]*\\) \\{)`), "$1 status2;");
    assert.notEqual(broken, page, fn);
    assert.deepEqual(undefinedHelpers(broken), [], fn);
    const problems = await checkWebPage(broken, { report });
    assert.ok(problems.some((problem) => problem.endsWith("ReferenceError: status2 is not defined")), `${fn}: ${problems.join("\n")}`);
  }

  // 명령줄: 사용법 오류는 2, 깨진 화면은 1로 끝난다.
  const script = fileURLToPath(new URL("scripts/check-web-page.mjs", root));
  assert.equal(spawnSync(process.execPath, [script], { encoding: "utf8" }).status, 2);
  const dir = mkdtempSync(join(tmpdir(), "sv-page-check-"));
  try {
    writeFileSync(join(dir, "broken.html"), withName);
    const run = spawnSync(process.execPath, [script, join(dir, "broken.html")], { encoding: "utf8", timeout: 60_000 });
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, /::error title=Web page script check failed::__name\(\.\.\.\) is called but never defined/);
    writeFileSync(join(dir, "page.html"), page);
    const ok = spawnSync(process.execPath, [script, join(dir, "page.html")], { encoding: "utf8", timeout: 60_000 });
    assert.equal(ok.status, 0, ok.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("SEC-1: the deployed page runs in a job without Cloudflare secrets and its errors cannot inject workflow commands", (t) => {
  const release = read(".github/workflows/release.yml");
  const jobStart = release.indexOf("\n  deploy-worker:");
  const checkStart = release.indexOf("\n  check-worker:");
  assert.ok(jobStart > 0 && checkStart > jobStart, "the deployed page check is a separate job after deploy-worker");
  const deployJob = release.slice(jobStart, checkStart);
  const checkJob = release.slice(checkStart);
  // 시크릿 값은 'Deploy Cloudflare Worker' 단계 env에만 넘긴다. job env에는 토큰이 있는지만 둔다.
  const deployStep = deployJob.slice(deployJob.indexOf("- name: Deploy Cloudflare Worker"));
  const secretValues = [...release.matchAll(/\$\{\{\s*secrets\.CLOUDFLARE_[A-Z_]+\s*\}\}/g)].map((m) => m[0]);
  assert.equal(secretValues.length, 2, secretValues.join(", "));
  for (const value of secretValues) assert.ok(deployStep.includes(value), value);
  assert.match(deployJob, /HAS_CLOUDFLARE_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN != '' \}\}/);
  assert.match(deployJob, /deployed: \$\{\{ steps\.deploy\.outcome == 'success' \}\}/);
  assert.doesNotMatch(checkJob, /secrets\./);
  assert.match(checkJob, /needs: deploy-worker\n\s+if: needs\.deploy-worker\.outputs\.deployed == 'true'/);
  assert.match(checkJob, /persist-credentials: false/);
  assert.match(checkJob, /env -i PATH="\$PATH" HOME="\$HOME" node scripts\/check-web-page\.mjs "\$page"/);

  // 페이지가 던진 오류 메시지의 줄바꿈은 %0A로 바뀌어 새 워크플로 명령이 되지 않는다.
  const dir = mkdtempSync(join(tmpdir(), "sv-page-inject-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const page = "<!doctype html><html><body>\n  <script>\nfunction renderReport() { throw new Error(\"bad 100%\\n::warning title=injected::x\\r\\n::add-mask::y\"); }\n  </script>\n</body></html>";
  writeFileSync(join(dir, "inject.html"), page);
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("scripts/check-web-page.mjs", root)), join(dir, "inject.html")], { encoding: "utf8", timeout: 60_000 });
  assert.equal(run.status, 1, run.stderr);
  const lines = `${run.stdout}${run.stderr}`.split(/\r?\n/).filter(Boolean);
  assert.ok(lines.length > 0);
  for (const line of lines) assert.match(line, /^::error title=Web page script check failed::/, line);
  assert.ok(lines.some((line) => line.includes("bad 100%25%0A::warning title=injected::x%0D%0A::add-mask::y")), lines.join("\n"));
});

test("SEC-6: wait-for-npm.sh accepts only a plain attempt count and never evaluates it as code", { skip: process.platform === "win32" }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "sv-npm-wait-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { version } = JSON.parse(read("package.json"));
  // 가짜 npm은 지금 버전을 돌려준다. 네트워크를 쓰지 않는다.
  writeFileSync(join(dir, "npm"), `#!/bin/sh\necho ${version}\n`, { mode: 0o755 });
  const script = fileURLToPath(new URL(".github/scripts/wait-for-npm.sh", root));
  const wait = (attempts) => spawnSync("bash", [script], {
    cwd: fileURLToPath(root), encoding: "utf8", timeout: 30_000,
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, ...(attempts === undefined ? {} : { NPM_WAIT_ATTEMPTS: attempts }) },
  });
  const proof = join(dir, "proof");
  for (const bad of [`i[$(touch ${proof})]+1`, "abc", "0", "08", "1+1", ""]) {
    const run = wait(bad);
    assert.equal(run.status, bad === "" ? 0 : 2, `${JSON.stringify(bad)}: ${run.stdout}${run.stderr}`);
  }
  assert.equal(readdirSync(dir).includes("proof"), false);
  for (const ok of [undefined, "1", "90"]) assert.equal(wait(ok).status, 0, String(ok));
});

test("REL-1/REL-2: a finished Release redeploys GitHub Pages, and overlapping Pages deploys never push out of order", () => {
  const pages = read(".github/workflows/deploy-web.yml");
  // merge 뒤 태그가 늦어 npm 대기가 끝나 버려도 Release가 끝나면 main을 다시 배포한다.
  assert.match(pages, /\n  workflow_run:\n    workflows: \[Release\]\n    types: \[completed\]\n/);
  const testJob = pages.slice(pages.indexOf("  test:"), pages.indexOf("  deploy-gh-pages:"));
  assert.match(testJob, /github\.event_name != 'workflow_run' \|\| \(github\.event\.workflow_run\.conclusion == 'success'/);
  assert.match(testJob, /github\.event\.workflow_run\.head_repository\.full_name == github\.repository/);
  assert.match(testJob, /github\.event\.workflow_run\.event == 'push' \|\| github\.event\.workflow_run\.event == 'workflow_dispatch'/);
  const deployJob = pages.slice(pages.indexOf("  deploy-gh-pages:"));
  assert.match(deployJob, /needs: test\n/);
  assert.match(deployJob, /concurrency:\n\s+group: deploy-gh-pages\n\s+cancel-in-progress: true/);
  assert.ok(deployJob.indexOf("Wait for the npm package") < deployJob.indexOf("git push -f origin gh-pages"));
  // Release의 이름이 바뀌면 workflow_run이 조용히 멈춘다.
  assert.match(read(".github/workflows/release.yml"), /^name: Release$/m);
  // 릴리스 체크리스트가 대기 조건과 재배포를 안내한다.
  const agents = read("AGENTS.md");
  assert.match(agents, /waits up to about 15 minutes/);
  assert.match(agents, /A successful Release run redeploys GitHub Pages from `main` again/);
  for (const path of ["skills/seo-orchestrator/scripts/version.mjs", "skills/seo-orchestrator/scripts/monitor-template.mjs", "npm run sync:extension", "`APP_VERSION` in `web/worker.mjs`"]) {
    assert.ok(agents.includes(path), path);
  }
});

test("RVB-3: release and web deployment run the page check on the Worker bundle before deploying and on the served page", () => {
  const release = read(".github/workflows/release.yml");
  const bundleStep = release.indexOf("- name: Check the Worker bundle before deploying");
  const deployStep = release.indexOf("- name: Deploy Cloudflare Worker");
  assert.ok(bundleStep > 0 && bundleStep < deployStep, "the bundle check must run before the deploy");
  const bundle = release.slice(bundleStep, deployStep);
  assert.match(bundle, /npx --yes wrangler@4\.173\.1 deploy --dry-run --outdir "\$RUNNER_TEMP\/worker-bundle" --config web\/wrangler\.jsonc/);
  assert.match(bundle, /node scripts\/check-web-page\.mjs "\$RUNNER_TEMP\/worker-bundle\/worker\.js"/);
  // 토큰이 없어도 번들 검사는 돈다.
  assert.doesNotMatch(bundle, /\bif:/);
  const deployed = release.slice(release.indexOf("- name: Check the deployed Worker"));
  assert.match(deployed, /node scripts\/check-web-page\.mjs "\$page"/);
  // 배포와 dry-run 번들은 같은 wrangler 버전을 쓴다.
  assert.deepEqual([...new Set([...release.matchAll(/wrangler@(\d+\.\d+\.\d+)/g)].map((m) => m[1]))], ["4.173.1"]);

  const pages = read(".github/workflows/deploy-web.yml");
  const testJob = pages.slice(pages.indexOf("  test:"), pages.indexOf("  deploy-gh-pages:"));
  assert.match(testJob, /npx --yes wrangler@4\.173\.1 deploy --dry-run --outdir "\$RUNNER_TEMP\/worker-bundle" --config web\/wrangler\.jsonc\n\s+node scripts\/check-web-page\.mjs "\$RUNNER_TEMP\/worker-bundle\/worker\.js"/);
  const built = pages.slice(pages.indexOf("- name: Check the built checklist page"), pages.indexOf("- name: Push to gh-pages branch"));
  assert.match(built, /node scripts\/check-web-page\.mjs "\$page"/);
  assert.ok(pages.includes('- "scripts/check-web-page.mjs"'));
});

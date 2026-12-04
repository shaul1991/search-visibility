import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { indexingRules, indexingStatus } from "../skills/seo-orchestrator/scripts/index-status.mjs";
import { run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { buildExtensionPrompt, evaluatePageSnapshot } from "../extension/evaluator.mjs";
import { runWebAudit } from "../web/audit.mjs";
import { startHttpFixture } from "./loopback.mjs";

const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url));
const good = await readFile(new URL("./fixtures/good.html", import.meta.url), "utf8");
const url = "https://demo.example/";

// 다른 항목이 모두 통과하는 페이지
const highScoring = (extra) => `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><meta name="google-site-verification" content="x"><title>Demo Cloud — Search Visibility Guide</title><meta name="description" content="Guide"><link rel="canonical" href="${url}"><link rel="icon" href="/f.ico"><link rel="apple-touch-icon" href="/a.png"><link rel="manifest" href="/m.json"><meta property="og:title" content="Demo"><meta property="og:description" content="d"><meta property="og:image" content="${url}og.png"><meta property="og:url" content="${url}"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="Demo"><meta name="twitter:image" content="${url}og.png"><meta name="theme-color" content="#000"><script type="application/ld+json">{"@type":"WebSite","name":"Demo","url":"${url}"}</script>${extra}</head><body><h1>Demo</h1></body></html>`;

const audit = ({ meta = "", header, intent, status = 200 } = {}) => runWebAudit(url, {
  lang: "en", intent,
  fetchImpl: async (requested) => (requested === url
    ? new Response(highScoring(meta), { status, headers: { "content-type": "text/html", ...(header && { "x-robots-tag": header }) } })
    : requested.endsWith("/robots.txt") ? new Response("User-agent: *\nAllow: /\nSitemap: https://demo.example/s.xml") : new Response("", { status: 404 })),
});

test("generic, bot-scoped, header and intentional exclusions produce different top states", () => {
  const status = (metaTags, headers, intent = "index") => indexingStatus({ rules: indexingRules(metaTags, headers), intent });
  const meta = (name, content) => [{ name, content }];
  assert.deepEqual([status(meta("robots", "noindex"), []).state, status(meta("robots", "noindex"), []).verdict], ["blocked", "unintended-block"]);
  const bot = status(meta("googlebot", "none"), []);
  assert.deepEqual([bot.state, bot.verdict, bot.blocks[0].scope, bot.blocks[0].directive], ["partial", "unintended-block", "googlebot", "none"]);
  const header = status([], ["bingbot: noindex"], "unspecified");
  assert.deepEqual([header.state, header.verdict, header.blocks[0].source, header.blocks[0].raw], ["partial", "confirm-block", "X-Robots-Tag", "bingbot: noindex"]);
  assert.equal(status(meta("robots", "noindex"), [], "exclude").verdict, "intended-exclusion");
  assert.equal(status(meta("yeti", "noindex"), [], "exclude").verdict, "intended-partial");
  assert.equal(status(meta("robots", "index"), [], "exclude").verdict, "intended-but-open");
  assert.equal(status([], [], "index").verdict, "open");
  assert.equal(indexingStatus({ rules: [], headersObserved: false }).verdict, "unverified");
  assert.equal(indexingStatus({ rules: [], httpStatus: 503 }).verdict, "unverified");
});

test("the web report shows blocking evidence above a high score, not channel names", async () => {
  const blocked = await audit({ meta: '<meta name="robots" content="noindex, follow">' });
  assert.ok(blocked.score >= 90, `expected a high score, got ${blocked.score}`);
  assert.equal(blocked.indexing.verdict, "unintended-block");
  assert.deepEqual(blocked.indexing.blocks, [{ scope: "robots", directive: "noindex", source: "meta", raw: "noindex, follow" }]);
  const item = blocked.items.find((entry) => entry.label === "Indexing directive" && entry.level === "FAIL");
  assert.match(item.detail, /robots meta · Target all robots · Directive noindex \(raw: noindex, follow\)/);
  assert.doesNotMatch(item.detail, /^General$|^공통$/);

  const header = await audit({ header: "googlebot: noindex" });
  assert.match(header.indexing.title, /blocked for some bots \(googlebot\)/);
  assert.match(header.indexing.evidence[0], /HTTP X-Robots-Tag header · Target googlebot · Directive noindex/);
  assert.equal(header.indexing.state, "partial");

  const intended = await audit({ meta: '<meta name="robots" content="noindex">', intent: "exclude" });
  assert.equal(intended.indexing.verdict, "intended-exclusion");
  assert.equal(intended.counts.FAIL, 0);
  assert.match(intended.indexing.note, /intentionally excluded/);
  const open = await audit({ intent: "exclude" });
  assert.equal(open.indexing.verdict, "intended-but-open");
  assert.ok(open.items.some((entry) => entry.level === "WARN" && /noindex/.test(entry.detail)));
});

test("web canonical and indexing details carry the finding text for relative and conflicting declarations", async () => {
  const report = await audit({ meta: '<link rel="canonical" href="/other">' });
  const canonical = report.items.find((entry) => entry.label === "Canonical");
  assert.equal(canonical.level, "FAIL");
  assert.match(canonical.detail, /Conflicting canonical URLs.*https:\/\/demo\.example\/other/);
  assert.doesNotMatch(canonical.detail, /^(General|공통)$/);
});

test("the extension marks headers as unobserved and keeps intentional exclusions", () => {
  const snapshot = (metaTags, intent) => evaluatePageSnapshot({ url, title: "Demo Cloud — Guide", meta: {}, metaTags }, "en", { intent });
  assert.equal(snapshot([]).indexing.verdict, "unverified");
  assert.ok(snapshot([]).items.some((entry) => /X-Robots-Tag header not observed/.test(entry.detail) && entry.level === "INFO"));
  assert.ok(snapshot([]).items.some((entry) => entry.label === "HTTP status & headers" && /Not observed/.test(entry.detail)));
  const bot = snapshot([{ name: "robots", content: "index" }, { name: "googlebot", content: "noindex" }]);
  assert.equal(bot.indexing.state, "partial");
  assert.ok(bot.items.some((entry) => entry.level === "FAIL" && /googlebot/.test(entry.detail)));
  const excluded = snapshot([{ name: "robots", content: "noindex" }], "exclude");
  assert.equal(excluded.counts.FAIL, 0);
  for (const lang of ["en", "ko", "ja", "es", "zh"]) {
    assert.match(buildExtensionPrompt(excluded, {}, lang), /meta · robots: ?|meta · robots · noindex \(noindex\)/, lang);
  }
});

test("CLI reports put blocking evidence on the first screen and honor per-page exclusion intent", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "visibility-indexing-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const blocked = good.replace("</head>", '<meta name="robots" content="noindex"></head>');
  await writeFile(join(dir, "public.html"), blocked);
  await writeFile(join(dir, "private.html"), blocked.replace("noindex", "noindex, nofollow"));
  await writeFile(join(dir, "forgot.html"), good);
  await writeFile(join(dir, "config.json"), JSON.stringify({
    targets: ["public.html", "private.html", "forgot.html"], expectIndexable: true,
    intentionallyExcluded: ["private.html", "forgot.html", "absent.html"],
  }));
  const result = spawnSync(process.execPath, [cli, "config.json", "--out", "report", "--fail-on-findings"], { cwd: dir, encoding: "utf8" });
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(await readFile(join(dir, "report/report.json"), "utf8"));
  assert.deepEqual(report.site.pages.map((page) => page.indexing.verdict), ["unintended-block", "intended-exclusion", "unverified"]);
  assert.deepEqual(report.site.pages.map((page) => page.indexing.intent), ["index", "exclude", "exclude"]);
  assert.ok(!report.site.pages[1].results.some((row) => row.level === "FAIL" && /noindex/.test(row.detail)));
  // 로컬 파일은 응답 헤더를 관측하지 않으므로 noindex가 없다고 단정하지 않는다.
  assert.deepEqual(report.site.pages[2].results.filter((row) => row.item === "색인 제외 의도").map((row) => row.level), ["INFO"]);
  assert.ok(report.site.warnings.some((warning) => warning.includes("absent.html")));
  const html = await readFile(join(dir, "report/index.html"), "utf8");
  const firstScreen = html.slice(0, html.indexOf('<dl class="metrics">'));
  assert.match(firstScreen, /색인 차단 — 색인 대상 페이지가 검색에서 제외됩니다/);
  assert.match(firstScreen, /robots 메타 · 대상 모든 로봇 · 지시값 noindex/);
  assert.match(firstScreen, /의도한 색인 제외/);
  assert.match(firstScreen, /검색 제외를 의도한 페이지로 지정/);

  await writeFile(join(dir, "bad.json"), JSON.stringify({ targets: ["public.html"], intentionallyExcluded: "public.html" }));
  assert.equal(spawnSync(process.execPath, [cli, "bad.json"], { cwd: dir, encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [cli, "config.json", "--expect-excluded"], { cwd: dir, encoding: "utf8" }).status, 2);
});

test("URL audits accept an intentional exclusion and read X-Robots-Tag", async (t) => {
  const { origin } = await startHttpFixture(t, (requested) => {
    if (requested.pathname === "/robots.txt") return { body: "User-agent: *\nAllow: /\n" };
    if (requested.pathname === "/cover") return { body: Buffer.alloc(5200) };
    if (requested.pathname !== "/private" && requested.pathname !== "/public") return { status: 404 };
    // 외부 이미지 요청 없이 시험한다.
    return { headers: { "content-type": "text/html", "x-robots-tag": "noindex" }, body: good.replace("https://example.com/og/sample-2026.jpg", `${requested.origin}/cover`) };
  });
  const excluded = await run(`${origin}/private`, { expectExcluded: true });
  assert.equal(excluded.indexing.verdict, "intended-exclusion");
  assert.equal(excluded.indexing.blocks[0].source, "X-Robots-Tag");
  assert.ok(!excluded.results.some((row) => row.level === "FAIL"));
  assert.equal((await run(`${origin}/public`, { expectIndexable: true })).indexing.verdict, "unintended-block");
});

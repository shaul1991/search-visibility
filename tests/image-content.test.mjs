// 이미지 수·alt 집계와 이미지 위주 본문 경고가 네 채널에서 같은지 확인한다. 네트워크는 가짜 fetch와 127.0.0.1만 쓴다.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { evaluatePageSnapshot, evaluateSelectedAudit, buildExtensionPrompt, SUPPORTED_LANGS } from "../extension/evaluator.mjs";
import { createSnapshotRecord, diffSnapshots } from "../extension/popup-export.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { runWebAudit } from "../web/audit.mjs";
import { DIV_IMAGE_PAGE, NAV_IMAGE_PAGE, SCREENS, document } from "./fixtures/image-screens.mjs";

const url = "https://demo.example/page";
const web = (html, lang = "ko") => runWebAudit(url, { lang, fetchImpl: async (requested) => (requested === url
  ? new Response(html, { headers: { "content-type": "text/html" } }) : new Response("", { status: 404 })) });
const tab = (html, lang = "ko", extra = {}) => evaluatePageSnapshot({
  url, title: "가상 화면 점검용 페이지", meta: {}, robots: { status: 404 }, bodyHtml: html.slice(html.indexOf("<body>")), ...extra,
}, lang);

async function cli(t, html, lang = "ko") {
  const folder = await mkdtemp(join(tmpdir(), "visibility-images-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const path = join(folder, "page.html");
  await writeFile(path, html);
  return withLocale(lang, () => run(path));
}
const rows = (report) => (report.results ?? report.items).map((row) => ({ level: row.level, label: row.item ?? row.label, detail: row.detail }))
  .filter(({ label }) => ["이미지", "이미지 위주 본문", "Images", "Image-only content"].includes(label));

test("menu text in nav or div does not hide a body made only of images", async (t) => {
  for (const { name, html } of [NAV_IMAGE_PAGE, DIV_IMAGE_PAGE]) {
    const report = await cli(t, html);
    const warning = rows(report).find(({ level }) => level === "WARN");
    assert.equal(warning?.label, "이미지 위주 본문", name);
    assert.match(warning.detail, /본문 글자 9자, 본문 이미지 3개/, name);
    assert.equal(report.images.textChars, 9, name);
    // 이미 저장된 보고서와 비교하는 기존 글자 수는 그대로 둔다.
    assert.ok(report.renderingEvidence.bodyChars > 0, name);
  }
});

test("image-only warnings match the expected screens and stay equal across channels", async (t) => {
  for (const { name, warn, html } of SCREENS) {
    const [local, remote, current] = [await cli(t, html), await web(html), tab(html)];
    assert.equal(rows(local).some(({ level }) => level === "WARN"), warn, name);
    assert.deepEqual(rows(remote), rows(local), name);
    assert.deepEqual(rows(current), rows(local), name);
    assert.deepEqual(remote.images, local.images, name);
    assert.deepEqual(current.images, local.images, name);
    assert.deepEqual(evaluateSelectedAudit(remote, url, "ko").images, local.images, name);
  }
});

test("a missing alt attribute is counted separately from an empty decorative alt", async (t) => {
  const html = document(`<p>${"충분한 설명 글입니다. ".repeat(30)}</p>
    <img src="/a.png?token=secret"><img src="/b.png" alt><img src="/c.png" alt=""><img src="/d.png" alt=" "><img src="/e.png" alt="정문 사진">
    <img src="/f.png" role="presentation"><img src="/g.png" aria-hidden="true"><img src="data:image/png;base64,AAAA">
    <noscript><img src="/lazy.png"></noscript><template><img src="/t.png"></template><img src="/pixel.gif" height="1" width="1">
    <!-- <img src="/comment.png"> -->`);
  const { images, results } = await cli(t, html);
  assert.deepEqual([images.total, images.missingAlt, images.emptyAlt], [8, 2, 5]);
  assert.deepEqual(images.missingAltSources, ["/a.png", "data:"]);
  assert.equal(images.imageOnly, false);
  assert.deepEqual(results.filter(({ item }) => item === "이미지").map(({ level, detail }) => [level, detail]),
    [["INFO", "8개 · alt 없음 2개 · 장식용(빈 alt) 5개 · alt 없는 이미지: /a.png, data:"]]);
});

test("listed image sources keep no credentials, session IDs or placeholder data", async (t) => {
  const sources = ["https://user:p@ss@h.example/a.png?t=1", "https:/user:pw@h.example/b.png", "\\\\user:pw@h.example/c.png", "https://user:p/w@h.example/d.png", "img/e.png;jsessionid=SECRET", "//cdn.example/f.png#x"];
  const { images } = await cli(t, document(sources.map((source) => `<img src="${source}">`).join("")));
  assert.deepEqual(images.missingAltSources, ["https://h.example/a.png", "https://h.example/b.png", "//h.example/c.png", "img/e.png", "//cdn.example/f.png"]);
  const lazy = await cli(t, document('<img src="data:image/gif;base64,AA" data-src="/real.png">'));
  assert.deepEqual(lazy.images.missingAltSources, ["/real.png"]);
});

test("the image cause replaces the client-rendering warning on a short page", async (t) => {
  const short = await cli(t, document('<h1>행사 안내</h1><img src="/poster.png">'), "en");
  const items = short.results.filter(({ level }) => level === "WARN").map(({ item }) => item);
  assert.ok(items.includes("Image-only content"));
  assert.ok(!items.includes("Server-rendered HTML body"));
  const shell = await cli(t, document('<div id="root"></div>'), "en");
  assert.ok(shell.results.some(({ item }) => item === "Server-rendered HTML body"));
  // 글자가 0자인 화면은 JavaScript로 그리는 화면일 수도 있으므로 두 원인을 함께 안내한다.
  const splash = await cli(t, document('<div id="root"><img src="/splash.png"></div>'), "en");
  assert.match(rows(splash).find(({ level }) => level === "WARN").detail, /JavaScript/);
});

test("a truncated or unread page leaves the image-only judgement open", async () => {
  const cut = await web(`${NAV_IMAGE_PAGE.html}<!--${"x".repeat(2 * 1024 * 1024)}-->`);
  assert.equal(cut.truncated, true);
  assert.equal(cut.images.imageOnly, null);
  assert.deepEqual(rows(cut).map(({ level }) => level), ["INFO"]);
  assert.match(rows(cut)[0].detail, /읽은 범위/);
  assert.equal(tab(NAV_IMAGE_PAGE.html, "ko", { bodyTruncated: true }).images.imageOnly, null);
  assert.equal(tab("", "ko", { bodyHtml: undefined }).images, undefined);
  assert.equal(tab(NAV_IMAGE_PAGE.html, "ko", { challengeDom: true }).images, undefined);
});

test("the popup passes the rendered body to the shared judgement with a 2 MiB limit", async () => {
  const source = readFileSync(new URL("../extension/popup.mjs", import.meta.url), "utf8");
  const from = source.indexOf("async function collectInPage(");
  const collector = source.slice(from, source.indexOf("\nlet lang = detectLang();", from));
  const collect = (body) => vm.runInContext(`${collector}\ncollectInPage()`, vm.createContext({
    URL, AbortSignal, window: {}, location: new URL(url), fetch: async () => new Response("", { status: 404 }),
    document: { title: "", querySelector: () => null, querySelectorAll: () => [], body: { outerHTML: body, innerText: "" } },
  }));
  const body = DIV_IMAGE_PAGE.html.slice(DIV_IMAGE_PAGE.html.indexOf("<body>"));
  const snapshot = await collect(body);
  assert.equal(snapshot.bodyTruncated, false);
  assert.equal(evaluatePageSnapshot(snapshot, "ko").images.imageOnly, true);
  const cut = await collect(body + " ".repeat(2 * 1024 * 1024));
  assert.deepEqual([cut.bodyHtml.length, cut.bodyTruncated], [2 * 1024 * 1024, true]);
});

test("a snapshot comparison keeps the same image warning when only its counts change", async () => {
  const page = (images, text = "") => document(`<main><p>${text}</p>${'<img src="/a.png">'.repeat(images)}</main>`);
  for (const audit of [web, tab]) {
    for (const lang of ["en", "ko"]) {
      const snapshot = async (html) => createSnapshotRecord(await audit(html, lang));
      const before = await snapshot(page(3));
      assert.ok(before.items.some(({ checkId }) => checkId === "image-content"));
      // 글자가 0자일 때만 JavaScript 안내 문장이 붙으므로 문장이 달라지는 경우도 본다.
      for (const html of [page(4), page(3, "문의 02")]) {
        const { resolved, regressed, unchangedCount } = diffSnapshots(before, await snapshot(html));
        assert.deepEqual([resolved, regressed], [[], []]);
        assert.equal(unchangedCount, before.items.filter(({ level }) => level === "WARN" || level === "FAIL").length);
      }
      const fixed = diffSnapshots(before, await snapshot(page(3, "충분한 설명 글입니다. ".repeat(30))));
      assert.deepEqual([fixed.resolved.map(({ checkId }) => checkId), fixed.regressed], [["image-content"], []]);
    }
  }
});

test("the image warning reaches the AI fix prompt in all five languages", async () => {
  const report = await web(DIV_IMAGE_PAGE.html, "en");
  const seen = new Set();
  for (const lang of SUPPORTED_LANGS) {
    for (const source of [evaluateSelectedAudit(report, url, lang), tab(DIV_IMAGE_PAGE.html, lang)]) {
      const line = buildExtensionPrompt(source, {}, lang).split("\n").find((text) => /\balt\b/.test(text));
      assert.ok(line, lang);
      seen.add(line.replace(/^\d+\. /, ""));
    }
  }
  assert.equal(seen.size, SUPPORTED_LANGS.length);
});

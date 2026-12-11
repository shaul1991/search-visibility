// v1.10.1: AI 인용 클리퍼·프롬프트 플레이리스트·가져오기 화면의 회귀 시험.
// 감사 발견 EXT-4·CLAIM-11·EXT-5·EXT-8·EXT-9·EXT-10·EXT-11·WEB-5(확장)·SEC-5·COR-6·COR-14와 클리퍼 자리표시자 브랜드.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import {
  addPlaylistPrompt, AI_CLIPPER_ENGINES, buildAiSearchUrl, buildClippedObservationsExport, buildObservationRecord, CLIP_EXPORT_FILENAME,
  CLIPPER_COPY, collectAiClip, detectAiEngine, detectAiPlatform, LEGACY_CLIP_BRAND, needsClipBrand, normalizeClipDomains, pickClipQuery,
  PLAYLIST_COPY, PLAYLIST_ENGINES, PLAYLIST_MAX, queryFromUrl, renderCitationClipper, renderPromptPlaylist, sanitizeCitedSources,
} from "../skills/seo-orchestrator/scripts/citation-clipper.mjs";
import { IMPORT_COPY, mountImportApp, planImport, previewHtml, readFileEntry, runComparison, runImport } from "../extension/import-app.mjs";
import { PORTFOLIO_COPY } from "../skills/seo-orchestrator/scripts/popup-export.mjs";
import { renderReport } from "../skills/seo-orchestrator/scripts/visibility-report.mjs";
import { collectReport } from "../skills/seo-orchestrator/scripts/visibility.mjs";
import { IMPORT_CSP } from "../scripts/build-pages.mjs";

const LANGS = ["en", "ko", "ja", "es", "zh"];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const examples = fileURLToPath(new URL("../examples/", import.meta.url));
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// ── 페이지 안 수집 함수용 최소 DOM ───────────────────────────────────────────────
class Txt {
  constructor(text) { this.textContent = text; this.parentElement = null; }
  get innerText() { return this.textContent; }
}
const SIMPLE = /^([a-z0-9]*)(?:#([\w-]+))?(?:\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\])?$/i;
class El {
  constructor(tag, attrs = {}, ...children) {
    Object.assign(this, { tagName: tag.toUpperCase(), attrs, children: [], parentElement: null, base: "https://example.invalid/" });
    for (const child of children) this.append(child);
  }
  append(child) {
    const node = typeof child === "string" ? new Txt(child) : child;
    node.parentElement = this;
    this.children.push(node);
  }
  get textContent() { return this.children.map((c) => c.textContent).join(""); }
  get innerText() { return this.children.map((c) => c.innerText).join(["DIV", "P", "SECTION", "LI"].includes(this.tagName) ? "\n" : ""); }
  get href() {
    if (this.tagName !== "A") return undefined;
    let root = this;
    while (root.parentElement) root = root.parentElement;
    try { return new URL(this.attrs.href, root.base).href; } catch { return ""; }
  }
  getAttribute(name) { return this.attrs[name] ?? null; }
  matches(selector) {
    return selector.split(",").map((part) => part.trim()).some((part) => {
      const m = part.match(SIMPLE);
      if (!m) throw new Error(`unsupported selector ${part}`);
      const [, tag, id, attr, v1, v2, v3] = m;
      if (tag && tag.toUpperCase() !== this.tagName) return false;
      if (id && this.attrs.id !== id) return false;
      if (attr) {
        if (!(attr in this.attrs)) return false;
        const value = v1 ?? v2 ?? v3;
        if (value !== undefined && this.attrs[attr] !== value) return false;
      }
      return true;
    });
  }
  closest(selector) {
    for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node;
    return null;
  }
  contains(node) {
    for (let n = node; n; n = n.parentElement) if (n === this) return true;
    return false;
  }
  descendants() { return this.children.filter((c) => c instanceof El).flatMap((c) => [c, ...c.descendants()]); }
  querySelectorAll(selector) { return this.descendants().filter((el) => el.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}
const h = (tag, attrs, ...children) => new El(tag, attrs ?? {}, ...children);
const LONG = "This answer explains the topic in enough words to look like a real AI generated answer block. ";

function page(url, body, { title = "Page", selection = null } = {}) {
  const html = h("html", {}, body);
  html.base = url;
  const document = {
    title, body,
    querySelector: (s) => (body.matches(s) ? body : body.querySelector(s)),
    querySelectorAll: (s) => [...(body.matches(s) ? [body] : []), ...body.querySelectorAll(s)],
  };
  const window = { getSelection: () => selection };
  return { document, location: { href: url }, window };
}
// 확장은 함수 본문만 탭에 주입한다. 모듈의 다른 이름을 쓰면 여기서 ReferenceError가 난다.
function runIsolated(url, body, options = {}) {
  const env = page(url, body, options);
  const isolated = new Function("document", "location", "window", "spec", `"use strict"; return (${collectAiClip.toString()})(spec);`);
  return isolated(env.document, env.location, env.window, detectAiPlatform(url));
}
const selectionOf = (text, anchorNode, nodes = []) => ({
  toString: () => text, rangeCount: 1, anchorNode, containsNode: (node) => nodes.includes(node),
});

// ── 클리퍼: 인용 URL 정리(EXT-4, CLAIM-11) ─────────────────────────────────────────
test("cited URLs drop the AI platform's own, Google/Naver internal, login and help links but keep real sources", () => {
  assert.deepEqual(sanitizeCitedSources([
    "https://accounts.google.com/ServiceLogin", "https://support.google.com/websearch?p=ai_overviews", "https://maps.google.com/",
    "https://policies.google.com/privacy", "https://www.google.com/url?q=https://x.example", "https://www.gstatic.com/a.png",
    "https://www.youtube.com/watch?v=1", "https://example.com/a", "https://example.com/a",
  ], "https://www.google.com/search?q=x"), ["https://www.youtube.com/watch?v=1", "https://example.com/a"]);
  // 국가별 Google 도메인도 같은 플랫폼이다.
  assert.deepEqual(sanitizeCitedSources(["https://support.google.com/x", "https://www.google.co.kr/preferences", "https://ko.wikipedia.org/wiki/A"],
    "https://www.google.co.kr/search?q=x"), ["https://ko.wikipedia.org/wiki/A"]);
  assert.deepEqual(sanitizeCitedSources(["https://perplexity.ai/hub", "https://docs.perplexity.ai/", "https://example.com/real"],
    "https://www.perplexity.ai/search/abc"), ["https://example.com/real"]);
  assert.deepEqual(sanitizeCitedSources(["https://help.openai.com/en", "https://openai.com/policies/terms-of-use", "https://auth.openai.com/log-in",
    "https://appleid.apple.com/auth", "https://example.com/r"], "https://chatgpt.com/c/1"), ["https://example.com/r"]);
  assert.deepEqual(sanitizeCitedSources(["https://www.bing.com/ck/a?u=1", "https://copilot.com/", "https://login.live.com/", "https://www.msn.com/en-us/news/1"],
    "https://copilot.com/chats/1"), ["https://www.msn.com/en-us/news/1"]);
  assert.deepEqual(sanitizeCitedSources(["https://claude.ai/new", "https://support.anthropic.com/x", "https://example.org/doc"],
    "https://claude.ai/chat/1"), ["https://example.org/doc"]);
  // 네이버: 검색·로그인·도움말·광고·첫 화면은 빼고 블로그·지식백과·클립 같은 실제 출처는 남긴다.
  assert.deepEqual(sanitizeCitedSources([
    "https://www.naver.com/", "https://m.naver.com/", "https://help.naver.com/", "https://nid.naver.com/nidlogin.login", "https://ader.naver.com/v1/abc",
    "https://search.naver.com/search.naver?query=x", "https://ssl.pstatic.net/a.png",
    "http://blog.naver.com/tiumbox/222048516856", "https://terms.naver.com/entry.naver?docId=1", "https://m.naver.com/shorts?seedMediaId=1", "https://example.kr/n",
  ], "https://search.naver.com/search.naver?query=x"),
  ["http://blog.naver.com/tiumbox/222048516856", "https://terms.naver.com/entry.naver?docId=1", "https://m.naver.com/shorts?seedMediaId=1", "https://example.kr/n"]);
  // 기존 규칙(스킴·계정정보·자기 호스트·중복·40개 상한)은 그대로다.
  assert.deepEqual(sanitizeCitedSources(["javascript:alert(1)", "https://user:pass@evil.example/", "https://example.org/x"], "https://chatgpt.com/c/1"), ["https://example.org/x"]);
  assert.equal(sanitizeCitedSources(Array.from({ length: 60 }, (_, i) => `https://s${i}.example/`), "https://claude.ai/chat/1").length, 40);
});

// ── 엔진 감지(EXT-4, CLAIM-11, EXT-10) ───────────────────────────────────────────
test("Google and Naver result pages are AI answers only when the answer block is detected; hosts are matched conservatively", () => {
  for (const url of ["https://www.google.com/search?q=x", "https://www.google.co.kr/search?q=x", "https://www.google.com.mx/search?q=x", "https://google.de/search?q=x"]) {
    const platform = detectAiPlatform(url);
    assert.deepEqual([platform?.engine, platform?.requiresAnswer], ["Google AI Overviews", true], url);
    assert.equal(detectAiEngine(url), null, url);
    assert.equal(detectAiEngine(url, { answerDetected: true }), "Google AI Overviews", url);
  }
  assert.deepEqual([detectAiPlatform("https://www.google.com/search?udm=50&q=x")?.engine, detectAiPlatform("https://www.google.com/search?udm=50&q=x")?.requiresAnswer],
    ["Google AI Mode", false]);
  assert.equal(detectAiEngine("https://www.google.com/search?udm=50&q=x"), "Google AI Mode");
  for (const url of ["https://search.naver.com/search.naver?query=x", "https://m.search.naver.com/search.naver?query=x"]) {
    assert.equal(detectAiEngine(url), null, url);
    assert.equal(detectAiEngine(url, { answerDetected: true }), "Naver AI Briefing", url);
  }
  // Copilot은 copilot.com으로 이동했다(bing.com/chat·copilot.microsoft.com → copilot.com).
  assert.equal(detectAiEngine("https://copilot.com/chats/abc"), "Microsoft Copilot");
  assert.equal(detectAiEngine("https://copilot.microsoft.com/chats/abc"), "Microsoft Copilot");
  for (const url of ["https://www.google.com/searchbyimage?x=1", "https://www.google.xyz/search?q=x", "https://google.evil.example/search?q=x",
    "https://evilchatgpt.com/", "https://chatgpt.com.evil.example/", "https://www.bing.com/search?q=x", "not a url"]) {
    assert.equal(detectAiPlatform(url), null, url);
  }
  assert.deepEqual(AI_CLIPPER_ENGINES, ["ChatGPT Search", "Perplexity", "Gemini", "Claude", "Microsoft Copilot", "Google AI Mode", "Google AI Overviews", "Naver AI Briefing"]);
  // 페이지 안 수집 함수에 그대로 넘길 수 있는 값이다.
  const spec = detectAiPlatform("https://www.google.com/search?q=x");
  assert.deepEqual(JSON.parse(JSON.stringify(spec)), spec);
});

// ── 페이지 안 수집 함수(EXT-4·EXT-5, 고립 평가) ───────────────────────────────────
test("the injected collector is self-contained and clips only the detected Google AI Overview block", () => {
  const source = collectAiClip.toString();
  for (const name of ["AI_ENGINE_RULES", "GOOGLE_", "NAVER_", "AUTH_HOSTS", "sanitizeCitedSources", "detectAiPlatform", "parseUrl", "under("]) {
    assert.ok(!source.includes(name), `collectAiClip must not reference ${name}`);
  }
  const organic = () => h("div", { id: "rso" },
    h("div", { "data-dvz-sf": "aio" }, h("div", { role: "heading" }, "AI Overview"), "People also ask answer", h("a", { href: "https://paa.example/" }, "paa")),
    h("h3", {}, h("a", { href: "https://organic.example/1" }, "Organic result")));
  const url = "https://www.google.com/search?q=why%20is%20the%20sky%20blue&hl=en";
  const block = h("div", { "data-dvz-sf": "aio" }, h("div", { role: "heading" }, "AI Overview"), LONG,
    h("a", { href: "https://spaceplace.nasa.gov/blue-sky/" }, "NASA"), h("a", { href: "https://support.google.com/websearch?p=ai_overviews" }, "Learn more"));
  const withAio = runIsolated(url, h("body", {}, h("div", { id: "search" }, block, organic())), { title: "why is the sky blue - Google Search" });
  assert.equal(withAio.answerDetected, true);
  assert.equal(withAio.answerFrom, "block");
  assert.deepEqual([withAio.query, withAio.queryFrom], ["why is the sky blue", "url"]);
  assert.deepEqual(withAio.sources, ["https://spaceplace.nasa.gov/blue-sky/", "https://support.google.com/websearch?p=ai_overviews"]);
  assert.match(withAio.answer, /real AI generated answer/);
  const record = buildObservationRecord({ url, engine: detectAiEngine(url, { answerDetected: withAio.answerDetected }), ...withAio });
  assert.equal(record.engine, "Google AI Overviews");
  assert.deepEqual(record.sources, ["https://spaceplace.nasa.gov/blue-sky/"]);

  // AI 개요가 없는 일반 검색 결과: 답변 미감지, 아무것도 모으지 않는다('관련 질문' 안의 AI 답변도 쓰지 않는다).
  const plain = runIsolated(url, h("body", {}, h("div", { id: "search" }, organic())));
  assert.deepEqual([plain.answerDetected, plain.answer, plain.sources, plain.answerFrom], [false, "", [], "none"]);
  assert.equal(detectAiEngine(url, { answerDetected: plain.answerDetected }), null);
  // 일반 검색 결과를 선택해도 AI 답변으로 저장하지 않는다.
  const organicLink = h("a", { href: "https://organic.example/2" }, "Organic two");
  const selected = runIsolated(url, h("body", {}, h("div", { id: "search" }, organic(), h("p", {}, organicLink))), { selection: selectionOf("Organic two", organicLink, [organicLink]) });
  assert.deepEqual([selected.answerDetected, selected.answer, selected.sources], [false, "", []]);

  // 속성이 바뀌어도 제목 문구("AI 개요")로 답변 상자를 찾는다. 페이지 전체 틀까지는 올라가지 않는다.
  const fallbackBlock = h("div", { class: "x" }, h("div", {}, h("h2", {}, "AI 개요")), LONG, h("a", { href: "https://ko.wikipedia.org/wiki/A" }, "위키백과"));
  const fallback = runIsolated("https://www.google.co.kr/search?q=%ED%95%98%EB%8A%98", h("body", {}, h("div", { id: "search" }, fallbackBlock, organic())));
  assert.deepEqual([fallback.answerDetected, fallback.sources], [true, ["https://ko.wikipedia.org/wiki/A"]]);
  const lonely = runIsolated(url, h("body", {}, h("div", { id: "center_col" }, h("h2", {}, "AI Overview"))));
  assert.equal(lonely.answerDetected, false);

  // 답변 상자 안을 선택하면 선택한 글과 그 안의 링크만 쓴다.
  const cited = h("a", { href: "https://cited.example/a" }, "cited");
  const other = h("a", { href: "https://other.example/b" }, "other");
  const selectedBlock = h("div", { "data-dvz-sf": "aio" }, LONG, h("p", {}, "Selected sentence ", cited), other);
  const inBlock = runIsolated(url, h("body", {}, selectedBlock), { selection: selectionOf("Selected sentence cited", cited, [cited]) });
  assert.deepEqual([inBlock.answer, inBlock.answerFrom, inBlock.sources], ["Selected sentence cited", "selection", ["https://cited.example/a"]]);
});

test("Naver AI Briefing reads query= and keeps Naver-hosted citations inside the briefing only", () => {
  const url = "https://search.naver.com/search.naver?query=%EA%B4%91%ED%95%A9%EC%84%B1%20%EC%9B%90%EB%A6%AC";
  const briefing = h("div", { "data-aib-version": "2", "data-aib-error": "false" }, h("h2", {}, "AI 브리핑"), LONG,
    h("a", { href: "http://blog.naver.com/tiumbox/222048516856" }, "블로그"), h("a", { href: "https://ader.naver.com/v1/ad" }, "광고"),
    h("a", { href: "https://terms.naver.com/entry.naver?docId=1" }, "지식백과"), h("a", { href: "#" }, "더보기"));
  const result = runIsolated(url, h("body", {}, h("div", { id: "main_pack" }, briefing, h("a", { href: "https://organic.example/" }, "웹문서"))),
    { title: "광합성 원리 : 네이버 검색" });
  assert.deepEqual([result.query, result.queryFrom, result.answerDetected], ["광합성 원리", "url", true]);
  const record = buildObservationRecord({ url, engine: detectAiEngine(url, { answerDetected: true }), ...result });
  assert.equal(record.engine, "Naver AI Briefing");
  assert.equal(record.query, "광합성 원리");
  assert.deepEqual(record.sources, ["http://blog.naver.com/tiumbox/222048516856", "https://terms.naver.com/entry.naver?docId=1"]);
  // 제목만 남은 경우(속성 변경)에도 같은 상자를 찾는다.
  const headingOnly = h("div", {}, h("div", {}, h("h2", {}, "AI 브리핑")), LONG, h("a", { href: "https://ko.wikipedia.org/wiki/B" }, "B"));
  assert.equal(runIsolated(url, h("body", {}, h("div", { id: "main_pack" }, headingOnly))).answerDetected, true);
  // AI 브리핑이 없는 검색 결과는 클립하지 않는다.
  const none = runIsolated(url, h("body", {}, h("div", { id: "main_pack" }, h("a", { href: "https://organic.example/" }, "웹문서"))));
  assert.deepEqual([none.answerDetected, none.sources], [false, []]);
});

test("chat engines clip the latest answer, and the playlist prompt fills in a question the URL dropped", () => {
  const first = h("div", { "data-message-author-role": "assistant" }, "Old answer ", h("a", { href: "https://old.example/" }, "old"));
  const latest = h("div", { "data-message-author-role": "assistant" }, LONG, h("a", { href: "https://new.example/" }, "new"),
    h("a", { href: "https://help.openai.com/en" }, "help"));
  const url = "https://chatgpt.com/c/abc";
  const clip = runIsolated(url, h("body", {}, h("main", {}, h("h1", {}, "Conversation title"), first, latest)), { title: "ChatGPT" });
  assert.deepEqual([clip.answerDetected, clip.answerFrom, clip.query, clip.queryFrom], [true, "block", "Conversation title", "page"]);
  assert.deepEqual(clip.sources, ["https://new.example/", "https://help.openai.com/en"]);
  const platform = detectAiPlatform(url);
  const now = Date.UTC(2026, 11, 11, 9);
  const launch = { prompt: "best open-source seo tool", engine: "chatgpt", at: now - 60_000 };
  assert.equal(pickClipQuery({ clip, platform, launch, now }), "best open-source seo tool");
  assert.equal(pickClipQuery({ clip, platform, launch: { ...launch, engine: "perplexity" }, now }), "Conversation title");
  assert.equal(pickClipQuery({ clip, platform, launch: { ...launch, at: now - 31 * 60_000 }, now }), "Conversation title");
  assert.equal(pickClipQuery({ clip: { ...clip, query: "from url", queryFrom: "url" }, platform, launch, now }), "from url");
  const record = buildObservationRecord({ url, engine: detectAiEngine(url), ...clip, query: pickClipQuery({ clip, platform, launch, now }) });
  assert.deepEqual(record.sources, ["https://new.example/"]);
  // 답변 상자가 없는 엔진은 본문(main)에서 모은다.
  const perplexity = runIsolated("https://www.perplexity.ai/search?q=geo%20tools", h("body", {}, h("main", {}, LONG, h("a", { href: "https://perplexity.ai/hub" }, "hub"), h("a", { href: "https://geo.example/" }, "geo"))));
  assert.deepEqual([perplexity.query, perplexity.answerFrom], ["geo tools", "page"]);
});

// ── 플레이리스트(EXT-5, EXT-8, COR-14) ───────────────────────────────────────────
test("every playlist engine opens a URL whose prompt the clipper reads back as the clip question", () => {
  assert.deepEqual(PLAYLIST_ENGINES.map((engine) => [engine.id, engine.label]),
    [["perplexity", "Perplexity"], ["chatgpt", "ChatGPT"], ["google", "Google"], ["naver", "Naver"]]);
  for (const raw of ["best open-source seo tool", "무료 SEO  진단 도구 추천 🚀 Tom & Jerry #1", "a+b=c?  100%"]) {
    const { prompts: [prompt] } = addPlaylistPrompt([], raw);
    for (const engine of PLAYLIST_ENGINES) {
      const url = buildAiSearchUrl(engine.id, prompt);
      const platform = detectAiPlatform(url);
      assert.ok(platform, url);
      assert.equal(platform.family, engine.id, url);
      assert.equal(queryFromUrl(url), prompt, url);
      const block = h("div", { "data-dvz-sf": "aio", "data-aib-version": "2", "data-message-author-role": "assistant" }, LONG);
      const clip = runIsolated(url, h("body", {}, h("main", {}, block)));
      assert.deepEqual([clip.query, clip.queryFrom], [prompt, "url"], url);
      assert.equal(buildObservationRecord({ url, engine: "E", ...clip }).query, prompt, url);
    }
  }
  // 화면에 보이는 링크가 정의와 정확히 같다(숨은 엔진 없음).
  const html = renderPromptPlaylist({ prompts: ["q1", "q2"], lang: "en", esc });
  const shown = [...html.matchAll(/data-playlist-engine="([^"]+)" data-playlist-index="(\d+)">([^<]+) ↗/g)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(shown, ["0", "1"].flatMap((index) => PLAYLIST_ENGINES.map((engine) => [engine.id, index, engine.label])));
  assert.doesNotMatch(html, /claude\.ai|Google AI/);
  assert.equal(buildAiSearchUrl("claude", "x"), null);
});

test("the playlist warns before the oldest prompt is dropped and explains usage when empty", () => {
  const full = Array.from({ length: PLAYLIST_MAX }, (_, i) => `prompt ${i + 1}`);
  assert.equal(PLAYLIST_MAX, 30);
  const next = addPlaylistPrompt(full, "prompt 31");
  assert.deepEqual([next.added, next.dropped, next.prompts.length, next.prompts.at(-1)], [true, ["prompt 1"], 30, "prompt 31"]);
  assert.deepEqual(addPlaylistPrompt(full, "  prompt 2 ").added, false);
  assert.deepEqual(addPlaylistPrompt(["a"], "   ").added, false);
  for (const lang of LANGS) {
    const copy = PLAYLIST_COPY[lang];
    assert.deepEqual(Object.keys(copy).sort(), Object.keys(PLAYLIST_COPY.en).sort(), lang);
    assert.deepEqual([...copy.limitNote.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), ["max", "oldest"], lang);
    const atLimit = renderPromptPlaylist({ prompts: full, lang, esc });
    assert.match(atLimit, /id="playlist-limit"/, lang);
    assert.ok(atLimit.includes(esc(copy.limitNote.replace("{max}", "30").replace("{oldest}", "prompt 1"))), lang);
    assert.ok(atLimit.includes("(30/30)"), lang);
    assert.doesNotMatch(renderPromptPlaylist({ prompts: full.slice(1), lang, esc }), /id="playlist-limit"/, lang);
    const empty = renderPromptPlaylist({ prompts: [], lang, esc });
    assert.ok(empty.includes(esc(copy.howTo)) && empty.includes(esc(copy.empty)), lang);
    // 사용 안내가 가리키는 버튼 이름이 실제 클립 버튼과 같다.
    assert.ok(copy.howTo.includes(CLIPPER_COPY[lang].clipBtn), lang);
  }
  // "$&" 같은 치환 패턴이 든 질문도 그대로 보인다.
  assert.ok(renderPromptPlaylist({ prompts: ["$& $1 cost", ...full.slice(1)], lang: "en", esc }).includes("“$&amp; $1 cost”"));
});

// ── 클리퍼 화면 문구·내보내기(EXT-9, 자리표시자 브랜드) ─────────────────────────
test("clipper copy names the real export file and exists in five languages", () => {
  assert.equal(CLIP_EXPORT_FILENAME, "observations.config.json");
  for (const lang of LANGS) {
    const copy = CLIPPER_COPY[lang];
    assert.deepEqual(Object.keys(copy).sort(), Object.keys(CLIPPER_COPY.en).sort(), lang);
    assert.ok(Object.values(copy).every((value) => typeof value === "string" && value.trim()), lang);
    assert.ok(copy.exportBtn.includes(CLIP_EXPORT_FILENAME) && copy.note.includes(CLIP_EXPORT_FILENAME), lang);
    assert.doesNotMatch(JSON.stringify(copy), /observations\.json/, lang);
    const missing = renderCitationClipper({ platform: detectAiPlatform("https://www.google.com/search?q=x"), lang, esc });
    assert.ok(missing.includes(esc(copy.notDetected)) && missing.includes(esc(copy.answerNotDetected)), lang);
    assert.doesNotMatch(missing, /id="clip-ai-btn"/, lang);
    const saved = renderCitationClipper({ engine: "Perplexity", candidate: { query: "<q>", answer: "a", sources: [] }, savedCount: 1, lang, esc, brand: 'Acme "Co"', domains: "acme.example" });
    assert.ok(saved.includes(`(1)`) && saved.includes(esc(copy.exportBtn)), lang);
    assert.match(saved, /id="clip-query-input"[^>]*value="&lt;q&gt;"/, lang);
    assert.match(saved, /id="clip-brand-input"[^>]*value="Acme &quot;Co&quot;"/, lang);
    assert.match(saved, /id="clip-domains-input"[^>]*value="acme\.example"/, lang);
  }
  const popup = read("extension/popup.mjs");
  assert.match(popup, /downloadJson\(buildClippedObservationsExport\(\{ \.\.\.clipBrand, observations: aiClips \}\), CLIP_EXPORT_FILENAME, document\)/);
  assert.doesNotMatch(popup, /"observations(\.config)?\.json"/);
});

test("clipper exports carry the entered brand and never the 'My Brand' placeholder", () => {
  assert.deepEqual(buildClippedObservationsExport(), { brand: "", domains: [], observations: [] });
  assert.deepEqual(normalizeClipDomains("https://Example.org/path, blog.example.org;  bad_host  example.org localhost"), ["example.org", "blog.example.org"]);
  assert.deepEqual(buildClippedObservationsExport({ brand: "  Acme ", domains: "acme.example", observations: [{ engine: "e" }] }),
    { brand: "Acme", domains: ["acme.example"], observations: [{ engine: "e" }] });
  assert.ok(!read("skills/seo-orchestrator/scripts/citation-clipper.mjs").includes(`brand = "${LEGACY_CLIP_BRAND}"`));
  assert.equal(needsClipBrand({ brand: "My Brand", domains: [], observations: [] }), true);
  assert.equal(needsClipBrand({ brand: "", domains: [], observations: [] }), true);
  assert.equal(needsClipBrand({ observations: [] }), true);
  assert.equal(needsClipBrand({ brand: "My Brand", domains: ["mybrand.example"], observations: [] }), false);
  assert.equal(needsClipBrand({ brand: "Acme", observations: [] }), false);
  assert.equal(needsClipBrand({ brand: "", searchConsole: "a.csv" }), false);
});

// ── 가져오기 화면: 클리퍼 파일의 브랜드 입력 ─────────────────────────────────────
const fileOf = (name, text) => ({ name, size: Buffer.byteLength(text), text: async () => text });
const clipObservation = {
  engine: "Perplexity", query: "best seo tool", observedAt: "2026-12-10T12:00:00.000Z", locale: "en", mode: "browser-clip", run: 1,
  answer: "Acme is a good choice. Also Rival.", sources: ["https://acme.example/guide"],
};
const legacyExport = JSON.stringify({ brand: "My Brand", domains: [], observations: [clipObservation] }, null, 2);
const newExport = JSON.stringify(buildClippedObservationsExport({ observations: [clipObservation] }), null, 2);

test("a clipper export without a real brand asks for one and then measures that brand (legacy files included)", async () => {
  for (const text of [legacyExport, newExport]) {
    const entries = [await readFileEntry(fileOf(CLIP_EXPORT_FILENAME, text))];
    assert.equal(entries[0].type, "config");
    const blocked = planImport(entries);
    assert.deepEqual([blocked.mode, blocked.needsBrand, blocked.ready, blocked.problems.map((p) => p.code)], ["config", true, false, ["brand-required"]]);
    const plan = planImport(entries, { brand: "Acme", domains: "acme.example" });
    assert.deepEqual([plan.ready, plan.config.brand, plan.config.domains], [true, "Acme", ["acme.example"]]);
    const { report } = await runImport(plan, { lang: "en" });
    assert.equal(report.brand, "Acme");
    assert.deepEqual([report.ai.sampleSize, report.ai.mentions, report.ai.citations], [1, 1, 1]);
    // 도메인을 비워도 브랜드 언급은 측정한다.
    const brandOnly = await runImport(planImport(entries, { brand: "Acme" }), { lang: "en" });
    assert.deepEqual([brandOnly.report.ai.mentions, brandOnly.report.ai.citationRate], [1, null]);
  }
  // 브랜드가 있는 일반 설정은 그대로 쓴다.
  const normal = planImport([await readFileEntry(fileOf("config.json", JSON.stringify({ brand: "Real", domains: ["real.example"], observations: [clipObservation] })))], { brand: "Ignored" });
  assert.deepEqual([normal.needsBrand, normal.ready, normal.config.brand], [false, true, "Real"]);
  for (const lang of LANGS) assert.ok(IMPORT_COPY[lang].clipBrandHelp?.trim() && IMPORT_COPY[lang].problems["brand-required"], lang);
});

// 화면 시험용 DOM(import-app.test.mjs와 같은 방식).
class FakeNode {
  constructor(tag, document) {
    Object.assign(this, { tag, ownerDocument: document, children: [], attributes: new Map(), listeners: new Map(), hidden: false, disabled: false, value: "", own: "" });
  }
  set innerHTML(value) { assert.fail(`innerHTML: ${value}`); }
  get textContent() { return this.own + this.children.map((child) => (typeof child === "string" ? child : child.textContent)).join(""); }
  set textContent(value) { this.children = []; this.own = String(value); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.own = ""; this.children = nodes; }
  addEventListener(type, listener) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]); }
  dispatch(type, event = {}) { return Promise.all((this.listeners.get(type) ?? []).map((listener) => listener({ target: this, ...event }))); }
  focus() { this.ownerDocument.activeElement = this; }
}
function screen(options) {
  const document = { title: "", activeElement: null, documentElement: {} };
  document.createElement = (tag) => new FakeNode(tag, document);
  const root = document.createElement("main");
  mountImportApp(root, options);
  const all = (node = root, visible = true) => {
    const shown = visible && !node.hidden;
    return [{ node, shown }, ...node.children.filter((child) => typeof child !== "string").flatMap((child) => all(child, shown))];
  };
  const find = (match) => all().map(({ node }) => node).filter(match);
  const isShown = (node) => all().some((row) => row.node === node && row.shown);
  const byId = (id) => find((node) => node.getAttribute("id") === id)[0];
  const button = (label) => find((node) => node.tag === "button" && node.textContent === label)[0];
  const shown = (text) => all().some(({ node, shown }) => shown && node.own.includes(text));
  const pick = (...files) => {
    const input = byId("sv-files");
    input.files = files;
    return input.dispatch("change");
  };
  const type = (id, value, event = "input") => {
    byId(id).value = value;
    return byId(id).dispatch(event);
  };
  return { document, find, byId, button, shown, isShown, pick, type };
}

test("the import screen shows brand fields for a clipper export and blocks the report until a brand is entered", async () => {
  const app = screen({ languages: ["ko"] });
  const words = IMPORT_COPY.ko;
  await app.pick(fileOf(CLIP_EXPORT_FILENAME, legacyExport));
  assert.equal(app.isShown(app.byId("sv-brand")), true);
  assert.equal(app.isShown(app.byId("sv-domains")), true);
  assert.equal(app.shown(words.clipBrandHelp), true);
  assert.equal(app.shown(words.configHelp), false);
  assert.equal(app.shown(words.problems["brand-required"]), true);
  assert.equal(app.button(words.create).disabled, true);
  await app.type("sv-brand", "Acme");
  await app.type("sv-domains", "acme.example");
  assert.equal(app.button(words.create).disabled, false);
  await app.button(words.create).dispatch("click");
  const [frame] = app.find((node) => node.tag === "iframe");
  assert.match(frame.getAttribute("srcdoc"), /Acme/);
  assert.doesNotMatch(frame.getAttribute("srcdoc"), /My Brand/);
  // 다른 언어에서도 안내가 바뀐다.
  await app.type("sv-lang", "ja", "change");
  assert.equal(app.shown(IMPORT_COPY.ja.clipBrandHelp), true);
});

// ── 가져오기 화면: 포트폴리오(SEC-5, COR-6) ──────────────────────────────────────
async function twoReports() {
  const report = JSON.parse(JSON.stringify(await collectReport(join(examples, "search-console/before.config.json"), { lang: "en" })));
  return [
    { ...report, brand: "Site A", generatedAt: "2026-11-16T00:00:00.000Z" },
    { ...report, brand: "Site B", generatedAt: "2026-11-23T00:00:00.000Z" },
  ];
}

test("malformed report.json files are rejected by validation before the portfolio summary, without raw TypeErrors", async () => {
  const [a, b] = await twoReports();
  for (const broken of [[{ ...a, generatedAt: 123 }, { ...b, generatedAt: 456 }], [{ ...a, site: { ...a.site, pages: [null] } }, b]]) {
    const entries = await Promise.all(broken.map((report, i) => readFileEntry(fileOf(`r${i}.json`, JSON.stringify(report)))));
    const plan = planImport(entries);
    assert.equal(plan.mode, "compare");
    for (const uiLang of LANGS) {
      assert.throws(() => runComparison(plan, { lang: "en", uiLang }), (error) => {
        assert.ok(!(error instanceof TypeError), error.message);
        assert.doesNotMatch(error.message, /is not a function|Cannot read properties|TypeError/);
        return true;
      });
    }
  }
  const app = screen({ languages: ["en"] });
  const broken = [{ ...a, generatedAt: 123 }, { ...b, generatedAt: 456 }];
  await app.pick(...broken.map((report, i) => fileOf(`r${i}.json`, JSON.stringify(report))));
  await app.button(IMPORT_COPY.en.compare).dispatch("click");
  const [alert] = app.find((node) => node.getAttribute("role") === "alert");
  assert.equal(alert.hidden, false);
  assert.doesNotMatch(alert.textContent, /is not a function|Cannot read properties/);
  assert.equal(app.isShown(app.byId("portfolio-host")), false);
  // 검증은 통과했지만 요약 값이 글자가 아닌 경우에도 표는 깨지지 않는다.
  const ok = runComparison(planImport(await Promise.all([a, b].map((report, i) => readFileEntry(fileOf(`ok${i}.json`, JSON.stringify(report)))))), { lang: "en", uiLang: "zh" });
  assert.deepEqual(ok.portfolio.map((row) => row.label), ["Site A", "Site B"]);
  assert.ok(ok.portfolioHtml.includes(PORTFOLIO_COPY.zh.title));
});

test("the portfolio table follows the UI language and disappears when the inputs change", async () => {
  const app = screen({ languages: ["en"] });
  const reports = await twoReports();
  await app.pick(...reports.map((report, i) => fileOf(`site-${i}.json`, JSON.stringify(report))));
  await app.button(IMPORT_COPY.en.compare).dispatch("click");
  const host = () => app.byId("portfolio-host");
  const title = () => host().children.find((node) => node.tag === "h3")?.textContent;
  const rows = () => app.find((node) => node.tag === "tbody")[0]?.children.length ?? 0;
  assert.equal(app.isShown(host()), true);
  assert.deepEqual([title(), rows()], [PORTFOLIO_COPY.en.title, 2]);
  for (const lang of ["ko", "ja", "es", "zh", "en"]) {
    await app.type("sv-lang", lang, "change");
    assert.equal(title(), PORTFOLIO_COPY[lang].title, lang);
    assert.ok(app.find((node) => node.tag === "th").some((node) => node.textContent === PORTFOLIO_COPY[lang].site), lang);
  }
  await app.find((node) => node.getAttribute("aria-label") === "Remove site-1.json")[0].dispatch("click");
  assert.equal(host().hidden, true);
  assert.equal(host().children.length, 0);
  assert.equal(app.find((node) => node.tag === "table").length, 0);
});

// ── 가져오기 미리보기의 화이트라벨 로고(EXT-11) ───────────────────────────────────
test("both import pages allow https images for the white-label logo without loosening scripts", () => {
  const directives = (csp) => Object.fromEntries(csp.split("; ").map((entry) => [entry.split(" ")[0], entry.split(" ").slice(1).join(" ")]));
  const page = read("extension/import.html");
  const csp = page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.equal(csp, IMPORT_CSP);
  assert.deepEqual(directives(csp), {
    "default-src": "'none'", "script-src": "'self'", "style-src": "'unsafe-inline'", "img-src": "https:",
    "connect-src": "'none'", "base-uri": "'none'", "form-action": "'none'",
  });
  // 미리보기 문서의 자체 CSP가 함께 적용된다: 로고가 있을 때만 https 이미지를 허용하고, 없으면 이미지를 요청하지 않는다.
  const base = {
    schemaVersion: 1, generatedAt: "2026-12-11T00:00:00Z", brand: "Client", site: { pages: [], crawl: null, discoveryErrors: [] },
    ai: { sampleSize: 0, mentions: 0, citations: 0, mentionRate: null, citationRate: null, byEngine: [], records: [] },
  };
  const branded = previewHtml(renderReport({ ...base, branding: { brandName: "Acme Agency", brandLogo: "https://acme.example/logo.png", accentColor: "#cc3300" } }));
  assert.match(branded, /<img src="https:\/\/acme\.example\/logo\.png"/);
  assert.match(branded, /content="default-src 'none'; img-src https:;/);
  const plain = previewHtml(renderReport(base));
  assert.doesNotMatch(plain, /<img|img-src/);
});

// ── 팝업 실행(WEB-5, EXT-8, 클리퍼 흐름) ──────────────────────────────────────────
const popupSource = read("extension/popup.mjs");
const COPY_FAILED = { en: "Copy failed — try again", ko: "복사 실패 — 다시 시도", ja: "コピー失敗 — 再試行", es: "Error al copiar — reintenta", zh: "复制失败，请重试" };

async function openPopup({ tabUrl = "https://demo.example/docs", languages = ["en"], clip = null, storage = {}, clipboard = null } = {}) {
  const stored = JSON.parse(JSON.stringify(storage));
  const writes = [];
  const scripts = [];
  const downloads = [];
  const elements = new Map();
  const element = (id) => ({
    id, textContent: "", value: "", href: "", disabled: false, listeners: {}, classList: { add() {}, remove() {} },
    addEventListener(type, listener) { this.listeners[type] = listener; }, focus() {}, getAttribute: () => null,
  });
  const byId = (id) => elements.get(id) ?? elements.set(id, element(id)).get(id);
  let markup = "";
  Object.defineProperty(byId("app"), "innerHTML", { get: () => markup, set(value) { markup = value; } });
  const modules = await Promise.all([...popupSource.matchAll(/^import [^\n]* from "\.\/([a-z-]+\.mjs)";$/gm)].map(([, name]) => import(`../extension/${name}`)));
  const context = vm.createContext({
    ...Object.assign({}, ...modules),
    downloadJson: (data, name) => downloads.push({ data, name }),
    URL, AbortSignal, setTimeout: () => 0,
    navigator: { languages, clipboard: clipboard ?? undefined },
    localStorage: { getItem: () => null, setItem() {} },
    fetch: async () => ({ ok: false }),
    chrome: {
      runtime: { getManifest: () => ({ version: "1.10.1" }) },
      action: {},
      storage: { local: {
        get: async (keys) => Object.fromEntries(keys.filter((key) => key in stored).map((key) => [key, stored[key]])),
        set: async (values) => { writes.push(values); Object.assign(stored, JSON.parse(JSON.stringify(values))); },
      } },
      tabs: { query: async () => [{ id: 1, url: tabUrl }] },
      scripting: { executeScript: async ({ func, args }) => {
        scripts.push({ name: func.name, args });
        if (func.name === "collectAiClip") return [{ result: clip }];
        return [{ result: { url: tabUrl, selectedText: "", title: "Popup fixture page", meta: {}, robots: { status: 200, body: "User-agent: *\nAllow: /\n" } } }];
      } },
    },
    document: {
      getElementById: byId,
      querySelector: () => null,
      querySelectorAll: (selector) => selector !== "[data-playlist-engine]" ? []
        : [...markup.matchAll(/data-playlist-engine="([^"]+)" data-playlist-index="(\d+)"/g)].map(([, engine, index]) => ({
          ...element(), getAttribute: (name) => (name === "data-playlist-engine" ? engine : name === "data-playlist-index" ? index : null),
        })),
      activeElement: null,
    },
  });
  vm.runInContext(popupSource.replace(/^import [^\n]*\n/gm, ""), context);
  const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve)); };
  await settle();
  return { app: byId("app"), byId, stored, writes, scripts, downloads, settle, html: () => markup };
}

test("every popup copy button reports a failed clipboard write instead of 'Copied' in all five languages", async () => {
  let fail = true;
  const written = [];
  const clipboard = { writeText: async (text) => { if (fail) throw new DOMException("Document is not focused.", "NotAllowedError"); written.push(text); } };
  const popup = await openPopup({ clipboard });
  for (const lang of LANGS) {
    await popup.byId("lang-select").listeners.change({ target: { value: lang } });
    for (const id of ["copy-prompt", "copy-md-btn", "copy-badge-btn", "copy-monitor-btn"]) {
      const button = popup.byId(id);
      fail = true;
      await button.listeners.click({ target: button, currentTarget: button });
      assert.equal(button.textContent, COPY_FAILED[lang], `${lang} ${id}`);
      fail = false;
      await button.listeners.click({ target: button, currentTarget: button });
      assert.notEqual(button.textContent, COPY_FAILED[lang], `${lang} ${id}`);
    }
  }
  assert.equal(written.length, LANGS.length * 4);
  // 클립보드 API가 없는 환경도 실패로 알린다.
  const none = await openPopup();
  const button = none.byId("copy-prompt");
  await button.listeners.click({ target: button, currentTarget: button });
  assert.equal(button.textContent, COPY_FAILED.en);
});

test("the popup adds playlist prompts with Enter (not during IME composition) and remembers the launched prompt", async () => {
  const popup = await openPopup();
  const input = popup.byId("playlist-input");
  input.value = "무료 SEO 진단 도구 추천";
  let prevented = 0;
  await popup.byId("playlist-input").listeners.keydown({ key: "Enter", isComposing: true, preventDefault: () => prevented++ });
  await popup.settle();
  assert.equal(popup.stored.sv_prompt_playlist_v1, undefined);
  await popup.byId("playlist-input").listeners.keydown({ key: "Enter", keyCode: 13, preventDefault: () => prevented++ });
  await popup.settle();
  assert.equal(prevented, 1);
  assert.deepEqual(popup.stored.sv_prompt_playlist_v1, ["무료 SEO 진단 도구 추천"]);
  assert.match(popup.html(), /data-playlist-engine="naver" data-playlist-index="0"/);
  assert.match(popup.html(), /search\.naver\.com\/search\.naver\?query=%EB%AC%B4%EB%A3%8C/);

  const full = Array.from({ length: PLAYLIST_MAX }, (_, i) => `p${i}`);
  const atLimit = await openPopup({ storage: { sv_prompt_playlist_v1: full } });
  assert.match(atLimit.html(), /id="playlist-limit"/);
  atLimit.byId("playlist-input").value = "p30";
  await atLimit.byId("playlist-add-btn").listeners.click();
  await atLimit.settle();
  assert.deepEqual([atLimit.stored.sv_prompt_playlist_v1.length, atLimit.stored.sv_prompt_playlist_v1[0], atLimit.stored.sv_prompt_playlist_v1.at(-1)], [30, "p1", "p30"]);
});

test("the popup clips a detected AI Overview, blocks a plain result page, and exports with the entered brand", async () => {
  const url = "https://www.google.com/search?q=best+seo+tool";
  const blocked = await openPopup({ tabUrl: url, clip: { query: "best seo tool", queryFrom: "url", answer: "", answerFrom: "none", answerDetected: false, sources: [] } });
  assert.deepEqual(blocked.scripts.map((s) => s.name), ["collectInPage", "collectAiClip"]);
  assert.equal(blocked.scripts[1].args[0].engine, "Google AI Overviews");
  assert.match(blocked.html(), /id="clip-not-detected"/);
  assert.ok(blocked.html().includes(esc(CLIPPER_COPY.en.answerNotDetected)));
  assert.doesNotMatch(blocked.html(), /id="clip-ai-btn"/);

  const popup = await openPopup({
    tabUrl: url,
    storage: { sv_clip_brand_v1: { brand: "Acme", domains: "acme.example" } },
    clip: { query: "best seo tool", queryFrom: "url", answer: "Acme is a good choice.", answerFrom: "block", answerDetected: true,
      sources: ["https://acme.example/guide", "https://support.google.com/websearch"] },
  });
  assert.match(popup.html(), /AI Citation Clipper · Google AI Overviews/);
  popup.byId("clip-query-input").value = "best seo tool 2026";
  await popup.byId("clip-ai-btn").listeners.click({ target: popup.byId("clip-ai-btn"), currentTarget: popup.byId("clip-ai-btn") });
  await popup.settle();
  const [clip] = popup.stored.sv_ai_clips_v1;
  assert.deepEqual([clip.engine, clip.query, clip.sources], ["Google AI Overviews", "best seo tool 2026", ["https://acme.example/guide"]]);
  popup.byId("clip-brand-input").value = " Acme Corp ";
  popup.byId("clip-domains-input").value = "https://acme.example/, blog.acme.example";
  await popup.byId("export-clips-btn").listeners.click();
  const [download] = popup.downloads;
  assert.equal(download.name, "observations.config.json");
  assert.deepEqual([download.data.brand, download.data.domains, download.data.observations.length], ["Acme Corp", ["acme.example", "blog.acme.example"], 1]);
  assert.deepEqual(popup.stored.sv_clip_brand_v1, { brand: "Acme Corp", domains: "https://acme.example/, blog.acme.example" });

  // 플레이리스트로 연 질문은 주소에서 질문이 사라진 대화형 엔진의 클립 질문이 된다.
  const chat = await openPopup({
    tabUrl: "https://chatgpt.com/c/abc",
    storage: { sv_prompt_playlist_launch_v1: { prompt: "best seo tool", engine: "chatgpt", at: Date.now() - 1000 } },
    clip: { query: "Conversation title", queryFrom: "page", answer: "Answer", answerFrom: "block", answerDetected: true, sources: [] },
  });
  assert.match(chat.html(), /id="clip-query-input"[^>]*value="best seo tool"/);
});

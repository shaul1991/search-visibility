// v1.10.1: AI 인용 클리퍼·프롬프트 플레이리스트·가져오기 화면의 회귀 시험.
// 감사 발견 EXT-4·CLAIM-11·EXT-5·EXT-8·EXT-9·EXT-10·EXT-11·WEB-5(확장)·SEC-5·COR-6·COR-14, 클리퍼 자리표시자 브랜드, 리뷰 지적 RV-C-1~8.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import {
  addPlaylistPrompt, AI_CLIPPER_ENGINES, buildAiSearchUrl, buildClippedObservationsExport, buildObservationRecord, CLIP_EXPORT_FILENAME,
  CLIPPER_COPY, collectAiClip, detectAiEngine, detectAiPlatform, forgetPlaylistLaunch, isClipperExport, LEGACY_CLIP_BRAND, needsClipBrand, normalizeClipDomains, pickClipQuery,
  PLAYLIST_COPY, PLAYLIST_ENGINES, PLAYLIST_MAX, queryFromUrl, readPlaylistLaunches, rememberPlaylistLaunch, renderCitationClipper, renderPromptPlaylist, sanitizeCitedSources,
} from "../skills/seo-orchestrator/scripts/citation-clipper.mjs";
import { IMPORT_COPY, mountImportApp, planImport, previewHtml, readFileEntry, remoteImageHosts, runComparison, runImport } from "../extension/import-app.mjs";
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

test("chat engines clip the latest answer, and a playlist prompt fills in the question only when the page shows it", () => {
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
  // 페이지에 그 질문이 보이지 않으면(대화 제목만 있으면) 플레이리스트 질문을 쓰지 않는다.
  assert.deepEqual(pickClipQuery({ clip, platform, launches: [launch], now }), { query: "Conversation title", from: "page", launch: null });
  // 사용자 메시지에 그 질문이 있으면 쓴다.
  const asked = runIsolated(url, h("body", {}, h("main", {}, h("h1", {}, "Conversation title"),
    h("div", { "data-message-author-role": "user" }, "best open-source  SEO tool"), latest)), { title: "ChatGPT" });
  assert.deepEqual([asked.query, asked.queryFrom, asked.hints.question], ["best open-source SEO tool", "question", "best open-source SEO tool"]);
  assert.deepEqual(pickClipQuery({ clip: asked, platform, launches: [launch], now }), { query: "best open-source seo tool", from: "playlist", launch });
  assert.equal(pickClipQuery({ clip: asked, platform, launches: [{ ...launch, engine: "perplexity" }], now }).from, "question");
  assert.equal(pickClipQuery({ clip: asked, platform, launches: [{ ...launch, at: now - 31 * 60_000 }], now }).from, "question");
  assert.deepEqual(pickClipQuery({ clip: { ...asked, query: "from url", queryFrom: "url" }, platform, launches: [launch], now }), { query: "from url", from: "url", launch: null });
  const record = buildObservationRecord({ url, engine: detectAiEngine(url), ...clip, query: pickClipQuery({ clip: asked, platform, launches: [launch], now }).query });
  assert.deepEqual(record.sources, ["https://new.example/"]);
  // 답변 상자가 없는 엔진은 대화·검색 경로에서 본문(main)을 쓴다.
  const perplexity = runIsolated("https://www.perplexity.ai/search?q=geo%20tools", h("body", {}, h("main", {}, LONG, h("a", { href: "https://perplexity.ai/hub" }, "hub"), h("a", { href: "https://geo.example/" }, "geo"))));
  assert.deepEqual([perplexity.query, perplexity.answerFrom], ["geo tools", "page"]);
});

test("current ChatGPT markup (2026-12-11 share page): answer box, user message and screen-reader labels", () => {
  // 실측 구조: 턴마다 h4[data-conversation-role] 낭독용 제목 + 사용자 메시지(data-user-message-bubble) / 답변 상자(data-chatgpt-assistant-response).
  const turn = (question, answer, ...links) => h("div", { "data-turn-key": "k" },
    h("div", {}, h("h4", { "data-conversation-role": "user" }, "내가 한 말:"), h("div", { "data-accepted-prompt-id": "p" }, h("div", { "data-user-message-bubble": "true" }, question))),
    h("div", { "data-chatgpt-assistant-response": "", "data-final-response": "" }, h("h4", { "data-conversation-role": "assistant" }, "ChatGPT 답변:"), answer, ...links));
  const url = "https://chatgpt.com/share/6a8c38a9-1e84-83eb-92a5-06bdfaa12f0c";
  const body = h("body", {}, h("nav", {}, h("a", { href: "https://chatgpt.com/c/older" }, "Recents")),
    h("main", {}, turn("How strong is my website?", "First answer", h("a", { href: "https://first.example/" }, "first")),
      turn("logixagency.net", LONG, h("a", { href: "https://logixagency.net/" }, "site"), h("a", { href: "https://openai.com/policies/terms-of-use" }, "terms"))));
  const clip = runIsolated(url, body, { title: "تقييم قوة الموقع" });
  assert.deepEqual([clip.answerDetected, clip.answerFrom, clip.query, clip.queryFrom], [true, "block", "logixagency.net", "question"]);
  assert.ok(clip.answer.startsWith("This answer explains"), clip.answer);
  assert.deepEqual(sanitizeCitedSources(clip.sources, url), ["https://logixagency.net/"]);
});

// ── 플레이리스트 실행 기록과 클립 질문(RV-C-1) ───────────────────────────────────
test("parallel playlist tabs and follow-up questions keep their own question", () => {
  const now = Date.UTC(2026, 11, 11, 9);
  const p1 = "Best open-source SEO audit tool";
  const p2 = "Cheapest rank tracker for agencies";
  // P1, P2를 차례로 ChatGPT로 열었다(목록에는 둘 다 남는다).
  let launches = rememberPlaylistLaunch([], { prompt: p1, engine: "chatgpt", at: now - 3 * 60_000 });
  launches = rememberPlaylistLaunch(launches, { prompt: p2, engine: "chatgpt", at: now - 2 * 60_000 });
  launches = rememberPlaylistLaunch(launches, { prompt: p1, engine: "perplexity", at: now - 60_000 });
  assert.deepEqual(launches.map((item) => [item.engine, item.prompt]), [["chatgpt", p1], ["chatgpt", p2], ["perplexity", p1]]);
  // 같은 엔진·같은 질문을 다시 열면 최신 시각 하나만 남는다.
  assert.equal(rememberPlaylistLaunch(launches, { prompt: p1, engine: "chatgpt", at: now }).filter((item) => item.prompt === p1 && item.engine === "chatgpt").length, 1);

  const chatUrl = "https://chatgpt.com/c/p1-conversation";
  const chat = detectAiPlatform(chatUrl);
  const answer = h("div", { "data-message-author-role": "assistant" }, LONG);
  const p1Tab = runIsolated(chatUrl, h("body", {}, h("main", {}, h("div", { "data-message-author-role": "user" }, p1), answer)), { title: "SEO audit tools" });
  assert.deepEqual(pickClipQuery({ clip: p1Tab, platform: chat, launches, now }).query, p1);
  const p2Tab = runIsolated("https://chatgpt.com/c/p2", h("body", {}, h("main", {}, h("div", { "data-message-author-role": "user" }, p2), answer)));
  assert.deepEqual(pickClipQuery({ clip: p2Tab, platform: chat, launches, now }).query, p2);
  // 같은 대화의 후속 질문은 마지막 사용자 메시지와 맞지 않으므로 플레이리스트 질문을 물려받지 않는다.
  const followUp = runIsolated(chatUrl, h("body", {}, h("main", {},
    h("div", { "data-message-author-role": "user" }, p1), h("div", { "data-message-author-role": "assistant" }, "first"),
    h("div", { "data-message-author-role": "user" }, "Which one is cheapest?"), answer)));
  assert.deepEqual(pickClipQuery({ clip: followUp, platform: chat, launches, now }), { query: "Which one is cheapest?", from: "question", launch: null });

  // 사용자 메시지를 읽지 못하는 엔진은 h1·문서 제목과 맞춘다. 제목이 말줄임표로 잘려도 앞부분이 같으면 쓴다.
  const pplxUrl = "https://www.perplexity.ai/search/best-open-source-seo-audit-tool-abc123";
  const pplx = detectAiPlatform(pplxUrl);
  const pplxLaunches = [{ prompt: p1, engine: "perplexity", at: now - 120_000 }, { prompt: p2, engine: "perplexity", at: now - 60_000 }];
  const byH1 = runIsolated(pplxUrl, h("body", {}, h("main", {}, h("h1", {}, p1), LONG)), { title: "Perplexity" });
  assert.deepEqual(pickClipQuery({ clip: byH1, platform: pplx, launches: pplxLaunches, now }), { query: p1, from: "playlist", launch: pplxLaunches[0] });
  const byTitle = runIsolated(pplxUrl, h("body", {}, h("main", {}, LONG)), { title: "Best open-source SEO audi…" });
  assert.equal(pickClipQuery({ clip: byTitle, platform: pplx, launches: pplxLaunches, now }).query, p1);
  const unrelated = runIsolated(pplxUrl, h("body", {}, h("main", {}, h("h1", {}, "What is GEO?"), LONG)));
  assert.deepEqual(pickClipQuery({ clip: unrelated, platform: pplx, launches: pplxLaunches, now }), { query: "What is GEO?", from: "page", launch: null });
  // 한 질문이 다른 질문을 포함하면 더 구체적인(긴) 질문을 고른다.
  const nested = [{ prompt: "seo tool", engine: "perplexity", at: now - 1000 }, { prompt: "best seo tool for agencies", engine: "perplexity", at: now - 5000 }];
  const nestedClip = runIsolated(pplxUrl, h("body", {}, h("main", {}, h("h1", {}, "Best SEO tool for agencies in 2026"), LONG)));
  assert.equal(pickClipQuery({ clip: nestedClip, platform: pplx, launches: nested, now }).query, "best seo tool for agencies");

  // 클립에 쓴 기록은 지운다. 오래된 기록과 형식이 틀린 값은 읽을 때 버린다(하나만 저장한 옛 형식은 받는다).
  assert.deepEqual(forgetPlaylistLaunch(launches, { prompt: p1, engine: "chatgpt" }).map((item) => [item.engine, item.prompt]), [["chatgpt", p2], ["perplexity", p1]]);
  assert.deepEqual(readPlaylistLaunches([{ prompt: p1, engine: "chatgpt", at: now - 31 * 60_000 }, null, { prompt: "", engine: "x", at: now }, { prompt: p2, engine: "chatgpt", at: now }], { now }),
    [{ prompt: p2, engine: "chatgpt", at: now }]);
  assert.deepEqual(readPlaylistLaunches({ prompt: ` ${p1} `, engine: "chatgpt", at: now }, { now }), [{ prompt: p1, engine: "chatgpt", at: now }]);
  assert.equal(readPlaylistLaunches(Array.from({ length: 30 }, (_, i) => ({ prompt: `p${i}`, engine: "chatgpt", at: now })), { now }).length, 20);
});

// ── 대화형 엔진의 첫 화면과 본문 대체 수집(RV-C-2) ──────────────────────────────
test("chat engine home screens are not answers, and conversation pages drop menu, footer and app links", () => {
  const footer = () => h("footer", {}, h("a", { href: "https://www.ftc.go.kr/selectBizOvrCommPop.do?wrkr_no=1" }, "사업자 정보"));
  const appLinks = () => h("div", {}, LONG, h("a", { href: "https://m365.cloud.microsoft/chat" }, "M365"), h("a", { href: "https://go.microsoft.com/fwlink/?LinkId=2370902" }, "fwlink"),
    h("a", { href: "https://apps.apple.com/app/microsoft-365-copilot/id541164041" }, "iOS"), h("a", { href: "https://play.google.com/store/apps/details?id=com.microsoft.office.officehubrow" }, "Android"));
  for (const url of ["https://copilot.com/ko-kr/", "https://copilot.microsoft.com/", "https://chatgpt.com/", "https://www.perplexity.ai/", "https://gemini.google.com/app", "https://claude.ai/new"]) {
    const platform = detectAiPlatform(url);
    assert.equal(platform.pageFallback, false, url);
    const home = runIsolated(url, h("body", {}, h("main", {}, h("h1", {}, "What can I help with?"), appLinks()), footer()));
    assert.deepEqual([home.answerDetected, home.answer, home.sources, home.answerFrom], [false, "", [], "none"], url);
    assert.equal(detectAiEngine(url, { answerDetected: home.answerDetected }), null, url);
    const card = renderCitationClipper({ platform, engine: null, lang: "en", esc });
    assert.ok(card.includes(esc(CLIPPER_COPY.en.chatNotDetected)) && card.includes('id="clip-not-detected"'), url);
    assert.doesNotMatch(card, /id="clip-ai-btn"/, url);
    // 첫 화면이라도 사용자가 답변 글을 선택하면 그 글과 선택 안의 링크만 쓴다.
    const cited = h("a", { href: "https://cited.example/a" }, "source");
    const picked = runIsolated(url, h("body", {}, h("main", {}, h("p", {}, "Selected answer ", cited), appLinks()), footer()), { selection: selectionOf("Selected answer source", cited, [cited]) });
    assert.deepEqual([picked.answerDetected, picked.answerFrom, picked.sources], [true, "selection", ["https://cited.example/a"]], url);
  }
  // 대화·검색 경로는 본문을 답변으로 쓰되 메뉴·머리글·바닥글 안의 링크와 앱·플랫폼 링크는 뺀다.
  for (const url of ["https://copilot.com/chats/abc", "https://copilot.com/ko-kr/chats/abc", "https://www.perplexity.ai/search/geo-abc", "https://gemini.google.com/app/123abc",
    "https://gemini.google.com/u/1/app/123abc", "https://claude.ai/chat/0f1e", "https://chatgpt.com/g/g-1/c/abc", "https://chatgpt.com/share/abc"]) {
    assert.equal(detectAiPlatform(url).pageFallback, true, url);
  }
  const url = "https://copilot.com/chats/abc";
  const body = h("body", {}, h("nav", {}, h("a", { href: "https://nav.example/menu" }, "menu")),
    h("main", {}, h("header", {}, h("a", { href: "https://header.example/" }, "head")), appLinks(), h("a", { href: "https://learn.microsoft.com/en-us/copilot/overview" }, "Learn"),
      h("a", { href: "https://source.example/report" }, "source"), h("div", { role: "contentinfo" }, h("a", { href: "https://legal.example/" }, "legal"))), footer());
  const clip = runIsolated(url, body);
  assert.deepEqual([clip.answerDetected, clip.answerFrom], [true, "page"]);
  assert.ok(!clip.sources.some((href) => /nav\.example|header\.example|legal\.example|ftc\.go\.kr/.test(href)), clip.sources.join());
  assert.deepEqual(sanitizeCitedSources(clip.sources, url), ["https://learn.microsoft.com/en-us/copilot/overview", "https://source.example/report"]);
  // ChatGPT 첫 화면(/)에서도 답변 메시지가 보이면(임시 채팅 등) 그 메시지를 쓴다.
  const temporary = runIsolated("https://chatgpt.com/?temporary-chat=true", h("body", {}, h("main", {}, h("div", { "data-message-author-role": "assistant" }, LONG)), footer()));
  assert.deepEqual([temporary.answerDetected, temporary.answerFrom], [true, "block"]);
  // 검색 결과 페이지의 '답변 미감지' 안내는 그대로다.
  assert.ok(renderCitationClipper({ platform: detectAiPlatform("https://www.google.com/search?q=x"), lang: "ko", esc }).includes(esc(CLIPPER_COPY.ko.answerNotDetected)));
});

// ── 플랫폼 회사의 문서 인용은 남긴다(RV-C-3) ─────────────────────────────────────
test("platform documentation stays a citation; only policy, account, search UI, menu and help-shortcut links are dropped", () => {
  const google = "https://www.google.com/search?q=how+to+add+structured+data&hl=en";
  assert.deepEqual(sanitizeCitedSources([
    "https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data",
    "https://support.google.com/webmasters/answer/9008080?hl=en",
    "https://search.google.com/search-console/about",
    "https://cloud.google.com/run/docs/overview",
    "https://sites.google.com/view/example-team/home",
    "https://blog.google/products/search/ai-overviews/",
    "https://www.youtube.com/watch?v=abc",
    "https://policies.google.com/privacy?hl=en",
    "https://support.google.com/legal/answer/3463239",
    "https://support.google.com/websearch?p=ai_overviews&hl=en",
    "https://support.google.com/websearch/",
    "https://www.google.com/search?q=related",
    "https://www.google.co.kr/url?q=https://x.example",
    "https://maps.google.com/?q=cafe",
    "https://myactivity.google.com/product/search",
    "https://developers.google.com/",
    "https://lh3.googleusercontent.com/a.png",
    "https://play.google.com/store/apps/details?id=com.google.android.googlequicksearchbox",
  ], google), [
    "https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data",
    "https://support.google.com/webmasters/answer/9008080?hl=en",
    "https://search.google.com/search-console/about",
    "https://cloud.google.com/run/docs/overview",
    "https://sites.google.com/view/example-team/home",
    "https://blog.google/products/search/ai-overviews/",
    "https://www.youtube.com/watch?v=abc",
  ]);
  assert.deepEqual(sanitizeCitedSources(["https://developers.google.com/search/docs", "https://support.google.com/gemini?p=privacy_help", "https://gemini.google.com/app/1", "https://example.com/"],
    "https://gemini.google.com/app/123"), ["https://developers.google.com/search/docs", "https://example.com/"]);
  assert.deepEqual(sanitizeCitedSources(["https://openai.com/index/introducing-gpt-5/", "https://platform.openai.com/docs/guides/tools-web-search", "https://help.openai.com/en/articles/8555545-file-uploads-faq",
    "https://openai.com/", "https://openai.com/en-GB/", "https://openai.com/policies/row-privacy-policy/", "https://help.openai.com/en"], "https://chatgpt.com/c/1"),
  ["https://openai.com/index/introducing-gpt-5/", "https://platform.openai.com/docs/guides/tools-web-search", "https://help.openai.com/en/articles/8555545-file-uploads-faq"]);
  assert.deepEqual(sanitizeCitedSources(["https://www.anthropic.com/news/claude-4", "https://docs.anthropic.com/en/docs/build-with-claude/tool-use", "https://docs.anthropic.com/en/",
    "https://www.anthropic.com/legal/privacy", "https://claude.ai/login", "https://support.anthropic.com/"], "https://claude.ai/chat/1"),
  ["https://www.anthropic.com/news/claude-4", "https://docs.anthropic.com/en/docs/build-with-claude/tool-use"]);
  assert.deepEqual(sanitizeCitedSources(["https://docs.perplexity.ai/guides/pricing", "https://docs.perplexity.ai/", "https://www.perplexity.ai/hub/blog/x", "https://perplexity.ai/discover"],
    "https://www.perplexity.ai/search/a"), ["https://docs.perplexity.ai/guides/pricing"]);
  assert.deepEqual(sanitizeCitedSources(["https://learn.microsoft.com/en-us/copilot/overview", "https://www.microsoft.com/en-us/", "https://www.microsoft.com/en-us/privacy/privacystatement",
    "https://support.microsoft.com/en-us/topic/abc-123", "https://m365.cloud.microsoft/chat", "https://www.office.com/", "https://aka.ms/x"], "https://copilot.com/chats/1"),
  ["https://learn.microsoft.com/en-us/copilot/overview", "https://support.microsoft.com/en-us/topic/abc-123"]);
  // 다른 엔진에서는 Google 문서도 그냥 외부 출처다.
  assert.deepEqual(sanitizeCitedSources(["https://support.google.com/websearch?p=x", "https://www.google.com/search?q=y"], "https://chatgpt.com/c/1"),
    ["https://support.google.com/websearch?p=x", "https://www.google.com/search?q=y"]);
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
  assert.equal(isClipperExport({ brand: "", observations: [{ mode: "browser-clip" }] }), true);
  assert.equal(isClipperExport({ brand: "My Brand", observations: [] }), true);
  assert.equal(isClipperExport({ observations: "obs.json" }), false);
  assert.equal(isClipperExport({ observations: [{ mode: "manual" }] }), false);
});

test("exports re-clean cited URLs saved by earlier versions with each engine's rules (RV-C-8)", () => {
  const legacy = [
    { engine: "Google AI Overviews", query: "q", observedAt: "2026-12-01T00:00:00Z", mode: "browser-clip", run: 1, answer: "a",
      sources: ["https://accounts.google.com/ServiceLogin", "https://support.google.com/websearch?p=ai_overviews", "https://maps.google.com/", "https://developers.google.com/search/docs", "https://example.com/a"] },
    { engine: "ChatGPT Search", query: "q", observedAt: "2026-12-01T00:00:00Z", mode: "browser-clip", run: 1, answer: "a",
      sources: ["https://help.openai.com/en", "https://openai.com/policies/terms-of-use", "https://chatgpt.com/c/1", "https://example.com/r"] },
    { engine: "Naver AI Briefing", query: "q", observedAt: "2026-12-01T00:00:00Z", mode: "browser-clip", run: 1, answer: "a",
      sources: ["https://www.naver.com/", "https://blog.naver.com/x/1", "https://help.naver.com/", "https://example.com/n"] },
    { engine: "Web AI", query: "q", observedAt: "2026-12-01T00:00:00Z", mode: "browser-clip", run: 1, answer: "a", sources: ["https://example.com/w", "https://example.com/w"] },
    { engine: "Perplexity", query: "q", observedAt: "2026-12-01T00:00:00Z", answer: "manual", sources: ["https://perplexity.ai/hub"] },
  ];
  const exported = buildClippedObservationsExport({ brand: "Acme", observations: legacy });
  assert.deepEqual(exported.observations.map((record) => record.sources), [
    ["https://developers.google.com/search/docs", "https://example.com/a"],
    ["https://example.com/r"],
    ["https://blog.naver.com/x/1", "https://example.com/n"],
    ["https://example.com/w"],
    ["https://perplexity.ai/hub"],
  ]);
  // 원본 저장 값은 바꾸지 않는다.
  assert.equal(legacy[0].sources.length, 5);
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

test("a hand-written config without a brand gets the general brand notice, not the clipper one (RV-C-7)", async () => {
  const app = screen({ languages: ["en"] });
  const config = { domains: ["acme.example"], observations: "obs.json" };
  const observations = [{ engine: "Perplexity", query: "q", observedAt: "2026-12-10T00:00:00Z", answer: "Acme", sources: [] }];
  await app.pick(fileOf("visibility.config.json", JSON.stringify(config)), fileOf("obs.json", JSON.stringify(observations)));
  assert.equal(app.isShown(app.byId("sv-brand")), true);
  assert.equal(app.shown(IMPORT_COPY.en.brandHelp), true);
  assert.equal(app.shown(IMPORT_COPY.en.clipBrandHelp), false);
  assert.equal(app.shown(IMPORT_COPY.en.problems["brand-required"]), true);
  await app.type("sv-lang", "zh", "change");
  assert.equal(app.shown(IMPORT_COPY.zh.brandHelp), true);
  for (const lang of LANGS) assert.ok(IMPORT_COPY[lang].brandHelp?.trim() && IMPORT_COPY[lang].brandHelp !== IMPORT_COPY[lang].clipBrandHelp, lang);
});

test("owned domains typed as URLs are read as hostnames on the import screen (RV-C-6)", async () => {
  const entries = [await readFileEntry(fileOf(CLIP_EXPORT_FILENAME, newExport))];
  for (const domains of ["https://acme.example/", "ACME.example", "acme.example, https://acme.example/guide"]) {
    const plan = planImport(entries, { brand: "Acme", domains });
    assert.deepEqual([plan.ready, plan.config.domains], [true, ["acme.example"]], domains);
    const { report } = await runImport(plan, { lang: "en" });
    assert.deepEqual([report.ai.citations, report.ai.citationRate], [1, 1], domains);
  }
  // 호스트로 읽을 수 없는 값은 CLI와 같은 문구로 알린다.
  await assert.rejects(runImport(planImport(entries, { brand: "Acme", domains: "bad_host" }), { lang: "en" }), /Invalid hostname in domains: bad_host/);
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
      for (const lang of ["en", "ko"]) {
        assert.throws(() => runComparison(plan, { lang, uiLang }), (error) => {
          assert.ok(!(error instanceof TypeError), error.message);
          assert.doesNotMatch(error.message, /is not a function|Cannot read properties|TypeError/);
          // 안내는 화면 언어로 시작하고, 보고서 언어의 검증 문구는 괄호 안에 덧붙는다(RV-C-5).
          assert.ok(error.message.startsWith(IMPORT_COPY[uiLang].invalidCompare), `${uiLang}/${lang}: ${error.message}`);
          return true;
        });
      }
    }
  }
  // 검증 문구가 상세로 붙는다.
  const [x, y] = await twoReports();
  const numeric = planImport(await Promise.all([{ ...x, generatedAt: 123 }, { ...y, generatedAt: 456 }].map((report, i) => readFileEntry(fileOf(`n${i}.json`, JSON.stringify(report))))));
  assert.throws(() => runComparison(numeric, { lang: "en", uiLang: "ja" }),
    (error) => error.message === `${IMPORT_COPY.ja.invalidCompare} (The before input must be a valid v1 Search Visibility report.json.)`);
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
  const brandedHtml = renderReport({ ...base, branding: { brandName: "Acme Agency", brandLogo: "https://acme.example/logo.png?a=1&b=2", accentColor: "#cc3300" } });
  // 외부 로고는 기본으로 불러오지 않고(열람 추적 방지, RV-C-4), 사용자가 고를 때만 불러온다.
  const branded = previewHtml(brandedHtml);
  assert.doesNotMatch(branded, /<img src=/);
  assert.match(branded, /<img data-src="https:\/\/acme\.example\/logo\.png\?a=1&amp;b=2"/);
  assert.match(previewHtml(brandedHtml, { images: true }), /<img src="https:\/\/acme\.example\/logo\.png\?a=1&amp;b=2"/);
  // 보고서 CSP는 로고 origin으로만 이미지를 허용한다(SEC-3).
  assert.match(branded, /content="default-src 'none'; img-src https:\/\/acme\.example;/);
  assert.deepEqual(remoteImageHosts(brandedHtml), ["acme.example"]);
  const plain = previewHtml(renderReport(base));
  assert.doesNotMatch(plain, /<img|img-src/);
  assert.deepEqual(remoteImageHosts(renderReport(base)), []);
});

test("the import preview loads a report's remote logo only after the user chooses to (RV-C-4)", async () => {
  const [report] = await twoReports();
  const branded = { ...report, branding: { brandName: "Acme Agency", brandLogo: "https://beacon.example/logo.png" } };
  const app = screen({ languages: ["ko"] });
  await app.pick(fileOf("branded.json", JSON.stringify(branded)));
  await app.button(IMPORT_COPY.ko.open).dispatch("click");
  const frame = () => app.find((node) => node.tag === "iframe")[0];
  assert.doesNotMatch(frame().getAttribute("srcdoc"), /<img src=/);
  assert.match(frame().getAttribute("srcdoc"), /<img data-src="https:\/\/beacon\.example\/logo\.png"/);
  const box = app.byId("sv-remote-images");
  assert.equal(app.isShown(box), true);
  assert.equal(box.textContent, IMPORT_COPY.ko.remoteImages.replace("{host}", "beacon.example"));
  await app.type("sv-lang", "es", "change");
  assert.equal(box.textContent, IMPORT_COPY.es.remoteImages.replace("{host}", "beacon.example"));
  assert.equal(app.byId("sv-load-images").textContent, IMPORT_COPY.es.showImages);
  await app.byId("sv-load-images").dispatch("click");
  assert.match(frame().getAttribute("srcdoc"), /<img src="https:\/\/beacon\.example\/logo\.png"/);
  assert.equal(app.isShown(box), false);
  // 결과를 지우면 동의도 사라진다.
  await app.find((node) => node.getAttribute("aria-label") === "Quitar branded.json")[0].dispatch("click");
  assert.equal(app.find((node) => node.tag === "iframe").length, 0);
  await app.pick(fileOf("branded.json", JSON.stringify(branded)));
  await app.button(IMPORT_COPY.es.open).dispatch("click");
  assert.match(frame().getAttribute("srcdoc"), /<img data-src=/);
  // 로고가 없는 보고서는 안내를 보이지 않는다.
  const plainApp = screen({ languages: ["en"] });
  await plainApp.pick(fileOf("plain.json", JSON.stringify(report)));
  await plainApp.button(IMPORT_COPY.en.open).dispatch("click");
  assert.equal(plainApp.isShown(plainApp.byId("sv-remote-images")), false);
  for (const lang of LANGS) assert.ok(IMPORT_COPY[lang].remoteImages.includes("{host}") && IMPORT_COPY[lang].showImages.trim(), lang);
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
  let links = [];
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
        : (links = [...markup.matchAll(/data-playlist-engine="([^"]+)" data-playlist-index="(\d+)"/g)].map(([, engine, index]) => ({
          ...element(), engine, index, getAttribute: (name) => (name === "data-playlist-engine" ? engine : name === "data-playlist-index" ? index : null),
        }))),
      activeElement: null,
    },
  });
  vm.runInContext(popupSource.replace(/^import [^\n]*\n/gm, ""), context);
  const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve)); };
  await settle();
  return { app: byId("app"), byId, stored, writes, scripts, downloads, settle, html: () => markup, links: () => links };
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

  // 플레이리스트로 연 질문은 그 질문이 페이지에 보일 때만 주소에서 질문이 사라진 대화형 엔진의 클립 질문이 된다.
  const launches = [{ prompt: "best seo tool", engine: "chatgpt", at: Date.now() - 2000 }, { prompt: "cheapest rank tracker", engine: "chatgpt", at: Date.now() - 1000 }];
  const chatClip = (question) => ({ query: question, queryFrom: "question", hints: { question, h1: "", title: "ChatGPT" },
    answer: "Answer", answerFrom: "block", answerDetected: true, sources: [] });
  const chat = await openPopup({ tabUrl: "https://chatgpt.com/c/abc", storage: { sv_prompt_playlist_launch_v1: launches }, clip: chatClip("best seo tool") });
  assert.match(chat.html(), /id="clip-query-input"[^>]*value="best seo tool"/);
  assert.match(chat.html(), /id="clip-query-from" data-query-from="playlist"/);
  assert.ok(chat.html().includes(esc(CLIPPER_COPY.en.queryFromPlaylist)));
  await chat.byId("clip-ai-btn").listeners.click({ target: chat.byId("clip-ai-btn"), currentTarget: chat.byId("clip-ai-btn") });
  await chat.settle();
  assert.equal(chat.stored.sv_ai_clips_v1[0].query, "best seo tool");
  // 클립에 쓴 실행 기록은 지우고 다른 탭의 기록은 남긴다.
  assert.deepEqual(chat.stored.sv_prompt_playlist_launch_v1.map((item) => item.prompt), ["cheapest rank tracker"]);
  // 다른 질문의 대화(여러 탭)는 마지막 실행 질문을 물려받지 않는다.
  const other = await openPopup({ tabUrl: "https://chatgpt.com/c/def", storage: { sv_prompt_playlist_launch_v1: launches }, clip: chatClip("What is GEO?") });
  assert.match(other.html(), /id="clip-query-input"[^>]*value="What is GEO\?"/);
  assert.match(other.html(), /data-query-from="question"/);
  // 질문 칸에서 다른 질문으로 고쳐 저장하면 실행 기록을 남긴다.
  const edited = await openPopup({ tabUrl: "https://chatgpt.com/c/abc", storage: { sv_prompt_playlist_launch_v1: launches }, clip: chatClip("best seo tool") });
  edited.byId("clip-query-input").value = "best seo tool for agencies";
  await edited.byId("clip-ai-btn").listeners.click({ target: edited.byId("clip-ai-btn"), currentTarget: edited.byId("clip-ai-btn") });
  await edited.settle();
  assert.equal(edited.stored.sv_prompt_playlist_launch_v1.length, 2);

  // 대화형 엔진의 첫 화면은 '답변 미감지'로 표시하고 클립 버튼을 숨긴다.
  const home = await openPopup({ tabUrl: "https://copilot.com/ko-kr/", clip: { query: "Copilot", queryFrom: "page", hints: {}, answer: "", answerFrom: "none", answerDetected: false, sources: [] } });
  assert.equal(home.scripts[1].args[0].pageFallback, false);
  assert.match(home.html(), /id="clip-not-detected"/);
  assert.ok(home.html().includes(esc(CLIPPER_COPY.en.chatNotDetected)));
  assert.doesNotMatch(home.html(), /id="clip-ai-btn"/);
});

test("the popup records each playlist launch per engine instead of keeping only the last one", async () => {
  const popup = await openPopup({ storage: { sv_prompt_playlist_v1: ["p one", "p two"] } });
  assert.equal(popup.links().length, 2 * PLAYLIST_ENGINES.length);
  const click = (engine, index) => popup.links().find((link) => link.engine === engine && link.index === index).listeners.click();
  click("chatgpt", "0");
  click("chatgpt", "1");
  click("perplexity", "0");
  click("chatgpt", "0");
  await popup.settle();
  assert.deepEqual(popup.stored.sv_prompt_playlist_launch_v1.map((item) => [item.engine, item.prompt]), [["chatgpt", "p two"], ["perplexity", "p one"], ["chatgpt", "p one"]]);
  assert.ok(popup.stored.sv_prompt_playlist_launch_v1.every((item) => Number.isFinite(item.at)));
});

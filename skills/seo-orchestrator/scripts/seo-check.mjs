#!/usr/bin/env node
import { t, currentLocale, withLocale } from "./locale.mjs";
import { CI_RULES, checkCiRules, ciSiteFindings, scoreCiPages } from "./ci-gate.mjs";
import { auditHelpMap, findingHelpKey } from "./audit-help.mjs";
// seo-check: 단일 페이지의 검색·공유 마크업 점검 (Google, 네이버, Open Graph, X, JSON-LD).
// 의존성 없음. Node 18+.
//   node scripts/seo-check.mjs <URL | HTML 파일> [--json] [--expect-indexable]
// 순위·색인 여부·JS 렌더링 결과는 알 수 없습니다. 서버가 준 HTML만 봅니다.

import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { isCliEntry } from "./cli-entry.mjs";

import { actionPlan, actionView } from "./action-plan.mjs";
import { parseHtml, checkCanonical, canonicalDeclarations, httpUrl } from "./html.mjs";
import { renderingEvidence } from "./rendering-evidence.mjs";
import { imageEvidence, imageFindings } from "./image-content.mjs";
import { extractSocialPreview } from "./social-preview.mjs";
import { detectFramework } from "./framework-detect.mjs";
import { auditLlms } from "./llms-audit.mjs";
import { fetchPage, fetchResource } from "./fetch-page.mjs";
import { describePageAccess, pageAccessIssue } from "./page-access.mjs";
import { indexingRules, reportIndexing } from "./indexing.mjs";
import { describeBlock, describeCrawlBlock, describeIndexing, indexingStatus, normalizeIntent, unreadableExclusions } from "./index-status.mjs";
import { analyzeJsonLd, describeBlockResult, describeCheck, describeOmittedBlocks, pageFindings } from "./structured-data.mjs";
import {
  decideRobotsPath, describeRobotsFetch, describeRobotsHandling, evaluateRobots, normalizeRobotsPath,
  parseRobots, readRobots, robotsEngine, robotsPathFor, CRAWLERS, CRAWLER_SCOPE_NOTES,
} from "./robots.mjs";
import { comparableUrl, parseLinkHeader } from "./link-header.mjs";
import { analyzeHreflang, describeHreflang, keptDeclarations, pageDeclarations, usable } from "./hreflang.mjs";

export { parseHtml };

export const UA = "seo-skills-check/0.1 (+https://github.com/shaul1991/search-visibility)";

// ---------- JSON-LD ----------

export function checkJsonLd(blocks, add) {
  const channel = () => t("구조화 데이터", "Structured data");
  const report = (level, item, detail) => add(level, channel(), item, detail, "structured-data");
  const failures = [];
  const grouped = new WeakMap();
  const analysis = analyzeJsonLd(blocks, (check, node) => {
    // 연관채널 속성은 노드마다 한 줄로 묶어 보고한다.
    if (check.code === "channel") {
      const seen = grouped.get(node) ?? new Set();
      if (seen.has(check.feature)) return;
      grouped.set(node, seen.add(check.feature));
    }
    failures.push(check);
  }, (block) => {
    // 문법 오류와 타입 없는 블록은 상세 목록의 상한과 관계없이 모두 보고한다.
    if (block.state === "syntax-error") report("FAIL", `JSON-LD #${block.index}`, (currentLocale() === "en" ? `Invalid JSON: ${block.error}` : `JSON 파싱 실패: ${block.error}`));
    else if (block.state === "no-type") report("WARN", `JSON-LD #${block.index}`, describeBlockResult(block, currentLocale()));
  });
  const [missing, ...eventFindings] = blocks.length ? [null, ...pageFindings(analysis, blocks.length, currentLocale())] : pageFindings(analysis, 0, currentLocale());
  if (missing) report(missing.level, missing.item, missing.detail);
  else report("INFO", t("유형", "Types"), analysis.types.join(", ") || t("(@type 없음)", "(No @type)"));

  for (const check of failures) report(check.level, check.code === "channel" ? check.feature : check.property, describeCheck(check, currentLocale()));
  for (const block of analysis.blocks) {
    if (block.nodeCount) report("INFO", `${t("JSON-LD 검사 범위", "JSON-LD coverage")} #${block.index}`, describeBlockResult(block, currentLocale()));
  }
  if (analysis.omittedBlocks) report("INFO", t("JSON-LD 검사 범위", "JSON-LD coverage"), describeOmittedBlocks(analysis.omittedBlocks, currentLocale()));
  for (const finding of eventFindings) report(finding.level, finding.item, finding.detail);
  return analysis;
}

// ---------- 이미지 크기 ----------

export function imageSize(buf) {
  const b = buf;
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { type: "png", w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 10 && b.toString("ascii", 0, 3) === "GIF") return { type: "gif", w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length > 30 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const chunk = b.toString("ascii", 12, 16);
    if (chunk === "VP8X") return { type: "webp", w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (chunk === "VP8 ") return { type: "webp", w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L") { const v = b.readUInt32LE(21); return { type: "webp", w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { type: "jpeg", w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  return null;
}

// ---------- robots.txt ----------

// 기존 호출의 반환 형식과 기본 경로(/)를 유지한다.
export function robotsDecision(txt, agent, path = "/") {
  const { blocked, via } = decideRobotsPath(parseRobots(txt).groups, agent, normalizeRobotsPath(path));
  return { blocked, via };
}

export function robotsAllowsPath(txt, agent) {
  const { groups } = parseRobots(txt);
  return path => !decideRobotsPath(groups, agent, normalizeRobotsPath(path)).blocked;
}

export function robotsBlocksRoot(txt, agent) {
  return robotsDecision(txt, agent).blocked;
}

// ---------- 메인 점검 ----------

export function checkPage(p, add, baseUrl, { robotsHeaders = [], linkHeader = [], expectIndexable = false, expectExcluded = false, headersObserved = Boolean(baseUrl), httpStatus = null, images = null } = {}) {
  const abs = (u) => /^https?:\/\//i.test(u || "");
  // 제목
  if (!p.title) add("FAIL", t("공통", "General"), "<title>", t("없음", "Missing"), "google-search");
  else {
    add("INFO", t("공통", "General"), "<title>", (currentLocale() === "en" ? `${p.title} (${[...p.title].length} characters)` : `${p.title} (${[...p.title].length}자)`), "google-search");
    const words = p.title.toLowerCase().split(/[\s|·,:\-–—]+/).filter((w) => w.length > 1);
    const rep = Object.entries(words.reduce((m, w) => ((m[w] = (m[w] || 0) + 1), m), {})).filter(([, c]) => c >= 2);
    if (rep.length) add("WARN", t("공통", "General"), t("<title> 반복", "<title> repetition"), (currentLocale() === "en" ? `Repeated words: ${rep.map(([w, c]) => `${w}×${c}`).join(", ")} (Naver may penalize repetition)` : `반복 단어: ${rep.map(([w, c]) => `${w}×${c}`).join(", ")} (네이버: 2회 이상 반복 불이익 가능)`), "naver-search");
    if (/^(홈|home|상세|detail|untitled)$/i.test(p.title.trim())) add("WARN", t("공통", "General"), "<title>", t("모호한 제목", "Generic title"), "google-search");
  }
  // 설명
  const desc = p.meta["description"];
  if (!desc) add("WARN", t("공통", "General"), "meta description", t("없음", "Missing"), "google-search");
  else {
    add("INFO", t("공통", "General"), "meta description", (currentLocale() === "en" ? `${[...desc].length} characters` : `${[...desc].length}자`), "google-search");
    if (p.title && desc.trim() === p.title.trim()) add("WARN", t("공통", "General"), "meta description", t("제목과 동일(네이버 불이익 사례)", "Same as the title (Naver may penalize this)"), "naver-search");
  }
  if (p.h1.length === 0) add("WARN", t("공통", "General"), "<h1>", t("없음 — 페이지 기본 제목이 분명해야 함", "Missing. Provide a clear primary heading"), "google-search");
  else if (p.h1.length > 1) add("INFO", t("공통", "General"), "<h1>", (currentLocale() === "en" ? `${p.h1.length}` : `${p.h1.length}개`), "google-search");
  const canonical = checkCanonical(p, add, baseUrl, linkHeader);
  // robots meta
  const metaTags = p.metaTags ?? Object.entries(p.meta).map(([name, content]) => ({ name, content }));
  const rules = indexingRules(metaTags, robotsHeaders);
  const intent = expectExcluded ? "exclude" : normalizeIntent(expectIndexable);
  const indexing = indexingStatus({ rules, intent, headersObserved, httpStatus });
  const pageNoindex = reportIndexing(rules, add, intent, indexing);
  const appliesTo = (agent) => rules.filter(r => r.scope === "robots" || r.scope === agent).map(r => r.value);
  const naver = appliesTo("yeti");
  const bing = appliesTo("bingbot");
  const aiSettings = bing.filter(value => /^ai-(training|grounding):[a-z]+$/i.test(value));
  if (naver.includes("nosourceinfo")) {
    add("INFO", t("네이버", "Naver"), "nosourceinfo", t("네이버 AI 출처설명 제외 설정됨", "Opted out of Naver AI source descriptions"), "naver-search");
    add("WARN", t("AI 검색", "AI search"), "nosourceinfo", t("네이버 AI 출처설명에서 제외됨", "Excluded from Naver AI source descriptions"), "ai-crawlers");
  }
  if (bing.some(value => value === "noarchive" || value === "nocache")) add("WARN", "Bing", "noarchive/nocache", t("Bing은 2027-03-01 이후 이 태그를 AI 학습·그라운딩 설정으로 읽지 않음 — ai-training/ai-grounding 설정으로 옮길지 결정", "After 2027-03-01, Bing stops using this tag for AI training and grounding settings. Consider setting ai-training and ai-grounding"), "other-search-engines");
  if (aiSettings.length) add("INFO", "Bing", t("AI 설정", "AI settings"), aiSettings.join(", "), "ai-crawlers");
  if (bing.includes("ai-grounding:disallow")) add("WARN", t("AI 검색", "AI search"), "ai-grounding", t("Copilot 등 Bing AI 답변 근거에서 제외 설정됨(2027-02-01부터)", "Excluded as a grounding source for Bing AI answers such as Copilot (from 2027-02-01)"), "ai-crawlers");
  if (appliesTo("applebot").includes("nosnippet") || appliesTo("googlebot").includes("nosnippet")) add("INFO", t("공통", "General"), "nosnippet", t("해당 검색엔진의 설명·AI 답변 사용이 제한될 수 있음", "May limit use in search snippets and AI answers"), "ai-crawlers");
  // 기본
  if (!p.lang) add("WARN", t("공통", "General"), "<html lang>", t("없음", "Missing"), "google-search");
  if (!p.meta["viewport"]) add("WARN", t("공통", "General"), "viewport", t("없음(모바일)", "Missing (mobile)"), "naver-search");
  if (!p.icons.length) add("WARN", t("네이버", "Naver"), t("파비콘", "Favicon"), t("<link rel=icon> 없음", "Missing <link rel=icon>"), "naver-search");
  else if (!p.icons.every(abs)) add("WARN", t("네이버", "Naver"), t("파비콘", "Favicon"), (currentLocale() === "en" ? `Relative path: ${p.icons.filter((u) => !abs(u)).join(", ")} (Naver requires absolute paths)` : `절대 경로 아님: ${p.icons.filter((u) => !abs(u)).join(", ")} (네이버는 절대 경로 요구)`), "naver-search");
  if (p.verificationInBody) add("FAIL", t("네이버", "Naver"), t("소유 확인", "Ownership verification"), t("naver-site-verification이 <head> 밖에 있음", "naver-site-verification is outside <head>"), "naver-search");
  else if (p.meta["naver-site-verification"]) add("INFO", t("네이버", "Naver"), t("소유 확인", "Ownership verification"), t("meta 있음", "Verification meta tag found"), "naver-search");
  if (p.meta["google-site-verification"]) add("INFO", "Google", t("소유 확인", "Ownership verification"), t("google-site-verification meta 있음", "google-site-verification meta found"), "google-search");
  if (p.meta["msvalidate.01"]) add("INFO", "Bing", t("소유 확인", "Ownership verification"), t("msvalidate.01 meta 있음", "msvalidate.01 meta found"), "other-search-engines");
  if (p.meta["baidu-site-verification"]) add("INFO", "Baidu", t("소유 확인", "Ownership verification"), t("baidu-site-verification meta 있음", "baidu-site-verification meta found"), "other-search-engines");
  if (p.meta["yandex-verification"]) add("INFO", "Yandex", t("소유 확인", "Ownership verification"), t("yandex-verification meta 있음", "yandex-verification meta found"), "other-search-engines");
  if (p.meta["theme-color"]) add("INFO", t("브라우저", "Browser"), "theme-color", p.meta["theme-color"], "browser-compat");
  if (p.meta["apple-mobile-web-app-title"]) add("INFO", "Apple", "apple-mobile-web-app-title", p.meta["apple-mobile-web-app-title"], "browser-compat");
  // 본문·링크
  for (const { level, label, detail } of imageFindings(images, currentLocale())) add(level, t("공통", "General"), label, detail, "google-search");
  if (p.bodyTextLength < 200 && !images?.imageOnly) add("WARN", t("공통", "General"), t("서버 HTML 본문", "Server-rendered HTML body"), (currentLocale() === "en" ? `${p.bodyTextLength} characters of text. Search crawlers may miss content rendered on the client` : `텍스트 ${p.bodyTextLength}자 — 클라이언트 렌더링이면 검색로봇이 본문을 못 볼 수 있음`), "google-search");
  const hashLinks = p.anchors.filter((h) => /^#\/|^#!/.test(h));
  const jsLinks = p.anchors.filter((h) => /^javascript:/i.test(h));
  if (hashLinks.length) add("WARN", t("공통", "General"), t("fragment 링크", "Fragment links"), (currentLocale() === "en" ? `${hashLinks.length} links (#/ or #!). Google and Naver treat these as part of the same page` : `${hashLinks.length}개(#/ 또는 #!) — Google·네이버 모두 별도 페이지로 보지 않음`), "naver-search");
  if (jsLinks.length) add("WARN", t("공통", "General"), t("javascript: 링크", "javascript: links"), (currentLocale() === "en" ? `${jsLinks.length}` : `${jsLinks.length}개`), "naver-search");
  add("INFO", t("공통", "General"), "<a href>", (currentLocale() === "en" ? `${p.anchors.length}` : `${p.anchors.length}개`), "google-search");
  // Open Graph
  for (const k of ["og:type", "og:title", "og:description", "og:image", "og:url"]) {
    if (!p.meta[k]) add(k === "og:description" ? "WARN" : "FAIL", t("공유", "Sharing"), k, t("없음", "Missing"), "social-preview");
  }
  if (p.meta["og:image"] && !abs(p.meta["og:image"])) add("FAIL", t("공유", "Sharing"), "og:image", (currentLocale() === "en" ? `Expected an absolute URL: ${p.meta["og:image"]}` : `절대 URL 아님: ${p.meta["og:image"]}`), "social-preview");
  if (p.meta["og:url"] && canonical && httpUrl(p.meta["og:url"]) !== canonical) add("WARN", t("공유", "Sharing"), "og:url", (currentLocale() === "en" ? `Differs from canonical (${p.meta["og:url"]} ≠ ${canonical})` : `canonical과 다름 (${p.meta["og:url"]} ≠ ${canonical})`), "social-preview");
  if (!p.meta["og:site_name"]) add("INFO", t("공유", "Sharing"), "og:site_name", t("없음(Google 사이트 이름·공유에 사용)", "Missing (used for Google's site name and sharing)"), "social-preview");
  // X
  if (!p.meta["twitter:card"]) add("WARN", "X", "twitter:card", t("없음 — X 카드 유형을 지정하지 않음", "Missing. Specify an X card type"), "social-preview");
  else if (!["summary", "summary_large_image", "app", "player"].includes(p.meta["twitter:card"])) add("WARN", "X", "twitter:card", (currentLocale() === "en" ? `Unknown value: ${p.meta["twitter:card"]}` : `알 수 없는 값: ${p.meta["twitter:card"]}`), "social-preview");
  if (p.meta["twitter:card"] && !p.meta["twitter:title"] && !p.meta["og:title"]) add("FAIL", "X", "twitter:title", t("없음(og:title도 없음)", "Missing (og:title is also missing)"), "social-preview");
  const xImg = p.meta["twitter:image"] || p.meta["og:image"];
  if (p.meta["twitter:image"] && !abs(p.meta["twitter:image"])) add("FAIL", "X", "twitter:image", t("절대 URL 아님", "Expected an absolute URL"), "social-preview");
  return { ogImage: p.meta["og:image"], xImg, pageNoindex, rules, intent, indexing };
}

async function fetchAuxiliary(url, network) {
  if (!network) return fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(30_000) });
  const resource = await fetchResource(url, UA, { ...network, accept: "*/*" });
  // Fetch's Response API is also used by the standalone checker.
  const emptyBody = [204, 205, 304].includes(resource.status);
  return new Response(emptyBody ? null : resource.bytes, { status: resource.status, headers: resource.headers });
}

async function checkImage(url, add, network) {
  try {
    const res = await fetchAuxiliary(url, network);
    if (!res.ok) return add("FAIL", t("공유", "Sharing"), t("og:image 응답", "og:image response"), `HTTP ${res.status}`, "social-preview");
    const buf = Buffer.from(await res.arrayBuffer());
    const size = imageSize(buf);
    const kb = (buf.length / 1024).toFixed(1);
    add("INFO", t("공유", "Sharing"), "og:image", `${size ? `${size.type} ${size.w}×${size.h}` : t("크기 판별 불가", "Dimensions unavailable")}, ${kb}KB`, "social-preview");
    if (buf.length < 5000) add("WARN", t("네이버", "Naver"), t("og:image 용량", "og:image file size"), (currentLocale() === "en" ? `${buf.length} bytes < 5,000 (Naver thumbnail requirement)` : `${buf.length}바이트 < 5,000 (네이버 썸네일 조건)`), "naver-search");
    if (buf.length > 5 * 1024 * 1024) add("WARN", "X", t("og:image 용량", "og:image file size"), t("5MB 초과(X 크롤러 한도, 과거 문서)", "Exceeds 5 MB (historical X crawler limit)"), "social-preview");
    if (size) {
      if (size.w <= 150 || size.h <= 150) add("WARN", t("네이버", "Naver"), t("og:image 크기", "og:image dimensions"), t("150×150 초과 필요", "Must exceed 150 × 150"), "naver-search");
      if (Math.max(size.w / size.h, size.h / size.w) > 3) add("WARN", t("네이버", "Naver"), t("og:image 비율", "og:image aspect ratio"), t("가로:세로 3:1 초과", "Width-to-height ratio exceeds 3:1"), "naver-search");
    }
  } catch (e) { add(network ? "WARN" : "FAIL", t("공유", "Sharing"), t("og:image 응답", "og:image response"), String(e.message).slice(0, 100), "social-preview"); }
}

// [robots.txt 이름, 차단 시 수준, Skill, 설명]
export const ROBOT_AGENTS = CRAWLERS.map(({ agent, level, skill, note }) => [agent, level, skill, note]);

// 사이트 감사가 상호 참조를 판정할 때 쓰는 페이지 단위 기록.
export function hreflangRecord(page, requested) {
  const canonicals = [...(page.canonical?.html ?? []), ...(page.canonical?.header ?? [])]
    .map(({ url }) => url && comparableUrl(url)).filter(Boolean);
  return {
    url: page.hreflang?.url ?? null, requested, status: page.status,
    error: page.error ?? (page.status === 200 ? page.pageAccess?.reason : undefined),
    noindex: Boolean(page.indexing?.blocks.some(({ scope }) => scope === "robots" || scope === "googlebot")),
    canonicals: [...new Set(canonicals)], declarations: page.hreflang?.declarations ?? [],
  };
}

export function hreflangSummary(declarations) {
  const seen = new Set();
  return declarations.filter(usable).filter(({ lang, url }) => {
    const key = `${lang}\u0000${url}`;
    return !seen.has(key) && seen.add(key);
  }).map(({ lang, url }) => ({ lang, url }));
}

export function trimHreflang(hreflang) {
  if (!hreflang) return;
  Object.assign(hreflang, keptDeclarations(hreflang.declarations));
  hreflang.alternates = hreflang.alternates.slice(0, hreflang.declarations.length);
}

export function addHreflangFindings(findings, add) {
  for (const finding of findings) {
    add(finding.level, t("다국어", "International"), finding.item, describeHreflang(finding, currentLocale()), "google-search");
  }
}

export function attachPageCheckHelp(page) {
  for (const finding of page.results) finding.checkId ??= findingHelpKey(finding);
  const groups = ["ci-score", ...CI_RULES];
  if (page.robots) groups.push("robots-txt", ...new Set(CRAWLERS.map(({ role }) => `crawler-${role}`)));
  page.checkHelp = auditHelpMap([...page.results, ...groups.map(checkId => ({ checkId }))], currentLocale());
}

// 500 KiB를 넘는 부분은 readRobots가 잘라 내므로, 큰 파일도 실패하지 않게 페이지 한도와 별도로 넉넉히 받는다.
const ROBOTS_FETCH_BYTES = 16 * 1024 * 1024;

// robots.txt는 요청 정책 자체를 읽는 요청이다. 페이지의 출처 제한과 robots 차단 규칙을 적용하지 않고
// 다른 출처로의 리다이렉트도 리다이렉트 한도 안에서 따라간다. CLI의 점검과 크롤링이 함께 쓴다.
export async function fetchRobots(url, { signal, pageAccess } = {}) {
  const location = new URL("/robots.txt", url);
  try {
    const res = await fetchResource(location, UA, {
      signal, maxBytes: ROBOTS_FETCH_BYTES, accept: "*/*",
      readBody: ({ status, headers }) => !pageAccessIssue({ httpStatus: status, cfMitigated: headers["cf-mitigated"] }),
    });
    const body = res.bytes ? new TextDecoder().decode(res.bytes) : "";
    return readRobots({ url: location.href, status: res.status, body, contentType: res.headers["content-type"] || "",
      cfMitigated: res.headers["cf-mitigated"], pageAccess });
  } catch (error) {
    const timeout = ["AbortError", "TimeoutError"].includes(error.name) || error.code === "ABORT_ERR";
    return readRobots({ url: location.href, error: String(error.message).slice(0, 120), errorKind: timeout ? "timeout" : "network" });
  }
}

// 크롤러의 용도(role)를 보고서의 분류로 바꾼다.
const PURPOSES = { search: "search", "ai-search": "search", "ai-user": "user-request", "ai-grounding": "grounding", "ai-training": "training", social: "preview" };

async function checkRobots(url, add, pageNoindex, intent, network, pageAccess) {
  const source = await fetchRobots(url, { signal: network?.signal, pageAccess });
  const { fetch: result, groups, sitemaps } = source;
  const target = robotsPathFor(url);
  const locale = currentLocale();
  const rows = (ai) => CRAWLERS.filter(({ skill }) => (skill === "ai-crawlers") === ai)
    .map(({ agent, role }) => ({ agent, purpose: PURPOSES[role], ...evaluateRobots(source, agent, target) }));
  const report = { path: target, fetch: result, sitemaps, scopeNote: t(CRAWLER_SCOPE_NOTES.ko, CRAWLER_SCOPE_NOTES.en), crawlers: rows(true), otherCrawlers: rows(false) };
  if (result.state === "no-file") {
    const handling = [...new Set(["Googlebot", "Yeti", "Bingbot"].map(agent => describeRobotsHandling(source, robotsEngine(agent), locale)))].join(" · ");
    add("INFO", t("공통", "General"), "robots.txt", `${target} — ${describeRobotsFetch(source, locale)}. ${handling}`, "naver-search");
    return report;
  }
  if (result.state !== "read") {
    const level = result.state === "server-error" ? "FAIL" : "WARN";
    const handling = [...new Set(["Googlebot", "Yeti"].map(agent => describeRobotsHandling(source, robotsEngine(agent), locale)))].join(" · ");
    const unverified = t("크롤러의 허용·차단 여부는 미확인이며, 이전 캐시와 실제 봇의 접근은 미관측입니다.",
      "Crawler access is unverified. Cached copies and actual bot access were not observed.");
    add(level, t("공통", "General"), "robots.txt", `${target} — ${describeRobotsFetch(source, locale)}. ${unverified} ${handling}`,
      result.state === "server-error" ? "naver-search" : "google-search");
    return report;
  }
  if (result.html) add("WARN", t("공통", "General"), "robots.txt", t("HTML로 응답 — 네이버는 '없음'으로 볼 수 있음. text/plain 권장", "Returned HTML. Naver may treat the file as missing. Use text/plain"), "naver-search");
  if (result.truncated) add("INFO", t("공통", "General"), "robots.txt", `${target} — ${describeRobotsFetch(source, locale)}`, "google-search");
  const path = normalizeRobotsPath(target);
  const wildcard = [];
  let wildcardRule = null;
  let blockedAi = false;
  for (const [agent, level, skill] of ROBOT_AGENTS) {
    const { blocked, via, groupName, rule } = decideRobotsPath(groups, agent, path);
    if (!rule) continue;
    if (blocked && level !== "INFO" && skill === "ai-crawlers") blockedAi = true;
    // 같은 * 규칙을 적용받는 봇은 한 줄에 표시한다.
    if (via === "*") {
      wildcard.push({ agent, level });
      wildcardRule = rule;
      continue;
    }
    const channel = level === "INFO" ? t("AI 학습", "AI training") : skill === "ai-crawlers" ? t("AI 검색", "AI search") : t("공통", "General");
    const evidence = `User-agent: ${groupName}, ${rule.type}: ${rule.path}`;
    add(blocked ? level : "INFO", channel, `robots.txt ${agent}`, `${target} — ${blocked ? t("차단", "Blocked") : t("허용", "Allowed")} (${evidence})`, skill);
  }
  if (wildcardRule) {
    const blocked = wildcardRule.type === "disallow";
    const names = wildcard.map(({ agent }) => agent).join(", ");
    const msg = (currentLocale() === "en" ? `${target} — ${blocked ? t("차단", "Blocked") : t("허용", "Allowed")} (User-agent: *, ${wildcardRule.type}: ${wildcardRule.path}). Applies to: ${names}` : `${target} — ${blocked ? t("차단", "Blocked") : t("허용", "Allowed")} (User-agent: *, ${wildcardRule.type}: ${wildcardRule.path}). 적용 대상: ${names}`);
    if (blocked && pageNoindex && intent !== "index") {
      add("INFO", t("공통", "General"), t("비공개 상태", "Private access"), (currentLocale() === "en" ? `${msg}. The page also declares noindex. Confirm whether it should be public` : `${msg}. 페이지에도 noindex가 있어 공개 의도 확인 필요`), "seo-orchestrator");
    } else {
      const level = ["FAIL", "WARN", "INFO"].find((severity) => wildcard.some((bot) => bot.level === severity));
      add(blocked ? level : "INFO", t("공통", "General"), "robots.txt *", msg, "google-search");
    }
  }
  if (!blockedAi) add("INFO", t("AI 검색", "AI search"), "robots.txt", (currentLocale() === "en" ? `${target} — No blocking rule found for the AI search and user-request crawlers checked. Verify access and visibility separately` : `${target} — 점검 대상 AI 검색·사용자 요청 크롤러의 차단 규칙 없음. 실제 접근·노출은 별도 확인`), "ai-crawlers");
  add(sitemaps.length ? "INFO" : "WARN", t("공통", "General"), "robots.txt Sitemap", sitemaps.length ? sitemaps.join(", ") : t("Sitemap: 줄 없음", "Missing Sitemap: directive"), "google-search");
  return report;
}

export async function run(target, { expectIndexable = false, expectExcluded = false, network, llmsByOrigin = new Map(), fetchedPage, deferHreflang = false } = {}) {
  const results = [];
  const add = (level, channel, item, detail, skill) => results.push({ level, channel, item, detail, skill });
  let page = null;
  if (/^https?:\/\//i.test(target)) {
    page = fetchedPage ?? await fetchPage(target, UA, {
      ...network,
      readBody: ({ status, headers }) => !pageAccessIssue({ httpStatus: status, cfMitigated: headers["cf-mitigated"] }),
    });
  }
  const html = page ? page.html : await readFile(target, "utf8");
  const status = page?.status;
  const baseUrl = page?.finalUrl ?? null;
  const pageAccess = page && pageAccessIssue({
    httpStatus: status, cfMitigated: page.headers["cf-mitigated"], emptyBody: !html.trim(),
  });
  let robots, llms;
  if (page) {
    const { chain } = page;
    if (chain.length > 1) add("INFO", t("공통", "General"), t("리다이렉트", "Redirect"), chain.map((c) => `${c.status} ${c.url}`).join(" → ") + ` → ${status}`, "google-search");
    if (chain.some((c) => c.status === 302 || c.status === 307)) add("INFO", t("공통", "General"), t("리다이렉트", "Redirect"), t("임시 리다이렉트(302/307) 포함 — 영구 이전이면 301", "Includes a temporary redirect (302/307). Use 301 for a permanent move"), "naver-search");
    if (status !== 200) add(status >= 400 ? "FAIL" : "WARN", t("공통", "General"), t("HTTP 상태", "HTTP status"), `${status}`, "naver-search");
  }
  if (pageAccess) {
    const level = status < 400 && pageAccess.reason !== "page-http-error" ? "FAIL" : "INFO";
    add(level, t("공통", "General"), t("페이지 본문", "Page content"), describePageAccess(pageAccess, currentLocale()), "seo-orchestrator");
  } else if (page) {
    const enc = page.headers["content-encoding"] || "";
    if (!/gzip|deflate|br/i.test(enc)) add("INFO", t("공유", "Sharing"), t("압축", "Compression"), t("HTML 응답에 gzip/deflate 없음 — Meta 크롤러는 gzip·deflate 지원 요구", "HTML response lacks gzip or deflate. Meta crawlers require gzip or deflate support"), "social-preview");
    let lastOgIndex = -1;
    for (const tag of html.matchAll(/<meta\b[^>]*/gi)) if (/property\s*=\s*["']og:/i.test(tag[0])) lastOgIndex = tag.index;
    const lastOgByte = lastOgIndex < 0 ? 0 : Buffer.byteLength(html.slice(0, lastOgIndex));
    if (lastOgByte > 1024 * 1024) add("WARN", t("공유", "Sharing"), t("og 위치", "Open Graph position"), (currentLocale() === "en" ? `Open Graph tag at ${Math.round(lastOgByte / 1024)} KB in HTML. Meta reads the first 1 MB` : `og 태그가 HTML ${Math.round(lastOgByte / 1024)}KB 지점 — Meta는 첫 1MB만 읽음`), "social-preview");
    if (/http-equiv\s*=\s*["']?refresh/i.test(html)) add("WARN", t("네이버", "Naver"), "meta refresh", t("있음 — 네이버 소유 확인·수집에서 해석하지 않음. HTTP 리다이렉트 사용", "Present. Naver does not interpret this for verification or crawling. Use an HTTP redirect"), "naver-search");
  }
  const parsed = parseHtml(pageAccess ? "" : html);
  const images = pageAccess ? undefined : imageEvidence(html);
  const linkHeader = page && !pageAccess ? parseLinkHeader(page.linkHeaders ?? [], baseUrl) : [];
  const intent = expectExcluded ? "exclude" : normalizeIntent(expectIndexable);
  const checked = pageAccess
    ? { indexing: indexingStatus({ rules: [], intent, headersObserved: false, httpStatus: status }), pageNoindex: false }
    : checkPage(parsed, add, baseUrl, { robotsHeaders: page?.robotsHeaders, linkHeader, expectIndexable, expectExcluded, httpStatus: status, images });
  const structuredData = pageAccess ? analyzeJsonLd([]) : checkJsonLd(parsed.jsonLd, add);
  if (pageAccess && expectExcluded) {
    if (pageAccess.reason === "page-http-error") reportIndexing([], add, intent, checked.indexing);
    else {
      add("INFO", t("공통", "General"), t("색인 제외 의도", "Exclusion intent"),
        t("페이지에서 의도한 색인 제외 지시를 확인하지 못했습니다.", "The intended exclusion directive is unverified."), "google-search");
    }
  }
  if (page) {
    const { ogImage, pageNoindex } = checked;
    if (ogImage && /^https?:/i.test(ogImage)) await checkImage(ogImage, add, network);
    const final = new URL(baseUrl);
    robots = await checkRobots(final, add, pageNoindex, intent, network, pageAccess);
    if (!llmsByOrigin.has(final.origin)) {
      llmsByOrigin.set(final.origin, auditLlms(final.origin, UA, network));
    }
    llms = await llmsByOrigin.get(final.origin);
    for (const file of llms) {
      for (const { level, detail } of file.findings) add(level, t("AI 검색", "AI search"), file.path, detail, "ai-crawlers");
    }
  } else {
    add("INFO", t("공통", "General"), t("범위", "Scope"), t("로컬 파일: HTTP 헤더·robots.txt·리다이렉트·이미지 응답은 확인하지 않음", "Local file. HTTP headers, robots.txt, redirects and image responses were skipped"), "seo-orchestrator");
  }
  const pageUrl = baseUrl && comparableUrl(baseUrl);
  const { indexing } = checked;
  const crawlBlocked = unreadableExclusions(indexing, [...(robots?.crawlers ?? []), ...(robots?.otherCrawlers ?? [])]);
  if (crawlBlocked.length) {
    indexing.crawlBlocked = crawlBlocked;
    add("WARN", t("공통", "General"), t("색인 제외 의도", "Exclusion intent"), describeCrawlBlock(crawlBlocked, currentLocale()), "google-search");
  }
  const declarations = pageDeclarations({ html: parsed.alternates, linkHeader, page: pageUrl ?? target });
  const canonical = canonicalDeclarations(parsed, baseUrl, linkHeader);
  const ciRules = checkCiRules({ indexing, canonical, crawlers: robots?.crawlers, pageAccess });
  const preview = pageAccess ? undefined : extractSocialPreview({
    url: baseUrl || target,
    title: parsed.title || "",
    meta: parsed.meta,
    favicon: parsed.icons?.[0] || "",
  });
  const framework = pageAccess ? null : detectFramework({ html, meta: parsed.meta });
  const result = {
    target, finalUrl: baseUrl, checkedAt: new Date().toISOString(), results, status,
    hreflang: { url: pageUrl, alternates: hreflangSummary(declarations), declarations },
    robots, llms, structuredData,
    indexing,
    canonical,
    ...(preview && { preview }),
    ...(framework && { framework }),
    ...(images && { images }),
    ...(pageAccess ? { pageAccess } : { renderingEvidence: renderingEvidence(html, { parsed, structuredData }) }),
    actions: actionPlan({ pageAccess, indexing, canonical, ciRules, structuredData, page: parsed }),
    ciRules,
    ciScore: scoreCiPages([{ ciRules }]),
    // 사이트 감사가 페이지끼리 비교한 뒤 지운다.
    ...(deferHreflang && !pageAccess && { head: { title: parsed.title, description: parsed.meta.description, lang: parsed.lang } }),
  };
  if (!deferHreflang && !pageAccess) {
    // 사이트 감사와 달리 한 페이지만 보므로 웹 결과처럼 읽지 않은 범위를 밝힌다.
    add("INFO", t("다국어", "International"), "hreflang scope", baseUrl
      ? t("확인 범위: 이 URL 응답의 HTML <head>와 HTTP Link 헤더. 사이트맵과 상대 페이지는 확인하지 않음",
        "Scope: the HTML <head> and HTTP Link header of this response. Sitemaps and counterpart pages were not checked")
      : t("확인 범위: 이 파일의 HTML <head>. 사이트맵과 상대 페이지는 확인하지 않음",
        "Scope: the HTML <head> of this file. Sitemaps and counterpart pages were not checked"), "google-search");
    const requested = baseUrl ? comparableUrl(target) : null;
    const [findings] = analyzeHreflang([hreflangRecord(result, requested)], { singlePage: true });
    addHreflangFindings(findings, add);
    trimHreflang(result.hreflang);
  }
  if (!deferHreflang) attachPageCheckHelp(result);
  return result;
}

function toMarkdown({ actions, target, checkedAt, results, indexing, robots, pageAccess, checkHelp }) {
  const icon = { FAIL: "❌", WARN: "⚠️", INFO: "ℹ️" };
  const order = { FAIL: 0, WARN: 1, INFO: 2 };
  const grouped = new Map();
  for (const r of results) {
    const key = [r.level, r.channel, r.item, r.detail].join("\u0000");
    const g = grouped.get(key);
    if (g) g.n++; else grouped.set(key, { ...r, n: 1 });
  }
  const rows = [...grouped.values()].sort((a, b) => order[a.level] - order[b.level]);
  const helpKeys = [...new Set(rows.map(({ checkId }) => checkId))].filter(key => checkHelp?.[key]);
  const count = (l) => results.filter((r) => r.level === l).length;
  return [
    `## seo-check: ${target}`,
    (currentLocale() === "en" ? `Checked at ${checkedAt} · ❌ ${count("FAIL")} · ⚠️ ${count("WARN")} · ℹ️ ${count("INFO")}` : `확인 시각 ${checkedAt} · ❌ ${count("FAIL")} · ⚠️ ${count("WARN")} · ℹ️ ${count("INFO")}`),
    "",
    ...(pageAccess ? [`**${describePageAccess(pageAccess, currentLocale())}**`, ""] : indexing?.blocks.length || indexing?.intent === "exclude" ? [
      `**${describeIndexing(indexing, currentLocale()).title}**`,
      ...indexing.blocks.map(block => `- ${describeBlock(block, currentLocale())}`),
      ...(indexing.omitted ? [`- … +${indexing.omitted}`] : []),
      "",
    ] : []),
    actionView(actions,currentLocale(),true),
    ...(robots?.scopeNote ? [robots.scopeNote, ""] : []),
    t("| 상태 | 채널 | 항목 | 내용 | Skill | 도움말 키 |", "| Status | Channel | Check | Details | Skill | Help key |"),
    "| --- | --- | --- | --- | --- | --- |",
    ...rows.map((r) => `| ${icon[r.level]} | ${r.channel} | ${r.item}${r.n > 1 ? ` ×${r.n}` : ""} | ${String(r.detail).replace(/\|/g, "\\|")} | ${r.skill} | \`${r.checkId}\` |`),
    ...(helpKeys.length ? [
      "", t("### 항목별 도움말", "### Check help"),
      ...helpKeys.map(key => `- \`${key}\` · ${checkHelp[key].text}`),
    ] : []),
    "",
    t("단일 페이지 점검 결과입니다. 색인·순위·렌더링 결과는 Search Console·서치어드바이저 URL 검사로 확인하세요.", "This audit covers one page. Use URL inspection in Search Console or Naver Search Advisor to verify indexing, ranking and rendering."),
  ].join("\n");
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      lang: { type: "string" },
      json: { type: "boolean" },
      crawl: { type: "boolean" },
      "max-pages": { type: "string" },
      "expect-indexable": { type: "boolean" },
      "expect-excluded": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  return withLocale(values.lang ?? "ko", async () => {
    const help = t(
      "사용법: node scripts/seo-check.mjs <URL | HTML 파일> [--json] [--expect-indexable | --expect-excluded] [--crawl [--max-pages n]] [--lang en|ko]",
      "Usage: node scripts/seo-check.mjs <URL | HTML file> [--json] [--expect-indexable | --expect-excluded] [--crawl [--max-pages n]] [--lang en|ko]",
    );
    if (values.help) {
      console.log(help);
      return 0;
    }
    if (positionals.length !== 1 || (values["expect-indexable"] && values["expect-excluded"])) throw new Error(help);
    try {
      const { crawlLimit, crawlSite, crawlLines } = await import("./internal-crawl.mjs");
      const maxPages = crawlLimit(values.crawl, values["max-pages"]);
      const target = positionals[0];
      const scope = maxPages === undefined ? null : await crawlSite(target, maxPages, {
        expectIndexable: Boolean(values["expect-indexable"]), intentionallyExcluded: values["expect-excluded"] ? [target] : [],
      });
      const report = scope && !scope.seedPage
        ? { target, checkedAt: new Date().toISOString(), results: [] }
        : await run(target, {
          expectIndexable: values["expect-indexable"], expectExcluded: values["expect-excluded"], fetchedPage: scope?.seedPage,
          network: scope ? { allowedOrigin: scope.origin, allowRequest: scope.allowRequest, maxBytes: 2 * 1024 * 1024, signal: AbortSignal.timeout(5000) } : undefined,
        });
      if (scope) report.crawl = scope.report;
      const markdown = () => [
        ...(!scope || scope.seedPage ? [toMarkdown(report)] : []),
        ...(scope ? crawlLines(scope.report, { help: true }) : []),
      ].join("\n");
      console.log(values.json ? JSON.stringify(report, null, 2) : markdown());
      const findings = ciSiteFindings({ pages: [report], crawl: scope?.report });
      if ((scope?.report.startStatus ?? 0) >= 400 || scope?.report.brokenLinks.length || findings.some(finding => finding.level === "FAIL")) return 1;
      return scope && !scope.seedPage ? 2 : 0;
    } catch (error) {
      throw new Error(t("오류: ", "Error: ") + error.message, { cause: error });
    }
  });
}

if (isCliEntry(import.meta.url)) {
  main().then(code => { process.exitCode = code; }).catch(error => {
    console.error(error.message);
    process.exitCode = 2;
  });
}

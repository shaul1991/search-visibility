import { canonicalDeclarations, checkCanonical, parseHtml } from "../skills/seo-orchestrator/scripts/html.mjs";
import { analyzeHreflang, describeHreflang, keptDeclarations, pageDeclarations, sourceName, summarizeDeclarations } from "../skills/seo-orchestrator/scripts/hreflang.mjs";
import { describeBlock, describeCrawlBlock, describeIndexing, indexingRules, indexingStatus, isExclusion, unreadableExclusions } from "../skills/seo-orchestrator/scripts/index-status.mjs";
import { comparableUrl, parseLinkHeader } from "../skills/seo-orchestrator/scripts/link-header.mjs";
import { t, withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import {
  describeRobotsFetch, describeRobotsHandling, evaluateRobots, readRobots, robotsEngine, robotsPathFor,
} from "../skills/seo-orchestrator/scripts/robots.mjs";
import { analyzeJsonLd, describeBlockResult, describeOmittedBlocks } from "../skills/seo-orchestrator/scripts/structured-data.mjs";

const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_TEXT_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 8000;
const USER_AGENT = "SearchVisibilityBot/1.1 (+https://github.com/shaul1991/search-visibility)";

const TRACKED_BOTS = [
  { agent: "Googlebot", role: "search", ko: "Google 검색", en: "Google Search" },
  { agent: "Yeti", role: "search", ko: "네이버 검색", en: "Naver Search" },
  { agent: "Daum", role: "search", ko: "다음 검색", en: "Daum Search" },
  { agent: "Bingbot", role: "search", ko: "Bing 검색", en: "Bing Search" },
  { agent: "OAI-SearchBot", role: "ai-search", ko: "ChatGPT 검색", en: "ChatGPT Search" },
  { agent: "PerplexityBot", role: "ai-search", ko: "Perplexity 검색", en: "Perplexity Search" },
  { agent: "Claude-SearchBot", role: "ai-search", ko: "Claude 검색", en: "Claude Search" },
  { agent: "Google-Extended", role: "ai-grounding", ko: "Gemini 그라운딩·학습", en: "Gemini Grounding/Training" },
  { agent: "GPTBot", role: "ai-training", ko: "OpenAI 학습", en: "OpenAI Training" },
  { agent: "ClaudeBot", role: "ai-training", ko: "Anthropic 학습", en: "Anthropic Training" },
  { agent: "TelegramBot", role: "social", ko: "텔레그램 미리보기", en: "Telegram Preview" },
  { agent: "Discordbot", role: "social", ko: "디스코드 임베드", en: "Discord Embed" },
  { agent: "facebookexternalhit", role: "social", ko: "Threads · Meta 공유", en: "Threads / Meta Share" },
  { agent: "Twitterbot", role: "social", ko: "X (Twitter) 카드", en: "X / Twitter Card" },
  { agent: "Slackbot-LinkExpanding", role: "social", ko: "Slack 링크 미리보기", en: "Slack Unfurl" },
  { agent: "LinkedInBot", role: "social", ko: "LinkedIn 공유", en: "LinkedIn Share" },
];

function isPrivateIpv4(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const parts = m.slice(1).map(Number);
  if (parts.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIpv6(rawHost) {
  const host = rawHost.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host.includes(":")) return false;
  if (host === "::" || host === "::1") return true;
  if (host.startsWith("fc") || host.startsWith("fd")) return true;
  if (host.startsWith("fe8") || host.startsWith("fe9") || host.startsWith("fea") || host.startsWith("feb")) return true;
  if (host.startsWith("::ffff:")) {
    const mapped = host.slice(7);
    if (isPrivateIpv4(mapped)) return true;
  }
  return false;
}

export function validatePublicUrl(input) {
  let raw = String(input || "").trim();
  if (!raw) throw new Error("URL is required");
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Invalid URL format");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http and https URLs are supported");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Credentials in URL are not allowed");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal" ||
    !host.includes(".") ||
    isPrivateIpv4(host) ||
    isPrivateIpv6(host)
  ) {
    throw new Error("Private, local, or non-public hosts are blocked");
  }
  parsed.hash = "";
  return parsed;
}

async function readTextLimited(response, maxBytes) {
  if (!response.body) return { text: "", bytes: 0, truncated: false };
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  let truncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        const keep = value.byteLength - (total - maxBytes);
        if (keep > 0) chunks.push(value.subarray(0, keep));
        total = maxBytes;
        truncated = true;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder("utf-8", { fatal: false }).decode(combined);
  return { text, bytes: total, truncated };
}

async function fetchSafe(urlString, { maxBytes = MAX_HTML_BYTES, fetchImpl = fetch } = {}) {
  let current = validatePublicUrl(urlString);
  const chain = [];
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    // 제한 시간은 응답 헤더뿐 아니라 본문을 읽는 동안에도 적용한다.
    try {
      const res = await fetchImpl(current.href, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,text/plain,text/markdown;q=0.9,*/*;q=0.8",
        },
      });
      chain.push({ url: current.href, status: res.status });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) break;
        if (hop === MAX_REDIRECTS) {
          throw new Error(`Too many redirects (>${MAX_REDIRECTS})`);
        }
        const next = new URL(location, current);
        current = validatePublicUrl(next.href);
        continue;
      }
      const { text, bytes, truncated } = await readTextLimited(res, maxBytes);
      const headers = {};
      for (const [k, v] of res.headers.entries()) headers[k.toLowerCase()] = v;
      return {
        url: current.href,
        status: res.status,
        headers,
        body: text,
        bytes,
        truncated,
        chain,
      };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Redirect ended without response");
}

async function fetchRobots(origin, fetchImpl) {
  const url = `${origin}/robots.txt`;
  try {
    const res = await fetchSafe(url, { maxBytes: MAX_TEXT_BYTES, fetchImpl });
    return readRobots({ url, status: res.status, body: res.body, contentType: res.headers["content-type"] || "" });
  } catch (error) {
    const timeout = error?.name === "AbortError" || error?.name === "TimeoutError";
    return readRobots({ url, error: String(error?.message || error).slice(0, 120), errorKind: timeout ? "timeout" : "network" });
  }
}

function inspectLlms(path, response) {
  if (!response) {
    return { path, status: null, present: false, level: "INFO", detail: t("확인 실패", "Could not fetch") };
  }
  if (response.status === 404 || response.status === 410) {
    return {
      path,
      status: response.status,
      present: false,
      level: "INFO",
      detail: t(`HTTP ${response.status} · 선택 파일 없음`, `HTTP ${response.status} · Optional file not published`),
    };
  }
  if (response.status < 200 || response.status >= 300) {
    return {
      path,
      status: response.status,
      present: false,
      level: "WARN",
      detail: t(`HTTP ${response.status} 응답`, `Returned HTTP ${response.status}`),
    };
  }
  const ct = (response.headers["content-type"] || "").toLowerCase();
  const looksHtml = /text\/html/i.test(ct) || /^\s*<!doctype\s+html|^\s*<html/i.test(response.body);
  if (looksHtml) {
    return {
      path,
      status: response.status,
      present: false,
      level: "WARN",
      detail: t("HTTP 200이지만 Markdown 대신 HTML 페이지를 반환합니다", "Returned HTML instead of Markdown/text"),
    };
  }
  const hasHeading = /^#\s+\S+/m.test(response.body);
  const linkCount = (response.body.match(/\[[^\]]+\]\(https?:\/\/[^)]+\)/g) || []).length;
  return {
    path,
    status: response.status,
    present: true,
    bytes: response.bytes,
    contentType: ct || "text/plain",
    hasHeading,
    linkCount,
    level: hasHeading ? "PASS" : "WARN",
    detail: hasHeading
      ? t(
          `HTTP 200 · ${response.bytes} B · Markdown 제목 확인 · 링크 ${linkCount}개`,
          `HTTP 200 · ${response.bytes} B · Markdown heading found · ${linkCount} links`
        )
      : t(
          `HTTP 200 · ${response.bytes} B · 최상위 # 제목이 없습니다`,
          `HTTP 200 · ${response.bytes} B · Missing top-level # heading`
        ),
  };
}

export async function runWebAudit(inputUrl, { lang = "ko", intent = "index", fetchImpl = fetch } = {}) {
  const locale = lang === "en" ? "en" : "ko";
  const goal = intent === "exclude" ? "exclude" : "index";
  return withLocale(locale, async () => {
    const startUrl = validatePublicUrl(inputUrl);
    const pageRes = await fetchSafe(startUrl.href, { maxBytes: MAX_HTML_BYTES, fetchImpl });
    const finalUrl = new URL(pageRes.url);
    const origin = finalUrl.origin;

    const [robots, llmsRes, llmsFullRes] = await Promise.all([
      fetchRobots(origin, fetchImpl),
      fetchSafe(`${origin}/llms.txt`, { maxBytes: MAX_TEXT_BYTES, fetchImpl }).catch(() => null),
      fetchSafe(`${origin}/llms-full.txt`, { maxBytes: MAX_TEXT_BYTES, fetchImpl }).catch(() => null),
    ]);

    const items = [];
    const pushItem = (category, level, label, detail) => {
      items.push({ category, level, label, detail });
    };

    // 1. Access & Redirects
    if (pageRes.status >= 200 && pageRes.status < 300) {
      pushItem("access", "PASS", t("HTTP 상태 코드", "HTTP status"), `HTTP ${pageRes.status}`);
    } else {
      pushItem("access", "FAIL", t("HTTP 상태 코드", "HTTP status"), t(`HTTP ${pageRes.status} (200 OK 필요)`, `HTTP ${pageRes.status} (expected 200 OK)`));
    }

    if (finalUrl.protocol === "https:") {
      pushItem("access", "PASS", "HTTPS", t("HTTPS로 정상 제공됩니다", "Served over HTTPS"));
    } else {
      pushItem("access", "WARN", "HTTPS", t("HTTP로 제공됩니다. HTTPS 적용을 권장합니다", "Served over HTTP; HTTPS is recommended"));
    }

    const hops = Math.max(0, pageRes.chain.length - 1);
    if (hops === 0) {
      pushItem("access", "PASS", t("리다이렉트", "Redirects"), t("리다이렉트 없음", "No redirects"));
    } else if (hops === 1) {
      pushItem("access", "INFO", t("리다이렉트", "Redirects"), t(`1회 리다이렉트 → ${finalUrl.href}`, `1 redirect → ${finalUrl.href}`));
    } else {
      pushItem("access", "WARN", t("리다이렉트", "Redirects"), t(`${hops}홉 리다이렉트 체인 감지 → ${finalUrl.href}`, `${hops}-hop redirect chain → ${finalUrl.href}`));
    }

    // Parse HTML
    const page = parseHtml(pageRes.body || "");

    // 2. Indexing & Core SEO
    if (page.title && page.title.trim()) {
      const len = page.title.trim().length;
      const lvl = len >= 10 && len <= 70 ? "PASS" : "WARN";
      pushItem("indexing", lvl, t("페이지 제목 (<title>)", "Page title (<title>)"), `${page.title.trim()} (${len}${t("자", " chars")})`);
    } else {
      pushItem("indexing", "FAIL", t("페이지 제목 (<title>)", "Page title (<title>)"), t("<title> 태그가 비어 있습니다", "Missing <title> tag"));
    }

    const desc = page.meta.description?.trim();
    if (desc) {
      pushItem("indexing", "PASS", t("메타 설명 (description)", "Meta description"), `${desc.slice(0, 120)}${desc.length > 120 ? "…" : ""} (${desc.length}${t("자", " chars")})`);
    } else {
      pushItem("indexing", "WARN", t("메타 설명 (description)", "Meta description"), t("meta description이 없습니다", "Missing meta description"));
    }

    if (page.h1.length === 1 && page.h1[0]) {
      pushItem("indexing", "PASS", "<h1>", page.h1[0].slice(0, 100));
    } else if (page.h1.length === 0) {
      pushItem("indexing", "WARN", "<h1>", t("<h1> 제목이 없습니다", "No <h1> heading found"));
    } else {
      pushItem("indexing", "INFO", "<h1>", t(`<h1>이 ${page.h1.length}개 있습니다`, `${page.h1.length} <h1> headings found`));
    }

    const robotsPath = robotsPathFor(finalUrl.href);
    const evaluated = TRACKED_BOTS.map((bot) => ({
      agent: bot.agent,
      role: bot.role,
      label: locale === "ko" ? bot.ko : bot.en,
      ...evaluateRobots(robots, bot.agent, robotsPath),
    }));
    // Fetch API는 반복된 헤더를 쉼표로 합친다. 판정 근거에 원문을 함께 남긴다.
    const xRobots = pageRes.headers["x-robots-tag"] ? [pageRes.headers["x-robots-tag"]] : [];
    const rules = indexingRules(page.metaTags, xRobots, { mergedHeaders: true });
    const indexing = indexingStatus({ rules, intent: goal, headersObserved: true, httpStatus: pageRes.status });
    const crawlBlocked = unreadableExclusions(indexing, evaluated);
    if (crawlBlocked.length) indexing.crawlBlocked = crawlBlocked;
    const indexingText = describeIndexing(indexing, locale);
    const directiveLabel = t("색인 지시자", "Indexing directive");
    for (const block of indexing.blocks) {
      pushItem("indexing", goal === "exclude" ? "INFO" : "FAIL", directiveLabel, describeBlock(block, locale));
    }
    if (indexing.verdict === "open") {
      pushItem("indexing", "PASS", t("색인 허용 (robots / X-Robots-Tag)", "Indexability (robots / X-Robots-Tag)"), t("noindex 차단 지시자 없음", "No noindex directive blocking search engines"));
    } else if (indexing.verdict === "intended-exclusion") {
      if (!crawlBlocked.length) pushItem("indexing", "PASS", t("색인 제외 의도", "Exclusion intent"), indexingText.title);
    } else if (indexing.verdict === "intended-partial" || indexing.verdict === "intended-but-open") {
      pushItem("indexing", "WARN", t("색인 제외 의도", "Exclusion intent"), indexingText.title);
    } else if (indexing.verdict === "unverified") {
      pushItem("indexing", "INFO", directiveLabel, indexingText.title);
    } else if (indexing.verdict === "scope-unverified") {
      pushItem("indexing", "WARN", directiveLabel, indexingText.title);
    }
    if (crawlBlocked.length) pushItem("indexing", "WARN", t("색인 제외 의도", "Exclusion intent"), describeCrawlBlock(crawlBlocked, locale));
    for (const rule of rules) {
      if (!isExclusion(rule.value)) pushItem("indexing", "INFO", directiveLabel, `${rule.source} · ${rule.scope}: ${rule.value}`);
    }

    const linkHeader = parseLinkHeader(pageRes.headers.link, finalUrl.href);
    const canonical = canonicalDeclarations(page, finalUrl.href, linkHeader);
    const canonFindings = [];
    checkCanonical(page, (level, _channel, _item, detail) => canonFindings.push({ level, detail }), finalUrl.href, linkHeader);
    const canonProblems = canonFindings.filter((f) => f.level === "FAIL" || f.level === "WARN");
    if (canonProblems.length) {
      pushItem("indexing", canonProblems.some((f) => f.level === "FAIL") ? "FAIL" : "WARN", "Canonical", canonProblems.map((f) => f.detail).join(" · "));
    } else {
      const sources = [...canonical.html.map((c) => [c.url, "HTML <head>"]), ...canonical.header.map((c) => [c.url, sourceName("http-header", locale)])];
      pushItem("indexing", "PASS", "Canonical", sources.map(([url, source]) => `${url} (${source})`).join(" · "));
    }

    const pageUrl = comparableUrl(finalUrl.href);
    const declarations = pageDeclarations({ html: page.alternates, linkHeader, page: pageUrl });
    const [hreflangFindings] = analyzeHreflang([{
      url: pageUrl, requested: comparableUrl(startUrl.href), status: pageRes.status, declarations,
      noindex: indexing.blocks.some((b) => b.scope === "robots" || b.scope === "googlebot"),
      canonicals: [...new Set([...canonical.html, ...canonical.header].map((c) => c.url && comparableUrl(c.url)).filter(Boolean))],
    }], { singlePage: true });
    const hreflangScope = t("확인 범위: 이 URL 응답의 HTML <head>와 HTTP Link 헤더. 사이트맵과 상대 페이지는 확인하지 않음",
      "Scope: the HTML <head> and HTTP Link header of this response. Sitemaps and counterpart pages were not checked");
    if (!declarations.length) {
      pushItem("indexing", "INFO", "hreflang", `${t("선언 없음 (단일 언어 사이트면 정상)", "No declarations (fine for single-language sites)")} · ${hreflangScope}`);
    } else {
      const clean = pageRes.status === 200 && !hreflangFindings.some((f) => f.level !== "INFO");
      pushItem("indexing", clean ? "PASS" : "INFO", "hreflang", `${summarizeDeclarations(declarations, locale)} · ${hreflangScope}`);
      for (const finding of hreflangFindings) pushItem("indexing", finding.level, finding.item, describeHreflang(finding, locale));
    }

    // 3. robots.txt & AI Crawlers
    const handling = [...new Set(["Googlebot", "Yeti", "Bingbot"].map((agent) => describeRobotsHandling(robots, robotsEngine(agent), locale)))].filter(Boolean).join(" · ");
    const state = robots.fetch.state;
    const inspected = t(`검사 경로 ${robotsPath}`, `Inspected path ${robotsPath}`);
    if (state === "read") {
      const detail = `${describeRobotsFetch(robots, locale)} · ${t(`규칙 그룹 ${robots.groups.length}개`, `${robots.groups.length} rule groups`)} · ${inspected}`;
      pushItem("crawlers", robots.fetch.html ? "WARN" : "PASS", "robots.txt",
        robots.fetch.html ? `${detail} · ${t("HTML로 응답함. text/plain 권장", "Returned HTML. Use text/plain")}` : detail);
      if (robots.sitemaps.length > 0) {
        pushItem("crawlers", "PASS", "Sitemap", robots.sitemaps.join(", "));
      } else {
        pushItem("crawlers", "WARN", "Sitemap", t("robots.txt에 Sitemap 선언이 없습니다", "No Sitemap directive in robots.txt"));
      }
    } else if (state === "no-file") {
      pushItem("crawlers", "INFO", "robots.txt", `${describeRobotsFetch(robots, locale)} · ${inspected} · ${handling}`);
    } else {
      pushItem("crawlers", state === "server-error" ? "FAIL" : "WARN", "robots.txt",
        `${describeRobotsFetch(robots, locale)} · ${inspected} · ${t("봇의 허용·차단 여부 미확인. 이전 캐시와 실제 봇의 접근은 미관측", "Bot access is unverified. Cached copies and actual bot access were not observed")} · ${handling}`);
    }

    const botAccess = (roles, label, allowedText) => {
      const bots = evaluated.filter((b) => roles.includes(b.role));
      const blocked = bots.filter((b) => b.decision === "blocked");
      if (blocked.length) {
        return ["WARN", label, t(`차단된 봇: ${blocked.map((b) => b.agent).join(", ")} (${inspected})`, `Blocked bots: ${blocked.map((b) => b.agent).join(", ")} (${inspected})`)];
      }
      if (bots.some((b) => b.decision === "unknown")) {
        return ["INFO", label, t("미확인 — robots.txt 규칙을 읽지 못해 허용 여부를 판정하지 않았습니다", "Unverified — robots.txt rules were not read, so access was not judged")];
      }
      return ["PASS", label, state === "no-file" ? `${allowedText} · ${t("robots.txt가 없어 제한 규칙 없음", "No restriction rules because robots.txt is missing")} (HTTP ${robots.fetch.status})` : allowedText];
    };
    pushItem("crawlers", ...botAccess(["search", "ai-search"], t("검색·AI 검색 크롤러", "Search & AI search crawlers"),
      t("주요 검색 및 AI 검색 봇이 모두 허용되어 있습니다", "Major search and AI search bots are allowed")));

    // 4. llms.txt & llms-full.txt
    const llms = [inspectLlms("/llms.txt", llmsRes), inspectLlms("/llms-full.txt", llmsFullRes)];
    for (const entry of llms) {
      pushItem("llms", entry.level, entry.path, entry.detail);
    }

    // 5. Social & Messenger Preview (Telegram, Discord, Threads, X, Slack, Kakao, LinkedIn)
    const ogTitle = page.meta["og:title"]?.trim();
    const ogDesc = page.meta["og:description"]?.trim();
    const ogImage = page.meta["og:image"]?.trim();
    const ogUrl = page.meta["og:url"]?.trim();
    const twCard = page.meta["twitter:card"]?.trim();
    const twTitle = page.meta["twitter:title"]?.trim();
    const twDesc = page.meta["twitter:description"]?.trim();
    const twImage = page.meta["twitter:image"]?.trim();
    const themeColor = page.meta["theme-color"]?.trim();

    pushItem("social", ogTitle ? "PASS" : "WARN", "og:title", ogTitle || t("og:title 누락 (텔레그램·디스코드·Threads·카톡 공유 시 제목 깨짐 가능)", "Missing og:title (affects Telegram, Discord, Threads, Slack previews)"));
    pushItem("social", ogDesc ? "PASS" : "WARN", "og:description", ogDesc ? ogDesc.slice(0, 120) : t("og:description 누락", "Missing og:description"));
    if (!ogImage) {
      pushItem("social", "WARN", "og:image", t("og:image 누락 (텔레그램·디스코드·X·카톡 썸네일 미표시)", "Missing og:image (no thumbnail on Telegram, Discord, X, Slack)"));
    } else if (!/^https:\/\//i.test(ogImage)) {
      pushItem("social", "WARN", "og:image", t(`절대 HTTPS URL 권장 (${ogImage}) — 텔레그램·디스코드·X는 상대 경로나 HTTP 이미지에서 깨질 수 있습니다`, `Use an absolute HTTPS URL (${ogImage}) — Telegram, Discord, and X may fail to render relative or HTTP images`));
    } else {
      pushItem("social", "PASS", "og:image", ogImage);
    }
    pushItem("social", ogUrl ? "PASS" : "INFO", "og:url", ogUrl || t("og:url 미설정 (공유 시 canonical/최종 URL 사용)", "og:url not set (falls back to final URL)"));
    pushItem("social", twCard ? "PASS" : "WARN", "twitter:card", twCard || t("twitter:card 미설정 (X·Discord 큰 이미지 카드는 summary_large_image 권장)", "twitter:card not set (use summary_large_image for large X/Discord cards)"));
    pushItem("social", twTitle ? "PASS" : (ogTitle ? "INFO" : "WARN"), "twitter:title", twTitle || (ogTitle ? t("미설정 (og:title로 대체됨)", "Not set (falls back to og:title)") : t("twitter:title 및 og:title 모두 누락", "Missing both twitter:title and og:title")));
    pushItem("social", twImage ? "PASS" : (ogImage ? "INFO" : "WARN"), "twitter:image", twImage || (ogImage ? t("미설정 (og:image로 대체됨)", "Not set (falls back to og:image)") : t("twitter:image 및 og:image 모두 누락", "Missing both twitter:image and og:image")));
    if (twDesc) {
      pushItem("social", "PASS", "twitter:description", twDesc.slice(0, 120));
    }
    pushItem("social", themeColor ? "PASS" : "INFO", "theme-color", themeColor || t("theme-color 미설정 (Discord 임베드 좌측 색상·모바일 브라우저 테마)", "theme-color not set (controls Discord embed accent color)"));
    pushItem("social", ...botAccess(["social"], t("SNS·메신저 크롤러", "Social & messenger crawlers"),
      t("텔레그램·디스코드·Threads·X·Slack·LinkedIn 미리보기 봇 허용", "Telegram, Discord, Threads, X, Slack, and LinkedIn preview bots allowed")));

    // 6. Structured Data (JSON-LD)
    const structuredData = analyzeJsonLd(page.jsonLd);
    if (page.jsonLd.length === 0) {
      pushItem("structuredData", "WARN", "JSON-LD", t("Schema.org JSON-LD 구조화 데이터가 없습니다", "No Schema.org JSON-LD found"));
    }
    for (const block of structuredData.blocks) {
      pushItem("structuredData", block.level, `JSON-LD #${block.index}`, describeBlockResult(block, locale));
    }
    if (structuredData.omittedBlocks) pushItem("structuredData", "INFO", "JSON-LD", describeOmittedBlocks(structuredData.omittedBlocks, locale));

    // 7. Browser, Apple & Search Verification (<head>)
    const htmlSource = pageRes.body || "";
    const viewport = page.meta.viewport?.trim();
    pushItem("platform", viewport ? "PASS" : "WARN", "viewport", viewport || t("meta viewport 누락 (Google 모바일 친화성 필수)", "Missing meta viewport (required for Google mobile-friendliness)"));

    const hasFavicon = page.icons.length > 0 || /<link[^>]+rel=["'][^"']*\bicon\b[^"']*["']/i.test(htmlSource);
    pushItem("platform", hasFavicon ? "PASS" : "WARN", "favicon", hasFavicon ? (page.icons[0] || t("파비콘 선언 확인", "Favicon declared")) : t("link rel=\"icon\" 누락 (Google 검색 결과 및 브라우저 탭 아이콘)", "Missing link rel=\"icon\" (used in Google Search & browser tabs)"));

    const appleIconMatch = htmlSource.match(/<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*>/i);
    const appleHref = appleIconMatch?.[0]?.match(/href=["']([^"']+)["']/i)?.[1];
    pushItem("platform", appleIconMatch ? "PASS" : "INFO", "apple-touch-icon", appleHref || (appleIconMatch ? t("Apple 터치 아이콘 선언 확인", "Apple touch icon declared") : t("미설정 (Safari · iOS 홈 화면 아이콘 권장)", "Not set (recommended for Safari & iOS Home Screen)")));

    const manifestMatch = htmlSource.match(/<link[^>]+rel=["'][^"']*\bmanifest\b[^"']*["'][^>]*>/i);
    const manifestHref = manifestMatch?.[0]?.match(/href=["']([^"']+)["']/i)?.[1];
    pushItem("platform", manifestMatch ? "PASS" : "INFO", "Web Manifest", manifestHref || (manifestMatch ? t("manifest 선언 확인", "Web app manifest declared") : t("link rel=\"manifest\" 미설정 (PWA 선택)", "No link rel=\"manifest\" (optional for PWA)")));

    const verifications = [
      page.meta["google-site-verification"] ? "Google" : null,
      page.meta["naver-site-verification"] ? "Naver" : null,
      page.meta["msvalidate.01"] ? "Bing" : null,
    ].filter(Boolean);
    pushItem(
      "platform",
      verifications.length > 0 ? "PASS" : "INFO",
      t("검색엔진 소유 확인 메타", "Site Verification Meta"),
      verifications.length > 0
        ? t(`감지됨: ${verifications.join(", ")}`, `Detected: ${verifications.join(", ")}`)
        : t("meta 소유 확인 태그 없음 (DNS TXT 또는 HTML 파일 인증 시 정상)", "No meta verification tags (fine if verified via DNS TXT or file)")
    );

    const counts = { PASS: 0, WARN: 0, FAIL: 0, INFO: 0 };
    for (const item of items) counts[item.level] = (counts[item.level] || 0) + 1;
    // 목록에서 생략한 JSON-LD 블록과 색인 지시도 건수와 점수에 포함한다.
    for (const [level, count] of Object.entries(structuredData.omittedLevels ?? {})) counts[level] += count;
    if (indexing.omitted) counts[goal === "exclude" ? "INFO" : "FAIL"] += indexing.omitted;
    const scoredTotal = counts.PASS + counts.WARN + counts.FAIL;
    const score = scoredTotal > 0 ? Math.round(((counts.PASS + counts.WARN * 0.5) / scoredTotal) * 100) : 100;

    return {
      locale,
      checkedAt: new Date().toISOString(),
      inputUrl: startUrl.href,
      finalUrl: finalUrl.href,
      host: finalUrl.host,
      status: pageRes.status,
      counts,
      score,
      items,
      indexing: { ...indexing, ...indexingText, evidence: [...indexing.blocks.map((block) => describeBlock(block, locale)), ...(indexing.omitted ? [`… +${indexing.omitted}`] : [])] },
      robots: { path: robotsPath, fetch: robots.fetch, sitemaps: robots.sitemaps },
      // allowed가 boolean인 봇만 담는다. 규칙을 읽지 못한 봇은 이전 클라이언트가 차단으로 읽지 않게 분리한다.
      crawlerMatrix: evaluated.filter((b) => b.decision !== "unknown"),
      crawlerUnverified: evaluated.filter((b) => b.decision === "unknown"),
      canonical,
      hreflang: {
        ...keptDeclarations(declarations),
        findings: hreflangFindings.map((finding) => (finding.code === "unverified" ? { ...finding, targets: finding.targets.slice(0, 50), total: finding.targets.length } : finding)),
        sourcesRead: ["html", "http-header"], sitemapRead: false,
      },
      structuredData,
      llms,
      preview: {
        title: ogTitle || page.title || finalUrl.host,
        description: ogDesc || desc || "",
        image: ogImage || null,
        url: finalUrl.href,
      },
    };
  });
}

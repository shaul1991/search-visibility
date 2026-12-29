import { reviewPage } from "./content-review.mjs";
export { actionView, contentView } from "./action-plan.mjs";
import { actionPlan, actionView } from "./action-plan.mjs";
import { canonicalDeclarations, describeCanonical, evaluateCanonical } from "./canonical.mjs";
import { findingHelpKey } from "./audit-help.mjs";
import { CI_SEVERITIES, applyCiSeverity, checkCiRules, ciGateSarif, ciPageFindings, evaluateCiGate, scoreCiPages, validateCiRules, validateMinScore } from "./ci-gate.mjs";
import { generateGeoAssets, pageEvidenceFromHtml } from "./generate-assets.mjs";
import { ROADMAP_COPY } from "./roadmap-copy.mjs";
import { CI_GATE_COPY } from "./ci-gate-copy.mjs";
import { verifyCommand } from "./command.mjs";
import { analyzeHreflang, describeHreflang, pageDeclarations, summarizeDeclarations } from "./hreflang.mjs";
import { comparableUrl } from "./link-header.mjs";
import { llmsContentFinding, llmsHttpFinding, llmsPromptLines, localizeLlmsItems } from "./llms-status.mjs";
import { imageEvidence, imageFindings, localizeImageItems } from "./image-content.mjs";
import { describeBlock, describeCrawlBlock, describeIndexing, indexingRules, indexingStatus, isExclusion, unreadableExclusions } from "./index-status.mjs";
import { describePageAccess, normalizePageAccessReport, pageAccessIssue, pageAccessPrompt, PAGE_ACCESS_COPY } from "./page-access.mjs";
import { blockedCrawlers, CRAWLERS, CRAWLER_SCOPE_NOTES, describePrivateAccess, describeRobotsFetch, describeRobotsHandling, evaluateRobots, readRobots, robotsEngine, robotsPathFor } from "./robots.mjs";
import { analyzeJsonLd, describeBlockResult, describeOmittedBlocks, pageFindings } from "./structured-data.mjs";
import { extractSocialPreview } from "./social-preview.mjs";
import { detectFramework, frameworkPromptLine } from "./framework-detect.mjs";
import { botViewPromptLines } from "./bot-view-gap.mjs";

export const SUPPORTED_LANGS = ["en", "ko", "ja", "es", "zh"];

// 웹 체크리스트·CLI와 같은 크롤러 표(robots.mjs의 CRAWLERS)를 용도별로 묶어 판정한다.
const SEARCH_ROLES = ["search", "ai-search", "ai-user", "ai-grounding"];
// AI 수정 프롬프트에서 허용 여부 검토를 요청하는 용도
const REVIEW_ROLES = ["search", "ai-search", "ai-user"];
const SOCIAL_CRAWLER_LABEL = { en: "Social & messenger crawlers", ko: "SNS·메신저 크롤러" };

// 색인 상태 제목. 팝업 상단 배너와 AI 수정 프롬프트가 함께 쓴다.
export const INDEX_TITLES = {
  en: {
    "truncated": "Indexing directives unverified: the page was truncated and no exclusion directive was found in the part that was read",
    "scope-unverified": "Exclusion scope unverified: merged headers do not show whether it applies to one bot or to all",
    "partial-block": "Indexing blocked for some bots: those bots exclude this page",
    "unintended-block": "Indexing blocked: a page meant for search is excluded",
    "confirm-block": "Exclusion directive found: confirm it is intended",
    "intended-exclusion": "Intentionally excluded from search",
    "intended-partial": "Only some bots are excluded: other engines may index this page",
    "intended-but-open": "Intended exclusion is missing: no noindex was found",
    "open": "No exclusion directive found",
    "unverified": "Indexing directives partly unverified",
  },
  ko: {
    "truncated": "색인 지시 미확인: 페이지가 잘려 읽은 범위에서는 제외 지시를 찾지 못했습니다",
    "scope-unverified": "색인 제외 지시의 대상 범위 미확인: 합쳐진 헤더라 특정 봇 전용인지 모든 로봇 대상인지 구분할 수 없습니다",
    "partial-block": "일부 봇 색인 차단: 대상 봇은 이 페이지를 색인에서 제외합니다",
    "unintended-block": "색인 차단: 색인 대상 페이지가 검색에서 제외됩니다",
    "confirm-block": "색인 제외 지시 감지: 의도한 제외인지 확인하세요",
    "intended-exclusion": "의도한 색인 제외",
    "intended-partial": "일부 봇만 제외됨: 다른 검색엔진은 색인할 수 있습니다",
    "intended-but-open": "의도한 제외가 적용되지 않음: noindex를 찾지 못했습니다",
    "open": "색인 제외 지시 없음",
    "unverified": "색인 지시 일부 미확인",
  },
  ja: {
    "truncated": "インデックス指示は未確認: ページが途中で切れ、読み取った範囲では除外指示が見つかりませんでした",
    "scope-unverified": "除外指示の対象範囲が未確認: ヘッダーが結合されており、特定のボット向けか全ロボット向けか判別できません",
    "partial-block": "一部のボットでインデックス拒否: 対象ボットはこのページを除外します",
    "unintended-block": "インデックス拒否: 検索対象のページが除外されています",
    "confirm-block": "除外指示を検出: 意図した除外か確認してください",
    "intended-exclusion": "意図どおり検索から除外",
    "intended-partial": "一部のボットのみ除外: 他の検索エンジンはインデックスできます",
    "intended-but-open": "除外が適用されていません: noindex が見つかりません",
    "open": "除外指示なし",
    "unverified": "インデックス指示は一部未確認",
  },
  es: {
    "truncated": "Directivas de indexación sin verificar: la página se truncó y no se encontró ninguna exclusión en la parte leída",
    "scope-unverified": "Alcance de la exclusión sin verificar: las cabeceras combinadas no indican si afecta a un bot o a todos",
    "partial-block": "Indexación bloqueada para algunos bots: esos bots excluyen esta página",
    "unintended-block": "Indexación bloqueada: una página que debe aparecer está excluida",
    "confirm-block": "Directiva de exclusión detectada: confirma que es intencionada",
    "intended-exclusion": "Excluida de la búsqueda a propósito",
    "intended-partial": "Solo se excluyen algunos bots: otros motores pueden indexarla",
    "intended-but-open": "Falta la exclusión prevista: no se encontró noindex",
    "open": "Sin directivas de exclusión",
    "unverified": "Directivas de indexación parcialmente sin verificar",
  },
  zh: {
    "truncated": "索引指令未确认：页面被截断，在已读取部分中未发现排除指令",
    "scope-unverified": "排除指令的适用范围未确认：响应头已合并，无法区分仅针对某个爬虫还是所有爬虫",
    "partial-block": "部分爬虫被阻止索引：这些爬虫会排除此页面",
    "unintended-block": "索引被阻止：应被收录的页面已被排除",
    "confirm-block": "检测到排除指令：请确认是否有意为之",
    "intended-exclusion": "已按意图从搜索中排除",
    "intended-partial": "仅排除了部分爬虫：其他搜索引擎仍可能收录",
    "intended-but-open": "预期的排除未生效：未发现 noindex",
    "open": "未发现排除指令",
    "unverified": "索引指令部分未确认",
  },
};

function inspectLlms(path, res, lang) {
  const file = { path, status: res?.status || null, redirected: Boolean(res?.redirected) };
  const finding = llmsHttpFinding(file, lang) ?? llmsContentFinding({ ...file, contentType: res.contentType, body: res.body,
    cfMitigated: res.cfMitigated, errorKind: res.errorKind }, lang);
  if (finding) return { ...file, present: false, level: finding.level, detail: finding.detail, ...(finding.reason && { reason: finding.reason }) };
  const isKo = lang === "ko";
  const body = String(res.body || "");
  const hasHeading = /^#\s+\S+/m.test(body);
  const linkCount = (body.match(/\[[^\]]+\]\(https?:\/\/[^)]+\)/g) || []).length;
  return {
    ...file,
    present: true,
    level: hasHeading ? "PASS" : "WARN",
    detail: hasHeading
      ? (isKo ? `HTTP ${file.status} · Markdown 제목 확인 · 링크 ${linkCount}개` : `HTTP ${file.status} · Markdown heading · ${linkCount} links`)
      : (isKo ? `HTTP ${file.status} · 최상위 # 제목 없음` : `HTTP ${file.status} · Missing top-level # heading`),
  };
}

export function isPublicHttpUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.toLowerCase();
    if (!h.includes(".") || h === "localhost" || h.endsWith(".local") || h.endsWith(".localhost")) return false;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
    return true;
  } catch {
    return false;
  }
}

export function isNewerVersion(latest, current) {
  const parse = (v) => String(v || "").replace(/^v/i, "").split("-")[0].split(".").map((n) => Number.parseInt(n, 10) || 0);
  const a = parse(latest);
  const b = parse(current);
  for (let i = 0; i < Math.max(a.length, b.length, 3); i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff > 0) return true;
    if (diff < 0) return false;
  }
  return false;
}

export function extractUrlFromSelection(rawText) {
  const text = String(rawText || "").trim();
  if (!text || text.length > 2048) return null;

  const explicit = text.match(/https?:\/\/[^\s<>"'`)\]]+/i);
  if (explicit) {
    const cleaned = explicit[0].replace(/[.,;:!?]+$/, "");
    try {
      const u = new URL(cleaned);
      if (u.protocol === "https:" || u.protocol === "http:") return u.href;
    } catch {}
  }

  const domainMatch = text.match(/(?:^|[\s(])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}(?:\/[^\s<>"'`)\]]*)?)/i);
  if (domainMatch) {
    const cleaned = domainMatch[1].replace(/[.,;:!?]+$/, "");
    try {
      const u = new URL(`https://${cleaned}`);
      if (u.hostname.includes(".")) return u.href;
    } catch {}
  }
  return null;
}

function inspectPageIndexing(snapshot, evaluated, goal, locale, push) {
  const isKo = locale === "ko";
  const title = String(snapshot.title || "").trim();
  if (!title) {
    push("indexing", "FAIL", "<title>", isKo ? "<title>이 비어 있습니다" : "Missing <title>");
  } else {
    const lvl = title.length >= 10 && title.length <= 70 ? "PASS" : "WARN";
    push("indexing", lvl, "<title>", `${title} (${title.length}${isKo ? "자" : " chars"})`);
  }

  const desc = String(snapshot.meta?.description || "").trim();
  push("indexing", desc ? "PASS" : "WARN", "description", desc ? `${desc.slice(0, 100)}${desc.length > 100 ? "…" : ""}` : (isKo ? "meta description 누락" : "Missing meta description"));

  const h1Count = snapshot.h1Count || 0;
  if (h1Count === 1) push("indexing", "PASS", "<h1>", snapshot.firstH1 || "1 heading");
  else if (h1Count === 0) push("indexing", "WARN", "<h1>", isKo ? "<h1> 제목이 없습니다" : "No <h1> heading");
  else push("indexing", "INFO", "<h1>", isKo ? `<h1>이 ${h1Count}개 있습니다` : `${h1Count} <h1> headings`);

  // 현재 탭은 렌더링된 DOM만 본다. 원 응답의 상태 코드와 헤더는 관측하지 않는다.
  const indexingMeta = snapshot.metaTags ?? Object.entries(snapshot.meta ?? {}).map(([name, content]) => ({ name, content }));
  const rules = indexingRules(indexingMeta, []);
  const indexing = indexingStatus({ rules, intent: goal, headersObserved: false });
  const crawlBlocked = unreadableExclusions(indexing, evaluated);
  if (crawlBlocked.length) indexing.crawlBlocked = crawlBlocked;
  const indexingText = describeIndexing(indexing, locale);
  const directiveLabel = isKo ? "색인 지시자" : "Indexing directive";
  for (const block of indexing.blocks) {
    push("indexing", goal === "exclude" ? "INFO" : "FAIL", "meta robots", describeBlock(block, locale));
  }
  if (crawlBlocked.length) push("indexing", "WARN", directiveLabel, describeCrawlBlock(crawlBlocked, locale));
  if (indexing.verdict === "intended-exclusion") {
    if (!crawlBlocked.length) push("indexing", "PASS", directiveLabel, indexingText.title);
  }
  else if (indexing.verdict === "intended-partial") push("indexing", "WARN", directiveLabel, indexingText.title);
  else if (indexing.verdict === "unverified") {
    push("indexing", "INFO", directiveLabel, isKo ? "DOM의 robots 메타에서 noindex 없음 · X-Robots-Tag 헤더 미관측" : "No noindex in DOM robots meta · X-Robots-Tag header not observed");
  }
  for (const rule of rules) {
    if (!isExclusion(rule.value)) push("indexing", "INFO", directiveLabel, `${rule.source} · ${rule.scope}: ${rule.value}`);
  }

  // CLI·웹과 같은 canonical 판정. HTTP Link 헤더는 관측하지 않으므로 DOM에 선언이 없으면 판정을 보류한다.
  const links = snapshot.canonicalLinks ?? (snapshot.canonicals ?? (snapshot.canonical ? [snapshot.canonical] : []))
    .map((href) => ({ href, inHead: true }));
  const canonical = evaluateCanonical({ links, baseHref: snapshot.baseHref ?? snapshot.baseUrl ?? null, pageUrl: snapshot.url });
  const unobserved = isKo ? "HTTP Link 헤더 미관측" : "HTTP Link header not observed";
  const canonicalProblems = canonical.findings.filter((finding) => finding.level === "FAIL" || finding.level === "WARN");
  if (!links.length) {
    push("indexing", "INFO", "canonical", `${isKo ? 'DOM에 rel="canonical" 없음' : 'No rel="canonical" in the DOM'} · ${unobserved}`);
  } else if (canonicalProblems.length) {
    push("indexing", canonicalProblems.some((finding) => finding.level === "FAIL") ? "FAIL" : "WARN", "canonical",
      canonicalProblems.map((finding) => describeCanonical(finding, locale)).join(" · "));
  } else {
    push("indexing", "PASS", "canonical", `${canonical.target} (DOM · ${unobserved})`);
  }

  const scope = isKo ? "확인 범위: 현재 탭 DOM. HTTP Link 헤더·사이트맵·상대 페이지는 미관측" : "Scope: current tab DOM. HTTP Link header, sitemaps and counterpart pages not observed";
  const pageUrl = comparableUrl(snapshot.url);
  const declarations = pageDeclarations({ html: snapshot.alternates ?? [], page: pageUrl });
  // 웹 감사와 같이 선언한 canonical을 모두 넘겨, 대표 URL이 충돌해도 다른 언어를 가리키면 지적한다.
  const declared = canonicalDeclarations({ canonicalLinks: links, baseHref: snapshot.baseHref ?? snapshot.baseUrl ?? null }, snapshot.url);
  const canonicals = [...new Set([...declared.html, ...declared.header].map((entry) => entry.url && comparableUrl(entry.url)).filter(Boolean))];
  const noindex = indexing.blocks.some((block) => block.scope === "robots" || block.scope === "googlebot");
  const [hreflangFindings] = analyzeHreflang([{ url: pageUrl, requested: pageUrl, status: 200, noindex, declarations, canonicals }], { singlePage: true });
  if (declarations.length) {
    const clean = !hreflangFindings.some((finding) => finding.level !== "INFO");
    push("indexing", clean ? "PASS" : "INFO", "hreflang", `${summarizeDeclarations(declarations, locale)} · ${scope}`);
    for (const finding of hreflangFindings) push("indexing", finding.level, finding.item, describeHreflang(finding, locale));
  } else if (snapshot.hreflangs?.length) {
    push("indexing", "INFO", "hreflang", `${snapshot.hreflangs.length} (${snapshot.hreflangs.slice(0, 6).join(", ")}) · ${scope}`);
  } else {
    push("indexing", "INFO", "hreflang", `${isKo ? "DOM <head>에서 hreflang 선언을 찾지 못함" : "No hreflang declarations found in the DOM <head>"} · ${scope}`);
  }

  return { indexing, indexingText, declared, hreflang: { declarations, findings: hreflangFindings, sourcesRead: ["dom"], sitemapRead: false } };
}

function inspectPageMetadata(snapshot, isLocal, locale, push) {
  const isKo = locale === "ko";
  // Social & Messenger Preview
  const ogTitle = String(snapshot.meta?.["og:title"] || "").trim();
  const ogDesc = String(snapshot.meta?.["og:description"] || "").trim();
  const ogImage = String(snapshot.meta?.["og:image"] || "").trim();
  const twCard = String(snapshot.meta?.["twitter:card"] || "").trim();
  const twTitle = String(snapshot.meta?.["twitter:title"] || "").trim();
  const twImage = String(snapshot.meta?.["twitter:image"] || "").trim();
  const themeColor = String(snapshot.meta?.["theme-color"] || "").trim();

  push("social", ogTitle ? "PASS" : "WARN", "og:title", ogTitle || (isKo ? "og:title 누락" : "Missing og:title"));
  push("social", ogDesc ? "PASS" : "WARN", "og:description", ogDesc ? ogDesc.slice(0, 100) : (isKo ? "og:description 누락" : "Missing og:description"));
  if (!ogImage) {
    push("social", "WARN", "og:image", isKo ? "og:image 누락 (텔레그램·디스코드·카톡 썸네일 미표시)" : "Missing og:image");
  } else if (!/^https:\/\//i.test(ogImage) && !isLocal) {
    push("social", "WARN", "og:image", isKo ? `절대 HTTPS URL 권장 (${ogImage})` : `Absolute HTTPS URL recommended (${ogImage})`);
  } else {
    push("social", "PASS", "og:image", ogImage);
  }
  push("social", twCard ? "PASS" : "WARN", "twitter:card", twCard || (isKo ? "미설정 (summary_large_image 권장)" : "Not set (summary_large_image recommended)"));
  push("social", twTitle ? "PASS" : (ogTitle ? "INFO" : "WARN"), "twitter:title", twTitle || (ogTitle ? (isKo ? "og:title로 대체됨" : "Falls back to og:title") : (isKo ? "twitter:title 누락" : "Missing twitter:title")));
  push("social", twImage ? "PASS" : (ogImage ? "INFO" : "WARN"), "twitter:image", twImage || (ogImage ? (isKo ? "og:image로 대체됨" : "Falls back to og:image") : (isKo ? "twitter:image 누락" : "Missing twitter:image")));
  push("social", themeColor ? "PASS" : "INFO", "theme-color", themeColor || (isKo ? "미설정 (Discord 임베드 색상)" : "Not set (Discord embed accent)"));

  // Browser, Apple & Search Verification
  const viewport = String(snapshot.meta?.viewport || "").trim();
  push("platform", viewport ? "PASS" : "WARN", "viewport", viewport || (isKo ? "meta viewport 누락 (Google 모바일 필수)" : "Missing meta viewport"));
  push("platform", snapshot.favicon ? "PASS" : "WARN", "favicon", snapshot.favicon || (isKo ? "link rel=\"icon\" 누락" : "Missing link rel=\"icon\""));
  push("platform", snapshot.appleTouchIcon ? "PASS" : "INFO", "apple-touch-icon", snapshot.appleTouchIcon || (isKo ? "미설정 (Safari·iOS 아이콘 권장)" : "Not set (Safari/iOS icon)"));
  push("platform", snapshot.manifest ? "PASS" : "INFO", "Web Manifest", snapshot.manifest || (isKo ? "link rel=\"manifest\" 미설정" : "No link rel=\"manifest\""));
  const verifications = [
    snapshot.meta?.["google-site-verification"] ? "Google" : null,
    snapshot.meta?.["naver-site-verification"] ? "Naver" : null,
    snapshot.meta?.["msvalidate.01"] ? "Bing" : null,
    snapshot.meta?.["baidu-site-verification"] ? "Baidu" : null,
    snapshot.meta?.["yandex-verification"] ? "Yandex" : null,
  ].filter(Boolean);
  push(
    "platform",
    verifications.length ? "PASS" : "INFO",
    isKo ? "검색엔진 소유 확인 메타" : "Site Verification Meta",
    verifications.length ? verifications.join(", ") : (isKo ? "meta 태그 없음 (DNS/파일 인증 시 정상)" : "None (ok if verified via DNS/file)")
  );

  // JSON-LD
  const jsonLdBlocks = snapshot.jsonLd || [];
  const structuredData = analyzeJsonLd(jsonLdBlocks);
  for (const block of structuredData.blocks) {
    push("structuredData", block.level, `JSON-LD #${block.index}`, describeBlockResult(block, locale));
  }
  if (structuredData.omittedBlocks) push("structuredData", "INFO", "JSON-LD", describeOmittedBlocks(structuredData.omittedBlocks, locale));
  for (const finding of pageFindings(structuredData, jsonLdBlocks.length, locale)) push("structuredData", finding.level, finding.item, finding.detail);

  return structuredData;
}

function countItems(items) {
  const counts = { PASS: 0, WARN: 0, FAIL: 0, INFO: 0 };
  for (const item of items) counts[item.level] = (counts[item.level] || 0) + 1;
  return counts;
}

export function evaluateSelectedAudit(response, targetUrl, lang = "en") {
  const data = normalizePageAccessReport(response, lang);
  const status = data.status ?? data.indexing?.httpStatus;
  return {
    actions: data.actions,
    contentReview: data.pageAccess ? undefined : data.contentReview,
    locale: lang,
    url: data.finalUrl || targetUrl, status, host: data.host, isPublic: true, score: data.score, counts: data.counts, items: data.items && localizeImageItems(data.items, data.images, lang),
    ...(data.images && { images: data.images }),
    ciRules: data.ciRules, ciScore: data.ciScore, generation: data.generation, renderingEvidence: data.renderingEvidence,
    crawlerMatrix: data.crawlerMatrix, crawlerUnverified: data.crawlerUnverified, llms: data.llms, indexing: data.indexing,
    robots: data.robots, canonical: data.canonical, hreflang: data.hreflang, structuredData: data.structuredData,
    ...(data.preview && { preview: data.preview }),
    ...(data.framework && { framework: data.framework }),
    truncated: data.truncated, ...(data.pageAccess && { pageAccess: data.pageAccess }),
  };
}

export function evaluatePageSnapshot(snapshot, lang = "en", { intent = "index", failOn, minScore, severity, sarif, generation } = {}) {
  const selectedRules = failOn === undefined ? [] : validateCiRules(failOn);
  if (severity !== undefined) {
    if (!CI_SEVERITIES.includes(severity)) throw new Error("Invalid CI severity.");
    minScore ??= 80;
  }
  if (minScore !== undefined) validateMinScore(minScore);
  if (sarif && !selectedRules.length && minScore === undefined) throw new Error("SARIF requires a CI gate.");
  const isKo = lang === "ko";
  const locale = isKo ? "ko" : "en";
  const goal = intent === "exclude" ? "exclude" : "index";
  const pageAccess = pageAccessIssue({ challengeDom: snapshot.challengeDom });
  const urlObj = new URL(snapshot.url);
  const items = [];
  const push = (category, level, label, detail, checkId = findingHelpKey({ category, label })) => {
    items.push({ category, level, label, detail, checkId });
  };

  // Access
  const isLocal = !isPublicHttpUrl(snapshot.url);
  if (urlObj.protocol === "https:") {
    push("access", "PASS", "HTTPS", isKo ? "HTTPS로 제공됩니다" : "Served over HTTPS");
  } else if (isLocal) {
    push("access", "INFO", "Localhost / Dev", isKo ? `로컬 개발 URL 점검 중 (${urlObj.host})` : `Auditing local dev URL (${urlObj.host})`);
  } else {
    push("access", "WARN", "HTTPS", isKo ? "HTTP로 제공됩니다. HTTPS를 권장합니다" : "Served over HTTP; HTTPS recommended");
  }
  if (pageAccess) {
    const accessCopy = PAGE_ACCESS_COPY[lang] ?? PAGE_ACCESS_COPY.en;
    push("access", "WARN", accessCopy.scoreUnavailable, describePageAccess(pageAccess, lang), "access");
  }

  const response = snapshot.robots ?? {};
  const robots = readRobots({
    url: `${urlObj.origin}/robots.txt`, status: response.status || null, body: response.body, contentType: response.contentType,
    errorKind: response.status ? null : response.errorKind || "network", pageAccess, cfMitigated: response.cfMitigated,
  });
  const robotsPath = robotsPathFor(snapshot.url);
  const evaluated = CRAWLERS.map((bot) => ({
    agent: bot.agent,
    role: bot.role,
    level: bot.level,
    label: isKo ? bot.ko : bot.en,
    ...(bot.labels && { labels: bot.labels }),
    ...evaluateRobots(robots, bot.agent, robotsPath),
  }));
  const content = pageAccess ? null : inspectPageIndexing(snapshot, evaluated, goal, locale, push);
  const images = !pageAccess && typeof snapshot.bodyHtml === "string" ? imageEvidence(snapshot.bodyHtml, { bodyComplete: !snapshot.bodyTruncated }) : undefined;
  for (const { level, label, detail, checkId } of imageFindings(images, lang)) push("indexing", level, label, detail, checkId);
  const indexing = content?.indexing ?? indexingStatus({ rules: [], intent: goal, headersObserved: false, bodyComplete: false });

  // robots.txt & Crawlers
  const handling = [...new Set(["Googlebot", "Yeti", "Bingbot"].map((agent) => describeRobotsHandling(robots, robotsEngine(agent), locale)))].filter(Boolean).join(" · ");
  const inspected = isKo ? `검사 경로 ${robotsPath}` : `Inspected path ${robotsPath}`;
  const state = robots.fetch.state;
  if (state === "read") {
    push("crawlers", robots.fetch.html ? "WARN" : "PASS", "robots.txt", `${describeRobotsFetch(robots, locale)} · ${robots.groups.length} ${isKo ? "규칙 그룹" : "groups"} · ${inspected}`);
    if (robots.sitemaps.length > 0) {
      push("crawlers", "PASS", "Sitemap", robots.sitemaps.join(", "));
    } else {
      push("crawlers", "WARN", "Sitemap", isKo ? "robots.txt에 Sitemap 선언 없음" : "No Sitemap in robots.txt");
    }
  } else if (state === "no-file") {
    push("crawlers", "INFO", "robots.txt", `${describeRobotsFetch(robots, locale)} · ${inspected} · ${handling}`);
  } else {
    push("crawlers", state === "server-error" ? "FAIL" : "WARN", "robots.txt",
      `${describeRobotsFetch(robots, locale)} · ${inspected} · ${isKo ? "봇의 허용·차단 여부 미확인. 이전 캐시와 실제 봇의 접근은 미관측" : "Bot access is unverified. Cached copies and actual bot access were not observed"} · ${handling}`);
  }

  // 차단 수준은 공용 표를 따른다. 학습용(INFO) 봇의 차단은 문제로 세지 않는다.
  // CLI·웹과 같이 색인 대상이 아닌 noindex 페이지의 * 차단은 공개 의도 확인으로 안내한다.
  const privatePage = goal !== "index" && indexing.blocks.some((block) => block.scope === "robots");
  const botAccess = (category, roles, label, allowedText) => {
    const blocked = blockedCrawlers(evaluated, roles, { privatePage });
    if (blocked.level) {
      push(category, blocked.level, label, `${isKo ? "차단된 봇" : "Blocked bots"}: ${blocked.agents.join(", ")} (${inspected})`);
    } else if (blocked.privateAgents.length) {
      push(category, "INFO", label, `${describePrivateAccess(blocked.privateAgents, locale)} (${inspected})`);
    } else if (evaluated.some((bot) => roles.includes(bot.role) && bot.decision === "unknown")) {
      push(category, "INFO", label, isKo ? "미확인 — robots.txt 규칙을 읽지 못해 허용 여부를 판정하지 않았습니다" : "Unverified — robots.txt rules were not read, so access was not judged");
    } else {
      push(category, "PASS", label, state === "no-file"
        ? `${allowedText} · ${isKo ? "robots.txt가 없어 제한 규칙 없음" : "No restriction rules because robots.txt is missing"} (HTTP ${robots.fetch.status})`
        : allowedText);
    }
  };
  botAccess("crawlers", SEARCH_ROLES, isKo ? "검색·AI 검색 크롤러" : "Search & AI search crawlers",
    isKo ? "점검한 검색·AI 검색·AI 사용자 요청·AI 그라운딩 봇이 모두 허용되어 있습니다" : "Checked search, AI search, AI user-request and AI grounding bots are allowed");
  botAccess("social", ["social"], SOCIAL_CRAWLER_LABEL[locale],
    isKo ? "텔레그램·디스코드·Threads·X·Slack·LinkedIn 미리보기 봇 허용" : "Telegram, Discord, Threads, X, Slack, and LinkedIn preview bots allowed");
  push("access", "INFO", isKo ? "HTTP 상태·응답 헤더" : "HTTP status & headers", isKo ? "미관측 — 현재 탭은 DOM만 확인합니다. 선택 URL 또는 웹 감사를 사용하세요" : "Not observed. The current tab audit reads the DOM only; audit the URL on the web to check them");

  // llms.txt
  const llms = [
    inspectLlms("/llms.txt", snapshot.llmsTxt, lang),
    inspectLlms("/llms-full.txt", snapshot.llmsFullTxt, lang),
  ];
  for (const l of llms) push("llms", l.level, l.path, l.detail);

  const structuredData = pageAccess ? undefined : inspectPageMetadata(snapshot, isLocal, locale, push);
  const counts = countItems(items);
  // 목록에서 생략한 JSON-LD 블록과 색인 지시도 건수와 점수에 포함한다.
  for (const [level, count] of Object.entries(structuredData?.omittedLevels ?? {})) counts[level] += count;
  if (indexing.omitted) counts[goal === "exclude" ? "INFO" : "FAIL"] += indexing.omitted;
  const scored = counts.PASS + counts.WARN + counts.FAIL;
  const score = pageAccess ? null : scored > 0 ? Math.round(((counts.PASS + counts.WARN * 0.5) / scored) * 100) : 100;
  const ciRules = checkCiRules({ indexing, canonical: content?.declared, crawlers: evaluated, pageAccess });
  const ciPages = [{ target: snapshot.url, ciRules }];
  const ciScore = scoreCiPages(ciPages);
  let ciGate = selectedRules.length || minScore !== undefined
    ? evaluateCiGate(selectedRules, ciPages, { minScore, score: ciScore, auditError: Boolean(pageAccess) }) : undefined;
  if (severity) ciGate = applyCiSeverity(ciGate, ciPageFindings({ url: snapshot.url, items }), severity, Boolean(pageAccess));
  const drafts = !pageAccess && generation && generateGeoAssets({ ...generation, robots, pages: snapshot.draftHtml
    ? [pageEvidenceFromHtml(snapshot.draftHtml, snapshot.url, { headersObserved: false, bodyComplete: !snapshot.draftTruncated })]
    : [] });

  const preview = pageAccess ? undefined : extractSocialPreview({
    url: snapshot.url,
    title: snapshot.title,
    meta: snapshot.meta,
    favicon: snapshot.favicon,
  });
  const framework = pageAccess ? null : detectFramework({
    html: snapshot.draftHtml || "",
    meta: snapshot.meta,
    domHints: snapshot.domHints || null,
  });

  return {
    locale: lang,
    ...(drafts && snapshot.draftHtml && {contentReview:reviewPage({url:snapshot.url,html:snapshot.draftHtml,bodyComplete:!snapshot.draftTruncated})}),
    actions: actionPlan({pageAccess, indexing, canonical: content?.declared, ciRules, structuredData, page:{title:snapshot.title, meta:snapshot.meta, h1:[snapshot.firstH1]}}),
    url: snapshot.url,
    host: urlObj.host,
    isPublic: !isLocal,
    score,
    ...(pageAccess && { pageAccess }),
    counts,
    items,
    ciRules,
    ciScore,
    ...(ciGate && { ciGate }),
    ...(sarif && { sarif: ciGateSarif(ciGate) }),
    ...(drafts && { generation: drafts }),
    ...(preview && { preview }),
    ...(framework && { framework }),
    ...(images && { images }),
    ...(!pageAccess && Number.isSafeInteger(snapshot.visibleBodyChars) && { renderedEvidence: {
      title: snapshot.title?.trim().replace(/\s+/gu, " ").slice(0, 240) || null,
      description: snapshot.meta?.description?.trim().replace(/\s+/gu, " ").slice(0, 400) || null,
      jsonLdBlocks: snapshot.jsonLd?.length ?? 0, jsonLdTypes: structuredData.types.slice(0, 40),
      bodyChars: snapshot.visibleBodyChars, bodyComplete: true,
    } }),
    headersObserved: false,
    indexing: { ...indexing, ...content?.indexingText },
    robots: { path: robotsPath, fetch: robots.fetch, sitemaps: robots.sitemaps, scopeNote: CRAWLER_SCOPE_NOTES[locale] },
    crawlerMatrix: evaluated.filter((bot) => bot.decision !== "unknown"),
    crawlerUnverified: evaluated.filter((bot) => bot.decision === "unknown"),
    ...(content && { hreflang: content.hreflang, structuredData }),
    llms,
  };
}

export function buildExtensionPrompt(report, overrides = {}, lang = "en", ciGate = report.ciGate, botViewGap = null) {
  const verifyCmd = verifyCommand(report.url, lang, report.indexing?.intent === "exclude", ciGate?.rules, ciGate?.minScore, ciGate?.severity);
  if (report.pageAccess) return pageAccessPrompt(report.url, report.pageAccess, lang, verifyCmd);
  const llms = report.llms ?? [];
  const issues = localizeLlmsItems(report.items || [], llms, lang).filter((i) => i.level === "FAIL" || i.level === "WARN");
  const toAllow = [];
  const toBlock = [];
  for (const b of (report.crawlerMatrix || [])) {
    // 미확인(allowed: null) 상태는 허용·차단 변경 요청으로 바꾸지 않는다.
    if (typeof b.allowed !== "boolean") continue;
    if (Object.prototype.hasOwnProperty.call(overrides, b.agent) && overrides[b.agent] !== b.allowed) {
      if (overrides[b.agent]) toAllow.push(b.agent);
      else toBlock.push(b.agent);
    }
  }
  const hasChanges = toAllow.length + toBlock.length > 0;
  const blockedBots = blockedCrawlers(report.crawlerMatrix ?? [], REVIEW_ROLES).agents;
  const llmsHints = llmsPromptLines(llms, lang);

  const P = {
    en: {
      ambiguous: "(scope unverified: merged headers, so it may apply to all robots)",
      evidence: "Indexing exclusion evidence: ",
      excluded: "This page is intentionally excluded from search. Keep existing exclusion directives. If no noindex for all robots is present or it could not be observed, add it or confirm it in the response headers. The verification below should report no exclusion-intent warning (--fail-on-findings does not fail on warnings).",
      partial: "Intended exclusion is not fully applied: ",
      unverified: "robots.txt could not be read, so crawler access is unverified. Do not change robots.txt allow/block rules based on this; make robots.txt readable first and re-audit. State: ",
      headers: "HTTP status and response headers were not observed in the current tab audit.",
      intro: `Audit and improve search & AI visibility for ${report.url} (score: ${report.score}/100, FAIL ${report.counts.FAIL}, WARN ${report.counts.WARN}).`,
      robots: "Update robots.txt with my selected crawler permissions:",
      allow: "- Allow (Allow: /): ",
      block: "- Block (Disallow: /): ",
      fix: "Fix these detected issues in the codebase:",
      clean: "Single-page checks passed with 0 FAIL/WARN. Run a deeper site-wide audit:",
      after: "After edits, re-verify with:",
      bots: "- Review robots.txt: these search, AI search and AI user-request bots are blocked: ",
    },
    ko: {
      ambiguous: "(대상 범위 미확인: 합쳐진 헤더라 모든 로봇 대상일 수 있음)",
      evidence: "색인 제외 근거: ",
      excluded: "이 페이지는 의도적으로 검색에서 제외한 페이지야. 기존 제외 지시는 유지해. 모든 로봇 대상 noindex가 없거나 관측되지 않았으면 추가하거나 응답 헤더로 확인해. 아래 재검증에서 색인 제외 의도 경고가 없어야 해(--fail-on-findings는 경고로 실패하지 않아).",
      partial: "의도한 색인 제외가 완전히 적용되지 않았어: ",
      unverified: "robots.txt를 읽지 못해 크롤러 허용 여부가 미확인이야. 이 결과를 근거로 robots.txt의 허용·차단 규칙을 바꾸지 말고, robots.txt가 읽히도록 먼저 확인한 뒤 다시 점검해. 상태: ",
      headers: "현재 탭 점검에서는 HTTP 상태 코드와 응답 헤더를 관측하지 않았어.",
      intro: `${report.url} 페이지의 검색·AI 가시성을 개선해 줘 (점수: ${report.score}/100, FAIL ${report.counts.FAIL}건, WARN ${report.counts.WARN}건).`,
      robots: "토글로 선택한 크롤러 정책에 맞게 robots.txt를 수정해 줘:",
      allow: "- 허용 (Allow: /): ",
      block: "- 차단 (Disallow: /): ",
      fix: "발견된 문제를 코드베이스에서 수정해 줘:",
      clean: "단일 페이지 진단은 FAIL/WARN 0건으로 통과했어. 전체 사이트를 더 깊게 점검해 줘:",
      after: "수정 후 아래 명령으로 재검증해 줘:",
      bots: "- robots.txt 확인: 현재 차단된 검색·AI 검색·AI 사용자 요청 봇의 허용 여부를 검토해 줘: ",
    },
    ja: {
      ambiguous: "（対象範囲は未確認: 結合されたヘッダーのため全ロボット向けの可能性があります）",
      evidence: "インデックス除外の根拠: ",
      excluded: "このページは意図的に検索から除外しています。既存の除外指示は維持してください。全ロボット向けの noindex がない、または観測できなかった場合は追加するか、応答ヘッダーで確認してください。下の再検証で除外意図の警告が出ないことを確認してください（--fail-on-findings は警告では失敗しません）。",
      partial: "意図した除外が完全には適用されていません: ",
      unverified: "robots.txt を読み取れなかったため、クローラーの許可状況は未確認です。この結果を根拠に robots.txt の許可・ブロック規則を変更せず、まず robots.txt を読み取れる状態にして再診断してください。状態: ",
      headers: "現在のタブの診断では HTTP ステータスと応答ヘッダーを観測していません。",
      intro: `${report.url} の検索・AI可視性を改善してください（スコア: ${report.score}/100、FAIL ${report.counts.FAIL}、WARN ${report.counts.WARN}）。`,
      robots: "選択したクローラー設定に合わせて robots.txt を更新してください:",
      allow: "- 許可 (Allow: /): ",
      block: "- ブロック (Disallow: /): ",
      fix: "検出された問題をコードベースで修正してください:",
      clean: "単一ページ診断は FAIL/WARN 0件でした。サイト全体を監査してください:",
      after: "修正後、次のコマンドで再検証してください:",
      bots: "- robots.txt を確認: 現在ブロックされている検索・AI検索・AIユーザーリクエストのボット: ",
    },
    es: {
      ambiguous: "(alcance sin verificar: cabeceras combinadas; puede afectar a todos los robots)",
      evidence: "Evidencia de exclusión de indexación: ",
      excluded: "Esta página está excluida de la búsqueda a propósito. Conserva las directivas de exclusión existentes. Si no hay un noindex para todos los robots o no se pudo observar, añádelo o confírmalo en las cabeceras de respuesta. La verificación siguiente no debe mostrar avisos sobre la intención de exclusión (--fail-on-findings no falla por avisos).",
      partial: "La exclusión prevista no se aplica por completo: ",
      unverified: "No se pudo leer robots.txt, así que el acceso de los rastreadores está sin verificar. No cambies reglas de permitir/bloquear en robots.txt por este resultado; primero haz que robots.txt se pueda leer y vuelve a auditar. Estado: ",
      headers: "La auditoría de la pestaña actual no observó el estado HTTP ni las cabeceras de respuesta.",
      intro: `Mejora la visibilidad en búsqueda e IA de ${report.url} (puntuación: ${report.score}/100, FAIL ${report.counts.FAIL}, WARN ${report.counts.WARN}).`,
      robots: "Actualiza robots.txt con mis permisos seleccionados:",
      allow: "- Permitir (Allow: /): ",
      block: "- Bloquear (Disallow: /): ",
      fix: "Corrige estos problemas en el repositorio:",
      clean: "La página pasó con 0 FAIL/WARN. Ejecuta una auditoría completa:",
      after: "Tras los cambios, verifica con:",
      bots: "- Revisa robots.txt: estos bots de búsqueda, búsqueda con IA y solicitudes de usuarios están bloqueados: ",
    },
    zh: {
      ambiguous: "（适用范围未确认：响应头已合并，可能适用于所有爬虫）",
      evidence: "索引排除依据: ",
      excluded: "此页面是有意从搜索中排除的。请保留现有的排除指令。如果没有针对所有爬虫的 noindex 或未能观测到，请添加或在响应头中确认。下面的复检不应出现排除意图警告（--fail-on-findings 不会因警告而失败）。",
      partial: "预期的排除尚未完全生效: ",
      unverified: "无法读取 robots.txt，因此爬虫放行状态未确认。请勿据此修改 robots.txt 的允许/禁止规则；应先让 robots.txt 可以读取，然后重新检测。状态: ",
      headers: "当前标签页检测未观测 HTTP 状态码和响应头。",
      intro: `请优化 ${report.url} 的搜索与 AI 可见性（评分: ${report.score}/100，FAIL ${report.counts.FAIL}，WARN ${report.counts.WARN}）。`,
      robots: "请按我选择的爬虫开关更新 robots.txt:",
      allow: "- 允许 (Allow: /): ",
      block: "- 禁止 (Disallow: /): ",
      fix: "请在代码库中修复以下问题:",
      clean: "单页体检已 0 FAIL/WARN 通过，请进行全站深度审计:",
      after: "修改后请运行以下命令复检:",
      bots: "- 检查 robots.txt：以下搜索、AI 搜索和 AI 用户请求爬虫当前被禁止: ",
    },
  };

  const t = P[lang] || P.en;
  const lines = [t.intro, "", CRAWLER_SCOPE_NOTES[lang] || CRAWLER_SCOPE_NOTES.en];
  const fwLine = frameworkPromptLine(report.framework, lang);
  if (fwLine) lines.push(fwLine);
  const indexing = report.indexing;
  if (indexing?.blocks?.length) {
    for (const block of indexing.blocks) lines.push(`${t.evidence}${block.source} · ${block.scope}: ${block.directive} (${block.raw})${block.ambiguous ? ` ${t.ambiguous}` : ""}`);
    if (indexing.omitted) lines.push(`${t.evidence}… +${indexing.omitted}`);
  }
  if (indexing?.intent === "exclude") lines.push(t.excluded);
  if (indexing?.verdict === "intended-partial" || indexing?.verdict === "intended-but-open") {
    lines.push(t.partial + (INDEX_TITLES[lang] ?? INDEX_TITLES.en)[indexing.verdict]);
  }
  if (report.crawlerUnverified?.length) {
    const fetched = report.robots?.fetch;
    lines.push(`${t.unverified}${fetched ? `${fetched.state}${fetched.status ? ` (HTTP ${fetched.status})` : ""}` : "unknown"}`);
  }
  if (report.headersObserved === false) lines.push(t.headers);
  if (lines.length > 2) lines.push("");
  if (hasChanges) {
    lines.push(t.robots);
    if (toAllow.length) lines.push(t.allow + toAllow.join(", "));
    if (toBlock.length) lines.push(t.block + toBlock.join(", "));
    lines.push("", "```txt");
    toAllow.forEach((a) => lines.push(`User-agent: ${a}`, "Allow: /", ""));
    toBlock.forEach((a) => lines.push(`User-agent: ${a}`, "Disallow: /", ""));
    if (lines[lines.length - 1] === "") lines.pop();
    lines.push("```", "");
  }
  if (issues.length) {
    lines.push(t.fix);
    issues.forEach((i, idx) => lines.push(`${idx + 1}. [${i.level}] ${i.label}: ${i.detail}`));
    lines.push("");
  } else if (!hasChanges) {
    lines.push(t.clean, "");
  }
  if (blockedBots.length && !hasChanges) lines.push(t.bots + blockedBots.join(", "));
  lines.push(...llmsHints);
  const gapLines = botViewPromptLines(botViewGap, lang);
  if (gapLines.length) lines.push("", ...gapLines);
  if (ciGate?.rules.length) {
    const ci = CI_GATE_COPY[lang] || CI_GATE_COPY.en;
    lines.push(ci.prompt, ...ciGate.checks.map(({ rule, status, values }) =>
      `- ${rule} · ${ci.status[status]}${values.length ? ` · ${values.join(", ")}` : ""}`));
  }
  if (ciGate?.minScore !== undefined) {
    const roadmap = ROADMAP_COPY[lang] ?? ROADMAP_COPY.en;
    lines.push(`${roadmap.score} · ${ciGate.score?.value ?? "—"} / ${ciGate.minScore}`);
  }
  if (report.actions?.length) lines.push(actionView(report.actions, lang, true));
  lines.push(ciGate ? (ROADMAP_COPY[lang] ?? ROADMAP_COPY.en).verifyGate : t.after, verifyCmd);
  return lines.join("\n");
}

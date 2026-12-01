export const SUPPORTED_LANGS = ["en", "ko", "ja", "es", "zh"];

export const TRACKED_BOTS = [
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

export function parseRobotsTxt(text) {
  const groups = [];
  const sitemaps = [];
  let currentAgents = [];
  let currentRules = [];
  let seenRule = false;

  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (key === "sitemap") {
      if (val) sitemaps.push(val);
      continue;
    }
    if (key === "user-agent") {
      if (seenRule && currentAgents.length) {
        groups.push({ agents: currentAgents, rules: currentRules });
        currentAgents = [];
        currentRules = [];
        seenRule = false;
      }
      if (val) currentAgents.push(val.toLowerCase());
      continue;
    }
    if ((key === "allow" || key === "disallow") && currentAgents.length) {
      seenRule = true;
      currentRules.push({ type: key, path: val });
    }
  }
  if (currentAgents.length) groups.push({ agents: currentAgents, rules: currentRules });
  return { groups, sitemaps };
}

function robotsPatternMatches(pattern, pathname) {
  if (!pattern) return false;
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  const endAnchored = pattern.endsWith("$");
  const expr = endAnchored ? `^${escaped.slice(0, -2)}$` : `^${escaped}`;
  return new RegExp(expr).test(pathname);
}

export function evaluateBot(robots, agent, pathname) {
  const lower = agent.toLowerCase();
  const specific = robots.groups.filter((g) => g.agents.includes(lower));
  const wildcard = robots.groups.filter((g) => g.agents.includes("*"));
  const activeGroups = specific.length ? specific : wildcard;
  let best = null;
  for (const g of activeGroups) {
    for (const rule of g.rules) {
      if (rule.type === "disallow" && rule.path === "") continue;
      if (robotsPatternMatches(rule.path, pathname)) {
        const len = rule.path.length;
        if (!best || len > best.path.length || (len === best.path.length && rule.type === "allow")) {
          best = rule;
        }
      }
    }
  }
  return !best || best.type === "allow";
}

function inspectLlms(path, res, isKo) {
  if (!res || !res.status) {
    return { path, present: false, level: "INFO", detail: isKo ? "확인 실패" : "Could not fetch" };
  }
  if (res.status === 404 || res.status === 410) {
    return { path, present: false, level: "INFO", detail: `HTTP ${res.status} · ${isKo ? "선택 파일 없음" : "Optional file not published"}` };
  }
  if (res.status < 200 || res.status >= 300) {
    return { path, present: false, level: "WARN", detail: `HTTP ${res.status}` };
  }
  const ct = String(res.contentType || "").toLowerCase();
  const body = String(res.body || "");
  if (/text\/html/i.test(ct) || /^\s*<!doctype\s+html|^\s*<html/i.test(body)) {
    return { path, present: false, level: "WARN", detail: isKo ? "Markdown 대신 HTML 페이지를 반환합니다" : "Returned HTML instead of Markdown/text" };
  }
  const hasHeading = /^#\s+\S+/m.test(body);
  const linkCount = (body.match(/\[[^\]]+\]\(https?:\/\/[^)]+\)/g) || []).length;
  return {
    path,
    present: true,
    level: hasHeading ? "PASS" : "WARN",
    detail: hasHeading
      ? (isKo ? `HTTP 200 · Markdown 제목 확인 · 링크 ${linkCount}개` : `HTTP 200 · Markdown heading · ${linkCount} links`)
      : (isKo ? "HTTP 200 · 최상위 # 제목 없음" : "HTTP 200 · Missing top-level # heading"),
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

export function evaluatePageSnapshot(snapshot, lang = "en") {
  const isKo = lang === "ko";
  const urlObj = new URL(snapshot.url);
  const items = [];
  const push = (category, level, label, detail) => items.push({ category, level, label, detail });

  // 1. Access
  const isLocal = !isPublicHttpUrl(snapshot.url);
  if (urlObj.protocol === "https:") {
    push("access", "PASS", "HTTPS", isKo ? "HTTPS로 제공됩니다" : "Served over HTTPS");
  } else if (isLocal) {
    push("access", "INFO", "Localhost / Dev", isKo ? `로컬 개발 URL 점검 중 (${urlObj.host})` : `Auditing local dev URL (${urlObj.host})`);
  } else {
    push("access", "WARN", "HTTPS", isKo ? "HTTP로 제공됩니다. HTTPS를 권장합니다" : "Served over HTTP; HTTPS recommended");
  }

  // 2. Indexing & Core SEO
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

  const robotsMeta = String(snapshot.meta?.robots || "").toLowerCase();
  if (robotsMeta.includes("noindex")) {
    push("indexing", "FAIL", "meta robots", isKo ? `noindex 감지됨 (${robotsMeta})` : `noindex detected (${robotsMeta})`);
  } else {
    push("indexing", "PASS", "meta robots", isKo ? "noindex 차단 없음" : "No noindex directive");
  }

  const canonical = String(snapshot.canonical || "").trim();
  push("indexing", canonical ? "PASS" : "WARN", "canonical", canonical || (isKo ? "rel=\"canonical\" 누락" : "Missing rel=\"canonical\""));

  const hreflangs = snapshot.hreflangs || [];
  if (hreflangs.length > 0) {
    push("indexing", "PASS", "hreflang", `${hreflangs.length} (${hreflangs.slice(0, 6).join(", ")})`);
  } else {
    push("indexing", "INFO", "hreflang", isKo ? "단일 언어 사이트면 정상" : "None declared (ok for single-language sites)");
  }

  // 3. robots.txt & Crawlers
  let robotsParsed = { groups: [], sitemaps: [] };
  if (snapshot.robots && snapshot.robots.status >= 200 && snapshot.robots.status < 300) {
    robotsParsed = parseRobotsTxt(snapshot.robots.body);
    push("crawlers", "PASS", "robots.txt", `HTTP ${snapshot.robots.status} · ${robotsParsed.groups.length} ${isKo ? "규칙 그룹" : "groups"}`);
    if (robotsParsed.sitemaps.length > 0) {
      push("crawlers", "PASS", "Sitemap", robotsParsed.sitemaps.join(", "));
    } else {
      push("crawlers", "WARN", "Sitemap", isKo ? "robots.txt에 Sitemap 선언 없음" : "No Sitemap in robots.txt");
    }
  } else {
    push("crawlers", "WARN", "robots.txt", isKo ? `robots.txt 없음 (HTTP ${snapshot.robots?.status ?? "오류"})` : `robots.txt not found (HTTP ${snapshot.robots?.status ?? "error"})`);
  }

  const crawlerMatrix = TRACKED_BOTS.map((bot) => ({
    agent: bot.agent,
    role: bot.role,
    label: isKo ? bot.ko : bot.en,
    allowed: evaluateBot(robotsParsed, bot.agent, urlObj.pathname || "/"),
  }));

  // 4. llms.txt
  const llms = [
    inspectLlms("/llms.txt", snapshot.llmsTxt, isKo),
    inspectLlms("/llms-full.txt", snapshot.llmsFullTxt, isKo),
  ];
  for (const l of llms) push("llms", l.level, l.path, l.detail);

  // 5. Social & Messenger Preview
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

  // 7. Browser, Apple & Search Verification
  const viewport = String(snapshot.meta?.viewport || "").trim();
  push("platform", viewport ? "PASS" : "WARN", "viewport", viewport || (isKo ? "meta viewport 누락 (Google 모바일 필수)" : "Missing meta viewport"));
  push("platform", snapshot.favicon ? "PASS" : "WARN", "favicon", snapshot.favicon || (isKo ? "link rel=\"icon\" 누락" : "Missing link rel=\"icon\""));
  push("platform", snapshot.appleTouchIcon ? "PASS" : "INFO", "apple-touch-icon", snapshot.appleTouchIcon || (isKo ? "미설정 (Safari·iOS 아이콘 권장)" : "Not set (Safari/iOS icon)"));
  push("platform", snapshot.manifest ? "PASS" : "INFO", "Web Manifest", snapshot.manifest || (isKo ? "link rel=\"manifest\" 미설정" : "No link rel=\"manifest\""));
  const verifications = [
    snapshot.meta?.["google-site-verification"] ? "Google" : null,
    snapshot.meta?.["naver-site-verification"] ? "Naver" : null,
    snapshot.meta?.["msvalidate.01"] ? "Bing" : null,
  ].filter(Boolean);
  push(
    "platform",
    verifications.length ? "PASS" : "INFO",
    isKo ? "검색엔진 소유 확인 메타" : "Site Verification Meta",
    verifications.length ? verifications.join(", ") : (isKo ? "meta 태그 없음 (DNS/파일 인증 시 정상)" : "None (ok if verified via DNS/file)")
  );

  // 6. JSON-LD
  const jsonLdBlocks = snapshot.jsonLd || [];
  if (jsonLdBlocks.length === 0) {
    push("structuredData", "WARN", "JSON-LD", isKo ? "JSON-LD 구조화 데이터 없음" : "No JSON-LD structured data");
  } else {
    const types = [];
    const errors = [];
    for (const raw of jsonLdBlocks) {
      try {
        const parsed = JSON.parse(raw);
        const queue = Array.isArray(parsed) ? [...parsed] : [parsed];
        while (queue.length) {
          const item = queue.shift();
          if (!item || typeof item !== "object") continue;
          if (item["@type"]) {
            const list = Array.isArray(item["@type"]) ? item["@type"] : [item["@type"]];
            for (const entry of list) if (typeof entry === "string" && !types.includes(entry)) types.push(entry);
          }
          if (Array.isArray(item["@graph"])) queue.push(...item["@graph"]);
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : "Invalid JSON");
      }
    }
    if (errors.length) push("structuredData", "FAIL", "JSON-LD", `${errors.length} error(s): ${errors[0]}`);
    else push("structuredData", "PASS", "JSON-LD", `${jsonLdBlocks.length} valid · ${types.join(", ") || "OK"}`);
  }

  const counts = { PASS: 0, WARN: 0, FAIL: 0, INFO: 0 };
  for (const item of items) counts[item.level] = (counts[item.level] || 0) + 1;
  const scored = counts.PASS + counts.WARN + counts.FAIL;
  const score = scored > 0 ? Math.round(((counts.PASS + counts.WARN * 0.5) / scored) * 100) : 100;

  return {
    url: snapshot.url,
    host: urlObj.host,
    isPublic: !isLocal,
    score,
    counts,
    items,
    crawlerMatrix,
    llms,
  };
}

export function buildExtensionPrompt(report, overrides = {}, lang = "en") {
  const issues = (report.items || []).filter((i) => i.level === "FAIL" || i.level === "WARN");
  const toAllow = [];
  const toBlock = [];
  for (const b of (report.crawlerMatrix || [])) {
    if (Object.prototype.hasOwnProperty.call(overrides, b.agent) && overrides[b.agent] !== b.allowed) {
      if (overrides[b.agent]) toAllow.push(b.agent);
      else toBlock.push(b.agent);
    }
  }
  const hasChanges = toAllow.length + toBlock.length > 0;
  const cliLang = lang === "ko" ? "ko" : "en";
  const verifyCmd = `npx search-visibility ${report.url} --crawl --max-pages 40 --fail-on-findings --lang ${cliLang}`;

  const P = {
    en: {
      intro: `Audit and improve search & AI visibility for ${report.url} (score: ${report.score}/100, FAIL ${report.counts.FAIL}, WARN ${report.counts.WARN}).`,
      robots: "Update robots.txt with my selected crawler permissions:",
      allow: "- Allow (Allow: /): ",
      block: "- Block (Disallow: /): ",
      fix: "Fix these detected issues in the codebase:",
      clean: "Single-page checks passed with 0 FAIL/WARN. Run a deeper site-wide audit:",
      after: "After edits, re-verify with:",
    },
    ko: {
      intro: `${report.url} 페이지의 검색·AI 가시성을 개선해 줘 (점수: ${report.score}/100, FAIL ${report.counts.FAIL}건, WARN ${report.counts.WARN}건).`,
      robots: "토글로 선택한 크롤러 정책에 맞게 robots.txt를 수정해 줘:",
      allow: "- 허용 (Allow: /): ",
      block: "- 차단 (Disallow: /): ",
      fix: "발견된 문제를 코드베이스에서 수정해 줘:",
      clean: "단일 페이지 진단은 FAIL/WARN 0건으로 통과했어. 전체 사이트를 더 깊게 점검해 줘:",
      after: "수정 후 아래 명령으로 재검증해 줘:",
    },
    ja: {
      intro: `${report.url} の検索・AI可視性を改善してください（スコア: ${report.score}/100、FAIL ${report.counts.FAIL}、WARN ${report.counts.WARN}）。`,
      robots: "選択したクローラー設定に合わせて robots.txt を更新してください:",
      allow: "- 許可 (Allow: /): ",
      block: "- ブロック (Disallow: /): ",
      fix: "検出された問題をコードベースで修正してください:",
      clean: "単一ページ診断は FAIL/WARN 0件でした。サイト全体を監査してください:",
      after: "修正後、次のコマンドで再検証してください:",
    },
    es: {
      intro: `Mejora la visibilidad en búsqueda e IA de ${report.url} (puntuación: ${report.score}/100, FAIL ${report.counts.FAIL}, WARN ${report.counts.WARN}).`,
      robots: "Actualiza robots.txt con mis permisos seleccionados:",
      allow: "- Permitir (Allow: /): ",
      block: "- Bloquear (Disallow: /): ",
      fix: "Corrige estos problemas en el repositorio:",
      clean: "La página pasó con 0 FAIL/WARN. Ejecuta una auditoría completa:",
      after: "Tras los cambios, verifica con:",
    },
    zh: {
      intro: `请优化 ${report.url} 的搜索与 AI 可见性（评分: ${report.score}/100，FAIL ${report.counts.FAIL}，WARN ${report.counts.WARN}）。`,
      robots: "请按我选择的爬虫开关更新 robots.txt:",
      allow: "- 允许 (Allow: /): ",
      block: "- 禁止 (Disallow: /): ",
      fix: "请在代码库中修复以下问题:",
      clean: "单页体检已 0 FAIL/WARN 通过，请进行全站深度审计:",
      after: "修改后请运行以下命令复检:",
    },
  };

  const t = P[lang] || P.en;
  const lines = [t.intro, ""];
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
  lines.push(t.after, verifyCmd);
  return lines.join("\n");
}

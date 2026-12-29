import { actionView, contentView } from "./action-plan.mjs";
import { buildExtensionPrompt, evaluatePageSnapshot, evaluateSelectedAudit, extractUrlFromSelection, INDEX_TITLES, isNewerVersion, isPublicHttpUrl, SUPPORTED_LANGS } from "./evaluator.mjs";
import { findingHelpKey, renderAuditHelp } from "./audit-help.mjs";
import { CI_RULES, CI_SEVERITIES, applyCiSeverity, ciGateSarif, ciPageFindings, evaluateCiGate } from "./ci-gate.mjs";
import { CI_GATE_COPY, renderCiGate } from "./ci-gate-copy.mjs";
import { localizeLlmsItems } from "./llms-status.mjs";
import { describePageAccess, PAGE_ACCESS_COPY } from "./page-access.mjs";
import { ROADMAP_COPY, downloadJson, renderDrafts } from "./roadmap-copy.mjs";
import { renderSocialPreview } from "./social-preview.mjs";
import { buildMarkdownReport, buildStandaloneHtmlReport, createSnapshotRecord, diffSnapshots, downloadTextFile, EXPORT_COPY, normalizeSnapshotKey, renderSnapshotDiff } from "./popup-export.mjs";
import { BOT_VIEW_COPY, compareBotView, renderBotViewGap } from "./bot-view-gap.mjs";
import { addPlaylistPrompt, buildClippedObservationsExport, buildObservationRecord, CLIP_EXPORT_FILENAME, CLIPPER_COPY, collectAiClip, detectAiEngine, detectAiPlatform, forgetPlaylistLaunch, pickClipQuery, PLAYLIST_MAX, readPlaylistLaunches, rememberPlaylistLaunch, renderCitationClipper, renderPromptPlaylist } from "./citation-clipper.mjs";
import { BADGE_COPY, buildBadgeMarkdown } from "./badge-svg.mjs";
import { buildMonitorWorkflow, MONITOR_COPY } from "./monitor-template.mjs";

import { CRAWLERS, CRAWLER_SCOPE_NOTES } from "./robots.mjs";

const API_BASE = "https://search-visibility-web.shaul1991.workers.dev";
const RELEASE_API = "https://api.github.com/repos/shaul1991/search-visibility/releases/latest";
const UPDATE_CACHE_KEY = "sv_ext_latest_release";
const UPDATE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const SNAPSHOTS_KEY = "sv_snapshots_v1";
const PINNED_HOSTS_KEY = "sv_pinned_hosts";
const HOST_BADGES_KEY = "sv_host_badges";
const AI_CLIPS_KEY = "sv_ai_clips_v1";
const PLAYLIST_KEY = "sv_prompt_playlist_v1";
// 플레이리스트 링크로 마지막에 연 질문. 제출 뒤 주소에서 질문이 사라지는 엔진의 클립 질문 기본값으로 쓴다.
const PLAYLIST_LAUNCH_KEY = "sv_prompt_playlist_launch_v1";
// 클리퍼 내보내기에 넣을 브랜드·소유 도메인.
const CLIP_BRAND_KEY = "sv_clip_brand_v1";
const MAX_SNAPSHOTS = 50;
const MAX_AI_CLIPS = 100;

const UPDATE_LABELS = {
  en: "Update",
  ko: "업데이트",
  ja: "更新",
  es: "Actualizar",
  zh: "更新",
};

const UI = {
  en: {
    truncatedNote: "The page exceeds the audit limit, so only the first part was read. Items not found in that part are unverified.",
    unknown: "Unverified",
    excludeIntent: "This page should stay out of search",
    tabScope: "Current tab: DOM only. HTTP status and headers are not observed.",
    singlePageNote: "This audit reads one page. Whether other pages use the same title or description was not checked.",
    robotsUnread: "robots.txt rules were not read, so access is unverified.",
    source: "Source",
    target: "Target",
    directive: "Directive",
    all: "all robots",
    orAll: "or all robots (cannot tell)",
    crawlBlocked: "robots.txt blocks these bots, so they may never read the noindex:",
    loading: "Auditing current tab...",
    loadingSelected: "Auditing selected URL...",
    unsupported: "Open an http:// or https:// page (including localhost) to run an audit.",
    selectedBanner: "Auditing selected URL",
    switchToTab: "Audit current tab instead",
    switchToSelected: "Audit selected URL",
    copyPrompt: "Copy AI Fix Prompt",
    copied: "Copied!",
    copyFailed: "Copy failed — try again",
    openWeb: "Open Web Report ↗",
    botsTitle: "Crawlers (robots.txt) — Toggle for AI Prompt",
    reset: "Reset",
    allowed: "Allowed",
    blocked: "Blocked",
    changed: "Changed",
    checksTitle: "Checklist Details",
    scoreLabel: "Checklist score",
    importLink: "Import data & compare reports ↗",
    pinDomain: "Pin domain badge",
    unpinDomain: "Unpin domain badge",
    localBadgeActive: "Local dev badge active",
    pinnedBadgeActive: "Badge pinned for this host",
  },
  ko: {
    truncatedNote: "페이지가 점검 한도를 넘어 앞부분만 읽었습니다. 읽은 범위에서 찾지 못한 항목은 미확인입니다.",
    unknown: "미확인",
    excludeIntent: "검색에서 제외하려는 페이지입니다",
    tabScope: "현재 탭: DOM만 확인합니다. HTTP 상태 코드와 헤더는 미관측입니다.",
    singlePageNote: "한 페이지만 점검합니다. 다른 페이지와 제목이나 설명이 같은지는 확인하지 않았습니다.",
    robotsUnread: "robots.txt 규칙을 읽지 못해 허용 여부가 미확인입니다.",
    source: "출처",
    target: "대상",
    directive: "지시값",
    all: "모든 로봇",
    orAll: "또는 모든 로봇(구분 불가)",
    crawlBlocked: "robots.txt가 다음 봇의 크롤링을 막아 noindex를 읽지 못할 수 있습니다:",
    loading: "현재 탭을 점검하고 있습니다...",
    loadingSelected: "드래그 선택한 URL을 점검하고 있습니다...",
    unsupported: "http:// 또는 https:// 페이지(localhost 포함)에서 실행해 주세요.",
    selectedBanner: "드래그 선택한 URL 점검 결과",
    switchToTab: "현재 탭 점검하기",
    switchToSelected: "선택한 URL 점검하기",
    copyPrompt: "🤖 AI 수정 프롬프트 복사",
    copied: "복사됨!",
    copyFailed: "복사 실패 — 다시 시도",
    openWeb: "웹 보고서 열기 ↗",
    botsTitle: "크롤러 (robots.txt) — 토글로 AI 프롬프트 수정",
    reset: "원래대로",
    allowed: "허용",
    blocked: "차단",
    changed: "변경",
    checksTitle: "상세 체크리스트",
    scoreLabel: "체크리스트 점수",
    importLink: "자료 가져오기·보고서 비교 ↗",
    pinDomain: "이 도메인 배지 고정",
    unpinDomain: "도메인 배지 해제",
    localBadgeActive: "로컬 개발 배지 자동 활성",
    pinnedBadgeActive: "고정 도메인 배지 활성",
  },
  ja: {
    truncatedNote: "ページが診断の上限を超えたため、先頭部分のみ読み取りました。その範囲で見つからなかった項目は未確認です。",
    unknown: "未確認",
    excludeIntent: "このページは検索から除外する意図です",
    tabScope: "現在のタブ: DOMのみ確認します。HTTPステータスとヘッダーは未観測です。",
    singlePageNote: "1ページのみを診断します。他のページとタイトルや説明が重複していないかは確認していません。",
    robotsUnread: "robots.txt の規則を読み取れず、許可状況は未確認です。",
    source: "出所",
    target: "対象",
    directive: "指示値",
    all: "すべてのロボット",
    orAll: "またはすべてのロボット（判別不可）",
    crawlBlocked: "robots.txt が次のボットをブロックしているため、noindex を読み取れない可能性があります:",
    loading: "現在のタブを診断中...",
    loadingSelected: "選択したURLを診断中...",
    unsupported: "http:// または https:// ページ（localhost含む）で実行してください。",
    selectedBanner: "選択URLの診断結果",
    switchToTab: "現在のタブを診断",
    switchToSelected: "選択URLを診断",
    copyPrompt: "🤖 AI修正プロンプトをコピー",
    copied: "コピー完了!",
    copyFailed: "コピー失敗 — 再試行",
    openWeb: "Webレポートを開く ↗",
    botsTitle: "クローラー (robots.txt) — トグルでAIプロンプト更新",
    reset: "リセット",
    allowed: "許可",
    blocked: "ブロック",
    changed: "変更",
    checksTitle: "詳細チェックリスト",
    scoreLabel: "チェックリストのスコア",
    importLink: "データ取り込み・レポート比較 ↗",
    pinDomain: "このドメインをバッジ固定",
    unpinDomain: "バッジ固定を解除",
    localBadgeActive: "ローカル開発バッジ有効",
    pinnedBadgeActive: "固定ドメインバッジ有効",
  },
  es: {
    truncatedNote: "La página supera el límite de la auditoría y solo se leyó la primera parte. Lo que no aparece en esa parte queda sin verificar.",
    unknown: "Sin verificar",
    excludeIntent: "Esta página debe quedar fuera de la búsqueda",
    tabScope: "Pestaña actual: solo DOM. No se observan el estado HTTP ni las cabeceras.",
    singlePageNote: "Esta auditoría lee una sola página. No se comprobó si otras páginas usan el mismo título o la misma descripción.",
    robotsUnread: "No se leyeron las reglas de robots.txt; el acceso está sin verificar.",
    source: "Origen",
    target: "Destino",
    directive: "Directiva",
    all: "todos los robots",
    orAll: "o todos los robots (no se puede saber)",
    crawlBlocked: "robots.txt bloquea estos bots, por lo que quizá nunca lean el noindex:",
    loading: "Auditando la pestaña actual...",
    loadingSelected: "Auditando URL seleccionada...",
    unsupported: "Abre una página http:// o https:// (incluido localhost) para auditar.",
    selectedBanner: "Auditando URL seleccionada",
    switchToTab: "Auditar pestaña actual",
    switchToSelected: "Auditar URL seleccionada",
    copyPrompt: "🤖 Copiar Prompt IA",
    copied: "¡Copiado!",
    copyFailed: "Error al copiar — reintenta",
    openWeb: "Abrir en la web ↗",
    botsTitle: "Rastreadores (robots.txt) — Activar/desactivar",
    reset: "Restablecer",
    allowed: "Permitido",
    blocked: "Bloqueado",
    changed: "Editado",
    checksTitle: "Lista de verificación",
    scoreLabel: "Puntuación de la lista de verificación",
    importLink: "Importar datos y comparar informes ↗",
    pinDomain: "Fijar insignia del dominio",
    unpinDomain: "Quitar insignia del dominio",
    localBadgeActive: "Insignia local activa",
    pinnedBadgeActive: "Insignia fijada para este host",
  },
  zh: {
    truncatedNote: "页面超过检测上限，仅读取了开头部分。在该部分中未发现的项目均为未确认。",
    unknown: "未确认",
    excludeIntent: "此页面应从搜索中排除",
    tabScope: "当前标签页：仅检查 DOM，未观测 HTTP 状态码和响应头。",
    singlePageNote: "仅检查一个页面，未确认其他页面是否使用相同的标题或描述。",
    robotsUnread: "未读取到 robots.txt 规则，放行状态未确认。",
    source: "来源",
    target: "对象",
    directive: "指令值",
    all: "所有爬虫",
    orAll: "或所有爬虫（无法区分）",
    crawlBlocked: "robots.txt 阻止了以下爬虫，它们可能无法读取 noindex：",
    loading: "正在检测当前标签页...",
    loadingSelected: "正在检测选中的 URL...",
    unsupported: "请在 http:// 或 https:// 页面（支持 localhost）上使用。",
    selectedBanner: "选中 URL 的检测结果",
    switchToTab: "改为检测当前标签页",
    switchToSelected: "检测选中的 URL",
    copyPrompt: "🤖 复制 AI 修复提示词",
    copied: "已复制!",
    copyFailed: "复制失败，请重试",
    openWeb: "在网页打开 ↗",
    botsTitle: "爬虫权限 (robots.txt) — 开关同步至提示词",
    reset: "重置",
    allowed: "允许",
    blocked: "禁止",
    changed: "已改",
    checksTitle: "详细检查项",
    scoreLabel: "检查表评分",
    importLink: "导入数据与对比报告 ↗",
    pinDomain: "固定此域名角标",
    unpinDomain: "取消域名角标",
    localBadgeActive: "本地开发角标已启用",
    pinnedBadgeActive: "已固定此域名角标",
  },
};

function detectLang() {
  try {
    const saved = localStorage.getItem("sv_ext_lang");
    if (SUPPORTED_LANGS.includes(saved)) return saved;
  } catch {}
  const list = Array.isArray(navigator.languages) && navigator.languages.length ? navigator.languages : [navigator.language || "en"];
  for (const item of list) {
    const p = String(item || "").toLowerCase().split("-")[0];
    if (SUPPORTED_LANGS.includes(p)) return p;
  }
  return "en";
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Executed inside the active tab to inspect DOM and same-origin robots.txt / llms.txt
// Runs in the extension isolated world. Keep the inspected document unchanged.
function inspectLive(url) {
  if (location.href !== url) return;
  globalThis.__visibilityStop?.();
  const effects = new Map();
  let frame;
  function update() {
    let last = 0;
    const issues = new Set();
    for (const node of document.querySelectorAll("img:not([alt]),h1,h2,h3,h4,h5,h6")) {
      if (node.tagName === "IMG") issues.add(node);
      else {
        const level = Number(node.tagName[1]);
        if (level > last + 1) issues.add(node);
        last = level;
      }
    }
    for (const [node, effect] of effects)
      if (!issues.has(node)) {
        effect.cancel();
        effects.delete(node);
      }
    for (const node of issues) {
      if (effects.size >= 100) break;
      if (!effects.has(node))
        effects.set(
          node,
          node.animate([{ outline: "3px solid #e34824" }, { outline: "3px solid #e34824" }], {
            duration: 30000,
            fill: "both",
          }),
        );
    }
  }
  const observer = new MutationObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  });
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["alt"],
  });
  const timer = setTimeout(stop, 30000);
  function stop() {
    clearTimeout(timer);
    observer.disconnect();
    cancelAnimationFrame(frame);
    for (const effect of effects.values()) effect.cancel();
    delete globalThis.__visibilityStop;
  }
  globalThis.__visibilityStop = stop;
  update();
}

async function collectInPage(draftsOnly = false) {
  const title = document.title || "";
  const challengeDom = Boolean(
    (/\bCloudflare\b/i.test(title) && document.querySelector("#cf-error-details")) ||
    (document.querySelector('script[src^="/cdn-cgi/challenge-platform/"], script[src^="https://challenges.cloudflare.com/cdn-cgi/challenge-platform/"]') &&
      document.querySelector("#challenge-running, #cf-challenge-running, #challenge-form, #challenge-stage")),
  );
  if (draftsOnly) {
    if (challengeDom) return { url: location.href, challengeDom };
    const source = document.documentElement.outerHTML;
    const limit = 512 * 1024;
    return { url: location.href, challengeDom, draftHtml: source.slice(0, limit), draftTruncated: source.length > limit };
  }
  const meta = {};
  for (const el of document.querySelectorAll("meta")) {
    const key = (el.getAttribute("property") || el.getAttribute("name") || "").trim().toLowerCase();
    const content = el.getAttribute("content");
    if (key && content !== null && !(key in meta)) meta[key] = content;
  }
  const metaTags = [...document.querySelectorAll("meta[name]")].map((el) => ({ name: el.getAttribute("name"), content: el.getAttribute("content") || "" }));
  const canonicalLinks = [...document.querySelectorAll('link[rel~="canonical"]')]
    .map((l) => ({ href: l.getAttribute("href") ?? "", inHead: Boolean(l.closest("head")) }));
  const baseHref = document.querySelector("head base[href]")?.getAttribute("href") ?? null;
  const alternates = [...document.querySelectorAll('head link[rel~="alternate"][hreflang]')]
    .map((l) => ({ lang: l.getAttribute("hreflang") || "", href: l.getAttribute("href") || "" }));
  const hreflangs = alternates.map((a) => a.lang).filter(Boolean);
  const favicon = document.querySelector('link[rel~="icon"]')?.getAttribute("href") || "";
  const appleTouchIcon = document.querySelector('link[rel*="apple-touch-icon"]')?.getAttribute("href") || "";
  const manifest = document.querySelector('link[rel="manifest"]')?.getAttribute("href") || "";
  const h1s = [...document.querySelectorAll("h1")];
  const jsonLd = [...document.querySelectorAll("script[type]")].filter((s) => s.getAttribute("type").trim().toLowerCase() === "application/ld+json" && !s.closest("svg, math")).map((s) => s.textContent?.trim() || "");
  const domHints = {
    generator: meta.generator || "",
    hasNextData: Boolean(document.querySelector('#__NEXT_DATA__, script[src*="/_next/static/"], next-route-announcer')),
    hasNuxt: Boolean(document.querySelector('#__nuxt, script[src*="/_nuxt/"]')),
    hasAstro: Boolean(document.querySelector("astro-island")),
    hasSvelteKit: Boolean(document.querySelector('[data-sveltekit-preload-data], script[src*="/_app/immutable/"]')),
    hasRemix: Boolean(typeof window !== "undefined" && typeof window.__remixContext !== "undefined"),
    hasGatsby: Boolean(document.querySelector("#___gatsby")),
    hasShopify: Boolean(document.querySelector('script[src*="cdn.shopify.com"], link[href*="cdn.shopify.com"]')),
    hasWebflow: Boolean(document.documentElement?.getAttribute?.("data-wf-site") !== null && document.documentElement?.getAttribute?.("data-wf-site") !== undefined),
    hasWordPress: Boolean(document.querySelector('link[href*="/wp-content/"], script[src*="/wp-includes/"]')),
    hasVite: Boolean(document.querySelector('script[src*="/@vite/client"], script[type="module"][src*="/src/main."]')),
  };

  // <base href>가 다른 출처를 가리켜도 항상 페이지 출처의 파일을 읽는다.
  async function safeText(path, { limit = 200000, skipErrorBody = false } = {}) {
    let metadata;
    try {
      const res = await fetch(new URL(path, location.origin).href, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      metadata = { status: res.status, redirected: res.redirected, contentType: res.headers.get("content-type") || "",
        cfMitigated: res.headers.get("cf-mitigated") };
      if (skipErrorBody && !res.ok) {
        res.body?.cancel().catch(() => {});
        return { ...metadata, body: "" };
      }
      const body = (await res.text()).slice(0, limit);
      return { ...metadata, body };
    } catch (error) {
      return { status: 0, contentType: "", ...(skipErrorBody && metadata), body: "",
        errorKind: error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "network" };
    }
  }

  const [robots, llmsTxt, llmsFullTxt] = await Promise.all([
    // 500KiB 상한과 잘림 안내는 공용 robots 모듈이 적용하므로 본문을 넉넉히 넘긴다.
    safeText("/robots.txt", { limit: 2 * 1024 * 1024 }),
    safeText("/llms.txt", { skipErrorBody: true }),
    safeText("/llms-full.txt", { skipErrorBody: true }),
  ]);

  const selectedText = window.getSelection ? window.getSelection().toString().trim().slice(0, 2048) : "";
  const bodyEl = document.querySelector("main, article, [role=main]") ?? document.body;
  const visibleBodyText = bodyEl?.innerText?.trim() || "";
  const bodyHtml = document.body?.outerHTML;
  const bodyLimit = 2 * 1024 * 1024;

  return {
    url: location.href,
    selectedText,
    title,
    challengeDom,
    meta,
    metaTags,
    canonicalLinks,
    baseHref,
    alternates,
    hreflangs,
    favicon,
    appleTouchIcon,
    manifest,
    h1Count: h1s.length,
    firstH1: h1s[0]?.textContent?.trim().slice(0, 80) || "",
    jsonLd,
    domHints,
    bodyHtml: bodyHtml?.slice(0, bodyLimit),
    bodyTruncated: bodyHtml?.length > bodyLimit,
    visibleBodyChars: visibleBodyText.replace(/\s+/gu, " ").length,
    robots,
    llmsTxt,
    llmsFullTxt,
  };
}

let lang = detectLang();
let rawSnapshot = null;
let selectedUrl = null;
let remoteReport = null;
let mode = "tab"; // "selected" | "tab"
let overrides = {};
let excludeIntent = false;
const ciSelection = new Set();
let minimum, severity, activeTabId;
let previewPlatform = "x";
let savedSnapshots = {};
let pinnedHosts = [];
let aiClips = [];
let promptPlaylist = [];
let playlistLaunches = [];
let clipBrand = { brand: "", domains: "" };
let botViewGap = null;
const draftTargets = ["llms.txt", "llms-full.txt", "json-ld"];

async function storageGet(keys) {
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    try { return await chrome.storage.local.get(keys); } catch {}
  }
  const out = {};
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) out[key] = JSON.parse(raw);
    } catch {}
  }
  return out;
}

async function storageSet(values) {
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    try { await chrome.storage.local.set(values); return; } catch {}
  }
  for (const [key, val] of Object.entries(values)) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }
}

async function loadLocalState() {
  const data = await storageGet([SNAPSHOTS_KEY, PINNED_HOSTS_KEY, AI_CLIPS_KEY, PLAYLIST_KEY, PLAYLIST_LAUNCH_KEY, CLIP_BRAND_KEY]);
  savedSnapshots = data[SNAPSHOTS_KEY] && typeof data[SNAPSHOTS_KEY] === "object" ? data[SNAPSHOTS_KEY] : {};
  pinnedHosts = Array.isArray(data[PINNED_HOSTS_KEY]) ? data[PINNED_HOSTS_KEY] : [];
  aiClips = Array.isArray(data[AI_CLIPS_KEY]) ? data[AI_CLIPS_KEY] : [];
  promptPlaylist = Array.isArray(data[PLAYLIST_KEY]) ? data[PLAYLIST_KEY].filter((item) => typeof item === "string") : [];
  playlistLaunches = readPlaylistLaunches(data[PLAYLIST_LAUNCH_KEY]);
  const savedBrand = data[CLIP_BRAND_KEY];
  clipBrand = {
    brand: typeof savedBrand?.brand === "string" ? savedBrand.brand : "",
    domains: typeof savedBrand?.domains === "string" ? savedBrand.domains : "",
  };
}

// 클립보드 쓰기가 실패하면 '복사됨' 대신 실패 문구를 보여 준다.
async function copyWithFeedback(button, text, copiedLabel, idleLabel) {
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {}
  if (!button) return copied;
  button.textContent = copied ? copiedLabel : (UI[lang] || UI.en).copyFailed;
  setTimeout(() => { button.textContent = idleLabel; }, copied ? 1400 : 2400);
  return copied;
}

async function updateTabBadgeForReport(report) {
  if (!activeTabId || mode !== "tab" || !report || report.pageAccess) return;
  const monitored = !report.isPublic || pinnedHosts.includes(report.host);
  const counts = monitored ? report.counts : null;
  if (typeof chrome !== "undefined" && chrome.action?.setBadgeText) {
    try {
      if (!counts) {
        await chrome.action.setBadgeText({ tabId: activeTabId, text: "" });
      } else {
        const text = counts.FAIL > 0 ? String(counts.FAIL > 99 ? "99+" : counts.FAIL)
          : counts.WARN > 0 ? String(counts.WARN > 99 ? "99+" : counts.WARN) : "✓";
        const color = counts.FAIL > 0 ? "#dc2626" : counts.WARN > 0 ? "#d97706" : "#16a34a";
        await chrome.action.setBadgeText({ tabId: activeTabId, text });
        await chrome.action.setBadgeBackgroundColor?.({ tabId: activeTabId, color });
      }
    } catch {}
  }
  if (monitored) {
    const data = await storageGet([HOST_BADGES_KEY]);
    const badges = data[HOST_BADGES_KEY] && typeof data[HOST_BADGES_KEY] === "object" ? data[HOST_BADGES_KEY] : {};
    badges[normalizeSnapshotKey(report.url)] = { counts: report.counts, checkedAt: Date.now() };
    const entries = Object.entries(badges).sort((a, b) => (b[1]?.checkedAt || 0) - (a[1]?.checkedAt || 0)).slice(0, MAX_SNAPSHOTS);
    await storageSet({ [HOST_BADGES_KEY]: Object.fromEntries(entries) });
  }
}

async function fetchRemoteAudit(targetUrl, drafts = false) {
  const apiLang = lang === "ko" ? "ko" : "en";
  const res = await fetch(`${API_BASE}/api/audit?url=${encodeURIComponent(targetUrl)}&lang=${apiLang}${excludeIntent ? "&index=exclude" : ""}${drafts ? "&generate=" + draftTargets.join(",") : ""}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to audit selected URL");
  return evaluateSelectedAudit(data, targetUrl, lang);
}

function indexingBanner(indexing, t, truncated = false) {
  if (!indexing || indexing.verdict === "open") return "";
  const tone = { "unintended-block": "FAIL", "confirm-block": "WARN", "intended-partial": "WARN", "intended-but-open": "WARN", "scope-unverified": "WARN" }[indexing.verdict] || "INFO";
  const lines = (indexing.blocks || []).map((b) =>
    `<li>${esc(t.source)} ${esc(b.source)} · ${esc(t.target)} ${esc(b.scope === "robots" ? t.all : b.ambiguous ? `${b.scope} ${t.orAll}` : b.scope)} · ${esc(t.directive)} <code>${esc(b.directive)}</code></li>`).join("");
  const more = indexing.omitted ? `<li>… +${esc(String(indexing.omitted))}</li>` : "";
  const partial = indexing.state === "partial" && (indexing.verdict === "unintended-block" || indexing.verdict === "confirm-block");
  const titles = INDEX_TITLES[lang] || INDEX_TITLES.en;
  const title = partial ? `${titles["partial-block"]} (${[...new Set(indexing.blocks.map((b) => b.scope))].join(", ")}${indexing.omitted ? ", …" : ""})`
    : titles[truncated && indexing.verdict === "unverified" ? "truncated" : indexing.verdict] || indexing.verdict;
  const unreadable = indexing.crawlBlocked?.join(", ");
  return `<section class="card banner banner-${unreadable ? "WARN" : tone}"><strong>${esc(title)}</strong>${lines ? `<ul>${lines}${more}</ul>` : ""}${unreadable ? `<p>${esc(t.crawlBlocked)} ${esc(unreadable)}</p>` : ""}${renderAuditHelp("indexing", lang, esc, title)}</section>`;
}

function render() {
  const t = UI[lang] || UI.en;
  document.getElementById("lang-select").value = lang;
  const app = document.getElementById("app");
  const report = mode === "selected" ? remoteReport
    : (rawSnapshot ? evaluatePageSnapshot(rawSnapshot, lang, { intent: excludeIntent ? "exclude" : "index",
      generation: rawSnapshot.draftHtml ? { targets: draftTargets } : undefined }) : null);
  if (!report) return;
  const accessCopy = PAGE_ACCESS_COPY[lang] ?? PAGE_ACCESS_COPY.en;
  const accessNote = report.pageAccess ? describePageAccess(report.pageAccess, lang) : "";

  const selectedRules = CI_RULES.filter((rule) => ciSelection.has(rule));
  const minScore = minimum ?? (severity ? 80 : undefined);
  const auditError = mode === "tab" && report.pageAccess?.httpStatus === null;
  let gate = selectedRules.length || minScore !== undefined
    ? evaluateCiGate(selectedRules, [{ target: report.url, ciRules: report.ciRules }], {
      minScore, score: report.ciScore, auditError,
    }) : undefined;
  if (severity) gate = applyCiSeverity(gate, ciPageFindings(report), severity, auditError);
  const roadmap = ROADMAP_COPY[lang] || ROADMAP_COPY.en;
  const gateOpen = document.getElementById("ci-gate")?.open ?? Boolean(gate);
  const focusedRule = document.activeElement?.getAttribute?.("data-ci-rule");
  const prompt = buildExtensionPrompt(report, overrides, lang, gate, mode === "tab" ? botViewGap : null);
  const changedCount = report.pageAccess ? 0 : report.crawlerMatrix.filter((b) =>
    typeof b.allowed === "boolean" && Object.prototype.hasOwnProperty.call(overrides, b.agent) && overrides[b.agent] !== b.allowed).length;

  const bots = [...(report.crawlerMatrix || []), ...(report.crawlerUnverified || [])];
  const botsHtml = bots.map((b) => {
    const role = b.role ?? CRAWLERS.find(bot => bot.agent === b.agent)?.role;
    const help = renderAuditHelp(role ? `crawler-${role}` : "robots-txt", lang, esc, b.agent);
    // 규칙을 읽지 못한 봇은 토글 없이 미확인으로 표시한다.
    if (typeof b.allowed !== "boolean") {
      return `
      <div class="bot-pill">
        <div class="bot-top"><span class="bot-agent">${esc(b.agent)}</span></div>
        <div class="bot-sub"><span>${esc(b.labels?.[lang] || b.label)}</span><span class="badge badge-INFO">${esc(t.unknown)}</span></div>
        ${help}
      </div>`;
    }
    const desired = !report.pageAccess && Object.prototype.hasOwnProperty.call(overrides, b.agent) ? overrides[b.agent] : b.allowed;
    const isChanged = desired !== b.allowed;
    return `
      <div class="bot-pill${isChanged ? " changed" : ""}">
        <div class="bot-top">
          <span class="bot-agent">${esc(b.agent)}</span>
          ${report.pageAccess ? "" : `<label class="sw"><input type="checkbox" data-bot="${esc(b.agent)}" aria-label="${esc(b.agent)}"${desired ? " checked" : ""} /><span class="sl"></span></label>`}
        </div>
        <div class="bot-sub">
          <span>${esc(b.labels?.[lang] || b.label)}</span>
          <span class="badge ${desired ? "badge-PASS" : "badge-WARN"}">${esc(desired ? t.allowed : t.blocked)}</span>
        </div>
        ${help}
      </div>`;
  }).join("");

  const order = { FAIL: 0, WARN: 1, PASS: 2, INFO: 3 };
  const sortedItems = localizeLlmsItems(report.items, report.llms ?? [], lang).sort((a, b) => (order[a.level] ?? 9) - (order[b.level] ?? 9));
  const checksHtml = sortedItems.map((i) => `
    <div class="check-row">
      <span><span class="badge badge-${esc(i.level)}">${esc(i.level)}</span></span>
      <span class="check-label">${esc(i.label)}</span>
      <div class="check-detail">${esc(i.detail)}${renderAuditHelp(findingHelpKey(i), lang, esc, i.label)}</div>
    </div>`).join("");
  const badges = ["PASS", "WARN", "FAIL", "INFO"].map(level => `
    <div class="status-context">
      <span class="badge badge-${level}">${level} ${esc(report.counts[level])}</span>
      ${renderAuditHelp(level.toLowerCase(), lang, esc, level)}
    </div>`).join("");

  const webLink = report.isPublic
    ? `<a class="btn-outline" href="https://search-visibility.js.org/?url=${encodeURIComponent(report.url)}&lang=${esc(lang)}${report.indexing?.intent === "exclude" ? "&index=exclude" : ""}${selectedRules.length ? "&failOn=" + encodeURIComponent(selectedRules.join(",")) : ""}${minimum === undefined ? "" : "&minScore=" + minimum}" target="_blank" rel="noopener">${esc(t.openWeb)}</a>`
    : "";
  const exp = EXPORT_COPY[lang] || EXPORT_COPY.en;
  const botCopy = BOT_VIEW_COPY[lang] || BOT_VIEW_COPY.en;
  const badgeCopy = BADGE_COPY[lang] || BADGE_COPY.en;
  const monitorCopy = MONITOR_COPY[lang] || MONITOR_COPY.en;
  const clipCopy = CLIPPER_COPY[lang] || CLIPPER_COPY.en;
  // 검색 결과 페이지(Google·네이버)는 답변 영역을 찾았을 때만 AI 엔진으로 표시하고 클립을 허용한다.
  const aiPlatform = mode === "tab" ? detectAiPlatform(report.url) : null;
  const aiClip = aiPlatform && rawSnapshot?.aiClip && typeof rawSnapshot.aiClip === "object" ? rawSnapshot.aiClip : null;
  const aiEngine = aiPlatform ? detectAiEngine(report.url, { answerDetected: aiClip?.answerDetected === true }) : null;
  const clipRecord = (query) => buildObservationRecord({
    url: report.url, engine: aiEngine, query, answer: aiClip.answer, sources: aiClip.sources, locale: lang,
  });
  // 질문 칸: 주소의 질문, 이 페이지에 보이는 플레이리스트 질문, 마지막 사용자 메시지, 페이지 제목 순서.
  const pickedQuery = aiEngine && aiClip ? pickClipQuery({ clip: aiClip, platform: aiPlatform, launches: playlistLaunches }) : null;
  const clipCandidate = pickedQuery ? clipRecord(pickedQuery.query) : null;
  const snapKey = normalizeSnapshotKey(report.url);
  const currentSnap = createSnapshotRecord(report);
  const diff = !report.pageAccess && savedSnapshots[snapKey] ? diffSnapshots(savedSnapshots[snapKey], currentSnap) : null;
  const isPinned = pinnedHosts.includes(report.host);
  const pinRow = mode === "tab" && !report.pageAccess
    ? (!report.isPublic
      ? `<div class="pin-row"><span>${esc(t.localBadgeActive)}</span></div>`
      : `<div class="pin-row"><span>${esc(isPinned ? t.pinnedBadgeActive : report.host)}</span><button type="button" class="btn-outline" id="toggle-pin-btn" style="padding:2px 8px;font-size:11px">${esc(isPinned ? t.unpinDomain : t.pinDomain)}</button></div>`)
    : "";
  updateTabBadgeForReport(report);

  const modeBanner = selectedUrl
    ? `<div class="card" style="background:#f3faf6;border-color:#b7d8c7;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 12px">
        <span style="font-size:11px;font-weight:700;color:#14532d">${esc(mode === "selected" ? t.selectedBanner : selectedUrl)}</span>
        <button type="button" class="btn-outline" id="toggle-mode-btn" style="padding:3px 8px;font-size:11px;flex-shrink:0">${esc(mode === "selected" ? t.switchToTab : t.switchToSelected)}</button>
      </div>`
    : "";

  // 토글할 때 화면을 다시 그려도 크롤러 목록의 스크롤 위치와 초점을 유지한다.
  const gridTop = document.querySelector(".bot-grid")?.scrollTop ?? 0;
  const focusedBot = document.activeElement?.getAttribute?.("data-bot");

  app.innerHTML = `
    ${modeBanner}
    ${actionView(report.actions, lang)}
    ${report.pageAccess ? `<section class="card banner banner-WARN">${esc(accessNote)}${renderAuditHelp("access", lang, esc, accessNote)}</section>` : indexingBanner(report.indexing, t, report.truncated)}
    ${!report.pageAccess && report.truncated ? `<section class="card banner banner-WARN">${esc(t.truncatedNote)}${renderAuditHelp("page-size", lang, esc, t.truncatedNote)}</section>` : ""}
    <section class="card">
      <div class="score-row">
        <div>
          ${report.score == null ? `<div class="score">${esc(accessCopy.scoreUnavailable)}</div>` : `<div class="score">${esc(report.score)}<span style="font-size:13px;color:var(--muted)"> / 100</span></div>`}
          <div class="url-line">${esc(report.url)}</div>
          ${report.framework?.name ? `<div class="fw-pill">${esc(report.framework.name)}</div>` : ""}
          ${renderAuditHelp("checklist-score", lang, esc, t.scoreLabel)}
        </div>
      </div>
      <div class="badges">
        ${badges}
      </div>
      <label class="intent"><input type="checkbox" id="exclude-intent"${excludeIntent ? " checked" : ""} /> ${esc(t.excludeIntent)}</label>
      ${mode === "tab" ? `<div class="scope-note">${esc(t.tabScope)}</div>` : ""}
      ${report.pageAccess ? "" : `<div class="scope-note">${esc(t.singlePageNote)}</div>`}
      ${pinRow}
      <div class="actions">
        <button type="button" class="btn-primary" id="copy-prompt">${esc(t.copyPrompt)}</button>
        ${mode === "tab" && report.isPublic && !report.pageAccess ? `<button type="button" class="btn-outline" id="compare-bot-view-btn">${esc(botCopy.compareBtn)}</button>` : ""}
        <button type="button" class="btn-outline" id="copy-md-btn">${esc(exp.copyMd)}</button>
        <button type="button" class="btn-outline" id="download-html-btn">${esc(exp.downloadHtml)}</button>
        ${report.isPublic ? `<button type="button" class="btn-outline" id="copy-badge-btn">${esc(badgeCopy.copyBadge)}</button>` : ""}
        ${report.isPublic ? `<button type="button" class="btn-outline" id="copy-monitor-btn">${esc(monitorCopy.copyMonitor)}</button>` : ""}
        ${report.pageAccess ? "" : `<button type="button" class="btn-outline" id="save-snapshot-btn">${esc(exp.saveSnapshot)}</button>`}
        ${webLink}
      </div>
      <pre class="prompt-box">${esc(prompt)}</pre>
    </section>

    ${mode === "tab" ? renderBotViewGap(botViewGap, lang, esc) : ""}
    ${renderCitationClipper({ engine: aiEngine, platform: aiPlatform, candidate: clipCandidate, savedCount: aiClips.length, lang, esc, brand: clipBrand.brand, domains: clipBrand.domains, queryFrom: pickedQuery?.from })}
    ${renderPromptPlaylist({ prompts: promptPlaylist, lang, esc, max: PLAYLIST_MAX })}
    ${renderSnapshotDiff(diff, lang, esc)}
    ${report.pageAccess ? "" : renderSocialPreview(report.preview, lang, esc, previewPlatform)}

    ${renderCiGate(gate, CI_RULES, CI_GATE_COPY[lang] || CI_GATE_COPY.en, gateOpen, esc, report.ciScore, roadmap, lang, renderAuditHelp, findingHelpKey)}
    ${mode==="tab" && !report.pageAccess ? `<button type="button" class="btn-outline" id="inspect-live">${esc(roadmap.inspect)}</button>` : ""}
    ${report.pageAccess ? "" : contentView(report.contentReview,lang)}
    ${report.pageAccess ? "" : renderDrafts(report.generation, roadmap, esc)}

    <section class="card">
      <div class="section-head">
        <span>${esc(t.botsTitle)}</span>
        ${changedCount > 0 ? `<button type="button" class="btn-outline" id="reset-bots" style="padding:2px 8px;font-size:11px">${esc(t.reset)} (${changedCount})</button>` : ""}
      </div>
      <div class="scope-note">${esc(CRAWLER_SCOPE_NOTES[lang] || CRAWLER_SCOPE_NOTES.en)}</div>
      ${bots.some((b) => typeof b.allowed !== "boolean") ? `<div class="scope-note">${esc(t.robotsUnread)}${renderAuditHelp("unverified", lang, esc, t.unknown)}</div>` : ""}
      <div class="bot-grid">${botsHtml}</div>
    </section>

    <section class="card">
      <div class="section-head"><span>${esc(t.checksTitle)}</span></div>
      <div>${checksHtml}</div>
    </section>
  `;

  document.getElementById("toggle-mode-btn")?.addEventListener("click", async () => {
    overrides = {};
    if (mode === "selected") {
      mode = "tab";
      render();
    } else if (selectedUrl) {
      mode = "selected";
      app.innerHTML = `<div class="card status-msg">${esc(t.loadingSelected)}</div>`;
      try {
        remoteReport = await fetchRemoteAudit(selectedUrl);
        render();
      } catch (err) {
        app.innerHTML = `<div class="card status-msg">${esc(err instanceof Error ? err.message : String(err))}</div>`;
      }
    }
  });

  document.getElementById("exclude-intent").addEventListener("change", async (e) => {
    excludeIntent = e.target.checked;
    if (mode === "selected" && selectedUrl) {
      try {
        remoteReport = await fetchRemoteAudit(selectedUrl);
      } catch (err) {
        app.innerHTML = `<div class="card status-msg">${esc(err instanceof Error ? err.message : String(err))}</div>`;
        return;
      }
    }
    render();
  });

  document.getElementById("copy-prompt").addEventListener("click", (e) =>
    copyWithFeedback(e.currentTarget || e.target, prompt, t.copied, t.copyPrompt));

  document.getElementById("copy-md-btn")?.addEventListener("click", (e) =>
    copyWithFeedback(e.currentTarget || e.target, buildMarkdownReport(report, lang), exp.copiedMd, exp.copyMd));

  document.getElementById("copy-badge-btn")?.addEventListener("click", (e) =>
    copyWithFeedback(e.currentTarget || e.target, buildBadgeMarkdown(report.url, { apiBase: API_BASE, lang }), badgeCopy.copiedBadge, badgeCopy.copyBadge));

  document.getElementById("copy-monitor-btn")?.addEventListener("click", (e) =>
    copyWithFeedback(e.currentTarget || e.target, buildMonitorWorkflow({ url: report.url, lang }), monitorCopy.copiedMonitor, monitorCopy.copyMonitor));

  const addPrompt = async () => {
    const input = document.getElementById("playlist-input");
    const next = addPlaylistPrompt(promptPlaylist, input?.value, PLAYLIST_MAX);
    if (!next.added) return;
    promptPlaylist = next.prompts;
    await storageSet({ [PLAYLIST_KEY]: promptPlaylist });
    render();
    document.getElementById("playlist-input")?.focus?.();
  };
  document.getElementById("playlist-add-btn")?.addEventListener("click", addPrompt);
  document.getElementById("playlist-input")?.addEventListener("keydown", (event) => {
    // 한글 등 입력기 조합 중의 Enter는 글자를 확정할 뿐이다.
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
    event.preventDefault?.();
    addPrompt();
  });

  document.querySelectorAll("[data-playlist-engine]").forEach((link) => {
    link.addEventListener("click", () => {
      const prompt = promptPlaylist[Number(link.getAttribute("data-playlist-index"))];
      if (typeof prompt !== "string") return;
      // 엔진별 최근 실행 목록에 더한다. 클립할 때 그 페이지에 실제로 보이는 질문만 골라 쓴다.
      playlistLaunches = rememberPlaylistLaunch(playlistLaunches, { prompt, engine: link.getAttribute("data-playlist-engine"), at: Date.now() });
      storageSet({ [PLAYLIST_LAUNCH_KEY]: playlistLaunches });
    });
  });

  document.querySelectorAll("[data-remove-prompt]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.getAttribute("data-remove-prompt"));
      if (!Number.isInteger(idx) || idx < 0 || idx >= promptPlaylist.length) return;
      promptPlaylist = promptPlaylist.filter((_, i) => i !== idx);
      await storageSet({ [PLAYLIST_KEY]: promptPlaylist });
      render();
    });
  });

  document.getElementById("compare-bot-view-btn")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = botCopy.comparing;
    try {
      const serverReport = await fetchRemoteAudit(report.url);
      botViewGap = compareBotView(report, serverReport);
      render();
    } catch {
      btn.disabled = false;
      btn.textContent = botCopy.compareBtn;
    }
  });

  document.getElementById("clip-ai-btn")?.addEventListener("click", async (e) => {
    if (!clipCandidate) return;
    // 질문 칸에서 고친 질문이 있으면 그 질문으로 저장한다.
    const edited = String(document.getElementById("clip-query-input")?.value ?? "").trim();
    const record = edited && edited !== clipCandidate.query ? clipRecord(edited) ?? clipCandidate : clipCandidate;
    aiClips = [...aiClips, record].slice(-MAX_AI_CLIPS);
    const writes = { [AI_CLIPS_KEY]: aiClips };
    // 플레이리스트 질문으로 저장했으면 그 실행 기록을 지워 후속 질문·다른 탭이 같은 질문을 물려받지 않게 한다.
    if (pickedQuery?.launch && record.query === pickedQuery.launch.prompt) {
      playlistLaunches = forgetPlaylistLaunch(playlistLaunches, pickedQuery.launch);
      writes[PLAYLIST_LAUNCH_KEY] = playlistLaunches;
    }
    await storageSet(writes);
    (e.currentTarget || e.target).textContent = clipCopy.clipped;
    setTimeout(() => { render(); }, 400);
  });

  const readClipBrand = () => ({
    brand: String(document.getElementById("clip-brand-input")?.value ?? clipBrand.brand).trim(),
    domains: String(document.getElementById("clip-domains-input")?.value ?? clipBrand.domains).trim(),
  });
  for (const id of ["clip-brand-input", "clip-domains-input"]) {
    document.getElementById(id)?.addEventListener("change", () => {
      clipBrand = readClipBrand();
      storageSet({ [CLIP_BRAND_KEY]: clipBrand });
    });
  }

  document.getElementById("export-clips-btn")?.addEventListener("click", () => {
    clipBrand = readClipBrand();
    storageSet({ [CLIP_BRAND_KEY]: clipBrand });
    downloadJson(buildClippedObservationsExport({ ...clipBrand, observations: aiClips }), CLIP_EXPORT_FILENAME, document);
  });

  document.getElementById("clear-clips-btn")?.addEventListener("click", async () => {
    aiClips = [];
    await storageSet({ [AI_CLIPS_KEY]: aiClips });
    render();
  });

  document.getElementById("download-html-btn")?.addEventListener("click", () => {
    const safeHost = (report.host || "report").replace(/[^a-z0-9.-]/gi, "_");
    downloadTextFile(buildStandaloneHtmlReport(report, lang), `search-visibility-${safeHost}.html`, "text/html;charset=utf-8", document);
  });

  document.getElementById("save-snapshot-btn")?.addEventListener("click", async (e) => {
    savedSnapshots[snapKey] = createSnapshotRecord(report);
    const entries = Object.entries(savedSnapshots).sort((a, b) => (b[1]?.checkedAt || 0) - (a[1]?.checkedAt || 0)).slice(0, MAX_SNAPSHOTS);
    savedSnapshots = Object.fromEntries(entries);
    await storageSet({ [SNAPSHOTS_KEY]: savedSnapshots });
    e.target.textContent = exp.savedSnapshot;
    setTimeout(() => { render(); }, 400);
  });

  document.getElementById("clear-snapshot-btn")?.addEventListener("click", async () => {
    delete savedSnapshots[snapKey];
    await storageSet({ [SNAPSHOTS_KEY]: savedSnapshots });
    render();
  });

  document.getElementById("toggle-pin-btn")?.addEventListener("click", async () => {
    if (pinnedHosts.includes(report.host)) {
      pinnedHosts = pinnedHosts.filter((h) => h !== report.host);
    } else {
      pinnedHosts = [...pinnedHosts, report.host].slice(-MAX_SNAPSHOTS);
    }
    await storageSet({ [PINNED_HOSTS_KEY]: pinnedHosts });
    render();
  });

  document.querySelectorAll("[data-preview-platform]").forEach((btn) => {
    btn.addEventListener("click", () => {
      previewPlatform = btn.getAttribute("data-preview-platform") || "x";
      render();
    });
  });

  const grid = document.querySelector(".bot-grid");
  if (grid) grid.scrollTop = gridTop;

  document.querySelectorAll("[data-ci-rule]").forEach((input) => {
    if (input.dataset.ciRule === focusedRule) input.focus({ preventScroll: true });
    input.addEventListener("change", () => {
      if (input.checked) ciSelection.add(input.dataset.ciRule);
      else ciSelection.delete(input.dataset.ciRule);
      render();
    });
  });
  document.getElementById("ci-min-score")?.addEventListener("change", (event) => {
    const value = event.target.value;
    if (value !== "" && (!/^\d{1,3}$/.test(value) || Number(value) > 100)) return;
    minimum = value === "" ? undefined : Number(value);
    render();
  });
  document.getElementById("ci-severity")?.addEventListener("change", event => {
    severity = CI_SEVERITIES.includes(event.target.value) ? event.target.value : undefined;
    render();
  });
  if (gate) document.getElementById("download-sarif")?.addEventListener("click", () =>
    downloadJson(ciGateSarif(gate), "search-visibility.sarif", document));
  document.getElementById("inspect-live")?.addEventListener("click", async (event) => {
    const button=event.currentTarget;
    try {
      await chrome.scripting.executeScript({target:{tabId:activeTabId},func:inspectLive,args:[report.url]});
    } catch (error) {button.textContent=error.message;}
  });
  document.getElementById("generate-drafts")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      if (mode === "selected" && selectedUrl) remoteReport = await fetchRemoteAudit(selectedUrl, true);
      else {
        const [{ result: draft }] = await chrome.scripting.executeScript({ target: { tabId: activeTabId }, func: collectInPage, args: [true] });
        if (draft.url !== rawSnapshot.url) throw new Error(roadmap.noDrafts);
        Object.assign(rawSnapshot, draft);
      }
      render();
    } catch (error) {
      const status = document.createElement("p");
      status.setAttribute("role", "alert");
      status.textContent = error.message;
      button.after(status);
      button.disabled = false;
    }
  });
  if (report.generation) document.getElementById("download-drafts")?.addEventListener("click", () =>
    downloadJson(report.generation, "geo-drafts.json", document));

  document.querySelectorAll("[data-bot]").forEach((input) => {
    if (input.getAttribute("data-bot") === focusedBot) input.focus({ preventScroll: true });
    input.addEventListener("change", () => {
      const agent = input.getAttribute("data-bot");
      const orig = report.crawlerMatrix.find((b) => b.agent === agent);
      if (orig && input.checked === orig.allowed) delete overrides[agent];
      else overrides[agent] = input.checked;
      render();
    });
  });

  document.getElementById("reset-bots")?.addEventListener("click", () => {
    overrides = {};
    render();
  });
}

// 가져오기·비교 화면은 현재 탭과 무관하므로 점검 결과가 없어도 열 수 있게 한다.
function renderImportLink() {
  const link = document.getElementById("import-link");
  if (!link) return;
  link.textContent = (UI[lang] || UI.en).importLink;
  link.href = `import.html?lang=${lang}`;
}

let latestRelease = null;

function renderUpdateBadge() {
  const manifestVersion = chrome.runtime?.getManifest?.().version || "";
  const verEl = document.getElementById("ext-version");
  if (verEl && manifestVersion) verEl.textContent = `v${manifestVersion}`;
  const btn = document.getElementById("update-btn");
  if (!btn || !manifestVersion || !latestRelease?.tag) return;
  if (isNewerVersion(latestRelease.tag, manifestVersion)) {
    const label = UPDATE_LABELS[lang] || UPDATE_LABELS.en;
    btn.textContent = `${label} ${latestRelease.tag} ↗`;
    btn.href = latestRelease.url || "https://github.com/shaul1991/search-visibility/releases/latest";
    btn.classList.remove("hidden");
  } else {
    btn.classList.add("hidden");
  }
}

async function checkLatestRelease() {
  try {
    const raw = localStorage.getItem(UPDATE_CACHE_KEY);
    if (raw) {
      const cached = JSON.parse(raw);
      if (cached && Date.now() - cached.checkedAt < UPDATE_CACHE_TTL_MS) {
        latestRelease = cached;
        renderUpdateBadge();
        return;
      }
    }
  } catch {}
  try {
    const res = await fetch(RELEASE_API, { headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) return;
    const data = await res.json();
    if (data?.tag_name) {
      latestRelease = { tag: data.tag_name, url: data.html_url || "", checkedAt: Date.now() };
      try { localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(latestRelease)); } catch {}
      renderUpdateBadge();
    }
  } catch {}
}

document.getElementById("lang-select").addEventListener("change", async (e) => {
  if (SUPPORTED_LANGS.includes(e.target.value)) {
    lang = e.target.value;
    try { localStorage.setItem("sv_ext_lang", lang); } catch {}
    renderUpdateBadge();
    renderImportLink();
    if (mode === "selected" && selectedUrl) {
      try { remoteReport = await fetchRemoteAudit(selectedUrl); } catch {}
    }
    render();
  }
});

async function init() {
  renderUpdateBadge();
  renderImportLink();
  checkLatestRelease();
  await loadLocalState();
  const t = UI[lang] || UI.en;
  document.getElementById("lang-select").value = lang;
  document.getElementById("status-msg").textContent = t.loading;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:\/\//i.test(tab.url || "")) {
      document.getElementById("status-msg").textContent = t.unsupported;
      return;
    }
    activeTabId = tab.id;
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: collectInPage,
    });
    rawSnapshot = result;
    // AI 답변 페이지면 답변 영역·질문·인용 링크를 따로 모은다. 수집 함수는 페이지 안에서 단독으로 실행된다.
    const aiPlatform = detectAiPlatform(result.url);
    if (aiPlatform) {
      try {
        const [{ result: clip }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: collectAiClip, args: [aiPlatform] });
        rawSnapshot.aiClip = clip && typeof clip === "object" ? clip : null;
      } catch {
        rawSnapshot.aiClip = null;
      }
    }
    const candidate = extractUrlFromSelection(result.selectedText);
    if (candidate && isPublicHttpUrl(candidate) && candidate !== result.url) {
      selectedUrl = candidate;
      mode = "selected";
      document.getElementById("status-msg").textContent = `${t.loadingSelected} (${candidate})`;
      try {
        remoteReport = await fetchRemoteAudit(candidate);
      } catch {
        mode = "tab";
      }
    }
    render();
  } catch (err) {
    document.getElementById("status-msg").textContent = err instanceof Error ? err.message : String(err);
  }
}

init();

import { buildExtensionPrompt, evaluatePageSnapshot, extractUrlFromSelection, isNewerVersion, isPublicHttpUrl, SUPPORTED_LANGS } from "./evaluator.mjs";

const API_BASE = "https://search-visibility-web.shaul1991.workers.dev";
const RELEASE_API = "https://api.github.com/repos/shaul1991/search-visibility/releases/latest";
const UPDATE_CACHE_KEY = "sv_ext_latest_release";
const UPDATE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const UPDATE_LABELS = {
  en: "Update",
  ko: "업데이트",
  ja: "更新",
  es: "Actualizar",
  zh: "更新",
};

const UI = {
  en: {
    unknown: "Unverified",
    excludeIntent: "This page should stay out of search",
    tabScope: "Current tab: DOM only. HTTP status and headers are not observed.",
    robotsUnread: "robots.txt rules were not read, so access is unverified.",
    source: "Source",
    target: "Target",
    directive: "Directive",
    all: "all robots",
    orAll: "or all robots (cannot tell)",
    crawlBlocked: "robots.txt blocks these bots, so they may never read the noindex:",
    indexTitles: {
      "scope-unverified": "Exclusion scope unverified: merged headers do not show whether it applies to one bot or to all",
      "partial-block": "Indexing blocked for some bots: those bots exclude this page",
      "unintended-block": "Indexing blocked: a page meant for search is excluded",
      "confirm-block": "Exclusion directive found: confirm it is intended",
      "intended-exclusion": "Intentionally excluded from search",
      "intended-partial": "Only some bots are excluded; other engines may index this page",
      "intended-but-open": "Intended exclusion is missing: no noindex found",
      "open": "No exclusion directive found",
      "unverified": "Indexing directives partly unverified",
    },
    loading: "Auditing current tab...",
    loadingSelected: "Auditing selected URL...",
    unsupported: "Open an http:// or https:// page (including localhost) to run an audit.",
    selectedBanner: "Auditing selected URL",
    switchToTab: "Audit current tab instead",
    switchToSelected: "Audit selected URL",
    copyPrompt: "Copy AI Fix Prompt",
    copied: "Copied!",
    openWeb: "Open Web Report ↗",
    botsTitle: "Crawlers (robots.txt) — Toggle for AI Prompt",
    reset: "Reset",
    allowed: "Allowed",
    blocked: "Blocked",
    changed: "Changed",
    checksTitle: "Checklist Details",
  },
  ko: {
    unknown: "미확인",
    excludeIntent: "검색에서 제외하려는 페이지입니다",
    tabScope: "현재 탭: DOM만 확인합니다. HTTP 상태 코드와 헤더는 미관측입니다.",
    robotsUnread: "robots.txt 규칙을 읽지 못해 허용 여부가 미확인입니다.",
    source: "출처",
    target: "대상",
    directive: "지시값",
    all: "모든 로봇",
    orAll: "또는 모든 로봇(구분 불가)",
    crawlBlocked: "robots.txt가 다음 봇의 크롤링을 막아 noindex를 읽지 못할 수 있습니다:",
    indexTitles: {
      "scope-unverified": "색인 제외 지시의 대상 범위 미확인: 합쳐진 헤더라 특정 봇 전용인지 모든 로봇 대상인지 구분할 수 없습니다",
      "partial-block": "일부 봇 색인 차단: 대상 봇은 이 페이지를 색인에서 제외합니다",
      "unintended-block": "색인 차단: 색인 대상 페이지가 검색에서 제외됩니다",
      "confirm-block": "색인 제외 지시 감지: 의도한 제외인지 확인하세요",
      "intended-exclusion": "의도한 색인 제외",
      "intended-partial": "일부 봇만 제외됨: 다른 엔진은 색인할 수 있습니다",
      "intended-but-open": "의도한 제외가 적용되지 않음: noindex 없음",
      "open": "색인 제외 지시 없음",
      "unverified": "색인 지시 일부 미확인",
    },
    loading: "현재 탭을 점검하고 있습니다...",
    loadingSelected: "드래그 선택한 URL을 점검하고 있습니다...",
    unsupported: "http:// 또는 https:// 페이지(localhost 포함)에서 실행해 주세요.",
    selectedBanner: "드래그 선택한 URL 점검 결과",
    switchToTab: "현재 탭 점검하기",
    switchToSelected: "선택한 URL 점검하기",
    copyPrompt: "🤖 AI 수정 프롬프트 복사",
    copied: "복사됨!",
    openWeb: "웹 보고서 열기 ↗",
    botsTitle: "크롤러 (robots.txt) — 토글로 AI 프롬프트 수정",
    reset: "원래대로",
    allowed: "허용",
    blocked: "차단",
    changed: "변경",
    checksTitle: "상세 체크리스트",
  },
  ja: {
    unknown: "未確認",
    excludeIntent: "このページは検索から除外する意図です",
    tabScope: "現在のタブ: DOMのみ確認します。HTTPステータスとヘッダーは未観測です。",
    robotsUnread: "robots.txt の規則を読み取れず、許可状況は未確認です。",
    source: "出所",
    target: "対象",
    directive: "指示値",
    all: "すべてのロボット",
    orAll: "またはすべてのロボット（判別不可）",
    crawlBlocked: "robots.txt が次のボットをブロックしているため、noindex を読み取れない可能性があります:",
    indexTitles: {
      "scope-unverified": "除外指示の対象範囲が未確認: ヘッダーが結合されており、特定のボット向けか全ロボット向けか判別できません",
      "partial-block": "一部のボットでインデックス拒否: 対象ボットはこのページを除外します",
      "unintended-block": "インデックス拒否: 検索対象のページが除外されています",
      "confirm-block": "除外指示を検出: 意図した除外か確認してください",
      "intended-exclusion": "意図どおり検索から除外",
      "intended-partial": "一部のボットのみ除外: 他のエンジンはインデックスできます",
      "intended-but-open": "除外が適用されていません: noindex がありません",
      "open": "除外指示なし",
      "unverified": "インデックス指示は一部未確認",
    },
    loading: "現在のタブを診断中...",
    loadingSelected: "選択したURLを診断中...",
    unsupported: "http:// または https:// ページ（localhost含む）で実行してください。",
    selectedBanner: "選択URLの診断結果",
    switchToTab: "現在のタブを診断",
    switchToSelected: "選択URLを診断",
    copyPrompt: "🤖 AI修正プロンプトをコピー",
    copied: "コピー完了!",
    openWeb: "Webレポートを開く ↗",
    botsTitle: "クローラー (robots.txt) — トグルでAIプロンプト更新",
    reset: "リセット",
    allowed: "許可",
    blocked: "ブロック",
    changed: "変更",
    checksTitle: "詳細チェックリスト",
  },
  es: {
    unknown: "Sin verificar",
    excludeIntent: "Esta página debe quedar fuera de la búsqueda",
    tabScope: "Pestaña actual: solo DOM. No se observan el estado HTTP ni las cabeceras.",
    robotsUnread: "No se leyeron las reglas de robots.txt; el acceso está sin verificar.",
    source: "Origen",
    target: "Destino",
    directive: "Directiva",
    all: "todos los robots",
    orAll: "o todos los robots (no se puede saber)",
    crawlBlocked: "robots.txt bloquea estos bots, por lo que quizá nunca lean el noindex:",
    indexTitles: {
      "scope-unverified": "Alcance de la exclusión sin verificar: las cabeceras combinadas no indican si afecta a un bot o a todos",
      "partial-block": "Indexación bloqueada para algunos bots: esos bots excluyen esta página",
      "unintended-block": "Indexación bloqueada: una página que debe aparecer está excluida",
      "confirm-block": "Directiva de exclusión detectada: confirma que es intencionada",
      "intended-exclusion": "Excluida de la búsqueda a propósito",
      "intended-partial": "Solo se excluyen algunos bots; otros motores pueden indexarla",
      "intended-but-open": "Falta la exclusión prevista: no hay noindex",
      "open": "Sin directivas de exclusión",
      "unverified": "Directivas de indexación parcialmente sin verificar",
    },
    loading: "Auditando la pestaña actual...",
    loadingSelected: "Auditando URL seleccionada...",
    unsupported: "Abre una página http:// o https:// (incluido localhost) para auditar.",
    selectedBanner: "Auditando URL seleccionada",
    switchToTab: "Auditar pestaña actual",
    switchToSelected: "Auditar URL seleccionada",
    copyPrompt: "🤖 Copiar Prompt IA",
    copied: "¡Copiado!",
    openWeb: "Abrir en la web ↗",
    botsTitle: "Rastreadores (robots.txt) — Activar/desactivar",
    reset: "Restablecer",
    allowed: "Permitido",
    blocked: "Bloqueado",
    changed: "Editado",
    checksTitle: "Lista de verificación",
  },
  zh: {
    unknown: "未确认",
    excludeIntent: "此页面应从搜索中排除",
    tabScope: "当前标签页：仅检查 DOM，未观测 HTTP 状态码和响应头。",
    robotsUnread: "未读取到 robots.txt 规则，放行状态未确认。",
    source: "来源",
    target: "对象",
    directive: "指令值",
    all: "所有爬虫",
    orAll: "或所有爬虫（无法区分）",
    crawlBlocked: "robots.txt 阻止了以下爬虫，它们可能无法读取 noindex：",
    indexTitles: {
      "scope-unverified": "排除指令的适用范围未确认：响应头已合并，无法区分仅针对某个爬虫还是所有爬虫",
      "partial-block": "部分爬虫被阻止索引：这些爬虫会排除此页面",
      "unintended-block": "索引被阻止：应被收录的页面已被排除",
      "confirm-block": "检测到排除指令：请确认是否有意为之",
      "intended-exclusion": "已按意图从搜索中排除",
      "intended-partial": "仅排除了部分爬虫，其他引擎仍可能收录",
      "intended-but-open": "预期的排除未生效：未发现 noindex",
      "open": "未发现排除指令",
      "unverified": "索引指令部分未确认",
    },
    loading: "正在检测当前标签页...",
    loadingSelected: "正在检测选中的 URL...",
    unsupported: "请在 http:// 或 https:// 页面（支持 localhost）上使用。",
    selectedBanner: "选中 URL 的检测结果",
    switchToTab: "改为检测当前标签页",
    switchToSelected: "检测选中的 URL",
    copyPrompt: "🤖 复制 AI 修复提示词",
    copied: "已复制!",
    openWeb: "在网页打开 ↗",
    botsTitle: "爬虫权限 (robots.txt) — 开关同步至提示词",
    reset: "重置",
    allowed: "允许",
    blocked: "禁止",
    changed: "已改",
    checksTitle: "详细检查项",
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
async function collectInPage() {
  const meta = {};
  for (const el of document.querySelectorAll("meta")) {
    const key = (el.getAttribute("name") || el.getAttribute("property") || "").trim().toLowerCase();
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
  const jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent?.trim() || "");

  async function safeText(path, limit = 200000) {
    try {
      const res = await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      const body = (await res.text()).slice(0, limit);
      return { status: res.status, contentType: res.headers.get("content-type") || "", body };
    } catch (error) {
      return { status: 0, contentType: "", body: "", errorKind: error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "network" };
    }
  }

  const [robots, llmsTxt, llmsFullTxt] = await Promise.all([
    safeText("/robots.txt", 512 * 1024),
    safeText("/llms.txt"),
    safeText("/llms-full.txt"),
  ]);

  return {
    url: location.href,
    selectedText: window.getSelection ? window.getSelection().toString().trim().slice(0, 2048) : "",
    title: document.title || "",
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

async function fetchRemoteAudit(targetUrl) {
  const apiLang = lang === "ko" ? "ko" : "en";
  const res = await fetch(`${API_BASE}/api/audit?url=${encodeURIComponent(targetUrl)}&lang=${apiLang}${excludeIntent ? "&index=exclude" : ""}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to audit selected URL");
  return {
    url: data.finalUrl || targetUrl,
    host: data.host,
    isPublic: true,
    score: data.score,
    counts: data.counts,
    items: data.items,
    crawlerMatrix: data.crawlerMatrix,
    crawlerUnverified: data.crawlerUnverified,
    llms: data.llms,
    indexing: data.indexing,
    robots: data.robots,
    canonical: data.canonical,
    hreflang: data.hreflang,
    structuredData: data.structuredData,
  };
}

function indexingBanner(indexing, t) {
  if (!indexing || indexing.verdict === "open") return "";
  const tone = { "unintended-block": "FAIL", "confirm-block": "WARN", "intended-partial": "WARN", "intended-but-open": "WARN", "scope-unverified": "WARN" }[indexing.verdict] || "INFO";
  const lines = (indexing.blocks || []).map((b) =>
    `<li>${esc(t.source)} ${esc(b.source)} · ${esc(t.target)} ${esc(b.scope === "robots" ? t.all : b.ambiguous ? `${b.scope} ${t.orAll}` : b.scope)} · ${esc(t.directive)} <code>${esc(b.directive)}</code></li>`).join("");
  const more = indexing.omitted ? `<li>… +${esc(String(indexing.omitted))}</li>` : "";
  const partial = indexing.state === "partial" && (indexing.verdict === "unintended-block" || indexing.verdict === "confirm-block");
  const title = partial ? `${t.indexTitles["partial-block"]} (${[...new Set(indexing.blocks.map((b) => b.scope))].join(", ")}${indexing.omitted ? ", …" : ""})`
    : t.indexTitles[indexing.verdict] || indexing.verdict;
  const unreadable = indexing.crawlBlocked?.join(", ");
  return `<section class="card banner banner-${unreadable ? "WARN" : tone}"><strong>${esc(title)}</strong>${lines ? `<ul>${lines}${more}</ul>` : ""}${unreadable ? `<p>${esc(t.crawlBlocked)} ${esc(unreadable)}</p>` : ""}</section>`;
}

function render() {
  const t = UI[lang] || UI.en;
  document.getElementById("lang-select").value = lang;
  const app = document.getElementById("app");
  const report = mode === "selected" ? remoteReport
    : (rawSnapshot ? evaluatePageSnapshot(rawSnapshot, lang, { intent: excludeIntent ? "exclude" : "index" }) : null);
  if (!report) return;

  const prompt = buildExtensionPrompt(report, overrides, lang);
  const changedCount = report.crawlerMatrix.filter((b) =>
    typeof b.allowed === "boolean" && Object.prototype.hasOwnProperty.call(overrides, b.agent) && overrides[b.agent] !== b.allowed).length;

  const bots = [...(report.crawlerMatrix || []), ...(report.crawlerUnverified || [])];
  const botsHtml = bots.map((b) => {
    // 규칙을 읽지 못한 봇은 토글 없이 미확인으로 표시한다.
    if (typeof b.allowed !== "boolean") {
      return `
      <div class="bot-pill">
        <div class="bot-top"><span class="bot-agent">${esc(b.agent)}</span></div>
        <div class="bot-sub"><span>${esc(b.label)}</span><span class="badge badge-INFO">${esc(t.unknown)}</span></div>
      </div>`;
    }
    const desired = Object.prototype.hasOwnProperty.call(overrides, b.agent) ? overrides[b.agent] : b.allowed;
    const isChanged = desired !== b.allowed;
    return `
      <div class="bot-pill${isChanged ? " changed" : ""}">
        <div class="bot-top">
          <span class="bot-agent">${esc(b.agent)}</span>
          <label class="sw"><input type="checkbox" data-bot="${esc(b.agent)}"${desired ? " checked" : ""} /><span class="sl"></span></label>
        </div>
        <div class="bot-sub">
          <span>${esc(b.label)}</span>
          <span class="badge ${desired ? "badge-PASS" : "badge-WARN"}">${esc(desired ? t.allowed : t.blocked)}</span>
        </div>
      </div>`;
  }).join("");

  const order = { FAIL: 0, WARN: 1, PASS: 2, INFO: 3 };
  const sortedItems = [...report.items].sort((a, b) => (order[a.level] ?? 9) - (order[b.level] ?? 9));
  const checksHtml = sortedItems.map((i) => `
    <div class="check-row">
      <span><span class="badge badge-${esc(i.level)}">${esc(i.level)}</span></span>
      <span class="check-label">${esc(i.label)}</span>
      <span class="check-detail">${esc(i.detail)}</span>
    </div>`).join("");

  const webLink = report.isPublic
    ? `<a class="btn-outline" href="https://search-visibility.js.org/?url=${encodeURIComponent(report.url)}&lang=${esc(lang)}${report.indexing?.intent === "exclude" ? "&index=exclude" : ""}" target="_blank" rel="noopener">${esc(t.openWeb)}</a>`
    : "";

  const modeBanner = selectedUrl
    ? `<div class="card" style="background:#f3faf6;border-color:#b7d8c7;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 12px">
        <span style="font-size:11px;font-weight:700;color:#14532d">${esc(mode === "selected" ? t.selectedBanner : selectedUrl)}</span>
        <button type="button" class="btn-outline" id="toggle-mode-btn" style="padding:3px 8px;font-size:11px;flex-shrink:0">${esc(mode === "selected" ? t.switchToTab : t.switchToSelected)}</button>
      </div>`
    : "";

  app.innerHTML = `
    ${modeBanner}
    ${indexingBanner(report.indexing, t)}
    <section class="card">
      <div class="score-row">
        <div>
          <div class="score">${esc(report.score)}<span style="font-size:13px;color:var(--muted)"> / 100</span></div>
          <div class="url-line">${esc(report.url)}</div>
        </div>
      </div>
      <div class="badges">
        <span class="badge badge-PASS">PASS ${esc(report.counts.PASS)}</span>
        <span class="badge badge-WARN">WARN ${esc(report.counts.WARN)}</span>
        <span class="badge badge-FAIL">FAIL ${esc(report.counts.FAIL)}</span>
        <span class="badge badge-INFO">INFO ${esc(report.counts.INFO)}</span>
      </div>
      <label class="intent"><input type="checkbox" id="exclude-intent"${excludeIntent ? " checked" : ""} /> ${esc(t.excludeIntent)}</label>
      ${mode === "tab" ? `<div class="scope-note">${esc(t.tabScope)}</div>` : ""}
      <div class="actions">
        <button type="button" class="btn-primary" id="copy-prompt">${esc(t.copyPrompt)}</button>
        ${webLink}
      </div>
      <pre class="prompt-box">${esc(prompt)}</pre>
    </section>

    <section class="card">
      <div class="section-head">
        <span>${esc(t.botsTitle)}</span>
        ${changedCount > 0 ? `<button type="button" class="btn-outline" id="reset-bots" style="padding:2px 8px;font-size:11px">${esc(t.reset)} (${changedCount})</button>` : ""}
      </div>
      ${bots.some((b) => typeof b.allowed !== "boolean") ? `<div class="scope-note">${esc(t.robotsUnread)}</div>` : ""}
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

  document.getElementById("copy-prompt").addEventListener("click", async (e) => {
    await navigator.clipboard.writeText(prompt).catch(() => {});
    e.target.textContent = t.copied;
    setTimeout(() => { e.target.textContent = t.copyPrompt; }, 1400);
  });

  document.querySelectorAll("[data-bot]").forEach((input) => {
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
    if (mode === "selected" && selectedUrl) {
      try { remoteReport = await fetchRemoteAudit(selectedUrl); } catch {}
    }
    render();
  }
});

async function init() {
  renderUpdateBadge();
  checkLatestRelease();
  const t = UI[lang] || UI.en;
  document.getElementById("lang-select").value = lang;
  document.getElementById("status-msg").textContent = t.loading;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:\/\//i.test(tab.url || "")) {
      document.getElementById("status-msg").textContent = t.unsupported;
      return;
    }
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: collectInPage,
    });
    rawSnapshot = result;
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

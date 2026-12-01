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
  const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute("href") || "";
  const hreflangs = [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => l.getAttribute("hreflang")).filter(Boolean);
  const favicon = document.querySelector('link[rel~="icon"]')?.getAttribute("href") || "";
  const appleTouchIcon = document.querySelector('link[rel*="apple-touch-icon"]')?.getAttribute("href") || "";
  const manifest = document.querySelector('link[rel="manifest"]')?.getAttribute("href") || "";
  const h1s = [...document.querySelectorAll("h1")];
  const jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent?.trim() || "").filter(Boolean);

  async function safeText(path) {
    try {
      const res = await fetch(path, { cache: "no-store" });
      const body = (await res.text()).slice(0, 200000);
      return { status: res.status, contentType: res.headers.get("content-type") || "", body };
    } catch {
      return { status: 0, contentType: "", body: "" };
    }
  }

  const [robots, llmsTxt, llmsFullTxt] = await Promise.all([
    safeText("/robots.txt"),
    safeText("/llms.txt"),
    safeText("/llms-full.txt"),
  ]);

  return {
    url: location.href,
    selectedText: window.getSelection ? window.getSelection().toString().trim().slice(0, 2048) : "",
    title: document.title || "",
    meta,
    canonical,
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

async function fetchRemoteAudit(targetUrl) {
  const apiLang = lang === "ko" ? "ko" : "en";
  const res = await fetch(`${API_BASE}/api/audit?url=${encodeURIComponent(targetUrl)}&lang=${apiLang}`);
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
    llms: data.llms,
  };
}

function render() {
  const t = UI[lang] || UI.en;
  document.getElementById("lang-select").value = lang;
  const app = document.getElementById("app");
  const report = mode === "selected" ? remoteReport : (rawSnapshot ? evaluatePageSnapshot(rawSnapshot, lang) : null);
  if (!report) return;

  const prompt = buildExtensionPrompt(report, overrides, lang);
  const changedCount = Object.keys(overrides).length;

  const botsHtml = report.crawlerMatrix.map((b) => {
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
    ? `<a class="btn-outline" href="https://search-visibility.js.org/?url=${encodeURIComponent(report.url)}&lang=${esc(lang)}" target="_blank" rel="noopener">${esc(t.openWeb)}</a>`
    : "";

  const modeBanner = selectedUrl
    ? `<div class="card" style="background:#f3faf6;border-color:#b7d8c7;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 12px">
        <span style="font-size:11px;font-weight:700;color:#14532d">${esc(mode === "selected" ? t.selectedBanner : selectedUrl)}</span>
        <button type="button" class="btn-outline" id="toggle-mode-btn" style="padding:3px 8px;font-size:11px;flex-shrink:0">${esc(mode === "selected" ? t.switchToTab : t.switchToSelected)}</button>
      </div>`
    : "";

  app.innerHTML = `
    ${modeBanner}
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

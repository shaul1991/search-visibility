const AI_ENGINE_RULES = [
  { engine: "ChatGPT Search", hosts: ["chatgpt.com", "chat.openai.com"] },
  { engine: "Perplexity", hosts: ["perplexity.ai", "www.perplexity.ai"] },
  { engine: "Gemini", hosts: ["gemini.google.com"] },
  { engine: "Claude", hosts: ["claude.ai"] },
  { engine: "Microsoft Copilot", hosts: ["copilot.microsoft.com"] },
  { engine: "Google AI Overviews", hosts: ["www.google.com", "google.com"], pathPrefix: "/search" },
  { engine: "Naver AI Briefing", hosts: ["search.naver.com"] },
];

export const CLIPPER_COPY = {
  en: {
    title: "AI Citation Clipper",
    note: "Capture this AI answer locally as observations.json (no API key needed) for SoV & Citation Gap analysis.",
    engine: "Engine",
    query: "Query",
    sources: "Cited URLs",
    clipBtn: "Clip AI Answer",
    clipped: "Clipped!",
    exportBtn: "Export observations.json",
    clearBtn: "Clear clips",
    savedCount: "Saved clips",
    emptyAnswer: "Select answer text on the page or wait for an AI response before clipping.",
  },
  ko: {
    title: "AI 인용 클리퍼",
    note: "API 키 없이 현재 AI 답변과 인용 출처를 로컬 observations.json으로 수집해 SoV·인용 공백을 분석합니다.",
    engine: "엔진",
    query: "질문",
    sources: "인용 URL",
    clipBtn: "AI 답변 클립",
    clipped: "클립 저장됨!",
    exportBtn: "observations.json 내보내기",
    clearBtn: "클립 비우기",
    savedCount: "저장된 클립",
    emptyAnswer: "페이지에서 AI 답변 본문을 선택하거나 응답이 완료된 뒤 클립해 주세요.",
  },
  ja: {
    title: "AI引用クリッパー",
    note: "APIキー不要で現在のAI回答と引用元URLを observations.json としてローカル保存し、SoV・引用ギャップを分析できます。",
    engine: "エンジン",
    query: "質問",
    sources: "引用URL",
    clipBtn: "AI回答をクリップ",
    clipped: "保存しました!",
    exportBtn: "observations.json を出力",
    clearBtn: "クリップを削除",
    savedCount: "保存済みクリップ",
    emptyAnswer: "ページ上で回答テキストを選択するか、回答が表示されてからクリップしてください。",
  },
  es: {
    title: "Capturador de citas IA",
    note: "Guarda esta respuesta de IA localmente como observations.json (sin clave API) para analizar SoV y brechas de citas.",
    engine: "Motor",
    query: "Consulta",
    sources: "URLs citadas",
    clipBtn: "Guardar respuesta IA",
    clipped: "¡Guardado!",
    exportBtn: "Exportar observations.json",
    clearBtn: "Limpiar capturas",
    savedCount: "Capturas guardadas",
    emptyAnswer: "Selecciona el texto de la respuesta o espera a que la IA responda antes de guardar.",
  },
  zh: {
    title: "AI 引用采集器",
    note: "无需 API Key，将当前 AI 回答与引用链接本地保存为 observations.json，用于分析 SoV 与引用缺口。",
    engine: "引擎",
    query: "提问",
    sources: "引用链接",
    clipBtn: "采集 AI 回答",
    clipped: "已采集!",
    exportBtn: "导出 observations.json",
    clearBtn: "清空采集",
    savedCount: "已采集条数",
    emptyAnswer: "请先选中回答文本或等待 AI 生成回答后再采集。",
  },
};

export function detectAiEngine(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    for (const rule of AI_ENGINE_RULES) {
      if (!rule.hosts.some((h) => host === h || host.endsWith("." + h))) continue;
      if (rule.pathPrefix && !u.pathname.startsWith(rule.pathPrefix)) continue;
      return rule.engine;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeCitedSources(rawUrls, pageUrl = "") {
  let pageHost = "";
  try {
    pageHost = new URL(pageUrl).hostname.toLowerCase();
  } catch {}
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(rawUrls) ? rawUrls : []) {
    const text = String(raw || "").trim();
    if (!/^https?:\/\//i.test(text) || /[\s\\]/u.test(text)) continue;
    try {
      const u = new URL(text);
      if (u.username || u.password) continue;
      const h = u.hostname.toLowerCase();
      if (pageHost && (h === pageHost || h.endsWith("." + pageHost))) continue;
      if (!seen.has(u.href)) {
        seen.add(u.href);
        out.push(u.href);
      }
    } catch {}
    if (out.length >= 40) break;
  }
  return out;
}

export function buildObservationRecord({ url, engine, query, answer, sources, locale = "en", now = new Date() } = {}) {
  const detected = engine || detectAiEngine(url) || "Web AI";
  const cleanQuery = String(query || "").trim().replace(/\s+/gu, " ").slice(0, 300);
  const cleanAnswer = String(answer || "").trim().slice(0, 8000);
  if (!cleanQuery || !cleanAnswer) return null;
  return {
    engine: detected,
    query: cleanQuery,
    observedAt: now.toISOString(),
    locale: String(locale || "en"),
    mode: "browser-clip",
    run: 1,
    answer: cleanAnswer,
    sources: sanitizeCitedSources(sources, url),
  };
}

export function buildClippedObservationsExport({ brand = "My Brand", domains = [], observations = [] } = {}) {
  const cleanDomains = Array.isArray(domains)
    ? [...new Set(domains.map((d) => String(d || "").trim().toLowerCase()).filter(Boolean))]
    : [];
  return {
    brand: String(brand || "My Brand").trim() || "My Brand",
    domains: cleanDomains,
    observations: Array.isArray(observations) ? observations : [],
  };
}

export function renderCitationClipper({ engine, candidate, savedCount = 0, lang = "en", esc }) {
  if (!engine && !savedCount) return "";
  const copy = CLIPPER_COPY[lang] || CLIPPER_COPY.en;
  const canClip = Boolean(candidate?.query && candidate?.answer);
  return `<section class="card" id="citation-clipper-section">
    <div class="section-head">
      <span>${esc(copy.title)}${engine ? ` · ${esc(engine)}` : ""}</span>
      ${savedCount > 0 ? `<span class="badge badge-INFO">${esc(copy.savedCount)} ${esc(savedCount)}</span>` : ""}
    </div>
    <div class="scope-note">${esc(copy.note)}</div>
    ${candidate ? `<div class="scope-note"><strong>${esc(copy.query)}:</strong> ${esc(candidate.query.slice(0, 120))} · <strong>${esc(copy.sources)}:</strong> ${esc(candidate.sources.length)}</div>` : ""}
    ${engine && !canClip ? `<div class="scope-note">${esc(copy.emptyAnswer)}</div>` : ""}
    <div class="actions">
      ${canClip ? `<button type="button" class="btn-primary" id="clip-ai-btn">${esc(copy.clipBtn)}</button>` : ""}
      ${savedCount > 0 ? `<button type="button" class="btn-outline" id="export-clips-btn">${esc(copy.exportBtn)} (${esc(savedCount)})</button>` : ""}
      ${savedCount > 0 ? `<button type="button" class="btn-outline" id="clear-clips-btn">${esc(copy.clearBtn)}</button>` : ""}
    </div>
  </section>`;
}

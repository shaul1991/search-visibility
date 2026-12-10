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

export const PLAYLIST_ENGINES = [
  { id: "perplexity", label: "Perplexity", build: (q) => `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}` },
  { id: "chatgpt", label: "ChatGPT", build: (q) => `https://chatgpt.com/?q=${encodeURIComponent(q)}` },
  { id: "google", label: "Google AI", build: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  { id: "naver", label: "Naver", build: (q) => `https://search.naver.com/search.naver?query=${encodeURIComponent(q)}` },
  { id: "claude", label: "Claude", build: (q) => `https://claude.ai/new?q=${encodeURIComponent(q)}` },
];

export const PLAYLIST_COPY = {
  en: {
    title: "AI Prompt Playlist (Zero-Cost Tracking)",
    note: "Save target prompts locally, launch them in AI engines in 1 click, and clip the answers with zero API keys.",
    placeholder: "e.g. Best open-source SEO audit tool",
    addBtn: "Add",
    remove: "Remove",
    empty: "Add prompts you want to track across AI search engines.",
  },
  ko: {
    title: "AI 프롬프트 플레이리스트 (API 키 0원 추적)",
    note: "추적할 질문을 로컬에 저장해 두고 1클릭으로 AI 검색 탭을 열어 위 클리퍼로 답변을 수집하세요.",
    placeholder: "예: 무료 오픈소스 SEO 진단 도구 추천",
    addBtn: "추가",
    remove: "삭제",
    empty: "AI 검색에서 추적하고 싶은 질문을 추가해 보세요.",
  },
  ja: {
    title: "AIプロンプト・プレイリスト（APIキー不要）",
    note: "追跡したい質問をローカル保存し、1クリックで各AI検索を開いて上のクリッパーで回答を収集できます。",
    placeholder: "例: 無料のオープンソースSEO診断ツール",
    addBtn: "追加",
    remove: "削除",
    empty: "AI検索で追跡したい質問を追加してください。",
  },
  es: {
    title: "Lista de prompts IA (seguimiento sin API)",
    note: "Guarda tus consultas localmente, ábrelas en motores IA en 1 clic y captura las respuestas sin clave API.",
    placeholder: "Ej.: Mejor herramienta SEO open-source",
    addBtn: "Añadir",
    remove: "Quitar",
    empty: "Añade las consultas que quieras monitorizar en motores de IA.",
  },
  zh: {
    title: "AI 提问播放列表（零 API 成本追踪）",
    note: "本地保存目标问题，一键打开各 AI 搜索引擎并用上方采集器保存回答，无需任何 API Key。",
    placeholder: "例：开源免费的 SEO 与 AI 可见性检测工具",
    addBtn: "添加",
    remove: "删除",
    empty: "添加你想在各 AI 搜索引擎中追踪的问题。",
  },
};

export function buildAiSearchUrl(engineId, query) {
  const clean = String(query || "").trim().slice(0, 300);
  if (!clean) return null;
  const spec = PLAYLIST_ENGINES.find((e) => e.id === engineId);
  return spec ? spec.build(clean) : null;
}

export function renderPromptPlaylist({ prompts = [], lang = "en", esc }) {
  const copy = PLAYLIST_COPY[lang] || PLAYLIST_COPY.en;
  const list = Array.isArray(prompts) ? prompts : [];
  const rows = list.length
    ? list.map((q, idx) => {
      const links = PLAYLIST_ENGINES.slice(0, 4).map((eng) =>
        `<a class="btn-outline" style="padding:2px 6px;font-size:10px" href="${esc(eng.build(q))}" target="_blank" rel="noopener">${esc(eng.label)} ↗</a>`).join("");
      return `<li style="margin:6px 0;padding-top:6px;border-top:1px solid var(--line)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
          <strong style="font-size:11px;word-break:break-word">${esc(q)}</strong>
          <button type="button" class="btn-outline" data-remove-prompt="${idx}" style="padding:1px 6px;font-size:10px;flex-shrink:0">${esc(copy.remove)}</button>
        </div>
        <div class="actions" style="margin-top:4px">${links}</div>
      </li>`;
    }).join("")
    : `<div class="scope-note">${esc(copy.empty)}</div>`;

  return `<details class="card" id="prompt-playlist-section"${list.length ? " open" : ""}>
    <summary style="cursor:pointer;font-weight:700">${esc(copy.title)}${list.length ? ` (${esc(list.length)})` : ""}</summary>
    <div class="scope-note">${esc(copy.note)}</div>
    <div style="display:flex;gap:6px;margin-top:6px">
      <input type="text" id="playlist-input" placeholder="${esc(copy.placeholder)}" style="flex:1;padding:5px 8px;border:1px solid var(--line);border-radius:6px;font-size:11px" />
      <button type="button" class="btn-primary" id="playlist-add-btn" style="padding:5px 10px;font-size:11px">${esc(copy.addBtn)}</button>
    </div>
    <ul style="list-style:none;padding:0;margin:8px 0 0">${rows}</ul>
  </details>`;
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

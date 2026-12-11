// AI 답변 페이지에서 답변·인용 링크를 모아 observations.config.json으로 내보내는 확장 기능(AI 인용 클리퍼)과
// 추적할 질문을 각 엔진에서 여는 프롬프트 플레이리스트.
//
// 답변 영역 감지 근거(2026-12-11 실제 페이지에서 확인, 한계는 아래 주석):
// - Google AI 개요: 답변 상자에 data-dvz-sf="aio"(google.com·google.co.kr 모두). '관련 질문'(#rso 안)을 펼친 답변도 같은
//   속성을 쓰므로 #rso 안의 상자는 쓰지 않는다. 제목 "AI Overview"/"AI 개요"는 속성이 바뀔 때의 대체 신호다.
// - Google AI 모드(udm=50): 답변 상자에 data-dvz-sf="aim". 주소만으로 AI 답변 페이지임을 안다.
// - 네이버 AI 브리핑: 답변 상자에 data-aib-version, 제목 h2 "AI 브리핑".
// 위 속성은 공개 규격이 아니어서 언제든 바뀔 수 있다. 감지하지 못하면 클립을 막고 '답변 미감지'로 표시한다.

// 국가별 Google 검색 도메인(google.com, google.co.kr, google.com.mx, google.de …).
const GOOGLE_SEARCH_HOST = /^(?:www\.)?google\.(?:com|(?:co|com)\.[a-z]{2}|[a-z]{2})$/;
const GOOGLE_FAMILY_HOST = /(?:^|\.)google\.(?:com|(?:co|com)\.[a-z]{2}|[a-z]{2})$/;
const GOOGLE_OWNED = ["gstatic.com", "googleusercontent.com", "googleapis.com", "googleadservices.com", "googlesyndication.com", "doubleclick.net", "g.co", "goo.gl"];
// 네이버 검색·로그인·광고·도움말처럼 출처가 아닌 내부 링크. 블로그·카페·지식백과·클립은 AI 브리핑의 실제 출처라 남긴다.
const NAVER_INTERNAL = ["search.naver.com", "nid.naver.com", "help.naver.com", "policy.naver.com", "ader.naver.com", "adcr.naver.com", "veta.naver.com", "pstatic.net"];
// 어느 페이지에서든 출처가 될 수 없는 로그인·계정 주소.
const AUTH_HOSTS = ["accounts.google.com", "appleid.apple.com", "login.microsoftonline.com", "login.live.com", "account.live.com", "auth.openai.com", "nid.naver.com", "accounts.kakao.com"];

const AI_ENGINE_RULES = [
  { id: "chatgpt", family: "chatgpt", engine: "ChatGPT Search", hosts: ["chatgpt.com", "chat.openai.com"],
    platformDomains: ["chatgpt.com", "openai.com", "oaistatic.com", "oaiusercontent.com"], queryParams: ["q", "prompt"],
    answerSelectors: ['[data-message-author-role="assistant"]'], pick: "last" },
  { id: "perplexity", family: "perplexity", engine: "Perplexity", hosts: ["perplexity.ai"],
    platformDomains: ["perplexity.ai", "perplexity.com", "pplx.ai"], queryParams: ["q"] },
  { id: "gemini", family: "gemini", engine: "Gemini", hosts: ["gemini.google.com"], google: true, queryParams: ["q"] },
  { id: "claude", family: "claude", engine: "Claude", hosts: ["claude.ai"],
    platformDomains: ["claude.ai", "claude.com", "anthropic.com", "claudeusercontent.com"], queryParams: ["q"] },
  // bing.com/chat과 copilot.microsoft.com은 copilot.com으로 이동한다(2026-12-11 확인).
  { id: "copilot", family: "copilot", engine: "Microsoft Copilot", hosts: ["copilot.microsoft.com", "copilot.com"],
    platformDomains: ["copilot.microsoft.com", "copilot.com", "bing.com", "live.com", "microsoftonline.com"], queryParams: ["q"] },
  { id: "google-ai-mode", family: "google", engine: "Google AI Mode", googleSearch: true, google: true, when: { udm: "50" },
    queryParams: ["q"], answerSelectors: ['[data-dvz-sf="aim"]'], pick: "last" },
  { id: "google-ai-overviews", family: "google", engine: "Google AI Overviews", googleSearch: true, google: true, requiresAnswer: true,
    queryParams: ["q"], answerSelectors: ['[data-dvz-sf="aio"]'], skipWithin: "#rso",
    answerHeadings: ["AI Overview", "AI 개요", "AI による概要", "Vista creada con IA", "AI 概览", "AI 概覽"] },
  { id: "naver-ai-briefing", family: "naver", engine: "Naver AI Briefing", hosts: ["search.naver.com", "m.search.naver.com"], requiresAnswer: true,
    queryParams: ["query"], answerSelectors: ["[data-aib-version]"], answerHeadings: ["AI 브리핑", "AI브리핑"] },
];

/** 클리퍼가 알아보는 엔진 이름(감지 순서). */
export const AI_CLIPPER_ENGINES = AI_ENGINE_RULES.map((rule) => rule.engine);
/** 클리퍼 내보내기 파일 이름. CLI 설정 파일 형식이다. */
export const CLIP_EXPORT_FILENAME = "observations.config.json";
/** v1.10.0까지 내보내기 파일에 고정으로 들어가던 자리표시자 브랜드. */
export const LEGACY_CLIP_BRAND = "My Brand";

export const CLIPPER_COPY = {
  en: {
    title: "AI Citation Clipper",
    note: "Capture this AI answer and its cited links locally (no API key), then export observations.config.json for SoV & Citation Gap analysis.",
    engine: "Engine",
    query: "Query",
    sources: "Cited URLs",
    clipBtn: "Clip AI Answer",
    clipped: "Clipped!",
    exportBtn: "Export observations.config.json",
    clearBtn: "Clear clips",
    savedCount: "Saved clips",
    emptyAnswer: "Select answer text on the page or wait for an AI response before clipping.",
    notDetected: "No AI answer detected",
    answerNotDetected: "No AI answer block was found on this results page, so it can't be clipped. Reopen the popup once the AI answer is shown.",
    scopeNote: "Cited URLs come only from the answer area (or your selected text), excluding the platform's own links. Review them before analysis.",
    brand: "Brand name",
    domains: "Owned domains",
    domainsPlaceholder: "example.org, blog.example.org",
    brandNote: "Saved in this browser and written into the export so the report measures your brand. Leave it empty to enter it on the import screen.",
  },
  ko: {
    title: "AI 인용 클리퍼",
    note: "API 키 없이 현재 AI 답변과 인용 링크를 로컬에 저장하고 observations.config.json으로 내보내 SoV·인용 공백을 분석합니다.",
    engine: "엔진",
    query: "질문",
    sources: "인용 URL",
    clipBtn: "AI 답변 클립",
    clipped: "클립 저장됨!",
    exportBtn: "observations.config.json 내보내기",
    clearBtn: "클립 비우기",
    savedCount: "저장된 클립",
    emptyAnswer: "페이지에서 AI 답변 본문을 선택하거나 응답이 완료된 뒤 클립해 주세요.",
    notDetected: "AI 답변 미감지",
    answerNotDetected: "이 검색 결과 페이지에서 AI 답변 영역을 찾지 못해 클립할 수 없습니다. AI 답변이 표시된 뒤 팝업을 다시 여세요.",
    scopeNote: "인용 URL은 답변 영역(또는 선택한 텍스트)의 링크만 모으고 플랫폼 자체 링크는 뺍니다. 분석 전에 확인하세요.",
    brand: "브랜드 이름",
    domains: "소유 도메인",
    domainsPlaceholder: "example.org, blog.example.org",
    brandNote: "이 브라우저에 저장되며 내보내는 파일에 들어가 내 브랜드 기준으로 분석합니다. 비워 두면 가져오기 화면에서 입력합니다.",
  },
  ja: {
    title: "AI引用クリッパー",
    note: "APIキー不要で現在のAI回答と引用リンクをローカル保存し、observations.config.json として出力して SoV・引用ギャップを分析できます。",
    engine: "エンジン",
    query: "質問",
    sources: "引用URL",
    clipBtn: "AI回答をクリップ",
    clipped: "保存しました!",
    exportBtn: "observations.config.json を出力",
    clearBtn: "クリップを削除",
    savedCount: "保存済みクリップ",
    emptyAnswer: "ページ上で回答テキストを選択するか、回答が表示されてからクリップしてください。",
    notDetected: "AI回答を検出できません",
    answerNotDetected: "この検索結果ページではAI回答の領域が見つからないため、クリップできません。AI回答が表示されてからポップアップを開き直してください。",
    scopeNote: "引用URLは回答領域（または選択したテキスト）内のリンクだけを集め、プラットフォーム自身のリンクは除外します。分析前に確認してください。",
    brand: "ブランド名",
    domains: "所有ドメイン",
    domainsPlaceholder: "example.org, blog.example.org",
    brandNote: "このブラウザーに保存され、出力ファイルに含まれて自社ブランド基準で分析します。空欄の場合はインポート画面で入力します。",
  },
  es: {
    title: "Capturador de citas IA",
    note: "Guarda localmente esta respuesta de IA y sus enlaces citados (sin clave API) y exporta observations.config.json para analizar SoV y brechas de citas.",
    engine: "Motor",
    query: "Consulta",
    sources: "URLs citadas",
    clipBtn: "Guardar respuesta IA",
    clipped: "¡Guardado!",
    exportBtn: "Exportar observations.config.json",
    clearBtn: "Limpiar capturas",
    savedCount: "Capturas guardadas",
    emptyAnswer: "Selecciona el texto de la respuesta o espera a que la IA responda antes de guardar.",
    notDetected: "Respuesta IA no detectada",
    answerNotDetected: "No se encontró un bloque de respuesta de IA en esta página de resultados, así que no se puede guardar. Vuelve a abrir la ventana cuando aparezca la respuesta.",
    scopeNote: "Las URLs citadas salen solo del área de respuesta (o del texto seleccionado), sin los enlaces propios de la plataforma. Revísalas antes de analizar.",
    brand: "Nombre de marca",
    domains: "Dominios propios",
    domainsPlaceholder: "example.org, blog.example.org",
    brandNote: "Se guarda en este navegador y se incluye en la exportación para medir tu marca. Si lo dejas vacío, introdúcelo en la pantalla de importación.",
  },
  zh: {
    title: "AI 引用采集器",
    note: "无需 API Key，将当前 AI 回答及其引用链接保存在本地，并导出 observations.config.json 用于分析 SoV 与引用缺口。",
    engine: "引擎",
    query: "提问",
    sources: "引用链接",
    clipBtn: "采集 AI 回答",
    clipped: "已采集!",
    exportBtn: "导出 observations.config.json",
    clearBtn: "清空采集",
    savedCount: "已采集条数",
    emptyAnswer: "请先选中回答文本或等待 AI 生成回答后再采集。",
    notDetected: "未检测到 AI 回答",
    answerNotDetected: "此搜索结果页未找到 AI 回答区域，无法采集。请在 AI 回答显示后重新打开弹窗。",
    scopeNote: "引用链接只取自回答区域（或所选文本），并排除平台自身的链接。分析前请检查。",
    brand: "品牌名称",
    domains: "自有域名",
    domainsPlaceholder: "example.org, blog.example.org",
    brandNote: "保存在此浏览器中并写入导出文件，以便按你的品牌分析。留空则在导入页面填写。",
  },
};

function parseUrl(rawUrl) {
  try {
    return new URL(String(rawUrl ?? ""));
  } catch {
    return null;
  }
}

const under = (host, domain) => host === domain || host.endsWith("." + domain);

function ruleForUrl(u, { anyPath = false } = {}) {
  const host = u.hostname.toLowerCase();
  for (const rule of AI_ENGINE_RULES) {
    if (rule.googleSearch) {
      if (!GOOGLE_SEARCH_HOST.test(host)) continue;
      if (anyPath) return rule;
      if (u.pathname !== "/search") continue;
      if (rule.when && Object.entries(rule.when).some(([name, value]) => u.searchParams.get(name) !== value)) continue;
      return rule;
    }
    if (rule.hosts.some((h) => under(host, h))) return rule;
  }
  return null;
}

/**
 * 주소로 알아본 AI 플랫폼. 페이지 안 수집 함수(collectAiClip)에 그대로 넘길 수 있게 문자열·배열만 담는다.
 * requiresAnswer가 true인 검색 결과 페이지(Google·네이버)는 답변 영역을 찾아야만 AI 답변으로 본다.
 */
export function detectAiPlatform(rawUrl) {
  const u = parseUrl(rawUrl);
  const rule = u && ruleForUrl(u);
  if (!rule) return null;
  return {
    id: rule.id,
    family: rule.family,
    engine: rule.engine,
    requiresAnswer: Boolean(rule.requiresAnswer),
    queryParams: [...(rule.queryParams ?? ["q"])],
    answerSelectors: [...(rule.answerSelectors ?? [])],
    answerHeadings: [...(rule.answerHeadings ?? [])],
    skipWithin: rule.skipWithin ?? "",
    pick: rule.pick ?? "first",
  };
}

/** 엔진 이름. 검색 결과 페이지는 답변 영역을 감지했을 때(answerDetected)만 AI 엔진 이름을 돌려준다. */
export function detectAiEngine(rawUrl, { answerDetected = false } = {}) {
  const platform = detectAiPlatform(rawUrl);
  if (!platform) return null;
  if (platform.requiresAnswer && answerDetected !== true) return null;
  return platform.engine;
}

/** 주소에 적힌 질문. 네이버는 query=, 그 밖의 엔진은 q= 등 플랫폼마다 다른 이름을 읽는다. */
export function queryFromUrl(rawUrl) {
  const u = parseUrl(rawUrl);
  const platform = detectAiPlatform(rawUrl);
  if (!u) return "";
  for (const name of platform?.queryParams ?? ["q"]) {
    const value = String(u.searchParams.get(name) ?? "").replace(/\s+/gu, " ").trim();
    if (value) return value;
  }
  return "";
}

function isPlatformLink(rule, u) {
  const host = u.hostname.toLowerCase();
  if (rule.google && (GOOGLE_FAMILY_HOST.test(host) || GOOGLE_OWNED.some((d) => under(host, d)))) return true;
  if (rule.family === "naver") {
    if (NAVER_INTERNAL.some((d) => under(host, d)) || host === "naver.com" || host === "www.naver.com") return true;
    // 네이버 서비스의 첫 화면 링크(내비게이션)는 출처가 아니다.
    if (under(host, "naver.com") && u.pathname === "/" && !u.search) return true;
  }
  return (rule.platformDomains ?? []).some((d) => under(host, d));
}

/**
 * 인용 URL을 정리한다. http(s)만 남기고 계정정보가 든 주소, 페이지 자신과 하위 도메인, 현재 AI 플랫폼의 자체 링크
 * (도움말·정책·로그인·광고, Google·네이버 내부 링크)를 빼며 중복을 없앤다. 최대 40개.
 */
export function sanitizeCitedSources(rawUrls, pageUrl = "") {
  const page = parseUrl(pageUrl);
  const pageHost = page ? page.hostname.toLowerCase() : "";
  const rule = page ? ruleForUrl(page, { anyPath: true }) : null;
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(rawUrls) ? rawUrls : []) {
    const text = String(raw || "").trim();
    if (!/^https?:\/\//i.test(text) || /[\s\\]/u.test(text)) continue;
    const u = parseUrl(text);
    if (!u || u.username || u.password) continue;
    const h = u.hostname.toLowerCase();
    if (pageHost && under(h, pageHost)) continue;
    if (AUTH_HOSTS.some((d) => under(h, d))) continue;
    if (rule && isPlatformLink(rule, u)) continue;
    if (!seen.has(u.href)) {
      seen.add(u.href);
      out.push(u.href);
    }
    if (out.length >= 40) break;
  }
  return out;
}

/**
 * 현재 탭에서 실행하는 수집 함수. chrome.scripting.executeScript가 함수 본문만 옮기므로 모듈의 다른 이름을 쓰지 않고
 * 넘겨받은 spec(detectAiPlatform의 결과)과 페이지 전역(document·location·window)만 사용한다.
 */
export function collectAiClip(spec) {
  const s = spec && typeof spec === "object" ? spec : {};
  const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const list = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === "string" && item) : []);
  const all = (root, selector) => {
    try {
      return Array.from(root.querySelectorAll(selector));
    } catch {
      return [];
    }
  };
  const skipped = (el) => {
    if (!s.skipWithin || !el || typeof el.closest !== "function") return false;
    try {
      return Boolean(el.closest(s.skipWithin));
    } catch {
      return false;
    }
  };
  const contains = (root, node) => Boolean(root && node && (root === node || (typeof root.contains === "function" && root.contains(node))));

  // 질문: 플랫폼의 주소 매개변수 → 첫 h1 → 문서 제목.
  let query = "";
  let queryFrom = "";
  try {
    const params = new URL(location.href).searchParams;
    for (const name of list(s.queryParams).length ? list(s.queryParams) : ["q"]) {
      const value = clean(params.get(name));
      if (value) {
        query = value;
        queryFrom = "url";
        break;
      }
    }
  } catch {}
  if (!query) {
    const h1 = document.querySelector("h1");
    query = clean(h1 && h1.textContent) || clean(document.title);
    queryFrom = query ? "page" : "";
  }

  // 답변 영역: 알려진 속성 → 제목 문구 → (검색 결과가 아닌 AI 페이지만) 본문.
  let block = null;
  for (const selector of list(s.answerSelectors)) {
    const found = all(document, selector).filter((el) => !skipped(el));
    if (found.length) {
      block = s.pick === "last" ? found[found.length - 1] : found[0];
      break;
    }
  }
  const labels = list(s.answerHeadings).map((label) => clean(label).toLowerCase());
  if (!block && labels.length) {
    for (const heading of all(document, "h1, h2, h3, [role='heading']")) {
      if (skipped(heading) || (typeof heading.closest === "function" && heading.closest("a"))) continue;
      if (!labels.includes(clean(heading.textContent).toLowerCase())) continue;
      // 제목에서 위로 올라가 답변 글과 링크를 함께 담은 가장 가까운 상자를 고른다. 페이지 전체 틀에 닿으면 포기한다.
      let node = heading.parentElement;
      for (let depth = 0; node && depth < 12; depth++, node = node.parentElement) {
        let pageWide = false;
        try {
          pageWide = node.matches("body, main, #rso, #search, #center_col, #main_pack, #container");
        } catch {}
        if (pageWide) {
          node = null;
          break;
        }
        if (clean(node.innerText).length >= 80 && node.querySelector("a[href]")) break;
      }
      if (node) {
        block = node;
        break;
      }
    }
  }
  const requiresAnswer = Boolean(s.requiresAnswer);
  const container = block || (requiresAnswer ? null : (document.querySelector("main, article, [role=main]") || document.body));
  const answerDetected = Boolean(container);

  const selection = typeof window !== "undefined" && typeof window.getSelection === "function" ? window.getSelection() : null;
  const selectedText = selection ? String(selection.toString()).trim() : "";
  const anchorNode = selection && selection.rangeCount ? selection.anchorNode : null;
  // 검색 결과 페이지에서는 답변 영역 밖의 선택(일반 검색 결과 등)을 답변으로 쓰지 않는다.
  const useSelection = Boolean(selectedText) && answerDetected && (!requiresAnswer || contains(block, anchorNode));

  let answer = "";
  let answerFrom = "none";
  let anchors = [];
  if (answerDetected) {
    if (useSelection) {
      answer = selectedText;
      answerFrom = "selection";
      const scope = requiresAnswer ? block : document.body || container;
      anchors = typeof selection.containsNode === "function" ? all(scope, "a[href]").filter((a) => selection.containsNode(a, true)) : [];
      if (!anchors.length) anchors = all(container, "a[href]");
    } else {
      answer = String(container.innerText ?? "").trim();
      answerFrom = block ? "block" : "page";
      anchors = all(container, "a[href]");
    }
  }
  const sources = [];
  for (const a of anchors) {
    const href = typeof a.href === "string" ? a.href : "";
    if (/^https?:\/\//i.test(href)) sources.push(href);
    if (sources.length >= 200) break;
  }
  return { query: query.slice(0, 300), queryFrom, answer: answer.slice(0, 8000), answerFrom, answerDetected, sources };
}

/**
 * 클립 질문. 주소의 질문을 우선하고, 대화형 엔진처럼 제출 뒤 주소에서 질문이 사라지면
 * 같은 엔진으로 방금(기본 30분 안) 연 플레이리스트 질문을 쓴다.
 */
export function pickClipQuery({ clip, platform, launch, now = Date.now(), maxAgeMs = 30 * 60 * 1000 } = {}) {
  if (clip?.queryFrom === "url" && clip.query) return clip.query;
  const age = now - Number(launch?.at);
  if (platform && launch && launch.engine === platform.family && typeof launch.prompt === "string" && launch.prompt.trim()
    && age >= 0 && age <= maxAgeMs) return launch.prompt.trim();
  return String(clip?.query ?? "");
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

/** 쉼표·공백으로 적은 도메인이나 주소를 호스트 이름 목록으로 바꾼다. 형식이 맞지 않는 값은 뺀다. */
export function normalizeClipDomains(input) {
  const tokens = Array.isArray(input) ? input : String(input ?? "").split(/[\s,;、，]+/u);
  const hosts = [];
  for (const token of tokens) {
    const text = String(token ?? "").trim().toLowerCase();
    if (!text) continue;
    let host = "";
    try {
      host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `http://${text}`).hostname.replace(/\.$/, "");
    } catch {}
    const labels = host.split(".");
    if (labels.length >= 2 && labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) && !hosts.includes(host)) hosts.push(host);
  }
  return hosts;
}

/** 클리퍼 내보내기. 브랜드를 입력하지 않았으면 비워 두어 가져오기 화면(또는 CLI)이 브랜드를 묻게 한다. */
export function buildClippedObservationsExport({ brand = "", domains = [], observations = [] } = {}) {
  return {
    brand: String(brand ?? "").trim(),
    domains: normalizeClipDomains(domains),
    observations: Array.isArray(observations) ? observations : [],
  };
}

/** 관측 기록이 있는데 브랜드가 비었거나 v1.10.0 클리퍼의 자리표시자("My Brand", 도메인 없음)인 설정. */
export function needsClipBrand(config) {
  if (!config || typeof config !== "object" || Array.isArray(config) || config.observations === undefined) return false;
  const brand = typeof config.brand === "string" ? config.brand.trim() : "";
  if (!brand) return true;
  return brand === LEGACY_CLIP_BRAND && !(Array.isArray(config.domains) && config.domains.length);
}

// 플레이리스트는 주소로 질문을 미리 채울 수 있는 엔진만 둔다. Claude 웹(claude.ai/new?q=)은 공식 문서가
// 데스크톱 앱의 claude:// 링크만 설명하므로 넣지 않는다. Google 링크는 일반 검색이며 AI 개요는 나올 때만 보인다.
export const PLAYLIST_ENGINES = [
  { id: "perplexity", label: "Perplexity", build: (q) => `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}` },
  { id: "chatgpt", label: "ChatGPT", build: (q) => `https://chatgpt.com/?q=${encodeURIComponent(q)}` },
  { id: "google", label: "Google", build: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  { id: "naver", label: "Naver", build: (q) => `https://search.naver.com/search.naver?query=${encodeURIComponent(q)}` },
];

export const PLAYLIST_MAX = 30;

export const PLAYLIST_COPY = {
  en: {
    title: "AI Prompt Playlist (Zero-Cost Tracking)",
    note: "Save target prompts locally, launch them in AI engines in 1 click, and clip the answers with zero API keys.",
    placeholder: "e.g. Best open-source SEO audit tool",
    addBtn: "Add",
    remove: "Remove",
    empty: "Add prompts you want to track across AI search engines.",
    howTo: "1. Type a prompt and press Enter or Add. 2. Open it with an engine link (new tab). 3. When the answer appears, reopen this popup and press Clip AI Answer.",
    limitNote: "The list holds up to {max} prompts. Adding another removes the oldest: “{oldest}”.",
  },
  ko: {
    title: "AI 프롬프트 플레이리스트 (API 키 0원 추적)",
    note: "추적할 질문을 로컬에 저장해 두고 1클릭으로 AI 검색 탭을 열어 위 클리퍼로 답변을 수집하세요.",
    placeholder: "예: 무료 오픈소스 SEO 진단 도구 추천",
    addBtn: "추가",
    remove: "삭제",
    empty: "AI 검색에서 추적하고 싶은 질문을 추가해 보세요.",
    howTo: "1. 질문을 입력하고 Enter 또는 추가를 누르세요. 2. 엔진 링크로 새 탭에서 여세요. 3. 답변이 나오면 이 팝업을 다시 열어 'AI 답변 클립'을 누르세요.",
    limitNote: "최대 {max}개까지 저장합니다. 하나 더 추가하면 가장 오래된 질문이 삭제됩니다: “{oldest}”",
  },
  ja: {
    title: "AIプロンプト・プレイリスト（APIキー不要）",
    note: "追跡したい質問をローカル保存し、1クリックで各AI検索を開いて上のクリッパーで回答を収集できます。",
    placeholder: "例: 無料のオープンソースSEO診断ツール",
    addBtn: "追加",
    remove: "削除",
    empty: "AI検索で追跡したい質問を追加してください。",
    howTo: "1. 質問を入力し Enter か「追加」を押します。2. エンジンのリンクで新しいタブを開きます。3. 回答が表示されたらこのポップアップを開き直し「AI回答をクリップ」を押します。",
    limitNote: "最大 {max} 件まで保存します。さらに追加すると最も古い質問が削除されます: “{oldest}”",
  },
  es: {
    title: "Lista de prompts IA (seguimiento sin API)",
    note: "Guarda tus consultas localmente, ábrelas en motores IA en 1 clic y captura las respuestas sin clave API.",
    placeholder: "Ej.: Mejor herramienta SEO open-source",
    addBtn: "Añadir",
    remove: "Quitar",
    empty: "Añade las consultas que quieras monitorizar en motores de IA.",
    howTo: "1. Escribe una consulta y pulsa Intro o Añadir. 2. Ábrela con el enlace de un motor (pestaña nueva). 3. Cuando aparezca la respuesta, vuelve a abrir esta ventana y pulsa Guardar respuesta IA.",
    limitNote: "La lista guarda hasta {max} consultas. Si añades otra, se quitará la más antigua: “{oldest}”.",
  },
  zh: {
    title: "AI 提问播放列表（零 API 成本追踪）",
    note: "本地保存目标问题，一键打开各 AI 搜索引擎并用上方采集器保存回答，无需任何 API Key。",
    placeholder: "例：开源免费的 SEO 与 AI 可见性检测工具",
    addBtn: "添加",
    remove: "删除",
    empty: "添加你想在各 AI 搜索引擎中追踪的问题。",
    howTo: "1. 输入问题后按回车或点击添加。2. 通过引擎链接在新标签页中打开。3. 回答出现后重新打开此弹窗并点击“采集 AI 回答”。",
    limitNote: "最多保存 {max} 个问题。再添加一个将删除最早的问题：“{oldest}”",
  },
};

const cleanPrompt = (value) => String(value ?? "").replace(/\s+/gu, " ").trim().slice(0, 300);

export function buildAiSearchUrl(engineId, query) {
  const clean = cleanPrompt(query);
  if (!clean) return null;
  const spec = PLAYLIST_ENGINES.find((e) => e.id === engineId);
  return spec ? spec.build(clean) : null;
}

/** 질문을 플레이리스트 끝에 더한다. 상한을 넘으면 가장 오래된 질문을 dropped로 돌려준다. */
export function addPlaylistPrompt(prompts, value, max = PLAYLIST_MAX) {
  const list = Array.isArray(prompts) ? prompts.filter((item) => typeof item === "string" && item) : [];
  const prompt = cleanPrompt(value);
  if (!prompt || list.includes(prompt)) return { prompts: list, added: false, dropped: [] };
  const next = [...list, prompt];
  const overflow = Math.max(0, next.length - max);
  return { prompts: next.slice(overflow), added: true, dropped: next.slice(0, overflow) };
}

export function renderPromptPlaylist({ prompts = [], lang = "en", esc, max = PLAYLIST_MAX }) {
  const copy = PLAYLIST_COPY[lang] || PLAYLIST_COPY.en;
  const list = Array.isArray(prompts) ? prompts : [];
  const rows = list.length
    ? list.map((q, idx) => {
      const links = PLAYLIST_ENGINES.map((eng) =>
        `<a class="btn-outline" style="padding:2px 6px;font-size:10px" href="${esc(eng.build(q))}" target="_blank" rel="noopener" data-playlist-engine="${esc(eng.id)}" data-playlist-index="${esc(idx)}">${esc(eng.label)} ↗</a>`).join("");
      return `<li style="margin:6px 0;padding-top:6px;border-top:1px solid var(--line)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
          <strong style="font-size:11px;word-break:break-word">${esc(q)}</strong>
          <button type="button" class="btn-outline" data-remove-prompt="${idx}" style="padding:1px 6px;font-size:10px;flex-shrink:0">${esc(copy.remove)}</button>
        </div>
        <div class="actions" style="margin-top:4px">${links}</div>
      </li>`;
    }).join("")
    : `<div class="scope-note">${esc(copy.empty)}</div><div class="scope-note" id="playlist-howto">${esc(copy.howTo)}</div>`;
  const full = list.length >= max
    ? `<div class="scope-note" id="playlist-limit" role="status">${esc(copy.limitNote.replace("{max}", () => String(max)).replace("{oldest}", () => String(list[0] ?? "")))}</div>`
    : "";

  return `<details class="card" id="prompt-playlist-section"${list.length ? " open" : ""}>
    <summary style="cursor:pointer;font-weight:700">${esc(copy.title)}${list.length ? ` (${esc(list.length)}/${esc(max)})` : ""}</summary>
    <div class="scope-note">${esc(copy.note)}</div>
    <div style="display:flex;gap:6px;margin-top:6px">
      <input type="text" id="playlist-input" maxlength="300" enterkeyhint="done" aria-label="${esc(copy.placeholder)}" placeholder="${esc(copy.placeholder)}" style="flex:1;padding:5px 8px;border:1px solid var(--line);border-radius:6px;font-size:11px" />
      <button type="button" class="btn-primary" id="playlist-add-btn" style="padding:5px 10px;font-size:11px">${esc(copy.addBtn)}</button>
    </div>
    ${full}
    <ul style="list-style:none;padding:0;margin:8px 0 0">${rows}</ul>
  </details>`;
}

const INPUT_STYLE = "width:100%;padding:5px 8px;border:1px solid var(--line);border-radius:6px;font-size:11px;margin-top:2px";

/**
 * 클리퍼 카드. platform은 주소로 알아본 AI 플랫폼, engine은 답변까지 확인한 엔진 이름이다.
 * 검색 결과 페이지에서 답변을 찾지 못하면(platform만 있고 engine이 없으면) 클립 버튼 대신 '답변 미감지'를 표시한다.
 */
export function renderCitationClipper({ engine, platform = null, candidate, savedCount = 0, lang = "en", esc, brand = "", domains = "" }) {
  if (!engine && !platform && !savedCount) return "";
  const copy = CLIPPER_COPY[lang] || CLIPPER_COPY.en;
  const canClip = Boolean(engine && candidate?.query && candidate?.answer);
  const missing = Boolean(platform && !engine);
  const shownEngine = engine || platform?.engine || "";
  return `<section class="card" id="citation-clipper-section">
    <div class="section-head">
      <span>${esc(copy.title)}${shownEngine ? ` · ${esc(shownEngine)}` : ""}</span>
      ${missing ? `<span class="badge badge-WARN" id="clip-not-detected">${esc(copy.notDetected)}</span>` : ""}
      ${savedCount > 0 ? `<span class="badge badge-INFO">${esc(copy.savedCount)} ${esc(savedCount)}</span>` : ""}
    </div>
    <div class="scope-note">${esc(copy.note)}</div>
    ${missing ? `<div class="scope-note" role="status">${esc(copy.answerNotDetected)}</div>` : ""}
    ${canClip ? `<label class="scope-note" style="display:block">${esc(copy.query)}
      <input type="text" id="clip-query-input" maxlength="300" value="${esc(candidate.query)}" style="${INPUT_STYLE}" /></label>
      <div class="scope-note"><strong>${esc(copy.sources)}:</strong> ${esc(candidate.sources.length)} · ${esc(copy.scopeNote)}</div>` : ""}
    ${engine && !canClip ? `<div class="scope-note">${esc(copy.emptyAnswer)}</div>` : ""}
    ${savedCount > 0 ? `<div id="clip-brand-fields">
      <label class="scope-note" style="display:block">${esc(copy.brand)}
        <input type="text" id="clip-brand-input" maxlength="120" autocomplete="off" value="${esc(brand)}" style="${INPUT_STYLE}" /></label>
      <label class="scope-note" style="display:block">${esc(copy.domains)}
        <input type="text" id="clip-domains-input" maxlength="500" autocomplete="off" spellcheck="false" placeholder="${esc(copy.domainsPlaceholder)}" value="${esc(domains)}" style="${INPUT_STYLE}" /></label>
      <div class="scope-note">${esc(copy.brandNote)}</div>
    </div>` : ""}
    <div class="actions">
      ${canClip ? `<button type="button" class="btn-primary" id="clip-ai-btn">${esc(copy.clipBtn)}</button>` : ""}
      ${savedCount > 0 ? `<button type="button" class="btn-outline" id="export-clips-btn">${esc(copy.exportBtn)} (${esc(savedCount)})</button>` : ""}
      ${savedCount > 0 ? `<button type="button" class="btn-outline" id="clear-clips-btn">${esc(copy.clearBtn)}</button>` : ""}
    </div>
  </section>`;
}

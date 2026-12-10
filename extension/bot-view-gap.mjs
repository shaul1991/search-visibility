import { compareRenderingEvidence } from "./rendering-evidence.mjs";

export const BOT_VIEW_COPY = {
  en: {
    title: "Bot View (SSR vs Browser DOM)",
    compareBtn: "Compare Bot View (SSR)",
    comparing: "Fetching raw SSR response...",
    matched: "SSR HTML and rendered DOM match — no client-only SEO gaps detected.",
    gapFound: "Differences detected between raw SSR HTML (what AI bots see) and browser DOM:",
    unverified: "Could not compare SSR vs DOM",
    headerBlock: "HTTP header exclusion (invisible in DOM)",
    httpStatus: "Server HTTP status",
    fields: { title: "<title>", description: "meta description", "json-ld": "JSON-LD", body: "Visible body text" },
    codes: {
      "client-only": "Missing in raw SSR HTML, added only by client JS",
      "removed-on-render": "Present in raw SSR HTML, removed after JS render",
      "changed-on-render": "Modified after client JS render",
      "client-types-added": "Additional JSON-LD @type added only by client JS",
      "client-content-growth": "Raw SSR body is thin (<200 chars) while rendered DOM grew 2x+",
    },
    promptIntro: "Fix these SSR vs browser DOM gaps (AI crawlers that do not execute JS only see raw SSR HTML):",
    promptHeader: "HTTP response header exclusion detected (invisible in DOM):",
  },
  ko: {
    title: "봇 뷰 대조 (원본 SSR vs 브라우저 DOM)",
    compareBtn: "봇 뷰(SSR) 대조",
    comparing: "원본 SSR 응답을 가져오는 중...",
    matched: "원본 SSR HTML과 렌더링된 DOM이 일치합니다 — CSR 전용 SEO 누락이 없습니다.",
    gapFound: "AI 봇이 보는 원본 SSR HTML과 브라우저 DOM 사이에 차이가 있습니다:",
    unverified: "SSR과 DOM을 대조할 수 없습니다",
    headerBlock: "HTTP 응답 헤더 색인 차단 (DOM에서 미관측)",
    httpStatus: "서버 HTTP 상태",
    fields: { title: "<title>", description: "meta description", "json-ld": "JSON-LD", body: "본문 텍스트" },
    codes: {
      "client-only": "원본 SSR HTML에 없고 클라이언트 JS로만 생성됨",
      "removed-on-render": "원본 SSR HTML에는 있으나 JS 렌더링 후 제거됨",
      "changed-on-render": "클라이언트 JS 렌더링 후 내용이 변경됨",
      "client-types-added": "클라이언트 JS에서만 추가된 JSON-LD @type",
      "client-content-growth": "원본 SSR 본문이 200자 미만으로 빈약하고 JS 렌더링 후 2배 이상 증가함",
    },
    promptIntro: "JS를 실행하지 않는 AI 크롤러는 원본 SSR HTML만 읽으므로 아래 SSR vs DOM 격차를 해결해 줘:",
    promptHeader: "DOM에서는 보이지 않는 HTTP 응답 헤더 색인 차단이 감지됐어:",
  },
  ja: {
    title: "ボットビュー比較（生SSR vs ブラウザDOM）",
    compareBtn: "ボットビュー(SSR)を比較",
    comparing: "生SSRレスポンスを取得中...",
    matched: "生SSR HTMLと描画後DOMは一致しています — CSR専用のSEO欠落はありません。",
    gapFound: "AIボットが見る生SSR HTMLとブラウザDOMの間に差異があります:",
    unverified: "SSRとDOMを比較できませんでした",
    headerBlock: "HTTPレスポンスヘッダーによるインデックス拒否（DOMでは未観測）",
    httpStatus: "サーバーHTTPステータス",
    fields: { title: "<title>", description: "meta description", "json-ld": "JSON-LD", body: "本文テキスト" },
    codes: {
      "client-only": "生SSR HTMLになくクライアントJSでのみ追加",
      "removed-on-render": "生SSR HTMLにあるがJS描画後に削除",
      "changed-on-render": "クライアントJS描画後に変更",
      "client-types-added": "クライアントJSでのみ追加された JSON-LD @type",
      "client-content-growth": "生SSR本文が200文字未満でJS描画後に2倍以上へ増加",
    },
    promptIntro: "JSを実行しないAIクローラーは生SSR HTMLのみ読むため、次のSSR vs DOMの差異を修正してください:",
    promptHeader: "DOMでは見えないHTTPヘッダーのインデックス拒否が検出されました:",
  },
  es: {
    title: "Vista de bot (SSR vs DOM del navegador)",
    compareBtn: "Comparar vista de bot (SSR)",
    comparing: "Obteniendo HTML SSR...",
    matched: "El HTML SSR y el DOM coinciden — no se detectaron brechas solo de cliente.",
    gapFound: "Diferencias entre el HTML SSR (lo que ven los bots de IA) y el DOM del navegador:",
    unverified: "No se pudo comparar SSR vs DOM",
    headerBlock: "Exclusión en cabecera HTTP (invisible en el DOM)",
    httpStatus: "Estado HTTP del servidor",
    fields: { title: "<title>", description: "meta description", "json-ld": "JSON-LD", body: "Texto visible" },
    codes: {
      "client-only": "Ausente en el HTML SSR, añadido solo por JS en cliente",
      "removed-on-render": "Presente en SSR, eliminado tras renderizar JS",
      "changed-on-render": "Modificado tras el renderizado JS",
      "client-types-added": "@type de JSON-LD añadido solo por JS en cliente",
      "client-content-growth": "El cuerpo SSR es escaso (<200 caracteres) y creció 2x+ tras JS",
    },
    promptIntro: "Corrige estas brechas entre SSR y DOM (los bots de IA sin JS solo leen el HTML SSR):",
    promptHeader: "Exclusión detectada en cabecera HTTP (invisible en el DOM):",
  },
  zh: {
    title: "爬虫视图对比（原始 SSR vs 浏览器 DOM）",
    compareBtn: "对比爬虫视图 (SSR)",
    comparing: "正在获取原始 SSR 响应...",
    matched: "原始 SSR HTML 与渲染后 DOM 一致 — 未发现仅客户端渲染的 SEO 缺失。",
    gapFound: "AI 爬虫看到的原始 SSR HTML 与浏览器 DOM 存在差异：",
    unverified: "无法对比 SSR 与 DOM",
    headerBlock: "HTTP 响应头索引屏蔽（DOM 中不可见）",
    httpStatus: "服务器 HTTP 状态码",
    fields: { title: "<title>", description: "meta description", "json-ld": "JSON-LD", body: "可见正文" },
    codes: {
      "client-only": "原始 SSR HTML 中缺失，仅由客户端 JS 注入",
      "removed-on-render": "原始 SSR HTML 中存在，但在 JS 渲染后被移除",
      "changed-on-render": "在客户端 JS 渲染后被修改",
      "client-types-added": "仅由客户端 JS 添加的 JSON-LD @type",
      "client-content-growth": "原始 SSR 正文过少（<200 字符），JS 渲染后增长超过 2 倍",
    },
    promptIntro: "不执行 JS 的 AI 爬虫只能读取原始 SSR HTML，请修复以下 SSR 与 DOM 差异：",
    promptHeader: "检测到 DOM 中不可见的 HTTP 响应头索引屏蔽：",
  },
};

export function compareBotView(domReport, serverReport) {
  if (!domReport || !serverReport) return null;
  const rendering = compareRenderingEvidence(serverReport.renderingEvidence, domReport.renderedEvidence);
  const headerOnlyBlocks = (serverReport.indexing?.blocks || []).filter((b) => b.source && b.source !== "meta");
  const serverStatus = serverReport.status ?? serverReport.indexing?.httpStatus ?? null;
  const httpError = typeof serverStatus === "number" && serverStatus >= 400;
  const hasGap = Boolean(rendering.findings.length > 0 || headerOnlyBlocks.length > 0 || httpError);
  return {
    status: rendering.status,
    reason: rendering.reason || null,
    serverStatus,
    httpError,
    headerOnlyBlocks,
    findings: rendering.findings,
    before: rendering.before,
    after: rendering.after,
    hasGap,
  };
}

export function botViewPromptLines(gap, lang = "en") {
  if (!gap || !gap.hasGap) return [];
  const copy = BOT_VIEW_COPY[lang] || BOT_VIEW_COPY.en;
  const lines = [];
  if (gap.findings.length) {
    lines.push(copy.promptIntro);
    for (const f of gap.findings) {
      const fieldName = copy.fields[f.field] || f.field;
      const reason = copy.codes[f.code] || f.code;
      const extra = f.types?.length ? ` (${f.types.join(", ")})` : "";
      lines.push(`- [SSR vs DOM] ${fieldName}: ${reason}${extra}`);
    }
  }
  if (gap.headerOnlyBlocks.length) {
    lines.push(copy.promptHeader);
    for (const b of gap.headerOnlyBlocks) {
      lines.push(`- HTTP ${b.source} · ${b.scope}: ${b.directive} (${b.raw})`);
    }
  }
  return lines;
}

export function renderBotViewGap(gap, lang, esc) {
  if (!gap) return "";
  const copy = BOT_VIEW_COPY[lang] || BOT_VIEW_COPY.en;
  const statusBadge = typeof gap.serverStatus === "number"
    ? `<span class="badge badge-${gap.httpError ? "FAIL" : "PASS"}">${esc(copy.httpStatus)} ${esc(gap.serverStatus)}</span>`
    : "";

  if (gap.status === "unverified" && !gap.headerOnlyBlocks.length && !gap.httpError) {
    return `<section class="card" id="bot-view-section">
      <div class="section-head"><span>${esc(copy.title)}</span>${statusBadge}</div>
      <div class="scope-note">${esc(copy.unverified)}${gap.reason ? ` (${esc(gap.reason)})` : ""}</div>
    </section>`;
  }

  if (!gap.hasGap) {
    return `<section class="card" id="bot-view-section">
      <div class="section-head"><span>${esc(copy.title)}</span>${statusBadge}</div>
      <div class="badges"><span class="badge badge-PASS">SSR = DOM</span></div>
      <div class="scope-note">${esc(copy.matched)}</div>
    </section>`;
  }

  const rows = [];
  for (const b of gap.headerOnlyBlocks) {
    rows.push(`<li><span class="badge badge-FAIL">HTTP ${esc(b.source)}</span> <strong>${esc(copy.headerBlock)}</strong> — ${esc(b.scope)}: <code>${esc(b.directive)}</code></li>`);
  }
  for (const f of gap.findings) {
    const fieldName = copy.fields[f.field] || f.field;
    const reason = copy.codes[f.code] || f.code;
    const extra = f.types?.length ? ` (${f.types.join(", ")})` : "";
    const tone = f.code === "client-only" || f.code === "client-content-growth" ? "FAIL" : "WARN";
    rows.push(`<li><span class="badge badge-${tone}">${esc(fieldName)}</span> ${esc(reason)}${esc(extra)}</li>`);
  }

  return `<section class="card banner banner-WARN" id="bot-view-section">
    <div class="section-head"><span>${esc(copy.title)}</span>${statusBadge}</div>
    <div class="scope-note">${esc(copy.gapFound)}</div>
    <ul class="diff-list">${rows.join("")}</ul>
  </section>`;
}

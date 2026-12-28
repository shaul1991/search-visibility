export const EXPORT_COPY = {
  en: {
    copyMd: "Copy Markdown",
    copiedMd: "Markdown copied!",
    downloadHtml: "Export HTML",
    saveSnapshot: "Save Snapshot",
    savedSnapshot: "Snapshot saved",
    clearSnapshot: "Clear baseline",
    diffTitle: "Changes since last saved audit",
    scoreDelta: "Score",
    resolved: "Resolved",
    regressed: "New issues",
    unchanged: "Still open",
    noChanges: "No score or issue changes since the saved baseline.",
    baselineAt: "Baseline",
    reportTitle: "Search Visibility Audit Report",
    url: "URL",
    score: "Score",
    framework: "Framework",
    summary: "Summary",
    checklist: "Checklist",
    crawlers: "Crawlers (robots.txt)",
    level: "Level",
    item: "Item",
    detail: "Detail",
    status: "Status",
    allowed: "Allowed",
    blocked: "Blocked",
    unverified: "Unverified",
    generatedAt: "Generated at",
    copyFailed: "Copy failed — allow clipboard access",
    brandedReportTitle: "SEO & AI Visibility Audit Report",
    poweredBy: "Powered by Search Visibility (MIT)",
  },
  ko: {
    copyMd: "Markdown 복사",
    copiedMd: "Markdown 복사됨!",
    downloadHtml: "HTML 내보내기",
    saveSnapshot: "스냅샷 저장",
    savedSnapshot: "스냅샷 저장됨",
    clearSnapshot: "기준 초기화",
    diffTitle: "이전 저장 점검 대비 변화",
    scoreDelta: "점수",
    resolved: "해결됨",
    regressed: "신규 문제",
    unchanged: "미해결 유지",
    noChanges: "저장된 기준점 대비 점수나 문제 변화가 없습니다.",
    baselineAt: "기준 시각",
    reportTitle: "Search Visibility 점검 리포트",
    url: "URL",
    score: "점수",
    framework: "프레임워크",
    summary: "요약",
    checklist: "체크리스트",
    crawlers: "크롤러 (robots.txt)",
    level: "수준",
    item: "항목",
    detail: "상세",
    status: "상태",
    allowed: "허용",
    blocked: "차단",
    unverified: "미확인",
    generatedAt: "생성 시각",
    copyFailed: "복사 실패 — 클립보드 권한을 확인하세요",
    brandedReportTitle: "검색·AI 가시성 점검 리포트",
    poweredBy: "Search Visibility(MIT)로 생성",
  },
  ja: {
    copyMd: "Markdownをコピー",
    copiedMd: "コピー完了!",
    downloadHtml: "HTMLを出力",
    saveSnapshot: "スナップショット保存",
    savedSnapshot: "保存しました",
    clearSnapshot: "基準をクリア",
    diffTitle: "前回の保存診断からの変化",
    scoreDelta: "スコア",
    resolved: "解決",
    regressed: "新規問題",
    unchanged: "継続中",
    noChanges: "保存済みの基準からスコア・問題の変化はありません。",
    baselineAt: "基準日時",
    reportTitle: "Search Visibility 診断レポート",
    url: "URL",
    score: "スコア",
    framework: "フレームワーク",
    summary: "サマリー",
    checklist: "チェックリスト",
    crawlers: "クローラー (robots.txt)",
    level: "レベル",
    item: "項目",
    detail: "詳細",
    status: "状態",
    allowed: "許可",
    blocked: "ブロック",
    unverified: "未確認",
    generatedAt: "生成日時",
    copyFailed: "コピー失敗 — クリップボードの許可を確認",
    brandedReportTitle: "SEO・AI 可視性診断レポート",
    poweredBy: "Search Visibility (MIT) で作成",
  },
  es: {
    copyMd: "Copiar Markdown",
    copiedMd: "¡Markdown copiado!",
    downloadHtml: "Exportar HTML",
    saveSnapshot: "Guardar instantánea",
    savedSnapshot: "Instantánea guardada",
    clearSnapshot: "Borrar referencia",
    diffTitle: "Cambios desde la última auditoría guardada",
    scoreDelta: "Puntuación",
    resolved: "Resueltos",
    regressed: "Nuevos problemas",
    unchanged: "Pendientes",
    noChanges: "Sin cambios de puntuación ni de incidencias respecto a la referencia.",
    baselineAt: "Referencia",
    reportTitle: "Informe de auditoría de Search Visibility",
    url: "URL",
    score: "Puntuación",
    framework: "Framework",
    summary: "Resumen",
    checklist: "Lista de verificación",
    crawlers: "Rastreadores (robots.txt)",
    level: "Nivel",
    item: "Elemento",
    detail: "Detalle",
    status: "Estado",
    allowed: "Permitido",
    blocked: "Bloqueado",
    unverified: "Sin verificar",
    generatedAt: "Generado",
    copyFailed: "No se pudo copiar: permite el portapapeles",
    brandedReportTitle: "Informe de auditoría de visibilidad SEO e IA",
    poweredBy: "Generado con Search Visibility (MIT)",
  },
  zh: {
    copyMd: "复制 Markdown",
    copiedMd: "已复制 Markdown!",
    downloadHtml: "导出 HTML",
    saveSnapshot: "保存快照",
    savedSnapshot: "快照已保存",
    clearSnapshot: "清除基准",
    diffTitle: "相比上次保存检测的变化",
    scoreDelta: "评分",
    resolved: "已解决",
    regressed: "新增问题",
    unchanged: "仍待处理",
    noChanges: "相比已保存的基准，评分和问题项无变化。",
    baselineAt: "基准时间",
    reportTitle: "Search Visibility 审计报告",
    url: "URL",
    score: "评分",
    framework: "框架",
    summary: "摘要",
    checklist: "检查项",
    crawlers: "爬虫 (robots.txt)",
    level: "级别",
    item: "项目",
    detail: "详情",
    status: "状态",
    allowed: "允许",
    blocked: "禁止",
    unverified: "未确认",
    generatedAt: "生成时间",
    copyFailed: "复制失败 — 请允许剪贴板权限",
    brandedReportTitle: "SEO 与 AI 可见性审计报告",
    poweredBy: "由 Search Visibility (MIT) 生成",
  },
};

export function normalizeSnapshotKey(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return `${u.origin}${u.pathname}${u.search}`;
  } catch {
    return String(rawUrl || "");
  }
}

export function createSnapshotRecord(report, now = Date.now()) {
  const url = report?.finalUrl || report?.url || "";
  const blocks = Array.isArray(report?.indexing?.blocks) ? report.indexing.blocks : [];
  let blockCursor = 0;
  const blockedSearch = (report?.crawlerMatrix || [])
    .filter((b) => b.allowed === false && ["search", "ai-search", "ai-user", "ai-grounding"].includes(b.role))
    .map((b) => b.agent).sort().join(",");
  const blockedSocial = (report?.crawlerMatrix || [])
    .filter((b) => b.allowed === false && b.role === "social")
    .map((b) => b.agent).sort().join(",");
  const llmsByPath = new Map((Array.isArray(report?.llms) ? report.llms : []).map((l) => [l.path, l]));
  const httpStatus = report?.status ?? report?.indexing?.httpStatus ?? null;
  const unreadable = Boolean(report?.pageAccess || report?.error || (httpStatus !== null && (httpStatus < 200 || httpStatus >= 300)));

  return {
    url,
    key: normalizeSnapshotKey(url),
    lang: report?.locale || report?.lang || null,
    checkedAt: now,
    ...(unreadable && { unreadable }),
    score: typeof report?.score === "number" ? report.score : null,
    counts: {
      PASS: report?.counts?.PASS ?? 0,
      WARN: report?.counts?.WARN ?? 0,
      FAIL: report?.counts?.FAIL ?? 0,
      INFO: report?.counts?.INFO ?? 0,
    },
    items: (report?.items || []).map((i) => {
      let sig = "";
      if ((i.label === "meta robots" || i.label === "X-Robots-Tag") && blockCursor < blocks.length) {
        const b = blocks[blockCursor++];
        sig = `${b.source || ""}:${b.scope || ""}:${b.directive || ""}`;
      } else if (i.category === "crawlers" && i.checkId === "search-crawlers" && blockedSearch) {
        sig = blockedSearch;
      } else if (i.category === "social" && i.checkId === "social-crawlers" && blockedSocial) {
        sig = blockedSocial;
      } else if (i.category === "llms" && llmsByPath.has(i.label)) {
        const l = llmsByPath.get(i.label);
        sig = `${l.path}:${l.status || ""}:${l.reason || (l.present ? "present" : "")}`;
      } else {
        const urls = String(i.detail || "").match(/https?:\/\/[^\s,)"'<>]+/gi);
        if (urls?.length) sig = urls.join("|");
      }
      return {
        category: i.category || "",
        level: i.level || "INFO",
        label: i.label || "",
        detail: i.detail || "",
        ...(i.checkId && { checkId: i.checkId }),
        ...(sig && { sig }),
      };
    }),
  };
}

export function diffSnapshots(previous, current) {
  if (!previous || !current) return null;
  const crossLang = Boolean(previous.lang && current.lang && previous.lang !== current.lang);
  const stableId = (i) => (i.checkId && i.checkId !== "general" && !/^JSON-LD #\d+$/.test(i.label || "") ? i.checkId : i.label || "");
  // 이미지 위주 경고는 페이지에 한 건뿐이고 문장에 글자·이미지 수가 들어간다. 수만 바뀌면 이어지는 문제로 본다.
  const issueKey = (i) => (crossLang || i.checkId === "image-content"
    ? `${i.category || ""}::${stableId(i)}::${i.level || ""}${i.sig ? `::${i.sig}` : ""}`
    : `${i.category || ""}::${stableId(i)}::${i.level || ""}::${i.detail || ""}`);
  const isIssue = (level) => level === "FAIL" || level === "WARN";

  const prevBuckets = new Map();
  for (const item of previous.items || []) {
    if (!isIssue(item.level)) continue;
    const k = issueKey(item);
    if (!prevBuckets.has(k)) prevBuckets.set(k, []);
    prevBuckets.get(k).push(item);
  }
  const currBuckets = new Map();
  for (const item of current.items || []) {
    if (!isIssue(item.level)) continue;
    const k = issueKey(item);
    if (!currBuckets.has(k)) currBuckets.set(k, []);
    currBuckets.get(k).push(item);
  }

  const resolved = [];
  const regressed = [];
  const unchanged = [];
  // 읽지 못한 쪽에 없는 문제는 해결됐는지, 새로 생겼는지 알 수 없다.
  const unverified = [];
  const gone = current.unreadable ? unverified : resolved;
  const added = previous.unreadable && !current.unreadable ? unverified : regressed;

  for (const [k, prevList] of prevBuckets) {
    const currList = currBuckets.get(k) || [];
    const matched = Math.min(prevList.length, currList.length);
    for (let idx = 0; idx < matched; idx++) unchanged.push(currList[idx]);
    for (let idx = matched; idx < prevList.length; idx++) gone.push(prevList[idx]);
  }
  for (const [k, currList] of currBuckets) {
    const prevList = prevBuckets.get(k) || [];
    for (let idx = prevList.length; idx < currList.length; idx++) added.push(currList[idx]);
  }

  const scoreDelta = typeof previous.score === "number" && typeof current.score === "number"
    ? current.score - previous.score
    : null;

  return {
    previousCheckedAt: previous.checkedAt || null,
    previousScore: previous.score ?? null,
    currentScore: current.score ?? null,
    scoreDelta,
    resolved,
    regressed,
    unverified,
    unchangedCount: unchanged.length,
    changed: Boolean((scoreDelta !== null && scoreDelta !== 0) || resolved.length || regressed.length),
  };
}

export function renderSnapshotDiff(diff, lang, esc) {
  if (!diff) return "";
  const copy = EXPORT_COPY[lang] || EXPORT_COPY.en;
  const deltaText = diff.scoreDelta === null
    ? "—"
    : diff.scoreDelta > 0
      ? `+${diff.scoreDelta}`
      : String(diff.scoreDelta);
  const deltaTone = diff.scoreDelta > 0 ? "PASS" : diff.scoreDelta < 0 ? "FAIL" : "INFO";
  const timeStr = diff.previousCheckedAt ? new Date(diff.previousCheckedAt).toLocaleString() : "";

  const listItems = (items, prefix) => items.slice(0, 8).map((i) =>
    `<li><span class="badge badge-${esc(i.level)}">${esc(prefix)} ${esc(i.level)}</span> <strong>${esc(i.label)}</strong></li>`).join("");

  const details = diff.changed
    ? `<ul class="diff-list">${listItems(diff.resolved, "✓")}${listItems(diff.regressed, "!")}</ul>`
    : `<div class="scope-note">${esc(copy.noChanges)}</div>`;

  return `<section class="card diff-card" id="snapshot-diff-section">
    <div class="section-head">
      <span>${esc(copy.diffTitle)}</span>
      <button type="button" class="btn-outline" id="clear-snapshot-btn" style="padding:2px 8px;font-size:11px">${esc(copy.clearSnapshot)}</button>
    </div>
    ${timeStr ? `<div class="scope-note">${esc(copy.baselineAt)}: ${esc(timeStr)}</div>` : ""}
    <div class="badges">
      <span class="badge badge-${deltaTone}">${esc(copy.scoreDelta)} ${esc(deltaText)}</span>
      <span class="badge badge-PASS">${esc(copy.resolved)} ${esc(diff.resolved.length)}</span>
      <span class="badge badge-${diff.regressed.length ? "FAIL" : "INFO"}">${esc(copy.regressed)} ${esc(diff.regressed.length)}</span>
      <span class="badge badge-INFO">${esc(copy.unchanged)} ${esc(diff.unchangedCount)}</span>
    </div>
    ${details}
  </section>`;
}

export function buildMarkdownReport(report, lang = "en", now = new Date()) {
  const copy = EXPORT_COPY[lang] || EXPORT_COPY.en;
  const url = report.finalUrl || report.url || "";
  const scoreText = report.score == null ? "—" : `${report.score}/100`;
  const mdCell = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  const lines = [
    `# ${copy.reportTitle}`,
    "",
    `- **${copy.url}**: ${url}`,
    `- **${copy.score}**: ${scoreText} (PASS ${report.counts?.PASS ?? 0} · WARN ${report.counts?.WARN ?? 0} · FAIL ${report.counts?.FAIL ?? 0} · INFO ${report.counts?.INFO ?? 0})`,
  ];
  if (report.framework?.name) {
    lines.push(`- **${copy.framework}**: ${report.framework.name}`);
  }
  lines.push(`- **${copy.generatedAt}**: ${now.toISOString()}`, "", `## ${copy.checklist}`, "", `| ${copy.level} | ${copy.item} | ${copy.detail} |`, "| --- | --- | --- |");

  const order = { FAIL: 0, WARN: 1, PASS: 2, INFO: 3 };
  const sorted = [...(report.items || [])].sort((a, b) => (order[a.level] ?? 9) - (order[b.level] ?? 9));
  for (const item of sorted) {
    lines.push(`| ${mdCell(item.level)} | ${mdCell(item.label)} | ${mdCell(item.detail)} |`);
  }

  const bots = [...(report.crawlerMatrix || []), ...(report.crawlerUnverified || [])];
  if (bots.length) {
    lines.push("", `## ${copy.crawlers}`, "", `| Bot | ${copy.status} |`, "| --- | --- |");
    for (const b of bots) {
      const status = typeof b.allowed !== "boolean" ? copy.unverified : (b.allowed ? copy.allowed : copy.blocked);
      lines.push(`| ${mdCell(b.agent)} | ${mdCell(status)} |`);
    }
  }
  return lines.join("\n");
}

export function sanitizeBranding({ brandName = "", brandLogo = "", accentColor = "" } = {}) {
  const cleanName = String(brandName || "").trim().replace(/\s+/gu, " ").slice(0, 80);
  let cleanLogo = null;
  const rawLogo = String(brandLogo || "").trim();
  if (/^https:\/\//i.test(rawLogo)) {
    try {
      const u = new URL(rawLogo);
      // 로고 출처를 CSP img-src에 그대로 넣는다. URL 파서는 호스트에 " ; , * ' 를 허용하므로,
      // CSP host-source 문법(영문 소문자·숫자·하이픈 라벨을 점으로 이은 것, IDN은 punycode)에 맞는 호스트만 받는다.
      // 브라우저도 이 문법을 벗어난 출처는 무시하므로 버려지는 로고는 원래 표시되지 않는 것뿐이다.
      const cspHost = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/.test(u.hostname);
      if (u.protocol === "https:" && !u.username && !u.password && cspHost) cleanLogo = u.href;
    } catch {}
  }
  const rawAccent = String(accentColor || "").trim();
  const cleanAccent = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(rawAccent) ? rawAccent : "#1b3a2d";
  return { brandName: cleanName, brandLogo: cleanLogo, accentColor: cleanAccent };
}

// 액센트 색 위·흰 종이 위에 쓸 글자색을 WCAG 2 상대 휘도로 고른다(명암비 4.5:1 이상).
// 웹 화면에 fn.toString()으로 주입되므로 바깥 식별자를 쓰지 않는다.
export function brandPalette(accentColor = "#1b3a2d") {
  const fallback = "#1b3a2d";
  const raw = String(accentColor || "").trim();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(raw);
  const hex = short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : raw;
  const accent = (/^#[0-9a-f]{6}$/i.test(hex) ? hex : fallback).toLowerCase();
  const luminance = (color) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(color.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const onAccent = contrast(accent, "#ffffff") >= contrast(accent, "#000000") ? "#ffffff" : "#000000";
  const accentOnWhite = contrast(accent, "#ffffff") >= 4.5 ? accent : "#17231e";
  // 흰 종이 위 액센트 선. 흰색에 가까운 액센트(명암비 1.1 미만)는 선이 보이지 않으므로 옅은 회녹색으로 바꾼다.
  // 노랑(#ffeb3b, 1.22:1)처럼 밝아도 색이 보이는 액센트는 브랜드 색을 그대로 둔다.
  const rule = contrast(accent, "#ffffff") >= 1.1 ? accent : "#c7d5cb";
  return {
    accent,
    onAccent,
    onAccentContrast: Math.round(contrast(accent, onAccent) * 100) / 100,
    accentOnWhite,
    accentOnWhiteContrast: Math.round(contrast(accentOnWhite, "#ffffff") * 100) / 100,
    rule,
  };
}

// 클립보드 쓰기가 실패하면 '복사됨' 대신 실패 문구를 보여 준다. 웹 화면에 fn.toString()으로 주입된다.
export async function copyTextWithFeedback(button, text, labels = {}, clipboard = globalThis.navigator?.clipboard) {
  let copied = false;
  try {
    await clipboard.writeText(String(text ?? ""));
    copied = true;
  } catch {
    copied = false;
  }
  if (button) {
    button.textContent = copied ? labels.copied : labels.failed;
    if (labels.idle !== undefined) setTimeout(() => { button.textContent = labels.idle; }, copied ? 1600 : 4000);
  }
  return copied;
}

export const PORTFOLIO_COPY = {
  en: { title: "Multi-Site Portfolio Overview", site: "Site / Brand", pages: "Pages", fail: "FAIL", warn: "WARN", ai: "AI Citations", checked: "Generated" },
  ko: { title: "다중 사이트 포트폴리오 요약", site: "사이트 / 브랜드", pages: "페이지", fail: "FAIL", warn: "WARN", ai: "AI 인용", checked: "생성 시각" },
  ja: { title: "マルチサイト・ポートフォリオ概要", site: "サイト / ブランド", pages: "ページ", fail: "FAIL", warn: "WARN", ai: "AI引用", checked: "生成日時" },
  es: { title: "Resumen de cartera multisitio", site: "Sitio / Marca", pages: "Páginas", fail: "FAIL", warn: "WARN", ai: "Citas IA", checked: "Generado" },
  zh: { title: "多站点组合概览", site: "站点 / 品牌", pages: "页面", fail: "FAIL", warn: "WARN", ai: "AI 引用", checked: "生成时间" },
};

export function buildPortfolioSummary(reports = []) {
  return (Array.isArray(reports) ? reports : []).filter(Boolean).map((r) => {
    const pages = Array.isArray(r.site?.pages) ? r.site.pages : [];
    const results = pages.flatMap((p) => p.results || []);
    const fail = results.filter((x) => x.level === "FAIL").length;
    const warn = results.filter((x) => x.level === "WARN").length;
    const firstUrl = pages[0]?.finalUrl || pages[0]?.target || "";
    const label = r.brand || firstUrl || "Untitled";
    const sampleSize = r.ai?.sampleSize ?? 0;
    const citations = r.ai?.citations ?? 0;
    return {
      label,
      pageCount: pages.length,
      fail,
      warn,
      aiText: sampleSize > 0 ? `${citations}/${sampleSize}` : "—",
      generatedAt: r.generatedAt || "",
    };
  });
}

export function renderPortfolioTable(rows, lang, esc) {
  if (!Array.isArray(rows) || rows.length < 2) return "";
  const copy = PORTFOLIO_COPY[lang] || PORTFOLIO_COPY.en;
  const body = rows.map((row) =>
    `<tr><td><strong>${esc(row.label)}</strong></td><td>${esc(row.pageCount)}</td><td><span class="tag${row.fail ? " fail" : ""}">${esc(row.fail)}</span></td><td><span class="tag${row.warn ? " warn" : ""}">${esc(row.warn)}</span></td><td>${esc(row.aiText)}</td><td>${esc(row.generatedAt ? row.generatedAt.slice(0, 10) : "—")}</td></tr>`).join("");
  return `<section class="card" id="portfolio-overview"><h2>${esc(copy.title)}</h2><div class="scroll"><table><thead><tr><th>${esc(copy.site)}</th><th>${esc(copy.pages)}</th><th>${esc(copy.fail)}</th><th>${esc(copy.warn)}</th><th>${esc(copy.ai)}</th><th>${esc(copy.checked)}</th></tr></thead><tbody>${body}</tbody></table></div></section>`;
}

export function buildStandaloneHtmlReport(report, lang = "en", now = new Date(), branding = null) {
  const copy = EXPORT_COPY[lang] || EXPORT_COPY.en;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brand = sanitizeBranding(branding || report?.branding || {});
  const palette = brandPalette(brand.accentColor);
  // 화이트라벨이면 제목에서 제품명을 빼고 브랜드를 앞세운다. 제품 표기는 바닥글에 작게 남긴다.
  const heading = brand.brandName ? `${brand.brandName} — ${copy.brandedReportTitle || copy.reportTitle}` : copy.reportTitle;
  let logoOrigin = "";
  try { logoOrigin = brand.brandLogo ? new URL(brand.brandLogo).origin : ""; } catch { logoOrigin = ""; }
  const csp = `default-src 'none'; style-src 'unsafe-inline';${logoOrigin ? ` img-src ${logoOrigin};` : ""} base-uri 'none'; form-action 'none'`;
  const url = report.finalUrl || report.url || "";
  const scoreText = report.score == null ? "—" : `${report.score} / 100`;
  const order = { FAIL: 0, WARN: 1, PASS: 2, INFO: 3 };
  const sorted = [...(report.items || [])].sort((a, b) => (order[a.level] ?? 9) - (order[b.level] ?? 9));

  const rows = sorted.map((i) =>
    `<tr><td><span class="b b-${esc(i.level)}">${esc(i.level)}</span></td><td><strong>${esc(i.label)}</strong></td><td>${esc(i.detail)}</td></tr>`).join("");
  const bots = [...(report.crawlerMatrix || []), ...(report.crawlerUnverified || [])];
  const botRows = bots.map((b) => {
    const status = typeof b.allowed !== "boolean" ? copy.unverified : (b.allowed ? copy.allowed : copy.blocked);
    const tone = typeof b.allowed !== "boolean" ? "INFO" : (b.allowed ? "PASS" : "WARN");
    return `<tr><td>${esc(b.agent)}</td><td><span class="b b-${tone}">${esc(status)}</span></td></tr>`;
  }).join("");

  return `<!doctype html>
<html lang="${esc(lang)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="${esc(csp)}" />
  <title>${esc(heading)} — ${esc(url)}</title>
  <style>
    @page{size:A4;margin:14mm}
    body{font-family:-apple-system,BlinkMacSystemFont,"Pretendard","Segoe UI",sans-serif;background:#f6f6f2;color:#17231e;margin:0;padding:24px;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .wrap{max-width:920px;margin:0 auto}
    .card{background:#fff;border:1px solid #e2e5df;border-radius:12px;padding:18px;margin-bottom:16px;break-inside:avoid}
    .brand-bar{display:flex;align-items:center;gap:10px;border-top:4px solid ${esc(palette.rule)};padding-top:12px}
    .brand-logo{height:28px;max-width:160px;object-fit:contain}
    h1{margin:0 0 8px;font-size:22px;color:${esc(palette.accentOnWhite)}}
    h2{margin:0 0 12px;font-size:16px;color:${esc(palette.accentOnWhite)};break-after:avoid}
    .powered{margin:8px 0 0;font-size:11px;color:#56635c;text-align:center}
    .meta{font-size:13px;color:#56635c;word-break:break-all}
    .score{font-size:32px;font-weight:800;margin:8px 0}
    table{width:100%;border-collapse:collapse;font-size:13px}
    th,td{text-align:left;padding:8px 10px;border-top:1px solid #e2e5df;vertical-align:top;word-break:break-word}
    th{background:#f6f6f2;font-weight:700}
    .b{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700}
    .b-PASS{background:#e7f5ee;color:#14532d}.b-WARN{background:#fef3c7;color:#92400e}.b-FAIL{background:#fee2e2;color:#991b1b}.b-INFO{background:#e5eef5;color:#1e3a5f}
    @media print{body{background:#fff;padding:0}.card{background:#fff;border:1px solid #d5dad2;box-shadow:none}.brand-bar{border-top:4px solid ${esc(palette.rule)}}h1,h2{color:${esc(palette.accentOnWhite)}}}
  </style>
</head>
<body>
  <div class="wrap">
    <section class="card brand-bar">
      ${brand.brandLogo ? `<img class="brand-logo" src="${esc(brand.brandLogo)}" alt="${esc(brand.brandName || "Brand")}" referrerpolicy="no-referrer" />` : ""}
      <div>
        <h1>${esc(heading)}</h1>
        <div class="meta">${esc(copy.url)}: ${esc(url)}</div>
        ${report.framework?.name ? `<div class="meta">${esc(copy.framework)}: ${esc(report.framework.name)}</div>` : ""}
        <div class="meta">${esc(copy.generatedAt)}: ${esc(now.toISOString())}</div>
        <div class="score">${esc(scoreText)}</div>
        <div>
          <span class="b b-PASS">PASS ${esc(report.counts?.PASS ?? 0)}</span>
          <span class="b b-WARN">WARN ${esc(report.counts?.WARN ?? 0)}</span>
          <span class="b b-FAIL">FAIL ${esc(report.counts?.FAIL ?? 0)}</span>
          <span class="b b-INFO">INFO ${esc(report.counts?.INFO ?? 0)}</span>
        </div>
      </div>
    </section>
    <section class="card">
      <h2>${esc(copy.checklist)}</h2>
      <table><thead><tr><th>${esc(copy.level)}</th><th>${esc(copy.item)}</th><th>${esc(copy.detail)}</th></tr></thead><tbody>${rows}</tbody></table>
    </section>
    ${botRows ? `<section class="card"><h2>${esc(copy.crawlers)}</h2><table><thead><tr><th>Bot</th><th>${esc(copy.status)}</th></tr></thead><tbody>${botRows}</tbody></table></section>` : ""}
    ${brand.brandName ? `<p class="powered">${esc(copy.poweredBy || "Powered by Search Visibility (MIT)")}</p>` : ""}
  </div>
</body>
</html>`;
}

export function downloadTextFile(content, filename, mimeType, doc = document) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = doc.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

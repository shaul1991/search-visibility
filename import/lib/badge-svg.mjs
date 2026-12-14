// copiedBadgeTrimmed: 대상 URL의 쿼리·#을 지우고 복사했을 때(배지가 쿼리 없는 주소를 가리킨다는 안내).
export const BADGE_COPY = {
  en: { copyBadge: "Copy Badge Markdown", copiedBadge: "Badge Markdown copied!", copiedBadgeTrimmed: "Badge copied (query and # removed)" },
  ko: { copyBadge: "배지 Markdown 복사", copiedBadge: "배지 Markdown 복사됨!", copiedBadgeTrimmed: "배지 복사됨 (쿼리·# 제외)" },
  ja: { copyBadge: "バッジMarkdownをコピー", copiedBadge: "コピー完了!", copiedBadgeTrimmed: "コピー完了(クエリと#は除外)" },
  es: { copyBadge: "Copiar insignia Markdown", copiedBadge: "¡Insignia copiada!", copiedBadgeTrimmed: "¡Insignia copiada! (sin consulta ni #)" },
  zh: { copyBadge: "复制徽章 Markdown", copiedBadge: "已复制徽章 Markdown!", copiedBadgeTrimmed: "已复制徽章(已去除查询参数和 #)" },
};

export function badgeColorForScore(score) {
  if (typeof score !== "number" || !Number.isFinite(score)) return "#64748b";
  if (score >= 90) return "#16a34a";
  if (score >= 70) return "#d97706";
  return "#dc2626";
}

export function renderVisibilityBadgeSvg({ label = "Search & AI Visibility", score = null, value = null, style = "flat" } = {}) {
  const escXml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cleanLabel = String(label || "Search & AI Visibility").trim().slice(0, 40) || "Search & AI Visibility";
  const cleanValue = value !== null && value !== undefined
    ? String(value).trim().slice(0, 24)
    : (typeof score === "number" && Number.isFinite(score) ? `${Math.round(score)}/100` : "unverified");
  const color = value !== null && value !== undefined && typeof score !== "number"
    ? "#64748b"
    : badgeColorForScore(score);

  const charWidth = (text) => [...text].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 127 ? 11 : 6.6), 0);
  const leftW = Math.max(48, Math.round(charWidth(cleanLabel) + 14));
  const rightW = Math.max(44, Math.round(charWidth(cleanValue) + 14));
  const totalW = leftW + rightW;
  const rx = style === "flat-square" ? 0 : 3;
  const leftX = Math.round(leftW / 2);
  const rightX = leftW + Math.round(rightW / 2);
  const aria = `${cleanLabel}: ${cleanValue}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="20" role="img" aria-label="${escXml(aria)}">
  <title>${escXml(aria)}</title>
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r"><rect width="${totalW}" height="20" rx="${rx}" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${leftW}" height="20" fill="#1b3a2d"/>
    <rect x="${leftW}" width="${rightW}" height="20" fill="${color}"/>
    <rect width="${totalW}" height="20" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="11">
    <text x="${leftX}" y="14" fill="#010101" fill-opacity=".3">${escXml(cleanLabel)}</text>
    <text x="${leftX}" y="13" fill="#fff">${escXml(cleanLabel)}</text>
    <text x="${rightX}" y="14" fill="#010101" fill-opacity=".3">${escXml(cleanValue)}</text>
    <text x="${rightX}" y="13" fill="#fff">${escXml(cleanValue)}</text>
  </g>
</svg>`;
}

// 배지 API는 Worker에만 있다. 공식 웹 도메인(js.org, GitHub Pages)에는 /api/가 없으므로 apiBase로 쓰지 않는다.
// 배지는 공개 README에 붙으므로 대상 URL의 계정 정보·쿼리·#fragment(세션·토큰)를 지운다.
// 웹 화면에 fn.toString()으로 주입되므로 바깥 식별자를 쓰지 않는다.
export function buildBadgeMarkdown(targetUrl, { apiBase = "https://search-visibility-web.shaul1991.workers.dev", webBase = "https://search-visibility.js.org", lang = "en", label = "Search & AI Visibility" } = {}) {
  let publicUrl = String(targetUrl ?? "").trim();
  try {
    const parsed = new URL(publicUrl);
    parsed.username = "";
    parsed.password = "";
    parsed.search = "";
    parsed.hash = "";
    publicUrl = parsed.href;
  } catch {
    publicUrl = publicUrl.replace(/[?#][\s\S]*$/, "").replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, "$1");
  }
  // encodeURIComponent는 ( )를 남긴다. Markdown 링크 주소가 첫 ')'에서 끝나지 않게 %28·%29로 바꾼다.
  const encoded = encodeURIComponent(publicUrl).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"));
  const badgeUrl = `${apiBase.replace(/\/$/, "")}/api/badge.svg?url=${encoded}`;
  const reportUrl = `${webBase.replace(/\/$/, "")}/?url=${encoded}&lang=${encodeURIComponent(lang)}`;
  return `[![${label}](${badgeUrl})](${reportUrl})`;
}

import { actionView, contentView } from "../skills/seo-orchestrator/scripts/action-plan.mjs";
import { collectUsage, usageClient } from "./usage.mjs";
import { CRAWLER_SCOPE_NOTES } from "../skills/seo-orchestrator/scripts/robots.mjs";
import { AUDIT_CHECK_HELP, AUDIT_HELP_COPY, FINDING_HELP_ALIASES, auditHelp, findingHelpKey, renderAuditHelp } from "../skills/seo-orchestrator/scripts/audit-help.mjs";
import { CI_RULES, CI_SEVERITIES, applyCiSeverity, ciGateSarif, ciPageFindings, evaluateCiGate, validateCiRules, validateMinScore } from "../skills/seo-orchestrator/scripts/ci-gate.mjs";
import { CI_GATE_COPY, renderCiGate } from "../skills/seo-orchestrator/scripts/ci-gate-copy.mjs";
import { parseGenerationTargets, validateRobotsPolicy } from "../skills/seo-orchestrator/scripts/generate-assets.mjs";
import { LLMS_STATUS_COPY, llmsContentFinding, llmsHttpFinding, llmsPromptLines, localizeLlmsItems } from "../skills/seo-orchestrator/scripts/llms-status.mjs";
import { IMAGE_COPY, imageFindings, localizeImageItems } from "../skills/seo-orchestrator/scripts/image-content.mjs";
import { PAGE_ACCESS_COPY, describePageAccess, normalizePageAccessReport, pageAccessIssue, pageAccessPrompt } from "../skills/seo-orchestrator/scripts/page-access.mjs";
import { ROADMAP_COPY, downloadJson, renderDrafts } from "../skills/seo-orchestrator/scripts/roadmap-copy.mjs";
import { SOCIAL_PREVIEW_COPY, SOCIAL_PREVIEW_PLATFORMS, renderSocialPreview } from "../skills/seo-orchestrator/scripts/social-preview.mjs";
import { EXPORT_COPY, brandPalette, buildMarkdownReport, buildStandaloneHtmlReport, copyTextWithFeedback, createSnapshotRecord, diffSnapshots, downloadTextFile, normalizeSnapshotKey, renderSnapshotDiff, sanitizeBranding } from "../skills/seo-orchestrator/scripts/popup-export.mjs";
import { FRAMEWORK_SPECS, frameworkPromptLine } from "../skills/seo-orchestrator/scripts/framework-detect.mjs";
import { BADGE_COPY, buildBadgeMarkdown, renderVisibilityBadgeSvg } from "../skills/seo-orchestrator/scripts/badge-svg.mjs";
import { MONITOR_COPY, buildMonitorWorkflow } from "../skills/seo-orchestrator/scripts/monitor-template.mjs";
import { verifyCommand } from "../skills/seo-orchestrator/scripts/command.mjs";
import { runWebAudit, validatePublicUrl } from "./audit.mjs";

const APP_VERSION = "1.12.0";
// 공식 도메인. Worker가 workers.dev 같은 다른 호스트로 열려도 canonical·og:url·sitemap은 여기를 가리킨다.
// API(/api/audit, /api/badge.svg)는 Worker에만 있으므로 요청한 호스트를 그대로 쓴다.
const OFFICIAL_ORIGIN = "https://search-visibility.js.org";
// 모든 응답에 붙이는 기본 보안 헤더. 인라인 스크립트를 막지 않는 지시어만 쓴다.
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};
const PAGE_SECURITY_HEADERS = {
  ...SECURITY_HEADERS,
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
};
// Response.redirect()의 헤더는 바꿀 수 없으므로 보안 헤더를 붙인 302 응답을 직접 만든다.
function redirectResponse(location) {
  return new Response(null, { status: 302, headers: { Location: location, ...SECURITY_HEADERS } });
}
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;
const rateBuckets = new Map();

function checkRateLimit(ip) {
  const now = Date.now();
  const key = ip || "unknown";
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { ok: true, remaining: RATE_LIMIT_MAX - 1 };
  }
  if (bucket.count >= RATE_LIMIT_MAX) {
    return { ok: false, remaining: 0, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  bucket.count += 1;
  return { ok: true, remaining: RATE_LIMIT_MAX - bucket.count };
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

function renderHtml(origin) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Search Visibility · Free Live SEO & AI Audit Checklist</title>
  <meta name="description" content="Audit any public URL in 10 seconds for technical SEO, robots.txt AI crawlers, llms.txt, social previews, JSON-LD, and get a ready-to-paste AI fix prompt." />
  <meta name="theme-color" content="#1b3a2d" />
  <meta name="apple-mobile-web-app-title" content="Search Visibility" />
  <link rel="canonical" href="${OFFICIAL_ORIGIN}/" />
  <link rel="icon" type="image/png" href="${origin}/logo.png" />
  <link rel="apple-touch-icon" href="${origin}/logo.png" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Search Visibility" />
  <meta property="og:title" content="Search Visibility · Free Live SEO & AI Visibility Checklist" />
  <meta property="og:description" content="Check if your site is ready for Google, ChatGPT, and Perplexity in 10 seconds — zero install, MIT open source." />
  <meta property="og:url" content="${OFFICIAL_ORIGIN}/" />
  <meta property="og:image" content="${origin}/logo.png" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="Search Visibility · Free Live SEO & AI Visibility Checklist" />
  <meta name="twitter:description" content="Audit any public URL in 10 seconds for Google, ChatGPT, Perplexity, Telegram & Discord readiness — zero install, 5 languages." />
  <meta name="twitter:image" content="${origin}/logo.png" />
  <script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "Search Visibility Checklist",
    url: `${OFFICIAL_ORIGIN}/`,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  })}</script>
  <style>
    :root {
      --bg: #f6f6f2;
      --card: #ffffff;
      --ink: #17231e;
      --muted: #56635c;
      --line: #e2e5df;
      --brand: #1b3a2d;
      --brand-hover: #244d3c;
      --pass-bg: #e7f5ee; --pass-ink: #14532d;
      --warn-bg: #fef3c7; --warn-ink: #92400e;
      --fail-bg: #fee2e2; --fail-ink: #991b1b;
      --info-bg: #e5eef5; --info-ink: #1e3a5f;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Pretendard", "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--ink); line-height: 1.55; }
    header { background: var(--brand); color: #fff; padding: 36px 20px 44px; }
    .wrap { max-width: 980px; margin: 0 auto; }
    .top-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 18px; font-size: 14px; flex-wrap: wrap; }
    .top-bar a { color: #d6e7de; text-decoration: none; }
    .top-bar a:hover { text-decoration: underline; }
    .brand-link { display: inline-flex; align-items: center; gap: 8px; font-weight: 600; }
    .brand-link img { border-radius: 6px; display: block; }
    .top-actions { display: inline-flex; align-items: center; gap: 8px; }
    .gh-pill { display: inline-flex; align-items: center; gap: 6px; background: rgba(255,255,255,0.14); color: #fff !important; border: 1px solid rgba(255,255,255,0.28); border-radius: 999px; padding: 5px 12px; font-size: 13px; font-weight: 600; text-decoration: none !important; }
    .gh-pill:hover { background: rgba(255,255,255,0.24); }
    .lang-select { background: rgba(255,255,255,0.14); color: #fff; border: 1px solid rgba(255,255,255,0.28); border-radius: 999px; padding: 5px 12px; font-size: 13px; font-weight: 600; cursor: pointer; outline: none; }
    .lang-select option { color: var(--ink); background: #fff; }
    h1 { margin: 0 0 8px; font-size: clamp(26px, 4vw, 36px); letter-spacing: -0.02em; }
    .subtitle { margin: 0 0 24px; color: #cde0d6; font-size: 16px; max-width: 720px; }
    .search-form { display: flex; gap: 10px; flex-wrap: wrap; }
    .search-form input { flex: 1 1 320px; padding: 14px 16px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.25); font-size: 16px; background: #fff; color: var(--ink); outline: none; }
    .search-form input:focus { box-shadow: 0 0 0 3px rgba(134, 239, 172, 0.45); }
    .search-form button[type="submit"] { padding: 14px 24px; border-radius: 10px; border: 0; background: #34d399; color: #09261b; font-size: 15px; font-weight: 700; cursor: pointer; }
    .search-form button[type="submit"]:hover { background: #2cc18b; }
    .search-form button[disabled] { opacity: 0.65; cursor: wait; }
    .examples { margin-top: 12px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; color: #cde0d6; }
    .examples button { background: rgba(255,255,255,0.14); color: #fff; border: 1px solid rgba(255,255,255,0.22); border-radius: 999px; padding: 4px 11px; cursor: pointer; font-size: 12px; }
    .examples button:hover { background: rgba(255,255,255,0.24); }
    main { padding: 28px 20px 64px; }
    .card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 20px 22px; margin-bottom: 18px; }
    #ci-gate summary { cursor: pointer; font-weight: 700; }
    .ci-rule { display: block; margin-top: 6px; }
    .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin-bottom: 18px; }
    .stat-card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 18px 20px; }
    .stat-label { font-size: 13px; color: var(--muted); margin-bottom: 6px; }
    .stat-value { font-size: 30px; font-weight: 800; letter-spacing: -0.02em; }
    .badges { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
    .badge { display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
    .badge-PASS { background: var(--pass-bg); color: var(--pass-ink); }
    .badge-WARN { background: var(--warn-bg); color: var(--warn-ink); }
    .badge-FAIL { background: var(--fail-bg); color: var(--fail-ink); }
    .badge-INFO { background: var(--info-bg); color: var(--info-ink); }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
    .btn-outline { background: #fff; color: var(--ink); border: 1px solid var(--line); border-radius: 8px; padding: 8px 13px; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 6px; }
    .btn-outline:hover { background: #f2f4f0; }
    .bot-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; margin-top: 12px; }
    .bot-pill { border: 1px solid var(--line); border-radius: 10px; padding: 11px 12px; display: flex; flex-direction: column; gap: 8px; min-width: 0; transition: border-color 0.15s, background 0.15s; }
    .bot-pill.changed { border-color: #16a34a; background: #f0fdf4; }
    .bot-pill .bot-name { font-weight: 700; font-size: 13px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .bot-pill .bot-agent { overflow-wrap: anywhere; min-width: 0; }
    .bot-pill .bot-meta { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px 8px; font-size: 12px; color: var(--muted); min-width: 0; }
    .bot-pill .bot-label { min-width: 0; overflow-wrap: anywhere; }
    .bot-pill .bot-badges { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-left: auto; flex-shrink: 0; }
    .bot-pill .badge { padding: 2px 8px; font-size: 11px; white-space: nowrap; }
    .bot-switch { position: relative; display: inline-block; width: 38px; height: 22px; flex-shrink: 0; cursor: pointer; }
    .bot-switch input { opacity: 0; width: 0; height: 0; }
    .bot-slider { position: absolute; inset: 0; background: #d6d9d2; border-radius: 999px; transition: background 0.15s; }
    .bot-slider::before { content: ""; position: absolute; height: 16px; width: 16px; left: 3px; bottom: 3px; background: #fff; border-radius: 50%; transition: transform 0.15s; box-shadow: 0 1px 2px rgba(0,0,0,0.2); }
    .bot-switch input:checked + .bot-slider { background: #16a34a; }
    .bot-switch input:checked + .bot-slider::before { transform: translateX(16px); }
    .bot-switch input:focus-visible + .bot-slider { box-shadow: 0 0 0 3px rgba(22,163,74,0.35); }
    .bot-hint { margin: 0; font-size: 13px; color: var(--muted); }
    .bot-header-actions { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .cat-title { margin: 0 0 12px; font-size: 17px; display: flex; justify-content: space-between; align-items: center; }
    .check-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
    .check-row { display: grid; grid-template-columns: 64px minmax(140px, 210px) 1fr; gap: 12px; align-items: start; padding-top: 10px; border-top: 1px solid var(--line); font-size: 14px; }
    .check-row:first-child { border-top: 0; padding-top: 0; }
    .check-label { font-weight: 600; }
    .check-detail { color: var(--muted); word-break: break-word; }
    .audit-help { display: inline-block; vertical-align: middle; margin-inline-start: 4px; font-size: 12px; font-weight: 400; }
    .audit-help[open] { display: block; margin: 6px 0; }
    .audit-help > summary { display: inline-grid; place-items: center; border: 1px solid #8798a7; border-radius: 50%; inline-size: 1.5rem; block-size: 1.5rem; color: var(--muted); list-style: none; cursor: pointer; }
    .audit-help > summary::-webkit-details-marker { display: none; }
    .audit-help > summary:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
    .audit-help-body { margin: 4px 0; color: var(--muted); overflow-wrap: anywhere; }
    .audit-help-body p { margin: 4px 0; }
    .ci-help-row { display: flex; align-items: baseline; gap: 4px; flex-wrap: wrap; }
    .error-box { background: var(--fail-bg); color: var(--fail-ink); border-radius: 12px; padding: 16px 18px; font-weight: 600; margin-bottom: 18px; }
    .loading-box { text-align: center; padding: 48px 20px; color: var(--muted); }
    .cta-box { background: #173126; color: #fff; border-radius: 14px; padding: 22px 24px; margin-top: 24px; }
    .cta-box h3 { margin: 0 0 8px; font-size: 18px; }
    .cta-box p { margin: 0 0 14px; color: #cde0d6; font-size: 14px; }
    .code-line { background: rgba(0,0,0,0.35); border-radius: 8px; padding: 10px 14px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; overflow-x: auto; color: #a7f3d0; }
    .prompt-card { border-color: #b7d8c7; background: #f3faf6; }
    .prompt-box { margin: 12px 0 0; background: #10241c; color: #e6f4ec; border-radius: 10px; padding: 14px 16px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; max-height: 320px; overflow-y: auto; }
    .btn-primary { background: var(--brand); color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-size: 13px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
    .btn-primary:hover { background: var(--brand-hover); }
    .tools-grid { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .hidden { display: none; }
    .intent.usage { justify-content:center; font-size:13px; line-height:1.55; color:#c3d4ce; text-align:left; }
    .usage input { flex-shrink:0; accent-color:#34d399; }
    .intent { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 14px; color: #e3efe9; }
    .index-banner h2 { margin: 0 0 8px; font-size: 18px; }
    .index-banner ul { margin: 0 0 8px; padding-left: 20px; overflow-wrap: anywhere; }
    .index-banner p { margin: 0; font-size: 13px; }
    .tone-FAIL { background: var(--fail-bg); color: var(--fail-ink); border-color: var(--fail-ink); }
    .tone-WARN { background: var(--warn-bg); color: var(--warn-ink); border-color: var(--warn-ink); }
    .tone-INFO { background: var(--info-bg); color: var(--info-ink); }
    @media (max-width: 680px) {
      .check-row { grid-template-columns: 60px 1fr; }
      .check-detail { grid-column: 1 / -1; }
    }
    .site-footer { border-top: 1px solid var(--line); margin-top: 28px; padding: 28px 0 40px; color: var(--muted); }
    .footer-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
    .footer-title { margin: 0; font-size: 14px; font-weight: 700; color: var(--ink); }
    .footer-sub { margin: 0; font-size: 13px; color: var(--muted); }
    .footer-channels { display: flex; flex-wrap: wrap; gap: 8px; list-style: none; padding: 0; margin: 0 0 18px; }
    .channel-pill { display: inline-flex; align-items: center; gap: 7px; padding: 7px 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font-size: 13px; font-weight: 600; text-decoration: none; transition: border-color .15s, color .15s, transform .15s; }
    .channel-pill:hover { border-color: var(--accent); color: var(--accent); transform: translateY(-1px); text-decoration: none; }
    .channel-pill svg { flex-shrink: 0; opacity: .82; }
    .footer-meta { margin: 0; font-size: 12px; color: var(--muted); }
    .ver-pill { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px; background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.24); color: #e8f5ee; font-size: 11px; font-weight: 700; letter-spacing: .02em; }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
    .skip-link { position: absolute; left: -9999px; top: 0; z-index: 1000; background: #fff; color: #0f3d28; padding: 10px 14px; font-weight: 700; border-radius: 0 0 8px 0; text-decoration: none; box-shadow: 0 4px 12px rgba(0,0,0,.25); }
    .skip-link:focus { left: 12px; top: 8px; outline: 3px solid #16a34a; outline-offset: 2px; }
    .fw-pill { display: inline-flex; align-items: center; margin-top: 6px; padding: 2px 9px; border-radius: 999px; background: #eef6f1; color: var(--brand); font-size: 12px; font-weight: 700; }
    .section-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; font-weight: 700; font-size: 16px; }
    .scope-note { margin: 4px 0 8px; font-size: 12px; color: var(--muted); }
    .diff-list { margin: 10px 0 0; padding-left: 18px; font-size: 13px; display: flex; flex-direction: column; gap: 6px; }
    .sp-tabs { display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0 12px; }
    .sp-tab { background: #f2f4f0; color: var(--ink); border: 1px solid var(--line); border-radius: 999px; padding: 5px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
    .sp-tab.active { background: var(--brand); color: #fff; border-color: var(--brand); }
    .sp-stage { max-width: 520px; }
    .sp-card { border: 1px solid var(--line); border-radius: 10px; overflow: hidden; background: #fff; }
    .sp-media-wide { width: 100%; aspect-ratio: 1.91 / 1; background: #ecefe9; overflow: hidden; display: flex; align-items: center; justify-content: center; }
    .sp-media-wide img, .sp-media-square img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .sp-x-compact { display: flex; align-items: stretch; }
    .sp-media-square { width: 120px; min-height: 120px; flex-shrink: 0; background: #ecefe9; overflow: hidden; display: flex; align-items: center; justify-content: center; }
    .sp-empty, .sp-empty-inline { color: var(--muted); font-size: 12px; text-align: center; padding: 10px; }
    .sp-empty-inline { text-align: left; padding: 6px 0 0; }
    .sp-body { padding: 11px 14px; min-width: 0; }
    .sp-title { font-weight: 700; font-size: 14px; color: var(--ink); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .sp-desc { font-size: 12px; color: var(--muted); margin-top: 4px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .sp-domain { font-size: 11px; color: var(--muted); margin-top: 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sp-linkedin .sp-body { background: #f3f6f8; }
    .sp-slack { display: flex; border: 0; border-radius: 0; background: transparent; }
    .sp-slack-bar { width: 4px; border-radius: 2px; background: #d1d5db; flex-shrink: 0; }
    .sp-slack .sp-title { color: #1264a3; }
    .sp-media-slack img { margin-top: 8px; max-width: 100%; max-height: 180px; border-radius: 6px; object-fit: cover; display: block; }
    .sp-discord { background: #2b2d31; color: #f2f3f5; border: 0; border-left: 4px solid #1b3a2d; border-radius: 6px; }
    .sp-discord .sp-domain { color: #b5bac1; }
    .sp-discord .sp-title { color: #00a8fc; }
    .sp-discord .sp-desc { color: #dbdee1; }
    .sp-media-discord img { margin-top: 8px; max-width: 100%; max-height: 180px; border-radius: 4px; object-fit: cover; display: block; }
    .sp-kakao { border-color: #e5e0c8; background: #fffef7; }
    .sp-kakao .sp-domain { border-top: 1px solid #f0ebd6; padding-top: 6px; margin-top: 8px; }
  </style>
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to main content</a>
  <header>
    <div class="wrap">
      <div class="top-bar">
        <a class="brand-link" href="https://github.com/shaul1991/search-visibility" target="_blank" rel="noopener">
          <img src="/logo.png" alt="Search Visibility logo" width="24" height="24" />
          <span>Search Visibility · Open Source (MIT)</span>
          <span class="ver-pill" title="Release version">v${APP_VERSION}</span>
        </a>
        <div class="top-actions">
          <a class="gh-pill" href="https://github.com/shaul1991/search-visibility" target="_blank" rel="noopener">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
            <span>shaul1991/search-visibility ↗</span>
          </a>
          <select id="lang-select" class="lang-select" aria-label="Language">
            <option value="en">English</option>
            <option value="ko">한국어</option>
            <option value="ja">日本語</option>
            <option value="es">Español</option>
            <option value="zh">简体中文</option>
          </select>
        </div>
      </div>
      <h1 id="hero-title">Search & AI Visibility Live Checklist</h1>
      <p class="subtitle" id="hero-sub">Enter any public URL to audit Google, ChatGPT, and Perplexity readiness in 10 seconds.</p>
      <form class="search-form" id="audit-form">
        <label class="sr-only" for="url-input">Website URL to audit</label>
        <input id="url-input" type="text" placeholder="https://example.com" autocomplete="url" aria-label="Website URL to audit" required />
        <button type="submit" id="submit-btn">Run Audit</button>
      </form>
      <label class="intent"><input type="checkbox" id="exclude-intent" /> <span id="exclude-label">This page should stay out of search results</span></label>
      <div class="examples">
        <span id="examples-label">Try:</span>
        <button type="button" data-sample="https://ai-team.shaul.kr/">ai-team.shaul.kr</button>
        <button type="button" data-sample="https://byo-ui.io/">byo-ui.io</button>
        <button type="button" data-sample="https://example.org/">example.org</button>
      </div>
      <label class="intent usage"><input type="checkbox" id="usage-opt" autocomplete="off" /> <span id="usage-label"></span></label>
    </div>
  </header>

  <main id="main-content" class="wrap">
    <div id="error-box" class="error-box hidden"></div>
    <div id="loading-box" class="card loading-box hidden"></div>
    <div id="results" class="hidden"></div>

    <section class="card" id="empty-guide">
      <h2 style="margin:0 0 10px;font-size:18px" id="guide-title">What gets checked?</h2>
      <ul class="check-list" id="guide-list"></ul>
    </section>

    <section class="card" id="import-card">
      <h2 style="margin:0 0 8px;font-size:18px" id="import-title">Import data & compare reports</h2>
      <p class="bot-hint" id="import-sub">Process Search Console, URL Inspection, Google/Bing AI, Naver and AI answer files in your browser. Open one saved report.json or compare up to ten.</p>
      <div class="actions">
        <a class="btn-outline" id="import-link" href="/import/?lang=en">Open import & compare</a>
      </div>
    </section>

    <section class="cta-box">
      <h3 id="cta-title">Need full-site crawling, competitor AI SoV, or an MCP server?</h3>
      <p id="cta-sub">This web checklist audits one public URL at a time. Run the free, zero-dependency open-source CLI for BFS internal link crawling (--crawl), competitor citation gaps, GA4 AI referrals, and a local MCP server for Claude Code / Cursor / Codex.</p>
      <div class="code-line">npx search-visibility https://example.com --crawl --lang en</div>
      <div class="code-line" style="margin-top:8px">npx -y search-visibility mcp --lang en  # Claude Desktop / Cursor / Codex MCP</div>
      <div class="actions">
        <a class="btn-outline" href="https://github.com/shaul1991/search-visibility" target="_blank" rel="noopener">View on GitHub</a>
        <a class="btn-outline" id="ext-download-link" href="https://github.com/shaul1991/search-visibility/releases/latest/download/search-visibility-chrome-extension.zip" target="_blank" rel="noopener">Download Chrome Extension (.zip)</a>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="wrap">
      <div class="footer-head">
        <p class="footer-title" id="footer-title">Official Channels &amp; Community</p>
        <p class="footer-sub" id="footer-sub">Release notes, updates, and discussions across the channels we maintain.</p>
      </div>
      <ul class="footer-channels" aria-label="Official social and community channels">
        <li>
          <a class="channel-pill" href="https://github.com/shaul1991/search-visibility" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
            <span>GitHub</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://github.com/shaul1991/search-visibility/discussions" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2.5 3.5h8.5a1.5 1.5 0 011.5 1.5v5a1.5 1.5 0 01-1.5 1.5H6l-3 2v-2h-.5A1.5 1.5 0 011 10V5a1.5 1.5 0 011.5-1.5z"/><path d="M12.5 6.5h1A1.5 1.5 0 0115 8v4a1.5 1.5 0 01-1.5 1.5H13v1.5l-2-1.5H8.5"/></svg>
            <span>Discussions</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://discord.gg/kqWReH2dcR" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M13.5 3.2A13 13 0 0010.3 2.2c-.1.2-.3.6-.4.8a12 12 0 00-3.8 0c-.1-.2-.3-.6-.4-.8A13 13 0 002.5 3.2C.5 6.2 0 9.1.2 12c1.3 1 2.6 1.6 3.9 2 .3-.4.6-.9.8-1.4-.4-.2-.9-.4-1.3-.6.1-.1.2-.2.3-.2 2.5 1.2 5.3 1.2 7.8 0 .1.1.2.2.3.2-.4.2-.9.4-1.3.6.2.5.5 1 .8 1.4 1.3-.4 2.6-1 3.9-2 .3-3.3-.5-6.2-2.2-8.8zM5.4 10.2c-.8 0-1.4-.7-1.4-1.6S4.6 7 5.4 7s1.4.7 1.4 1.6-.6 1.6-1.4 1.6zm5.2 0c-.8 0-1.4-.7-1.4-1.6S9.8 7 10.6 7s1.4.7 1.4 1.6-.6 1.6-1.4 1.6z"/></svg>
            <span>Discord</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://www.npmjs.com/package/search-visibility" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M0 0v16h16V0H0zm13 13h-2V5H8v8H3V3h10v10z"/></svg>
            <span>npm</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://glama.ai/mcp/servers/shaul1991/search-visibility" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M5.5 8h5M8 5.5v5"/></svg>
            <span>Glama MCP</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://shaul1991.github.io/a11y-advisor/" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M5.3 8.2l1.8 1.9 3.6-4.1"/></svg>
            <span>a11y-advisor (A11y OSS)</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://x.com/shaul1991" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M12.6 1h2.3L9.8 6.8 15.8 15h-4.7L7.4 10.2 3.2 15H.9l5.4-6.2L.6 1h4.8l3.3 4.4L12.6 1zm-.8 12.6h1.3L4.6 2.3H3.2l8.6 11.3z"/></svg>
            <span>X</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://www.threads.com/@shaul1991" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M11.6 7.9c-.1-2.5-1.5-3.9-3.7-3.9-2.1 0-3.4 1.3-3.4 3.5 0 2.3 1.4 3.7 3.7 3.7 1.7 0 3-.8 3.6-2.1"/><circle cx="8" cy="8" r="6.5"/></svg>
            <span>Threads</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://www.linkedin.com/in/jihoon-kim-2a31b5449/" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1.5 1.5h13v13h-13v-13zm3.6 10.3V6.3H3.3v5.5h1.8zm-.9-6.3c.6 0 1-.4 1-1s-.4-1-1-1-1 .4-1 1 .4 1 1 1zm8.5 6.3V8.7c0-1.6-.9-2.5-2.2-2.5-1 0-1.5.5-1.8 1v-.9H6.9v5.5h1.8V9c0-.8.4-1.3 1.1-1.3.7 0 1 .5 1 1.3v2.8h1.9z"/></svg>
            <span>LinkedIn</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://dev.to/shaul1991" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="3" width="14" height="10" rx="2"/><text x="8" y="10.5" font-size="6.2" font-weight="700" text-anchor="middle" fill="#fff">DEV</text></svg>
            <span>Dev.to</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://www.reddit.com/user/shaul_1991/" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="8" cy="9.2" r="4.5"/><circle cx="6.4" cy="8.8" r=".6" fill="currentColor"/><circle cx="9.6" cy="8.8" r=".6" fill="currentColor"/><path d="M8 4.7l1.2-2.4 2.4.6"/></svg>
            <span>Reddit</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://news.hada.io/user/shaul1991" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="2.5"/><path d="M5 6h6M5 9h4"/></svg>
            <span>GeekNews</span>
          </a>
        </li>
        <li>
          <a class="channel-pill" href="https://disquiet.io/profiles/OgtQJ1" target="_blank" rel="noopener noreferrer">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 3h4.5a4.5 4.5 0 010 9H4V3z"/></svg>
            <span>Disquiet</span>
          </a>
        </li>
      </ul>
      <p class="footer-meta">Search Visibility v${APP_VERSION} · MIT License · Zero runtime dependencies</p>
    </div>
  </footer>

  <script>
    // 확인 명령은 CLI·확장과 같은 함수의 소스를 그대로 쓴다.
    const verifyCommand = ${verifyCommand.toString()};
    const evaluateCiGate = ${evaluateCiGate.toString()};
    const renderCiGate = ${renderCiGate.toString()};
    const ciGateSarif = ${ciGateSarif.toString()};
    const ciPageFindings = ${ciPageFindings.toString()};
    const applyCiSeverity = ${applyCiSeverity.toString()};
    const renderDrafts = ${renderDrafts.toString()};
    const downloadJson = ${downloadJson.toString()};
    const LLMS_STATUS_COPY = ${JSON.stringify(LLMS_STATUS_COPY)};
    const llmsHttpFinding = ${llmsHttpFinding.toString()};
    const llmsContentFinding = ${llmsContentFinding.toString()};
    const llmsPromptLines = ${llmsPromptLines.toString()};
    const localizeLlmsItems = ${localizeLlmsItems.toString()};
    const IMAGE_COPY = ${JSON.stringify(IMAGE_COPY)};
    const contentView = ${contentView.toString()};
    const actionView = ${actionView.toString()};
    const imageFindings = ${imageFindings.toString()};
    const localizeImageItems = ${localizeImageItems.toString()};
    const AUDIT_CHECK_HELP = ${JSON.stringify(AUDIT_CHECK_HELP)};
    const AUDIT_HELP_COPY = ${JSON.stringify(AUDIT_HELP_COPY)};
    const FINDING_HELP_ALIASES = ${JSON.stringify(FINDING_HELP_ALIASES)};
    const auditHelp = ${auditHelp.toString()};
    const findingHelpKey = ${findingHelpKey.toString()};
    const renderAuditHelp = ${renderAuditHelp.toString()};
    const PAGE_ACCESS_COPY = ${JSON.stringify(PAGE_ACCESS_COPY)};
    const pageAccessIssue = ${pageAccessIssue.toString()};
    const normalizePageAccessReport = ${normalizePageAccessReport.toString()};
    const describePageAccess = ${describePageAccess.toString()};
    const pageAccessPrompt = ${pageAccessPrompt.toString()};
    const ROADMAP_COPY = ${JSON.stringify(ROADMAP_COPY)};
    const SOCIAL_PREVIEW_PLATFORMS = ${JSON.stringify(SOCIAL_PREVIEW_PLATFORMS)};
    const SOCIAL_PREVIEW_COPY = ${JSON.stringify(SOCIAL_PREVIEW_COPY)};
    const renderSocialPreview = ${renderSocialPreview.toString()};
    const EXPORT_COPY = ${JSON.stringify(EXPORT_COPY)};
    const normalizeSnapshotKey = ${normalizeSnapshotKey.toString()};
    const createSnapshotRecord = ${createSnapshotRecord.toString()};
    const diffSnapshots = ${diffSnapshots.toString()};
    const renderSnapshotDiff = ${renderSnapshotDiff.toString()};
    const buildMarkdownReport = ${buildMarkdownReport.toString()};
    const sanitizeBranding = ${sanitizeBranding.toString()};
    const brandPalette = ${brandPalette.toString()};
    const copyTextWithFeedback = ${copyTextWithFeedback.toString()};
    const buildStandaloneHtmlReport = ${buildStandaloneHtmlReport.toString()};
    const downloadTextFile = ${downloadTextFile.toString()};
    const FRAMEWORK_SPECS = ${JSON.stringify(FRAMEWORK_SPECS)};
    const frameworkPromptLine = ${frameworkPromptLine.toString()};
    const BADGE_COPY = ${JSON.stringify(BADGE_COPY)};
    const buildBadgeMarkdown = ${buildBadgeMarkdown.toString()};
    const MONITOR_COPY = ${JSON.stringify(MONITOR_COPY)};
    const buildMonitorWorkflow = ${buildMonitorWorkflow.toString()};
    let previewPlatform = "x";
    const WEB_SNAPSHOTS_KEY = "sv_web_snapshots_v1";
    function loadWebSnapshots() {
      try { const raw = localStorage.getItem(WEB_SNAPSHOTS_KEY); return raw ? JSON.parse(raw) : {}; } catch { return {}; }
    }
    function saveWebSnapshots(map) {
      try {
        const entries = Object.entries(map).sort((a, b) => (b[1]?.checkedAt || 0) - (a[1]?.checkedAt || 0)).slice(0, 50);
        localStorage.setItem(WEB_SNAPSHOTS_KEY, JSON.stringify(Object.fromEntries(entries)));
      } catch {}
    }
    const CI_RULES = ${JSON.stringify(CI_RULES)};
    const CI_SEVERITIES = ${JSON.stringify(CI_SEVERITIES)};
    const COPY = {
      ko: {
        ci: ${JSON.stringify(CI_GATE_COPY.ko)},
        crawlerScope: ${JSON.stringify(CRAWLER_SCOPE_NOTES.ko)},
        unverified: "미확인",
        excludeLabel: "검색 결과에서 제외하려는 페이지입니다",
        robotsUnread: "robots.txt 규칙을 읽지 못해 크롤러 허용 여부가 미확인입니다. 미확인 봇은 토글할 수 없습니다.",
        sourceLabel: "출처",
        targetBot: "대상",
        directiveLabel: "지시값",
        allRobots: "모든 로봇",
        rawLabel: "원문",
        indexNote: "관측한 지시자 결과입니다. 실제 색인 상태는 각 검색 콘솔에서 확인하세요.",
        excludeNote: "이 페이지를 검색 제외 의도 페이지로 점검했습니다.",
        orAll: "또는 모든 로봇(구분 불가)",
        crawlBlocked: "robots.txt가 다음 봇의 크롤링을 막아 noindex를 읽지 못할 수 있습니다:",
        indexTitles: {
          "scope-unverified": "색인 제외 지시의 대상 범위 미확인: 합쳐진 헤더라 특정 봇 전용인지 모든 로봇 대상인지 구분할 수 없습니다",
          "partial-block": "일부 봇 색인 차단: 대상 봇은 이 페이지를 색인에서 제외합니다",
          "unintended-block": "색인 차단: 색인 대상 페이지가 검색에서 제외됩니다",
          "confirm-block": "색인 제외 지시 감지: 의도한 제외인지 확인하세요",
          "intended-exclusion": "의도한 색인 제외: 모든 로봇에 제외 지시가 있습니다",
          "intended-partial": "일부 봇만 제외됨: 다른 검색엔진은 색인할 수 있습니다",
          "intended-but-open": "의도한 제외가 적용되지 않음: noindex를 찾지 못했습니다",
          "unverified": "색인 지시 미확인: 정상 응답의 지시자를 확인하지 못했습니다",
          "truncated": "색인 지시 미확인: 페이지가 잘려 읽은 범위에서는 제외 지시를 찾지 못했습니다"
        },
        title: "내 사이트 검색·AI 가시성 체크리스트",
        sub: "URL 하나만 입력하면 Google·네이버·ChatGPT·Perplexity 노출 준비 상태를 10초 만에 자동 채점합니다.",
        btn: "지금 점검하기",
        btnLoading: "점검 중...",
        examples: "바로 테스트:",
        loading: "URL 응답, robots.txt, llms.txt, 메타 태그, JSON-LD를 점검하고 있습니다...",
        guideTitle: "무엇을 점검하나요?",
        guides: [
          ["접근성", "HTTP 상태 코드, HTTPS 적용, 불필요한 리다이렉트 체인 확인"],
          ["색인·메타", "title, meta description, canonical, noindex 실수 여부, hreflang 확인"],
          ["AI 크롤러", "robots.txt의 검색·AI 검색·AI 사용자 요청·그라운딩·학습·공유 미리보기 크롤러(Googlebot·Yeti·OAI-SearchBot·Kimi-SearchBot·Kimi-User·KimiBot 등) 허용 여부"],
          ["llms.txt", "/llms.txt 및 /llms-full.txt 상태 코드, Markdown 형식, 내부 링크 확인"],
          ["공유·구조화", "카카오톡·슬랙·X 공유 카드(Open Graph/Twitter) 및 Schema.org JSON-LD 유효성"]
        ],
        ctaTitle: "전체 사이트 크롤링 · 경쟁사 AI 인용 · MCP 서버가 필요하신가요?",
        ctaSub: "웹 체크리스트는 단일 URL 빠른 점검용입니다. 내부 링크 BFS 크롤링(--crawl), 경쟁사 Share of Voice, GA4 AI 유입 분석, Claude Code·Cursor용 로컬 MCP 서버는 무료 오픈소스 CLI에서 API 키 없이 사용할 수 있습니다.",
        scoreLabel: "체크리스트 점수",
        targetLabel: "최종 점검 URL",
        botsTitle: "검색 · AI · SNS/메신저 크롤러 허용 현황 (robots.txt)",
        botsHint: "토글을 켜거나 끄면 위 AI 수정 프롬프트에 robots.txt 변경 지시가 실시간으로 반영됩니다.",
        resetBots: "원래대로",
        changedTag: "변경됨",
        allowed: "허용",
        blocked: "차단",
        copyLink: "결과 링크 복사",
        copied: "복사됨!",
        downloadJson: "JSON 다운로드",
        promptTitle: "🤖 AI에게 바로 시키는 수정 프롬프트",
        promptSub: "아래 프롬프트를 Claude Code · Cursor · Codex · Antigravity에 그대로 붙여넣으면 발견된 문제를 코드에서 바로 고치고 재검증합니다.",
        copyPrompt: "프롬프트 복사",
        promptCopied: "프롬프트 복사됨!",
        toolsTitle: "공식 검증 도구로 이어서 확인",
        truncatedNote: "페이지가 점검 한도를 넘어 앞부분만 읽었습니다. 읽은 범위에서 찾지 못한 항목은 미확인입니다.",
        singlePageNote: "한 페이지만 점검합니다. 다른 페이지와 제목이나 설명이 같은지는 확인하지 않았습니다.",
        importTitle: "자료 가져오기 · 보고서 비교 · 최적화 실험실",
        importSub: "Search Console, URL 검사, Google·Bing AI, 네이버, AI 답변 파일을 브라우저에서 처리합니다. 저장한 report.json 한 건을 열거나 최대 열 건을 비교할 수 있습니다.",
        importLink: "가져오기·비교 화면 열기",
        footerTitle: "공식 채널 · 커뮤니티",
        usage: "이용 통계 공유(선택) · 30일간 임의 ID로 방문과 기능 사용을 집계합니다. 통계에는 URL을 저장하지 않습니다.",
        footerSub: "업데이트 소식, 릴리스 노트, 피드백을 나누는 공식 운영 채널입니다.",
        extDownload: "Chrome 확장 다운로드 (.zip)",
        cats: {
          access: "1. 접근성 & 리다이렉트",
          indexing: "2. 검색엔진 색인 & 기본 메타",
          crawlers: "3. robots.txt & 사이트맵",
          llms: "4. AI 친화 문서 (llms.txt)",
          social: "5. 공유 미리보기 (카카오·슬랙·X)",
          structuredData: "6. 구조화 데이터 (JSON-LD)",
          platform: "7. 브라우저 · Apple · 검색엔진 소유 확인"
        }
      },
      en: {
        ci: ${JSON.stringify(CI_GATE_COPY.en)},
        crawlerScope: ${JSON.stringify(CRAWLER_SCOPE_NOTES.en)},
        unverified: "Unverified",
        excludeLabel: "This page should stay out of search results",
        robotsUnread: "robots.txt rules were not read, so crawler access is unverified. Unverified bots cannot be toggled.",
        sourceLabel: "Source",
        targetBot: "Target",
        directiveLabel: "Directive",
        allRobots: "all robots",
        rawLabel: "raw",
        indexNote: "These are observed directives. Check actual index status in each search console.",
        excludeNote: "This page was audited as intentionally excluded from search.",
        orAll: "or all robots (cannot tell)",
        crawlBlocked: "robots.txt blocks these bots, so they may never read the noindex:",
        indexTitles: {
          "scope-unverified": "Exclusion scope unverified: merged headers do not show whether it applies to one bot or to all",
          "partial-block": "Indexing blocked for some bots: those bots exclude this page",
          "unintended-block": "Indexing blocked: a page meant for search is excluded",
          "confirm-block": "Exclusion directive found: confirm it is intended",
          "intended-exclusion": "Intentionally excluded: a directive applies to all robots",
          "intended-partial": "Only some bots are excluded: other engines may index this page",
          "intended-but-open": "Intended exclusion is missing: no noindex was found",
          "unverified": "Indexing directives unverified: a successful response could not be inspected",
          "truncated": "Indexing directives unverified: the page was truncated and no exclusion directive was found in the part that was read"
        },
        title: "Search & AI Visibility Live Checklist",
        sub: "Enter any public URL to audit Google, ChatGPT, and Perplexity readiness in 10 seconds.",
        btn: "Run Audit",
        btnLoading: "Auditing...",
        examples: "Try:",
        loading: "Checking HTTP response, robots.txt, llms.txt, metadata, and JSON-LD...",
        guideTitle: "What gets checked?",
        guides: [
          ["Access", "HTTP status, HTTPS, and redirect chains"],
          ["Indexing", "title, meta description, canonical, noindex directives, and hreflang"],
          ["AI Crawlers", "robots.txt rules for search, AI search, AI user-request, grounding, training, and social preview crawlers (Googlebot, Bingbot, OAI-SearchBot, Kimi-SearchBot, Kimi-User, and KimiBot)"],
          ["llms.txt", "/llms.txt and /llms-full.txt HTTP status, Markdown heading, and links"],
          ["Social & Schema", "Open Graph / Twitter sharing cards and Schema.org JSON-LD validation"]
        ],
        ctaTitle: "Need full-site crawling, competitor AI SoV, or an MCP server?",
        ctaSub: "This web checklist audits one public URL at a time. Run the free, zero-dependency open-source CLI for BFS internal link crawling (--crawl), competitor citation gaps, GA4 AI referrals, and a local MCP server for Claude Code / Cursor / Codex.",
        scoreLabel: "Checklist Score",
        targetLabel: "Final Audited URL",
        botsTitle: "Search, AI & Social/Messenger Crawler Access (robots.txt)",
        botsHint: "Toggle any crawler On/Off to update the AI fix prompt above with exact robots.txt changes.",
        resetBots: "Reset",
        changedTag: "Changed",
        allowed: "Allowed",
        blocked: "Blocked",
        copyLink: "Copy Share Link",
        copied: "Copied!",
        downloadJson: "Download JSON",
        promptTitle: "🤖 Ready-to-Paste AI Fix Prompt",
        promptSub: "Paste this into Claude Code, Cursor, Codex, or Antigravity to fix these exact issues in your repo and re-verify.",
        copyPrompt: "Copy AI Prompt",
        promptCopied: "Prompt Copied!",
        toolsTitle: "Verify further with official tools",
        truncatedNote: "The page exceeds the audit limit, so only the first part was read. Items not found in that part are unverified.",
        singlePageNote: "This audit reads one page. Whether other pages use the same title or description was not checked.",
        importTitle: "Import data & compare reports · Optimization lab",
        importSub: "Process Search Console, URL Inspection, Google/Bing AI, Naver and AI answer files in your browser. Open one saved report.json or compare up to ten.",
        importLink: "Open import & compare",
        footerTitle: "Official Channels & Community",
        usage: "Share usage stats (optional). A random ID counts visits and actions for 30 days. No URLs in analytics.",
        footerSub: "Release notes, updates, and discussions across the channels we maintain.",
        extDownload: "Download Chrome Extension (.zip)",
        cats: {
          access: "1. Access & Redirects",
          indexing: "2. Indexing & Core Metadata",
          crawlers: "3. robots.txt & Sitemap",
          llms: "4. AI Docs (llms.txt)",
          social: "5. Social Share Preview",
          structuredData: "6. Structured Data (JSON-LD)",
          platform: "7. Browser, Apple & Search Verification"
        }
      },
      ja: {
        ci: ${JSON.stringify(CI_GATE_COPY.ja)},
        crawlerScope: ${JSON.stringify(CRAWLER_SCOPE_NOTES.ja)},
        unverified: "未確認",
        excludeLabel: "このページは検索結果から除外する意図です",
        robotsUnread: "robots.txt の規則を読み取れず、クローラーの許可状況は未確認です。未確認のボットは切り替えできません。",
        sourceLabel: "出所",
        targetBot: "対象",
        directiveLabel: "指示値",
        allRobots: "すべてのロボット",
        rawLabel: "原文",
        indexNote: "観測した指示の結果です。実際のインデックス状況は各検索コンソールで確認してください。",
        excludeNote: "このページは検索から除外する意図のページとして診断しました。",
        orAll: "またはすべてのロボット（判別不可）",
        crawlBlocked: "robots.txt が次のボットをブロックしているため、noindex を読み取れない可能性があります:",
        indexTitles: {
          "scope-unverified": "除外指示の対象範囲が未確認: ヘッダーが結合されており、特定のボット向けか全ロボット向けか判別できません",
          "partial-block": "一部のボットでインデックス拒否: 対象ボットはこのページを除外します",
          "unintended-block": "インデックス拒否: 検索対象のページが除外されています",
          "confirm-block": "除外指示を検出: 意図した除外か確認してください",
          "intended-exclusion": "意図どおり除外: すべてのロボットに除外指示があります",
          "intended-partial": "一部のボットのみ除外: 他の検索エンジンはインデックスできます",
          "intended-but-open": "除外が適用されていません: noindex が見つかりません",
          "unverified": "インデックス指示は未確認: 正常な応答を確認できませんでした",
          "truncated": "インデックス指示は未確認: ページが途中で切れ、読み取った範囲では除外指示が見つかりませんでした"
        },
        title: "検索・AI可視性 リアルタイムチェックリスト",
        sub: "公開URLを入力するだけで、Google・ChatGPT・Perplexityへの露出準備状況を10秒で自動診断します。",
        btn: "診断する",
        btnLoading: "診断中...",
        examples: "試す:",
        loading: "HTTP応答、robots.txt、llms.txt、メタデータ、JSON-LDを診断しています...",
        guideTitle: "チェック項目",
        guides: [
          ["アクセス性", "HTTPステータス、HTTPS、不要なリダイレクトチェーンの確認"],
          ["インデックス", "title、meta description、canonical、noindex、hreflangの確認"],
          ["AIクローラー", "robots.txtでの検索・AI検索・AIユーザーリクエスト・グラウンディング・学習・共有プレビューのクローラー（Googlebot・OAI-SearchBot・Kimi-SearchBot・Kimi-User・KimiBot など）の許可状況"],
          ["llms.txt", "/llms.txt・/llms-full.txtのステータス、Markdown形式、リンク検証"],
          ["SNS・構造化", "OGP / X共有カードおよびSchema.org JSON-LDの有効性"]
        ],
        ctaTitle: "サイト全体のクロール・競合AI引用比較・MCPサーバーが必要ですか？",
        ctaSub: "このWebツールは単一URLのクイック診断用です。内部リンクBFSクロール(--crawl)、競合Share of Voice、GA4 AI流入分析、Claude Code・Cursor向けローカルMCPサーバーは無料OSS CLIで利用できます。",
        scoreLabel: "チェックリストスコア",
        targetLabel: "最終診断URL",
        botsTitle: "検索・AI・SNS/メッセンジャークローラー許可状況 (robots.txt)",
        botsHint: "トグルをOn/Offすると、上のAI修正プロンプトにrobots.txtの変更指示がリアルタイムで反映されます。",
        resetBots: "リセット",
        changedTag: "変更あり",
        allowed: "許可",
        blocked: "ブロック",
        copyLink: "結果リンクをコピー",
        copied: "コピー完了!",
        downloadJson: "JSONをダウンロード",
        promptTitle: "🤖 AIエージェント向け修正プロンプト",
        promptSub: "Claude Code・Cursor・Codex・Antigravityにそのまま貼り付けると、検出された問題をコードベースで修正し再検証します。",
        copyPrompt: "プロンプトをコピー",
        promptCopied: "コピー完了!",
        toolsTitle: "公式検証ツールでさらに確認",
        truncatedNote: "ページが診断の上限を超えたため、先頭部分のみ読み取りました。その範囲で見つからなかった項目は未確認です。",
        singlePageNote: "1ページのみを診断します。他のページとタイトルや説明が重複していないかは確認していません。",
        importTitle: "データの取り込みとレポート比較 · 最適化ラボ",
        importSub: "Search Console、URL 検査、Google・Bing の AI、Naver、AI 回答のファイルをブラウザ内で処理します。保存した report.json を開いたり、最大10件を比較したりできます。",
        importLink: "取り込み・比較画面を開く",
        footerTitle: "公式チャンネル・コミュニティ",
        usage: "利用統計の共有（任意）。ランダムIDで訪問と操作を30日間集計します。統計にURLは保存しません。",
        footerSub: "アップデート情報やリリースノート、フィードバックを共有する公式チャンネルです。",
        extDownload: "Chrome 拡張をダウンロード (.zip)",
        cats: {
          access: "1. アクセス性 & リダイレクト",
          indexing: "2. インデックス & 基本メタデータ",
          crawlers: "3. robots.txt & サイトマップ",
          llms: "4. AI向け文書 (llms.txt)",
          social: "5. SNS共有プレビュー",
          structuredData: "6. 構造化データ (JSON-LD)",
          platform: "7. ブラウザ・Apple・検索所有権確認"
        }
      },
      es: {
        ci: ${JSON.stringify(CI_GATE_COPY.es)},
        crawlerScope: ${JSON.stringify(CRAWLER_SCOPE_NOTES.es)},
        unverified: "Sin verificar",
        excludeLabel: "Esta página debe quedar fuera de los resultados de búsqueda",
        robotsUnread: "No se leyeron las reglas de robots.txt, así que el acceso de los rastreadores está sin verificar. Los bots sin verificar no se pueden alternar.",
        sourceLabel: "Origen",
        targetBot: "Destino",
        directiveLabel: "Directiva",
        allRobots: "todos los robots",
        rawLabel: "original",
        indexNote: "Son directivas observadas. Comprueba el estado real de indexación en cada consola de búsqueda.",
        excludeNote: "Esta página se auditó como excluida de la búsqueda a propósito.",
        orAll: "o todos los robots (no se puede saber)",
        crawlBlocked: "robots.txt bloquea estos bots, por lo que quizá nunca lean el noindex:",
        indexTitles: {
          "scope-unverified": "Alcance de la exclusión sin verificar: las cabeceras combinadas no indican si afecta a un bot o a todos",
          "partial-block": "Indexación bloqueada para algunos bots: esos bots excluyen esta página",
          "unintended-block": "Indexación bloqueada: una página que debe aparecer está excluida",
          "confirm-block": "Directiva de exclusión detectada: confirma que es intencionada",
          "intended-exclusion": "Excluida a propósito: una directiva se aplica a todos los robots",
          "intended-partial": "Solo se excluyen algunos bots: otros motores pueden indexarla",
          "intended-but-open": "Falta la exclusión prevista: no se encontró noindex",
          "unverified": "Directivas de indexación sin verificar: no se pudo revisar una respuesta correcta",
          "truncated": "Directivas de indexación sin verificar: la página se truncó y no se encontró ninguna exclusión en la parte leída"
        },
        title: "Checklist en vivo de Visibilidad en Búsqueda e IA",
        sub: "Ingresa cualquier URL pública para auditar tu preparación para Google, ChatGPT y Perplexity en 10 segundos.",
        btn: "Auditar",
        btnLoading: "Auditando...",
        examples: "Probar:",
        loading: "Revisando respuesta HTTP, robots.txt, llms.txt, metadatos y JSON-LD...",
        guideTitle: "¿Qué revisamos?",
        guides: [
          ["Acceso", "Estado HTTP, HTTPS y cadenas de redirección"],
          ["Indexación", "title, meta description, canonical, directivas noindex y hreflang"],
          ["Rastreadores IA", "Reglas de robots.txt para rastreadores de búsqueda, búsqueda con IA, solicitudes de usuarios, grounding, entrenamiento y vista previa social (Googlebot, OAI-SearchBot, Kimi-SearchBot, Kimi-User y KimiBot, entre otros)"],
          ["llms.txt", "Estado HTTP, estructura Markdown y enlaces de /llms.txt y /llms-full.txt"],
          ["Social y Schema", "Tarjetas Open Graph / X y validación de Schema.org JSON-LD"]
        ],
        ctaTitle: "¿Necesitas rastreo completo, SoV de competidores o servidor MCP?",
        ctaSub: "Esta web audita una URL a la vez. Usa la CLI open-source sin dependencias para rastreo interno (--crawl), brechas de citas frente a competidores, tráfico de referencia IA en GA4 y servidor MCP local para Claude Code / Cursor.",
        scoreLabel: "Puntuación",
        targetLabel: "URL final auditada",
        botsTitle: "Acceso de rastreadores de búsqueda, IA y redes/mensajería (robots.txt)",
        botsHint: "Activa o desactiva cualquier rastreador para actualizar el prompt de IA arriba con los cambios exactos de robots.txt.",
        resetBots: "Restablecer",
        changedTag: "Editado",
        allowed: "Permitido",
        blocked: "Bloqueado",
        copyLink: "Copiar enlace",
        copied: "¡Copiado!",
        downloadJson: "Descargar JSON",
        promptTitle: "🤖 Prompt listo para corregir con IA",
        promptSub: "Pega este prompt en Claude Code, Cursor, Codex o Antigravity para corregir estos problemas en tu repositorio y revalidar.",
        copyPrompt: "Copiar prompt",
        promptCopied: "¡Prompt copiado!",
        toolsTitle: "Verificar con herramientas oficiales",
        truncatedNote: "La página supera el límite de la auditoría y solo se leyó la primera parte. Lo que no aparece en esa parte queda sin verificar.",
        singlePageNote: "Esta auditoría lee una sola página. No se comprobó si otras páginas usan el mismo título o la misma descripción.",
        importTitle: "Importar datos y comparar informes · Laboratorio de optimización",
        importSub: "Procesa archivos de Search Console, Inspección de URL, IA de Google y Bing, Naver y respuestas de IA en tu navegador. Abre un report.json guardado o compara hasta diez.",
        importLink: "Abrir importación y comparación",
        footerTitle: "Canales oficiales y comunidad",
        usage: "Compartir estadísticas (opcional). Un ID aleatorio cuenta visitas y acciones durante 30 días. Sin URL en las estadísticas.",
        footerSub: "Novedades, notas de versión y debates en los canales oficiales que mantenemos.",
        extDownload: "Descargar extensión de Chrome (.zip)",
        cats: {
          access: "1. Acceso y redirecciones",
          indexing: "2. Indexación y metadatos",
          crawlers: "3. robots.txt y Sitemap",
          llms: "4. Documentos IA (llms.txt)",
          social: "5. Vista previa social",
          structuredData: "6. Datos estructurados (JSON-LD)",
          platform: "7. Navegador, Apple y verificación de búsqueda"
        }
      },
      zh: {
        ci: ${JSON.stringify(CI_GATE_COPY.zh)},
        crawlerScope: ${JSON.stringify(CRAWLER_SCOPE_NOTES.zh)},
        unverified: "未确认",
        excludeLabel: "此页面应从搜索结果中排除",
        robotsUnread: "未读取到 robots.txt 规则，爬虫放行状态未确认。未确认的爬虫无法切换。",
        sourceLabel: "来源",
        targetBot: "对象",
        directiveLabel: "指令值",
        allRobots: "所有爬虫",
        rawLabel: "原文",
        indexNote: "以上为观测到的指令。实际收录状态请在各搜索控制台确认。",
        excludeNote: "此页面按有意从搜索中排除进行检测。",
        orAll: "或所有爬虫（无法区分）",
        crawlBlocked: "robots.txt 阻止了以下爬虫，它们可能无法读取 noindex：",
        indexTitles: {
          "scope-unverified": "排除指令的适用范围未确认：响应头已合并，无法区分仅针对某个爬虫还是所有爬虫",
          "partial-block": "部分爬虫被阻止索引：这些爬虫会排除此页面",
          "unintended-block": "索引被阻止：应被收录的页面已被排除",
          "confirm-block": "检测到排除指令：请确认是否有意为之",
          "intended-exclusion": "已按意图排除：指令适用于所有爬虫",
          "intended-partial": "仅排除了部分爬虫：其他搜索引擎仍可能收录",
          "intended-but-open": "预期的排除未生效：未发现 noindex",
          "unverified": "索引指令未确认：无法检查成功的响应",
          "truncated": "索引指令未确认：页面被截断，在已读取部分中未发现排除指令"
        },
        title: "搜索与 AI 可见性实时检查清单",
        sub: "输入任意公开网址，10 秒内自动检测 Google、ChatGPT、Perplexity 的收录与引用准备度。",
        btn: "立即检测",
        btnLoading: "检测中...",
        examples: "示例:",
        loading: "正在检测 HTTP 响应、robots.txt、llms.txt、元数据和 JSON-LD...",
        guideTitle: "检测项目",
        guides: [
          ["可访问性", "HTTP 状态码、HTTPS 与重定向链检测"],
          ["索引与元数据", "title、meta description、canonical、noindex 指令与 hreflang"],
          ["AI 爬虫权限", "robots.txt 中对搜索、AI 搜索、AI 用户请求、grounding、训练和分享预览爬虫（Googlebot、OAI-SearchBot、Kimi-SearchBot、Kimi-User、KimiBot 等）的放行规则"],
          ["llms.txt", "/llms.txt 与 /llms-full.txt 的 HTTP 状态、Markdown 标题与链接"],
          ["社交与结构化", "Open Graph / X 分享卡片与 Schema.org JSON-LD 校验"]
        ],
        ctaTitle: "需要全站爬取、竞品 AI 引用对比或本地 MCP 服务器？",
        ctaSub: "网页版用于单页快速体检。使用零依赖开源 CLI 可执行全站内链爬取(--crawl)、竞品 Share of Voice、GA4 AI 引流分析，并在 Claude Code / Cursor / Codex 中接入本地 MCP 服务器。",
        scoreLabel: "体检评分",
        targetLabel: "最终检测 URL",
        botsTitle: "搜索、AI 与社交/通讯爬虫放行状态 (robots.txt)",
        botsHint: "切换任意爬虫开关，上方 AI 修复提示词将实时加入对应的 robots.txt 修改指令。",
        resetBots: "重置",
        changedTag: "已更改",
        allowed: "允许",
        blocked: "禁止",
        copyLink: "复制结果链接",
        copied: "已复制!",
        downloadJson: "下载 JSON",
        promptTitle: "🤖 一键粘贴给 AI 修复的提示词",
        promptSub: "直接粘贴到 Claude Code、Cursor、Codex 或 Antigravity，即可在代码库中修复以下问题并重新验证。",
        copyPrompt: "复制提示词",
        promptCopied: "已复制提示词!",
        toolsTitle: "使用官方工具进一步验证",
        truncatedNote: "页面超过检测上限，仅读取了开头部分。在该部分中未发现的项目均为未确认。",
        singlePageNote: "仅检查一个页面，未确认其他页面是否使用相同的标题或描述。",
        importTitle: "导入数据并对比报告 · 优化实验室",
        importSub: "在浏览器内处理 Search Console、网址检查、Google/Bing AI、Naver 和 AI 回答文件。可以打开一份已保存的 report.json，或比较最多十份报告。",
        importLink: "打开导入与对比页面",
        footerTitle: "官方频道与社区",
        usage: "分享使用统计（可选）。使用随机 ID 统计 30 天内的访问与操作。统计数据不保存网址。",
        footerSub: "获取更新动态、版本发布说明并在我们维护的官方频道交流反馈。",
        extDownload: "下载 Chrome 扩展 (.zip)",
        cats: {
          access: "1. 可访问性与重定向",
          indexing: "2. 索引与基础元数据",
          crawlers: "3. robots.txt 与网站地图",
          llms: "4. AI 友好文档 (llms.txt)",
          social: "5. 社交分享预览",
          structuredData: "6. 结构化数据 (JSON-LD)",
          platform: "7. 浏览器、Apple 与搜索引擎验证"
        }
      }
    };

    const SUPPORTED_LANGS = ["en", "ko", "ja", "es", "zh"];

    function detectInitialLang() {
      const param = new URLSearchParams(location.search).get("lang");
      if (SUPPORTED_LANGS.includes(param)) return param;
      try {
        const saved = localStorage.getItem("sv_lang");
        if (SUPPORTED_LANGS.includes(saved)) return saved;
      } catch {}
      const langs = Array.isArray(navigator.languages) && navigator.languages.length
        ? navigator.languages
        : [navigator.language || "en"];
      for (const item of langs) {
        const prefix = String(item || "").toLowerCase().split("-")[0];
        if (SUPPORTED_LANGS.includes(prefix)) return prefix;
      }
      return "en";
    }

    let lang = detectInitialLang();
    const usage = (${usageClient.toString()})();
    let lastReport = null;
    let botOverrides = {};
    let currentPrompt = "";
    const requestedRules = new URLSearchParams(location.search).get("failOn")?.split(",") || [];
    const ciSelection = new Set(CI_RULES.filter((rule) => requestedRules.includes(rule)));
    const requestedMinimum = new URLSearchParams(location.search).get("minScore");
    let minimum = requestedMinimum !== null && /^\\d{1,3}$/.test(requestedMinimum) && Number(requestedMinimum) <= 100
      ? Number(requestedMinimum) : undefined;
    const requestedSeverity = new URLSearchParams(location.search).get("severity");
    let severity = CI_SEVERITIES.includes(requestedSeverity) ? requestedSeverity : undefined;

    function esc(s) {
      return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    }

    function applyCopy() {
      const c = COPY[lang] || COPY.en;
      document.documentElement.lang = lang;
      const sel = document.getElementById("lang-select");
      if (sel) sel.value = lang;
      document.getElementById("hero-title").textContent = c.title;
      document.getElementById("hero-sub").textContent = c.sub;
      document.getElementById("submit-btn").textContent = c.btn;
      document.getElementById("examples-label").textContent = c.examples;
      document.getElementById("exclude-label").textContent = c.excludeLabel;
      document.getElementById("guide-title").textContent = c.guideTitle;
      document.getElementById("cta-title").textContent = c.ctaTitle;
      document.getElementById("cta-sub").textContent = c.ctaSub;
      document.getElementById("import-title").textContent = c.importTitle;
      document.getElementById("import-sub").textContent = c.importSub;
      document.getElementById("import-link").textContent = c.importLink;
      document.getElementById("import-link").href = "/import/?lang=" + lang;
      document.getElementById("usage-label").textContent = c.usage;
      document.getElementById("footer-title").textContent = c.footerTitle;
      document.getElementById("footer-sub").textContent = c.footerSub;
      document.getElementById("ext-download-link").textContent = c.extDownload;
      document.getElementById("guide-list").innerHTML = c.guides
        .map(([k, v]) => '<li class="check-row"><span class="badge badge-INFO">CHECK</span><span class="check-label">' + esc(k) + '</span><span class="check-detail">' + esc(v) + '</span></li>')
        .join("");
      if (lastReport) renderReport(lastReport);
    }

    function getBotChanges(data) {
      const toAllow = [];
      const toBlock = [];
      for (const b of (data.crawlerMatrix || [])) {
        // 미확인(allowed: null) 상태는 허용·차단 변경 요청으로 바꾸지 않는다.
        if (typeof b.allowed !== "boolean") continue;
        if (Object.prototype.hasOwnProperty.call(botOverrides, b.agent) && botOverrides[b.agent] !== b.allowed) {
          if (botOverrides[b.agent]) toAllow.push(b.agent);
          else toBlock.push(b.agent);
        }
      }
      return { toAllow, toBlock, count: toAllow.length + toBlock.length };
    }

    function buildAiPrompt(data, currentLang) {
      const gate = data.ciGate;
      const verifyCmd = verifyCommand(data.finalUrl, currentLang, data.indexing?.intent === "exclude", gate?.rules, gate?.minScore, gate?.severity);
      const issue = data.pageAccess ?? pageAccessIssue({ httpStatus: data.status ?? data.indexing?.httpStatus });
      if (issue) return pageAccessPrompt(data.finalUrl, issue, currentLang, verifyCmd);

      const llms = data.llms || [];
      const issues = localizeImageItems(localizeLlmsItems(data.items || [], llms, currentLang), data.images, currentLang).filter((i) => i.level === "FAIL" || i.level === "WARN");
      const blockedSearch = (data.crawlerMatrix || []).filter((b) => ["search", "ai-search", "ai-user"].includes(b.role) && b.allowed === false);
      const unreadBots = (data.crawlerUnverified || []).length > 0;
      const llmsHints = llmsPromptLines(llms, currentLang);
      const changes = getBotChanges(data);

      const P = {
        en: {
          ambiguous: "(scope unverified: merged headers, so it may apply to all robots)",
          evidence: "Indexing exclusion evidence: ",
          excluded: "This page is intentionally excluded from search. Keep existing exclusion directives. If no noindex for all robots is present or it could not be observed, add it or confirm it in the response headers. The verification below should report no exclusion-intent warning (--fail-on-findings does not fail on warnings).",
          unverified: "robots.txt could not be read, so crawler access is unverified. Do not change robots.txt allow/block rules based on this; make robots.txt readable first and audit again. State: ",
          partial: "Intended exclusion is not fully applied: ",
          intro: "Audit and improve search & AI visibility for " + data.finalUrl + " (score: " + data.score + "/100, FAIL " + data.counts.FAIL + ", WARN " + data.counts.WARN + ").",
          fix: "Fix these detected issues in the codebase:",
          clean: "Single-page checks passed with 0 FAIL/WARN. Please run a deeper site-wide audit:",
          robotsHeader: "Update robots.txt with my selected crawler permissions:",
          allowBots: "- Allow (Allow: /): ",
          blockBots: "- Block (Disallow: /): ",
          robotsSnippet: "Apply these rules to robots.txt:",
          bots: "- Review robots.txt: these search, AI search and AI user-request bots are blocked: ",
          after: "After making edits, verify the full site including internal links with:"
        },
        ko: {
          ambiguous: "(대상 범위 미확인: 합쳐진 헤더라 모든 로봇 대상일 수 있음)",
          evidence: "색인 제외 근거: ",
          excluded: "이 페이지는 의도적으로 검색에서 제외한 페이지야. 기존 제외 지시는 유지해. 모든 로봇 대상 noindex가 없거나 관측되지 않았으면 추가하거나 응답 헤더로 확인해. 아래 재검증에서 색인 제외 의도 경고가 없어야 해(--fail-on-findings는 경고로 실패하지 않아).",
          unverified: "robots.txt를 읽지 못해 크롤러 허용 여부가 미확인이야. 이 결과를 근거로 robots.txt의 허용·차단 규칙을 바꾸지 말고, robots.txt가 읽히도록 먼저 확인한 뒤 다시 점검해 줘. 상태: ",
          partial: "의도한 색인 제외가 완전히 적용되지 않았어: ",
          intro: data.finalUrl + " 사이트의 검색·AI 가시성을 개선해 줘 (점수: " + data.score + "/100, FAIL " + data.counts.FAIL + "건, WARN " + data.counts.WARN + "건).",
          fix: "아래 진단에서 발견된 문제를 우리 저장소 코드에서 우선순위대로 수정해 줘:",
          clean: "단일 페이지 기본 진단은 FAIL/WARN 0건으로 통과했어. 한 단계 더 깊게 점검해 줘:",
          robotsHeader: "내가 토글로 선택한 크롤러 정책에 맞게 robots.txt를 수정해 줘:",
          allowBots: "- 허용 (Allow: /): ",
          blockBots: "- 차단 (Disallow: /): ",
          robotsSnippet: "robots.txt에 아래 규칙을 반영해 줘:",
          bots: "- robots.txt 확인: 현재 차단된 검색·AI 검색·AI 사용자 요청 봇의 허용 여부를 검토해 줘: ",
          after: "수정 후에는 아래 명령으로 내부 링크 크롤링까지 포함해 재검증하고 결과를 보고해 줘:"
        },
        ja: {
          ambiguous: "（対象範囲は未確認: 結合されたヘッダーのため全ロボット向けの可能性があります）",
          evidence: "インデックス除外の根拠: ",
          excluded: "このページは意図的に検索から除外しています。既存の除外指示は維持してください。全ロボット向けの noindex がない、または観測できなかった場合は追加するか、応答ヘッダーで確認してください。下の再検証で除外意図の警告が出ないことを確認してください（--fail-on-findings は警告では失敗しません）。",
          unverified: "robots.txt を読み取れなかったため、クローラーの許可状況は未確認です。この結果を根拠に robots.txt の許可・ブロック規則を変更せず、まず robots.txt を読み取れる状態にして再診断してください。状態: ",
          partial: "意図した除外が完全には適用されていません: ",
          intro: data.finalUrl + " の検索・AI可視性を改善してください（スコア: " + data.score + "/100、FAIL " + data.counts.FAIL + "件、WARN " + data.counts.WARN + "件）。",
          fix: "検出された以下の問題をリポジトリのコードで優先順に修正してください:",
          clean: "単一ページ診断は FAIL/WARN 0件でした。サイト全体をより深く監査してください:",
          robotsHeader: "トグルで選択したクローラー許可設定に合わせて robots.txt を更新してください:",
          allowBots: "- 許可 (Allow: /): ",
          blockBots: "- ブロック (Disallow: /): ",
          robotsSnippet: "robots.txt に以下のルールを反映してください:",
          bots: "- robots.txt を確認: 現在ブロックされている検索・AI検索・AIユーザーリクエストのボット: ",
          after: "修正後、内部リンククロールを含めて次のコマンドで再検証してください:"
        },
        es: {
          ambiguous: "(alcance sin verificar: cabeceras combinadas; puede afectar a todos los robots)",
          evidence: "Evidencia de exclusión de indexación: ",
          excluded: "Esta página está excluida de la búsqueda a propósito. Conserva las directivas de exclusión existentes. Si no hay un noindex para todos los robots o no se pudo observar, añádelo o confírmalo en las cabeceras de respuesta. La verificación siguiente no debe mostrar avisos sobre la intención de exclusión (--fail-on-findings no falla por avisos).",
          unverified: "No se pudo leer robots.txt, así que el acceso de los rastreadores está sin verificar. No cambies reglas de permitir/bloquear en robots.txt por este resultado; primero haz que robots.txt se pueda leer y vuelve a auditar. Estado: ",
          partial: "La exclusión prevista no se aplica por completo: ",
          intro: "Audita y mejora la visibilidad en búsqueda e IA de " + data.finalUrl + " (puntuación: " + data.score + "/100, FAIL " + data.counts.FAIL + ", WARN " + data.counts.WARN + ").",
          fix: "Corrige estos problemas detectados en el código del repositorio:",
          clean: "La auditoría de página pasó con 0 FAIL/WARN. Ejecuta una auditoría más profunda de todo el sitio:",
          robotsHeader: "Actualiza robots.txt con los permisos de rastreadores que seleccioné:",
          allowBots: "- Permitir (Allow: /): ",
          blockBots: "- Bloquear (Disallow: /): ",
          robotsSnippet: "Aplica estas reglas en robots.txt:",
          bots: "- Revisa robots.txt: estos bots de búsqueda, búsqueda con IA y solicitudes de usuarios están bloqueados: ",
          after: "Tras aplicar los cambios, verifica todo el sitio con enlaces internos usando:"
        },
        zh: {
          ambiguous: "（适用范围未确认：响应头已合并，可能适用于所有爬虫）",
          evidence: "索引排除依据: ",
          excluded: "此页面是有意从搜索中排除的。请保留现有的排除指令。如果没有针对所有爬虫的 noindex 或未能观测到，请添加或在响应头中确认。下面的复检不应出现排除意图警告（--fail-on-findings 不会因警告而失败）。",
          unverified: "无法读取 robots.txt，因此爬虫放行状态未确认。请勿据此修改 robots.txt 的允许/禁止规则；应先让 robots.txt 可以读取，然后重新检测。状态: ",
          partial: "预期的排除尚未完全生效: ",
          intro: "请优化 " + data.finalUrl + " 的搜索与 AI 可见性（当前评分: " + data.score + "/100，FAIL " + data.counts.FAIL + " 项，WARN " + data.counts.WARN + " 项）。",
          fix: "请按优先级在代码库中修复以下检测到的问题:",
          clean: "单页基础体检已 0 FAIL/WARN 通过，请进一步进行全站深度审计:",
          robotsHeader: "请按照我切换选择的爬虫权限更新 robots.txt:",
          allowBots: "- 允许 (Allow: /): ",
          blockBots: "- 禁止 (Disallow: /): ",
          robotsSnippet: "请在 robots.txt 中应用以下规则:",
          bots: "- 检查 robots.txt：以下搜索、AI 搜索和 AI 用户请求爬虫当前被禁止: ",
          after: "修改完成后，请运行以下命令包含全站内链爬取在内的复检:"
        }
      };

      const t = P[currentLang] || P.en;
      const lines = [t.intro, "", (COPY[currentLang] || COPY.en).crawlerScope];
      const fwLine = frameworkPromptLine(data.framework, currentLang);
      if (fwLine) lines.push(fwLine);
      const indexing = data.indexing;
      if (indexing) {
        (indexing.blocks || []).forEach((b) => lines.push(t.evidence + b.source + " · " + b.scope + ": " + b.directive + " (" + b.raw + ")" + (b.ambiguous ? " " + t.ambiguous : "")));
        if (indexing.omitted) lines.push(t.evidence + "… +" + indexing.omitted);
        if (indexing.intent === "exclude") lines.push(t.excluded);
        if (indexing.verdict === "intended-partial" || indexing.verdict === "intended-but-open") {
          const copy = COPY[currentLang] || COPY.en;
          lines.push(t.partial + copy.indexTitles[indexing.verdict]);
        }
      }
      if (unreadBots) {
        const fetched = (data.robots && data.robots.fetch) || {};
        lines.push(t.unverified + (fetched.state || "unknown") + (fetched.status ? " (HTTP " + fetched.status + ")" : ""));
      }
      if (lines.length > 2) lines.push("");
      if (changes.count > 0) {
        const fence = String.fromCharCode(96).repeat(3);
        lines.push(t.robotsHeader);
        if (changes.toAllow.length > 0) lines.push(t.allowBots + changes.toAllow.join(", "));
        if (changes.toBlock.length > 0) lines.push(t.blockBots + changes.toBlock.join(", "));
        lines.push("", t.robotsSnippet, fence + "txt");
        changes.toAllow.forEach((a) => lines.push("User-agent: " + a, "Allow: /", ""));
        changes.toBlock.forEach((a) => lines.push("User-agent: " + a, "Disallow: /", ""));
        if (lines[lines.length - 1] === "") lines.pop();
        lines.push(fence, "");
      }
      if (issues.length > 0) {
        lines.push(t.fix);
        issues.forEach((i, idx) => lines.push((idx + 1) + ". [" + i.level + "] " + i.label + ": " + i.detail));
        lines.push("");
      } else if (changes.count === 0) {
        lines.push(t.clean, "");
      }
      if (blockedSearch.length > 0 && changes.count === 0) lines.push(t.bots + blockedSearch.map((b) => b.agent).join(", "));
      lines.push(...llmsHints);
      if (gate?.rules.length) {
        const ci = (COPY[currentLang] || COPY.en).ci;
        lines.push(ci.prompt, ...gate.checks.map(({ rule, status, values }) =>
          "- " + rule + " · " + ci.status[status] + (values.length ? " · " + values.join(", ") : "")));
      }
      if (gate?.minScore !== undefined) lines.push((ROADMAP_COPY[currentLang] || ROADMAP_COPY.en).score + " · " +
        (gate.score?.value ?? (COPY[currentLang] || COPY.en).ci.status.unverified) + " / " + gate.minScore);
      if (data.actions?.length) lines.push(actionView(data.actions, currentLang, true));
      lines.push(gate ? (ROADMAP_COPY[currentLang] || ROADMAP_COPY.en).verifyGate : t.after, verifyCmd);
      return lines.join("\\n");
    }

    // 점수와 별개로 색인 차단 근거를 첫 화면에 보여준다.
    function indexingBanner(data, c) {
      const indexing = data.indexing;
      if (!indexing || indexing.verdict === "open") return "";
      const tones = { "unintended-block": "FAIL", "confirm-block": "WARN", "intended-partial": "WARN", "intended-but-open": "WARN", "scope-unverified": "WARN" };
      const rows = (indexing.blocks || []).map((b) => {
        const source = b.source === "meta" ? "robots meta" : "HTTP " + b.source;
        const target = b.scope === "robots" ? c.allRobots : b.ambiguous ? b.scope + " " + c.orAll : b.scope;
        return '<li>' + esc(c.sourceLabel) + ' <code>' + esc(source) + '</code> · ' + esc(c.targetBot) + ' <code>' + esc(target) + '</code> · ' +
          esc(c.directiveLabel) + ' <code>' + esc(b.directive) + '</code> <span>(' + esc(c.rawLabel) + ': ' + esc(b.raw) + ')</span></li>';
      }).join("") + (indexing.omitted ? "<li>… +" + esc(String(indexing.omitted)) + "</li>" : "");
      const partial = indexing.state === "partial" && (indexing.verdict === "unintended-block" || indexing.verdict === "confirm-block");
      // HTTP 오류가 아니라 본문이 잘려서 미확인인 경우는 제목을 구분한다.
      const cut = indexing.verdict === "unverified" && indexing.bodyComplete === false && indexing.httpStatus >= 200 && indexing.httpStatus < 300;
      const title = partial
        ? c.indexTitles["partial-block"] + " (" + Array.from(new Set(indexing.blocks.map((b) => b.scope))).join(", ") + (indexing.omitted ? ", …" : "") + ")"
        : c.indexTitles[cut ? "truncated" : indexing.verdict] || indexing.verdict;
      const unreadable = indexing.crawlBlocked && indexing.crawlBlocked.length ? indexing.crawlBlocked.join(", ") : "";
      return '<section class="card index-banner tone-' + (unreadable ? "WARN" : tones[indexing.verdict] || "INFO") + '" role="status">' +
        '<h2>' + esc(title) + '</h2>' +
        renderAuditHelp("indexing", lang, esc, title) +
        (rows ? '<ul>' + rows + '</ul>' : '') +
        (unreadable ? '<p><strong>' + esc(c.crawlBlocked) + ' ' + esc(unreadable) + '</strong></p>' : '') +
        '<p>' + esc((indexing.intent === "exclude" ? c.excludeNote + " " : "") + c.indexNote) + '</p></section>';
    }

    function renderReport(report) {
      const data = normalizePageAccessReport(report, lang);
      const c = COPY[lang] || COPY.en;
      const accessCopy = PAGE_ACCESS_COPY[lang] || PAGE_ACCESS_COPY.en;
      const help = (key, label) => renderAuditHelp(key, lang, esc, label);
      const results = document.getElementById("results");
      document.getElementById("empty-guide").classList.add("hidden");
      results.classList.remove("hidden");

      const selectedRules = CI_RULES.filter((rule) => ciSelection.has(rule));
      const minScore = minimum ?? (severity ? 80 : undefined);
      let gate = selectedRules.length || minScore !== undefined
        ? evaluateCiGate(selectedRules, [{ target: data.finalUrl, ciRules: data.ciRules }], { minScore, score: data.ciScore }) : undefined;
      if (severity) gate = applyCiSeverity(gate, ciPageFindings(data), severity);
      const roadmap = ROADMAP_COPY[lang] || ROADMAP_COPY.en;
      currentPrompt = buildAiPrompt({ ...data, ciGate: gate }, lang);
      const gateOpen = document.getElementById("ci-gate")?.open ?? Boolean(gate);
      const focusedRule = document.activeElement?.getAttribute("data-ci-rule");
      const changes = getBotChanges(data);

      const catOrder = ["access", "indexing", "crawlers", "llms", "social", "structuredData", "platform"];
      const items = localizeImageItems(localizeLlmsItems(data.items || [], data.llms || [], lang), data.images, lang);
      const catCards = catOrder.map((cat) => {
        const rows = items.filter((i) => i.category === cat);
        if (!rows.length) return "";
        const listHtml = rows.map((r) =>
          '<li class="check-row">' +
            '<span><span class="badge badge-' + esc(r.level) + '">' + esc(r.level) + '</span></span>' +
            '<div class="check-label">' + esc(r.label) + help(findingHelpKey(r), r.label) + '</div>' +
            '<span class="check-detail">' + esc(r.detail) + '</span>' +
          '</li>'
        ).join("");
        return '<section class="card"><h2 class="cat-title">' + esc(c.cats[cat] || cat) + '</h2><ul class="check-list">' + listHtml + '</ul></section>';
      }).join("");

      const botHtml = (data.crawlerMatrix || []).concat(data.crawlerUnverified || []).map((b) => {
        const evidence = b.rule ? "User-agent: " + b.group + ", " + b.rule.type + ": " + b.rule.path : "";
        const botHelp = help(b.role ? "crawler-" + b.role : "robots-txt", b.agent);
        if (typeof b.allowed !== "boolean") {
          return '<div class="bot-pill" data-bot-card="' + esc(b.agent) + '">' +
            '<div class="bot-name"><span class="bot-agent">' + esc(b.agent) + '</span></div>' +
            '<div class="bot-meta"><span class="bot-label">' + esc(b.labels?.[lang] || b.label) + '</span>' +
              '<span class="bot-badges"><span class="badge badge-INFO">' + esc(c.unverified) + '</span></span></div>' +
          botHelp + '</div>';
        }
        const desired = Object.prototype.hasOwnProperty.call(botOverrides, b.agent) ? botOverrides[b.agent] : b.allowed;
        const isChanged = desired !== b.allowed;
        return '<div class="bot-pill' + (isChanged ? ' changed' : '') + '" data-bot-card="' + esc(b.agent) + '" title="' + esc(evidence) + '">' +
          '<div class="bot-name">' +
            '<span class="bot-agent">' + esc(b.agent) + '</span>' +
            '<label class="bot-switch" title="' + esc(b.agent) + '">' +
              '<input type="checkbox" data-bot-toggle="' + esc(b.agent) + '"' + (desired ? ' checked' : '') + ' />' +
              '<span class="bot-slider"></span>' +
            '</label>' +
          '</div>' +
          '<div class="bot-meta">' +
            '<span class="bot-label">' + esc(b.labels?.[lang] || b.label) + '</span>' +
            '<span class="bot-badges">' +
              (isChanged ? '<span class="badge badge-INFO">' + esc(c.changedTag) + '</span>' : '') +
              '<span class="badge ' + (desired ? 'badge-PASS' : 'badge-WARN') + '">' + esc(desired ? c.allowed : c.blocked) + '</span>' +
            '</span>' +
          '</div>' +
        botHelp + '</div>';
      }).join("");

      const unread = (data.crawlerUnverified || []).length > 0;
      const exp = EXPORT_COPY[lang] || EXPORT_COPY.en;
      const badgeCopy = BADGE_COPY[lang] || BADGE_COPY.en;
      const monitorCopy = MONITOR_COPY[lang] || MONITOR_COPY.en;
      const snapKey = normalizeSnapshotKey(data.finalUrl);
      const webSnapshots = loadWebSnapshots();
      const diff = !data.pageAccess && webSnapshots[snapKey] ? diffSnapshots(webSnapshots[snapKey], createSnapshotRecord(data)) : null;
      const score = data.pageAccess ? esc(accessCopy.scoreUnavailable)
        : esc(data.score) + '<span style="font-size:16px;font-weight:600;color:var(--muted)"> / 100</span>';
      results.innerHTML =
        actionView(data.actions, lang) +
        (data.pageAccess ? '' : indexingBanner(data, c)) +
        '<div class="summary-grid">' +
          '<div class="stat-card"><div class="stat-label">' + esc(c.scoreLabel) + help(data.pageAccess ? "access" : "checklist-score", c.scoreLabel) + '</div><div class="stat-value">' + score + '</div>' +
            '<div class="badges">' +
              '<div><span class="badge badge-PASS">PASS ' + esc(data.counts.PASS) + '</span>' + help("pass", "PASS") + '</div>' +
              '<div><span class="badge badge-WARN">WARN ' + esc(data.counts.WARN) + '</span>' + help("warn", "WARN") + '</div>' +
              '<div><span class="badge badge-FAIL">FAIL ' + esc(data.counts.FAIL) + '</span>' + help("fail", "FAIL") + '</div>' +
              '<div><span class="badge badge-INFO">INFO ' + esc(data.counts.INFO) + '</span>' + help("info", "INFO") + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="stat-card" style="grid-column: span 2"><div class="stat-label">' + esc(c.targetLabel) + ' · HTTP ' + esc(data.status) + help("http-status", c.targetLabel) + '</div>' +
            '<div style="font-size:16px;font-weight:700;word-break:break-all">' + esc(data.finalUrl) + '</div>' +
            (data.framework?.name ? '<div class="fw-pill">' + esc(data.framework.name) + '</div>' : '') +
            '<div style="font-size:13px;color:var(--muted);margin-top:4px">' + esc(data.pageAccess ? accessCopy[data.pageAccess.reason] : data.preview?.title || "") + '</div>' +
            (data.truncated ? '<p class="bot-hint" style="margin-top:8px"><strong>' + esc(c.truncatedNote) + '</strong></p>' : '') +
            (data.pageAccess ? '' : '<p class="bot-hint" style="margin-top:8px">' + esc(c.singlePageNote) + '</p>') +
            '<div class="actions">' +
              '<button type="button" class="btn-outline" id="copy-link-btn">' + esc(c.copyLink) + '</button>' +
              '<button type="button" class="btn-outline" id="copy-badge-btn">' + esc(badgeCopy.copyBadge) + '</button>' +
              '<button type="button" class="btn-outline" id="copy-monitor-btn">' + esc(monitorCopy.copyMonitor) + '</button>' +
              '<button type="button" class="btn-outline" id="copy-md-btn">' + esc(exp.copyMd) + '</button>' +
              '<button type="button" class="btn-outline" id="download-html-btn">' + esc(exp.downloadHtml) + '</button>' +
              '<button type="button" class="btn-outline" id="download-json-btn">' + esc(c.downloadJson) + '</button>' +
              (data.pageAccess ? '' : '<button type="button" class="btn-outline" id="save-snapshot-btn">' + esc(exp.saveSnapshot) + '</button>') +
            '</div>' +
          '</div>' +
        '</div>' +
        renderSnapshotDiff(diff, lang, esc) +
        (data.pageAccess ? '' : renderSocialPreview(data.preview, lang, esc, previewPlatform)) +
        renderCiGate(gate, CI_RULES, c.ci, gateOpen, esc, data.ciScore, roadmap, lang, renderAuditHelp, findingHelpKey) +
        (data.pageAccess ? '' : contentView(data.contentReview,lang)) +
        (data.pageAccess ? '' : renderDrafts(data.generation, roadmap, esc)) +
        '<section class="card prompt-card">' +
          '<h2 class="cat-title"><span>' + esc(c.promptTitle) + '</span><button type="button" class="btn-primary" id="copy-prompt-btn">' + esc(c.copyPrompt) + '</button></h2>' +
          (data.pageAccess ? '' : '<p style="margin:0;font-size:13px;color:var(--muted)">' + esc(c.promptSub) + '</p>') +
          '<pre class="prompt-box" id="ai-prompt-text">' + esc(currentPrompt) + '</pre>' +
        '</section>' +
        '<section class="card">' +
          '<h2 class="cat-title"><span>' + esc(c.botsTitle) + '</span>' +
            '<span class="bot-header-actions">' +
              (changes.count > 0 ? '<span class="badge badge-INFO">' + esc(changes.count) + ' ' + esc(c.changedTag) + '</span><button type="button" class="btn-outline" id="reset-bots-btn" style="padding:4px 10px;font-size:12px">' + esc(c.resetBots) + '</button>' : '') +
            '</span>' +
          '</h2>' +
          '<p class="bot-hint">' + esc(c.botsHint) + '</p>' +
          '<p class="bot-hint">' + esc(c.crawlerScope) + '</p>' +
          (unread ? '<p class="bot-hint"><strong>' + esc(c.robotsUnread) + '</strong></p>' : '') +
          '<div class="bot-grid">' + botHtml + '</div>' +
        '</section>' +
        catCards +
        '<section class="card"><h2 class="cat-title">' + esc(c.toolsTitle) + '</h2><div class="tools-grid">' +
          '<a class="btn-outline" href="https://search.google.com/search-console/about" target="_blank" rel="noopener">Google Search Console</a>' +
          '<a class="btn-outline" href="https://searchadvisor.naver.com/" target="_blank" rel="noopener">Naver Search Advisor</a>' +
          '<a class="btn-outline" href="https://search.google.com/test/rich-results" target="_blank" rel="noopener">Rich Results Test</a>' +
          '<a class="btn-outline" href="https://developers.kakao.com/tool/debugger/sharing" target="_blank" rel="noopener">Kakao Sharing Debugger</a>' +
          '<a class="btn-outline" href="https://pagespeed.web.dev/" target="_blank" rel="noopener">PageSpeed Insights</a>' +
        '</div></section>';

      document.querySelectorAll("[data-ci-rule]").forEach((input) => {
        if (input.dataset.ciRule === focusedRule) input.focus({ preventScroll: true });
        input.addEventListener("change", () => {
          if (input.checked) ciSelection.add(input.dataset.ciRule);
          else ciSelection.delete(input.dataset.ciRule);
          const share = new URL(location.href);
          if (ciSelection.size) share.searchParams.set("failOn", CI_RULES.filter((rule) => ciSelection.has(rule)).join(","));
          else share.searchParams.delete("failOn");
          history.replaceState(null, "", share.href);
          renderReport(data);
        });
      });
      document.getElementById("ci-min-score")?.addEventListener("change", (event) => {
        const value = event.target.value;
        if (value !== "" && (!/^\\d{1,3}$/.test(value) || Number(value) > 100)) return;
        minimum = value === "" ? undefined : Number(value);
        const share = new URL(location.href);
        if (minimum === undefined) share.searchParams.delete("minScore");
        else share.searchParams.set("minScore", String(minimum));
        history.replaceState(null, "", share.href);
        renderReport(data);
      });
      document.getElementById("ci-severity")?.addEventListener("change", event => {
        severity = CI_SEVERITIES.includes(event.target.value) ? event.target.value : undefined;
        const share = new URL(location.href);
        if (severity) share.searchParams.set("severity", severity);
        else share.searchParams.delete("severity");
        history.replaceState(null, "", share.href);
        renderReport(data);
      });
      if (gate) document.getElementById("download-sarif")?.addEventListener("click", () =>
        downloadJson(ciGateSarif(gate), "search-visibility.sarif", document));
      document.getElementById("generate-drafts")?.addEventListener("click", () => runAudit(data.finalUrl, true));
      if (data.generation) document.getElementById("download-drafts")?.addEventListener("click", () =>
        downloadJson(data.generation, "geo-drafts.json", document));
      document.querySelectorAll("[data-bot-toggle]").forEach((input) => {
        input.addEventListener("change", () => {
          const agent = input.getAttribute("data-bot-toggle");
          const orig = (data.crawlerMatrix || []).find((b) => b.agent === agent);
          if (orig && input.checked === orig.allowed) {
            delete botOverrides[agent];
          } else {
            botOverrides[agent] = input.checked;
          }
          renderReport(data);
        });
      });

      const resetBtn = document.getElementById("reset-bots-btn");
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          botOverrides = {};
          renderReport(data);
        });
      }

      // 클립보드 쓰기가 실패하면 '복사됨' 대신 실패 문구를 보여 준다.
      const copyButton = (e, text, copied, idle) => copyTextWithFeedback(e.currentTarget || e.target, text, { copied, idle, failed: exp.copyFailed });

      document.getElementById("copy-prompt-btn").addEventListener("click", (e) =>
        copyButton(e, currentPrompt, c.promptCopied, c.copyPrompt).then(copied => {
          if (copied && usage.eligible(data.finalUrl)) usage.send("prompt");
          return copied;
        }));

      document.getElementById("copy-link-btn").addEventListener("click", (e) => {
        const shareUrl = location.origin + "/?url=" + encodeURIComponent(data.finalUrl) + "&lang=" + lang +
          (data.indexing?.intent === "exclude" ? "&index=exclude" : "") + ciQuery();
        return copyButton(e, shareUrl, c.copied, c.copyLink);
      });

      document.getElementById("download-json-btn").addEventListener("click", () => {
        const blob = new Blob([JSON.stringify({ ...data, ciGate: gate }, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "search-visibility-" + (data.host || "report") + ".json";
        a.click();
        if (usage.eligible(data.finalUrl)) usage.send("json");
      });

      document.getElementById("copy-md-btn")?.addEventListener("click", (e) =>
        copyButton(e, buildMarkdownReport(data, lang), exp.copiedMd, exp.copyMd));

      // 배지 API는 Worker 도메인에만 있다. buildBadgeMarkdown의 기본 apiBase가 Worker이고 URL의 쿼리·토큰은 지운다.
      // 쿼리·#을 지웠으면 배지가 다른 주소를 가리킬 수 있으므로 복사 문구로 알린다.
      document.getElementById("copy-badge-btn")?.addEventListener("click", (e) =>
        copyButton(e, buildBadgeMarkdown(data.finalUrl, { lang }),
          /[?#]/.test(String(data.finalUrl || "")) ? badgeCopy.copiedBadgeTrimmed : badgeCopy.copiedBadge, badgeCopy.copyBadge));

      document.getElementById("copy-monitor-btn")?.addEventListener("click", (e) =>
        copyButton(e, buildMonitorWorkflow({ url: data.finalUrl, lang }), monitorCopy.copiedMonitor, monitorCopy.copyMonitor));

      document.getElementById("download-html-btn")?.addEventListener("click", () => {
        const safeHost = (data.host || "report").replace(/[^a-z0-9.-]/gi, "_");
        downloadTextFile(buildStandaloneHtmlReport(data, lang), "search-visibility-" + safeHost + ".html", "text/html;charset=utf-8", document);
        if (usage.eligible(data.finalUrl)) usage.send("html");
      });

      document.getElementById("save-snapshot-btn")?.addEventListener("click", (e) => {
        const map = loadWebSnapshots();
        map[snapKey] = createSnapshotRecord(data);
        saveWebSnapshots(map);
        e.target.textContent = exp.savedSnapshot;
        setTimeout(() => { renderReport(data); }, 400);
      });

      document.getElementById("clear-snapshot-btn")?.addEventListener("click", () => {
        const map = loadWebSnapshots();
        delete map[snapKey];
        saveWebSnapshots(map);
        renderReport(data);
      });

      document.querySelectorAll("[data-preview-platform]").forEach((btn) => {
        btn.addEventListener("click", () => {
          previewPlatform = btn.getAttribute("data-preview-platform") || "x";
          renderReport(data);
        });
      });
    }

    function intentQuery() {
      return document.getElementById("exclude-intent").checked ? "&index=exclude" : "";
    }

    function ciQuery() {
      const rules = ciSelection.size ? "&failOn=" + encodeURIComponent(CI_RULES.filter((rule) => ciSelection.has(rule)).join(",")) : "";
      return rules + (minimum === undefined ? "" : "&minScore=" + minimum) + (severity ? "&severity=" + severity : "");
    }

    async function runAudit(url, drafts = false, manual = false) {
      const attempt = manual && usage.eligible(url) && usage.send("start");
      const c = COPY[lang];
      const errBox = document.getElementById("error-box");
      const loadBox = document.getElementById("loading-box");
      const btn = document.getElementById("submit-btn");
      errBox.classList.add("hidden");
      loadBox.textContent = c.loading;
      loadBox.classList.remove("hidden");
      btn.disabled = true;
      btn.textContent = c.btnLoading;

      try {
        const generation = drafts ? "&generate=llms.txt,llms-full.txt,json-ld" : "";
        const res = await fetch("/api/audit?url=" + encodeURIComponent(url) + "&lang=" + lang + intentQuery() + generation);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Audit failed");
        if (!lastReport || lastReport.finalUrl !== data.finalUrl) botOverrides = {};
        lastReport = data;
        history.replaceState(null, "", "/?url=" + encodeURIComponent(url) + "&lang=" + lang + intentQuery() + ciQuery());
        renderReport(data);
        if (attempt) usage.send("complete", attempt);
      } catch (err) {
        if (attempt) usage.send("failed", attempt);
        errBox.textContent = err.message || "Error";
        errBox.classList.remove("hidden");
      } finally {
        loadBox.classList.add("hidden");
        btn.disabled = false;
        btn.textContent = COPY[lang].btn;
      }
    }

    document.getElementById("audit-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const val = document.getElementById("url-input").value.trim();
      if (val) runAudit(val, false, e.isTrusted);
    });

    document.querySelectorAll("[data-sample]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const u = btn.getAttribute("data-sample");
        document.getElementById("url-input").value = u;
        runAudit(u);
      });
    });

    document.getElementById("lang-select").addEventListener("change", (e) => {
      const next = e.target.value;
      if (!SUPPORTED_LANGS.includes(next)) return;
      lang = next;
      try { localStorage.setItem("sv_lang", lang); } catch {}
      applyCopy();
      const current = document.getElementById("url-input").value.trim();
      if (current && lastReport) runAudit(current);
    });

    document.getElementById("exclude-intent").addEventListener("change", () => {
      const current = document.getElementById("url-input").value.trim();
      if (current && lastReport) runAudit(current);
    });

    document.getElementById("exclude-intent").checked = new URLSearchParams(location.search).get("index") === "exclude";
    applyCopy();
    const initialUrl = new URLSearchParams(location.search).get("url");
    if (initialUrl) {
      document.getElementById("url-input").value = initialUrl;
      runAudit(initialUrl);
    }
  </script>
</body>
</html>`;
}

export default {
  async scheduled(_event, env) {
    await env.USAGE_DB.prepare("DELETE FROM usage_events WHERE day < date('now','-29 days')").run();
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = url.origin;

    if (url.pathname === "/api/usage") return collectUsage(request, env);
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          ...SECURITY_HEADERS,
        },
      });
    }

    if (url.pathname === "/robots.txt") {
      return new Response(
        `User-agent: *\nAllow: /\nDisallow: /api/\n\nUser-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /\n\nUser-agent: Claude-SearchBot\nAllow: /\n\nSitemap: ${OFFICIAL_ORIGIN}/sitemap.xml\n`,
        { headers: { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS } }
      );
    }

    if (url.pathname === "/sitemap.xml") {
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${OFFICIAL_ORIGIN}/</loc></url></urlset>\n`,
        { headers: { "Content-Type": "application/xml; charset=utf-8", ...SECURITY_HEADERS } }
      );
    }

    if (url.pathname === "/llms.txt") {
      return new Response(
        `# Search Visibility Checklist\n> Free live SEO & AI visibility checklist powered by shaul1991/search-visibility.\n\n## Links\n- [Live Checklist](${OFFICIAL_ORIGIN}/): Audit any public URL for SEO, AI crawlers, llms.txt, social previews, and JSON-LD.\n- [Import & Compare](${OFFICIAL_ORIGIN}/import/): Process Search Console, URL Inspection, Google/Bing AI, Naver, and AI answer files in the browser and compare up to ten report.json files.\n- [Open Source CLI & MCP](https://github.com/shaul1991/search-visibility): Zero-dependency Node 18+ CLI, BFS crawler, and local MCP server.\n`,
        { headers: { "Content-Type": "text/markdown; charset=utf-8", ...SECURITY_HEADERS } }
      );
    }

    // 가져오기·비교 화면은 정적 사이트에만 있다.
    if (url.pathname === "/import" || url.pathname === "/import/") {
      const target = new URL(`${OFFICIAL_ORIGIN}/import/`);
      const lang = url.searchParams.get("lang");
      if (lang !== null) target.searchParams.set("lang", lang);
      return redirectResponse(target.href);
    }

    if (url.pathname === "/api/badge.svg") {
      const target = url.searchParams.get("url");
      const label = url.searchParams.get("label") || "Search & AI Visibility";
      const style = url.searchParams.get("style") === "flat-square" ? "flat-square" : "flat";
      const svgHeaders = (maxAge = 600) => ({
        "Content-Type": "image/svg+xml; charset=utf-8",
        ...SECURITY_HEADERS,
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": `public, max-age=${maxAge}`,
      });
      if (!target) {
        return new Response(renderVisibilityBadgeSvg({ label, value: "missing url", style }), { status: 400, headers: svgHeaders(60) });
      }
      let normalized;
      try {
        normalized = validatePublicUrl(target).href;
      } catch {
        return new Response(renderVisibilityBadgeSvg({ label, value: "invalid url", style }), { status: 400, headers: svgHeaders(60) });
      }
      const ip = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "local";
      const rate = checkRateLimit(ip);
      if (!rate.ok) {
        return new Response(renderVisibilityBadgeSvg({ label, value: "rate limited", style }), {
          status: 429,
          headers: { ...svgHeaders(30), "Retry-After": String(rate.retryAfter || 60) },
        });
      }
      const cache = typeof caches !== "undefined" ? caches.default : null;
      const cacheUrl = new URL("/api/badge.svg", origin);
      cacheUrl.search = new URLSearchParams({ url: normalized, label: label.slice(0, 40), style, schema: "1" });
      const cacheKey = new Request(cacheUrl.href);
      if (cache) {
        const cached = await cache.match(cacheKey);
        if (cached) return cached;
      }
      try {
        const report = await runWebAudit(normalized, { lang: "en" });
        const svg = renderVisibilityBadgeSvg({ label, score: report.score, style });
        const resp = new Response(svg, { status: 200, headers: svgHeaders(600) });
        if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
        return resp;
      } catch {
        return new Response(renderVisibilityBadgeSvg({ label, value: "error", style }), { status: 502, headers: svgHeaders(60) });
      }
    }

    if (url.pathname === "/api/audit") {
      const target = url.searchParams.get("url");
      const lang = url.searchParams.get("lang") === "ko" ? "ko" : "en";
      const intent = url.searchParams.get("index") === "exclude" ? "exclude" : "index";
      if (!target) {
        return jsonResponse({ error: lang === "en" ? "Missing ?url= parameter" : "url 파라미터가 필요합니다." }, 400);
      }

      let normalized, failOn, minScore, severity, generation;
      try {
        normalized = validatePublicUrl(target).href;
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : "Invalid URL" }, 400);
      }
      if (url.searchParams.has("failOn")) {
        try {
          failOn = validateCiRules(url.searchParams.get("failOn").split(",").map((rule) => rule.trim()));
        } catch {
          const message = lang === "ko" ? "failOn에 쉼표로 구분한 규칙 ID를 지정하세요." : "Use comma-separated rule IDs in failOn.";
          return jsonResponse({ error: message, rules: CI_RULES }, 400);
        }
      }
      const minimum = url.searchParams.get("minScore");
      const sarif = url.searchParams.get("format") === "sarif";
      try {
        if (minimum !== null) minScore = validateMinScore(/^\d{1,3}$/.test(minimum) ? Number(minimum) : NaN);
        if (url.searchParams.has("severity")) {
          severity = url.searchParams.get("severity");
          if (!CI_SEVERITIES.includes(severity)) throw new Error("Invalid severity");
        }
        if (sarif && !failOn && minScore === undefined && !severity) throw new Error("CI gate required");
        const targets = url.searchParams.get("generate");
        const policy = url.searchParams.get("robotsPolicy");
        if (targets !== null) {
          const robotsPolicy = policy === null ? {} : JSON.parse(policy);
          validateRobotsPolicy(robotsPolicy);
          generation = { targets: parseGenerationTargets(targets), robotsPolicy };
        }
      } catch {
        return jsonResponse({ error: lang === "ko" ? "최소 점수, 출력 형식 또는 생성 옵션이 올바르지 않습니다." : "Invalid minimum score, output format or generation options." }, 400);
      }

      const ip = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "local";
      const rate = checkRateLimit(ip);
      if (!rate.ok) {
        return jsonResponse(
          { error: lang === "en" ? "Rate limit exceeded. Please try again shortly." : "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
          429,
          { "Retry-After": String(rate.retryAfter || 60) }
        );
      }

      const cache = typeof caches !== "undefined" ? caches.default : null;
      const cacheUrl = new URL("/api/audit", origin);
      cacheUrl.search = new URLSearchParams({ url: normalized, lang, index: intent, schema: "6",
        ...(failOn && { failOn: failOn.join(",") }), ...(minScore !== undefined && { minScore }),
        ...(severity && { severity }),
        ...(sarif && { format: "sarif" }), ...(generation && { generation: JSON.stringify(generation) }) });
      const cacheKey = new Request(cacheUrl.href);
      if (cache) {
        const cached = await cache.match(cacheKey);
        if (cached) return cached;
      }

      try {
        const report = await runWebAudit(normalized, { lang, intent, failOn, minScore, severity, sarif, generation });
        const resp = jsonResponse(report, 200, { "Cache-Control": "public, max-age=180" });
        if (cache && ctx?.waitUntil) {
          ctx.waitUntil(cache.put(cacheKey, resp.clone()));
        }
        return resp;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to audit URL";
        return jsonResponse({ error: message }, 502);
      }
    }

    if (url.pathname === "/logo.png") {
      return redirectResponse("https://raw.githubusercontent.com/shaul1991/search-visibility/main/docs/assets/logo.png");
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(renderHtml(origin), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          ...PAGE_SECURITY_HEADERS,
        },
      });
    }

    return new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS } });
  },
};

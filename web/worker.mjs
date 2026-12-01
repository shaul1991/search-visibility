import { runWebAudit, validatePublicUrl } from "./audit.mjs";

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
      "X-Content-Type-Options": "nosniff",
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
  <title>Search Visibility · Free Live SEO & AI Visibility Checklist</title>
  <meta name="description" content="Audit any public URL in 10 seconds for technical SEO, robots.txt AI crawlers, llms.txt, social previews, JSON-LD, and get a ready-to-paste AI fix prompt." />
  <meta name="theme-color" content="#1b3a2d" />
  <meta name="apple-mobile-web-app-title" content="Search Visibility" />
  <link rel="canonical" href="${origin}/" />
  <link rel="icon" type="image/png" href="/logo.png" />
  <link rel="apple-touch-icon" href="/logo.png" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Search Visibility" />
  <meta property="og:title" content="Search Visibility · Free Live SEO & AI Visibility Checklist" />
  <meta property="og:description" content="Check if your site is ready for Google, ChatGPT, and Perplexity in 10 seconds — zero install, MIT open source." />
  <meta property="og:url" content="${origin}/" />
  <meta property="og:image" content="${origin}/logo.png" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="Search Visibility · Free Live SEO & AI Visibility Checklist" />
  <meta name="twitter:description" content="Audit any public URL in 10 seconds for Google, ChatGPT, Perplexity, Telegram & Discord readiness — zero install, 5 languages." />
  <meta name="twitter:image" content="${origin}/logo.png" />
  <script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "Search Visibility Checklist",
    url: `${origin}/`,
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
    @media (max-width: 680px) {
      .check-row { grid-template-columns: 60px 1fr; }
      .check-detail { grid-column: 1 / -1; }
    }
  </style>
</head>
<body>
  <header>
    <div class="wrap">
      <div class="top-bar">
        <a class="brand-link" href="https://github.com/shaul1991/search-visibility" target="_blank" rel="noopener">
          <img src="/logo.png" alt="Search Visibility logo" width="24" height="24" />
          <span>Search Visibility · Open Source (MIT)</span>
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
        <input id="url-input" type="text" placeholder="https://example.com" autocomplete="url" required />
        <button type="submit" id="submit-btn">Run Audit</button>
      </form>
      <div class="examples">
        <span id="examples-label">Try:</span>
        <button type="button" data-sample="https://ai-team.shaul.kr/">ai-team.shaul.kr</button>
        <button type="button" data-sample="https://byo-ui.io/">byo-ui.io</button>
        <button type="button" data-sample="https://example.org/">example.org</button>
      </div>
    </div>
  </header>

  <main class="wrap">
    <div id="error-box" class="error-box hidden"></div>
    <div id="loading-box" class="card loading-box hidden"></div>
    <div id="results" class="hidden"></div>

    <section class="card" id="empty-guide">
      <h2 style="margin:0 0 10px;font-size:18px" id="guide-title">What gets checked?</h2>
      <ul class="check-list" id="guide-list"></ul>
    </section>

    <section class="cta-box">
      <h3 id="cta-title">Need full-site crawling, competitor AI SoV, or an MCP server?</h3>
      <p id="cta-sub">This web checklist audits one public URL at a time. Run the free, zero-dependency open-source CLI for BFS internal link crawling (--crawl), competitor citation gaps, GA4 AI referrals, and a local MCP server for Claude Code / Cursor / Codex.</p>
      <div class="code-line">npx search-visibility https://example.com --crawl --lang en</div>
      <div class="code-line" style="margin-top:8px">npx -y search-visibility mcp --lang en  # Claude Desktop / Cursor / Codex MCP</div>
      <div class="actions">
        <a class="btn-outline" href="https://github.com/shaul1991/search-visibility" target="_blank" rel="noopener">View on GitHub</a>
      </div>
    </section>
  </main>

  <script>
    const COPY = {
      ko: {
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
          ["AI 크롤러", "robots.txt에서 Googlebot·Yeti·OAI-SearchBot·PerplexityBot·Claude-SearchBot 허용 여부"],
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
          ["AI Crawlers", "robots.txt rules for Googlebot, Bingbot, OAI-SearchBot, PerplexityBot, and Claude-SearchBot"],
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
          ["AIクローラー", "robots.txtでのGooglebot・OAI-SearchBot・PerplexityBot・Claude-SearchBot許可状況"],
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
          ["Rastreadores IA", "Reglas de robots.txt para Googlebot, OAI-SearchBot, PerplexityBot y Claude-SearchBot"],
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
          ["AI 爬虫权限", "robots.txt 中对 Googlebot、OAI-SearchBot、PerplexityBot、Claude-SearchBot 的放行规则"],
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
    let lastReport = null;
    let botOverrides = {};
    let currentPrompt = "";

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
      document.getElementById("guide-title").textContent = c.guideTitle;
      document.getElementById("cta-title").textContent = c.ctaTitle;
      document.getElementById("cta-sub").textContent = c.ctaSub;
      document.getElementById("guide-list").innerHTML = c.guides
        .map(([k, v]) => '<li class="check-row"><span class="badge badge-INFO">CHECK</span><span class="check-label">' + esc(k) + '</span><span class="check-detail">' + esc(v) + '</span></li>')
        .join("");
      if (lastReport) renderReport(lastReport);
    }

    function getBotChanges(data) {
      const toAllow = [];
      const toBlock = [];
      for (const b of (data.crawlerMatrix || [])) {
        if (Object.prototype.hasOwnProperty.call(botOverrides, b.agent) && botOverrides[b.agent] !== b.allowed) {
          if (botOverrides[b.agent]) toAllow.push(b.agent);
          else toBlock.push(b.agent);
        }
      }
      return { toAllow, toBlock, count: toAllow.length + toBlock.length };
    }

    function buildAiPrompt(data, currentLang) {
      const issues = (data.items || []).filter((i) => i.level === "FAIL" || i.level === "WARN");
      const blockedSearch = (data.crawlerMatrix || []).filter((b) => (b.role === "search" || b.role === "ai-search") && !b.allowed);
      const missingLlms = (data.llms || []).every((l) => !l.present);
      const changes = getBotChanges(data);
      const cliLang = currentLang === "ko" ? "ko" : "en";
      const verifyCmd = "npx search-visibility " + data.finalUrl + " --crawl --max-pages 40 --fail-on-findings --lang " + cliLang;

      const P = {
        en: {
          intro: "Audit and improve search & AI visibility for " + data.finalUrl + " (score: " + data.score + "/100, FAIL " + data.counts.FAIL + ", WARN " + data.counts.WARN + ").",
          fix: "Fix these detected issues in the codebase:",
          clean: "Single-page checks passed with 0 FAIL/WARN. Please run a deeper site-wide audit:",
          robotsHeader: "Update robots.txt with my selected crawler permissions:",
          allowBots: "- Allow (Allow: /): ",
          blockBots: "- Block (Disallow: /): ",
          robotsSnippet: "Apply these rules to robots.txt:",
          bots: "- Review robots.txt: these search/AI search bots are blocked: ",
          llms: "- Optional: add /llms.txt so AI search engines can index key pages cleanly.",
          after: "After making edits, verify the full site including internal links with:"
        },
        ko: {
          intro: data.finalUrl + " 사이트의 검색·AI 가시성을 개선해 줘 (점수: " + data.score + "/100, FAIL " + data.counts.FAIL + "건, WARN " + data.counts.WARN + "건).",
          fix: "아래 진단에서 발견된 문제를 우리 저장소 코드에서 우선순위대로 수정해 줘:",
          clean: "단일 페이지 기본 진단은 FAIL/WARN 0건으로 통과했어. 한 단계 더 깊게 점검해 줘:",
          robotsHeader: "내가 토글로 선택한 크롤러 정책에 맞게 robots.txt를 수정해 줘:",
          allowBots: "- 허용 (Allow: /): ",
          blockBots: "- 차단 (Disallow: /): ",
          robotsSnippet: "robots.txt에 아래 규칙을 반영해 줘:",
          bots: "- robots.txt 확인: 현재 차단된 검색·AI 검색 봇 허용 여부를 검토해 줘: ",
          llms: "- 선택 개선: AI 검색엔진이 핵심 페이지를 잘 파악하도록 /llms.txt 추가도 제안해 줘.",
          after: "수정 후에는 아래 명령으로 내부 링크 크롤링까지 포함해 재검증하고 결과를 보고해 줘:"
        },
        ja: {
          intro: data.finalUrl + " の検索・AI可視性を改善してください（スコア: " + data.score + "/100、FAIL " + data.counts.FAIL + "件、WARN " + data.counts.WARN + "件）。",
          fix: "検出された以下の問題をリポジトリのコードで優先順に修正してください:",
          clean: "単一ページ診断は FAIL/WARN 0件でした。サイト全体をより深く監査してください:",
          robotsHeader: "トグルで選択したクローラー許可設定に合わせて robots.txt を更新してください:",
          allowBots: "- 許可 (Allow: /): ",
          blockBots: "- ブロック (Disallow: /): ",
          robotsSnippet: "robots.txt に以下のルールを反映してください:",
          bots: "- robots.txt を確認: 現在ブロックされている検索・AI検索ボット: ",
          llms: "- 任意: AI検索エンジン向けに /llms.txt の追加も検討してください。",
          after: "修正後、内部リンククロールを含めて次のコマンドで再検証してください:"
        },
        es: {
          intro: "Audita y mejora la visibilidad en búsqueda e IA de " + data.finalUrl + " (puntuación: " + data.score + "/100, FAIL " + data.counts.FAIL + ", WARN " + data.counts.WARN + ").",
          fix: "Corrige estos problemas detectados en el código del repositorio:",
          clean: "La auditoría de página pasó con 0 FAIL/WARN. Ejecuta una auditoría más profunda de todo el sitio:",
          robotsHeader: "Actualiza robots.txt con los permisos de rastreadores que seleccioné:",
          allowBots: "- Permitir (Allow: /): ",
          blockBots: "- Bloquear (Disallow: /): ",
          robotsSnippet: "Aplica estas reglas en robots.txt:",
          bots: "- Revisa robots.txt: estos bots de búsqueda/IA están bloqueados: ",
          llms: "- Opcional: añade /llms.txt para que los motores de IA indexen mejor las páginas clave.",
          after: "Tras aplicar los cambios, verifica todo el sitio con enlaces internos usando:"
        },
        zh: {
          intro: "请优化 " + data.finalUrl + " 的搜索与 AI 可见性（当前评分: " + data.score + "/100，FAIL " + data.counts.FAIL + " 项，WARN " + data.counts.WARN + " 项）。",
          fix: "请按优先级在代码库中修复以下检测到的问题:",
          clean: "单页基础体检已 0 FAIL/WARN 通过，请进一步进行全站深度审计:",
          robotsHeader: "请按照我切换选择的爬虫权限更新 robots.txt:",
          allowBots: "- 允许 (Allow: /): ",
          blockBots: "- 禁止 (Disallow: /): ",
          robotsSnippet: "请在 robots.txt 中应用以下规则:",
          bots: "- 检查 robots.txt：以下搜索/AI 爬虫当前被禁止: ",
          llms: "- 可选优化：建议添加 /llms.txt 以帮助 AI 搜索引擎更好地理解核心页面。",
          after: "修改完成后，请运行以下命令包含全站内链爬取在内的复检:"
        }
      };

      const t = P[currentLang] || P.en;
      const lines = [t.intro, ""];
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
      if (missingLlms) lines.push(t.llms);
      lines.push(t.after, verifyCmd);
      return lines.join("\\n");
    }

    function renderReport(data) {
      const c = COPY[lang] || COPY.en;
      const results = document.getElementById("results");
      document.getElementById("empty-guide").classList.add("hidden");
      results.classList.remove("hidden");

      currentPrompt = buildAiPrompt(data, lang);
      const changes = getBotChanges(data);

      const catOrder = ["access", "indexing", "crawlers", "llms", "social", "structuredData", "platform"];
      const catCards = catOrder.map((cat) => {
        const rows = (data.items || []).filter((i) => i.category === cat);
        if (!rows.length) return "";
        const listHtml = rows.map((r) =>
          '<li class="check-row">' +
            '<span><span class="badge badge-' + esc(r.level) + '">' + esc(r.level) + '</span></span>' +
            '<span class="check-label">' + esc(r.label) + '</span>' +
            '<span class="check-detail">' + esc(r.detail) + '</span>' +
          '</li>'
        ).join("");
        return '<section class="card"><h2 class="cat-title">' + esc(c.cats[cat] || cat) + '</h2><ul class="check-list">' + listHtml + '</ul></section>';
      }).join("");

      const botHtml = (data.crawlerMatrix || []).map((b) => {
        const desired = Object.prototype.hasOwnProperty.call(botOverrides, b.agent) ? botOverrides[b.agent] : b.allowed;
        const isChanged = desired !== b.allowed;
        return '<div class="bot-pill' + (isChanged ? ' changed' : '') + '" data-bot-card="' + esc(b.agent) + '">' +
          '<div class="bot-name">' +
            '<span class="bot-agent">' + esc(b.agent) + '</span>' +
            '<label class="bot-switch" title="' + esc(b.agent) + '">' +
              '<input type="checkbox" data-bot-toggle="' + esc(b.agent) + '"' + (desired ? ' checked' : '') + ' />' +
              '<span class="bot-slider"></span>' +
            '</label>' +
          '</div>' +
          '<div class="bot-meta">' +
            '<span class="bot-label">' + esc(b.label) + '</span>' +
            '<span class="bot-badges">' +
              (isChanged ? '<span class="badge badge-INFO">' + esc(c.changedTag) + '</span>' : '') +
              '<span class="badge ' + (desired ? 'badge-PASS' : 'badge-WARN') + '">' + esc(desired ? c.allowed : c.blocked) + '</span>' +
            '</span>' +
          '</div>' +
        '</div>';
      }).join("");

      results.innerHTML =
        '<div class="summary-grid">' +
          '<div class="stat-card"><div class="stat-label">' + esc(c.scoreLabel) + '</div><div class="stat-value">' + esc(data.score) + '<span style="font-size:16px;font-weight:600;color:var(--muted)"> / 100</span></div>' +
            '<div class="badges">' +
              '<span class="badge badge-PASS">PASS ' + esc(data.counts.PASS) + '</span>' +
              '<span class="badge badge-WARN">WARN ' + esc(data.counts.WARN) + '</span>' +
              '<span class="badge badge-FAIL">FAIL ' + esc(data.counts.FAIL) + '</span>' +
              '<span class="badge badge-INFO">INFO ' + esc(data.counts.INFO) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="stat-card" style="grid-column: span 2"><div class="stat-label">' + esc(c.targetLabel) + ' · HTTP ' + esc(data.status) + '</div>' +
            '<div style="font-size:16px;font-weight:700;word-break:break-all">' + esc(data.finalUrl) + '</div>' +
            '<div style="font-size:13px;color:var(--muted);margin-top:4px">' + esc(data.preview?.title || "") + '</div>' +
            '<div class="actions">' +
              '<button type="button" class="btn-outline" id="copy-link-btn">' + esc(c.copyLink) + '</button>' +
              '<button type="button" class="btn-outline" id="download-json-btn">' + esc(c.downloadJson) + '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<section class="card prompt-card">' +
          '<h2 class="cat-title"><span>' + esc(c.promptTitle) + '</span><button type="button" class="btn-primary" id="copy-prompt-btn">' + esc(c.copyPrompt) + '</button></h2>' +
          '<p style="margin:0;font-size:13px;color:var(--muted)">' + esc(c.promptSub) + '</p>' +
          '<pre class="prompt-box" id="ai-prompt-text">' + esc(currentPrompt) + '</pre>' +
        '</section>' +
        '<section class="card">' +
          '<h2 class="cat-title"><span>' + esc(c.botsTitle) + '</span>' +
            '<span class="bot-header-actions">' +
              (changes.count > 0 ? '<span class="badge badge-INFO">' + esc(changes.count) + ' ' + esc(c.changedTag) + '</span><button type="button" class="btn-outline" id="reset-bots-btn" style="padding:4px 10px;font-size:12px">' + esc(c.resetBots) + '</button>' : '') +
            '</span>' +
          '</h2>' +
          '<p class="bot-hint">' + esc(c.botsHint) + '</p>' +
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

      document.getElementById("copy-prompt-btn").addEventListener("click", async (e) => {
        await navigator.clipboard.writeText(currentPrompt).catch(() => {});
        e.target.textContent = c.promptCopied;
        setTimeout(() => { e.target.textContent = c.copyPrompt; }, 1600);
      });

      document.getElementById("copy-link-btn").addEventListener("click", async (e) => {
        const shareUrl = location.origin + "/?url=" + encodeURIComponent(data.finalUrl) + "&lang=" + lang;
        await navigator.clipboard.writeText(shareUrl).catch(() => {});
        e.target.textContent = c.copied;
        setTimeout(() => { e.target.textContent = c.copyLink; }, 1600);
      });

      document.getElementById("download-json-btn").addEventListener("click", () => {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "search-visibility-" + (data.host || "report") + ".json";
        a.click();
      });
    }

    async function runAudit(url) {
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
        const res = await fetch("/api/audit?url=" + encodeURIComponent(url) + "&lang=" + lang);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Audit failed");
        if (!lastReport || lastReport.finalUrl !== data.finalUrl) botOverrides = {};
        lastReport = data;
        history.replaceState(null, "", "/?url=" + encodeURIComponent(url) + "&lang=" + lang);
        renderReport(data);
      } catch (err) {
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
      if (val) runAudit(val);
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
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = url.origin;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    }

    if (url.pathname === "/robots.txt") {
      return new Response(
        `User-agent: *\nAllow: /\nDisallow: /api/\n\nUser-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /\n\nUser-agent: Claude-SearchBot\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`,
        { headers: { "Content-Type": "text/plain; charset=utf-8" } }
      );
    }

    if (url.pathname === "/sitemap.xml") {
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/</loc></url></urlset>\n`,
        { headers: { "Content-Type": "application/xml; charset=utf-8" } }
      );
    }

    if (url.pathname === "/llms.txt") {
      return new Response(
        `# Search Visibility Checklist\n> Free live SEO & AI visibility checklist powered by shaul1991/search-visibility.\n\n## Links\n- [Live Checklist](${origin}/): Audit any public URL for SEO, AI crawlers, llms.txt, social previews, and JSON-LD.\n- [Open Source CLI & MCP](https://github.com/shaul1991/search-visibility): Zero-dependency Node 18+ CLI, BFS crawler, and local MCP server.\n`,
        { headers: { "Content-Type": "text/markdown; charset=utf-8" } }
      );
    }

    if (url.pathname === "/api/audit") {
      const target = url.searchParams.get("url");
      const lang = url.searchParams.get("lang") === "ko" ? "ko" : "en";
      if (!target) {
        return jsonResponse({ error: lang === "en" ? "Missing ?url= parameter" : "url 파라미터가 필요합니다." }, 400);
      }

      let normalized;
      try {
        normalized = validatePublicUrl(target).href;
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : "Invalid URL" }, 400);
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
      const cacheKey = new Request(`${origin}/api/audit?url=${encodeURIComponent(normalized)}&lang=${lang}`);
      if (cache) {
        const cached = await cache.match(cacheKey);
        if (cached) return cached;
      }

      try {
        const report = await runWebAudit(normalized, { lang });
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
      return Response.redirect("https://raw.githubusercontent.com/shaul1991/search-visibility/main/docs/assets/logo.png", 302);
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(renderHtml(origin), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "strict-origin-when-cross-origin",
        },
      });
    }

    return new Response("Not Found", { status: 404 });
  },
};

# Channel parity: CLI, MCP, web and Chrome extension

The project rule is in [AGENTS.md](../AGENTS.md): a feature is done when every channel reflects it. This page records what each channel covers, the limits that cannot be removed, and the gaps that are still open. Update it in the same PR that changes any of them.

## Coverage

| Capability | CLI | MCP | Web checklist and API | Chrome extension |
| --- | --- | --- | --- | --- |
| robots.txt states, crawler list and severity, 500 KiB limit | Yes | `audit_url`, `audit_site` | Yes | Yes (current tab and selected URL) |
| Indexing blocks, intended exclusion, per-block JSON-LD | Yes | `audit_url`, `audit_site` | Yes | Yes |
| Contextual help for checks and report metrics | Finding `checkId` resolves to localized `checkHelp` in JSON. HTML reports have expandable help | Structured audit findings and report JSON use the same lookup | Expandable help in the checklist and report viewer. API JSON includes the lookup | Expandable help in the current-tab and selected-URL popup and report viewer |
| Rule-, score- and severity-based CI gate | `--fail-on` accepts rule IDs or severity. `--min-score` and config `failOn` / `minScore` are supported. Exit codes, JSON, HTML, Markdown, SARIF and GitHub annotations. `--init-ci` creates a local workflow template | `audit_url` and `audit_site` accept the policy. `build_report` uses the same config | Select a policy in the checklist or pass it in the audit API query | Select a policy for the current-tab or selected-URL audit |
| hreflang | HTML, `Link` header, sitemaps, cross-page | `audit_site` (same as CLI); `audit_url` reads one page | One response: HTML head and `Link` header | Current tab: DOM; selected URL: same as web |
| Search Console, Google AI, Bing AI, Naver, URL Inspection, AI answers, AI referrals | Config file | `build_report` | Import page (`/import/`) | Import page |
| View a saved report, including crawl topology, readiness and merged signals | `render report.json --output report.html` or `--html` | `render_report` | Drop or select one `report.json` on the import page | Same import page |
| Compare 2–10 saved reports | `compare` or `--compare`, with optional `--output` or `--html` | `compare_reports` and `compare_report_history` | Import page | Import page |
| Draft GEO assets | `--generate` from a URL or local HTML/Markdown. May save a report with `--out` | `generate_geo_assets` returns drafts. `generate_geo_patches` writes project-local review files | Checklist and public audit API for URL drafts. Import page for local sources and saved reports | Current-tab and selected-URL drafts. Same local import tools |
| Collect AI API answers | `--probe` using provider keys in the local process | `probe_ai_answers` using provider keys in the local process | Import the resulting `observations.config.json` and analyze it locally | Same import page |
| Analyze crawler logs | `--parse-logs` on files or a glob. May save a report with `--out` | `analyze_crawler_logs` accepts inline data. `parse_bot_logs` streams a project file | Analyze local files on the import page | Same import page |
| Merge external signals and compare static and rendered captures | `--merge-signals` | `merge_external_signals` accepts project paths or inline evidence | Merge local inputs, or open a previously merged report on the import page | Same import page |
| Help configure external tools | Local CLI guide and project workflow template | `check_ecosystem`, `visibility://reports/latest`, `visibility://guides/mcp-ecosystem` and four workflow prompts | Local workflow instructions and report import | Local workflow instructions and report import |
| Copied verification command with a quoted URL | — | — | AI fix prompt | AI fix prompt |
| Internal link crawl collection (`--crawl`) | Yes | `audit_site` with `crawl` | View a saved crawl on the import page | Same import page |
| Webhook notifications | Yes | No (CLI only by design) | No | No |
| Social preview metadata & visual cards | `preview` field in JSON | `audit_url`, `audit_site` (`preview` field) | `preview` field & 5-platform visual card simulator | `preview` field & 5-platform visual card simulator |
| Framework detection & tailored AI fix prompts | `framework` field in JSON | `audit_url`, `audit_site` (`framework` field) | `framework` badge & framework-aware AI fix prompt | `framework` badge & framework-aware AI fix prompt |
| Quick Markdown/HTML export & local snapshot diff | `render --output`/`--html` & `compare` | `render_report` & `compare_reports` | 1-click Markdown copy, standalone HTML export & localStorage snapshot diff | 1-click Markdown copy, standalone HTML export & local snapshot diff |
| Local / pinned domain toolbar badge | No (browser toolbar only) | No | No | Yes (automatic for `localhost`/local URLs; opt-in pin for public hosts) |
| Bot View (SSR vs rendered DOM gap) | Static vs rendered capture via `--merge-signals` | `merge_external_signals` | Raw SSR HTML & HTTP headers via `/api/audit` | 1-click live SSR vs DOM comparison in popup (calls `/api/audit` for public URLs) + AI fix prompt |
| AI Citation Clipper (`observations.json`) | Analyzes exported `observations.json` | `build_report` / `compare_report_history` | Import exported clips on `/import/` | 1-click local clip on ChatGPT, Perplexity, Gemini, Claude, Copilot, Google AI, Naver AI tabs |
| Live SVG status badge (`/api/badge.svg`) | — | — | `GET /api/badge.svg?url=...` + 1-click Badge Markdown copy | 1-click Badge Markdown copy for public URLs |
| Scheduled monitoring & trend dashboard (`--init-monitor`) | `--init-monitor` writes `.github/workflows/search-visibility-monitor.yml` (cron, history, trend dashboard, alerts, optional BYOK probe) | Uses the same workflow & CLI | 1-click Monitor YAML copy | 1-click Monitor YAML copy |
| White-label PDF/HTML reports & multi-site portfolio | `--brand-name`, `--brand-logo`, `--accent-color` + `@media print` A4 PDF layout | `render_report` preserves `branding` | White-label & A4 print-optimized standalone HTML export | White-label & A4 print-optimized standalone HTML export |
| AI Prompt Playlist (zero-API tracking) | Analyzes clipped `observations.json` | `build_report` / `compare_report_history` | Import clips on `/import/` | Local prompt playlist with 1-click engine launch links (Perplexity, ChatGPT, Google AI, Naver) |

All four channels use the same Kimi crawler rules. A block for `Kimi-SearchBot` or `Kimi-User` produces a WARN. A block for the training crawler `KimiBot` is informational. DeepSeek access cannot be assessed from robots.txt because its search documentation does not identify a crawler or describe its robots.txt handling. [Crawler judgement rules](page-signals.en.md)

All four channels audit the proposed Markdown index `/llms.txt` and the optional documentation bundle `/llms-full.txt`. The documented bundle filename includes the `s`. Direct HTTP 404 and 410 responses are INFO. HTTP 200 serving HTML is FAIL because the URL returned a different representation. A 403 leaves file existence unverified. The web and Chrome AI fix prompts advise checking access if either file's existence is unverified. They suggest creating an optional index only when both files are confirmed absent. Google Search ignores these files, including in its AI features. [Index proposal](https://llmstxt.org/) · [Bundle convention](https://www.mintlify.com/docs/ai/llmstxt#llms-full-txt) · [Google Search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#mythbusting)

An HTTP error on the final page or a recognized access challenge leaves page content checks, the overall score and CI rules unverified. Audits keep observed page HTTP status and independently collected robots.txt and `llms.txt` evidence. The web and Chrome AI fix prompts ask users to investigate page access first. An explicit severity policy can still fail on an observed HTTP access error. The current-tab audit can use recognized DOM signals to identify a challenge. The page's HTTP status, redirects and response headers remain unobserved in that mode.

All four channels evaluate the same CI rules and report selected results in `ciGate` with rule IDs, a gate status, and per-target check results. `noindex` checks confirmed indexing exclusion directives on pages intended for indexing. `missing-canonical` checks whether a declaration is absent from both the HTML head and the HTTP `Link` header. `blocked-ai-bots` checks known AI search crawler rules on the final URL. The web and extension import pages mark a configured policy unverified when they cannot audit the target pages. Run the CLI or MCP to verify those targets.

The optional CI score summarizes the three shared rules. The score is unverified when required evidence is missing. Report history draws a line between measurements only for compatible audit conditions and scoring rules. For CLI and MCP crawls, the selected rules and CI score include the HTML pages inspected during the crawl, counted once per final URL. The web and extension viewers display the results saved in that report. The discovery tree shows the first internal link that led to each attempted URL.

Provider keys stay in the CLI or MCP environment. Web and extension import use recorded API observations. A client can cancel a live MCP probe to stop further provider requests and retries. Log analysis groups User-Agent claims, includes the latest observed time and distinct path coverage, and flags 401, 403 and 500 responses on paths allowed by a supplied robots.txt snapshot. It records 404 responses from the logs. The snapshot comparison does not establish the cause of an HTTP response.

Page-level external signals attach to matched audited URLs. The import page, CLI and MCP use the same merge rules. A rendered capture without static evidence leaves the comparison unverified. Playwright, analytics providers and GitHub run through host-configured external tools. [MCP ecosystem recipes](mcp-ecosystem.en.md)

## Platform limits

| Channel | Limit | How the channel says so |
| --- | --- | --- |
| Web and selected-URL audits | Only public HTTP(S) URLs (SSRF protection). Audit `localhost` with the extension's current tab or the CLI | Input error |
| Extension current tab | Reads the DOM only: HTTP status, redirects and response headers (`X-Robots-Tag`, `Link`) are not observed | Shown as unobserved |
| Extension current tab | When the DOM has no canonical or no indexing exclusion, response headers may still supply one | The affected CI rule shows unverified |
| Web and selected-URL audits | The Fetch API joins repeated headers, so the target of an `X-Robots-Tag` directive can be unknown | "Scope unverified" |
| Web and selected-URL audits | Only the first 2 MiB of HTML is read | Truncation warning; absence-based items are unverified |
| Extension current tab | A robots.txt that redirects to another origin without CORS cannot be read | Crawler access unverified |
| Import page (web and extension) | Pages in `targets` and `sitemap` cannot be fetched from the browser, so page findings and current-URL comparisons are not produced | Notice on the page and in the report |
| Import page (web and extension) | Browsers expose file names without folders, so config references are matched by file name | Missing or ambiguous file message |
| Import page (web and extension) | Collection that requires provider API secrets runs in a local CLI or MCP process | Import the resulting observations config to view and compare the evidence |
| MCP project file tools | File paths and real symlink destinations must be inside the server's project directory | Input error or inline data option where supported |

## Open gaps (not platform limits)

These differences existed before the parity rule and are still open. Close them rather than adding to them.

- `llms.txt` checks on the web and extension are shallower than the CLI (media type, size, heading position, links).
- Sharing-meta rules and severities differ (`og:type`, `twitter:card` values, `og:image` fetch and HTTPS checks).
- Several CLI page checks (language, client-rendered body, link problems, meta refresh, repeated titles) are absent on the web and extension; title length, favicon and manifest checks exist only there.
- The web matches favicon and manifest tags on raw HTML, and that pattern is slow on pages with many unclosed `<link ` strings.
- A canonical that points to another URL is a plain pass on the web and extension.
- HTTPS and redirect findings differ between the CLI and web.
- The web and extension do not fetch sitemaps; a declared but broken sitemap passes there.
- The extension current-tab score covers fewer items than the web score.
- The web checklist download is its own JSON format, not a `report.json`; the import page explains this.
- Findings are English or Korean on the web and extension for Japanese, Spanish and Chinese; some errors and the extension context menu are English only.
- The extension does not explain why a selected `localhost` URL or a failed selected-URL audit shows the current tab.
- The AI fix prompt exists only on the web and extension.
- The public audit API and current-tab audit collect one page. Saved crawl topology and readiness are available in all report viewers.
- Webhook summaries do not include AI answer observations (`report.ai.total` is never set) or page collection errors.

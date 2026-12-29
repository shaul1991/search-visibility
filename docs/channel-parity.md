# Channel parity: CLI, MCP, web and Chrome extension

The project rule is in [AGENTS.md](../AGENTS.md): a feature is done when every channel reflects it. This page records what each channel covers, the limits that cannot be removed, and the gaps that are still open. Update it in the same PR that changes any of them.

## Optimization lab

| Entry | Page review | Combined evidence |
| --- | --- | --- |
| CLI | Audit JSON `actions`, report `site.priorities`, Markdown and HTML | `search-visibility lab input.json` or append `--html` |
| MCP | `audit_url`, `audit_site`, `build_report` | `visibility_lab` with the same object in `input` |
| Web | Checklist and Worker audit. Request drafts to include `contentReview` | Open Import → Optimization lab. Processing stays local |
| Extension | Selected URL uses the Worker. Current tab uses DOM-only evidence, with live highlighting for missing alt and skipped headings | The same import panel and downloadable JSON |

### Input contract

From a checkout, run `node skills/seo-orchestrator/scripts/visibility.mjs lab examples/demo/lab.json --html > lab.html`. Start with [the runnable example](../examples/demo/lab.json). Inputs are inline values. The lab never follows a link or opens a path in the JSON.

- `pages` and `competitorPages` accept up to 30 entries combined. Each entry takes `url`, `html` (up to 2,097,152 characters), optional `robotsHeaders`, `bodyComplete` and `type`. Choose `product`, `article`, `docs`, `local`, `software`, `company`, `repository` or `page`. Auto selection uses product, article and docs signals, otherwise page. Missing profile fields are editorial checks. A field suggestion is not a search engine requirement.
- `questions` accepts up to 50 strings. The existing extractor samples up to 6,000 characters. Review the source before using a draft. The four content checks cover one H1, contiguous heading levels, an extractable summary and no repeated substantial sentence. GEO checks cover external links, dates, identity and structured types. FAQ counts exact questions with an extracted answer. Social checks cover Open Graph title, description and image plus Twitter card. No denominator or incomplete body gives null. These ratios are separate from the existing CI score.
- `brand`, `domains`, `competitors` and `observations` use the existing AI observation format. Match a competitor page URL to a cited source to compare frequent terms and questions. Group gaps by question, engine, locale, model, region and mode. Repeat candidates include only runs with a gap. Older reports may omit collection conditions. Verify those before repeating a probe. No causal claim is made.
- `facts` maps a label to accepted strings. Alternatively provide `officialFacts` entries with `label`, `value`, `source`, effective `from` and optional inclusive `until`, `region`, `locale`. Dates use YYYY-MM-DD. Only explicit label/value lines in provided answers are checked. The source is a reference supplied by the operator. `reviewBefore` selects older page dates for manual review.
- `searchConsole` accepts CSV text. Opportunities use the imported table's weighted CTR. `queryPages` needs paired query and URL rows. `conversions` accepts engine, landing, sessions and convertedSessions per row. `reports` summarizes up to ten site reports.
- `before` and `after` take saved reports. For a control comparison pass `change` with target and control page labels, date and hypothesis. Matched Search Console windows and an intervening date are required. Contrast subtracts the control change from the target change. Unreadable or absent pages do not count as fixes. A deployment preview compares two supplied snapshots with the same ruleset. It does not run a build.
- The existing weekly monitor and optional probes supply snapshots. Use the lab AI instructions in a model of your choice after reviewing their contents. No automatic model submission occurs.

### Applying changes

All channels produce review material. A browser cannot write to a Git checkout. Use the local CLI from a trusted checkout with Git and GitHub CLI to preview one tracked static HTML file. Review the repository, base branch, diff and approval value. The optional approved command creates a draft PR on GitHub, never merges it. It requires the remote base to match local HEAD. A failed PR request can leave the pushed branch. Reparse checks cover title and description only. Run your project's tests separately. Framework snippets require integration, including a page ID for WordPress. They are never applied automatically.

## Web operations

[Optional usage metrics](web-usage.md) measure interactions with the hosted checklist only. Audit inputs, verdicts, reports, AI prompts, local imports, CLI, MCP and the extension are unchanged. Local tools send no usage events.

## Coverage

| Capability | CLI | MCP | Web checklist and API | Chrome extension |
| --- | --- | --- | --- | --- |
| robots.txt states, crawler list and severity, 500 KiB limit | Yes | `audit_url`, `audit_site` | Yes | Yes (current tab and selected URL) |
| Indexing blocks, intended exclusion, per-block JSON-LD | Yes | `audit_url`, `audit_site` | Yes | Yes |
| Image counts, missing alt and image-only content | `images` field and findings | `audit_url`, `audit_site` (`images` field) | `images` field, checklist and AI fix prompt in five languages | Current tab: rendered DOM (first 2 MiB of the body); selected URL: same as web. Five languages |
| Contextual help for checks and report metrics | Finding `checkId` resolves to localized `checkHelp` in JSON. HTML reports have expandable help | Structured audit findings and report JSON use the same lookup | Expandable help in the checklist and report viewer. API JSON includes the lookup | Expandable help in the current-tab and selected-URL popup and report viewer |
| Rule-, score- and severity-based CI gate | `--fail-on` accepts rule IDs or severity. `--min-score` and config `failOn` / `minScore` are supported. Exit codes, JSON, HTML, Markdown, SARIF and GitHub annotations. `--init-ci` creates a local workflow template | `audit_url` and `audit_site` accept the policy. `build_report` uses the same config | Select a policy in the checklist or pass it in the audit API query | Select a policy for the current-tab or selected-URL audit |
| hreflang | HTML, `Link` header, sitemaps, cross-page | `audit_site` (same as CLI); `audit_url` reads one page | One response: HTML head and `Link` header | Current tab: DOM; selected URL: same as web |
| Titles and descriptions shared by several pages | Runs with several `targets` or a sitemap: WARN on each indexable page, listing the others | `audit_site` and `build_report` (same as CLI); `audit_url` reads one page | One page only; the result says other pages were not compared. Saved reports show CLI and MCP findings on the import page | One page only; the popup says other pages were not compared. Same import page |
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
| Webhook notifications, including new and resolved issues since a baseline report (`--notify-baseline`) | Yes | No (CLI only by design) | No | No |
| Social preview metadata & visual cards | `preview` field in JSON | `audit_url`, `audit_site` (`preview` field) | `preview` field & 5-platform visual card simulator | `preview` field & 5-platform visual card simulator |
| Framework detection & tailored AI fix prompts | `framework` field in JSON | `audit_url`, `audit_site` (`framework` field) | `framework` badge & framework-aware AI fix prompt | `framework` badge & framework-aware AI fix prompt |
| Quick Markdown/HTML export & local snapshot diff | `render --output`/`--html` & `compare` | `render_report` & `compare_reports` | 1-click Markdown copy, A4 print-ready standalone HTML export (no branding options) & localStorage snapshot diff | 1-click Markdown copy, A4 print-ready standalone HTML export (no branding options) & local snapshot diff |
| Local / pinned domain toolbar badge | No (browser toolbar only) | No | No | Yes (automatic for `localhost`/local URLs; opt-in pin for public hosts) |
| Bot View (SSR vs rendered DOM gap) | Static vs rendered capture via `--merge-signals` | `merge_external_signals` | Raw SSR HTML & HTTP headers via `/api/audit` | 1-click live SSR vs DOM comparison in popup (calls `/api/audit` for public URLs) + AI fix prompt |
| AI Citation Clipper (`observations.config.json`) | Runs the exported `observations.config.json` as a config; the file needs a brand | `build_report` with the exported config | Open the export on `/import/`, which asks for a brand and domains when the file has none | Clips only when an AI answer area is detected (ChatGPT Search, Perplexity, Gemini, Claude, Microsoft Copilot, Google AI Mode, Google AI Overviews, Naver AI Briefing), keeps links inside that area as citations and exports `observations.config.json` with the brand and domains entered in the popup |
| Live SVG status badge (`/api/badge.svg`) | — | — | `GET https://search-visibility-web.shaul1991.workers.dev/api/badge.svg?url=...` (Worker host only; `search-visibility.js.org` has no `/api/`) + 1-click Badge Markdown copy without credentials, query or fragment | 1-click Badge Markdown copy for public URLs (same Worker API) |
| Scheduled monitoring & trend dashboard (`--init-monitor`) | `--init-monitor [--url] [--lang en\|ko]` writes `.github/workflows/search-visibility-monitor.yml`: weekly cron, every `npx` pinned to the release, read-only `audit` job and `contents: write` `commit` job, history, trend dashboard, optional alerts and optional BYOK probe when `prompts.json` exists | No tool (the workflow runs the CLI) | 1-click Monitor YAML copy with the audited URL as the default (en or ko reports) | 1-click Monitor YAML copy with the audited URL as the default (en or ko reports) |
| White-label HTML reports (A4 PDF via browser print) | `--brand-name`, `--brand-logo`, `--accent-color` on an audit, `render` and a saved report's `--output`; invalid values warn and are ignored; `compare` and `--compare` reject them (exit 2) | `render_report` keeps the `branding` stored in `report.json` | No branding input. The import page shows branding stored in a CLI `report.json` and loads a remote logo after the user chooses to | Same import page as the web |
| Multi-site portfolio table | No | No | Import page, when comparing two or more valid reports | Same import page |
| AI Prompt Playlist (zero-API tracking) | Runs the clipper's `observations.config.json` | `build_report` with the exported config | Open clips on `/import/` | Local playlist of up to 30 prompts with 1-click launch links for Perplexity, ChatGPT, Google and Naver |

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
| Web, selected-URL and current-tab audits | One audit reads one page, so titles and descriptions cannot be compared across pages | Note in the audit result |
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
- The web and extension do not fetch sitemaps; a declared but broken sitemap, or one the CLI and MCP skip for its origin, passes there.
- The extension current-tab score covers fewer items than the web score.
- The web checklist download is its own JSON format, not a `report.json`; the import page explains this.
- Findings are English or Korean on the web and extension for Japanese, Spanish and Chinese; some errors and the extension context menu are English only.
- The extension does not explain why a selected `localhost` URL or a failed selected-URL audit shows the current tab.
- The AI fix prompt exists only on the web and extension.
- The public audit API and current-tab audit collect one page. Saved crawl topology and readiness are available in all report viewers.
- An internal link crawl (`--crawl`, `audit_site` with `crawl`) runs the full page checks on the start page only, so it does not compare shared titles or descriptions. Audit the pages through `targets` or a sitemap without the crawl.
- Webhook summaries do not include AI answer observations (`report.ai.total` is never set). Pages and sitemaps that could not be read are counted as FAIL.
- Only the CLI applies white-label branding. The web and extension HTML exports have no brand input, and `compare` / `--compare` reject branding options, so comparison and trend reports are never branded.
- The multi-site portfolio table exists only on the web and extension import pages. CLI and MCP comparisons and downloaded files do not include it.
- Monitoring reports are en or ko only. A Monitor YAML copied from the Japanese, Spanish or Chinese web or extension screen writes English reports.
- The Chrome Web Store listing is updated only after store review and can lag behind the GitHub Release ZIP, which carries the current extension.

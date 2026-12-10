# <img src="docs/assets/logo.png" alt="Search Visibility logo" width="36" align="center" /> Search Visibility

**English** · [한국어](README.ko.md) · [日本語](README.ja.md) · [Español](README.es.md) · [简体中文](README.zh.md) · **[Try the Free Live Web Checklist ↗](https://search-visibility.js.org/?lang=en)**

Search Visibility is an open-source CLI and MCP server for AI search visibility audits (GEO, AEO) and technical SEO. Check robots.txt rules for AI crawlers, audit optional `llms.txt` files, indexing directives and JSON-LD, and review Google Search Console data alongside citations from AI answers you record.

> **Try in 10 seconds with zero install**: Visit [https://search-visibility.js.org/?lang=en](https://search-visibility.js.org/?lang=en) to audit any public URL, toggle Search/AI/Social crawlers On/Off to customize `robots.txt`, and copy a tailored **AI fix prompt** for Claude Code, Cursor, or Codex.

![Search Visibility HTML report preview](docs/assets/report-en.png)

## Quickstart

Requires Node.js 18 or later. `npx` runs the CLI from npm. Replace the example URL with the page you want to audit.

```sh
npx search-visibility https://example.org/ --lang en
```

To give Claude Code access to the same audit tools, register the local MCP server.

```sh
claude mcp add search-visibility -- npx -y search-visibility mcp --lang en
```

[Codex and Cursor setup](#use-the-local-mcp-server)

Open `index.html` from the printed output directory and review the highest-priority FAIL and WARN findings. For repeatable runs, create a starter in a fresh working directory and edit `targets`.

```sh
npx search-visibility init --lang en
```

```sh
npx search-visibility ./visibility.config.json --out before --lang en
```

Deploy your changes, repeat the measurement under the same conditions, and compare the results. Use new directories for `--out`.

```sh
npx search-visibility ./visibility.config.json --out after --lang en
npx search-visibility compare before/report.json after/report.json --out comparison --lang en
```

For a single-page technical audit in JSON, run the following command. Use `--expect-indexable` on pages intended for indexing. A FAIL produces exit code 1.

```sh
npx --package=search-visibility seo-check https://example.org/ --expect-indexable --json --lang en
```

To see the output without auditing your site, download and open the [sample HTML report with synthetic data](https://github.com/shaul1991/search-visibility/releases/download/v0.5.0/search-visibility-demo.html).

## Analyze AI referrals

Add **Session source / medium** as a secondary dimension to the GA4 Landing page report and export it as CSV. Include **Sessions**, **Views**, or both. A landing page column adds the per-engine landing page breakdown. [GA4 landing page report](https://support.google.com/analytics/answer/12931766?hl=en)

```bash
search-visibility site.config.json --ai-referrals ./ga4.csv --lang en
search-visibility https://example.org/ --ai-referrals ./access.log --lang en
search-visibility --ai-referrals ./examples/ai-referrals/ga4.csv --lang en
```

- Use `"aiReferrals": "./ga4.csv"` in a config to resolve the path relative to that file. The CLI option overrides it and resolves paths from the working directory.
- The parser accepts UTF-8 BOM, comma or semicolon delimiters, and Korean, English, or Japanese headers. It groups both ChatGPT hosts and counts Perplexity, Gemini, Claude, Copilot, You.com, and Phind separately.
- For access CSV, supply `Referrer,Path`. Optional `Method,Status` columns filter for `GET` and 2xx respectively. Apache/Nginx Combined Log counts successful GETs. Raw referral request counts can include bots and resource requests. Supply CSV metrics for measured sessions and views.
- HTML shows referrals alongside the owned-source citation rate for matching engine names. Align the measurement windows before comparing them. The data cannot attribute individual visits to specific answers. Reports retain landing paths and query strings.

## Features

| Feature | What you can check |
| --- | --- |
| Technical audit | HTTP redirects, robots.txt, indexing directives, canonicals, sitemaps, hreflang, sharing tags, and JSON-LD |
| `llms.txt` diagnostics | Checks the optional Markdown index `/llms.txt` and the optional full-documentation bundle `/llms-full.txt` (with the `s`). A direct HTTP 404 or 410 is INFO, HTTP 200 serving HTML is FAIL, and HTTP 403 leaves file existence unverified. Google Search ignores these files, including in its AI features. [Index proposal](https://llmstxt.org/) · [Bundle convention](https://www.mintlify.com/docs/ai/llmstxt#llms-full-txt) · [Google Search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#mythbusting) |
| Internal link crawl (`--crawl`) | Same-origin BFS crawl for broken links (4xx/5xx), redirect chains/loops, and sitemap orphan pages |
| CI gate (`--fail-on`) | Require selected indexing, canonical, and AI search crawler checks to pass before deployment (`--init-ci` for PR gates, `--init-monitor` for scheduled weekly history, trend dashboard, alerts & optional BYOK probes) |
| AI & regional search crawlers | Rules for global/regional search (`Googlebot`, `Bingbot`, `Yeti`, `Daum`, `Baiduspider`, `360Spider`, `YisouSpider`, `YandexBot`, `Qwantbot`), AI search (`OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `Kimi-SearchBot`), user requests (`Kimi-User`), and training (`GPTBot`, `KimiBot`) plus `google`/`naver`/`msvalidate.01`/`baidu`/`yandex` verification tags |
| Social & messenger previews | Crawler access & card checks for Telegram, Discord (`theme-color`), Threads/Meta, X, Slack, LinkedIn, Kakao (HTTPS `og:image`), LINE (`Linespider`), Hatena (`HatenaBookmark`), WhatsApp, and Bluesky (`Bluesky Cardyb`) |
| Google Search & AI referrals | Search Console CSV (clicks, impressions, CTR) + GA4/access-log AI referral traffic |
| AI observations & competitors | Brand mentions, owned citations, competitor Share of Voice (SoV), Citation Gaps, and Wilson 95% intervals |
| Webhook alerts & local MCP | Zero-dependency Discord/Telegram/Slack webhook alerts (`--notify-*`), before/after `compare`, and stdio MCP server (`mcp`) |
| Chrome Extension (MV3) | 1-click audit for the active tab (including `localhost`) or any dragged/selected URL & right-click link in [`extension/`](extension/) with visual social card previews (X, LinkedIn, Slack, Discord, KakaoTalk), white-label Markdown/HTML/PDF export & snapshot diff, live Bot View (SSR vs DOM) comparison, AI Citation Clipper & Prompt Playlist (`observations.json` export without API keys), Monitor YAML (`--init-monitor`) & live SVG badge copy, local/pinned domain badge alerts, crawler On/Off toggles, and framework-aware AI fix prompts |
| Import reports in the browser and MCP | Create reports from measured data with `build_report` or in the browser. Open one saved report or compare up to ten on the [web import page](https://search-visibility.js.org/import/) and in the extension. Browser files stay local |

### Send audit alerts to Discord, Telegram, or Slack

```sh
search-visibility https://example.org/ --crawl --notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn --lang en
search-visibility https://example.org/ --crawl --notify-telegram "$TG_BOT_TOKEN:$TG_CHAT_ID" --notify-on fail --lang en
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-on always --lang en
```

## Run a rule-based CI gate

Start your preview server, then run the audit before deploying.

```sh
npx search-visibility http://127.0.0.1:4321 --ci \
  --fail-on noindex,missing-canonical,blocked-ai-bots --format markdown --lang en
```

- `noindex` checks for confirmed `noindex` or `none` directives for recognized search crawlers on pages intended for indexing. A direct URL audit assumes indexing is intended. In a config, set `expectIndexable: true` and list deliberate exceptions in `intentionallyExcluded`. An unspecified indexing intent leaves this rule unverified. Intentional exclusion skips the rule.
- `missing-canonical` checks for the absence of a canonical declaration in the HTML head and HTTP `Link` header. Both sources must be observable to confirm absence. The audit reports invalid declarations separately.
- `blocked-ai-bots` checks for robots.txt rules blocking known AI search crawlers on the final URL. Training crawlers, user-request fetchers, and grounding crawlers are outside this rule.

Set `"failOn": ["noindex", "blocked-ai-bots"]` in the audit config to reuse the policy with the CLI or MCP `build_report`. A command-line `--fail-on` list selects the policy for that run.

Choose the same rules in the web checklist or Chrome extension CI gate panel. The web audit API (`/api/audit`) accepts `failOn=noindex,blocked-ai-bots` as a query parameter. MCP `audit_url` and `audit_site` accept an optional `failOn` array. With `audit_url`, also set `expectIndexable: true` to check `noindex` on a page meant for search.

The browser import page cannot fetch configured target pages, so use the CLI or MCP to verify the policy on those targets. An unreadable robots.txt, truncated HTML, or missing response headers can leave a selected check unverified. The current-tab extension can confirm a blocking DOM directive, while absence of response-header directives requires a response audit. [Channel coverage and limits](docs/channel-parity.md)

Exit code `0` indicates completion without a selected violation, `1` indicates a violation, and `2` indicates an input, collection, or write error or an unverified gate. For the existing all-FAIL behavior, run `--ci` without a rule policy or use `--fail-on-findings`. The audit writes `report.json` and `index.html` as usual. Use `--format json` for a machine-readable summary or `--format markdown` for a GitHub Actions step summary.

Set `--min-score 80` to require at least 80/100 on the three shared CI rules. Missing evidence leaves the score unverified. Use `--format sarif` with a rule or score gate for integrations that consume SARIF.

Use `--ci --fail-on warning --ci-format github-annotations` to apply severity and score together. The deployment policy defaults to a score of 80 and failure on errors. Select `text` or `json` for other output. Run `--init-ci` to create `.github/workflows/search-visibility.yml` without replacing an existing file. Set the repository variable `SEARCH_VISIBILITY_URL` to the URL the runner should audit.

With `--crawl`, the CI rules and score include each successfully inspected HTML page once, using its final URL. When auditing a local directory, the CLI skips its own generated HTML reports on subsequent runs.

## Export reports and collect additional evidence

```bash
npx search-visibility render before/report.json --output audit.html --lang en
npx search-visibility compare before/report.json middle/report.json after/report.json --output trend.html --lang en
npx search-visibility https://example.org --generate llms.txt,json-ld --out-dir drafts --lang en
npx search-visibility --probe prompts.json --dry-run --max-requests 8 --lang en
npx search-visibility --parse-logs 'logs/*.log.gz' --format nginx --lang en
```

- **Report HTML.** Use `--output` for a single offline HTML file from an audit, saved report or comparison. Compare 2–10 reports. The web and extension import pages open one report or compare up to ten locally. New crawl reports include the internal link discovery tree and observed readiness checks for fetched pages.
- **Asset drafts.** Choose `llms.txt`, `llms-full.txt`, `json-ld`, `robots-ai` or `all`. For a local HTML directory, supply the published base URL with `--site-url`. Choose a robots policy such as `--robots-policy search=allow,training=block`. Use `--force` to replace existing output files. Review the drafts against your site before applying them.
- **AI probes.** Start with JSON such as `{"brand":"Example","domains":["example.org"],"prompts":["Which tools should I evaluate?"],"facts":{"price":"Free"}}`. The local process uses available `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` and `PERPLEXITY_API_KEY` environment variables. Dry run previews request counts and token estimates. A live run records API observations and exports `observations.config.json` for browser import. Use the API sample, citation evidence and heuristic sentiment and fact flags for review. The optional `locale` and `region` fields label the run; they do not set the API's location. See [sample prompts](examples/probe/prompts.json).
- **Crawler logs.** Analyze `nginx`, `clf`, `cloudflare-json` or `vercel` format. To compare observed 403 responses with a robots.txt snapshot, pass `--robots-file robots.txt --robots-url https://example.org/robots.txt` together. User-agent strings indicate claimed bot identities. The web and extension import pages analyze local files in the browser.

The local MCP server offers `render_report`, `compare_report_history`, `generate_geo_assets`, `probe_ai_answers` and `analyze_crawler_logs`. Probe collection uses the local process and defaults to a dry run in MCP.

Cancelling a live `probe_ai_answers` request stops the remaining prompts and retries. The provider may already have received the current request.

The `--html` shortcut writes `report.html` or `comparison.html`. Choose `--output` to name the file. A zero-argument `--generate` accepts `--format llms|jsonld|all` and defaults to `./search-visibility-patches`. Local HTML and Markdown can supply titles, descriptions and supported structured data. Confirmed crawler policy changes produce a review diff in `robots-ai-patch.txt`. Use `--out` with generation or log analysis to save a standard report for the import page.

The probe config accepts `queries` as an alternative to `prompts` and competitor names as strings. `--facts facts.json` supplies a separate facts file. Requests retried after HTTP 429 count toward `--max-requests`. If you have no API key, import manually collected observations.

```sh
npx search-visibility --compare before/report.json after/report.json --html
npx search-visibility ./dist --site-url https://example.org/ --generate --format all --robots-policy search=allow,training=block --out reports/drafts
npx search-visibility --probe --prompts prompts.json --facts facts.json --dry-run --max-requests 8
npx search-visibility --parse-logs 'logs/*.log.gz' --format nginx --out reports/logs
npx search-visibility --merge-signals before/report.json --gsc pages.csv --ga4 landing.csv --out reports/merged
```

## MCP ecosystem recipes

Run `check_ecosystem` for a project inventory and a combined configuration for Playwright, Google Analytics and GitHub. Use Search Console exports or a separately configured trusted MCP. `merge_external_signals` joins observed GSC and GA4 metrics to audited pages and compares captured browser HTML with static evidence. `generate_geo_patches` saves review drafts, and `parse_bot_logs` streams a project log file. The server exposes two resources and four workflow prompts. [MCP recipes and configuration](docs/mcp-ecosystem.en.md)

## Local workflows for common platform tasks

The CLI and local import features are open source. BYOK model calls and external hosts can incur charges. The workflows below use the evidence you collect or supply.

| Platform | Workflow | Search Visibility approach |
| --- | --- | --- |
| [Otterly.AI](https://help.otterly.ai/prompt-detail-analysis) | Track prompts and citations | Repeat a local BYOK probe or import observed answers. Compare saved samples with matching conditions. |
| [Peec AI](https://help.peec.ai/article/what-is-share-of-voice-and-how-is-it-calculated) | Compare competitor share of voice | Define tracked brands and compare mention share, citations and estimated sentiment in the sample. |
| [AthenaHQ](https://answers.athenahq.ai/athenahq-official-ai-search-visibility-platform-features) | Connect visibility and traffic evidence | Combine your GSC and GA4 exports with page audits and review the highest-priority matches. |
| [Profound](https://www.tryprofound.com/) | Move from findings to reviewable changes | Compare facts and observed answers, generate local GEO drafts and use the GitHub MCP after review. |
| [Semrush](https://www.semrush.com/kb/1626-ai-visibility-features) / [Ahrefs](https://ahrefs.com/brand-radar) | Explore competitor prompts and citation gaps | Use your own prompts, source URLs and measured exports. Coverage depends on the supplied sample. |

## How to prompt your AI agent

After installing the **Agent Skills** (`npx skills add shaul1991/search-visibility ...`) or registering the **local MCP server** (`search-visibility mcp`) in Claude Code, Codex, Cursor, or Antigravity, you can copy and adapt these prompts to run audits and fix issues end to end.

### 1. Full site audit and prioritized code fixes
```text
Audit https://example.com with search-visibility and list all FAIL and WARN findings by priority.
For any meta tags, canonicals, robots.txt, or JSON-LD issues we can fix in this repo, apply the edits and re-run the audit to confirm they pass.
```

### 2. Internal link crawl and `llms.txt` check
```text
Run `search-visibility https://example.com --crawl --max-pages 40 --lang en` and report broken internal links (4xx/5xx),
redirect chains of 2+ hops, sitemap orphan pages, and llms.txt diagnostics.
Locate the broken references in our codebase and propose fixes.
```

### 3. Competitor Share of Voice and Citation Gap analysis
```text
Analyze observations.json with our brand and competitors in visibility.config.json.
Summarize Share of Voice, Wilson 95% confidence intervals, and prompts where competitors were cited while our sources were missed (Citation Gaps),
then draft a concrete content and structured-data plan for those gaps.
```

### 4. Before-and-after comparison (`compare`) with AI referrals
```text
Run `search-visibility compare before/report.json after/report.json --lang en` and combine it with AI referral metrics from ga4.csv.
Give me a concise summary of what improved after deployment and what still needs work.
```

### 5. Add a CI gate for pull requests
```text
Add a GitHub Actions job to this repo that builds the site, serves it locally, and runs
`npx search-visibility http://127.0.0.1:4321 --crawl --fail-on-findings`
so broken links or indexing regressions fail the PR.
```

> **Tip**: Tell your agent three things up front—**target URL (or local build path)**, **target channels (Google, Naver, ChatGPT/Perplexity, etc.)**, and **whether to stop at a report or edit code directly**—to get the most actionable output.

## Measurement Toolbox

Find the affected URL and evidence in the report, then verify the public URL with the tools below. Save the results and repeat the check after deployment.

### Official search consoles, crawling, and submission

| Official tool | What to do after the audit |
| --- | --- |
| [Google Search Console](https://search.google.com/search-console/about) | Use URL Inspection to check indexing and Google's selected canonical. Set the date range and filters in Performance and export CSV. |
| [Naver Search Advisor](https://searchadvisor.naver.com/) | Check page optimization with the quick site check. Verify ownership before requesting a crawl in Webmaster Tools. |
| [Daum Search Registration](https://register.search.daum.net/index.daum) | Register a site or blog and look up its registration status. |
| [Bing Webmaster Tools](https://www.bing.com/webmasters/about) | Verify ownership, then inspect URLs and submit sitemaps. |
| [IndexNow](https://www.indexnow.org/) | Notify participating engines of added, updated, or deleted URLs. Check index status with each engine after submission. |

### Structured data, sharing previews, and performance

| Official tool | What to do after the audit |
| --- | --- |
| [Google Rich Results Test](https://search.google.com/test/rich-results) | Check which Google rich result types are eligible and identify missing or invalid required properties. |
| [Schema Markup Validator](https://validator.schema.org/) | Validate Schema.org types and properties. |
| [Meta Sharing Debugger](https://developers.facebook.com/tools/debug/) | Inspect the link preview and scrape details, then use Scrape Again after an update. |
| [Kakao Sharing Debugger](https://developers.kakao.com/tool/debugger/sharing) | Sign in to Kakao, review the sharing preview, and clear the cache after changing Open Graph tags. |
| [PageSpeed Insights](https://pagespeed.web.dev/) / [Lighthouse](https://developer.chrome.com/docs/lighthouse/overview/) | Use PSI for lab metrics and any available field data on public URLs. Use Lighthouse in Chrome DevTools for local URLs. |

### Measure citations in AI answers

1. Run `search-visibility init` as shown in Quickstart and fill in `targets`, `brand`, and `domains`. Set `ownedUrlPrefixes` to count citations to your own profiles on shared platforms.
2. Run your queries in ChatGPT Search, Perplexity, Google AI Overviews or AI Mode, Naver AI Briefing, and Gemini. Record each engine, query, locale, timestamp, answer, and source URLs in `observations` or a JSON file relative to the config. From the first run, put `mode`, `locale`, `region` (actual access region) and `run` (repetition number) on every observation; comparisons need all four.
3. To include Google Search performance, set `searchConsole` to an object with `file`, `property`, `reportType`, `searchType`, `aggregation`, `timeZone`, `filters` and `period` (`start`, `end`, `complete: true`) before the baseline ([fields](docs/search-console.en.md)). Run `search-visibility` to generate a baseline. Review the sample size, brand mention rate, and owned-source citation rate by engine.
4. After deployment, repeat the same queries under the same conditions. Export a later, non-overlapping Search Console period of equal length with matching settings. Generate a new report and run `search-visibility compare`. Changes appear only for matching conditions; read them alongside sample sizes because answer variation can have several causes.

## How results are judged

- **Contextual help.** Open the `?` beside a check or metric in the web checklist, HTML report or Chrome popup to learn what it measures, who uses it and where to verify it. In CLI and MCP JSON, a finding’s `checkId` points to its localized explanation and optional reference in `checkHelp`. Search Visibility calculates its own checklist and CI scores from the checks it observes.
- **Page access.** If the final page response returns an HTTP error or a recognized access challenge, content checks and the overall score are unverified. The audit preserves any observed page HTTP status and independently collected robots.txt and `llms.txt` evidence. The web and extension AI fix prompts ask you to check access first. CI rules are unverified for that page, and an explicit severity policy such as `--fail-on error` can still fail on an observed HTTP access error. The extension's current-tab audit can recognize challenge signals in the DOM and leaves the page's HTTP status and response headers unobserved.
- **robots.txt** rules apply to the final URL's path and query. When robots.txt cannot be read (429, 5xx, timeout, network error), crawler access is **unverified**, never "allowed": the web checklist and extension remove the toggle and the AI prompt asks for no robots.txt changes. JSON reports `"decision": "unknown"` and `"allowed": null` (the web API lists these bots in `crawlerUnverified`, apart from `crawlerMatrix`). A 404 shows the documented "no restriction rules" basis.
- **Kimi and DeepSeek.** A robots.txt block for `Kimi-SearchBot` (search) or `Kimi-User` (user requests) produces a WARN. Kimi says robots.txt may not apply directly to user requests. Blocking `KimiBot` (training) is informational. DeepSeek’s search documentation does not specify a crawler name or robots.txt behavior, so the audit cannot determine its access.
- **Indexing blocks** (`noindex`, `none` or an `unavailable_after` date that has passed, from robots meta or `X-Robots-Tag`; unparseable dates are not judged) appear above the score with the target bot, source and value. Mark intentionally excluded pages with `intentionallyExcluded`, `--expect-excluded` or the web/extension checkbox. The extension's current-tab audit shows HTTP status and headers as unobserved. Very long results are shortened to 50 blocking sources and 200 JSON-LD block details, with the omitted count shown.
- **JSON-LD** is judged per block: syntax error, no `@type`, missing required property, checked properties present, or detailed check unsupported. A pass covers only the listed properties.
- **hreflang** accepts declarations in HTML, the HTTP `Link` header or XML sitemaps, checks codes, self and return references and conflicts, and marks targets outside the sample as unverified. A missing `x-default` is optional information.
- **`compare`** labels Search Console and AI results comparable, different or unverified, and leaves `delta: null` with reasons when conditions differ or are missing. Search Console needs the property, report, search type, aggregation, time zone, filters and completed, non-overlapping periods of equal length. AI answers are paired by exact prompt, engine, `mode`, `locale`, `region` and `run`. Site FAIL/WARN changes require the same pages, intent and rule version with readable robots.txt.
- **One judgement in every channel.** The CLI, MCP, web checklist and extension check the same crawler list at the same levels (for example, blocking Googlebot is a FAIL), read the first 500 KiB of robots.txt (Google's documented limit) and quote the URL in copied verification commands. Where a channel cannot observe something, it says so ([channel parity and platform limits](docs/channel-parity.md)). Inputs that `compare` does not compare are listed in `notCompared`.

[Judgement rules](docs/page-signals.en.md) · [Search Console conditions](docs/search-console.en.md) · [AI comparison](docs/ai-comparison.en.md) · [Localized URLs](docs/localized-pages.en.md)

## Import measured data from search consoles

Each input is a local file you provide; nothing signs in to an account. Any one of them is enough to publish a report.

| Config key | Input | Shows |
| --- | --- | --- |
| `urlInspection` | Saved Google URL Inspection API responses | Current canonical (HTML and header) against Google's last observation. [Guide](docs/url-inspection.en.md) |
| `googleAiPerformance` | Generative AI performance CSV | AI impressions, kept apart from Web totals; clicks and CTR as not provided. [Guide](docs/google-ai.en.md) |
| `bingAiPerformance` | AI Performance JSON record | Total Citations and per-query Citation Share with their denominators. [Guide](docs/bing-ai.en.md) |
| `naverSearchAdvisor` | Search Advisor JSON record | Crawl errors and trends, index metrics, web search impressions and clicks, next checks. [Guide](docs/korea-search.en.md) |

```sh
git clone https://github.com/shaul1991/search-visibility && cd search-visibility
npm run visibility -- examples/url-inspection/config.json --lang en
npm run visibility -- examples/google-ai/performance.config.json --lang en
npm run visibility -- examples/bing-ai/performance.config.json --lang en
npm run visibility -- examples/korea-search/advisor-blocked.config.json --lang en
```

**Without the command line:** open the [web import page](https://search-visibility.js.org/import/) or the import page from the extension popup. Choose or drop one saved `report.json` to open it, or up to ten to compare them. A CLI `--crawl` report includes the recorded broken links, redirects and sitemap URLs not reached by the crawl. To create a report, add a config file with the files it names or choose a type for each export. Files are read in your browser and are not uploaded. Pages in `targets` and `sitemap` are not audited there, so run page audits and current-URL comparisons in the CLI or MCP. AI assistants can pass the same config and file contents to the MCP `build_report` tool.

## Platform and workflow guides

| Topic | Guide |
| --- | --- |
| CLI setup and real data | [한국어](docs/workbench.ko.md) |
| Import Search Console CSV | [한국어](docs/search-console.ko.md) · [English](docs/search-console.en.md) |
| Localized URLs, canonical, and hreflang | [한국어](docs/localized-pages.ko.md) · [English](docs/localized-pages.en.md) |
| robots.txt, indexing, and JSON-LD judgement rules | [한국어](docs/page-signals.ko.md) · [English](docs/page-signals.en.md) |
| Google URL Inspection against the current page | [한국어](docs/url-inspection.ko.md) · [English](docs/url-inspection.en.md) |
| Naver and Daum Search, plus Naver AI Briefing | [한국어](docs/korea-search.ko.md) · [English](docs/korea-search.en.md) |
| ChatGPT Search citations and referrals | [한국어](docs/chatgpt-search.ko.md) · [English](docs/chatgpt-search.en.md) |
| Perplexity observations by search mode | [한국어](docs/perplexity-search.ko.md) · [English](docs/perplexity-search.en.md) |
| Google AI Overviews and AI Mode | [한국어](docs/google-ai.ko.md) · [English](docs/google-ai.en.md) |
| Gemini web app source observations | [한국어](docs/gemini-app.ko.md) · [English](docs/gemini-app.en.md) |
| Bing and Copilot citations and console metrics | [한국어](docs/bing-ai.ko.md) · [English](docs/bing-ai.en.md) |
| AI observation conditions and before-and-after comparison | [한국어](docs/ai-comparison.ko.md) · [English](docs/ai-comparison.en.md) |
| Open-source project comparison | [한국어](docs/landscape.ko.md) · [English](docs/landscape.en.md) |

## Install individual Agent Skills

The project supports the [Agent Skills](https://agentskills.io) format. This command installs just `seo-orchestrator` for Claude Code and Codex. Replace or add names after `-s` to select other skills.

```sh
npx skills add shaul1991/search-visibility -s seo-orchestrator -a claude-code -a codex -y
node .agents/skills/seo-orchestrator/scripts/visibility.mjs https://example.org/ --lang en
```

For a manual install, copy the entire skill folder into `.agents/skills/` (Codex) or `.claude/skills/` (Claude Code). Start with `seo-orchestrator` when auditing multiple channels.

| Skill | Scope |
| --- | --- |
| [`seo-orchestrator`](skills/seo-orchestrator/SKILL.md) | Coordinates audits across channels and includes the CLI. |
| [`google-search`](skills/google-search/SKILL.md) | Crawling, JavaScript, canonical URLs, sitemaps, snippets, and Search Console. |
| [`naver-search`](skills/naver-search/SKILL.md) | Search Advisor, site verification, Yeti, sitemaps, and snippets. |
| [`daum-search`](skills/daum-search/SKILL.md) | Daum Search Registration, webmaster tools, and previews. |
| [`other-search-engines`](skills/other-search-engines/SKILL.md) | Bing, Brave Search, DuckDuckGo, and Apple search. |
| [`ai-crawlers`](skills/ai-crawlers/SKILL.md) | Crawler access and directives for AI search and training. |
| [`ai-observations`](skills/ai-observations/SKILL.md) | Brand mentions and citations to owned sites and profiles. |
| [`structured-data`](skills/structured-data/SKILL.md) | JSON-LD examples and platform support. |
| [`social-preview`](skills/social-preview/SKILL.md) | Open Graph, X cards, KakaoTalk, and Meta previews. |
| [`indexnow`](skills/indexnow/SKILL.md) | Changed-URL notifications for participating engines. |
| [`scaled-pages`](skills/scaled-pages/SKILL.md) | Indexing and canonical rules for large sets of generated pages. |
| [`browser-compat`](skills/browser-compat/SKILL.md) | Brave Shields, favicons, manifests, and analytics behavior. |

You can also install the complete set as a Claude Code plugin.

```text
/plugin marketplace add shaul1991/search-visibility
/plugin install seo-skills@seo-skills
```

## FAQ

**Does a crawlable page automatically get indexed?**

The audit interprets responses and crawler directives at the time of the check. Use each engine's console for its index status and selected canonical. Submissions and valid markup can help discovery or eligibility, while actual appearance depends on the platform.

**Does the CLI collect AI answers or search performance automatically?**

The CLI summarizes performance exports and answer observations you provide. The CLI itself needs no external dependencies or API keys. Official console features that require ownership use your account on that service.

**How many pages does it check, and how do I switch languages?**

The CLI audits up to 25 pages by default, with up to four concurrent checks. It uses the configured sitemap when supplied, or discovers same-origin sitemaps from the final URL's robots.txt. Korean is the default, and `--lang en|ko` overrides the config's `locale`.

**Can I audit local pages?**

The CLI accepts local HTTP URLs. Use an accessible deployed URL for tools that need to fetch it from the web.

## Sources and license

[Official sources and references](REFERENCES.md) · [MIT license](LICENSE). Search Visibility is an independent open-source project. Check the latest official documentation when applying platform policies.

### Compare AI answer visibility with competitors

Set `brand` and your `domains` or `ownedUrlPrefixes` in the config alongside the collected `observations`. Add a `competitors` array to track rivals on those same answers.

```json
{
  "brand": "Acme",
  "domains": ["acme.example"],
  "observations": "observations.json",
  "competitors": [
    {
      "brand": "Nova",
      "aliases": ["Nova Labs"],
      "domains": ["nova.example"],
      "ownedUrlPrefixes": ["https://profiles.example/nova"]
    }
  ]
}
```

Mention rate and citation rate use the number of recorded answers as their denominator. Each brand contributes at most one mention and one citation per answer. SoV divides its mention count by the sum of mention counts across all tracked brands. A citation gap records a prompt execution that cited a tracked competitor while skipping your configured sources. Citation rates are unavailable for brands without configured sources.

HTML and JSON include Wilson 95% intervals for mention and citation rates overall, by engine and by tracked brand. JSON fields `mentionInterval` and `citationInterval` contain `lower` and `upper` bounds on a 0–1 scale. Intervals are `null` for empty samples or citations without ownership tracking. The answer-count badge (`sampleConfidence`) is `low` below 30, `medium` at 30–99, and `high` at 100 or more. The intervals assume independent answers. Prompt selection bias and repeated answers can affect coverage.

Run `search-visibility visibility.config.json --lang en --out before` and repeat with updated observations and `--out after`. Run `search-visibility compare before/report.json after/report.json --lang en --out comparison` for both gap lists and metric changes. Rate and SoV changes appear when the tracking definitions match and every answer pairs on its collection conditions.

## Audit `llms.txt` and `llms-full.txt`

```bash
npx search-visibility https://example.com/docs --lang en --out docs-audit
npx --package=search-visibility seo-check https://example.com/docs --lang en --json
```

Auditing a URL automatically checks both files at the root of its final origin. **llms.txt diagnostics** in HTML and the `llms` array in JSON show HTTP status, media type, download size, Markdown title and summary checks, and sampled internal links. Site reports audit each origin once. HTTP diagnostics are skipped for local HTML files.

The original proposal specifies `/llms.txt` as a Markdown index. Some documentation publishers also provide `/llms-full.txt`, an optional bundle of their full documentation. The audit checks the documented spelling with the `s`. `/llm-full.txt` is a separate URL. [Original proposal](https://github.com/AnswerDotAI/llms-txt/blob/4c5e0282d8307b7edd5c1abf4347ab44f3934f33/nbs/index.md) · [Bundle convention](https://www.mintlify.com/docs/ai/llmstxt#llms-full-txt)

A direct HTTP 404 or 410 is INFO because both files are optional. HTTP 200 serving HTML is FAIL because the requested URL did not serve the expected document. An SPA serving its HTML entry page for unmatched paths is one possible cause. HTTP 403 leaves file existence unverified, and web and Chrome AI prompts ask users to check access first. Other media type mismatches, broken Markdown links, or a missing index alongside a published bundle can generate warnings. Each file is sampled for its first five distinct same-origin links. Recommended sizes are 64 KiB and 1 MiB respectively, with a 2 MiB read limit per file. [SPA rewrites](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/#history-pushstate-and-single-page-apps)

## Crawl internal links

```sh
search-visibility https://example.org/ --crawl --max-pages 40 --lang en
seo-check https://example.org/ --crawl --json --lang en
```

With `--crawl`, the CLI follows server-rendered `<a href>` links in breadth-first order from the start URL. It makes sequential, same-origin requests and applies `robots.txt` to the start URL and each redirect destination. `--max-pages` limits link traversal including the start URL, defaults to 40, and accepts 1–100. The crawler follows up to five redirect hops per link.

The report lists 4xx and 5xx links with their referring pages, redirect chains of two or more hops and loops, and sitemap URLs unreachable from the start URL. The crawler uses the configured `sitemap`, same-origin declarations in robots.txt, or the root `/sitemap.xml`, in that order. It withholds orphan findings if sitemap collection or traversal is incomplete. With a config file, supply one start URL in `targets`.

The HTML and JSON reports combine start-page technical checks with crawl findings. Broken links cause exit code 1 in `seo-check` and in `search-visibility` when run with `--fail-on-findings`.

## Use the local MCP server

[![View the Search Visibility server on Glama](https://glama.ai/mcp/servers/shaul1991/search-visibility/badges/score.svg)](https://glama.ai/mcp/servers/shaul1991/search-visibility)

Run `search-visibility mcp --lang en` with Node.js 18+. The server accepts newline-delimited JSON-RPC over stdio and returns tool data as JSON in a text content block. Supported MCP revisions are 2025-06-18 and 2025-11-25.

| Tool | Input |
| --- | --- |
| `audit_url` | `url` (HTTP or HTTPS). Optional intent via `expectIndexable` or `expectExcluded`, and optional `failOn` (rule ID array) |
| `audit_site` | `targets` (HTTP or HTTPS URL array) and/or `sitemap` (HTTP or HTTPS URL), optional `limit` (1–100, default 25), `expectIndexable` and `intentionallyExcluded` (URL array), and `failOn` (rule ID array) |
| `build_report` | `config` (the CLI config settings) and `files` (each file named in the config, as text). Returns the same `report.json`; `targets` and `sitemap` must be HTTP(S) URLs |
| `compare_reports` | `before` and `after`, the contents of two `report.json` files passed as objects |
| `analyze_observations` | `observations` array, with `brand` for nonempty samples and optional `aliases`, `domains`, `ownedUrlPrefixes` and `competitors` |

For Claude Desktop, merge this entry into `claude_desktop_config.json`. For Cursor, use the same entry in `.cursor/mcp.json` and add `"type": "stdio"` to the server object. No local clone required — `npx` runs the published npm package directly.

```json
{
  "mcpServers": {
    "search-visibility": {
      "command": "npx",
      "args": ["-y", "search-visibility", "mcp", "--lang", "en"]
    }
  }
}
```

Register the same server in Codex.

```sh
codex mcp add search-visibility -- npx -y search-visibility mcp --lang en
```

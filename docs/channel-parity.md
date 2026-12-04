# Channel parity: CLI, MCP, web and Chrome extension

The project rule is in [AGENTS.md](../AGENTS.md): a feature is done when every channel reflects it. This page records what each channel covers, the limits that cannot be removed, and the gaps that are still open. Update it in the same PR that changes any of them.

## Coverage

| Capability | CLI | MCP | Web checklist and API | Chrome extension |
| --- | --- | --- | --- | --- |
| robots.txt states, crawler list and severity, 500 KiB limit | Yes | `audit_url`, `audit_site` | Yes | Yes (current tab and selected URL) |
| Indexing blocks, intended exclusion, per-block JSON-LD | Yes | `audit_url`, `audit_site` | Yes | Yes |
| Rule-based CI gate | `--fail-on` or config `failOn`. Selected result in JSON and HTML reports, exit status, and optional JSON or Markdown summary | `audit_url` and `audit_site` accept `failOn`. `build_report` uses config `failOn` | Select rules in the checklist or use the `failOn` audit API query parameter | Select rules for the current-tab or selected-URL audit |
| hreflang | HTML, `Link` header, sitemaps, cross-page | `audit_site` (same as CLI); `audit_url` reads one page | One response: HTML head and `Link` header | Current tab: DOM; selected URL: same as web |
| Search Console, Google AI, Bing AI, Naver, URL Inspection, AI answers, AI referrals | Config file | `build_report` | Import page (`/import/`) | Import page |
| View a saved report, including crawl findings | Saved report already has standalone HTML | `build_report` returns a report for the browser viewer | Drop or select one `report.json` on the import page | Same import page |
| Before/after comparison | `compare` | `compare_reports` | Import page | Import page |
| Copied verification command with a quoted URL | — | — | AI fix prompt | AI fix prompt |
| Internal link crawl (`--crawl`) | Yes | No | No | No |
| Webhook notifications | Yes | No (CLI only by design) | No | No |

All four channels use the same Kimi crawler rules. A block for `Kimi-SearchBot` or `Kimi-User` produces a WARN. A block for the training crawler `KimiBot` is informational. DeepSeek access cannot be assessed from robots.txt because its search documentation does not identify a crawler or describe its robots.txt handling. [Crawler judgement rules](page-signals.en.md)

All four channels evaluate the same CI rules and report selected results in `ciGate` with rule IDs, a gate status, and per-target check results. `noindex` checks confirmed indexing exclusion directives on pages intended for indexing. `missing-canonical` checks whether a declaration is absent from both the HTML head and the HTTP `Link` header. `blocked-ai-bots` checks known AI search crawler rules on the final URL. The web and extension import pages mark a configured policy unverified when they cannot audit the target pages. Run the CLI or MCP to verify those targets.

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
- Internal link crawl is CLI only.
- Webhook summaries do not include AI answer observations (`report.ai.total` is never set) or page collection errors.

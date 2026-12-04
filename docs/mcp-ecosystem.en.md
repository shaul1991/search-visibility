# Local MCP ecosystem

Run Search Visibility in the project directory. The MCP host can combine its reports with browser captures and analytics exports. Open-source components can be run without a Search Visibility subscription. Model calls, the host, third-party services, and infrastructure follow their own charges and quotas. Manual exports, local reports, and browser captures need no model API key.

## Connect the servers

Call `check_ecosystem` with `{"projectDir":".","goal":"all"}` to report whether the project contains `.mcp.json`, `package.json`, `.github/workflows`, `robots.txt`, and `llms.txt`. It checks presence and returns an opt-in configuration, setup steps, and links. Narrow the recipe with `spa-crawl`, `traffic-analysis`, or `auto-fix`.

Merge the servers you need into your host configuration. The example uses the `mcpServers` format accepted by hosts such as Claude Code. Adapt transport, configuration location, and credential options to your host.

```json
{
  "mcpServers": {
    "search-visibility": {
      "command": "npx",
      "args": ["-y", "search-visibility", "mcp", "--lang", "en"]
    },
    "playwright": {
      "command": "npx",
      "args": ["-y", "@playwright/mcp@latest", "--isolated"]
    },
    "analytics": {
      "command": "pipx",
      "args": ["run", "analytics-mcp"],
      "env": {
        "GOOGLE_APPLICATION_CREDENTIALS": "/absolute/path/to/local-adc.json",
        "GOOGLE_CLOUD_PROJECT": "YOUR_PROJECT_ID"
      }
    },
    "github": {
      "type": "http",
      "url": "https://api.githubcopilot.com/mcp/"
    }
  }
}
```

- **Playwright.** Capture the rendered DOM of the same final URL as the static audit. Save the capture locally, for example as `artifacts/rendered.html`. [Microsoft Playwright MCP](https://github.com/microsoft/playwright-mcp)
- **Google Search Console.** Export the Pages table with clicks and impressions for your measurement period. If you already have a trusted Search Console MCP, map its page-level rows to the same fields. Query-only rows cannot establish page-level priorities. Naver Search Advisor exports use the separate Naver input in `build_report`. [Search Console export](https://support.google.com/webmasters/answer/12919797?hl=en) · [Naver performance report](https://searchadvisor.naver.com/guide/report-expose-ctr)
- **Google Analytics 4.** For the same period, collect landing page, sessions, and session source or source/medium. Use read-only property access and configure Google Application Default Credentials locally. Substitute the local absolute credential path and project ID through the host. Keep the credential file out of the repository. AI referral totals require a source dimension. [Google Analytics MCP setup](https://developers.google.com/analytics/devguides/MCP)
- **GitHub.** Configure OAuth or an appropriately scoped token in the host. Review generated drafts and run tests before requesting repository writes, commits, or PRs. Send only the code or summary intended for the repository. Keep raw logs and analytics exports local. [GitHub MCP installation guides](https://github.com/github/github-mcp-server)

## Audit, merge, and review

Save the static URL audit and gather CSV or JSON of page metrics. Run the audit on the same final URL used by Playwright, then merge the evidence.

```sh
npx search-visibility https://example.org/docs --out artifacts/static
npx search-visibility --merge-signals artifacts/static/report.json \
  --gsc artifacts/pages.csv --ga4 artifacts/landing.csv \
  --rendered-html artifacts/rendered.html --rendered-url https://example.org/docs \
  --out artifacts/merged --lang en
```

For a project-local CLI command, `--output merged.html` saves a standalone HTML file instead of the report directory. Open `artifacts/merged/report.json` on the web or extension import page. An older audit may lack a static rendering baseline. Supply `--static-html artifacts/response.html` with an HTML capture of the same URL to compute that comparison. Use `--ga4-origin https://example.org` for relative GA4 page paths when the report covers multiple origins.

Example CSV columns:

```csv
Page,Clicks,Impressions
https://example.org/docs,17,410
```

```csv
Landing page,Session source,Sessions
/docs,chatgpt.com,5
/docs,perplexity.ai,2
```

The report attaches traffic and audit results by matched page, compares captured titles, descriptions, JSON-LD and body text, and ranks up to ten observed candidates. Priority combines the CI score deficit with relative measured impressions or AI referral sessions. The result helps sequence investigations. Keep the measurement periods and filters aligned.

## MCP tools, resources and prompts

| Item | How to use it |
| --- | --- |
| `merge_external_signals` | Supply `auditReportPath` and any of `gscDataPath`, `ga4DataPath` or `renderedHtmlPath`. Use `renderedUrl` and optional `staticHtmlPath` with a capture. The default saved output is `merged-report.json` beside the audit. Use a new `outputPath` or set `save: false` to return the result only. Inline request data is accepted through `report`, `gsc`, `ga4` and `rendered`. |
| `generate_geo_patches` | Supply `outDir` and either `url` or `sourceDir`. Local source needs `siteUrl`. Review the generated files. Existing output files require `force: true` to replace. |
| `parse_bot_logs` | Supply one `logPath` and its `format`. Add `robotsFilePath` and `robotsUrl` together to compare HTTP failures with a project-local policy snapshot. |
| `visibility://reports/latest` | Reads a recent saved audit under the server project. Save a CLI audit before reading the resource. |
| `visibility://guides/mcp-ecosystem` | Reads the Markdown recipe from the local MCP server. |

Start the server from a directory that contains the files it needs. For file-based tools, paths and symlink destinations must stay within that project. The web and extension receive downloaded reports and local import files. Provider API credentials stay in the CLI or MCP environment.

The MCP prompt list exposes four workflows. Select `audit-spa-with-browser` to compare captures, `cross-analyze-traffic-and-geo` to prioritize pages, `fix-geo-gaps-in-codebase` to draft and verify fixes, or `detect-ai-hallucinations` to review recorded answers against facts. Each accepts an optional `target`. Captures, exports, and repository actions depend on what the host and user authorize.

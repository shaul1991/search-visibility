# AGENTS.md — Search Visibility Engineering, Channel Parity & Localization Rules

This file defines mandatory rules for any AI coding agent or contributor working in `shaul1991/search-visibility`.

## 1. Mandatory 5-Language Synchronization (No Localization Drift)

Whenever you add, change, or remove any user-facing feature—including CLI flags, report sections, MCP tools, crawler checks, webhook notifications, or web checklist features—you **MUST update all 5 languages in the same PR**:

- **GitHub READMEs (5 files)**:
  - `README.md` (English — default)
  - `README.ko.md` (한국어)
  - `README.ja.md` (日本語)
  - `README.es.md` (Español)
  - `README.zh.md` (简体中文)
- **Live Web Checklist UI (`web/worker.mjs`)**:
  - Update all 5 locales (`en`, `ko`, `ja`, `es`, `zh`) in `COPY` and `buildAiPrompt`.
  - Keep `en` as the default fallback and preserve automatic browser language detection (`navigator.languages`).
- **Chrome Extension UI (`extension/`)**:
  - Update all 5 locales in the popup, extension pages and AI fix prompts, with `en` as the fallback.
- **CLI & HTML Reports (`skills/seo-orchestrator/scripts/`)**:
  - Maintain bilingual parity (`--lang ko` and `--lang en`) via `t(ko, en)` in `locale.mjs`.

Never merge a feature PR while leaving localized READMEs, web UI strings or extension strings out of sync.

## 2. Mandatory Channel Parity (CLI · MCP · Web · Chrome Extension)

A feature is not done until **every channel reflects it in the same PR**. This applies to adding, changing and removing judgement rules, inputs, report fields, options, AI prompts and UI wording.

| Channel | Files | What must reflect the change |
| --- | --- | --- |
| CLI & HTML report | `skills/seo-orchestrator/scripts/` (`visibility.mjs`, `seo-check.mjs`, `visibility-report.mjs`) | Options, config keys, `report.json` and HTML output |
| Local MCP server | `skills/seo-orchestrator/scripts/mcp.mjs` | A tool or argument that accepts the same input and returns the same JSON |
| Web checklist & Worker API | `web/` | Audit result fields, checklist UI, import page and AI fix prompt |
| Chrome extension | `extension/` | Current-tab audit, selected-URL audit, popup, import page and AI fix prompt |

- **Share the judgement.** Put judgement and report logic in modules under `scripts/` that run without Node-only APIs, and reuse them in every channel. Never re-implement a rule per channel. Update copies with `npm run sync:extension` and keep the path filters in `deploy-web.yml` complete.
- **Same input, same result.** Add tests that feed one input to each affected channel and compare verdicts, reasons and values (see `tests/*-parity.test.mjs` and `tests/import-app.test.mjs`).
- **Platform limits must be explicit.** When a channel cannot support something, say so in that channel's UI or tool description (unobserved or unsupported) and list it below. Never drop it silently. "Not implemented yet" is not a platform limit.
- **Operator files stay local.** The web and the extension process imported Search Console, URL Inspection, AI performance, Naver and AI answer files in the browser. Do not upload them to the Worker or any other server.
- **Report parity in the PR.** The description lists CLI, MCP, Web and Extension, each as changed, already covered, or a listed platform limit.

### Platform limits

Only these limits are accepted. Details and the open gaps that still need work are in [docs/channel-parity.md](docs/channel-parity.md); update it in the same PR.

- Web and selected-URL audits accept public HTTP(S) URLs only, read the first 2 MiB of HTML, and see repeated response headers joined together.
- The extension's current-tab audit reads the DOM only (no HTTP status, redirects or response headers) and cannot read a cross-origin robots.txt redirect without CORS.
- Web and extension audits read one page at a time, so they cannot compare titles or descriptions across pages.
- The browser import page cannot fetch pages in `targets` or `sitemap`, and matches config file references by file name.
- Webhook notifications are CLI only by design.

### Release sync

- Update the release version in `package.json`, `extension/manifest.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, both version fields in `server.json`, `VERSION` in `skills/seo-orchestrator/scripts/version.mjs`, both version literals in `skills/seo-orchestrator/scripts/monitor-template.mjs` (then run `npm run sync:extension`), `APP_VERSION` in `web/worker.mjs`, and `CHANGELOG.md`. Tests fail until they all match `package.json`.
- Release every channel together: npm (CLI and MCP) → Cloudflare Worker → GitHub Pages → extension version and package. Publish npm first when a web or extension prompt depends on a new CLI option.
- Merging to `main` redeploys GitHub Pages only, after the `package.json` version is visible on npm (`deploy-web.yml` waits up to about 15 minutes, because the monitor YAML on the page pins that version). Pushing a `v*.*.*` tag publishes npm and then deploys the Worker (`release.yml`, `deploy-worker`, then `check-worker` checks the served page without Cloudflare secrets). A successful Release run redeploys GitHub Pages from `main` again, so a tag pushed after the merge run gave up still updates the page; if the Release failed, re-run Deploy Web Checklist once npm has the version. Without the `CLOUDFLARE_API_TOKEN` secret (and `CLOUDFLARE_ACCOUNT_ID` when the token reaches several accounts) `deploy-worker` only warns, so deploy the Worker with `npx wrangler deploy --config web/wrangler.jsonc` and check the live API response. The tag also publishes `server.json` to the MCP Registry after npm in a separate job. To redeploy only the Worker, run the Release workflow manually with `publish_npm` and `publish_registry` off.
- Do not report a feature as released until each channel was verified, and name every channel that still runs the previous version.

## 3. Core Technical Standards

- **Zero runtime dependencies**: Use only Node.js 18+ built-in standard library modules for the CLI, MCP server, notifier, and Cloudflare Worker.
- **Security**:
  - Preserve SSRF protections in `web/audit.mjs` on every redirect hop (block `localhost`, private IPv4/IPv6, cloud metadata IPs, credentials, and non-HTTP(S) protocols).
  - Escape all untrusted text in offline HTML reports (`visibility-report.mjs`) and web UI (`web/worker.mjs`).
- **Tests**:
  - Add or update deterministic tests under `tests/` (using local fixtures or loopback `127.0.0.1` servers, never flaky live internet assertions).
  - Run `npm test` and confirm all tests pass before opening or merging a PR.
- **Web deployment sync**:
  - When `web/**` changes, `.github/workflows/deploy-web.yml` updates `gh-pages` (`search-visibility.js.org`) on merge; the Cloudflare Worker is redeployed by the release workflow or with `npx wrangler deploy --config web/wrangler.jsonc`. Verify both the page and the live API before reporting.

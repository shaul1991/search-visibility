# AGENTS.md — Search Visibility Engineering & Localization Rules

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
- **CLI & HTML Reports (`skills/seo-orchestrator/scripts/`)**:
  - Maintain bilingual parity (`--lang ko` and `--lang en`) via `t(ko, en)` in `locale.mjs`.

Never merge a feature PR while leaving localized READMEs or web UI strings out of sync.

## 2. Core Technical Standards

- **Zero runtime dependencies**: Use only Node.js 18+ built-in standard library modules for the CLI, MCP server, notifier, and Cloudflare Worker.
- **Security**:
  - Preserve SSRF protections in `web/audit.mjs` on every redirect hop (block `localhost`, private IPv4/IPv6, cloud metadata IPs, credentials, and non-HTTP(S) protocols).
  - Escape all untrusted text in offline HTML reports (`visibility-report.mjs`) and web UI (`web/worker.mjs`).
- **Tests**:
  - Add or update deterministic tests under `tests/` (using local fixtures or loopback `127.0.0.1` servers, never flaky live internet assertions).
  - Run `npm test` and confirm all tests pass before opening or merging a PR.
- **Web deployment sync**:
  - When `web/**` changes, redeploy Cloudflare Workers (`npx wrangler deploy --config web/wrangler.jsonc`) or verify `.github/workflows/deploy-web.yml` updates `gh-pages` (`search-visibility.js.org`).

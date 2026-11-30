# Contributing to Search Visibility

Thank you for your interest in contributing to **Search Visibility**!

## Core Principles

- **Zero runtime dependencies**: Keep the CLI and MCP server runnable on Node.js 18+ using only built-in standard library modules.
- **Bilingual parity**: User-facing CLI messages, HTML report strings, and main documentation should support both Korean (`--lang ko`) and English (`--lang en`).
- **Evidence-first diagnostics**: Base findings on verifiable HTTP responses, HTML/robots/sitemap/llms.txt markup, or user-supplied CSV/JSON inputs. Cite official platform documentation in `REFERENCES.md` when adding or updating platform rules.
- **Deterministic tests**: Every code change should include unit or integration tests under `tests/` using Node's built-in test runner (`node --test`). Avoid flaky live internet calls in tests—use local fixtures or loopback `127.0.0.1` HTTP servers.

## Local Development

```sh
git clone https://github.com/shaul1991/search-visibility.git
cd search-visibility
npm test
```

You can test the CLI directly against a URL or local config:

```sh
node skills/seo-orchestrator/scripts/visibility.mjs https://example.org/ --lang en
node skills/seo-orchestrator/scripts/seo-check.mjs https://example.org/ --json
```

## Pull Request Checklist

1. Create a focused branch from `main`.
2. Add or update tests in `tests/` and verify `npm test` passes locally.
3. Update `README.md` / `README.en.md` (and `docs/` if applicable) when adding CLI flags, config fields, or MCP tools.
4. Keep commits clean and do not commit temporary report outputs (`visibility-reports/`, sample test artifacts).
5. Open a pull request describing what changed, why it matters, and how you verified it.

## Reporting Bugs & Requesting Features

Please use the GitHub Issue templates for [bug reports](.github/ISSUE_TEMPLATE/bug_report.md) and [feature requests](.github/ISSUE_TEMPLATE/feature_request.md).

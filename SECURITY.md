# Security Policy

## Supported Versions

Security fixes are applied to the latest minor release on the `1.x` line:

| Version | Supported |
| --- | --- |
| `1.1.x` | Yes |
| `< 1.1.0` | No |

## Scope

Security reports are especially welcome for:

- **SSRF / URL validation** in the hosted web checklist (`web/audit.mjs`, `web/worker.mjs`), including redirect-hop bypasses or private/link-local IP resolution
- **XSS / HTML injection** in offline HTML reports (`skills/seo-orchestrator/scripts/visibility-report.mjs`) or the web UI (`web/worker.mjs`)
- **Command injection / path traversal** in CLI file handling or the local stdio MCP server (`skills/seo-orchestrator/scripts/mcp.mjs`)

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

1. Use **GitHub Private Vulnerability Reporting** under the **Security → Advisories** tab of this repository (preferred).
2. Or email `shaul1991@gmail.com` with `[Security] search-visibility:` in the subject line, including reproduction steps and affected version.

We aim to acknowledge reports within **48 hours** and provide a remediation timeline once reproduced.

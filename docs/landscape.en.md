# Search visibility tools

[Korean landscape and open-source catalog](landscape.ko.md)

## Competitive visibility and citations

| Tool | Competitive analysis |
| --- | --- |
| [Peec AI](https://peec.ai/changelog) | Share of voice includes repeated mentions within a response. |
| [Otterly.AI](https://help.otterly.ai/compare-competitors) | Compares brand coverage, share of voice, and domain citations for tracked prompts. |
| [Profound](https://www.tryprofound.com/blog/go-from-insights-to-action-faster-with-the-refreshed-answer-engine-insights) | Compares visibility, share of voice, citation share and citation coverage across competitors. |
| [Elmo](https://www.elmohq.com/features/citation-tracking) | Tracks cited URLs and identifies prompts that cite competitors and omit the tracked brand. |
| search-visibility (upcoming) | Uses supplied observations to compute brand mention and citation rates, answer-level SoV, and prompt-level citation gaps locally. Provides HTML and JSON snapshots and comparisons. |

Search Visibility counts each tracked brand at most once per answer in SoV. This makes the calculation independent of repeated mentions in a single response. See the [configuration and comparison workflow](../README.en.md#compare-ai-answer-visibility-with-competitors).

## Technical audit of LLM documentation files

| Tool | Audit coverage |
| --- | --- |
| [seo-audit (seo-analysis)](https://github.com/davo20019/seo-analysis) | Checks both LLM documentation files, headings, sections, links, size, and Markdown content negotiation. |
| search-visibility (upcoming v1.1.0) | Checks both root files for HTTP status, media type, Markdown structure and size. Records same-origin link sample responses in bilingual HTML and JSON. |

[Run the automatic audit](../README.en.md#audit-llmstxt-and-llms-fulltxt)

## Internal link discovery

Search Visibility adds `--crawl` to cover broken links and redirects addressed by SiteOne Crawler. On Node.js 18+, it follows same-origin HTML anchors, reports broken links and redirect chains or loops, and checks the sitemap for orphan pages. Crawl findings appear alongside technical checks and AI answer observations in Korean and English reports. [Usage](../README.en.md#crawl-internal-links)

## Local MCP tools

Search Visibility adds a Node.js stdio server with no runtime dependencies. It exposes technical URL and sitemap audits, before-and-after report comparisons, and analysis of supplied AI answers and citations. Limelit Open exposes its stored answer measurements via MCP. [Search Visibility configuration](../README.en.md#use-the-local-mcp-server) · [Limelit Open README](https://github.com/limelit-co/open/blob/3ca4b45238f56ad5744480da6ed9bf05667ec8e1/README.md)

## AI referral traffic

| Tool | Referral workflow |
| --- | --- |
| [GEOInflow](https://github.com/yaojingang/GEOInflow/blob/7007a2f533e689031b1ebddfe88e80daa005e330/README.md) | Collects website visits, AI referrers and crawler logs through site-side tracking. |
| [Profound Agent Analytics](https://www.tryprofound.com/blog/introducing-agent-analytics-nodes-for-profound-agents) | Tracks human referrals through its connected analytics and breaks them down by page or source. |
| search-visibility (upcoming v1.1.0) | Imports existing GA4 exports and access logs locally. Reports engine and landing page counts beside supplied citation observations in HTML and JSON. |

[Import AI referral data](../README.en.md#analyze-ai-referrals)

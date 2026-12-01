# <img src="docs/assets/logo.png" alt="Search Visibility logo" width="36" align="center" /> Search Visibility

[English](README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · [Español](README.es.md) · **简体中文** · **[免费在线检查清单 ↗](https://search-visibility.js.org/?lang=zh)**

零外部依赖的开源搜索与 AI 可见性（SEO / AEO / GEO）审计工具箱，包含 Node.js 18+ CLI、本地 stdio MCP 服务器与 12 个 Agent Skills。一站式检测技术 SEO、`llms.txt`、站内链接爬取、Google Search Console 表现、GA4/访问日志中的 AI 引流，以及竞品 AI 引用对比（SoV、Citation Gap、Wilson 95% 置信区间）。

> **免安装 10 秒体验**: 打开 [https://search-visibility.js.org/?lang=zh](https://search-visibility.js.org/?lang=zh)，输入任意公开网址即可获得实时评分，并可通过 **On/Off 开关** 调整搜索/AI/社交爬虫权限，实时生成包含 `robots.txt` 规则的 **AI 编程助手修复提示词**。

![Search Visibility HTML 报告预览](docs/assets/report-en.png)

## 1 分钟快速开始

需要 Node.js 18 或更高版本，无需任何第三方依赖或 API Key。

```sh
# 审计单个 URL（自动发现同源 sitemap）
npx --yes --package=github:shaul1991/search-visibility search-visibility https://example.org/ --lang en

# 站内链接 BFS 爬取（检测死链、重定向链与孤立页面）
npx --yes --package=github:shaul1991/search-visibility search-visibility https://example.org/ --crawl --max-pages 40 --lang en

# 生成配置文件并进行部署前后对比
npx --yes --package=github:shaul1991/search-visibility search-visibility init --lang en
npx --yes --package=github:shaul1991/search-visibility search-visibility ./visibility.config.json --out before --lang en
npx --yes --package=github:shaul1991/search-visibility search-visibility ./visibility.config.json --out after --lang en
npx --yes --package=github:shaul1991/search-visibility search-visibility compare before/report.json after/report.json --out comparison --lang en
```

## 核心功能

| 功能 | 检测内容 |
| --- | --- |
| 技术 SEO 审计 | HTTP 重定向、`robots.txt`、`noindex`、`canonical`、`sitemap`、`hreflang`、社交分享卡片与 JSON-LD |
| `llms.txt` 检测 | `/llms.txt` 与 `/llms-full.txt` 的 HTTP 状态、Content-Type、Markdown 标题及内链抽样校验 |
| 站内链接爬取 (`--crawl`) | 遵守 `robots.txt` 的同源 BFS 爬取，发现 4xx/5xx 死链、多跳重定向链/循环与 sitemap 孤立页 |
| AI 爬虫规则 | `OAI-SearchBot`、`PerplexityBot`、`Claude-SearchBot`、`Google-Extended`、`GPTBot` 等放行与拦截状态 |
| 社交与通讯软件预览 | Telegram、Discord (`theme-color`)、Threads/Meta、X、Slack、LinkedIn 爬虫规则及 HTTPS `og:image` 校验 |
| Google 搜索与 AI 引流 | 多语言 Search Console CSV + GA4/服务器日志中 ChatGPT、Perplexity、Gemini、Claude 引流统计 |
| AI 回答与竞品对比 | 品牌提及率、自有来源引用率、竞品声量占比 (SoV)、引用缺口 (Citation Gap) 与 Wilson 95% 置信区间 |
| Webhook 通知与本地 MCP | 支持 Discord / Telegram / Slack 告警通知 (`--notify-*` / `--notify-on`)、前后对比 (`compare`) 与本地 stdio MCP (`mcp`) |

```sh
# 将审计结果自动推送到 Discord、Telegram 或 Slack
search-visibility https://example.org/ --crawl --notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn --lang en
search-visibility https://example.org/ --crawl --notify-telegram "$TG_BOT_TOKEN:$TG_CHAT_ID" --notify-on fail --lang en
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-on always --lang en
```

## 如何交给 AI 助手使用

安装 Agent Skill（`npx skills add shaul1991/search-visibility -s seo-orchestrator -a claude-code -a codex -y`）或接入本地 MCP 服务器后，直接复制以下提示词：

```text
请用 search-visibility 审计 https://example.com，按优先级列出所有 FAIL 和 WARN 问题。
对于当前代码库中可以修复的 meta 标签、canonical、robots.txt 或 JSON-LD 问题，直接修改代码并重新运行验证。
```

```text
运行 `search-visibility https://example.com --crawl --max-pages 40 --lang en`，
找出死链(4xx/5xx)、多跳重定向链、sitemap 孤立页以及 llms.txt 问题，并在代码库中定位修复。
```

## 本地 MCP 服务器

使用 Node.js 18+ 运行 `search-visibility mcp --lang en`（内置工具：`audit_url`、`audit_site`、`compare_reports`、`analyze_observations`）。

```json
{
  "mcpServers": {
    "search-visibility": {
      "command": "/abs/path/to/node",
      "args": ["/abs/path/to/search-visibility/skills/seo-orchestrator/scripts/visibility.mjs", "mcp", "--lang", "en"]
    }
  }
}
```

完整配置说明、各平台文档与 12 个 Agent Skills 列表请参阅 [English README](README.md)。

## 许可证

[MIT License](LICENSE) · [官方参考来源](REFERENCES.md) · [贡献指南](CONTRIBUTING.md)

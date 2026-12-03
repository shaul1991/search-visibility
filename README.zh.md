# <img src="docs/assets/logo.png" alt="Search Visibility logo" width="36" align="center" /> Search Visibility

[English](README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · [Español](README.es.md) · **简体中文** · **[免费在线检查清单 ↗](https://search-visibility.js.org/?lang=zh)**

Search Visibility 是用于审计 AI 搜索可见性（GEO、AEO）和技术 SEO 的开源 CLI 和 MCP 服务器。它可以检查 AI 爬虫的 robots.txt 规则、可选的 `llms.txt` 文件、索引指令和 JSON-LD，也可以分析 Google Search Console 数据和自行记录的 AI 回答中的引用。

> **免安装 10 秒体验**: 打开 [https://search-visibility.js.org/?lang=zh](https://search-visibility.js.org/?lang=zh)，输入任意公开网址即可获得实时评分，并可通过 **On/Off 开关** 调整搜索/AI/社交爬虫权限，实时生成包含 `robots.txt` 规则的 **AI 编程助手修复提示词**。

![Search Visibility HTML 报告预览](docs/assets/report-en.png)

## 1 分钟快速开始

需要 Node.js 18 或更高版本。`npx` 运行发布在 npm 上的 CLI。请将示例网址换成要审计的页面。

```sh
# 审计单个 URL（自动发现同源 sitemap）
npx search-visibility https://example.org/ --lang en
```

要在 Claude Code 中使用相同的审计工具，请注册本地 MCP 服务器。

```sh
claude mcp add search-visibility -- npx -y search-visibility mcp --lang en
```

[Codex 和 Cursor 设置](#本地-mcp-服务器)

```sh
# 站内链接 BFS 爬取（检测死链、重定向链与孤立页面）
npx search-visibility https://example.org/ --crawl --max-pages 40 --lang en

# 生成配置文件并进行部署前后对比
npx search-visibility init --lang en
npx search-visibility ./visibility.config.json --out before --lang en
npx search-visibility ./visibility.config.json --out after --lang en
npx search-visibility compare before/report.json after/report.json --out comparison --lang en
```

## 核心功能

| 功能 | 检测内容 |
| --- | --- |
| 技术 SEO 审计 | HTTP 重定向、`robots.txt`、`noindex`、`canonical`、`sitemap`、`hreflang`、社交分享卡片与 JSON-LD |
| `llms.txt` 检测 | `/llms.txt` 与 `/llms-full.txt` 的 HTTP 状态、Content-Type、Markdown 标题及内链抽样校验。这两个文件均为可选。Google 搜索及其 AI 功能均不使用 `llms.txt`。 [Google 搜索指南](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide?hl=zh-cn) |
| 站内链接爬取 (`--crawl`) | 遵守 `robots.txt` 的同源 BFS 爬取，发现 4xx/5xx 死链、多跳重定向链/循环与 sitemap 孤立页 |
| AI 爬虫 robots.txt 检查 | 适用于 `OAI-SearchBot`、`PerplexityBot`、`Claude-SearchBot`、`Google-Extended`、`GPTBot`、`Kimi-SearchBot`、`Kimi-User` 和 `KimiBot` 等的规则 |
| 社交与通讯软件预览 | Telegram、Discord (`theme-color`)、Threads/Meta、X、Slack、LinkedIn 爬虫规则及 HTTPS `og:image` 校验 |
| Google 搜索与 AI 引流 | 多语言 Search Console CSV + GA4/服务器日志中 ChatGPT、Perplexity、Gemini、Claude 引流统计 |
| AI 回答与竞品对比 | 品牌提及率、自有来源引用率、竞品声量占比 (SoV)、引用缺口 (Citation Gap) 与 Wilson 95% 置信区间 |
| Webhook 通知与本地 MCP | 支持 Discord / Telegram / Slack 告警通知 (`--notify-*` / `--notify-on`)、前后对比 (`compare`) 与本地 stdio MCP (`mcp`) |
| Chrome 扩展 (MV3) | 一键检测当前标签页（支持 `localhost`）、**划词选中的 URL** 或右键链接，支持爬虫开关与 AI 修复提示词复制（加载 [`extension/`](extension/) 目录） |
| 浏览器与 MCP 导入和对比 | CLI 的实测数据输入与 `compare` 也可在[网页导入页面](https://search-visibility.js.org/import/)、扩展的导入页面和 MCP 工具 `build_report` 中使用。浏览器中选择的文件不会上传 |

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

## 判定规则

- **robots.txt** 规则应用于最终 URL 的路径和查询参数。无法读取 robots.txt（429、5xx、超时或网络错误）时，爬虫访问为**未确认**，绝不显示为“允许”：网页清单和扩展会移除开关，AI 提示词也不会要求修改 robots.txt。JSON 中为 `"decision": "unknown"`、`"allowed": null`（网页 API 将这些爬虫放在 `crawlerUnverified`，与 `crawlerMatrix` 分开）。404 会显示文档记载的“无限制规则”依据。
- **Kimi 和 DeepSeek。** 屏蔽 `Kimi-SearchBot`（搜索）或 `Kimi-User`（用户请求）的规则会触发 WARN。Kimi 说明，robots.txt 规则可能不会直接适用于用户发起的请求。屏蔽训练爬虫 `KimiBot` 仅记为 INFO。DeepSeek 的搜索文档未说明爬虫名称和 robots.txt 处理方式，因此无法判断其访问权限。
- **索引阻止**（robots meta 或 `X-Robots-Tag` 中的 `noindex`、`none` 或日期已过的 `unavailable_after`；无法解析的日期不作判定）连同目标爬虫、来源和指令值显示在评分上方。有意排除的页面请用 `intentionallyExcluded`、`--expect-excluded` 或网页与扩展中的复选框标记。扩展检测当前标签页时，HTTP 状态和响应头显示为未观测。结果过多时，最多显示 50 条阻止来源和 200 个 JSON-LD 区块详情，并注明省略数量。
- **JSON-LD** 按代码块判定：语法错误、缺少 `@type`、缺少必需属性、所检属性存在，或不支持详细检查。通过仅代表所列属性范围。
- **hreflang** 接受 HTML、HTTP `Link` 响应头或 XML 站点地图中的声明，检查代码、自引用、返回链接和冲突；采集范围外的目标标记为未确认。缺少 `x-default` 仅为可选提示。
- **`compare`** 为 Search Console 和 AI 结果标注可比较、条件不同或条件未确认；条件不同或缺失时给出原因并返回 `delta: null`。Search Console 需要资源、报告、搜索类型、汇总单位、时区、过滤条件以及长度相同、互不重叠且完整的时间段。AI 回答按原始问题、引擎、`mode`、`locale`、`region` 和 `run` 配对。站点 FAIL/WARN 的增减仅在页面、索引目标和规则版本相同且可读取 robots.txt 时计算。
- **所有渠道使用同一套判定。** CLI、MCP、网页清单和扩展以相同级别检查同一份爬虫列表（例如屏蔽 Googlebot 为 FAIL），robots.txt 读取前 500 KiB（Google 文档记载的上限），复制的验证命令会为 URL 加引号。某个渠道无法观测的项目会在界面中说明（[渠道一致范围与平台限制](docs/channel-parity.md)，英文）。`compare` 不对比的输入会列在 `notCompared` 中。

详情（英文）：[判定规则](docs/page-signals.en.md) · [Search Console](docs/search-console.en.md) · [AI 对比](docs/ai-comparison.en.md) · [多语言 URL](docs/localized-pages.en.md)

## 导入搜索控制台的实测数据

所有输入都是您自行提供的本地文件，不会登录任何账号。只需其中一项即可生成报告。

| 配置键 | 输入 | 可查看内容 |
| --- | --- | --- |
| `urlInspection` | 保存的 Google URL Inspection API 响应 | 当前 canonical（HTML 与响应头）与 Google 最近一次观测对照。[指南](docs/url-inspection.en.md) |
| `googleAiPerformance` | 生成式 AI 效果 CSV | 与网页总量分开显示的 AI 展示次数；点击和点击率标为未提供。[指南](docs/google-ai.en.md) |
| `bingAiPerformance` | AI Performance 记录 JSON | Total Citations 与各查询的 Citation Share 及其分母。[指南](docs/bing-ai.en.md) |
| `naverSearchAdvisor` | Naver Search Advisor 记录 JSON | 抓取错误与趋势、索引指标、网页搜索展示与点击、下一步检查项。[指南](docs/korea-search.en.md) |

```sh
git clone https://github.com/shaul1991/search-visibility && cd search-visibility
npm run visibility -- examples/url-inspection/config.json --lang en
npm run visibility -- examples/google-ai/performance.config.json --lang en
npm run visibility -- examples/bing-ai/performance.config.json --lang en
npm run visibility -- examples/korea-search/advisor-blocked.config.json --lang en
```

CLI 和 HTML 报告支持英文（`--lang en`）和韩文。

**无需命令行：**打开[网页导入页面](https://search-visibility.js.org/import/)，或从扩展弹窗打开导入页面。添加配置文件及其引用的文件，或为每个文件选择类型，即可生成相同的报告；添加两个 `report.json` 即可对比。文件只在浏览器中读取，不会上传。该页面不会检测 `targets` 和 `sitemap` 中的页面，页面检测和与当前 URL 的对照请在 CLI 或 MCP 中运行。AI 助手可将相同的配置和文件内容传给 MCP 工具 `build_report`。

## 本地 MCP 服务器

[![在 Glama 上查看 Search Visibility 服务器](https://glama.ai/mcp/servers/shaul1991/search-visibility/badges/score.svg)](https://glama.ai/mcp/servers/shaul1991/search-visibility)

使用 Node.js 18+ 运行 `npx -y search-visibility mcp --lang en`（内置工具：`audit_url`、`audit_site`、`build_report`、`compare_reports`、`analyze_observations`）。

在 Cursor 中，将以下配置加入 `.cursor/mcp.json`，并在服务器对象中添加 `"type": "stdio"`。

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

在 Codex 中，运行以下命令注册服务器。

```sh
codex mcp add search-visibility -- npx -y search-visibility mcp --lang en
```

完整配置说明、各平台文档与 12 个 Agent Skills 列表请参阅 [English README](README.md)。

## 许可证

[MIT License](LICENSE) · [官方参考来源](REFERENCES.md) · [贡献指南](CONTRIBUTING.md)

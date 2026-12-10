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
| `llms.txt` 检测 | 检查两个可选文件，即 Markdown 索引 `/llms.txt` 和完整文档合集 `/llms-full.txt`（含 `s`）。直接返回 HTTP 404 或 410 时标记为 INFO，HTTP 200 返回 HTML 时标记为 FAIL，HTTP 403 表示文件是否存在尚未确认。Google 搜索及其 AI 功能均不使用这些文件。 [索引提案](https://llmstxt.org/) · [文档合集约定](https://www.mintlify.com/docs/ai/llmstxt#llms-full-txt) · [Google 搜索指南](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide?hl=zh-cn#mythbusting) |
| 站内链接爬取 (`--crawl`) | 遵守 `robots.txt` 的同源 BFS 爬取，发现 4xx/5xx 死链、多跳重定向链/循环与 sitemap 孤立页 |
| CI 门禁 (`--fail-on`) | 在部署前验证选定的索引、canonical 和 AI 搜索爬虫规则 |
| 搜索与 AI 爬虫 robots.txt 检查 | 涵盖主流及区域搜索引擎（`Googlebot`、`Bingbot`、`Baiduspider`、`360Spider`、`YisouSpider`、`YandexBot`、`Qwantbot`、`Yeti`）与 AI 爬虫（`OAI-SearchBot`、`PerplexityBot`、`Claude-SearchBot`、`Kimi-SearchBot`、`GPTBot`）规则，及 `baidu-site-verification`、`yandex-verification` 等站长验证标签 |
| 社交与通讯软件预览 | Telegram、Discord (`theme-color`)、Threads/Meta、X、Slack、LinkedIn、LINE (`Linespider`)、Hatena (`HatenaBookmark`)、WhatsApp、Bluesky (`Bluesky Cardyb`) 爬虫规则及 HTTPS `og:image` 校验 |
| Google 搜索与 AI 引流 | 多语言 Search Console CSV + GA4/服务器日志中 ChatGPT、Perplexity、Gemini、Claude 引流统计 |
| AI 回答与竞品对比 | 品牌提及率、自有来源引用率、竞品声量占比 (SoV)、引用缺口 (Citation Gap) 与 Wilson 95% 置信区间 |
| Webhook 通知与本地 MCP | 支持 Discord / Telegram / Slack 告警通知 (`--notify-*` / `--notify-on`)、前后对比 (`compare`) 与本地 stdio MCP (`mcp`) |
| Chrome 扩展 (MV3) | 一键检测当前标签页（支持 `localhost`）、**划词选中的 URL** 或右键链接，支持社交卡片可视化预览（X、LinkedIn、Slack、Discord、KakaoTalk）、一键导出 Markdown/HTML 与快照对比、实时爬虫视图（原始 SSR vs DOM）对比、AI 引用采集器（无需 API Key 导出 `observations.json`）、实时 SVG 徽章复制、本地/固定域名角标提醒、爬虫开关与框架感知 AI 修复提示词（加载 [`extension/`](extension/) 目录） |
| 浏览器与 MCP 报告导入 | 在浏览器或通过 MCP 的 `build_report` 用实测数据生成报告。在[网页导入页面](https://search-visibility.js.org/import/)或扩展中打开一份已保存的报告或最多对比十份。文件在浏览器内处理 |

```sh
# 将审计结果自动推送到 Discord、Telegram 或 Slack
search-visibility https://example.org/ --crawl --notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn --lang en
search-visibility https://example.org/ --crawl --notify-telegram "$TG_BOT_TOKEN:$TG_CHAT_ID" --notify-on fail --lang en
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-on always --lang en
```

## 按规则运行 CI 门禁

启动预览服务器，然后在部署前运行审计。

```sh
npx search-visibility http://127.0.0.1:4321 --ci \
  --fail-on noindex,missing-canonical,blocked-ai-bots --format markdown --lang en
```

- `noindex` 检查预期被索引的页面是否存在适用于已知搜索爬虫且已确认的 `noindex` 或 `none` 指令。直接指定 URL 时，默认该页面应被索引。使用配置文件时，设置 `expectIndexable: true`，并将有意排除的页面加入 `intentionallyExcluded`。未指定索引意图时，该规则无法验证。有意排除的页面会跳过该规则。
- `missing-canonical` 检查 HTML 的 `<head>` 和 HTTP `Link` 响应头中是否都没有 canonical 声明。只有两处均可观测时才能确认缺失。无效的声明会在单独的检查中显示。
- `blocked-ai-bots` 检查 robots.txt 是否禁止已知的 AI 搜索爬虫访问最终 URL。训练爬虫、按用户请求抓取的爬虫和用于为 AI 回答提供依据的爬虫不在此规则的范围内。

在配置中添加 `"failOn": ["noindex", "blocked-ai-bots"]` 即可在 CLI 和 MCP 的 `build_report` 中复用同一策略，也可通过 `--fail-on` 指定本次运行的策略。

可在网页清单或 Chrome 扩展的 CI 门禁面板中选择相同的规则。网页审计 API（`/api/audit`）接受查询参数 `failOn=noindex,blocked-ai-bots`。MCP 的 `audit_url` 和 `audit_site` 接受可选的 `failOn` 数组。用 `audit_url` 检查应被索引页面的 `noindex` 时，还需指定 `expectIndexable: true`。

浏览器导入页面无法获取配置中指定的目标页面，请使用 CLI 或 MCP 在这些页面上验证策略。robots.txt 无法读取、HTML 被截断或响应头不可观测时，选中的检查可能无法验证。扩展可确认当前标签页 DOM 中的屏蔽指令。确认响应头没有排除指令需要审计 HTTP 响应。 [各渠道的覆盖范围和限制](docs/channel-parity.md)

退出码 `0` 表示完成且没有违反选中的规则，`1` 表示存在违规，`2` 表示输入、采集或写入错误，或门禁未验证。如需检查所有 FAIL，可在未指定规则策略时使用 `--ci`，或继续使用 `--fail-on-findings`。审计照常生成 `report.json` 和 `index.html`。`--format json` 输出机器可读的摘要，`--format markdown` 可用于 GitHub Actions 步骤摘要。

`--min-score 80` 将三个通用 CI 规则的合格线设为 80 分（满分 100）。缺少观测证据时，分数为未验证。规则或分数门禁可使用 `--format sarif`。

`--ci --fail-on warning --ci-format github-annotations` 同时检查严重级别和分数。部署策略默认阈值为 80，遇到错误即失败。也可选择 `text` 或 `json` 输出。`--init-ci` 创建 `.github/workflows/search-visibility.yml`，保留已有文件。在仓库变量 `SEARCH_VISIBILITY_URL` 中设置要审核的 URL。

使用 `--crawl` 时，CI 规则和评分按最终 URL 统计，每个成功检查的 HTML 页面只计入一次。再次检查本地目录时，CLI 会跳过先前生成的 HTML 报告。

## 导出报告与采集更多数据

```bash
npx search-visibility render before/report.json --output audit.html --lang en
npx search-visibility compare before/report.json middle/report.json after/report.json --output trend.html --lang en
npx search-visibility https://example.org --generate llms.txt,json-ld --out-dir drafts --lang en
npx search-visibility --probe prompts.json --dry-run --max-requests 8 --lang en
npx search-visibility --parse-logs 'logs/*.log.gz' --format nginx --lang en
```

- **HTML 报告。** 用 `--output` 将审计结果、已保存的报告或对比结果导出为单个离线 HTML。可对比 2 至 10 份报告。网页和扩展的导入页也可以在浏览器中打开一份或对比最多十份。新的爬取报告包含内部链接发现树和已读取页面的准备度检查。
- **文件草稿。** 可选择 `llms.txt`、`llms-full.txt`、`json-ld`、`robots-ai` 或 `all`。处理本地 HTML 目录时，用 `--site-url` 指定发布后的基准 URL。用 `--robots-policy search=allow,training=block` 等选项指定 robots 策略。用 `--force` 替换已有输出文件。应用前请核对草稿。
- **AI 提问采集。** 使用 JSON，例如 `{"brand":"Example","domains":["example.org"],"prompts":["应该评估哪些工具？"],"facts":{"价格":"免费"}}`。本地进程读取已配置的 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`GEMINI_API_KEY` 和 `PERPLEXITY_API_KEY`。试运行显示请求次数和令牌估算。实际运行将 API 观测记录保存到 `observations.config.json` 以供浏览器导入。引用、情绪估算和事实差异提示可用于人工复核。 `locale` 和 `region` 是用于对比的记录标签，不设置 API 的地理位置。参见[示例问题文件](examples/probe/prompts.json)。
- **爬虫日志。** 支持 `nginx`、`clf`、`cloudflare-json` 和 `vercel` 格式。用 `--robots-file robots.txt --robots-url https://example.org/robots.txt` 将 HTTP 403 与 robots.txt 快照对照。分类依据请求 User-Agent 自报的机器人身份。网页和扩展也可在浏览器中处理本地日志。

本地 MCP 服务器提供 `render_report`、`compare_report_history`、`generate_geo_assets`、`probe_ai_answers` 和 `analyze_crawler_logs`。MCP 的 AI 提问采集默认为试运行。

取消正在执行的 `probe_ai_answers` 请求后，工具会停止后续提问和重试。当前请求可能已经送达服务提供方。

`--html` 生成 `report.html` 或 `comparison.html`，也可用 `--output` 指定文件名。不带目标参数的 `--generate` 接受 `--format llms|jsonld|all`，默认写入 `./search-visibility-patches`。本地 HTML 和 Markdown 可以提供标题、描述及受支持的结构化数据。`robots-ai-patch.txt` 显示待审核的爬虫策略差异。生成文件或分析日志时可用 `--out` 保存可导入的标准报告。

探测配置可用 `queries` 代替 `prompts`，也可用字符串提供竞争对手名称。`--facts facts.json` 加载单独的事实文件。HTTP 429 重试计入 `--max-requests`。没有 API 密钥时，可以导入手工采集的回答。

```sh
npx search-visibility --compare before/report.json after/report.json --html
npx search-visibility ./dist --site-url https://example.org/ --generate --format all --robots-policy search=allow,training=block --out reports/drafts
npx search-visibility --probe --prompts prompts.json --facts facts.json --dry-run --max-requests 8
npx search-visibility --parse-logs 'logs/*.log.gz' --format nginx --out reports/logs
npx search-visibility --merge-signals before/report.json --gsc pages.csv --ga4 landing.csv --out reports/merged
```

## MCP 生态集成方案

`check_ecosystem` 检查项目文件并提供 Playwright、Google Analytics 和 GitHub 的配置示例。Search Console 可导出数据，也可使用单独配置的可信 MCP。`merge_external_signals` 把 GSC 和 GA4 指标与已审计页面关联，并对比浏览器捕获与静态页面证据。`generate_geo_patches` 保存待审核草稿，`parse_bot_logs` 流式处理项目内的单个日志。MCP 服务器提供两个资源和四个工作流提示。 [MCP 配置与使用方案（英文）](docs/mcp-ecosystem.en.md)

## 商业工具常见任务的本地工作流

CLI 和本地导入功能均为开源。使用自带密钥调用模型及使用外部宿主可能产生费用。以下工作流使用自行采集或提供的数据。

| 平台 | 任务 | Search Visibility 的用法 |
| --- | --- | --- |
| [Otterly.AI](https://help.otterly.ai/prompt-detail-analysis) | 跟踪提示词和引用 | 重复运行本地 BYOK 探测，或导入人工观测，比较条件一致的样本。 |
| [Peec AI](https://help.peec.ai/article/what-is-share-of-voice-and-how-is-it-calculated) | 比较竞争对手声量份额 | 定义跟踪品牌，比较样本中的提及份额、引用和情绪估算。 |
| [AthenaHQ](https://answers.athenahq.ai/athenahq-official-ai-search-visibility-platform-features) | 关联可见性和流量数据 | 把 GSC 与 GA4 导出关联到页面审计，查看优先处理的页面。 |
| [Profound](https://www.tryprofound.com/) | 把诊断转化为待审核的修改 | 对照事实检查回答并生成本地 GEO 草稿，审核后使用 GitHub MCP。 |
| [Semrush](https://www.semrush.com/kb/1626-ai-visibility-features) / [Ahrefs](https://ahrefs.com/brand-radar) | 调查竞争对手提示词和引用差距 | 使用自行选定的提示词、引用链接和导出数据。覆盖范围取决于输入样本。 |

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

- **项目帮助。** 在网页检查清单、HTML 报告或 Chrome 扩展弹窗中展开检查项或指标旁的 `?`，即可了解检查内容、使用该信号的服务以及核查方式。CLI 和 MCP 的 JSON 中，可用发现项的 `checkId` 在 `checkHelp` 查找本地化说明和可用的参考链接。检查清单和 CI 评分由 Search Visibility 根据已观测的检查结果计算。
- **页面访问。** 最终响应返回 HTTP 错误或检测到已知的访问验证页面时，页面内容检查和总评分均标记为未确认。审核仍会显示观测到的页面 HTTP 状态，以及单独获取的 robots.txt 和 `llms.txt` 证据。网页和扩展的 AI 修复提示词会要求先检查访问问题。该页面的 CI 规则标记为未确认，`--fail-on error` 等显式严重级别策略仍可能因观测到的 HTTP 访问错误而失败。扩展检查当前标签页时可以识别 DOM 中的访问验证信号，页面 HTTP 状态和响应头标记为未观测。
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

**无需命令行：**打开[网页导入页面](https://search-visibility.js.org/import/)，或从扩展弹窗打开导入页面。选择或拖入一份已保存的 `report.json` 即可打开，最多可对比十份。CLI 的 `--crawl` 报告会显示已记录的死链、重定向和爬取时未能到达的 sitemap URL。如需生成报告，请添加配置文件及其引用的文件，或为每个导出文件选择类型。文件只在浏览器中读取，不会上传。该页面不会检测 `targets` 和 `sitemap` 中的页面，页面检测和与当前 URL 的对照请在 CLI 或 MCP 中运行。AI 助手可将相同的配置和文件内容传给 MCP 工具 `build_report`。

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

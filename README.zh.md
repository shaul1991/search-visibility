# <img src="docs/assets/logo.png" alt="Search Visibility logo" width="36" align="center" /> Search Visibility

[English](README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · [Español](README.es.md) · **简体中文** · **[免费在线检查清单 ↗](https://search-visibility.js.org/?lang=zh)**

Search Visibility 是用于审计 AI 搜索可见性（GEO、AEO）和技术 SEO 的开源 CLI 和 MCP 服务器。它可以检查 AI 爬虫的 robots.txt 规则、可选的 `llms.txt` 文件、索引指令和 JSON-LD，也可以分析 Google Search Console 数据和自行记录的 AI 回答中的引用。

> **免安装 10 秒体验**: 打开 [https://search-visibility.js.org/?lang=zh](https://search-visibility.js.org/?lang=zh)，输入任意公开网址即可获得实时评分，并可通过 **On/Off 开关** 调整搜索/AI/社交爬虫权限，实时生成包含 `robots.txt` 规则的 **AI 编程助手修复提示词**。

![Search Visibility HTML 报告预览](docs/assets/report-en.png)

仅在你同意后，网页版才使用随机浏览器 ID 统计 30 天内的访问、手动诊断、报告下载、提示词复制和 GitHub 点击。统计数据不保存网址或 IP 地址。取消勾选即可停止分享。

## 优化实验室

审核结果按优先级列出最多三项操作、证据与复查步骤。在网页或扩展中生成草稿可预览元数据修改。扩展还可高亮缺少 alt 的图片和标题跳级位置，持续 30 秒。

在导入页面打开优化实验室，输入网址和 HTML 或载入[示例](examples/demo/lab.json)，分析问题、竞争对手引用、基准信息和搜索表现。可添加旧报告比较发布前后的变化。相关段落仅供复核，指标覆盖率不能预测引用率。

```sh
node skills/seo-orchestrator/scripts/visibility.mjs lab examples/demo/lab.json --html > lab.html
```

MCP · `visibility_lab` → `{ "input": { "pages": [{ "url": "https://example.org/", "html": "<h1>Example</h1>" }] } }`

使用 `search-visibility review-pr page.html https://example.org/` 预览 Git 跟踪的静态 HTML 文件变更。确认目标和差异后，添加 `--approve <preview-hash>` 将推送新分支并在 GitHub 创建草稿 PR。

## 1 分钟快速开始

需要 Node.js 18 或更高版本。`npx -y` 无需确认安装即可运行发布在 npm 上的 CLI。请将示例网址换成要审计的页面。CLI 输出英文（`--lang en`）或韩文；未指定 `--lang` 时，报告为韩文（或配置文件中的 `locale`）。

```sh
# 审计单个 URL（自动发现同源 sitemap）
npx -y search-visibility https://example.com --lang en
```

要在 Claude Code 中使用相同的审计工具，请注册本地 MCP 服务器。

```sh
claude mcp add search-visibility -- npx -y search-visibility mcp --lang en
```

[Codex 和 Cursor 设置](#本地-mcp-服务器)

`npx -y search-visibility --version` 输出已安装的版本。不带 URL 运行 `npx -y search-visibility` 会显示快速开始说明（审计、`mcp`、`--init-monitor`、`--help`、`--version` 示例），并以退出码 2 结束。未指定 `--lang` 时，快速开始和 `--help` 的语言由 `LC_ALL`、`LC_MESSAGES`、`LANG` 中第一个已设置的值决定：以 `ko` 开头时显示韩文，否则显示英文。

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
| 技术 SEO 审计 | HTTP 重定向、`robots.txt`、`noindex`、`canonical`、`sitemap`、`hreflang`、社交分享卡片、JSON-LD 与图片 alt |
| `llms.txt` 检测 | 检查两个可选文件，即 Markdown 索引 `/llms.txt` 和完整文档合集 `/llms-full.txt`（含 `s`）。直接返回 HTTP 404 或 410 时标记为 INFO，HTTP 200 返回 HTML 时标记为 FAIL，HTTP 403 表示文件是否存在尚未确认。Google 搜索及其 AI 功能均不使用这些文件。 [索引提案](https://llmstxt.org/) · [文档合集约定](https://www.mintlify.com/docs/ai/llmstxt#llms-full-txt) · [Google 搜索指南](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide?hl=zh-cn#mythbusting) |
| 站内链接爬取 (`--crawl`) | 遵守 `robots.txt` 的同源 BFS 爬取，发现 4xx/5xx 死链、多跳重定向链/循环与 sitemap 孤立页 |
| CI 门禁 (`--fail-on`) | 在部署前验证选定的索引、canonical 和 AI 搜索爬虫规则（PR 门禁用 `--init-ci`；基于 GitHub Actions 的每周审计、历史记录、趋势看板、可选告警和可选 BYOK 探测用 `--init-monitor`，参见[每周监控](#每周监控---init-monitor)） |
| 搜索与 AI 爬虫 robots.txt 检查 | 涵盖主流及区域搜索引擎（`Googlebot`、`Bingbot`、`Baiduspider`、`360Spider`、`YisouSpider`、`YandexBot`、`Qwantbot`、`Yeti`）与 AI 爬虫（`OAI-SearchBot`、`PerplexityBot`、`Claude-SearchBot`、`Kimi-SearchBot`、`GPTBot`）规则，及 `baidu-site-verification`、`yandex-verification` 等站长验证标签 |
| 社交与通讯软件预览 | Telegram、Discord (`theme-color`)、Threads/Meta、X、Slack、LinkedIn、LINE (`Linespider`)、Hatena (`HatenaBookmark`)、WhatsApp、Bluesky (`Bluesky Cardyb`) 爬虫规则及 HTTPS `og:image` 校验 |
| Google 搜索与 AI 引流 | 多语言 Search Console CSV + GA4/服务器日志中 ChatGPT、Perplexity、Gemini、Claude 引流统计 |
| AI 回答与竞品对比 | 品牌提及率、自有来源引用率、竞品声量占比 (SoV)、引用缺口 (Citation Gap) 与 Wilson 95% 置信区间。韩语品牌名带助词（`가온에서는`）时也计为提及，`가온누리` 等其他名称不计入 |
| Webhook 通知与本地 MCP | 支持 Discord / Telegram / Slack 告警通知 (`--notify-*` / `--notify-on`)、前后对比 (`compare`) 与本地 stdio MCP (`mcp`) |
| 白标 HTML 报告（CLI） | 在审计、`render` 或已保存报告的 `--output` 中使用 `--brand-name`、`--brand-logo`、`--accent-color`，再通过浏览器打印保存为 A4 PDF。[详情](#白标报告) |
| Chrome 扩展 (MV3) | 一键检测当前标签页（支持 `localhost`）、**划词选中的 URL** 或右键链接，支持社交卡片可视化预览（X、LinkedIn、Slack、Discord、KakaoTalk）、Markdown 复制与适合 A4 打印的 HTML 导出（不含白标）、快照对比、实时爬虫视图（原始 SSR vs DOM）对比、AI 引用采集器（仅在检测到 AI 回答时采集，无需 API 即可导出 `observations.config.json`）与提问播放列表（Perplexity、ChatGPT、Google、Naver）、一键复制定期监控 YAML（`--init-monitor`）与实时 SVG 徽章、本地/固定域名角标提醒、爬虫开关与框架感知 AI 修复提示词。[通过 GitHub Release ZIP 安装](#安装-chrome-扩展) |
| 浏览器与 MCP 报告导入 | 在浏览器或通过 MCP 的 `build_report` 用实测数据生成报告。在[网页导入页面](https://search-visibility.js.org/import/)或扩展中打开一份已保存的报告或最多对比十份。文件在浏览器内处理 |

```sh
# 将审计结果自动推送到 Discord、Telegram 或 Slack
search-visibility https://example.org/ --crawl --notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn --lang en
search-visibility https://example.org/ --crawl --notify-telegram "$TG_BOT_TOKEN:$TG_CHAT_ID" --notify-on fail --lang en
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-on always --lang en
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-baseline previous/report.json --lang en
```

`--notify-baseline` 会与先前审查的 `report.json` 比较，列出新出现和已解决的问题及其页面，各最多五行。无法读取的页面上的问题不计为已解决。先前报告中没有的页面会单独列出，其问题不计为新问题。审查规则版本或语言不同的报告不作比较。

## 安装 Chrome 扩展

请从 GitHub Release 的 ZIP 安装最新版扩展。

1. 下载 [`search-visibility-chrome-extension.zip`](https://github.com/shaul1991/search-visibility/releases/latest/download/search-visibility-chrome-extension.zip)，解压到一个新文件夹。`manifest.json` 位于该文件夹顶层。
2. 打开 `chrome://extensions`，开启**开发者模式**。
3. 点击**加载已解压的扩展程序**（Load unpacked），选择解压后的文件夹。

通过 ZIP 安装的扩展不会自动更新。GitHub 上有新版本时，弹窗会显示更新链接。请下载新的 ZIP 替换文件夹内容，然后在扩展卡片上点击重新加载按钮。Chrome 应用商店中的版本需经过商店审核后才会更新，因此可能晚于最新版本。

- **提问播放列表。** 在弹窗中最多保存 30 个问题，并在新标签页中用 Perplexity、ChatGPT、Google 或 Naver 打开。Google 链接是普通搜索，不一定会出现 AI 概览。
- **AI 引用采集器。** 识别 ChatGPT Search、Perplexity、Gemini、Claude、Microsoft Copilot、Google AI Mode、Google AI Overviews 和 Naver AI Briefing。只有在页面上检测到 AI 回答区域时才能采集；未检测到时会提示未找到 AI 回答，并且不显示采集按钮。引用 URL 只收集回答区域内的链接，排除平台自身的应用、登录、政策和广告链接，每次采集最多保存 40 个。在没有回答的对话式 AI 页面上，只采集你选中的回答文字及其中的链接。
- **导出。** 导出按钮会下载 `observations.config.json`，其中包含你在弹窗中填写的品牌名称和自有域名（仅保存在此浏览器中）。可以在[导入页面](https://search-visibility.js.org/import/)打开（品牌为空时会要求填写），或运行 `npx -y search-visibility observations.config.json --lang en` 进行分析。CLI 要求文件中包含品牌。
- **实时 SVG 徽章。** 从网页检查清单或扩展复制的徽章 Markdown 使用 Worker API `https://search-visibility-web.shaul1991.workers.dev/api/badge.svg?url=<编码后的 URL>`，并去除 URL 中的凭据、查询参数和 `#` 片段。`search-visibility.js.org` 是静态网站，没有 `/api/` 路径。审计 API（`/api/audit?url=`）同样位于 Worker 上。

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

可在网页清单或 Chrome 扩展的 CI 门禁面板中选择相同的规则。网页审计 API（`https://search-visibility-web.shaul1991.workers.dev/api/audit`）接受查询参数 `failOn=noindex,blocked-ai-bots`。MCP 的 `audit_url` 和 `audit_site` 接受可选的 `failOn` 数组。用 `audit_url` 检查应被索引页面的 `noindex` 时，还需指定 `expectIndexable: true`。

浏览器导入页面无法获取配置中指定的目标页面，请使用 CLI 或 MCP 在这些页面上验证策略。robots.txt 无法读取、HTML 被截断或响应头不可观测时，选中的检查可能无法验证。扩展可确认当前标签页 DOM 中的屏蔽指令。确认响应头没有排除指令需要审计 HTTP 响应。 [各渠道的覆盖范围和限制](docs/channel-parity.md)

退出码 `0` 表示完成且没有违反选中的规则，`1` 表示存在违规，`2` 表示输入、采集或写入错误，或门禁未验证。如需检查所有 FAIL，可在未指定规则策略时使用 `--ci`，或继续使用 `--fail-on-findings`。审计照常生成 `report.json` 和 `index.html`。`--format json` 输出机器可读的摘要，`--format markdown` 可用于 GitHub Actions 步骤摘要。

`--min-score 80` 将三个通用 CI 规则的合格线设为 80 分（满分 100）。缺少观测证据时，分数为未验证。规则或分数门禁可使用 `--format sarif`。

`--ci --fail-on warning --ci-format github-annotations` 同时检查严重级别和分数。部署策略默认阈值为 80，遇到错误即失败。也可选择 `text` 或 `json` 输出。`--init-ci` 创建 `.github/workflows/search-visibility.yml`，保留已有文件。在仓库变量 `SEARCH_VISIBILITY_URL` 中设置要审核的 URL。

使用 `--crawl` 时，CI 规则和评分按最终 URL 统计，每个成功检查的 HTML 页面只计入一次。再次检查本地目录时，CLI 会跳过先前生成的 HTML 报告。

## 每周监控 (`--init-monitor`)

在仓库根目录运行，即可创建每周审计一次的 GitHub Actions 工作流。不会覆盖已有文件。

```sh
npx -y search-visibility --init-monitor --url https://example.com --lang en
```

该命令创建 `.github/workflows/search-visibility-monitor.yml`，stdout 只输出该路径。后续步骤输出到 stderr；如果当前文件夹没有 `.git`，还会给出警告，因为 GitHub 只运行仓库根目录中的工作流。网页检查清单和 Chrome 扩展的“复制监控 YAML”也会以所审计的 URL 生成相同的工作流。

- **审计 URL。** `--url` 写入默认 URL `SEARCH_VISIBILITY_DEFAULT_URL`，只保留源和路径，去除凭据、查询参数和 `#` 片段。若设置了仓库变量 `SEARCH_VISIBILITY_URL`（Settings → Secrets and variables → Actions → Variables），则以该变量为准。两者都没有时，审计步骤会提示该设置位置并以退出码 2 失败。
- **可选 Secrets。** `SLACK_WEBHOOK_URL` 和 `DISCORD_WEBHOOK_URL` 用于审计步骤发送告警。`OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`GEMINI_API_KEY`、`PERPLEXITY_API_KEY` 只传给 AI 探测步骤，该步骤仅在仓库根目录存在 `prompts.json`（`--probe` 格式）时运行。探测失败不会中止整个运行。调用服务商 API 可能产生费用。
- **权限。** `audit` 作业为只读（`contents: read`，checkout 不保留凭据），负责审计、可选探测和看板，并将 `reports/` 作为保留 1 天的 artifact 交给 `commit` 作业。只有提交报告的 `commit` 作业拥有 `contents: write`。如果推送因 403 失败，请在 Settings → Actions → General → Workflow permissions 中允许 Read and write permissions，并检查分支保护规则。
- **固定版本。** 所有 `npx` 调用都固定为生成该文件的版本，例如 `search-visibility@1.11.0`。升级时请替换文件中所有 `@<版本>`。
- **运行时间。** 每周一 00:00 UTC（`cron: "0 0 * * 1"`）使用 `--crawl` 审计。如需立即运行，请使用 Actions → Search Visibility Monitor → Run workflow，或运行 `gh workflow run search-visibility-monitor.yml`。
- **查看结果。** 每次运行都会提交 `reports/history/<日期>/` 和看板 `reports/dashboard/index.html`。第 1 次运行复制当次报告，第 2 次为两次运行的前后对比，从第 3 次起显示最近最多 10 次的趋势报告。看板是提交到仓库的静态 HTML，可在本地打开，或通过 GitHub Pages 发布后查看。
- **报告语言。** 仅支持 `--lang en` 和 `--lang ko`。未指定 `--lang` 时，由 `LC_ALL`、`LC_MESSAGES`、`LANG` 中第一个已设置的值决定：以 `ko` 开头为韩文，否则为英文。从网页或扩展的日文、西班牙文、中文界面复制的工作流会生成英文报告。
- **费用。** 在公开仓库中使用标准 GitHub 托管运行器时，GitHub Actions 免费。私有仓库会计入你所用套餐的包含用量。[GitHub Actions 计费](https://docs.github.com/en/billing/concepts/product-billing/github-actions)（英文）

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

## 白标报告

CLI 可以为审计结果、`render` 以及用 `--output` 重新导出的已保存报告的 HTML 加上品牌。

```sh
npx -y search-visibility https://example.com --lang en \
  --brand-name "Acme Agency" --brand-logo https://acme.example/logo.png --accent-color "#2563eb"
npx -y search-visibility render before/report.json --output client.html --brand-name "Acme Agency" --lang en
```

- `--brand-name <名称>` 在顶部显示品牌名称。标题和主标题改用中性标签“SEO & AI Visibility Report”代替产品名，页脚保留一行小字“Powered by Search Visibility (MIT)”。
- `--brand-logo <https URL>` 添加徽标。报告的 CSP 只允许加载该徽标所在源的图片，打开报告时会向徽标服务器请求图片。
- `--accent-color <#hex>` 设置页眉颜色。页眉文字会在白色和黑色之间自动选择，使屏幕上的对比度不低于 4.5:1。
- 无效值（非 `https://`、包含凭据或主机不是域名或 IPv4 地址（如 IPv6）的徽标、非 hex 颜色、空名称）会显示警告并被忽略。`report.json` 只保存经过校验的品牌设置。对已带品牌的报告执行 `render` 或重新导出时，只更改指定的选项，已保存的名称、徽标和颜色保持不变。
- 如需 A4 PDF，请在浏览器中打开 HTML，选择“打印 → 另存为 PDF”。打印时页眉为白色背景、深色文字和强调色上边框。
- `compare` 和 `--compare` 不支持品牌设置。带品牌选项时会以退出码 2 结束，且不生成文件。请在审计或 `render` 每份报告时应用品牌。
- 网页检查清单和 Chrome 扩展的 HTML 导出没有品牌选项。它们的导入页面会显示 CLI `report.json` 中保存的品牌，预览中的外部徽标只有在你选择加载后才会显示。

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
- **图片**：显示图片数量以及缺少 `alt` 属性的图片数量。空 `alt` 表示装饰图片，不计为缺失。即使菜单和页脚包含大量文字，只要正文以图片为主且文字很少，就会发出警告。不检查 CSS 背景图片。
- **JSON-LD** 按代码块判定：语法错误、缺少 `@type`、缺少必需属性、所检属性存在，或不支持详细检查。通过仅代表所列属性范围。
- **hreflang** 接受 HTML、HTTP `Link` 响应头或 XML 站点地图中的声明，检查代码、自引用、返回链接和冲突；采集范围外的目标标记为未确认。缺少 `x-default` 仅为可选提示。
- **相同的标题和描述**：一次运行审计多个页面时（`targets`、站点地图或 `audit_site`），同一站点中标题或描述相同的可索引页面会显示 WARN，并列出其他页面。不比较已排除索引的页面、审计失败的页面、不同语言版本，以及 canonical 指向其他 URL 的页面。仅主机不同的 canonical（例如预发布副本）视为页面自身。无法按 UTF-8 读取而出现乱码的标题和描述（例如 EUC-KR 页面）不参与比较。单页审计（网页清单、扩展、`audit_url`）和 `--crawl` 运行不进行此比较。
- **Sitemap**：CLI 和 MCP 每个文件最多读取解压后 50 MiB，累计读取达到 100 MiB 后不再读取其余文件。因来源不同或 URL 无效而跳过的 sitemap 会连同原因列在报告警告中。Webhook 通知将无法读取的 sitemap 计为 FAIL。服务器无响应同样计为 FAIL，但因工具时间用尽而未读完的 sitemap 只在报告中给出警告。
- **`compare`** 为 Search Console 和 AI 结果标注可比较、条件不同或条件未确认；条件不同或缺失时给出原因并返回 `delta: null`。Search Console 需要资源、报告、搜索类型、汇总单位、时区、过滤条件以及长度相同、互不重叠且完整的时间段。AI 回答按原始问题、引擎、`mode`、`locale`、`region` 和 `run` 配对；若两份报告统计韩语名称提及的规则版本不同，则不计算增减。站点 FAIL/WARN 的增减仅在页面、索引目标和规则版本相同且可读取 robots.txt 时计算。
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

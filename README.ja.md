# <img src="docs/assets/logo.png" alt="Search Visibility logo" width="36" align="center" /> Search Visibility

[English](README.md) · [한국어](README.ko.md) · **日本語** · [Español](README.es.md) · [简体中文](README.zh.md) · **[無料Webチェックリストを試す ↗](https://search-visibility.js.org/?lang=ja)**

Webサイトの検索・AI可視性（SEO / AEO / GEO）を1か所で診断できる、外部依存ゼロのオープンソースCLI・ローカルMCPサーバー・Agent Skillsです。技術SEO、AIクローラー許可設定、`llms.txt`、内部リンククロール、Google Search Console実績、GA4/サーバーログのAI流入、競合AI引用比較（SoV・Citation Gap・Wilson信頼区間）をローカルHTML・JSONレポートで確認できます。

> **インストール不要で10秒テスト**: [https://search-visibility.js.org/?lang=ja](https://search-visibility.js.org/?lang=ja) に公開URLを入力すると、リアルタイムチェックリストに加えて検索・AI・SNSクローラーを **On/Off トグル** し、`robots.txt` 変更ルール付きの **AIエージェント向け修正プロンプト** をすぐにコピーできます。

![Search Visibility HTMLレポートプレビュー](docs/assets/report-en.png)

## 1分クイックスタート

Node.js 18以降が必要です。外部パッケージやAPIキーは不要です。

```sh
# 単一URLまたはサイトマップ自動検出で診断
npx --yes --package=github:shaul1991/search-visibility search-visibility https://example.org/ --lang en

# 内部リンクBFSクロール（リンク切れ・リダイレクトチェーン・孤立ページ検出）
npx --yes --package=github:shaul1991/search-visibility search-visibility https://example.org/ --crawl --max-pages 40 --lang en

# 繰り返し計測用の設定ファイルを生成して前後比較
npx --yes --package=github:shaul1991/search-visibility search-visibility init --lang en
npx --yes --package=github:shaul1991/search-visibility search-visibility ./visibility.config.json --out before --lang en
npx --yes --package=github:shaul1991/search-visibility search-visibility ./visibility.config.json --out after --lang en
npx --yes --package=github:shaul1991/search-visibility search-visibility compare before/report.json after/report.json --out comparison --lang en
```

## 主な機能

| 機能 | 確認できる内容 |
| --- | --- |
| 技術SEO診断 | HTTPリダイレクト、`robots.txt`、`noindex`、`canonical`、`sitemap`、`hreflang`、OGP/Xカード、JSON-LD |
| `llms.txt` 監査 | `/llms.txt`・`/llms-full.txt` のHTTPステータス、Content-Type、Markdown見出し、内部リンク有効性 |
| 内部リンククロール (`--crawl`) | `robots.txt` 準拠の同一オリジンBFSクロールで4xx/5xxリンク切れ、2ホップ以上のリダイレクト、サイトマップ孤立ページを検出 |
| AIクローラー規則 | `OAI-SearchBot`、`PerplexityBot`、`Claude-SearchBot`、`Google-Extended`、`GPTBot` 等の許可・ブロック状況 |
| SNS・メッセンジャー共有診断 | Telegram、Discord (`theme-color`)、Threads/Meta、X、Slack、LinkedInのクローラー許可とHTTPS `og:image`検証 |
| Google検索 & AI流入 | Search Console多言語CSV（日本語・英語・韓国語・欧州言語対応）＋GA4/アクセスログのAIリファラー集計 |
| AI回答観測 & 競合比較 | エンジン別のブランド言及率、自社引用率、競合Share of Voice (SoV)、Citation Gap、Wilson 95%信頼区間 |
| Webhook通知 & ローカルMCP | Discord・Telegram・Slack通知 (`--notify-*` / `--notify-on`)、前後差分比較 (`compare`)、ゼロ依存 stdio MCP (`mcp`) |

```sh
# Discord / Telegram / Slack へ診断サマリーを自動通知
search-visibility https://example.org/ --crawl --notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn --lang en
search-visibility https://example.org/ --crawl --notify-telegram "$TG_BOT_TOKEN:$TG_CHAT_ID" --notify-on fail --lang en
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-on always --lang en
```

## AIエージェントへの依頼プロンプト例

[Agent Skills](https://agentskills.io)（`npx skills add shaul1991/search-visibility -s seo-orchestrator -a claude-code -a codex -y`）またはローカルMCPサーバーを接続したあと、そのまま貼り付けて使えます。

```text
search-visibility で https://example.com を診断し、FAIL と WARN を優先順位順にまとめてください。
このリポジトリで修正できるメタタグ・canonical・robots.txt・JSON-LD の問題があれば修正し、再度診断して通過を確認してください。
```

```text
search-visibility https://example.com --crawl --max-pages 40 --lang en を実行して、
リンク切れ(4xx/5xx)・リダイレクトチェーン・サイトマップ孤立ページ・llms.txt の問題箇所をコードベースから特定し修正案を出してください。
```

## ローカルMCPサーバー設定

Node.js 18+ で `search-visibility mcp --lang en` を起動できます（提供ツール: `audit_url`, `audit_site`, `compare_reports`, `analyze_observations`）。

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

詳細な設定リファレンス・各プラットフォームガイド・12種類のAgent Skills一覧は [English README](README.md) または [한국어 README](README.ko.md) をご覧ください。

## ライセンス

[MIT License](LICENSE) · [公式ポリシー出典一覧](REFERENCES.md) · [貢献ガイド](CONTRIBUTING.md)

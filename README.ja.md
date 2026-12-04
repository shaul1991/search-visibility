# <img src="docs/assets/logo.png" alt="Search Visibility logo" width="36" align="center" /> Search Visibility

[English](README.md) · [한국어](README.ko.md) · **日本語** · [Español](README.es.md) · [简体中文](README.zh.md) · **[無料Webチェックリストを試す ↗](https://search-visibility.js.org/?lang=ja)**

Search Visibility は、AI検索での可視性（GEO・AEO）と技術SEOを監査するオープンソースのCLI兼MCPサーバーです。AIクローラーに適用されるrobots.txtの規則、任意の `llms.txt`、インデックス登録の指示、JSON-LDを点検し、Google Search Consoleの実績と記録したAI回答の引用を確認できます。

> **インストール不要で10秒テスト**: [https://search-visibility.js.org/?lang=ja](https://search-visibility.js.org/?lang=ja) に公開URLを入力すると、リアルタイムチェックリストに加えて検索・AI・SNSクローラーを **On/Off トグル** し、`robots.txt` 変更ルール付きの **AIエージェント向け修正プロンプト** をすぐにコピーできます。

![Search Visibility HTMLレポートプレビュー](docs/assets/report-en.png)

## 1分クイックスタート

Node.js 18以降が必要です。`npx` はnpmで公開されているCLIを実行します。URLを監査対象のページに置き換えてください。

```sh
# 単一URLまたはサイトマップ自動検出で診断
npx search-visibility https://example.org/ --lang en
```

Claude Codeで同じ監査ツールを使うには、ローカルMCPサーバーを登録します。

```sh
claude mcp add search-visibility -- npx -y search-visibility mcp --lang en
```

[Codex・Cursorの設定](#ローカルmcpサーバー設定)

```sh
# 内部リンクBFSクロール（リンク切れ・リダイレクトチェーン・孤立ページ検出）
npx search-visibility https://example.org/ --crawl --max-pages 40 --lang en

# 繰り返し計測用の設定ファイルを生成して前後比較
npx search-visibility init --lang en
npx search-visibility ./visibility.config.json --out before --lang en
npx search-visibility ./visibility.config.json --out after --lang en
npx search-visibility compare before/report.json after/report.json --out comparison --lang en
```

## 主な機能

| 機能 | 確認できる内容 |
| --- | --- |
| 技術SEO診断 | HTTPリダイレクト、`robots.txt`、`noindex`、`canonical`、`sitemap`、`hreflang`、OGP/Xカード、JSON-LD |
| `llms.txt` 監査 | `/llms.txt`・`/llms-full.txt` のHTTPステータス、Content-Type、Markdown見出し、内部リンク有効性。両ファイルは任意です。Google検索はAI機能を含め、`llms.txt` を使用しません。 [Google検索ガイド](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide?hl=ja) |
| 内部リンククロール (`--crawl`) | `robots.txt` 準拠の同一オリジンBFSクロールで4xx/5xxリンク切れ、2ホップ以上のリダイレクト、サイトマップ孤立ページを検出 |
| CI ゲート (`--fail-on`) | 選択したインデックス、canonical、AI 検索クローラーのルールをデプロイ前に確認 |
| AIクローラーのrobots.txtチェック | `OAI-SearchBot`、`PerplexityBot`、`Claude-SearchBot`、`Google-Extended`、`GPTBot`、`Kimi-SearchBot`、`Kimi-User`、`KimiBot` などに適用される規則 |
| SNS・メッセンジャー共有診断 | Telegram、Discord (`theme-color`)、Threads/Meta、X、Slack、LinkedInのクローラー許可とHTTPS `og:image`検証 |
| Google検索 & AI流入 | Search Console多言語CSV（日本語・英語・韓国語・欧州言語対応）＋GA4/アクセスログのAIリファラー集計 |
| AI回答観測 & 競合比較 | エンジン別のブランド言及率、自社引用率、競合Share of Voice (SoV)、Citation Gap、Wilson 95%信頼区間 |
| Webhook通知 & ローカルMCP | Discord・Telegram・Slack通知 (`--notify-*` / `--notify-on`)、前後差分比較 (`compare`)、ゼロ依存 stdio MCP (`mcp`) |
| Chrome拡張機能 (MV3) | 現在のタブ（`localhost`含む）や**ドラッグ選択したURL・リンク右クリック**を1クリック診断・クローラーOn/Offトグル・AI修正プロンプトコピー（[`extension/`](extension/)） |
| ブラウザ・MCPでのレポート取り込み | ブラウザまたは MCP の `build_report` で実測データからレポートを作成。[Webの取り込み画面](https://search-visibility.js.org/import/)や拡張機能で保存したレポートを1つ開くか、2つ比較。ファイルはブラウザ内で処理 |

```sh
# Discord / Telegram / Slack へ診断サマリーを自動通知
search-visibility https://example.org/ --crawl --notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn --lang en
search-visibility https://example.org/ --crawl --notify-telegram "$TG_BOT_TOKEN:$TG_CHAT_ID" --notify-on fail --lang en
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-on always --lang en
```

## ルールを選択して CI ゲートを実行

プレビューサーバーを起動して、デプロイ前に診断します。

```sh
npx search-visibility http://127.0.0.1:4321 --ci \
  --fail-on noindex,missing-canonical,blocked-ai-bots --format markdown --lang en
```

- `noindex` は、インデックス登録を意図したページで既知の検索クローラーに適用される `noindex` または `none` の指示を確認します。URL を直接指定するとインデックス登録を意図したページとして扱います。設定ファイルでは `expectIndexable: true` を指定し、意図的に除外するページを `intentionallyExcluded` に追加します。インデックス登録の意図が未指定の場合は未確認になり、意図した除外はチェックを省略します。
- `missing-canonical` は、HTML の `<head>` と HTTP `Link` ヘッダーの両方に canonical 宣言がないかを確認します。宣言の欠落を確定するには両方を観測する必要があります。無効な宣言は別の診断項目に表示します。
- `blocked-ai-bots` は、最終 URL で既知の AI 検索クローラーをブロックする robots.txt のルールを確認します。学習用、ユーザーリクエスト用、グラウンディング用のクローラーは対象外です。

設定ファイルの `"failOn": ["noindex", "blocked-ai-bots"]` で、CLI と MCP の `build_report` に同じポリシーを適用できます。コマンドラインの `--fail-on` で、その実行に適用するポリシーを指定します。

Web チェックリストと Chrome 拡張機能の CI ゲートで同じルールを選択できます。Web 診断 API（`/api/audit`）はクエリパラメーター `failOn=noindex,blocked-ai-bots` を受け取ります。MCP の `audit_url` と `audit_site` は任意の `failOn` 配列を受け取ります。`audit_url` でインデックス登録を意図したページの `noindex` を調べるには `expectIndexable: true` も指定します。

ブラウザの取り込み画面では設定にある対象ページを取得できないため、そのページのポリシーの検証には CLI または MCP を使います。robots.txt を読み取れない場合、HTML が途中で切れた場合、レスポンスヘッダーを観測できない場合は、選択したチェックが未確認になることがあります。拡張機能の現在のタブでは DOM のブロック指示を確認できます。ヘッダーに指示がないことの確認には HTTP レスポンスの診断が必要です。 [経路ごとの対応範囲と制限](docs/channel-parity.md)

終了コードは、選択したルールの違反なく完了した場合は `0`、違反は `1`、入力・収集・書き込みのエラーやゲートの未確認は `2` です。すべての FAIL を対象にするには、ルールポリシーを指定せず `--ci` を実行するか、従来の `--fail-on-findings` を使います。通常どおり `report.json` と `index.html` を出力します。機械処理用のサマリーには `--format json`、GitHub Actions のステップサマリーには `--format markdown` を使えます。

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

## 判定ルール

- **robots.txt** の規則は最終URLのパスとクエリに適用します。robots.txt を読み取れない場合（429・5xx・タイムアウト・ネットワークエラー）、クローラーのアクセスは**未確認**であり「許可」とは表示しません。Webチェックリストと拡張機能はトグルを非表示にし、AIプロンプトも robots.txt の変更を指示しません。JSONは `"decision": "unknown"`、`"allowed": null` です（Web APIはこれらのボットを `crawlerMatrix` ではなく `crawlerUnverified` に入れます）。404 では文書化された「制限規則なし」の根拠を表示します。
- **Kimi・DeepSeek**。`Kimi-SearchBot`（検索）と `Kimi-User`（ユーザーの要求）をブロックする規則は WARN です。Kimi によると、ユーザーの要求には robots.txt が直接適用されない場合があります。学習用の `KimiBot` のブロックは INFO です。DeepSeek の検索ドキュメントにはクローラー名と robots.txt の扱いの記載がないため、アクセス可否を判定できません。
- **インデックス拒否**（robots メタ・`X-Robots-Tag` の `noindex`・`none`・期限を過ぎた `unavailable_after`。解釈できない日付は判定しません）は、対象ボット・出所・指示値とともにスコアの上に表示します。意図的に除外するページは `intentionallyExcluded`、`--expect-excluded`、またはWeb・拡張機能のチェックボックスで指定します。拡張機能の現在タブ診断では HTTP ステータスとヘッダーは未観測と表示します。結果が非常に多い場合は、拒否の根拠を50件、JSON-LD ブロックの詳細を200件まで表示し、省略した件数を示します。
- **JSON-LD** はブロックごとに、構文エラー、`@type` なし、必須プロパティ不足、検査したプロパティの確認、詳細検査未対応を区別します。合格は列挙したプロパティの範囲のみを意味します。
- **hreflang** は HTML、HTTP `Link` ヘッダー、XMLサイトマップの宣言を認め、コード・自己参照・戻りリンク・競合を検査します。収集範囲外の対象は未確認、`x-default` の欠如は任意の案内です。
- **`compare`** は Search Console と AI の結果に比較可能・条件相違・条件未確認を表示し、条件が異なるか欠けていれば理由とともに `delta: null` を返します。Search Console はプロパティ・レポート・検索タイプ・集計単位・タイムゾーン・フィルタと、同じ長さで重ならない完了した期間が必要です。AI回答は質問原文・エンジン・`mode`・`locale`・`region`・`run` が同じものを対にします。サイトの FAIL・WARN の増減は、同じページ・インデックス目標・規則バージョンで robots.txt を読み取れた場合のみ計算します。
- **すべての経路で同じ判定**を使います。CLI・MCP・Webチェックリスト・拡張機能は同じクローラー一覧を同じレベルで検査し（例: Googlebot のブロックは FAIL）、robots.txt は先頭 500 KiB（Google の文書化された上限）まで読み、コピーする確認コマンドの URL は引用符で囲みます。観測できない項目は画面に表示します（[経路ごとの対応範囲と制限](docs/channel-parity.md)、英語）。`compare` が比較しない入力は `notCompared` に一覧表示します。

詳しくは（英語）: [判定ルール](docs/page-signals.en.md) · [Search Console](docs/search-console.en.md) · [AI比較](docs/ai-comparison.en.md) · [多言語URL](docs/localized-pages.en.md)

## 検索コンソールの実測データを取り込む

いずれもご自身で用意するローカルファイルで、アカウントへのログインはありません。1つの入力だけでもレポートを作成できます。

| 設定キー | 入力 | 確認できる内容 |
| --- | --- | --- |
| `urlInspection` | 保存した Google URL Inspection API の応答 | 現在の canonical（HTML・ヘッダー）と Google の最後の観測の照合。[ガイド](docs/url-inspection.en.md) |
| `googleAiPerformance` | 生成AIパフォーマンス CSV | ウェブ合計と分けたAI表示回数。クリックとCTRは提供なし。[ガイド](docs/google-ai.en.md) |
| `bingAiPerformance` | AI Performance の記録 JSON | Total Citations とクエリ別 Citation Share、それぞれの分母。[ガイド](docs/bing-ai.en.md) |
| `naverSearchAdvisor` | Naver Search Advisor の記録 JSON | クロールエラーと推移、インデックス指標、ウェブ検索の表示・クリック、次の確認項目。[ガイド](docs/korea-search.en.md) |

```sh
git clone https://github.com/shaul1991/search-visibility && cd search-visibility
npm run visibility -- examples/url-inspection/config.json --lang en
npm run visibility -- examples/google-ai/performance.config.json --lang en
npm run visibility -- examples/bing-ai/performance.config.json --lang en
npm run visibility -- examples/korea-search/advisor-blocked.config.json --lang en
```

CLIとHTMLレポートは英語（`--lang en`）と韓国語に対応しています。

**コマンドラインを使わない場合:** [Webの取り込み画面](https://search-visibility.js.org/import/)または拡張機能のポップアップから取り込み画面を開きます。保存した `report.json` を1つ選ぶかドロップするとレポートを開けます。2つ追加すると前後を比較できます。CLI の `--crawl` レポートには、記録されたリンク切れ、リダイレクト、クロールで到達しなかったサイトマップ URL が表示されます。新しく作成するには、設定ファイルと参照先のファイルを追加するか、書き出しファイルごとに種類を選びます。ファイルはブラウザ内でのみ読み取り、アップロードしません。この画面は `targets`・`sitemap` のページを診断しないため、ページ診断と現在の URL との照合は CLI か MCP で実行してください。AI ツールからは同じ設定とファイル内容を MCP の `build_report` に渡します。

## ローカルMCPサーバー設定

[![Glama で Search Visibility サーバーを見る](https://glama.ai/mcp/servers/shaul1991/search-visibility/badges/score.svg)](https://glama.ai/mcp/servers/shaul1991/search-visibility)

Node.js 18+ で `npx -y search-visibility mcp --lang en` を起動できます（提供ツール: `audit_url`, `audit_site`, `build_report`, `compare_reports`, `analyze_observations`）。

Cursor では以下を `.cursor/mcp.json` に追加し、サーバーの設定に `"type": "stdio"` を指定します。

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

Codex には次のコマンドで登録します。

```sh
codex mcp add search-visibility -- npx -y search-visibility mcp --lang en
```

詳細な設定リファレンス・各プラットフォームガイド・12種類のAgent Skills一覧は [English README](README.md) または [한국어 README](README.ko.md) をご覧ください。

## ライセンス

[MIT License](LICENSE) · [公式ポリシー出典一覧](REFERENCES.md) · [貢献ガイド](CONTRIBUTING.md)

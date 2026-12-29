# <img src="docs/assets/logo.png" alt="Search Visibility logo" width="36" align="center" /> Search Visibility

[English](README.md) · [한국어](README.ko.md) · **日本語** · [Español](README.es.md) · [简体中文](README.zh.md) · **[無料Webチェックリストを試す ↗](https://search-visibility.js.org/?lang=ja)**

Search Visibility は、AI検索での可視性（GEO・AEO）と技術SEOを監査するオープンソースのCLI兼MCPサーバーです。AIクローラーに適用されるrobots.txtの規則、任意の `llms.txt`、インデックス登録の指示、JSON-LDを点検し、Google Search Consoleの実績と記録したAI回答の引用を確認できます。

> **インストール不要で10秒テスト**: [https://search-visibility.js.org/?lang=ja](https://search-visibility.js.org/?lang=ja) に公開URLを入力すると、リアルタイムチェックリストに加えて検索・AI・SNSクローラーを **On/Off トグル** し、`robots.txt` 変更ルール付きの **AIエージェント向け修正プロンプト** をすぐにコピーできます。

![Search Visibility HTMLレポートプレビュー](docs/assets/report-en.png)

ウェブ版では同意した場合のみ、ランダムなブラウザーIDで訪問、手動診断、レポートのダウンロード、プロンプトのコピー、GitHubへのクリックを30日間集計します。統計にはURLやIPを保存しません。チェックを外すと共有は停止します。

## 最適化ラボ

監査結果に優先作業を最大3件、根拠と再確認手順付きで表示します。ウェブと拡張機能で下書きを生成してメタデータの変更案を確認できます。拡張機能では alt がない画像と見出し階層の飛びを30秒間強調できます。

取り込み画面の最適化ラボでURLとHTMLまたは[サンプル](examples/demo/lab.json)を読み込み、質問、競合の引用、基準情報、検索実績を調べます。以前のレポートを追加して公開前後を比較できます。関連する文は確認候補で、指標は引用率を予測しません。

```sh
node skills/seo-orchestrator/scripts/visibility.mjs lab examples/demo/lab.json --html > lab.html
```

MCP · `visibility_lab` → `{ "input": { "pages": [{ "url": "https://example.org/", "html": "<h1>Example</h1>" }] } }`

Git 管理の静的 HTML は `search-visibility review-pr page.html https://example.org/` で差分を確認します。対象を確認して `--approve <preview-hash>` を追加すると新しいブランチをプッシュし、GitHub の下書き PR を作成します。

## 1分クイックスタート

Node.js 18以降が必要です。`npx -y` はインストールの確認なしで npm に公開されている CLI を実行します。URLを監査対象のページに置き換えてください。CLI の出力は英語（`--lang en`）と韓国語に対応し、`--lang` を省略したレポートは韓国語（または設定ファイルの `locale`）になります。

```sh
# 単一URLまたはサイトマップ自動検出で診断
npx -y search-visibility https://example.com --lang en
```

Claude Codeで同じ監査ツールを使うには、ローカルMCPサーバーを登録します。

```sh
claude mcp add search-visibility -- npx -y search-visibility mcp --lang en
```

[Codex・Cursorの設定](#ローカルmcpサーバー設定)

`npx -y search-visibility --version` はインストールされたバージョンを表示します。URL を付けずに `npx -y search-visibility` を実行すると、診断・`mcp`・`--init-monitor`・`--help`・`--version` の例をまとめたクイックスタートを表示し、終了コード 2 で終わります。`--lang` がない場合、クイックスタートと `--help` は `LC_ALL`、`LC_MESSAGES`、`LANG` のうち最初に設定されている値が `ko` で始まれば韓国語、それ以外は英語で表示されます。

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
| 技術SEO診断 | HTTPリダイレクト、`robots.txt`、`noindex`、`canonical`、`sitemap`、`hreflang`、OGP/Xカード、JSON-LD、画像の alt |
| `llms.txt` 監査 | 任意の Markdown インデックス `/llms.txt` と、ドキュメントをまとめた任意の `/llms-full.txt`（`s` を含む）を確認します。直接の HTTP 404・410 は INFO、HTTP 200 で HTML を返す場合は FAIL、HTTP 403 ではファイルの有無は未確認です。Google 検索は AI 機能を含め、これらのファイルを使用しません。 [インデックスの提案](https://llmstxt.org/) · [ドキュメントの一括公開](https://www.mintlify.com/docs/ai/llmstxt#llms-full-txt) · [Google 検索ガイド](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide?hl=ja#mythbusting) |
| 内部リンククロール (`--crawl`) | `robots.txt` 準拠の同一オリジンBFSクロールで4xx/5xxリンク切れ、2ホップ以上のリダイレクト、サイトマップ孤立ページを検出 |
| CI ゲート (`--fail-on`) | 選択したインデックス、canonical、AI 検索クローラーのルールをデプロイ前に確認（PR ゲートは `--init-ci`、GitHub Actions の週次診断・履歴・推移ダッシュボード・任意の通知と BYOK プローブは `--init-monitor`。[週次モニタリング](#週次モニタリング---init-monitor)を参照） |
| 検索・AIクローラーのrobots.txtチェック | `Googlebot`（Yahoo! JAPAN含む）、`Bingbot`、`Yeti`、`Baiduspider`、`360Spider`、`YisouSpider`、`YandexBot`、`Qwantbot`、`OAI-SearchBot`、`PerplexityBot`、`Claude-SearchBot`、`Google-Extended`、`GPTBot`、`Kimi-SearchBot` などの規則と `baidu-site-verification`・`yandex-verification` を含む所有確認メタ |
| SNS・メッセンジャー共有診断 | Telegram、Discord (`theme-color`)、Threads/Meta、X、Slack、LinkedIn、LINE (`Linespider`)、はてなブックマーク (`HatenaBookmark`)、WhatsApp、Bluesky (`Bluesky Cardyb`) のクローラー許可とHTTPS `og:image`検証 |
| Google検索 & AI流入 | Search Console多言語CSV（日本語・英語・韓国語・欧州言語対応）＋GA4/アクセスログのAIリファラー集計 |
| AI回答観測 & 競合比較 | エンジン別のブランド言及率、自社引用率、競合Share of Voice (SoV)、Citation Gap、Wilson 95%信頼区間。韓国語のブランド名は助詞が付いた形（`가온에서는`）も言及として数え、`가온누리` のような別の名前は除外 |
| Webhook通知 & ローカルMCP | Discord・Telegram・Slack通知 (`--notify-*` / `--notify-on`)、前後差分比較 (`compare`)、ゼロ依存 stdio MCP (`mcp`) |
| ホワイトラベル HTML レポート（CLI） | 診断・`render`・保存レポートの `--output` に `--brand-name`・`--brand-logo`・`--accent-color` を適用し、ブラウザーの印刷で A4 PDF に保存。[詳細](#ホワイトラベルレポート) |
| Chrome拡張機能 (MV3) | 現在のタブ（`localhost`含む）や**ドラッグ選択したURL・リンク右クリック**を1クリック診断・SNSカードプレビュー（X・LinkedIn・Slack・Discord・KakaoTalk）・Markdownコピーと A4 印刷向け HTML 出力（ホワイトラベルなし）・スナップショット差分・ボットビュー（生SSR vs DOM）比較・AI引用クリッパー（AI回答を検出したときだけクリップし、APIキー不要で `observations.config.json` を出力）＆プロンプトプレイリスト（Perplexity・ChatGPT・Google・Naver）・監視YAML（`--init-monitor`）＆ライブSVGバッジコピー・ローカル/固定ドメインバッジ通知・クローラーOn/Offトグル・フレームワーク対応AI修正プロンプト。[GitHub Release の ZIP でインストール](#chrome拡張機能のインストール) |
| ブラウザ・MCPでのレポート取り込み | ブラウザまたは MCP の `build_report` で実測データからレポートを作成。[Webの取り込み画面](https://search-visibility.js.org/import/)や拡張機能で保存したレポートを1つ開くか、最大10件を比較。ファイルはブラウザ内で処理 |

```sh
# Discord / Telegram / Slack へ診断サマリーを自動通知
search-visibility https://example.org/ --crawl --notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn --lang en
search-visibility https://example.org/ --crawl --notify-telegram "$TG_BOT_TOKEN:$TG_CHAT_ID" --notify-on fail --lang en
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-on always --lang en
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-baseline previous/report.json --lang en
```

`--notify-baseline` に以前の診断の `report.json` を渡すと、新しい問題と解決した問題の名前とページをそれぞれ最大5行で通知します。読み取れなかったページの問題は解決済みとして数えません。以前のレポートにないページは別に示し、その問題を新しい問題として数えません。診断ルールのバージョンや言語が異なるレポートとは比較しません。

## Chrome拡張機能のインストール

最新の拡張機能は GitHub Release の ZIP からインストールします。

1. [`search-visibility-chrome-extension.zip`](https://github.com/shaul1991/search-visibility/releases/latest/download/search-visibility-chrome-extension.zip) をダウンロードし、新しいフォルダーに展開します。フォルダーの最上位に `manifest.json` があります。
2. `chrome://extensions` を開き、**デベロッパー モード**をオンにします。
3. **パッケージ化されていない拡張機能を読み込む**（Load unpacked）をクリックし、展開したフォルダーを選びます。

ZIP でインストールした拡張機能は自動更新されません。新しい GitHub リリースがあるとポップアップに更新リンクが表示されます。新しい ZIP でフォルダーの中身を置き換え、拡張機能カードの再読み込みボタンを押してください。Chrome ウェブストアの掲載版はストアの審査を経て更新されるため、最新リリースより反映が遅れる場合があります。

- **プロンプトプレイリスト。** ポップアップに質問を最大30件保存し、Perplexity・ChatGPT・Google・Naver を新しいタブで開きます。Google のリンクは通常の検索なので、AI による概要が必ず表示されるとは限りません。
- **AI引用クリッパー。** ChatGPT Search、Perplexity、Gemini、Claude、Microsoft Copilot、Google AI Mode、Google AI Overviews、Naver AI Briefing を認識します。ページで AI 回答の領域を検出したときだけクリップでき、検出できない場合は AI 回答が見つからないと表示してクリップボタンを出しません。引用 URL は回答領域内のリンクだけを集め、プラットフォーム自身のアプリ・ログイン・ポリシー・広告のリンクを除いて、1回のクリップにつき最大40件を保存します。回答のないチャット AI の画面では、選択した回答テキストとその中のリンクだけをクリップします。
- **書き出し。** 書き出しボタンは、ポップアップで入力したブランド名と自社ドメイン（このブラウザーにのみ保存）を含む `observations.config.json` をダウンロードします。[取り込み画面](https://search-visibility.js.org/import/)で開くか（ブランドが空なら入力を求めます）、`npx -y search-visibility observations.config.json --lang en` で分析します。CLI ではファイルにブランドが必要です。
- **ライブSVGバッジ。** Web チェックリストと拡張機能でコピーするバッジ Markdown は Worker の API `https://search-visibility-web.shaul1991.workers.dev/api/badge.svg?url=<エンコードした URL>` を使い、URL の認証情報・クエリ・`#` 以降を取り除きます。`search-visibility.js.org` は静的サイトで `/api/` パスはありません。診断 API（`/api/audit?url=`）も Worker 側にあります。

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

Web チェックリストと Chrome 拡張機能の CI ゲートで同じルールを選択できます。Web 診断 API（`https://search-visibility-web.shaul1991.workers.dev/api/audit`）はクエリパラメーター `failOn=noindex,blocked-ai-bots` を受け取ります。MCP の `audit_url` と `audit_site` は任意の `failOn` 配列を受け取ります。`audit_url` でインデックス登録を意図したページの `noindex` を調べるには `expectIndexable: true` も指定します。

ブラウザの取り込み画面では設定にある対象ページを取得できないため、そのページのポリシーの検証には CLI または MCP を使います。robots.txt を読み取れない場合、HTML が途中で切れた場合、レスポンスヘッダーを観測できない場合は、選択したチェックが未確認になることがあります。拡張機能の現在のタブでは DOM のブロック指示を確認できます。ヘッダーに指示がないことの確認には HTTP レスポンスの診断が必要です。 [経路ごとの対応範囲と制限](docs/channel-parity.md)

終了コードは、選択したルールの違反なく完了した場合は `0`、違反は `1`、入力・収集・書き込みのエラーやゲートの未確認は `2` です。すべての FAIL を対象にするには、ルールポリシーを指定せず `--ci` を実行するか、従来の `--fail-on-findings` を使います。通常どおり `report.json` と `index.html` を出力します。機械処理用のサマリーには `--format json`、GitHub Actions のステップサマリーには `--format markdown` を使えます。

`--min-score 80` は共通の CI ルール3つから算出した100点満点の合格点を指定します。根拠が不足するとスコアは未確認です。ルールまたはスコアのゲートに `--format sarif` を使用できます。

`--ci --fail-on warning --ci-format github-annotations` で重要度とスコアを組み合わせます。デプロイポリシーの既定値は80点とエラーです。出力は `text` または `json` も選べます。`--init-ci` で既存ファイルを保持したまま `.github/workflows/search-visibility.yml` を生成します。 対象 URL はリポジトリ変数 `SEARCH_VISIBILITY_URL` に設定します。

`--crawl` を指定すると、CI ルールとスコアにはクロールで確認した HTML ページが最終 URL ごとに一度ずつ含まれます。ローカルディレクトリの再検査では、CLI が生成した HTML レポートをスキップします。

## 週次モニタリング (`--init-monitor`)

リポジトリの最上位で実行すると、毎週診断する GitHub Actions ワークフローを作成します。既存のファイルは上書きしません。

```sh
npx -y search-visibility --init-monitor --url https://example.com --lang en
```

コマンドは `.github/workflows/search-visibility-monitor.yml` を作成し、標準出力にはそのパスだけを出力します。次の手順は標準エラー出力に表示され、現在のフォルダーに `.git` がなければ警告します。GitHub はリポジトリ最上位のワークフローだけを実行するためです。Web チェックリストと Chrome 拡張機能の監視 YAML コピーも、診断した URL で同じワークフローを作ります。

- **診断 URL。** `--url` の値は既定の URL `SEARCH_VISIBILITY_DEFAULT_URL` として、オリジンとパスだけが入ります。認証情報・クエリ・`#` 以降は除外されます。リポジトリ変数 `SEARCH_VISIBILITY_URL`（Settings → Secrets and variables → Actions → Variables）があればそちらが優先されます。どちらもない場合、診断ステップがこの設定場所を案内して終了コード 2 で失敗します。
- **任意のシークレット。** `SLACK_WEBHOOK_URL` と `DISCORD_WEBHOOK_URL` は診断ステップの通知に使います。`OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`GEMINI_API_KEY`、`PERPLEXITY_API_KEY` は AI プローブのステップにだけ渡されます。このステップはリポジトリ最上位に `prompts.json`（`--probe` の形式）があるときだけ実行され、失敗しても実行全体は止まりません。プロバイダー API の呼び出しには費用がかかる場合があります。
- **権限。** `audit` ジョブは読み取り専用です（`contents: read`、認証情報を残さない checkout）。診断・任意のプローブ・ダッシュボードを実行し、`reports/` を保持期間1日の artifact として `commit` ジョブに渡します。`contents: write` を持つのは、レポートをコミットする `commit` ジョブだけです。push が 403 で失敗する場合は、Settings → Actions → General → Workflow permissions で Read and write permissions を許可し、ブランチ保護を確認してください。
- **バージョン固定。** すべての `npx` 呼び出しは、ファイルを生成したリリース（例: `search-visibility@1.11.0`）に固定されます。更新するにはファイル内の `@<バージョン>` をすべて置き換えます。
- **スケジュール。** 毎週月曜 00:00 UTC（`cron: "0 0 * * 1"`）に `--crawl` で診断します。すぐに実行するには Actions → Search Visibility Monitor → Run workflow、または `gh workflow run search-visibility-monitor.yml` を使います。
- **結果の見方。** 実行ごとに `reports/history/<日付>/` とダッシュボード `reports/dashboard/index.html` をコミットします。1回目はその回のレポートのコピー、2回目は2回分の前後比較、3回目からは直近最大10回の推移レポートになります。リポジトリにコミットされる静的 HTML なので、ローカルで開くか GitHub Pages で公開して確認します。
- **レポートの言語。** `--lang en` と `--lang ko` のみ対応です。`--lang` がない場合は、`LC_ALL`、`LC_MESSAGES`、`LANG` のうち最初に設定されている値が `ko` で始まれば韓国語、それ以外は英語です。Web と拡張機能の日本語・スペイン語・中国語の画面からコピーしたワークフローは英語のレポートを作ります。
- **費用。** 公開リポジトリで標準の GitHub ホストランナーを使う GitHub Actions は無料です。非公開リポジトリでは、プランに含まれる使用量から差し引かれます。[GitHub Actions の課金](https://docs.github.com/en/billing/concepts/product-billing/github-actions)（英語）

## レポートの書き出しと根拠の収集

```bash
npx search-visibility render before/report.json --output audit.html --lang en
npx search-visibility compare before/report.json middle/report.json after/report.json --output trend.html --lang en
npx search-visibility https://example.org --generate llms.txt,json-ld --out-dir drafts --lang en
npx search-visibility --probe prompts.json --dry-run --max-requests 8 --lang en
npx search-visibility --parse-logs 'logs/*.log.gz' --format nginx --lang en
```

- **HTML レポート。** `--output` は診断結果、保存したレポート、比較結果を単一のオフライン HTML に書き出します。2〜10件のレポートを比較できます。Web と拡張機能の取り込み画面でも、1件を開いたり、最大10件をローカルで比較したりできます。新しいクロールレポートには、内部リンクの発見ツリーと取得したページの確認結果が表示されます。
- **ファイルの下書き。** `llms.txt`、`llms-full.txt`、`json-ld`、`robots-ai`、`all` から選択します。ローカル HTML ディレクトリには `--site-url` で公開用の基準 URL を指定します。robots 下書きには `--robots-policy search=allow,training=block` などで方針を指定します。既存の出力ファイルを置き換える場合は `--force` を使います。反映前に内容を確認します。
- **AI クエリ収集。** `{"brand":"Example","domains":["example.org"],"prompts":["どのツールを検討すべきですか？"],"facts":{"価格":"無料"}}` のような JSON を用意します。ローカルプロセスは設定済みの `OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`GEMINI_API_KEY`、`PERPLEXITY_API_KEY` を使います。ドライランでリクエスト数とトークン推定を確認できます。実行結果の `observations.config.json` をブラウザーに取り込めます。引用、感情の推定、登録した事実との不一致は API 回答の確認に使えます。 `locale` と `region` は比較用の記録で、API の地域設定には使いません。[サンプルの質問](examples/probe/prompts.json)を参照してください。
- **クローラーログ。** `nginx`、`clf`、`cloudflare-json`、`vercel` に対応します。HTTP 403 を robots.txt のスナップショットと比較する場合は `--robots-file robots.txt --robots-url https://example.org/robots.txt` を同時に指定します。クローラーはログの User-Agent に基づく自己申告で分類します。Web と拡張機能の取り込み画面ではブラウザー内で分析します。

ローカル MCP は `render_report`、`compare_report_history`、`generate_geo_assets`、`probe_ai_answers`、`analyze_crawler_logs` を提供します。MCP のクエリ収集は既定でドライランです。

実行中の `probe_ai_answers` をキャンセルすると、残りの質問と再試行を停止します。処理中のリクエストはすでにプロバイダーに届いている場合があります。

`--html` は `report.html` または `comparison.html` を生成します。ファイル名は `--output` で指定します。対象引数なしの `--generate` は `--format llms|jsonld|all` を受け付け、既定の保存先は `./search-visibility-patches` です。ローカル HTML・Markdown からタイトル、説明、対応する構造化データを取得できます。クローラー方針の変更は `robots-ai-patch.txt` に確認用の差分として出力します。生成・ログ解析の `--out` で取り込み用の標準レポートを保存します。

プローブ設定では `prompts` の代わりに `queries` を使え、競合名は文字列でも指定できます。別の事実ファイルは `--facts facts.json` で指定します。HTTP 429 の再試行も `--max-requests` に含まれます。API キーなしでも、手動で記録した回答を取り込めます。

```sh
npx search-visibility --compare before/report.json after/report.json --html
npx search-visibility ./dist --site-url https://example.org/ --generate --format all --robots-policy search=allow,training=block --out reports/drafts
npx search-visibility --probe --prompts prompts.json --facts facts.json --dry-run --max-requests 8
npx search-visibility --parse-logs 'logs/*.log.gz' --format nginx --out reports/logs
npx search-visibility --merge-signals before/report.json --gsc pages.csv --ga4 landing.csv --out reports/merged
```

## ホワイトラベルレポート

CLI は、診断結果、`render`、`--output` で書き出す保存レポートの HTML にブランドを適用できます。

```sh
npx -y search-visibility https://example.com --lang en \
  --brand-name "Acme Agency" --brand-logo https://acme.example/logo.png --accent-color "#2563eb"
npx -y search-visibility render before/report.json --output client.html --brand-name "Acme Agency" --lang en
```

- `--brand-name <名前>` は上部にブランド名を表示します。タイトルと見出しには製品名の代わりに「SEO & AI Visibility Report」を使い、末尾に小さな「Powered by Search Visibility (MIT)」が残ります。
- `--brand-logo <https URL>` はロゴを追加します。レポートの CSP はロゴのオリジンの画像だけを許可し、レポートを開くとロゴのサーバーに画像が要求されます。
- `--accent-color <#hex>` はヘッダーの色を指定します。ヘッダーの文字色は、画面上で 4.5:1 以上のコントラストになるよう白か黒が選ばれます。
- 無効な値（https でない、認証情報を含む、またはホストがドメイン名・IPv4 アドレスでない（IPv6 など）ロゴ、hex でない色、空の名前）は警告を表示して無視します。`report.json` には検証済みのブランディングだけを保存します。ブランディング済みのレポートを `render` または再出力すると、指定したオプションだけが変わり、保存済みの名前・ロゴ・色は保持されます。
- A4 の PDF は、HTML をブラウザーで開き、印刷 → PDF に保存で作成します。印刷時のヘッダーは白い背景、濃い文字、アクセント色の上線になります。
- `compare` と `--compare` はブランディングに対応していません。ブランディングのオプションを付けるとファイルを作らず、終了コード 2 で終わります。ブランディングは各レポートを診断または `render` するときに適用してください。
- Web チェックリストと Chrome 拡張機能の HTML 出力にはブランディングのオプションがありません。取り込み画面は CLI の `report.json` に保存されたブランディングを表示し、プレビューの外部ロゴは読み込みを選んだときだけ表示します。

## MCP の連携レシピ

`check_ecosystem` でプロジェクトのファイルと Playwright・Google Analytics・GitHub の設定例を確認できます。Search Console の書き出し、または別途設定した信頼できる MCP を使います。`merge_external_signals` は実測の GSC・GA4 データを診断ページに結び付け、ブラウザーのキャプチャと静的な根拠を比較します。`generate_geo_patches` は確認用ファイルを保存し、`parse_bot_logs` はプロジェクトのログ1件をストリーミング処理します。MCP サーバーには2つのリソースと4つのプロンプトがあります。 [MCP 設定と連携例（英語）](docs/mcp-ecosystem.en.md)

## 商用ツールの作業をローカルで行う方法

CLI と取り込み機能はオープンソースです。BYOK でのモデル呼び出しや外部ホストには費用がかかる場合があります。以下の作業には自分で収集または提供したデータを使います。

| サービス | 作業 | Search Visibility の使い方 |
| --- | --- | --- |
| [Otterly.AI](https://help.otterly.ai/prompt-detail-analysis) | プロンプトと引用の追跡 | ローカル BYOK プローブ、または手動の観測を取り込み、条件のそろったサンプルを比較します。 |
| [Peec AI](https://help.peec.ai/article/what-is-share-of-voice-and-how-is-it-calculated) | 競合とのシェア・オブ・ボイス比較 | 対象ブランドを定義し、言及シェア、引用、感情の推定を比較します。 |
| [AthenaHQ](https://answers.athenahq.ai/athenahq-official-ai-search-visibility-platform-features) | 可視性と流入データの連携 | GSC・GA4 の書き出しをページ診断と結び付け、優先度の高い URL を確認します。 |
| [Profound](https://www.tryprofound.com/) | 診断から修正案の作成 | 回答を事実データと比較し、GEO の下書きを作成します。レビュー後に GitHub MCP を使います。 |
| [Semrush](https://www.semrush.com/kb/1626-ai-visibility-features) / [Ahrefs](https://ahrefs.com/brand-radar) | 競合プロンプトと引用ギャップの調査 | 自分で選んだ質問、引用 URL、実測データを使います。範囲は入力サンプルに依存します。 |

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

- **項目別ヘルプ。** Web チェックリスト、HTML レポート、Chrome 拡張機能のポップアップで、項目や指標の横にある `?` を開くと、確認の対象、利用するサービス、確認先が分かります。CLI・MCP の JSON では、診断項目の `checkId` から `checkHelp` の説明と、用意されている参照リンクを参照できます。チェックリストと CI のスコアは、観測した項目に基づいて Search Visibility が算出します。
- **ページへのアクセス。** 最終レスポンスが HTTP エラーを返すか、既知のアクセス確認画面が検出された場合、ページ内容のチェックと総合スコアは未確認になります。観測したページの HTTP ステータスと、別途取得した robots.txt・`llms.txt` の根拠は引き続き表示します。Web と拡張機能の AI 修正プロンプトでは、まずアクセスを確認するよう案内します。そのページの CI ルールは未確認で、`--fail-on error` のように重大度を指定したポリシーは、観測した HTTP アクセスエラーで失敗する場合があります。拡張機能の現在のタブ診断では DOM 上の確認画面の兆候を検出でき、ページの HTTP ステータスとレスポンスヘッダーは未観測と表示します。
- **robots.txt** の規則は最終URLのパスとクエリに適用します。robots.txt を読み取れない場合（429・5xx・タイムアウト・ネットワークエラー）、クローラーのアクセスは**未確認**であり「許可」とは表示しません。Webチェックリストと拡張機能はトグルを非表示にし、AIプロンプトも robots.txt の変更を指示しません。JSONは `"decision": "unknown"`、`"allowed": null` です（Web APIはこれらのボットを `crawlerMatrix` ではなく `crawlerUnverified` に入れます）。404 では文書化された「制限規則なし」の根拠を表示します。
- **Kimi・DeepSeek**。`Kimi-SearchBot`（検索）と `Kimi-User`（ユーザーの要求）をブロックする規則は WARN です。Kimi によると、ユーザーの要求には robots.txt が直接適用されない場合があります。学習用の `KimiBot` のブロックは INFO です。DeepSeek の検索ドキュメントにはクローラー名と robots.txt の扱いの記載がないため、アクセス可否を判定できません。
- **インデックス拒否**（robots メタ・`X-Robots-Tag` の `noindex`・`none`・期限を過ぎた `unavailable_after`。解釈できない日付は判定しません）は、対象ボット・出所・指示値とともにスコアの上に表示します。意図的に除外するページは `intentionallyExcluded`、`--expect-excluded`、またはWeb・拡張機能のチェックボックスで指定します。拡張機能の現在タブ診断では HTTP ステータスとヘッダーは未観測と表示します。結果が非常に多い場合は、拒否の根拠を50件、JSON-LD ブロックの詳細を200件まで表示し、省略した件数を示します。
- **画像**: 画像の数と、`alt` 属性がない画像の数を表示します。空の `alt` は装飾用を示すため、不足として数えません。メニューやフッターに文字が多くても、本文が画像中心で文字が少ない場合は警告します。CSS の背景画像は確認しません。
- **JSON-LD** はブロックごとに、構文エラー、`@type` なし、必須プロパティ不足、検査したプロパティの確認、詳細検査未対応を区別します。合格は列挙したプロパティの範囲のみを意味します。
- **hreflang** は HTML、HTTP `Link` ヘッダー、XMLサイトマップの宣言を認め、コード・自己参照・戻りリンク・競合を検査します。収集範囲外の対象は未確認、`x-default` の欠如は任意の案内です。
- **同じタイトル・説明**: 1回の実行で複数のページを診断すると（`targets`、サイトマップ、`audit_site`）、同じサイトのインデックス対象ページのうちタイトルまたは説明が同じものに WARN を表示し、該当する他のページを列挙します。インデックス除外ページ、診断に失敗したページ、言語版、canonical が別の URL を指すページは比較しません。ホストだけが異なる canonical（ステージング環境のコピーなど）はそのページ自身とみなします。EUC-KR など UTF-8 以外のページで文字化けしたタイトルと説明は比較しません。1ページの診断（Webチェックリスト、拡張機能、`audit_url`）と `--crawl` の実行では比較しません。
- **サイトマップ** はCLIとMCPで1件あたり展開後50 MiBまで読み取り、合計100 MiBを読んだ時点で残りは読みません。オリジンが異なる、またはURLが正しくないためスキップしたサイトマップは、理由とともにレポートの警告に表示します。Webhook通知では、読み取れなかったサイトマップをFAILとして数えます。応答しないサーバーもFAILですが、ツールの時間切れで読み終えられなかったサイトマップはレポートの警告にのみ表示します。
- **`compare`** は Search Console と AI の結果に比較可能・条件相違・条件未確認を表示し、条件が異なるか欠けていれば理由とともに `delta: null` を返します。Search Console はプロパティ・レポート・検索タイプ・集計単位・タイムゾーン・フィルタと、同じ長さで重ならない完了した期間が必要です。AI回答は質問原文・エンジン・`mode`・`locale`・`region`・`run` が同じものを対にし、韓国語名の言及集計ルールが異なるバージョンのレポートとは増減を計算しません。サイトの FAIL・WARN の増減は、同じページ・インデックス目標・規則バージョンで robots.txt を読み取れた場合のみ計算します。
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

**コマンドラインを使わない場合:** [Webの取り込み画面](https://search-visibility.js.org/import/)または拡張機能のポップアップから取り込み画面を開きます。保存した `report.json` を1つ選ぶかドロップするとレポートを開けます。最大10件まで比較できます。CLI の `--crawl` レポートには、記録されたリンク切れ、リダイレクト、クロールで到達しなかったサイトマップ URL が表示されます。新しく作成するには、設定ファイルと参照先のファイルを追加するか、書き出しファイルごとに種類を選びます。ファイルはブラウザ内でのみ読み取り、アップロードしません。この画面は `targets`・`sitemap` のページを診断しないため、ページ診断と現在の URL との照合は CLI か MCP で実行してください。AI ツールからは同じ設定とファイル内容を MCP の `build_report` に渡します。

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

// 자료로 보고서를 만들고 저장한 report.json을 열거나 비교한다. 웹 가져오기 화면과 확장이 함께 쓴다.
// 파일은 이 브라우저에서만 읽어 어디에도 보내지 않으며, 판정과 보고서는 CLI와 같은 공용 모듈이 만든다.
// 한 폴더(extension/, import/lib/)에 복사해 읽으므로 옆의 모듈만 가져온다.
import { labPanel } from "./lab-ui.mjs";
import { parseGoogleAiPerformance } from "./ai-performance.mjs";
import { parseAiReferrals } from "./ai-referrals.mjs";
import { t, withLocale } from "./locale.mjs";
import { CONFIG_KEYS, buildReport, configFileReferences } from "./report-input.mjs";
import { parseSearchPerformance } from "./search-performance.mjs";
import { compareHistory, compareReports, MAX_HISTORY_REPORTS, renderComparison, renderHistory } from "./visibility-comparison.mjs";
import { html as escHtml, renderReport, renderSavedReport } from "./visibility-report.mjs";
import { buildPortfolioSummary, PORTFOLIO_COPY, renderPortfolioTable } from "./popup-export.mjs";
import { isClipperExport, needsClipBrand, normalizeClipDomains } from "./citation-clipper.mjs";

// CLI와 같은 파일당 상한.
export const MAX_FILE_BYTES = 16 * 1024 * 1024;
export const UI_LANGS = ["en", "ko", "ja", "es", "zh"];
// 자료 종류의 이름은 설정 키와 같다.
export const FILE_TYPES = ["config", "searchConsole", "googleAiPerformance", "bingAiPerformance", "naverSearchAdvisor", "urlInspection", "observations", "aiReferrals", "report", "ignore"];
const SINGLE_INPUTS = ["searchConsole", "googleAiPerformance", "bingAiPerformance", "naverSearchAdvisor", "observations", "aiReferrals"];

export const IMPORT_COPY = {
  en: {
    title: "Import & compare",
    intro: "Build a report from export files, open a saved report, or compare up to ten reports.",
    privacy: "Files are read in this browser and are not uploaded.",
    back: "Back to the checklist",
    language: "Language",
    filesTitle: "Files",
    filesLabel: "Add files",
    filesHelp: "Choose or drop files here. Open one report.json or compare up to ten. For a new report, add a CLI config with its referenced files or individual exports. Up to 16 MiB per file.",
    selected: "Selected files",
    none: "No files selected.",
    reading: "Reading files…",
    typeFor: "Type of {name}",
    remove: "Remove",
    removeFile: "Remove {name}",
    clear: "Remove all",
    settingsTitle: "Settings",
    brand: "Brand name",
    domains: "Owned domains",
    domainsHelp: "Separate with commas, e.g. example.org, blog.example.org",
    manualHelp: "Search query conditions, brand aliases, owned URL prefixes and competitors need a CLI config file. Without query conditions, comparisons withhold Search Console changes.",
    configHelp: "The config file provides the brand, domains and query conditions. Files are matched to it by name.",
    clipBrandHelp: "This file came from the AI Citation Clipper without a brand (or with the placeholder “My Brand”). Enter the brand and owned domains to measure before creating the report.",
    brandHelp: "This config has AI answer observations but no brand. Enter the brand name and owned domains to measure before creating the report.",
    reportLang: "Report language",
    reportLangHelp: "Reports are available in Korean and English.",
    runTitle: "Run",
    before: "Before",
    after: "After",
    generatedAt: "Generated at {time}",
    noTime: "No generation time",
    swap: "Swap before and after",
    create: "Create report",
    compare: "Compare reports",
    open: "Open report",
    working: "Creating the report…",
    ready: "The report is ready.",
    failed: "The report could not be created.",
    openFailed: "The report could not be opened.",
    invalidReport: "{name} could not be opened as a v1 Search Visibility report.",
    invalidCompare: "The selected report.json files could not be compared. Use v1 Search Visibility reports from the CLI, MCP build_report or this screen.",
    pages: "Pages in targets and sitemap are not audited in the browser. Run page audits in the CLI or MCP.",
    isConfig: "Config file for this run.",
    usedAs: "Used by the config as: {types}",
    unused: "Not named in the config, so it is not used.",
    unrecognised: "The type was not recognised. Choose one.",
    jsonError: "Not valid JSON: {message}",
    preview: "Report preview",
    previewNote: "The preview runs without scripts and its external links are disabled. Open the downloaded HTML to use its interactive controls.",
    remoteImages: "This report shows a logo from {host}. The preview does not load it until you choose to, because loading it lets that site see when the report is opened.",
    showImages: "Load logo",
    download: "Download {file}",
    types: {
      config: "CLI config (JSON)",
      searchConsole: "Search Console performance (CSV)",
      googleAiPerformance: "Google generative AI performance (CSV)",
      bingAiPerformance: "Bing AI Performance (JSON)",
      naverSearchAdvisor: "Naver Search Advisor (JSON)",
      urlInspection: "Google URL Inspection (JSON)",
      observations: "AI answer observations (JSON)",
      aiReferrals: "AI referrals (CSV or access log)",
      report: "report.json (saved report)",
      ignore: "Not used",
    },
    problems: {
      "no-input": "Choose a type for at least one file.",
      "audit-result": "{name} is a single-page web or extension audit. Open or compare a report.json from the CLI, MCP build_report, or this screen.",
      "pages-only": "{name} only lists pages in targets or sitemap, which the browser cannot audit. Add a data file, or run this config in the CLI or MCP.",
      "multiple-configs": "Keep only one config file: {names}",
      "invalid-json": "{name} is not valid JSON: {message}",
      "invalid-config": "{name}: a config must be a JSON object.",
      "missing-file": "The config names {reference}. Add a file named {name}.",
      "ambiguous-file": "{count} selected files are named {name}. Keep only the one the config refers to.",
      "ambiguous-reference": "The config names different files that share the name {name}: {references}. This page matches files by name, so rename them or use the CLI.",
      "too-large": "{name} is larger than 16 MiB. Remove it or use a smaller export.",
      unreadable: "{name} could not be read: {message}",
      "duplicate-type": "Choose only one file as {type}: {names}",
      "too-many-reports": "Keep at most ten report.json files ({names}).",
      "mixed-compare": "To open or compare saved reports, remove the other files or mark them “Not used”.",
      "brand-required": "Enter a brand name to analyse AI answers.",
    },
  },
  ko: {
    title: "가져오기와 비교",
    intro: "내려받은 자료로 보고서를 만들거나, 저장한 보고서를 열거나, 보고서를 최대 열 개까지 비교합니다.",
    privacy: "파일은 이 브라우저에서만 읽으며 업로드하지 않습니다.",
    back: "체크리스트로 돌아가기",
    language: "언어",
    filesTitle: "파일",
    filesLabel: "파일 추가",
    filesHelp: "파일을 선택하거나 여기로 끌어다 놓으세요. report.json 한 개를 열거나 최대 열 개까지 비교할 수 있습니다. 새 보고서에는 CLI 설정과 그 설정이 가리키는 파일 또는 개별 내보내기 파일을 추가하세요. 파일당 최대 16 MiB입니다.",
    selected: "선택한 파일",
    none: "선택한 파일이 없습니다.",
    reading: "파일을 읽는 중입니다…",
    typeFor: "{name}의 종류",
    remove: "삭제",
    removeFile: "{name} 삭제",
    clear: "모두 삭제",
    settingsTitle: "설정",
    brand: "브랜드 이름",
    domains: "소유 도메인",
    domainsHelp: "쉼표로 구분합니다. 예: example.org, blog.example.org",
    manualHelp: "검색 실적의 조회 조건, 브랜드 별칭, 소유 URL 경로, 경쟁사는 CLI 설정 파일이 필요합니다. 조회 조건이 없으면 비교에서 Search Console 증감을 보류합니다.",
    configHelp: "브랜드·도메인·조회 조건은 설정 파일의 값을 씁니다. 파일은 이름으로 설정과 연결합니다.",
    clipBrandHelp: "AI 인용 클리퍼에서 브랜드 없이(또는 자리표시자 ‘My Brand’로) 내보낸 파일입니다. 보고서를 만들기 전에 분석할 브랜드 이름과 소유 도메인을 입력하세요.",
    brandHelp: "이 설정에는 AI 답변 관측 기록은 있지만 브랜드가 없습니다. 보고서를 만들기 전에 분석할 브랜드 이름과 소유 도메인을 입력하세요.",
    reportLang: "보고서 언어",
    reportLangHelp: "보고서는 한국어와 영어로 만듭니다.",
    runTitle: "실행",
    before: "변경 전",
    after: "변경 후",
    generatedAt: "생성 시각 {time}",
    noTime: "생성 시각 없음",
    swap: "변경 전·후 바꾸기",
    create: "보고서 만들기",
    compare: "보고서 비교",
    open: "보고서 열기",
    working: "보고서를 만드는 중입니다…",
    ready: "보고서를 만들었습니다.",
    failed: "보고서를 만들지 못했습니다.",
    openFailed: "보고서를 열지 못했습니다.",
    invalidReport: "{name} 파일을 Search Visibility v1 보고서로 열 수 없습니다.",
    invalidCompare: "선택한 report.json 파일을 비교할 수 없습니다. CLI, MCP의 build_report 또는 이 화면에서 만든 Search Visibility v1 보고서를 사용하세요.",
    pages: "targets·sitemap의 페이지는 브라우저에서 점검하지 않습니다. 페이지 점검은 CLI 또는 MCP에서 실행하세요.",
    isConfig: "이번 실행의 설정 파일입니다.",
    usedAs: "설정에서 사용: {types}",
    unused: "설정에 적히지 않은 파일이어서 사용하지 않습니다.",
    unrecognised: "종류를 알아내지 못했습니다. 직접 선택하세요.",
    jsonError: "JSON 형식 오류: {message}",
    preview: "보고서 미리보기",
    previewNote: "미리보기는 스크립트 없이 표시하며 외부 링크는 열리지 않습니다. 조작 기능은 내려받은 HTML에서 사용하세요.",
    remoteImages: "이 보고서에는 {host}의 로고가 있습니다. 로고를 불러오면 그 사이트가 보고서를 연 사실을 알 수 있으므로, 미리보기는 직접 선택할 때만 불러옵니다.",
    showImages: "로고 불러오기",
    download: "{file} 내려받기",
    types: {
      config: "CLI 설정(JSON)",
      searchConsole: "Search Console 실적(CSV)",
      googleAiPerformance: "Google 생성형 AI 실적(CSV)",
      bingAiPerformance: "Bing AI Performance(JSON)",
      naverSearchAdvisor: "네이버 서치어드바이저(JSON)",
      urlInspection: "Google URL 검사(JSON)",
      observations: "AI 답변 관측(JSON)",
      aiReferrals: "AI 유입(CSV 또는 액세스 로그)",
      report: "report.json(저장한 보고서)",
      ignore: "사용 안 함",
    },
    problems: {
      "no-input": "파일의 종류를 하나 이상 선택하세요.",
      "audit-result": "{name} 파일은 웹 또는 확장의 단일 페이지 점검 결과입니다. 보고서를 열거나 비교하려면 CLI, MCP의 build_report 또는 이 화면에서 만든 report.json을 추가하세요.",
      "pages-only": "{name}에는 targets·sitemap의 페이지만 있으며 브라우저에서는 점검할 수 없습니다. 자료 파일을 추가하거나 CLI 또는 MCP에서 실행하세요.",
      "multiple-configs": "설정 파일은 하나만 남기세요: {names}",
      "invalid-json": "올바른 JSON이 아닙니다 ({name}): {message}",
      "invalid-config": "{name}: 설정은 JSON 객체여야 합니다.",
      "missing-file": "설정에 {reference} 파일이 적혀 있습니다. 이름이 {name}인 파일을 추가하세요.",
      "ambiguous-file": "이름이 {name}인 파일이 {count}개 선택됐습니다. 설정이 가리키는 파일 하나만 남기세요.",
      "ambiguous-reference": "설정에 적힌 서로 다른 파일의 이름이 {name}(으)로 같습니다: {references}. 이 화면은 이름으로 파일을 찾으므로 이름을 바꾸거나 CLI를 사용하세요.",
      "too-large": "16 MiB보다 큰 파일입니다 ({name}). 삭제하거나 더 작은 내보내기를 사용하세요.",
      unreadable: "파일을 읽지 못했습니다 ({name}): {message}",
      "duplicate-type": "{type} 파일은 하나만 선택하세요: {names}",
      "too-many-reports": "report.json을 최대 열 개만 남겨 주세요 ({names}).",
      "mixed-compare": "저장한 보고서를 열거나 비교하려면 다른 파일을 ‘사용 안 함’으로 바꾸거나 삭제하세요.",
      "brand-required": "AI 답변을 분석하려면 브랜드 이름을 입력하세요.",
    },
  },
  ja: {
    title: "インポートと比較",
    intro: "書き出したファイルからレポートを作成したり、保存したレポートを開いたり、最大10件のレポートを比較したりできます。",
    privacy: "ファイルはこのブラウザー内でのみ読み込み、アップロードしません。",
    back: "チェックリストに戻る",
    language: "言語",
    filesTitle: "ファイル",
    filesLabel: "ファイルを追加",
    filesHelp: "ファイルを選択するか、ここにドロップしてください。report.json を1つ開くか、最大10件を比較できます。新規作成には CLI 設定と参照先ファイル、または個別の書き出しファイルを追加してください。1ファイルにつき最大 16 MiB です。",
    selected: "選択中のファイル",
    none: "ファイルが選択されていません。",
    reading: "ファイルを読み込んでいます…",
    typeFor: "{name} の種類",
    remove: "削除",
    removeFile: "{name} を削除",
    clear: "すべて削除",
    settingsTitle: "設定",
    brand: "ブランド名",
    domains: "所有ドメイン",
    domainsHelp: "カンマ区切りで入力します（例: example.org, blog.example.org）",
    manualHelp: "検索実績の取得条件、ブランドの別名、所有 URL プレフィックス、競合の指定には CLI 設定ファイルが必要です。取得条件がない場合、比較では Search Console の増減を保留します。",
    configHelp: "ブランド・ドメイン・取得条件は設定ファイルの値を使います。ファイルは名前で設定と対応付けます。",
    clipBrandHelp: "このファイルはAI引用クリッパーからブランドなし（またはプレースホルダー「My Brand」）で出力されました。レポートを作成する前に、分析するブランド名と所有ドメインを入力してください。",
    brandHelp: "この設定にはAI回答の観測記録がありますが、ブランドがありません。レポートを作成する前に、分析するブランド名と所有ドメインを入力してください。",
    reportLang: "レポートの言語",
    reportLangHelp: "レポートは韓国語と英語で作成できます。",
    runTitle: "実行",
    before: "変更前",
    after: "変更後",
    generatedAt: "生成日時 {time}",
    noTime: "生成日時なし",
    swap: "変更前と変更後を入れ替える",
    create: "レポートを作成",
    compare: "レポートを比較",
    open: "レポートを開く",
    working: "レポートを作成しています…",
    ready: "レポートを作成しました。",
    failed: "レポートを作成できませんでした。",
    openFailed: "レポートを開けませんでした。",
    invalidReport: "{name} を Search Visibility v1 レポートとして開けませんでした。",
    invalidCompare: "選択した report.json を比較できませんでした。CLI、MCP の build_report、またはこの画面で作成した Search Visibility v1 レポートを使ってください。",
    pages: "targets・sitemap のページはブラウザーでは診断しません。ページ診断は CLI または MCP で実行してください。",
    isConfig: "今回の実行で使う設定ファイルです。",
    usedAs: "設定での用途: {types}",
    unused: "設定に記載がないため使用しません。",
    unrecognised: "種類を判別できませんでした。選択してください。",
    jsonError: "JSON の形式エラー: {message}",
    preview: "レポートのプレビュー",
    previewNote: "プレビューはスクリプトなしで表示し、外部リンクは開きません。操作機能はダウンロードした HTML で使えます。",
    remoteImages: "このレポートには {host} のロゴがあります。読み込むとそのサイトにレポートを開いたことが伝わるため、プレビューでは選択したときだけ読み込みます。",
    showImages: "ロゴを読み込む",
    download: "{file} をダウンロード",
    types: {
      config: "CLI 設定（JSON）",
      searchConsole: "Search Console の実績（CSV）",
      googleAiPerformance: "Google 生成 AI の実績（CSV）",
      bingAiPerformance: "Bing AI Performance（JSON）",
      naverSearchAdvisor: "Naver Search Advisor（JSON）",
      urlInspection: "Google URL 検査（JSON）",
      observations: "AI 回答の観測（JSON）",
      aiReferrals: "AI からの流入（CSV またはアクセスログ）",
      report: "report.json（保存したレポート）",
      ignore: "使用しない",
    },
    problems: {
      "no-input": "少なくとも1つのファイルの種類を選択してください。",
      "audit-result": "{name} は Web または拡張機能の単一ページ診断です。CLI、MCP の build_report、またはこの画面で作成した report.json を開くか比較してください。",
      "pages-only": "{name} には targets・sitemap のページしかなく、ブラウザーでは診断できません。データファイルを追加するか、CLI か MCP で実行してください。",
      "multiple-configs": "設定ファイルは1つだけにしてください: {names}",
      "invalid-json": "{name} は正しい JSON ではありません: {message}",
      "invalid-config": "{name}: 設定は JSON オブジェクトである必要があります。",
      "missing-file": "設定は {reference} を参照しています。{name} という名前のファイルを追加してください。",
      "ambiguous-file": "{name} という名前のファイルが {count} 件選択されています。設定が参照する1件だけを残してください。",
      "ambiguous-reference": "設定内の異なるファイルが同じ名前 {name} を使っています: {references}。この画面は名前でファイルを対応付けるため、名前を変えるか CLI を使ってください。",
      "too-large": "{name} は 16 MiB を超えています。削除するか、小さいエクスポートを使ってください。",
      unreadable: "{name} を読み込めませんでした: {message}",
      "duplicate-type": "{type} には1つのファイルだけを選択してください: {names}",
      "too-many-reports": "report.json は10件までにしてください（{names}）。",
      "mixed-compare": "保存したレポートを開くか比較するには、他のファイルを「使用しない」にするか削除してください。",
      "brand-required": "AI 回答を分析するにはブランド名を入力してください。",
    },
  },
  es: {
    title: "Importar y comparar",
    intro: "Crea un informe a partir de exportaciones, abre un informe guardado o compara hasta diez informes.",
    privacy: "Los archivos se leen en este navegador y no se suben.",
    back: "Volver a la lista de verificación",
    language: "Idioma",
    filesTitle: "Archivos",
    filesLabel: "Añadir archivos",
    filesHelp: "Selecciona archivos o arrástralos aquí. Abre un report.json o compara hasta diez. Para crear un informe, añade una configuración de la CLI con los archivos que referencia o exportaciones sueltas. Máximo de 16 MiB por archivo.",
    selected: "Archivos seleccionados",
    none: "No hay archivos seleccionados.",
    reading: "Leyendo archivos…",
    typeFor: "Tipo de {name}",
    remove: "Quitar",
    removeFile: "Quitar {name}",
    clear: "Quitar todo",
    settingsTitle: "Ajustes",
    brand: "Nombre de la marca",
    domains: "Dominios propios",
    domainsHelp: "Sepáralos con comas, p. ej. example.org, blog.example.org",
    manualHelp: "Las condiciones de consulta, los alias de marca, los prefijos de URL propios y los competidores requieren un archivo de configuración de la CLI. Sin condiciones de consulta, la comparación no calcula cambios de Search Console.",
    configHelp: "La marca, los dominios y las condiciones de consulta salen del archivo de configuración. Los archivos se asocian por su nombre.",
    clipBrandHelp: "Este archivo viene del Capturador de citas IA sin marca (o con el marcador «My Brand»). Introduce la marca y los dominios propios que quieres medir antes de crear el informe.",
    brandHelp: "Esta configuración tiene observaciones de respuestas de IA pero no tiene marca. Introduce la marca y los dominios propios que quieres medir antes de crear el informe.",
    reportLang: "Idioma del informe",
    reportLangHelp: "Los informes están disponibles en coreano e inglés.",
    runTitle: "Ejecutar",
    before: "Antes",
    after: "Después",
    generatedAt: "Generado el {time}",
    noTime: "Sin fecha de generación",
    swap: "Intercambiar antes y después",
    create: "Crear informe",
    compare: "Comparar informes",
    open: "Abrir informe",
    working: "Creando el informe…",
    ready: "El informe está listo.",
    failed: "No se pudo crear el informe.",
    openFailed: "No se pudo abrir el informe.",
    invalidReport: "No se pudo abrir {name} como informe de Search Visibility v1.",
    invalidCompare: "No se pudieron comparar los report.json seleccionados. Usa informes de Search Visibility v1 creados con la CLI, build_report de MCP o esta pantalla.",
    pages: "Las páginas de targets y sitemap no se auditan en el navegador. Audita las páginas con la CLI o MCP.",
    isConfig: "Archivo de configuración de esta ejecución.",
    usedAs: "La configuración lo usa como: {types}",
    unused: "La configuración no lo menciona, así que no se usa.",
    unrecognised: "No se reconoció el tipo. Elige uno.",
    jsonError: "JSON no válido: {message}",
    preview: "Vista previa del informe",
    previewNote: "La vista previa se muestra sin scripts y sus enlaces externos están desactivados. Abre el HTML descargado para usar sus controles interactivos.",
    remoteImages: "Este informe muestra un logotipo de {host}. La vista previa no lo carga hasta que lo elijas, porque al cargarlo ese sitio puede saber cuándo se abre el informe.",
    showImages: "Cargar logotipo",
    download: "Descargar {file}",
    types: {
      config: "Configuración de la CLI (JSON)",
      searchConsole: "Rendimiento de Search Console (CSV)",
      googleAiPerformance: "Rendimiento de IA generativa de Google (CSV)",
      bingAiPerformance: "Bing AI Performance (JSON)",
      naverSearchAdvisor: "Naver Search Advisor (JSON)",
      urlInspection: "Inspección de URL de Google (JSON)",
      observations: "Observaciones de respuestas de IA (JSON)",
      aiReferrals: "Tráfico desde IA (CSV o log de acceso)",
      report: "report.json (informe guardado)",
      ignore: "No usar",
    },
    problems: {
      "no-input": "Elige el tipo de al menos un archivo.",
      "audit-result": "{name} es una auditoría de una sola página de la web o la extensión. Abre o compara un report.json de la CLI, de build_report de MCP o de esta pantalla.",
      "pages-only": "{name} solo indica páginas en targets o sitemap, que el navegador no puede auditar. Añade un archivo de datos o ejecuta esta configuración en la CLI o MCP.",
      "multiple-configs": "Deja un solo archivo de configuración: {names}",
      "invalid-json": "{name} no es un JSON válido: {message}",
      "invalid-config": "{name}: la configuración debe ser un objeto JSON.",
      "missing-file": "La configuración menciona {reference}. Añade un archivo llamado {name}.",
      "ambiguous-file": "Hay {count} archivos seleccionados con el nombre {name}. Deja solo el que indica la configuración.",
      "ambiguous-reference": "La configuración menciona archivos distintos con el mismo nombre {name}: {references}. Esta página asocia los archivos por nombre; cámbiales el nombre o usa la CLI.",
      "too-large": "{name} supera los 16 MiB. Quítalo o usa una exportación más pequeña.",
      unreadable: "No se pudo leer {name}: {message}",
      "duplicate-type": "Elige un solo archivo como {type}: {names}",
      "too-many-reports": "Conserva como máximo diez archivos report.json ({names}).",
      "mixed-compare": "Para abrir o comparar informes guardados, quita los demás archivos o márcalos como «No usar».",
      "brand-required": "Introduce un nombre de marca para analizar respuestas de IA.",
    },
  },
  zh: {
    title: "导入与对比",
    intro: "使用导出的文件生成报告，打开已保存的报告，或最多对比十份报告。",
    privacy: "文件仅在此浏览器中读取，不会上传。",
    back: "返回检查清单",
    language: "语言",
    filesTitle: "文件",
    filesLabel: "添加文件",
    filesHelp: "选择文件或将其拖到这里。可以打开一份 report.json 或最多对比十份。如需生成新报告，请添加 CLI 配置及其引用的文件，或单独的导出文件。每个文件最多 16 MiB。",
    selected: "已选文件",
    none: "尚未选择文件。",
    reading: "正在读取文件…",
    typeFor: "{name} 的类型",
    remove: "移除",
    removeFile: "移除 {name}",
    clear: "全部移除",
    settingsTitle: "设置",
    brand: "品牌名称",
    domains: "自有域名",
    domainsHelp: "用逗号分隔，例如 example.org, blog.example.org",
    manualHelp: "搜索效果的查询条件、品牌别名、自有 URL 前缀和竞争对手需要 CLI 配置文件。缺少查询条件时，对比中暂不计算 Search Console 的增减。",
    configHelp: "品牌、域名和查询条件取自配置文件。文件按名称与配置对应。",
    clipBrandHelp: "此文件由 AI 引用采集器导出，未填写品牌（或为占位名“My Brand”）。生成报告前，请输入要分析的品牌名称和自有域名。",
    brandHelp: "此配置包含 AI 回答观测记录，但没有品牌。生成报告前，请输入要分析的品牌名称和自有域名。",
    reportLang: "报告语言",
    reportLangHelp: "报告支持韩语和英语。",
    runTitle: "运行",
    before: "变更前",
    after: "变更后",
    generatedAt: "生成时间 {time}",
    noTime: "无生成时间",
    swap: "交换变更前后",
    create: "生成报告",
    compare: "对比报告",
    open: "打开报告",
    working: "正在生成报告…",
    ready: "报告已生成。",
    failed: "无法生成报告。",
    openFailed: "无法打开报告。",
    invalidReport: "无法将 {name} 作为 Search Visibility v1 报告打开。",
    invalidCompare: "无法对比所选的 report.json。请使用由 CLI、MCP 的 build_report 或此页面生成的 Search Visibility v1 报告。",
    pages: "浏览器中不会检查 targets 和 sitemap 中的页面。请使用 CLI 或 MCP 检查页面。",
    isConfig: "本次运行使用的配置文件。",
    usedAs: "配置中用作：{types}",
    unused: "配置未引用此文件，因此不使用。",
    unrecognised: "无法识别类型，请选择。",
    jsonError: "JSON 格式错误：{message}",
    preview: "报告预览",
    previewNote: "预览不运行脚本，外部链接不可打开。交互功能请在下载的 HTML 中使用。",
    remoteImages: "此报告包含来自 {host} 的徽标。加载后该网站可得知报告被打开，因此预览仅在你选择时才加载。",
    showImages: "加载徽标",
    download: "下载 {file}",
    types: {
      config: "CLI 配置（JSON）",
      searchConsole: "Search Console 效果数据（CSV）",
      googleAiPerformance: "Google 生成式 AI 效果数据（CSV）",
      bingAiPerformance: "Bing AI Performance（JSON）",
      naverSearchAdvisor: "Naver Search Advisor（JSON）",
      urlInspection: "Google 网址检查（JSON）",
      observations: "AI 回答观测记录（JSON）",
      aiReferrals: "AI 引荐流量（CSV 或访问日志）",
      report: "report.json（已保存的报告）",
      ignore: "不使用",
    },
    problems: {
      "no-input": "请至少为一个文件选择类型。",
      "audit-result": "{name} 是网页或扩展的单页审计结果。请打开或对比由 CLI、MCP 的 build_report 或此页面生成的 report.json。",
      "pages-only": "{name} 只列出了 targets 或 sitemap 中的页面，浏览器无法检测。请添加数据文件，或在 CLI 或 MCP 中运行该配置。",
      "multiple-configs": "只保留一个配置文件：{names}",
      "invalid-json": "{name} 不是有效的 JSON：{message}",
      "invalid-config": "{name}：配置必须是 JSON 对象。",
      "missing-file": "配置引用了 {reference}。请添加名为 {name} 的文件。",
      "ambiguous-file": "选择了 {count} 个名为 {name} 的文件。只保留配置所引用的那一个。",
      "ambiguous-reference": "配置中的不同文件使用了相同名称 {name}：{references}。此页面按名称匹配文件，请重命名或使用 CLI。",
      "too-large": "{name} 超过 16 MiB。请移除或使用更小的导出文件。",
      unreadable: "无法读取 {name}：{message}",
      "duplicate-type": "{type} 只能选择一个文件：{names}",
      "too-many-reports": "最多保留十份 report.json（{names}）。",
      "mixed-compare": "如需打开或对比已保存的报告，请移除其他文件或将其设为“不使用”。",
      "brand-required": "要分析 AI 回答，请输入品牌名称。",
    },
  },
};

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const withoutBom = (text) => text.replace(/^﻿/, "");

export function detectUiLang(search = "", languages = []) {
  const requested = new URLSearchParams(search).get("lang");
  if (UI_LANGS.includes(requested)) return requested;
  for (const item of languages) {
    const prefix = String(item || "").toLowerCase().split("-")[0];
    if (UI_LANGS.includes(prefix)) return prefix;
  }
  return "en";
}

function guessJson(value) {
  if (Array.isArray(value)) {
    const first = value.find(isObject);
    if (!first) return null;
    if ("inspectionUrl" in first || "response" in first) return "urlInspection";
    return ["engine", "query", "observedAt"].some((key) => key in first) ? "observations" : null;
  }
  if (!isObject(value)) return null;
  // 전후 비교 결과처럼 페이지 목록이 없는 보고서는 비교 입력이 아니다.
  if ("schemaVersion" in value) return Array.isArray(value.site?.pages) ? "report" : null;
  if ("inspectionUrl" in value || "inspectionResult" in value) return "urlInspection";
  if ("totalCitations" in value || "citationShare" in value || value.reportType === "ai-performance") return "bingAiPerformance";
  if (["crawl", "index", "webSearch"].some((key) => Array.isArray(value[key]))) return "naverSearchAdvisor";
  return Object.keys(value).some((key) => CONFIG_KEYS.includes(key)) ? "config" : null;
}

// 표 자료는 CLI와 같은 해석기에 머리글만 넣어 읽을 수 있는 종류를 고른다.
function guessTable(text) {
  const header = text.match(/^(?![ \t]*(?:#|$))[^\r\n]+/m)?.[0];
  if (!header) return null;
  if (/^\S+ \S+ \S+ \[/.test(header)) return "aiReferrals";
  const parsers = [["searchConsole", parseSearchPerformance], ["googleAiPerformance", parseGoogleAiPerformance], ["aiReferrals", parseAiReferrals]];
  for (const [type, parse] of parsers) {
    try {
      parse(header);
      return type;
    } catch { /* 다음 형식을 확인한다. */ }
  }
  return null;
}

// 웹 체크리스트와 확장의 점검 결과는 report.json이 아니다. 비교에 넣으면 이유를 알려 준다.
const isAuditResult = (value) => isObject(value) && !("schemaVersion" in value) && Array.isArray(value.items) && Array.isArray(value.crawlerMatrix);

function inspect(name, text) {
  const body = withoutBom(text).trimStart();
  if (!/^[[{]/.test(body) && !/\.json$/i.test(name)) return { type: guessTable(body) };
  try {
    const value = JSON.parse(body);
    return { type: guessJson(value), value };
  } catch (error) {
    // 깨진 설정 파일은 설정으로 골라 형식 오류를 바로 보여 준다.
    return { type: /config[^/]*\.json$/i.test(name) ? "config" : null, jsonError: error.message };
  }
}

/** 내용으로 짐작한 자료 종류. 알 수 없으면 null. */
export function guessFileType(name, text) {
  return inspect(name, text).type;
}

/** 선택한 파일(name, size, text())을 읽는다. 상한을 넘는 파일은 읽지 않는다. */
export async function readFileEntry(file) {
  const entry = { name: file.name, size: file.size, text: "", type: "ignore", recognised: false };
  if (file.size > MAX_FILE_BYTES) return { ...entry, error: "too-large" };
  let text;
  try {
    text = await file.text();
  } catch (error) {
    return { ...entry, error: "unreadable", message: error.message };
  }
  const { type, value, jsonError } = inspect(file.name, text);
  return {
    ...entry, text, type: type ?? "ignore", recognised: type !== null,
    ...(jsonError && { jsonError }),
    ...(isAuditResult(value) && { auditResult: true }),
    ...(typeof value?.generatedAt === "string" && { generatedAt: value.generatedAt }),
    ...(type === "report" && ["ko", "en"].includes(value.locale) && { reportLocale: value.locale }),
  };
}

const baseName = (path) => path.split(/[\\/]/).pop().normalize("NFC");

// "./a.csv"와 "a.csv"처럼 같은 위치를 다르게 적은 경로는 한 파일이다.
function pathKey(path) {
  const parts = [];
  for (const part of path.normalize("NFC").split(/[\\/]/)) {
    if (part === "." || (part === "" && parts.length)) continue;
    if (part === ".." && parts.length && parts.at(-1) !== "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

const fileProblem = ({ name, error, message }) => ({ code: error, name, message });

/** 설정에 적힌 파일 값을 선택한 파일과 이름으로 연결한다. 브라우저는 파일의 폴더를 알 수 없다. */
export function resolveReferences(config, entries) {
  const names = new Map();
  for (const key of CONFIG_KEYS) {
    for (const reference of configFileReferences({ [key]: config[key] })) {
      if (!reference.trim()) continue; // 빈 값은 보고서를 만들 때 오류가 된다.
      const name = baseName(reference);
      if (!names.has(name)) names.set(name, []);
      names.get(name).push({ key, reference });
    }
  }
  const files = new Map();
  const uses = new Map();
  const problems = [];
  for (const [name, references] of names) {
    if (new Set(references.map(({ reference }) => pathKey(reference))).size > 1) {
      problems.push({ code: "ambiguous-reference", name, references: [...new Set(references.map(({ reference }) => reference))] });
      continue;
    }
    const candidates = entries.filter((entry) => entry.name.normalize("NFC") === name);
    if (!candidates.length) problems.push({ code: "missing-file", name, reference: references[0].reference });
    else if (candidates.length > 1) problems.push({ code: "ambiguous-file", name, count: candidates.length });
    else if (candidates[0].error) problems.push(fileProblem(candidates[0]));
    else {
      const [entry] = candidates;
      for (const { reference } of references) files.set(reference, entry);
      uses.set(entry, [...new Set(references.map(({ key }) => key))]);
    }
  }
  return { files, uses, problems };
}

/** 설정 파일이 없을 때 고른 종류대로 CLI와 같은 설정 객체를 만든다. 이름이 같은 파일은 번호로 구분한다. */
// 주소 형식(https://example.org/)이나 대문자로 적어도 호스트 이름으로 맞춘다. 호스트로 읽을 수 없는 값은 그대로 두어
// 보고서를 만들 때 CLI와 같은 오류 문구로 알린다.
const splitHosts = (domains) => [...new Set(String(domains ?? "").split(/[\s,;、，]+/).filter(Boolean)
  .map((token) => normalizeClipDomains([token])[0] ?? token))];

export function buildFileConfig(entries, { brand = "", domains = "" } = {}) {
  const config = {};
  const files = new Map();
  const name = brand.trim();
  const hosts = splitHosts(domains);
  if (name) config.brand = name;
  if (hosts.length) config.domains = hosts;
  for (const entry of entries) {
    if (entry.type !== "urlInspection" && !SINGLE_INPUTS.includes(entry.type)) continue;
    let reference = entry.name;
    for (let count = 2; files.has(reference); count++) reference = `${entry.name} (${count})`;
    files.set(reference, entry);
    if (entry.type === "urlInspection") (config.urlInspection ??= []).push(reference);
    else config[entry.type] = reference;
  }
  return { config, files };
}

const planned = (plan) => ({ ...plan, ready: plan.problems.length === 0 });

function configPlan(entries, configs, { brand = "", domains = "" } = {}) {
  const plan = { mode: "config", config: null, configEntry: null, files: new Map(), uses: new Map(), unaudited: false, needsBrand: false, problems: [] };
  if (configs.length > 1) return planned({ ...plan, problems: [{ code: "multiple-configs", names: configs.map((entry) => entry.name) }] });
  const [configEntry] = configs;
  const failed = (code, message) => planned({ ...plan, configEntry, problems: [{ code, name: configEntry.name, message }] });
  let config;
  try {
    config = JSON.parse(withoutBom(configEntry.text));
  } catch (error) {
    return failed("invalid-json", error.message);
  }
  if (!isObject(config)) return failed("invalid-config");
  const resolved = resolveReferences(config, entries.filter((entry) => entry !== configEntry));
  const unaudited = Boolean(config.targets?.length || config.sitemap);
  // 페이지 점검만 적은 설정은 브라우저에서 만들 수 있는 자료가 없다.
  const pagesOnly = unaudited && !configFileReferences(config).length && !config.observations;
  const problems = pagesOnly ? [...resolved.problems, { code: "pages-only", name: configEntry.name }] : [...resolved.problems];
  // AI 인용 클리퍼 내보내기는 브랜드가 비어 있거나 v1.10.0의 자리표시자("My Brand")다. 화면에서 받은 브랜드로 채운다.
  // 클리퍼가 만든 파일이 아니어도 관측 기록이 있는데 브랜드가 없으면 같은 칸으로 받되 안내 문구는 일반 문구를 쓴다.
  const needsBrand = needsClipBrand(config);
  const brandHelp = needsBrand ? (isClipperExport(config) ? "clipBrandHelp" : "brandHelp") : "";
  if (needsBrand) {
    const name = String(brand ?? "").trim();
    const hosts = splitHosts(domains);
    if (name) config = { ...config, brand: name, ...(hosts.length ? { domains: hosts } : {}) };
    else problems.push({ code: "brand-required" });
  }
  return planned({ ...plan, ...resolved, config, configEntry, unaudited, needsBrand, brandHelp, problems });
}

function savedReportPlan(assigned, problems, swap) {
  const reports = assigned.filter((entry) => entry.type === "report");
  if (assigned.length > reports.length) problems.push({ code: "mixed-compare" });
  if (reports.length === 1) return planned({ mode: "view", reportEntry: reports[0], problems });
  if (reports.length > MAX_HISTORY_REPORTS) problems.push({ code: "too-many-reports", names: reports.map((entry) => entry.name) });
  // 생성 시각이 앞선 보고서를 변경 전으로 둔다. 시각을 알 수 없으면 선택한 순서를 따른다.
  if (reports.length === 2) {
    const [first, last] = reports.map((entry) => Date.parse(entry.generatedAt));
    if (last < first) reports.reverse();
    if (swap) reports.reverse();
  } else if (reports.every(({ generatedAt }) => Number.isFinite(Date.parse(generatedAt)))) {
    reports.sort((a, b) => Date.parse(a.generatedAt) - Date.parse(b.generatedAt));
  }
  return planned({ mode: "compare", reports, problems });
}

/**
 * 설정이나 개별 자료로 보고서를 만들고 저장한 report.json은 열거나 비교한다.
 * 문제는 문구 대신 code로 돌려줘 화면 언어로 표시한다.
 */
export function planImport(entries, { brand = "", domains = "", swap = false } = {}) {
  const plan = planEntries(entries, { brand, domains, swap });
  const incomplete = plan.problems.some(({ code }) => code === "no-input");
  const results = incomplete ? entries.filter((entry) => entry.auditResult && entry.type === "ignore") : [];
  return results.length ? planned({ ...plan, problems: [...plan.problems, ...results.map(({ name }) => ({ code: "audit-result", name }))] }) : plan;
}

function planEntries(entries, { brand, domains, swap }) {
  const configs = entries.filter((entry) => entry.type === "config" && !entry.error);
  if (configs.length) return configPlan(entries, configs, { brand, domains });
  const assigned = entries.filter((entry) => entry.type !== "ignore" && !entry.error);
  const problems = entries.filter((entry) => entry.error).map(fileProblem);
  if (assigned.some((entry) => entry.type === "report")) return savedReportPlan(assigned, problems, swap);
  const { config, files } = buildFileConfig(assigned, { brand, domains });
  for (const type of SINGLE_INPUTS) {
    const names = assigned.filter((entry) => entry.type === type).map((entry) => entry.name);
    if (names.length > 1) problems.push({ code: "duplicate-type", type, names });
  }
  if (!files.size) problems.push({ code: "no-input" });
  if (config.observations && !config.brand) problems.push({ code: "brand-required" });
  return planned({ mode: "files", config, files, problems });
}

/** 보고서나 설정에 기록한 언어가 있으면 따르고, 없으면 화면 언어가 한국어일 때만 한국어. */
export function defaultReportLang(plan, uiLang) {
  const configured = plan?.config?.locale ?? plan?.reportEntry?.reportLocale;
  if (configured === "ko" || configured === "en") return configured;
  return uiLang === "ko" ? "ko" : "en";
}

function parseJson(text, name) {
  try {
    return JSON.parse(withoutBom(text));
  } catch (error) {
    throw new Error(t(`JSON 형식 오류 (${name}): ${error.message}`, `Invalid JSON (${name}): ${error.message}`));
  }
}

// 문제가 남은 선택은 일부 파일만 읽은 결과가 되므로 실행하지 않는다.
function requireReady(plan, lang, mode = plan.mode) {
  if (plan.ready && plan.mode === mode) return;
  withLocale(lang, () => {
    throw new Error(t("파일 선택의 문제를 먼저 해결하세요.", "Resolve the file selection problems first."));
  });
}

/** 설정과 선택한 파일로 report.json과 HTML을 만든다. 페이지 점검(audit)은 넘기지 않는다. */
export async function runImport(plan, { lang } = {}) {
  requireReady(plan, lang ?? "ko");
  const readText = (reference) => {
    const entry = plan.files.get(reference);
    if (!entry) throw new Error(t(`선택한 파일에서 찾을 수 없습니다: ${reference}`, `Not found among the selected files: ${reference}`));
    return entry.text;
  };
  const report = await buildReport(plan.config, { lang, readText, readJson: (reference) => parseJson(readText(reference), reference) });
  return { kind: "report", report, html: renderReport(report) };
}

/** 저장한 점검 데이터를 다시 수집하지 않고 공용 HTML 렌더러로 표시한다. */
export function runView(plan, { lang, uiLang = lang ?? "en" } = {}) {
  const reportLang = lang ?? defaultReportLang(plan, uiLang);
  requireReady(plan, reportLang, "view");
  const { name, text } = plan.reportEntry;
  try {
    const report = JSON.parse(withoutBom(text));
    return { kind: "report", report, json: text, html: renderSavedReport(report, reportLang) };
  } catch {
    throw new Error(fill((IMPORT_COPY[uiLang] ?? IMPORT_COPY.en).invalidReport, { name }));
  }
}

// 검증을 통과한 보고서의 요약 행. 표시에 쓰는 값은 글자로 맞춘다.
function portfolioRows(reports) {
  try {
    return buildPortfolioSummary(reports).map((row) => ({
      label: String(row.label ?? ""), pageCount: Number(row.pageCount) || 0, fail: Number(row.fail) || 0, warn: Number(row.warn) || 0,
      aiText: String(row.aiText ?? "—"), generatedAt: typeof row.generatedAt === "string" ? row.generatedAt : "",
    }));
  } catch {
    return [];
  }
}

/** CLI의 compare와 같은 비교 결과와 HTML을 만든다. 포트폴리오 요약은 비교 검증을 통과한 보고서로만 만든다. */
export function runComparison(plan, { lang = "ko", uiLang = lang } = {}) {
  requireReady(plan, lang, "compare");
  return withLocale(lang, () => {
    const reports = plan.reports.map((entry) => parseJson(entry.text, entry.name));
    let result;
    try {
      if (reports.length > 2) {
        const history = compareHistory(reports);
        result = { kind: "history", report: history, html: renderHistory(history) };
      } else {
        const [before, after] = reports;
        const report = compareReports(before, after);
        result = { kind: "comparison", report, html: renderComparison(report) };
      }
    } catch (error) {
      // 비교할 수 없는 보고서는 화면 언어의 안내로 알린다. 검증 문구(보고서 언어)는 덧붙이고,
      // 검증이 잡지 못한 형식 오류(TypeError 등)의 원문은 보이지 않는다.
      const detail = error instanceof TypeError || error instanceof RangeError ? "" : String(error?.message ?? "").trim();
      const words = IMPORT_COPY[uiLang] ?? IMPORT_COPY.en;
      throw new Error(detail ? `${words.invalidCompare} (${detail})` : words.invalidCompare);
    }
    const portfolio = portfolioRows(reports);
    return { ...result, portfolio, portfolioHtml: renderPortfolioTable(portfolio, uiLang, escHtml) };
  });
}

// 미리보기는 스크립트 없이 격리한다. 섹션 링크는 미리보기 안에서 이동하게 하고, 외부 링크는 주소를 지워
// 어떤 클릭으로도 열리거나 요청되지 않게 한다. 내려받는 HTML은 바꾸지 않는다.
// 보고서의 외부 입력은 이스케이프되므로 아래 형태는 보고서가 만든 링크에만 있다.
// 외부 이미지(화이트라벨 로고)는 열람 사실을 그 사이트에 알리므로 기본으로 불러오지 않는다. 사용자가 고르면 images: true로 다시 그린다.
export function previewHtml(html, { images = false } = {}) {
  const out = html.replace(/<a href="#/g, '<a href="about:srcdoc#').replace(/<a href="(?=https?:)/g, '<a data-href="');
  return images ? out : out.replace(/<img src="(?=https?:)/g, '<img data-src="');
}

/** 보고서 HTML이 불러오는 외부 이미지의 호스트 이름. */
export function remoteImageHosts(html) {
  const hosts = [];
  for (const [, raw] of String(html ?? "").matchAll(/<img src="(https?:[^"]+)"/g)) {
    try {
      const host = new URL(raw.replace(/&amp;/g, "&")).hostname;
      if (host && !hosts.includes(host)) hosts.push(host);
    } catch { /* 주소로 읽을 수 없으면 건너뛴다. */ }
  }
  return hosts;
}

const LANGUAGE_NAMES = { en: "English", ko: "한국어", ja: "日本語", es: "Español", zh: "简体中文" };

const STYLES = `
#visibility-lab summary { cursor:pointer; font-weight:650; padding:.45rem 0 }
#visibility-lab textarea { display:block; width:100%; box-sizing:border-box; border:1px solid var(--line); color:var(--ink); background:transparent; padding:.75rem; font:inherit; border-radius:.5rem; resize:vertical }
#visibility-lab textarea[rows="8"] {font: .875rem/1.5 ui-monospace,monospace}
#visibility-lab input, #visibility-lab textarea {margin:.5rem 0}
#visibility-lab button {margin:0 .5rem .5rem 0}
#visibility-lab article details, #visibility-lab div[aria-live] details {border-top:1px solid var(--line);padding:.3rem 0}
#visibility-lab pre {max-height:24rem; overflow:auto}
#visibility-lab [aria-live] {overflow-wrap:anywhere}
#visibility-lab [aria-live] h2 {margin-top:1rem}

:root { color-scheme: light dark; }
body { margin: 0; background: #f6f6f2; }
.sv-import { --card: #fff; --ink: #17231e; --muted: #4c5a53; --line: #c3ccc2; --accent: #1b3a2d; --on-accent: #fff; --link: #075b45; --alert: #fee2e2; --alert-ink: #8f1d1d; --note: #fef3c7; --note-ink: #713f12;
  display: block; max-width: 56rem; margin: 0 auto; padding: 16px; color: var(--ink); font: 1rem/1.55 system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; overflow-wrap: anywhere; }
.sv-import * { box-sizing: border-box; }
.sv-import [hidden] { display: none !important; }
.sv-import .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: .5rem 1rem; }
.sv-import .top a { margin-inline-end: auto; }
.sv-import .top label { display: flex; align-items: center; gap: .5rem; margin: 0; }
.sv-import .top select { width: auto; }
.sv-import h1 { font-size: 1.7rem; line-height: 1.3; margin: 1rem 0 .35rem; }
.sv-import h2 { font-size: 1.15rem; margin: 0 0 .35rem; }
.sv-import h3 { font-size: 1rem; margin: 1rem 0 .35rem; }
.sv-import p { margin: .35rem 0; }
.sv-import a { color: var(--link); }
.sv-import .card { background: var(--card); border: 1px solid var(--line); border-radius: .75rem; padding: 1rem; margin-top: 1rem; }
.sv-import .drop { border: 1px dashed var(--line); border-radius: .5rem; margin-top: .75rem; padding: .75rem; }
.sv-import label { display: block; font-weight: 600; margin: .75rem 0 .25rem; }
.sv-import .drop label { margin-top: 0; }
.sv-import input, .sv-import select, .sv-import button, .sv-import .button { font: inherit; min-height: 2.75rem; max-width: 100%; border: 1px solid var(--line); border-radius: .5rem; }
.sv-import input, .sv-import select { width: 100%; color: var(--ink); background: var(--card); padding: .4rem .6rem; }
.sv-import button, .sv-import .button { display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: .45rem .9rem; font-weight: 600; text-decoration: none; background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
.sv-import button.secondary { background: transparent; color: var(--ink); border-color: var(--line); }
.sv-import button:disabled { opacity: .55; cursor: not-allowed; }
.sv-import :focus-visible { outline: 3px solid var(--link); outline-offset: 2px; }
.sv-import .help { color: var(--muted); font-size: .9rem; }
.sv-import .files { list-style: none; margin: 0 0 .75rem; padding: 0; }
.sv-import .files li { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 21rem) auto; gap: .35rem .75rem; align-items: center; border-top: 1px solid var(--line); padding: .6rem 0; }
.sv-import .files .note { grid-column: 1 / -1; margin: 0; font-size: .9rem; color: var(--muted); }
.sv-import .files .note:empty { display: none; }
.sv-import .files .note.alert { color: var(--alert-ink); background: var(--alert); border-radius: .4rem; padding: .3rem .6rem; }
.sv-import .order { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .25rem .75rem; margin: .5rem 0; }
.sv-import .order dt { font-weight: 700; }
.sv-import .order dd { margin: 0; }
.sv-import .problems { list-style: none; margin: .5rem 0; padding: 0; }
.sv-import .problems li, .sv-import .failure { background: var(--alert); color: var(--alert-ink); border-radius: .5rem; padding: .5rem .75rem; margin-top: .35rem; }
.sv-import .notice { background: var(--note); color: var(--note-ink); border-radius: .5rem; padding: .5rem .75rem; }
.sv-import .actions { display: flex; flex-wrap: wrap; gap: .5rem; margin: .75rem 0 .5rem; }
.sv-import iframe { display: block; width: 100%; height: 70vh; min-height: 24rem; border: 1px solid var(--line); border-radius: .5rem; background: #fff; }
@media (max-width: 36rem) {
  .sv-import .files li { grid-template-columns: minmax(0, 1fr) auto; }
  .sv-import .files li select { grid-column: 1 / -1; grid-row: 2; }
  .sv-import .files li .gap { display: none; }
}
@media (prefers-color-scheme: dark) {
  body { background: #101613; }
  .sv-import { --card: #18211d; --ink: #e8efea; --muted: #a9bab1; --line: #43564b; --accent: #34d399; --on-accent: #06251a; --link: #7ee2b8; --alert: #451a1a; --alert-ink: #fecaca; --note: #3a2b0b; --note-ink: #fde68a; }
}
`;

const fill = (template, values) => template.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);

/** root 안에 가져오기·비교 화면을 만든다. homeHref가 있으면 점검 화면으로 돌아가는 링크를 둔다. */
export function mountImportApp(root, { homeHref, lang: requested, search, languages } = {}) {
  const doc = root.ownerDocument;
  const view = doc.defaultView ?? globalThis;
  let lang = UI_LANGS.includes(requested) ? requested
    : detectUiLang(search ?? view.location?.search, languages ?? view.navigator?.languages ?? [view.navigator?.language]);
  const state = { entries: [], swap: false, reportLang: null, busy: false, reading: 0, done: false, failure: null, revision: 0, urls: [], downloads: [], portfolio: null, previewSource: null, images: false };
  const notes = new Map();

  // 파일 이름과 해석 오류 같은 외부 값은 textContent와 속성으로만 넣는다.
  const make = (tag, attributes = {}, ...children) => {
    const node = doc.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    node.append(...children);
    return node;
  };
  const text = (node, value) => {
    node.textContent = value;
    return node;
  };

  const style = text(make("style"), STYLES);
  const home = make("a");
  const languageText = make("span");
  const language = make("select", { id: "sv-lang" }, ...UI_LANGS.map((code) => text(make("option", { value: code, lang: code }), LANGUAGE_NAMES[code])));
  const top = make("div", { class: "top" }, ...(homeHref ? [home] : []), make("label", { for: "sv-lang" }, languageText, language));
  const title = make("h1");
  const intro = make("p");
  const privacy = make("p", { class: "help" });

  const filesTitle = make("h2", { id: "sv-files-title" });
  const filesLabel = make("label", { for: "sv-files" });
  const input = make("input", { id: "sv-files", type: "file", multiple: "", "aria-describedby": "sv-files-help" });
  const filesHelp = make("p", { id: "sv-files-help", class: "help" });
  const drop = make("div", { id: "sv-drop", class: "drop" }, filesLabel, input, filesHelp);
  const selectedTitle = make("h3", { id: "sv-selected" });
  const empty = make("p", { class: "help" });
  const reading = make("p", { class: "help", role: "status" });
  const list = make("ul", { class: "files", "aria-labelledby": "sv-selected" });
  const clear = make("button", { type: "button", class: "secondary" });
  const filesCard = make("section", { class: "card", "aria-labelledby": "sv-files-title" },
    filesTitle, drop, selectedTitle, empty, reading, list, clear);

  const settingsTitle = make("h2", { id: "sv-settings-title" });
  const brandLabel = make("label", { for: "sv-brand" });
  const brand = make("input", { id: "sv-brand", type: "text", autocomplete: "off" });
  const domainsLabel = make("label", { for: "sv-domains" });
  const domains = make("input", { id: "sv-domains", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-describedby": "sv-domains-help" });
  const domainsHelp = make("p", { id: "sv-domains-help", class: "help" });
  const manualHelp = make("p", { class: "help" });
  const clipBrandHelp = make("p", { class: "notice" });
  const manual = make("div", {}, clipBrandHelp, brandLabel, brand, domainsLabel, domains, domainsHelp, manualHelp);
  const configHelp = make("p", { class: "help" });
  const reportLabel = make("label", { for: "sv-report-lang" });
  const reportLang = make("select", { id: "sv-report-lang", "aria-describedby": "sv-report-lang-help" },
    ...["ko", "en"].map((code) => text(make("option", { value: code, lang: code }), LANGUAGE_NAMES[code])));
  const reportHelp = make("p", { id: "sv-report-lang-help", class: "help" });
  const settingsCard = make("section", { class: "card", "aria-labelledby": "sv-settings-title" },
    settingsTitle, manual, configHelp, reportLabel, reportLang, reportHelp);

  const runTitle = make("h2", { id: "sv-run-title" });
  const beforeTerm = make("dt");
  const beforeValue = make("dd");
  const afterTerm = make("dt");
  const afterValue = make("dd");
  const swap = make("button", { type: "button", class: "secondary" });
  const order = make("div", {}, make("dl", { class: "order" }, beforeTerm, beforeValue, afterTerm, afterValue), swap);
  const pages = make("p", { class: "notice" });
  const problems = make("ul", { class: "problems", "aria-live": "polite" });
  const run = make("button", { type: "button" });
  const status = make("p", { role: "status" });
  const failureTitle = make("strong");
  const failureText = make("p");
  const failure = make("div", { class: "failure", role: "alert" }, failureTitle, failureText);
  const runCard = make("section", { class: "card", "aria-labelledby": "sv-run-title" },
    runTitle, order, pages, problems, make("div", { class: "actions" }, run), status, failure);

  const previewTitle = make("h2", { id: "sv-preview-title", tabindex: "-1" });
  const downloads = make("div", { class: "actions" });
  const previewNote = make("p", { class: "help" });
  const preview = make("div");
  // 비교한 보고서가 둘 이상이면 사이트별 요약 표를 보여 준다. 결과가 지워지거나 화면 언어가 바뀌면 다시 그린다.
  const portfolioHost = make("section", { id: "portfolio-host", class: "card" });
  portfolioHost.hidden = true;
  // 외부 로고는 사용자가 고를 때만 미리보기에 불러온다.
  const imagesNote = make("p", { class: "notice", id: "sv-remote-images" });
  const imagesButton = make("button", { type: "button", class: "secondary", id: "sv-load-images" });
  const imagesBox = make("div", {}, imagesNote, imagesButton);
  imagesBox.hidden = true;
  const resultCard = make("section", { class: "card", "aria-labelledby": "sv-preview-title" }, previewTitle, downloads, portfolioHost, previewNote, imagesBox, preview);

  const copy = () => IMPORT_COPY[lang] ?? IMPORT_COPY.en;
  const currentPlan = () => planImport(state.entries, { brand: brand.value, domains: domains.value, swap: state.swap });
  const problemText = ({ code, type, names, references, ...values }) => fill(copy().problems[code], {
    ...values, type: copy().types[type], names: names?.join(", "), references: references?.join(", "),
  });
  const generated = (entry) => (entry.generatedAt ? fill(copy().generatedAt, { time: entry.generatedAt }) : copy().noTime);

  function fileNote(entry, plan) {
    if (entry.error) return problemText(fileProblem(entry));
    if (plan.mode === "config") {
      if (entry === plan.configEntry) return copy().isConfig;
      if (plan.uses.has(entry)) return fill(copy().usedAs, { types: plan.uses.get(entry).map((key) => copy().types[key]).join(", ") });
      return plan.config ? copy().unused : "";
    }
    if (entry.jsonError) return fill(copy().jsonError, { message: entry.jsonError });
    if (!entry.recognised && entry.type === "ignore") return copy().unrecognised;
    return entry.type === "report" ? generated(entry) : "";
  }

  function refresh() {
    const selected = state.entries.length > 0;
    const plan = currentPlan();
    empty.hidden = selected || state.reading > 0;
    reading.textContent = state.reading ? copy().reading : "";
    clear.hidden = !selected;
    settingsCard.hidden = !selected;
    runCard.hidden = !selected;
    // 클리퍼 내보내기처럼 브랜드가 빈 설정은 설정 파일이어도 브랜드·도메인을 입력받는다.
    manual.hidden = plan.mode !== "files" && !plan.needsBrand;
    manualHelp.hidden = plan.mode !== "files";
    clipBrandHelp.hidden = !plan.needsBrand;
    clipBrandHelp.textContent = copy()[plan.brandHelp || "clipBrandHelp"];
    configHelp.hidden = plan.mode !== "config" || Boolean(plan.needsBrand);
    reportLang.value = state.reportLang ?? defaultReportLang(plan, lang);
    const ordered = plan.mode === "compare" && plan.reports.length === 2;
    order.hidden = !ordered;
    if (ordered) {
      [beforeValue.textContent, afterValue.textContent] = plan.reports.map((entry) => `${entry.name} · ${generated(entry)}`);
    }
    pages.hidden = !plan.unaudited;
    // 내용이 바뀔 때만 다시 써서 화면 낭독기가 같은 안내를 반복하지 않게 한다.
    const messages = selected ? plan.problems.map(problemText) : [];
    if (messages.join("\n") !== [...problems.children].map((item) => item.textContent).join("\n")) {
      problems.replaceChildren(...messages.map((message) => text(make("li"), message)));
    }
    run.textContent = plan.mode === "compare" ? copy().compare : plan.mode === "view" ? copy().open : copy().create;
    run.disabled = state.busy || state.reading > 0 || !plan.ready;
    status.textContent = state.busy ? copy().working : state.done ? copy().ready : "";
    failure.hidden = state.failure === null;
    failureTitle.textContent = plan.mode === "view" ? copy().openFailed : copy().failed;
    failureText.textContent = state.failure ?? "";
    resultCard.hidden = !state.done;
    for (const [entry, note] of notes) {
      note.textContent = fileNote(entry, plan);
      note.setAttribute("class", entry.error || entry.jsonError ? "note alert" : "note");
    }
  }

  function renderPortfolio() {
    const rows = state.done && Array.isArray(state.portfolio) && state.portfolio.length >= 2 ? state.portfolio : null;
    portfolioHost.hidden = !rows;
    if (!rows) {
      portfolioHost.replaceChildren();
      return;
    }
    const pc = PORTFOLIO_COPY[lang] || PORTFOLIO_COPY.en;
    const htr = make("tr", {}, ...[pc.site, pc.pages, pc.fail, pc.warn, pc.ai, pc.checked].map((label) => text(make("th"), label)));
    const tbody = make("tbody", {}, ...rows.map((row) => make("tr", {},
      ...[row.label, row.pageCount, row.fail, row.warn, row.aiText, row.generatedAt.slice(0, 10) || "—"].map((value) => text(make("td"), String(value))))));
    portfolioHost.replaceChildren(text(make("h3"), pc.title), make("table", {}, make("thead", {}, htr), tbody));
  }

  // 미리보기 문서를 그린다. 외부 로고가 있으면 불러오기 전에 안내와 버튼을 보인다.
  function renderPreview() {
    const hosts = state.previewSource === null ? [] : remoteImageHosts(state.previewSource);
    imagesBox.hidden = !hosts.length || state.images;
    imagesNote.textContent = hosts.length ? fill(copy().remoteImages, { host: hosts.join(", ") }) : "";
    imagesButton.textContent = copy().showImages;
    for (const frame of preview.children) frame.setAttribute("srcdoc", previewHtml(state.previewSource ?? "", { images: state.images }));
  }

  function clearResult() {
    for (const url of state.urls.splice(0)) view.URL.revokeObjectURL(url);
    state.done = false;
    state.failure = null;
    state.downloads = [];
    state.portfolio = null;
    state.previewSource = null;
    state.images = false;
    imagesBox.hidden = true;
    downloads.replaceChildren();
    preview.replaceChildren();
    renderPortfolio();
  }

  // 입력이 바뀌면 이전 결과는 현재 선택과 다르므로 지운다.
  function changed() {
    state.revision++;
    clearResult();
    refresh();
  }

  function fileRow(entry) {
    const name = make("div", {}, text(make("strong"), entry.name),
      text(make("span", { class: "help" }), ` · ${new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(entry.size / 1024)} KB`));
    let choice = make("span", { class: "gap" });
    if (!entry.error) {
      choice = make("select", { "aria-label": fill(copy().typeFor, { name: entry.name }) },
        ...FILE_TYPES.map((type) => text(make("option", { value: type }), copy().types[type])));
      choice.value = entry.type;
      choice.addEventListener("change", () => {
        entry.type = choice.value;
        state.swap = false;
        changed();
      });
    }
    const remove = text(make("button", { type: "button", class: "secondary", "aria-label": fill(copy().removeFile, { name: entry.name }) }), copy().remove);
    remove.addEventListener("click", () => {
      state.entries = state.entries.filter((other) => other !== entry);
      filesChanged();
      input.focus();
    });
    const note = make("p", { class: "note" });
    notes.set(entry, note);
    return make("li", {}, name, choice, remove, note);
  }

  function renderFiles() {
    notes.clear();
    list.replaceChildren(...state.entries.map(fileRow));
  }

  function filesChanged() {
    state.swap = false;
    renderFiles();
    changed();
  }

  let queue = Promise.resolve();
  function addFiles(files) {
    const picked = [...files];
    if (!picked.length) return queue;
    state.reading++;
    changed();
    queue = queue.then(async () => {
      for (const file of picked) {
        const entry = await readFileEntry(file);
        // 같은 파일을 다시 고르면 하나만 남긴다. 이름만 같은 파일은 모두 둔다.
        if (!state.entries.some((known) => known.name === entry.name && known.size === entry.size && known.text === entry.text)) state.entries.push(entry);
      }
    }).finally(() => {
      state.reading--;
      filesChanged();
    });
    return queue;
  }

  function showResult({ kind, report, json, html, portfolio }) {
    const base = kind === "comparison" || kind === "history" ? kind : "report";
    state.downloads = [
      [`${base}.json`, json ?? `${JSON.stringify(report, null, 2)}\n`, "application/json"],
      [`${base}.html`, html, "text/html;charset=utf-8"],
    ].map(([file, body, type]) => {
      const url = view.URL.createObjectURL(new view.Blob([body], { type }));
      state.urls.push(url);
      return { file, link: text(make("a", { class: "button", href: url, download: file }), fill(copy().download, { file })) };
    });
    downloads.replaceChildren(...state.downloads.map(({ link }) => link));
    // 빈 sandbox: 스크립트·동일 출처·팝업을 모두 막는다. 문서를 넣기 전에 지정한다.
    const frame = make("iframe", { sandbox: "", title: copy().preview });
    preview.replaceChildren(frame);
    state.previewSource = html;
    state.images = false;
    renderPreview();
    state.done = true;
    state.portfolio = Array.isArray(portfolio) ? portfolio : null;
    renderPortfolio();
  }

  async function execute() {
    const plan = currentPlan();
    if (state.busy || state.reading || !plan.ready) return;
    const options = { lang: reportLang.value, uiLang: lang };
    clearResult();
    const revision = state.revision;
    state.busy = true;
    refresh();
    try {
      // 큰 파일을 처리하기 전에 진행 상태를 먼저 그린다.
      await new Promise((resolve) => setTimeout(resolve, 0));
      const output = plan.mode === "compare" ? runComparison(plan, options)
        : plan.mode === "view" ? runView(plan, options)
        : await runImport(plan, options);
      if (revision === state.revision) showResult(output);
    } catch (error) {
      if (revision === state.revision) state.failure = error.message;
    } finally {
      state.busy = false;
      refresh();
    }
    if (state.done) previewTitle.focus();
  }

  const lab = labPanel(make, text, doc);
  function applyCopy() {
    lab.localize(lang);
    const words = copy();
    doc.documentElement.lang = lang;
    doc.title = `${words.title} · Search Visibility`;
    language.value = lang;
    if (homeHref) {
      home.setAttribute("href", `${homeHref}?lang=${lang}`);
      home.textContent = words.back;
    }
    for (const [node, key] of [[languageText, "language"], [title, "title"], [intro, "intro"], [privacy, "privacy"],
      [filesTitle, "filesTitle"], [filesLabel, "filesLabel"], [filesHelp, "filesHelp"], [selectedTitle, "selected"], [empty, "none"], [clear, "clear"],
      [settingsTitle, "settingsTitle"], [brandLabel, "brand"], [domainsLabel, "domains"], [domainsHelp, "domainsHelp"], [manualHelp, "manualHelp"], [configHelp, "configHelp"],
      [reportLabel, "reportLang"], [reportHelp, "reportLangHelp"], [runTitle, "runTitle"], [beforeTerm, "before"], [afterTerm, "after"], [swap, "swap"], [pages, "pages"],
      [previewTitle, "preview"], [previewNote, "previewNote"]]) node.textContent = words[key];
    imagesButton.textContent = words.showImages;
    if (state.previewSource !== null) imagesNote.textContent = fill(words.remoteImages, { host: remoteImageHosts(state.previewSource).join(", ") });
    for (const { file, link } of state.downloads) link.textContent = fill(words.download, { file });
    for (const frame of preview.children) frame.setAttribute("title", words.preview);
    renderPortfolio();
  }

  input.addEventListener("change", () => {
    const pending = addFiles(input.files ?? []);
    input.value = "";
    return pending;
  });
  drop.addEventListener("dragover", (event) => {
    if (!Array.from(event.dataTransfer?.types ?? []).includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  });
  drop.addEventListener("drop", (event) => {
    const files = event.dataTransfer?.files;
    if (!files?.length) return;
    event.preventDefault();
    return addFiles(files);
  });
  clear.addEventListener("click", () => {
    state.entries = [];
    state.reportLang = null;
    filesChanged();
    input.focus();
  });
  brand.addEventListener("input", changed);
  domains.addEventListener("input", changed);
  reportLang.addEventListener("change", () => {
    state.reportLang = reportLang.value;
    changed();
  });
  swap.addEventListener("click", () => {
    state.swap = !state.swap;
    changed();
  });
  run.addEventListener("click", execute);
  imagesButton.addEventListener("click", () => {
    if (state.previewSource === null) return;
    state.images = true;
    renderPreview();
  });
  language.addEventListener("change", () => {
    if (!UI_LANGS.includes(language.value)) return;
    // 보고서를 만든 뒤에는 선택 칸이 표시 중인 보고서의 언어를 유지한다.
    if (state.done) state.reportLang = reportLang.value;
    lang = language.value;
    applyCopy();
    renderFiles();
    refresh();
    try {
      // 새로 고쳐도 고른 언어가 유지되게 주소의 lang 값을 맞춘다.
      const url = new view.URL(view.location.href);
      url.searchParams.set("lang", lang);
      view.history.replaceState(view.history.state, "", url);
    } catch { /* 주소를 바꿀 수 없는 환경에서는 화면 언어만 바꾼다. */ }
  });

  root.setAttribute("class", "sv-import");
  root.replaceChildren(style, top, title, intro, privacy, lab.panel, filesCard, settingsCard, runCard, resultCard);
  applyCopy();
  refresh();
  return { addFiles, run: execute };
}

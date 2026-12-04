import { mergeExternalSignals } from "./external-signals.mjs";
import { ecosystemRecipe } from "./mcp-ecosystem.mjs";
import { renderSavedReport } from "./visibility-report.mjs";
import { withLocale } from "./locale.mjs";

const MiB = 1024 * 1024;
const COPY = {
  en: {
    title: "Merge audit and external signals",
    help: "Combine a saved audit with page-level traffic exports or rendered HTML. Files are read in this browser.",
    report: "Saved audit report (JSON)", gsc: "Search Console export (CSV or JSON)", ga4: "GA4 export (CSV or JSON)",
    renderedHtml: "Rendered DOM capture (HTML)", staticHtml: "Static response capture (HTML)",
    renderedUrl: "Audited URL for the HTML capture", ga4Origin: "Audited origin for relative GA4 paths",
    run: "Merge data", working: "Reading files…", ready: "Merged report ready.",
    size: "Audit and traffic files must be at most 16 MiB each. HTML captures must be at most 2 MiB each.",
    reportError: "Select a valid saved audit JSON file.", captureError: "Supply rendered HTML to compare HTML captures.",
    error: "Could not merge these inputs.", json: "Download merged JSON", html: "Download offline HTML",
    ecosystem: "MCP ecosystem recipe", recipe: "Use this recipe in a local MCP host. Configure each connection and its permissions there.",
    config: "Download .mcp.json",
    steps: {
      "spa-crawl": "Capture the rendered DOM with Playwright and compare it with the static audit.",
      "gsc-export": "Export page-level Search Console impressions and clicks.",
      "naver-export": "Import Naver data with the existing Search Advisor input.",
      ga4: "Export landing-page sessions and referrer sources, or collect them with the GA4 MCP.",
      "auto-fix": "Review and test local changes, then use GitHub MCP within the approved scope.",
    },
  },
  ko: {
    title: "점검과 외부 신호 병합",
    help: "저장된 점검에 페이지별 트래픽 자료나 렌더링 HTML을 추가합니다. 파일은 이 브라우저에서 읽습니다.",
    report: "저장한 점검 보고서 (JSON)", gsc: "Search Console 내보내기 (CSV 또는 JSON)", ga4: "GA4 내보내기 (CSV 또는 JSON)",
    renderedHtml: "렌더링된 DOM 캡처 (HTML)", staticHtml: "정적 응답 캡처 (HTML)",
    renderedUrl: "HTML을 캡처한 점검 URL", ga4Origin: "GA4 상대 경로에 사용할 점검 출처",
    run: "데이터 병합", working: "파일을 읽는 중…", ready: "병합 보고서가 준비되었습니다.",
    size: "점검·트래픽 파일은 각 16 MiB 이하, HTML 캡처는 각 2 MiB 이하여야 합니다.",
    reportError: "유효한 저장 점검 JSON 파일을 선택하세요.", captureError: "HTML을 비교할 렌더링 캡처를 지정하세요.",
    error: "선택한 데이터를 병합하지 못했습니다.", json: "병합 JSON 다운로드", html: "오프라인 HTML 다운로드",
    ecosystem: "MCP 연동 레시피", recipe: "로컬 MCP 호스트에 이 설정을 사용하세요. 각 연결과 권한은 해당 호스트에서 설정합니다.",
    config: ".mcp.json 다운로드",
    steps: {
      "spa-crawl": "Playwright로 렌더링한 DOM을 저장하고 정적 점검과 비교합니다.",
      "gsc-export": "Search Console에서 페이지별 노출과 클릭을 내보냅니다.",
      "naver-export": "기존 서치어드바이저 입력으로 네이버 데이터를 가져옵니다.",
      ga4: "랜딩 페이지와 세션, 리퍼러를 내보내거나 GA4 MCP에서 수집합니다.",
      "auto-fix": "로컬 변경을 검토하고 테스트한 뒤 승인된 범위 안에서 GitHub MCP를 사용합니다.",
    },
  },
  ja: {
    title: "診断と外部指標を統合", help: "保存した診断にページ別トラフィックやレンダリング済み HTML を追加します。ファイルはブラウザー内で読み取ります。",
    report: "保存した診断レポート（JSON）", gsc: "Search Console のエクスポート（CSV または JSON）",
    ga4: "GA4 のエクスポート（CSV または JSON）", renderedHtml: "レンダリング済み DOM のキャプチャ（HTML）",
    staticHtml: "静的レスポンスのキャプチャ（HTML）", renderedUrl: "HTML を取得した診断対象 URL", ga4Origin: "GA4 の相対パスに使う診断対象のオリジン",
    run: "データを統合", working: "ファイルを読み込み中…", ready: "統合レポートを作成しました。",
    size: "診断・トラフィックファイルはそれぞれ 16 MiB 以下、HTML はそれぞれ 2 MiB 以下にしてください。",
    reportError: "有効な診断 JSON ファイルを選んでください。", captureError: "HTML の比較にはレンダリング済み HTML が必要です。",
    error: "選択したデータを統合できませんでした。", json: "統合した JSON を保存", html: "オフライン HTML を保存",
    ecosystem: "MCP 連携レシピ", recipe: "この設定をローカルの MCP ホストで使います。接続と権限はホストで設定してください。",
    config: ".mcp.json を保存",
    steps: {
      "spa-crawl": "Playwright で取得した DOM を静的診断と比較します。",
      "gsc-export": "Search Console からページ別の表示回数とクリック数を出力します。",
      "naver-export": "既存の Search Advisor 入力で NAVER のデータを取り込みます。",
      ga4: "ランディングページのセッションと参照元を GA4 のエクスポートまたは MCP で収集します。",
      "auto-fix": "ローカルの変更をレビューしてテストし、承認された範囲で GitHub MCP を使います。",
    },
  },
  es: {
    title: "Combinar auditoría y señales externas", help: "Combina una auditoría guardada con exportaciones de tráfico por página o HTML renderizado. El navegador lee los archivos localmente.",
    report: "Auditoría guardada (JSON)", gsc: "Exportación de Search Console (CSV o JSON)", ga4: "Exportación de GA4 (CSV o JSON)",
    renderedHtml: "Captura del DOM renderizado (HTML)", staticHtml: "Captura de la respuesta estática (HTML)",
    renderedUrl: "URL auditada de la captura HTML", ga4Origin: "Origen auditado para las rutas relativas de GA4",
    run: "Combinar datos", working: "Leyendo archivos…", ready: "El informe combinado está listo.",
    size: "Cada archivo de auditoría o tráfico admite hasta 16 MiB. Cada captura HTML admite hasta 2 MiB.",
    reportError: "Elige un archivo JSON de auditoría válido.", captureError: "Proporciona el HTML renderizado para comparar las capturas.",
    error: "No se pudieron combinar estos datos.", json: "Descargar JSON combinado", html: "Descargar HTML sin conexión",
    ecosystem: "Receta de integración con MCP", recipe: "Usa esta configuración en un host MCP local. Configura las conexiones y los permisos en ese host.",
    config: "Descargar .mcp.json",
    steps: {
      "spa-crawl": "Captura el DOM con Playwright y compáralo con la auditoría estática.",
      "gsc-export": "Exporta las impresiones y los clics por página de Search Console.",
      "naver-export": "Importa los datos de Naver con la entrada existente de Search Advisor.",
      ga4: "Recopila sesiones por página de destino y sus fuentes con GA4 MCP o una exportación.",
      "auto-fix": "Revisa y prueba los cambios locales antes de usar GitHub MCP dentro del alcance aprobado.",
    },
  },
  zh: {
    title: "合并审核和外部信号", help: "将已保存的审核与页面流量导出或渲染后的 HTML 合并。文件在此浏览器内读取。",
    report: "已保存的审核报告（JSON）", gsc: "Search Console 导出（CSV 或 JSON）", ga4: "GA4 导出（CSV 或 JSON）",
    renderedHtml: "渲染后的 DOM 快照（HTML）", staticHtml: "静态响应快照（HTML）",
    renderedUrl: "HTML 快照对应的审核网址", ga4Origin: "用于 GA4 相对路径的审核网站源",
    run: "合并数据", working: "正在读取文件…", ready: "合并报告已生成。",
    size: "审核和流量文件各不超过 16 MiB，HTML 快照各不超过 2 MiB。",
    reportError: "请选择有效的审核 JSON 文件。", captureError: "对比 HTML 快照时需要提供渲染后的 HTML。",
    error: "无法合并所选数据。", json: "下载合并 JSON", html: "下载离线 HTML",
    ecosystem: "MCP 集成示例", recipe: "在本地 MCP 宿主中使用此配置，并在宿主中设置各连接及权限。",
    config: "下载 .mcp.json",
    steps: {
      "spa-crawl": "使用 Playwright 保存渲染后的 DOM，并与静态审核对比。",
      "gsc-export": "从 Search Console 导出页面级曝光量和点击量。",
      "naver-export": "使用已有的 Search Advisor 入口导入 Naver 数据。",
      ga4: "通过导出文件或 GA4 MCP 获取着陆页会话量和引荐来源。",
      "auto-fix": "在本地检查和测试变更，然后在已获授权的范围内使用 GitHub MCP。",
    },
  },
};

function problem(code) {
  return Object.assign(new Error(code), { code });
}

async function selectedText(file, limit) {
  if (!file) return undefined;
  if (!Number.isSafeInteger(file.size) || file.size > limit) throw problem("size");
  return file.text();
}

export async function readExternalSignalFiles({ report, gsc, ga4, renderedHtml, staticHtml, renderedUrl, ga4Origin }) {
  if (!report) throw problem("reportError");
  if (!renderedHtml && (staticHtml || renderedUrl)) throw problem("captureError");
  const [audit, search, traffic, after, before] = await Promise.all([
    selectedText(report, 16 * MiB), selectedText(gsc, 16 * MiB), selectedText(ga4, 16 * MiB),
    selectedText(renderedHtml, 2 * MiB), selectedText(staticHtml, 2 * MiB),
  ]);
  let saved;
  try {
    saved = JSON.parse(audit.replace(/^\uFEFF/u, ""));
  } catch {
    throw problem("reportError");
  }
  return { report: saved, gsc: search, ga4: traffic, ga4Origin: ga4Origin || undefined,
    ...(after !== undefined && { rendered: { url: renderedUrl || undefined, html: after, staticHtml: before } }) };
}

export function mountExternalSignals(root, { lang = () => root.ownerDocument.documentElement.lang } = {}) {
  const doc = root.ownerDocument;
  const view = doc.defaultView ?? globalThis;
  const language = () => (typeof lang === "function" ? lang() : lang)?.toLowerCase().split("-")[0] || "en";
  const locale = () => language() === "ko" ? "ko" : "en";
  const words = () => COPY[language()] ?? COPY.en;
  const labels = [];
  const make = (tag, attrs = {}, ...children) => {
    const node = doc.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    node.append(...children);
    return node;
  };
  const label = (tag, key, attrs) => {
    const node = make(tag, attrs);
    labels.push([node, key]);
    return node;
  };
  const accepted = {
    report: ".json,application/json", gsc: ".csv,.json,text/csv,application/json", ga4: ".csv,.json,text/csv,application/json",
    renderedHtml: ".html,.htm,text/html", staticHtml: ".html,.htm,text/html",
  };
  const controls = Object.fromEntries(Object.entries(accepted).map(([key, accept]) =>
    [key, make("input", { type: "file", accept, ...(key === "report" && { required: "" }) })]));
  controls.renderedUrl = make("input", { type: "url", placeholder: "https://example.org/docs/" });
  controls.ga4Origin = make("input", { type: "url", placeholder: "https://example.org/" });
  const fields = Object.entries(controls).map(([key, input]) => make("label", {}, label("span", key), input));
  const run = label("button", "run", { type: "submit" });
  const status = make("p", { role: "status" });
  const errorDetail = make("p");
  const json = label("a", "json");
  const html = label("a", "html");
  const downloads = make("nav", { hidden: "" }, json, html);
  const preview = make("iframe", { sandbox: "", hidden: "" });
  const form = make("form", {}, make("div", { class: "sv-external-fields" }, ...fields), run);
  const merge = make("details", { class: "card sv-external-signals" }, label("summary", "title"),
    label("p", "help"), form, status, errorDetail, downloads, preview);

  const recipe = ecosystemRecipe();
  const configuration = JSON.stringify(recipe.config, null, 2) + "\n";
  const stepText = [];
  const steps = recipe.steps.map(({ id, source }) => {
    const text = make("span");
    stepText.push([text, id]);
    const link = make("a", { href: source, target: "_blank", rel: "noopener noreferrer" }, id);
    return make("li", {}, text, " ", link);
  });
  const config = label("a", "config");
  const code = make("code", {}, configuration);
  const ecosystem = make("details", { class: "card sv-external-signals" }, label("summary", "ecosystem"),
    label("p", "recipe"), make("ul", {}, ...steps), make("pre", {}, code), config);
  root.append(make("style", {}, `
    .sv-external-signals summary{font-weight:650;cursor:pointer}
    .sv-external-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:.65rem 1rem}
    .sv-external-fields label{min-width:0}.sv-external-fields input{display:block;max-width:100%}
    .sv-external-signals nav:not([hidden]){display:flex;flex-wrap:wrap;gap:1rem;margin:.8rem 0}
    .sv-external-signals iframe:not([hidden]){display:block;width:100%;min-height:28rem;border:1px solid var(--line,#bdc8c2)}
    .sv-external-signals pre{overflow:auto}
  `), merge, ecosystem);

  const objectUrls = new Map();
  let merged, state = "", errorText = "";
  function clear(anchor) {
    if (!objectUrls.has(anchor)) return;
    view.URL.revokeObjectURL(objectUrls.get(anchor));
    objectUrls.delete(anchor);
    anchor.removeAttribute("href");
  }
  function download(anchor, text, filename, type) {
    clear(anchor);
    const url = view.URL.createObjectURL(new view.Blob([text], { type }));
    objectUrls.set(anchor, url);
    anchor.setAttribute("download", filename);
    anchor.setAttribute("href", url);
  }
  function render() {
    const copy = words();
    for (const [node, key] of labels) node.textContent = copy[key];
    for (const [node, step] of stepText) node.textContent = copy.steps[step];
    status.textContent = copy[state] ?? "";
    errorDetail.textContent = errorText;
    errorDetail.hidden = !errorText;
    preview.setAttribute("title", copy.title);
    downloads.hidden = preview.hidden = !merged;
    if (!merged) {
      preview.removeAttribute("srcdoc");
      return;
    }
    const document = renderSavedReport(merged, locale());
    download(html, document, "report.html", "text/html;charset=utf-8");
    // Disable external navigation within the preview and keep in-page anchors.
    preview.setAttribute("srcdoc", document.replace(/<a href="(?=https?:)/g, '<a data-href="').replace(/<a href="#/g, '<a href="about:srcdoc#'));
  }

  async function execute(event) {
    event.preventDefault();
    if (run.disabled) return;
    const inputs = Object.fromEntries(Object.entries(controls).map(([key, input]) =>
      [key, input.type === "file" ? input.files[0] : input.value.trim()]));
    const fields = [run, ...Object.values(controls)];
    for (const control of fields) control.disabled = true;
    merged = undefined;
    state = "working";
    errorText = "";
    clear(json);
    clear(html);
    render();
    try {
      const selected = await readExternalSignalFiles(inputs);
      merged = withLocale(locale(), () => mergeExternalSignals(selected));
      download(json, JSON.stringify(merged, null, 2) + "\n", "report.json", "application/json");
      state = "ready";
      render();
    } catch (error) {
      merged = undefined;
      clear(json);
      const known = ["reportError", "captureError", "size"].includes(error.code);
      state = known ? error.code : "error";
      errorText = known ? "" : error.message;
      render();
    } finally {
      for (const control of fields) control.disabled = false;
    }
  }

  form.addEventListener("submit", execute);
  for (const input of Object.values(controls)) input.addEventListener("change", () => {
    if (run.disabled) return;
    merged = undefined;
    state = errorText = "";
    clear(json);
    clear(html);
    render();
  });
  const observer = new view.MutationObserver(render);
  observer.observe(doc.documentElement, { attributeFilter: ["lang"] });
  download(config, configuration, ".mcp.json", "application/json");
  render();
  return { renderLanguage: render };
}

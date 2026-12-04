import { createCrawlerLogAnalysis, LOG_FORMATS, MAX_LOG_FILES, renderCrawlerLogReport } from "./crawler-logs.mjs";
import { ROBOTS_BYTES } from "./robots.mjs";

const COPY = {
  en: {
    title: "Analyze crawler logs",
    local: "Read access logs in this browser. Files stay on this device.",
    formats: "Use nginx or Apache combined logs, Cloudflare Logpush HTTP Requests NDJSON, or Vercel Log Drains JSON or NDJSON. Basic CLF has no User-Agent.",
    file: "Access logs",
    format: "Input format",
    robotsFile: "robots.txt snapshot (optional)",
    robotsUrl: "Snapshot URL",
    scope: "Supply the robots.txt file and its URL to compare recorded HTTP 401, 403 and 500 responses with that snapshot. For logs without a hostname, use only logs from the snapshot’s site.",
    run: "Analyze logs",
    working: "Reading logs…",
    ready: "Analysis is ready.",
    files: "Select at least one log file.",
    count: "Select up to 1,000 log files.",
    robots: "Supply both a robots.txt file and its HTTP(S) URL ending in /robots.txt.",
    error: "Could not read the selected log files.",
    gzip: "This browser cannot read gzip files. Unpack the file and select it again.",
    json: "Download JSON",
    html: "Download HTML",
  },
  ko: {
    title: "크롤러 로그 분석",
    local: "액세스 로그를 이 브라우저에서 읽습니다. 파일은 이 기기에만 남습니다.",
    formats: "nginx·Apache Combined Log, Cloudflare Logpush HTTP Requests NDJSON, Vercel Log Drains JSON·NDJSON을 지원합니다. 기본 CLF에는 User-Agent가 없습니다.",
    file: "액세스 로그",
    format: "입력 형식",
    robotsFile: "robots.txt 스냅샷 (선택)",
    robotsUrl: "스냅샷 URL",
    scope: "기록된 HTTP 401, 403, 500 응답을 비교하려면 robots.txt 파일과 URL을 함께 지정하세요. 호스트 이름이 없는 로그는 스냅샷과 같은 사이트의 자료만 사용하세요.",
    run: "로그 분석",
    working: "로그를 읽는 중…",
    ready: "분석이 완료되었습니다.",
    files: "로그 파일을 하나 이상 선택하세요.",
    count: "로그 파일을 최대 1,000개 선택하세요.",
    robots: "robots.txt 파일과 /robots.txt로 끝나는 HTTP(S) URL을 함께 지정하세요.",
    error: "선택한 로그 파일을 읽지 못했습니다.",
    gzip: "이 브라우저는 gzip 파일을 읽을 수 없습니다. 압축을 풀고 다시 선택하세요.",
    json: "JSON 다운로드",
    html: "HTML 다운로드",
  },
  ja: {
    title: "クローラーログを分析",
    local: "このブラウザーでアクセスログを読み込みます。ファイルは端末内に留まります。",
    formats: "nginx・Apache の Combined Log、Cloudflare Logpush HTTP Requests の NDJSON、Vercel Log Drains の JSON・NDJSON に対応します。基本の CLF には User-Agent がありません。",
    file: "アクセスログ",
    format: "入力形式",
    robotsFile: "robots.txt スナップショット（任意）",
    robotsUrl: "スナップショットの URL",
    scope: "記録された HTTP 401、403、500 と照合するには、robots.txt ファイルと URL の両方を指定してください。ホスト名がないログは、同じサイトのログだけを使用してください。",
    run: "ログを分析",
    working: "ログを読み込み中…",
    ready: "分析が完了しました。",
    files: "ログファイルを少なくとも1つ選択してください。",
    count: "ログファイルは1,000件まで選択できます。",
    robots: "robots.txt ファイルと、/robots.txt で終わる HTTP(S) URL の両方を指定してください。",
    error: "選択したログファイルを読み込めませんでした。",
    gzip: "このブラウザーは gzip ファイルを読み込めません。解凍してから選択し直してください。",
    json: "JSON をダウンロード",
    html: "HTML をダウンロード",
  },
  es: {
    title: "Analizar registros de rastreadores",
    local: "Lee registros de acceso en este navegador. Los archivos permanecen en el dispositivo.",
    formats: "Admite registros combinados de nginx o Apache, Cloudflare Logpush HTTP Requests en NDJSON y Vercel Log Drains en JSON o NDJSON. CLF básico carece de User-Agent.",
    file: "Registros de acceso",
    format: "Formato de entrada",
    robotsFile: "Copia de robots.txt (opcional)",
    robotsUrl: "URL de la copia",
    scope: "Proporciona el archivo robots.txt y su URL para compararlo con las respuestas HTTP 401, 403 y 500 registradas. Si los registros no tienen nombre de host, usa solo los del sitio de la copia.",
    run: "Analizar registros",
    working: "Leyendo registros…",
    ready: "Análisis completado.",
    files: "Selecciona al menos un archivo de registro.",
    count: "Selecciona hasta 1.000 archivos de registro.",
    robots: "Indica el archivo robots.txt y su URL HTTP(S), que debe acabar en /robots.txt.",
    error: "No se pudieron leer los registros seleccionados.",
    gzip: "Este navegador no puede leer archivos gzip. Descomprímelos y vuelve a seleccionarlos.",
    json: "Descargar JSON",
    html: "Descargar HTML",
  },
  zh: {
    title: "分析爬虫日志",
    local: "在此浏览器中读取访问日志。文件留在本机。",
    formats: "支持 nginx 或 Apache 组合日志、Cloudflare Logpush HTTP Requests 的 NDJSON，以及 Vercel Log Drains 的 JSON 或 NDJSON。基本 CLF 不含 User-Agent。",
    file: "访问日志",
    format: "输入格式",
    robotsFile: "robots.txt 快照（可选）",
    robotsUrl: "快照网址",
    scope: "若要对照日志中的 HTTP 401、403 和 500 响应，请同时提供 robots.txt 文件和网址。对于没有主机名的日志，只能使用快照所在网站的日志。",
    run: "分析日志",
    working: "正在读取日志…",
    ready: "分析已完成。",
    files: "请至少选择一个日志文件。",
    count: "最多可选择 1,000 个日志文件。",
    robots: "请同时提供 robots.txt 文件和以 /robots.txt 结尾的 HTTP(S) 网址。",
    error: "无法读取所选日志文件。",
    gzip: "此浏览器无法读取 gzip 文件。请解压后重新选择。",
    json: "下载 JSON",
    html: "下载 HTML",
  },
};

function problem(code) {
  return Object.assign(new Error(code), { code });
}

export async function analyzeCrawlerLogSelections(files, options) {
  if (!files.length) throw problem("files");
  if (files.length > MAX_LOG_FILES) throw problem("count");
  const analysis = createCrawlerLogAnalysis(options);
  for (const file of files) {
    let stream = file.stream();
    if (/\.gz$/i.test(file.name)) {
      if (!globalThis.DecompressionStream) throw problem("gzip");
      stream = stream.pipeThrough(new DecompressionStream("gzip"));
    }
    const decoder = new TextDecoder();
    const reader = stream.getReader();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        analysis.write(decoder.decode(value, { stream: true }));
      }
      analysis.write(decoder.decode());
      analysis.endFile();
    } finally {
      reader.releaseLock();
    }
  }
  return analysis.result();
}

async function readSnapshot(file, address) {
  if (!file && !address) return undefined;
  let url;
  try { url = new URL(address); } catch { /* Show the translated input error below. */ }
  if (!file || !url || !["https:", "http:"].includes(url.protocol) || url.username || url.password ||
      url.pathname !== "/robots.txt" || url.search || url.hash) throw problem("robots");
  return { url: url.href, text: await file.slice(0, ROBOTS_BYTES + 1).text() };
}

export function mountCrawlerLogs(root, { lang = () => root.ownerDocument.documentElement.lang } = {}) {
  const doc = root.ownerDocument;
  const localize = () => (typeof lang === "function" ? lang() : lang)?.toLowerCase().split("-")[0] || "en";
  const copy = () => COPY[localize()] ?? COPY.en;
  const bindings = [];
  function element(tag, attributes = {}, ...children) {
    const node = doc.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    node.append(...children);
    return node;
  }
  function translated(tag, key) {
    const node = element(tag);
    bindings.push([node, key]);
    return node;
  }
  function input(label, control) {
    return element("label", {}, translated("span", label), control);
  }
  const files = element("input", { type: "file", multiple: "" });
  const format = element("select", {}, ...LOG_FORMATS.map(value => element("option", { value }, value)));
  const robotsFile = element("input", { type: "file", accept: ".txt,text/plain" });
  const robotsUrl = element("input", { type: "url", placeholder: "https://example.org/robots.txt" });
  const run = translated("button", "run");
  run.setAttribute("type", "submit");
  const status = element("p", { role: "status" });
  const json = translated("a", "json");
  const html = translated("a", "html");
  const downloads = element("nav", { hidden: "" }, json, html);
  const preview = element("iframe", { sandbox: "", hidden: "" });
  const panel = element("details", { class: "sv-crawler-logs" }, translated("summary", "title"),
    translated("p", "local"), translated("p", "formats"));
  const form = element("form", {},
    element("div", { class: "fields" }, input("file", files), input("format", format), input("robotsFile", robotsFile), input("robotsUrl", robotsUrl)),
    translated("p", "scope"), run);
  panel.append(form, status, downloads, preview);
  root.append(element("style", {}, `
    .sv-crawler-logs{box-sizing:border-box;margin:1rem auto 2rem;max-width:min(66rem,96%);padding:1rem 1.2rem;border:1px solid var(--line,#becbc5);border-radius:.8rem;font:1rem/1.55 system-ui,sans-serif}
    .sv-crawler-logs summary{cursor:pointer;font-weight:650}.sv-crawler-logs .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:1rem}.sv-crawler-logs label{display:grid;gap:.3rem}
    .sv-crawler-logs input,.sv-crawler-logs select,.sv-crawler-logs button{font:inherit;max-width:100%}.sv-crawler-logs nav:not([hidden]){display:flex;gap:1rem;margin:.8rem 0}
    .sv-crawler-logs iframe:not([hidden]){display:block;width:100%;height:36rem;border:1px solid var(--line,#becbc5);border-radius:.45rem}
  `), panel);

  let report;
  let state = "";
  const links = new Map();
  function clearDownloads() {
    for (const url of links.values()) URL.revokeObjectURL(url);
    links.clear();
  }
  function setDownload(anchor, body, mime, filename) {
    if (links.has(anchor)) URL.revokeObjectURL(links.get(anchor));
    const url = URL.createObjectURL(new Blob([body], { type: mime }));
    links.set(anchor, url);
    anchor.setAttribute("href", url);
    anchor.setAttribute("download", filename);
  }
  function render() {
    for (const [node, key] of bindings) node.textContent = copy()[key];
    status.textContent = copy()[state] ?? "";
    preview.setAttribute("title", copy().title);
    downloads.hidden = preview.hidden = !report;
    if (!report) return;
    const output = renderCrawlerLogReport(report, { locale: localize() === "ko" ? "ko" : "en" });
    setDownload(html, output, "text/html;charset=utf-8", "crawler-logs.html");
    preview.setAttribute("srcdoc", output);
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (run.disabled) return;
    const selected = [...files.files];
    const selectedFormat = format.value;
    const snapshotFile = robotsFile.files[0];
    const snapshotUrl = robotsUrl.value.trim();
    const controls = [run, files, format, robotsFile, robotsUrl];
    controls.forEach(control => { control.disabled = true; });
    report = undefined;
    clearDownloads();
    state = "working";
    render();
    try {
      const robots = await readSnapshot(snapshotFile, snapshotUrl);
      report = await analyzeCrawlerLogSelections(selected, { format: selectedFormat, robots });
      setDownload(json, JSON.stringify(report, null, 2) + "\n", "application/json", "crawler-logs.json");
      state = "ready";
    } catch (error) {
      state = ["files", "count", "robots", "gzip"].includes(error.code) ? error.code : "error";
    } finally {
      controls.forEach(control => { control.disabled = false; });
      render();
    }
  });
  const observer = new doc.defaultView.MutationObserver(render);
  observer.observe(doc.documentElement, { attributeFilter: ["lang"] });
  render();
}

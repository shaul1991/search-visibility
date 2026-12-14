import { GENERATION_HTML_BYTES, GENERATION_ROLES, GENERATION_TARGETS, generateGeoAssets, generationPageUrl,
  isGenerationMarkdown, isGenerationPage, pageEvidenceFromHtml, pageEvidenceFromMarkdown } from "./generate-assets.mjs";
import { withLocale } from "./locale.mjs";
import { ROBOTS_BYTES } from "./robots.mjs";

const COPY = {
  en: {
    title: "Generate SEO and AI search drafts",
    help: "Choose HTML or Markdown you intend to publish. Files stay in this browser. Review the drafts before publishing.",
    url: "Publication base URL", html: "Local HTML or Markdown files", robots: "Existing robots.txt", absent: "The site has no robots.txt",
    targets: "Draft files", policy: "AI crawler policy", roles: ["Search", "Training", "Grounding", "User requests"],
    modes: ["Keep", "Allow", "Block"], run: "Generate drafts", done: "Drafts ready to download", empty: "No drafts were generated",
    filesError: "Use up to 100 HTML or Markdown files (2 MiB each) and a robots.txt of up to 500 KiB.",
    urlError: "Use an HTTP(S) base URL without credentials, a query or a fragment.",
    failed: "Could not generate drafts.", download: "Download",
    warnings: {
      "page-noindex": "Skipped a page with a search exclusion directive",
      "page-truncated": "Skipped an incomplete page",
      "page-headers-unobserved": "HTTP headers were not observed",
      "page-other-origin": "Skipped a page from another origin",
      "asset-size-limit": "The draft reached its size limit",
      "existing-json-ld-invalid": "Fix the existing JSON-LD before generating a draft",
      "product-offer-unobserved": "Price and currency evidence is missing",
      "no-json-ld-draft": "No new supported structured data was identified",
      "robots-policy-required": "Choose a crawler policy",
      "robots-policy-unobserved": "Supply a complete robots.txt, or confirm that the site has none",
      "no-publishable-pages": "No usable page evidence",
    },
  },
  ko: {
    title: "SEO·AI 검색용 초안 생성",
    help: "게시할 HTML 또는 마크다운을 선택하세요. 브라우저에서만 파일을 읽습니다. 게시 전에 초안을 검토하세요.",
    url: "게시 기준 URL", html: "로컬 HTML·마크다운 파일", robots: "기존 robots.txt", absent: "사이트에 robots.txt가 없습니다",
    targets: "초안 파일", policy: "AI 크롤러 정책", roles: ["검색", "학습", "그라운딩", "사용자 요청"],
    modes: ["유지", "허용", "차단"], run: "초안 생성", done: "초안을 다운로드할 수 있습니다", empty: "생성된 초안이 없습니다",
    filesError: "HTML과 마크다운은 파일당 2 MiB, 최대 100개까지 선택하세요. robots.txt는 최대 500 KiB입니다.",
    urlError: "인증정보·쿼리·프래그먼트가 없는 HTTP(S) 기준 URL을 지정하세요.",
    failed: "초안을 생성하지 못했습니다.", download: "다운로드",
    warnings: {
      "page-noindex": "색인 제외 지시가 있는 페이지를 생략했습니다",
      "page-truncated": "내용을 모두 읽지 못한 페이지를 생략했습니다",
      "page-headers-unobserved": "HTTP 헤더 미관측",
      "page-other-origin": "다른 출처의 페이지를 생략했습니다",
      "asset-size-limit": "초안이 크기 상한에 도달했습니다",
      "existing-json-ld-invalid": "초안 생성 전에 기존 JSON-LD를 수정하세요",
      "product-offer-unobserved": "가격과 통화 근거가 부족합니다",
      "no-json-ld-draft": "새로 추가할 지원 구조화 데이터를 찾지 못했습니다",
      "robots-policy-required": "크롤러 정책을 선택하세요",
      "robots-policy-unobserved": "완전한 robots.txt를 추가하거나 사이트에 파일이 없음을 확인하세요",
      "no-publishable-pages": "사용할 수 있는 페이지 근거가 없습니다",
    },
  },
  ja: {
    title: "SEO・AI 検索向けの下書きを生成",
    help: "公開予定の HTML または Markdown を選択してください。ファイルはブラウザー内で処理されます。公開前に下書きを確認してください。",
    url: "公開先の基準 URL", html: "ローカルの HTML・Markdown ファイル", robots: "既存の robots.txt", absent: "サイトに robots.txt がありません",
    targets: "生成するファイル", policy: "AI クローラーの方針", roles: ["検索", "学習", "グラウンディング", "ユーザーリクエスト"],
    modes: ["維持", "許可", "拒否"], run: "下書きを生成", done: "下書きをダウンロードできます", empty: "下書きは生成されませんでした",
    filesError: "HTML と Markdown は1件あたり 2 MiB 以下で100件まで、robots.txt は 500 KiB 以下にしてください。",
    urlError: "認証情報、クエリ、フラグメントを含まない HTTP(S) の基準 URL を指定してください。",
    failed: "下書きを生成できませんでした。", download: "ダウンロード",
    warnings: {
      "page-noindex": "インデックス除外の指示があるページを除外しました",
      "page-truncated": "全体を読み取れなかったページを除外しました",
      "page-headers-unobserved": "HTTP ヘッダーは未確認です",
      "page-other-origin": "異なるオリジンのページを除外しました",
      "asset-size-limit": "下書きがサイズ上限に達しました",
      "existing-json-ld-invalid": "生成前に既存の JSON-LD を修正してください",
      "product-offer-unobserved": "価格と通貨の情報がありません",
      "no-json-ld-draft": "追加できる対応済みの構造化データが見つかりませんでした",
      "robots-policy-required": "クローラーの方針を選択してください",
      "robots-policy-unobserved": "完全な robots.txt を指定するか、サイトにファイルがないことを確認してください",
      "no-publishable-pages": "利用できるページの情報がありません",
    },
  },
  es: {
    title: "Generar borradores para SEO y búsqueda con IA",
    help: "Selecciona los archivos HTML o Markdown que quieras publicar. Se procesan en este navegador. Revisa los borradores antes de publicarlos.",
    url: "URL base de publicación", html: "Archivos HTML o Markdown locales", robots: "robots.txt existente", absent: "El sitio no tiene robots.txt",
    targets: "Archivos para generar", policy: "Política de rastreadores de IA", roles: ["Búsqueda", "Entrenamiento", "Fundamentación", "Solicitudes de usuarios"],
    modes: ["Mantener", "Permitir", "Bloquear"], run: "Generar borradores", done: "Borradores listos para descargar", empty: "No se generaron borradores",
    filesError: "Usa hasta 100 archivos HTML o Markdown de 2 MiB cada uno y un robots.txt de hasta 500 KiB.",
    urlError: "Usa una URL base HTTP(S) sin credenciales, parámetros ni fragmento.",
    failed: "No se pudieron generar los borradores.", download: "Descargar",
    warnings: {
      "page-noindex": "Se omitió una página con una directiva de exclusión",
      "page-truncated": "Se omitió una página incompleta",
      "page-headers-unobserved": "No se observaron las cabeceras HTTP",
      "page-other-origin": "Se omitió una página de otro origen",
      "asset-size-limit": "El borrador alcanzó el límite de tamaño",
      "existing-json-ld-invalid": "Corrige el JSON-LD existente antes de generar un borrador",
      "product-offer-unobserved": "Faltan datos de precio y moneda",
      "no-json-ld-draft": "No se identificaron datos estructurados nuevos compatibles",
      "robots-policy-required": "Elige una política de rastreo",
      "robots-policy-unobserved": "Añade un robots.txt completo o confirma que el sitio no tiene uno",
      "no-publishable-pages": "No hay datos de página utilizables",
    },
  },
  zh: {
    title: "生成用于 SEO 和 AI 搜索的草稿",
    help: "请选择准备发布的 HTML 或 Markdown 文件。文件仅在此浏览器中处理。发布前请审阅草稿。",
    url: "发布基准 URL", html: "本地 HTML 或 Markdown 文件", robots: "现有 robots.txt", absent: "网站没有 robots.txt",
    targets: "要生成的文件", policy: "AI 爬虫策略", roles: ["搜索", "训练", "检索增强", "用户请求"],
    modes: ["保持", "允许", "禁止"], run: "生成草稿", done: "草稿可供下载", empty: "未生成草稿",
    filesError: "最多可选 100 个 HTML 或 Markdown 文件，每个不超过 2 MiB，robots.txt 不超过 500 KiB。",
    urlError: "请输入不含凭据、查询参数或片段的 HTTP(S) 基准 URL。",
    failed: "无法生成草稿。", download: "下载",
    warnings: {
      "page-noindex": "已跳过带有索引排除指令的页面",
      "page-truncated": "已跳过内容不完整的页面",
      "page-headers-unobserved": "未观测 HTTP 响应头",
      "page-other-origin": "已跳过其他来源的页面",
      "asset-size-limit": "草稿已达到大小上限",
      "existing-json-ld-invalid": "生成草稿前请修复现有 JSON-LD",
      "product-offer-unobserved": "缺少价格和币种依据",
      "no-json-ld-draft": "未发现可新增的受支持结构化数据",
      "robots-policy-required": "请选择爬虫策略",
      "robots-policy-unobserved": "请提供完整的 robots.txt，或确认网站没有该文件",
      "no-publishable-pages": "没有可用的页面依据",
    },
  },
};

export function mountGeoGenerator(root, { lang = "en" } = {}) {
  const doc = root.ownerDocument;
  const view = doc.defaultView ?? globalThis;
  const locale = () => typeof lang === "function" ? lang() : lang;
  const words = () => COPY[locale()] ?? COPY.en;
  const make = (tag, props = {}) => Object.assign(doc.createElement(tag), props);
  const label = input => {
    const wrapper = make("label"), text = make("span");
    wrapper.append(text, input);
    return { wrapper, text };
  };
  const chooser = (accept, multiple = false) => make("input", { type: "file", accept, multiple });
  const title = make("summary"), help = make("p", { className: "help" });
  const url = make("input", { type: "url", placeholder: "https://example.org/" });
  const html = chooser(".html,.htm,.md,.markdown,text/html,text/markdown", true);
  const robots = chooser(".txt,text/plain");
  const absent = make("input", { type: "checkbox" });
  const fields = Object.entries({ url, html, robots, absent }).map(([key, input]) => ({ key, ...label(input) }));
  fields.at(-1).wrapper.className = "geo-check";
  const targets = make("fieldset"), targetLegend = make("legend");
  const policy = make("fieldset"), policyLegend = make("legend");
  const optionsGrid = make("div", { className: "geo-grid" });
  const selection = GENERATION_TARGETS.map(target => ({ target, input: make("input", { type: "checkbox", checked: true }) }));
  targets.append(targetLegend);
  for (const { target, input } of selection) {
    const wrapper = make("label", { className: "geo-check" });
    wrapper.append(input, ` ${target}`);
    targets.append(wrapper);
  }
  policy.append(policyLegend, optionsGrid);
  const roles = GENERATION_ROLES.map(role => {
    const input = make("select");
    const options = ["", "allow", "block"].map(value => make("option", { value }));
    input.append(...options);
    const field = label(input);
    optionsGrid.append(field.wrapper);
    return { role, input, options, ...field };
  });
  const run = make("button", { type: "button" });
  const summary = make("p");
  summary.setAttribute("role", "status");
  const downloads = make("ul"), warnings = make("ul");
  const panel = make("details", { className: "card sv-geo-generator" });
  panel.append(title, help, ...fields.map(({ wrapper }) => wrapper), targets, policy, run, summary, downloads, warnings);
  const styles = make("style", { textContent: `
    .sv-geo-generator summary { cursor: pointer; font-weight: 700; }
    .sv-geo-generator fieldset { border: 1px solid var(--line); border-radius: .5rem; margin: .75rem 0; padding: .5rem .75rem .75rem; min-width: 0; }
    .sv-geo-generator legend { font-weight: 600; }
    .sv-geo-generator .geo-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: .5rem 1rem; }
    .sv-geo-generator .geo-grid label { margin: 0; }
    .sv-geo-generator .geo-check { display: flex; align-items: center; gap: .4rem; margin: .4rem 0; }
    .sv-geo-generator .geo-check input { width: auto; min-height: 0; }
    .sv-geo-generator ul:empty { display: none; }
  ` });
  root.append(styles, panel);
  let result = null, failure = null, reading = false, revision = 0;
  const urls = [];

  function paint() {
    const copy = words();
    for (const file of urls.splice(0)) view.URL.revokeObjectURL(file);
    summary.textContent = failure ? copy[failure] :
      result ? (result.assets.length ? copy.done : copy.empty) : "";
    downloads.replaceChildren(...(result?.assets ?? []).map(({ path, content, url: source }) => {
      const item = make("li");
      const mime = path.endsWith(".json") ? "application/ld+json" : "text/plain;charset=utf-8";
      const href = view.URL.createObjectURL(new view.Blob([content], { type: mime }));
      urls.push(href);
      item.append(make("a", { href, download: path, textContent: `${copy.download} ${path}` }));
      if (source) item.append(` · ${source}`);
      return item;
    }));
    warnings.replaceChildren(...(result?.warnings ?? []).map(({ code, url: address, target }) => make("li", {
      textContent: [copy.warnings[code] ?? code, target, address].filter(Boolean).join(" · "),
    })));
  }

  function renderLanguage() {
    const copy = words();
    title.textContent = copy.title;
    help.textContent = copy.help;
    targetLegend.textContent = copy.targets;
    policyLegend.textContent = copy.policy;
    run.textContent = copy.run;
    for (const { key, text } of fields) text.textContent = copy[key];
    roles.forEach(({ text, options }, index) => {
      text.textContent = copy.roles[index];
      options.forEach((option, n) => { option.textContent = copy.modes[n]; });
    });
    paint();
  }

  root.addEventListener("input", () => {
    revision++;
    result = failure = null;
    paint();
  });
  run.addEventListener("click", async () => {
    if (reading) return;
    result = failure = null;
    const selected = selection.filter(({ input }) => input.checked).map(({ target }) => target);
    if (!selected.length) {
      failure = "empty";
      paint();
      return;
    }
    const files = Array.from(html.files ?? []);
    const robotsFile = robots.files?.[0];
    if (files.length > 100 || files.some(file => !isGenerationPage(file.name) || file.size > GENERATION_HTML_BYTES) ||
        (robotsFile && robotsFile.size > ROBOTS_BYTES)) {
      failure = "filesError";
      paint();
      return;
    }
    let base;
    if (files.length) {
      try {
        base = new URL(url.value);
        if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.search || base.hash) throw new Error();
        if (!base.pathname.endsWith("/")) base.pathname += "/";
      } catch {
        failure = "urlError";
        paint();
        return;
      }
    }
    const robotsPolicy = Object.fromEntries(roles.filter(({ input }) => input.value).map(({ role, input }) => [role, input.value]));
    const knownAbsent = absent.checked;
    const expected = revision;
    reading = run.disabled = true;
    try {
      const pages = [];
      for (const file of files) {
        const url = generationPageUrl([file.name], base).href;
        const body = await file.text();
        pages.push(isGenerationMarkdown(file.name) ? pageEvidenceFromMarkdown(body, url) :
          pageEvidenceFromHtml(body, url, { headersObserved: false }));
      }
      const robotsText = robotsFile ? await robotsFile.text() : knownAbsent ? "" : undefined;
      const next = withLocale(locale() === "ko" ? "ko" : "en", () => generateGeoAssets({ targets: selected, pages, robotsPolicy, robotsText }));
      if (revision === expected) result = next;
    } catch {
      if (revision === expected) failure = "failed";
    } finally {
      reading = run.disabled = false;
      paint();
    }
  });
  renderLanguage();
  return { renderLanguage };
}

// GitHub Pages(search-visibility.js.org)에 올릴 정적 파일을 만든다.
// 점검 화면은 Worker가 그리는 HTML이고, import/는 파일을 브라우저에서만 처리하는 가져오기·비교 화면이다.
// privacy/는 Chrome 웹 스토어에 등록하는 확장 프로그램 개인정보처리방침이다.
// 사용법: node scripts/build-pages.mjs <출력 폴더>
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { isCliEntry } from "../skills/seo-orchestrator/scripts/cli-entry.mjs";
import worker from "../web/worker.mjs";
import { BROWSER_SOURCES } from "./browser-modules.mjs";

const root = new URL("../", import.meta.url);
const ORIGIN = "https://search-visibility.js.org";
const API_BASE = "https://search-visibility-web.shaul1991.workers.dev";
const API_CALL = 'fetch("/api/audit?url="';

// 가져온 파일을 밖으로 보낼 수 없게 연결을 막는다. extension/import.html과 같은 정책이다.
// 미리보기(srcdoc iframe)는 이 정책을 물려받으므로 화이트라벨 로고가 보이도록 https 이미지만 허용한다.
// 미리보기 문서의 자체 CSP가 함께 적용되어, 로고가 없는 보고서는 여전히 이미지를 요청하지 않는다. 스크립트 정책은 그대로다.
export const IMPORT_CSP = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src https:; connect-src 'none'; base-uri 'none'; form-action 'none'";

const importPage = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="${IMPORT_CSP}" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="referrer" content="no-referrer" />
  <title>Import &amp; compare · Search Visibility</title>
  <meta name="description" content="Build a search visibility report from your own export files, open one saved report.json, or compare up to ten reports. Files are processed in your browser and are not uploaded." />
  <link rel="canonical" href="${ORIGIN}/import/" />
</head>
<body>
  <main id="app" data-home="../">
    <noscript>
      <p>This page needs JavaScript.</p>
      <p lang="ko">이 화면은 JavaScript가 필요합니다.</p>
      <p lang="ja">このページには JavaScript が必要です。</p>
      <p lang="es">Esta página necesita JavaScript.</p>
      <p lang="zh">此页面需要 JavaScript。</p>
    </noscript>
  </main>
  <script type="module" src="main.mjs"></script>
</body>
</html>
`;

// CSP가 인라인 스크립트를 막으므로 시작 코드를 파일로 둔다.
const importMain = `import { mountImportApp } from "./lib/import-app.mjs";
import { mountRoadmapImport } from "./lib/roadmap-import.mjs";

const root = document.getElementById("app");
mountImportApp(root, { homeHref: root.dataset.home });
mountRoadmapImport(root);
`;

async function workerText(path) {
  const response = await worker.fetch(new Request(`${ORIGIN}${path}`), {}, {});
  if (!response.ok) throw new Error(`The Worker returned HTTP ${response.status} for ${path}`);
  return response.text();
}

// GitHub Pages에는 API가 없으므로 Worker의 절대 주소를 부른다.
async function homePage() {
  const page = await workerText("/");
  if (!page.includes(API_CALL)) throw new Error(`The page no longer contains ${API_CALL}. Update the API base rewrite.`);
  const html = page.replaceAll(API_CALL, `fetch("${API_BASE}/api/audit?url="`);
  if (/fetch\(\s*["'`]\/api\//.test(html)) throw new Error("A relative /api/ request remains. GitHub Pages cannot serve it.");
  return html;
}

export async function buildPages(outDir) {
  const out = resolve(outDir);
  const texts = new Map([
    ["index.html", await homePage()],
    ["CNAME", `${new URL(ORIGIN).host}\n`],
    [".nojekyll", ""],
    ["robots.txt", await workerText("/robots.txt")],
    ["sitemap.xml", await workerText("/sitemap.xml")],
    ["llms.txt", await workerText("/llms.txt")],
    ["import/index.html", importPage],
    ["import/main.mjs", importMain],
  ]);
  const copies = new Map([
    ["logo.png", "docs/assets/logo.png"],
    ["privacy/index.html", "web/privacy.html"],
    ...[...BROWSER_SOURCES].map(([name, source]) => [`import/lib/${name}`, source]),
  ]);
  await mkdir(join(out, "import", "lib"), { recursive: true });
  await mkdir(join(out, "privacy"), { recursive: true });
  for (const [path, body] of texts) await writeFile(join(out, path), body);
  for (const [path, source] of copies) await copyFile(new URL(source, root), join(out, path));
  return [...texts.keys(), ...copies.keys()];
}

if (isCliEntry(import.meta.url)) {
  const [outDir, ...rest] = process.argv.slice(2);
  if (!outDir || rest.length) {
    console.error("Usage: node scripts/build-pages.mjs <output folder>");
    process.exitCode = 2;
  } else {
    buildPages(outDir).then((files) => console.log(`Wrote ${files.length} files to ${outDir}`), (error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}

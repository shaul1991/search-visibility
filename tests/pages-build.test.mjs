// GitHub Pages 정적 파일 빌드. 가져오기 화면에 필요한 모듈이 모두 있고 밖으로 보낼 수 없는지 확인한다.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BROWSER_SOURCES } from "../scripts/browser-modules.mjs";
import { IMPORT_CSP } from "../scripts/build-pages.mjs";
import worker from "../web/worker.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8");
const origin = "https://search-visibility.js.org";
const served = async (path) => (await worker.fetch(new Request(`${origin}${path}`), {}, {})).text();
let out;
const built = (path) => readFileSync(join(out, path), "utf8");

before(async () => {
  out = await mkdtemp(join(tmpdir(), "visibility-pages-"));
  const run = spawnSync(process.execPath, ["scripts/build-pages.mjs", join(out, "dist")], { cwd: root, encoding: "utf8", timeout: 30_000 });
  assert.equal(run.status, 0, run.stderr);
  out = join(out, "dist");
});
after(() => rm(dirname(out), { recursive: true, force: true }));

// 정적·동적 import와 re-export의 대상.
const specifiers = (source) => [...source.matchAll(/(?:^\s*(?:import|export)\b[^;"']*?from\s*|^\s*import\s*|\bimport\(\s*)["']([^"']+)["']/gm)]
  .map((match) => match[1]);

// 상대 경로 import를 따라간다. 브라우저에서 읽는 파일은 다른 형태의 import가 없어야 한다.
function imports(base, entry, { node = false, seen = new Set() } = {}) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  const source = readFileSync(resolve(base, entry), "utf8");
  // The generated browser entry's imports resolve in dist/import, not next to the build script.
  const code = entry === "scripts/build-pages.mjs" ? source.replace(/^const importMain = \`[\s\S]*?^\`;/m, "") : source;
  for (const specifier of specifiers(code)) {
    if (node && specifier.startsWith("node:")) continue;
    assert.ok(specifier.startsWith("./") || specifier.startsWith("../"), `${entry} imports ${specifier}, which the browser cannot load`);
    const target = relative(base, resolve(base, dirname(entry), specifier)).split(sep).join("/");
    assert.ok(existsSync(resolve(base, target)), `${entry} imports missing ${target}`);
    imports(base, target, { node, seen });
  }
  return seen;
}

test("the checklist files are the Worker responses with the API base rewritten", async () => {
  const home = await served("/");
  const html = built("index.html");
  assert.equal(html, home.replaceAll('fetch("/api/audit?url="', 'fetch("https://search-visibility-web.shaul1991.workers.dev/api/audit?url="'));
  assert.match(html, /fetch\("https:\/\/search-visibility-web\.shaul1991\.workers\.dev\/api\/audit\?url="/);
  assert.doesNotMatch(html, /fetch\(\s*["'`]\/api\//);
  assert.equal(built("CNAME"), "search-visibility.js.org\n");
  assert.equal(built(".nojekyll"), "");
  for (const name of ["robots.txt", "sitemap.xml", "llms.txt"]) assert.equal(built(name), await served(`/${name}`), name);
  assert.deepEqual(readFileSync(join(out, "logo.png")), readFileSync(join(root, "docs/assets/logo.png")));
  assert.deepEqual(readdirSync(out).sort(), [".nojekyll", "CNAME", "import", "index.html", "llms.txt", "logo.png", "privacy", "robots.txt", "sitemap.xml"]);
});

test("the extension privacy policy has the same sections in 5 languages and runs no scripts", () => {
  const html = built("privacy/index.html");
  assert.equal(html, read("web/privacy.html"));
  assert.doesNotMatch(html, /<script|\son\w+=/i);
  assert.match(html, /<link rel="canonical" href="https:\/\/search-visibility\.js\.org\/privacy\/" \/>/);
  const articles = [...html.matchAll(/<article id="(\w+)" lang="(\w+)">([\s\S]*?)<\/article>/g)];
  assert.deepEqual(articles.map(([, id]) => id), ["en", "ko", "ja", "es", "zh"]);
  for (const [, id, lang, body] of articles) {
    assert.equal(lang, id);
    assert.ok(html.includes(`<a href="#${id}" lang="${id}">`), id);
    assert.equal(body.match(/<h2>/g).length, 6, id);
    assert.equal(body.match(/<li>/g).length, 10, id);
    for (const word of ["Cloudflare", "GitHub", "robots.txt", "llms-full.txt", "2026"]) assert.ok(body.includes(word), `${id}: ${word}`);
  }
});

test("the import folder holds every browser module and loads only its own files", async () => {
  assert.deepEqual(readdirSync(join(out, "import")).sort(), ["index.html", "lib", "main.mjs"]);
  assert.deepEqual(readdirSync(join(out, "import/lib")).sort(), [...BROWSER_SOURCES.keys()].sort());
  for (const [name, source] of BROWSER_SOURCES) assert.equal(built(`import/lib/${name}`), read(source), name);
  const loaded = imports(join(out, "import"), "main.mjs");
  for (const module of ["import-app", "visibility-comparison", "locale", "roadmap-import", "crawler-logs-ui", "generate-assets-ui"]) {
    assert.ok(loaded.has(`lib/${module}.mjs`), module);
  }
  for (const name of BROWSER_SOURCES.keys()) {
    for (const specifier of specifiers(built(`import/lib/${name}`))) assert.match(specifier, /^\.\/[a-z-]+\.mjs$/, `${name}: ${specifier}`);
    assert.doesNotMatch(built(`import/lib/${name}`), /["']node:/, name);
  }
  const app = await import(pathToFileURL(join(out, "import/lib/import-app.mjs")).href);
  assert.equal(typeof app.mountImportApp, "function");
  assert.match(built("import/main.mjs"), /mountImportApp\(root, \{ homeHref: root\.dataset\.home \}\)/);
  assert.match(built("import/main.mjs"), /mountRoadmapImport\(root\)/);
});

test("both import pages forbid uploads and run no inline script", () => {
  const directives = Object.fromEntries(IMPORT_CSP.split("; ").map((entry) => [entry.split(" ")[0], entry.split(" ").slice(1).join(" ")]));
  assert.deepEqual(directives, {
    "default-src": "'none'", "script-src": "'self'", "style-src": "'unsafe-inline'", "img-src": "https:",
    "connect-src": "'none'", "base-uri": "'none'", "form-action": "'none'",
  });
  for (const [page, script] of [[built("import/index.html"), "main.mjs"], [read("extension/import.html"), "import.mjs"]]) {
    assert.ok(page.includes(`<meta http-equiv="Content-Security-Policy" content="${IMPORT_CSP}" />`));
    // 정책은 그 뒤의 내용에만 적용되므로 스크립트보다 앞에 둔다.
    assert.ok(page.indexOf("Content-Security-Policy") < page.indexOf("<script"));
    assert.deepEqual([...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((match) => [match[0].includes(`src="${script}"`), match[1]]), [[true, ""]]);
    assert.doesNotMatch(page, /\son[a-z]+=|javascript:|<form\b/i);
    assert.match(page, /<main id="app"/);
  }
  assert.match(built("import/index.html"), /<main id="app" data-home="\.\.\/">/);
  const extension = resolve(root, "extension");
  assert.ok(imports(extension, "import.mjs").has("import-app.mjs"));
});

test("the build script requires one output folder", () => {
  const run = spawnSync(process.execPath, ["scripts/build-pages.mjs"], { cwd: root, encoding: "utf8", timeout: 30_000 });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /Usage: node scripts\/build-pages\.mjs <output folder>/);
});

test("the web deployment runs the build script and triggers on everything it reads", () => {
  const workflow = read(".github/workflows/deploy-web.yml");
  assert.match(workflow, /run: node scripts\/build-pages\.mjs gh-pages-dist\n/);
  assert.doesNotMatch(workflow, /<<'EOF'/);
  // 빌드 스크립트의 import를 따라가면 Worker가 번들하는 모듈까지 모두 나온다.
  const inputs = new Set([...BROWSER_SOURCES.values(), ...imports(root, "scripts/build-pages.mjs", { node: true }), "docs/assets/logo.png"]);
  assert.ok(inputs.has("web/audit.mjs"));
  for (const path of inputs) {
    if (!path.startsWith("web/")) assert.ok(workflow.includes(`- "${path}"`), `deploy-web.yml paths are missing ${path}`);
  }
  for (const [, path] of workflow.matchAll(/^ {6}- "([^"*]+)"$/gm)) assert.ok(existsSync(resolve(root, path)), `deploy-web.yml lists missing ${path}`);
});

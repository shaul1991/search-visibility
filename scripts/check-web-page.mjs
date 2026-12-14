// 웹 체크리스트 화면의 인라인 스크립트를 최소 DOM 대역에서 실제로 실행해 본다. 외부 의존성과 네트워크를 쓰지 않는다.
// 화면 스크립트는 모듈 함수를 fn.toString()으로 붙여 만든다. 번들러가 그 소스에 정의 없는 식별자
// (v1.6.0~v1.10.0의 __name, 이름이 바뀐 모듈 상수 등)를 남기면 grep으로는 다 잡을 수 없으므로,
// 5개 로케일에서 결과 화면을 그리고 복사·내려받기·스냅샷·CI 게이트 버튼을 눌러 예외가 없는지 확인한다.
// 사용법: node scripts/check-web-page.mjs <wrangler deploy --dry-run --outdir로 만든 worker.js | 받은·빌드한 index.html>
// node:vm은 보안 경계가 아니다. 대역 객체를 거쳐 호스트의 process에 닿을 수 있으므로, 배포된 페이지처럼 원격에서 받은
// HTML은 시크릿이 없는 환경에서 실행한다(release.yml check-worker job, env -i).
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { isCliEntry } from "../skills/seo-orchestrator/scripts/cli-entry.mjs";
import { runWebAudit } from "../web/audit.mjs";

export const PAGE_LOCALES = ["en", "ko", "ja", "es", "zh"];
const WORKER_ORIGIN = "https://search-visibility-web.shaul1991.workers.dev";
const COPY_BUTTONS = ["copy-prompt-btn", "copy-link-btn", "copy-md-btn", "copy-badge-btn", "copy-monitor-btn"];
const OTHER_BUTTONS = ["download-html-btn", "download-json-btn", "download-sarif", "save-snapshot-btn"];
const CI_QUERY = "&failOn=noindex,missing-canonical,blocked-ai-bots&minScore=90&severity=warning";
const FIXTURE_URL = "https://demo.example/docs?ref=check";
const FIXTURE = new Map([
  [FIXTURE_URL, ["text/html; charset=utf-8", `<!doctype html><html lang="en"><head><title>Docs fixture</title>
<meta name="description" content="Fixture page for the web page check.">
<link rel="canonical" href="https://demo.example/docs">
<meta property="og:title" content="Docs fixture"><meta property="og:image" content="https://demo.example/og.png">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"Docs fixture"}</script>
</head><body><h1>Docs</h1><p>Fixture.</p></body></html>`]],
  ["https://demo.example/robots.txt", ["text/plain", "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n\nSitemap: https://demo.example/sitemap.xml\n"]],
  ["https://demo.example/llms.txt", ["text/markdown", "# Demo\n> Fixture docs.\n\n## Docs\n- [Docs](https://demo.example/docs): Guide\n"]],
]);

// 화면이 그릴 점검 결과. 실제 runWebAudit으로 만들되, 응답은 위 고정 값만 쓴다.
export async function fixtureReport() {
  const report = await runWebAudit(FIXTURE_URL, {
    lang: "en",
    fetchImpl: async (requested) => {
      const hit = FIXTURE.get(String(requested instanceof Request ? requested.url : requested));
      return hit ? new Response(hit[1], { headers: { "content-type": hit[0] } }) : new Response("", { status: 404 });
    },
  });
  return JSON.parse(JSON.stringify(report));
}

export function inlineScript(html) {
  const match = String(html).match(/<script>\n([\s\S]*?)\n {2}<\/script>/);
  if (!match) throw new Error("The page has no inline <script> block.");
  return match[1];
}

// 번들러 도우미(__name, __publicField 등)는 정의 없이 호출되면 바로 ReferenceError다. 실행 경로와 상관없이 잡는다.
export function undefinedHelpers(script) {
  const called = new Set([...script.matchAll(/(?<![\w$.])(__[A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]));
  return [...called].filter((name) => !new RegExp(`(?:const|let|var|function)\\s+${name.replace(/\$/g, "\\$")}(?![\\w$])`).test(script));
}

export function openPage(script, search, clipboard) {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const listeners = {};
      elements.set(id, {
        id, value: "", textContent: "", innerHTML: "", href: "", checked: false, disabled: false, open: undefined,
        style: {}, dataset: {}, listeners,
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        getAttribute: () => null, setAttribute() {}, removeAttribute() {}, appendChild() {}, remove() {}, focus() {}, click() {},
        addEventListener(type, handler) { listeners[type] = handler; },
      });
    }
    return elements.get(id);
  };
  const timers = [];
  const storage = new Map();
  let created = 0;
  const RealURL = URL;
  const PageURL = function PageURL(...args) { return new RealURL(...args); };
  PageURL.createObjectURL = () => "blob:check";
  PageURL.revokeObjectURL = () => {};
  const context = vm.createContext({
    URL: PageURL, URLSearchParams, Blob,
    setTimeout: (fn, ms) => { timers.push([fn, ms]); return timers.length; },
    clearTimeout() {},
    location: { search, origin: WORKER_ORIGIN, href: `${WORKER_ORIGIN}/${search}` },
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: (key) => storage.delete(key) },
    navigator: { languages: ["en"], clipboard },
    history: { replaceState() {} },
    document: {
      documentElement: {}, activeElement: null, body: { appendChild() {}, removeChild() {} },
      getElementById: element, querySelectorAll: () => [],
      createElement: (tag) => element(`__created_${tag}_${created++}`),
    },
  });
  vm.runInContext(script, context, { filename: "web-page-inline.js" });
  return { context, elements, timers };
}

async function click(target) {
  return target.listeners.click({ currentTarget: target, target, preventDefault() {} });
}

// 문제 목록을 돌려준다. 빈 배열이면 통과다.
export async function checkWebPage(html, { report } = {}) {
  const script = inlineScript(html);
  const problems = undefinedHelpers(script).map((name) => `${name}(...) is called but never defined`);
  const data = report ?? await fixtureReport();
  const clipboards = {
    granted: { writeText: async () => {} },
    denied: { writeText: () => Promise.reject(new Error("NotAllowedError")) },
  };
  for (const lang of PAGE_LOCALES) {
    for (const [mode, clipboard] of Object.entries(clipboards)) {
      for (const ci of [false, true]) {
        const scenario = `${lang}, clipboard ${mode}${ci ? ", CI gate" : ""}`;
        try {
          const page = openPage(script, `?lang=${lang}${ci ? CI_QUERY : ""}`, clipboard);
          if (typeof page.context.renderReport !== "function") throw new Error("renderReport is not defined");
          page.context.renderReport(structuredClone(data));
          for (const id of COPY_BUTTONS) {
            const button = page.elements.get(id);
            if (!button?.listeners.click) { problems.push(`${scenario}: #${id} has no click handler`); continue; }
            const copied = await click(button);
            if (copied !== (mode === "granted")) problems.push(`${scenario}: #${id} reported copied=${copied}`);
          }
          for (const id of OTHER_BUTTONS) {
            const button = page.elements.get(id);
            if (button?.listeners.click) await click(button);
            else if (id !== "download-sarif" || ci) problems.push(`${scenario}: #${id} has no click handler`);
          }
          // 스냅샷 저장 뒤 다시 그리면 이전 결과와 비교하는 경로까지 돈다.
          for (const [fn] of page.timers.splice(0)) await fn();
        } catch (error) {
          problems.push(`${scenario}: ${error?.name || "Error"}: ${error?.message || error}`);
        }
      }
    }
  }
  return problems;
}

// GitHub Actions 워크플로 명령의 메시지 이스케이프(%, CR, LF).
export function workflowCommandData(text) {
  return String(text).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

export async function loadPage(path) {
  if (/\.html?$/i.test(path)) return readFile(path, "utf8");
  const worker = (await import(pathToFileURL(resolve(path)).href)).default;
  const response = await worker.fetch(new Request(`${WORKER_ORIGIN}/?lang=en`), {}, {});
  if (!response.ok) throw new Error(`The Worker returned HTTP ${response.status} for /`);
  return response.text();
}

if (isCliEntry(import.meta.url)) {
  const [path] = process.argv.slice(2);
  if (!path) {
    console.error("Usage: node scripts/check-web-page.mjs <worker bundle .js | page .html>");
    process.exit(2);
  }
  const problems = await checkWebPage(await loadPage(path));
  if (problems.length) {
    // 문제 문구에는 페이지가 던진 오류 메시지가 들어간다. 줄바꿈으로 다른 워크플로 명령을 만들지 못하게 이스케이프한다.
    for (const problem of [...new Set(problems)].slice(0, 20)) console.error(`::error title=Web page script check failed::${workflowCommandData(problem)}`);
    process.exit(1);
  }
  console.log(`OK: the inline page script rendered a report and ran every button in ${PAGE_LOCALES.length} locales (${path}).`);
}

import { mkdir, open, readdir, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { t } from "./locale.mjs";
import { REPORT_PREAMBLE } from "./report-html.mjs";
import { buildMonitorWorkflow } from "./monitor-template.mjs";

// Older releases had no marker. Their offline CSP and stylesheet openings
// identify the report, comparison/history and crawler log templates.
const legacyCsp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';`;
const legacyStyles = [
  "</title><style>\n  :root { color-scheme: light; --ink: #192c29; --muted: #455d57;",
  "</title><style>\nbody{font:1rem/1.5 system-ui,sans-serif;color:#14243a;background:#f4f7fa;",
  "</title><style>body{font:1rem/1.55 system-ui,sans-serif;margin:1rem;color:#192c29;background:#f5f8f6;",
];

async function isReportHtml(file) {
  let handle;
  try {
    handle = await open(file, "r");
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(4096), 0, 4096, 0);
    const head = buffer.toString("utf8", 0, bytesRead);
    return head.startsWith(REPORT_PREAMBLE) ||
      (head.startsWith("<!doctype html>") && head.includes(legacyCsp) && legacyStyles.some(css => head.includes(css)));
  } catch {
    // Preserve unreadable pages for the audit to report as collection errors.
    return false;
  } finally {
    await handle?.close();
  }
}

export async function localAuditTargets(directory, max = 101) {
  const root = resolve(directory);
  const targets = [];
  const queue = [root];
  for (let index = 0; index < queue.length && targets.length < max; index++) {
    const folder = queue[index];
    const entries = await readdir(folder, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const file = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (queue.length >= 10000) throw new Error(t("HTML 디렉터리 탐색 한도를 초과했습니다.", "The HTML directory discovery limit was exceeded."));
        queue.push(file);
      } else if (entry.isFile() && /\.html?$/i.test(entry.name) && !await isReportHtml(file)) {
        targets.push(relative(root, file));
      }
      if (targets.length >= max) break;
    }
  }
  if (!targets.length) throw new Error(t("디렉터리에서 HTML 파일을 찾을 수 없습니다.", "No HTML files were found in the directory."));
  return { root, targets };
}

export async function writeCiWorkflow(path = ".github/workflows/search-visibility.yml") {
  const file = resolve(path);
  await mkdir(resolve(file, ".."), { recursive: true });
  const contents = `name: Search Visibility
on:
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
        with:
          node-version: 24
      - name: Audit the preview URL
        env:
          SEARCH_VISIBILITY_URL: \${{ vars.SEARCH_VISIBILITY_URL }}
        run: |
          test -n "$SEARCH_VISIBILITY_URL" || { echo "Set the SEARCH_VISIBILITY_URL repository variable."; exit 2; }
          npx --yes search-visibility "$SEARCH_VISIBILITY_URL" --ci --min-score 80 --ci-format github-annotations --lang en
`;
  try {
    await writeFile(file, contents, { flag: "wx" });
  } catch (error) {
    if (error.code === "EEXIST") throw new Error(t("기존 CI 워크플로를 유지했습니다.", "The CI workflow already exists."));
    throw error;
  }
  return file;
}

export async function writeMonitorWorkflow(path = ".github/workflows/search-visibility-monitor.yml", options = {}) {
  const file = resolve(path);
  await mkdir(resolve(file, ".."), { recursive: true });
  const contents = buildMonitorWorkflow(options);
  try {
    await writeFile(file, contents, { flag: "wx" });
  } catch (error) {
    if (error.code === "EEXIST") throw new Error(t("기존 모니터링 워크플로를 유지했습니다.", "The monitor workflow already exists."));
    throw error;
  }
  return file;
}

// Workflow commands use fixed severity and escaped data. A URL is not a source file.
export function githubAnnotations(findings) {
  const escape = text => String(text ?? "").replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  const property = text => escape(text).replace(/:/g, "%3A").replace(/,/g, "%2C");
  return findings.map(({ item, target, detail, level }) => {
    const file = typeof target === "string" && !/^(?:\.\.(?:[\\/]|$)|[\\/]|[a-z][a-z\d+.-]*:)/i.test(target)
      ? ` file=${property(target.replaceAll("\\", "/"))}` : "";
    return `::${level === "WARN" ? "warning" : "error"}${file}::${escape([item, target, detail].filter(Boolean).join(" · "))}`;
  });
}

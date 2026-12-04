import { link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { t } from "./locale.mjs";
import { ecosystemMarkdown, ecosystemRecipe } from "./mcp-ecosystem.mjs";

const MAX_BYTES = 16 * 1024 * 1024;
export const LATEST_REPORT_URI = "visibility://reports/latest";
export const ECOSYSTEM_GUIDE_URI = "visibility://guides/mcp-ecosystem";
const marker = ".latest-report";
const inside = (root, path) => {
  const difference = relative(root, path);
  return !isAbsolute(difference) && difference !== ".." && !difference.startsWith(".." + sep);
};
const outside = () => new Error(t("MCP 파일 경로는 서버의 프로젝트 디렉터리 안에 있어야 합니다.", "MCP paths must remain inside the server project directory."));
const missing = error => error.code === "ENOENT" || error.code === "ENOTDIR";

export async function projectPath(path = ".", { create = false, cwd = process.cwd() } = {}) {
  const root = await realpath(cwd);
  const requested = resolve(root, path);
  if (!inside(root, requested)) throw outside();
  let parent = requested;
  while (true) {
    try {
      const actual = await realpath(parent);
      if (!inside(root, actual)) throw outside();
      return resolve(actual, relative(parent, requested));
    } catch (error) {
      if (!create || !missing(error) || parent === root) throw error;
      if (await lstat(parent).then(() => true, error => missing(error) ? false : Promise.reject(error))) throw outside();
      parent = dirname(parent);
    }
  }
}

export async function readProjectText(name) {
  const path = await projectPath(name);
  const info = await stat(path);
  if (!info.isFile() || info.size > MAX_BYTES) throw new Error(t("16 MiB 이하의 일반 파일을 지정하세요.", "Use a regular file of at most 16 MiB."));
  return readFile(path, "utf8");
}

export async function writeProjectJson(name, value) {
  const path = await projectPath(name, { create: true });
  await mkdir(dirname(path), { recursive: true });
  const temp = await mkdtemp(join(dirname(path), ".visibility-"));
  try {
    const file = join(temp, "report.json");
    await writeFile(file, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
    await link(file, path);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
  return relative(await realpath(process.cwd()), path);
}

export async function checkEcosystem({ projectDir, goal } = {}) {
  const directory = await projectPath(projectDir);
  if (!(await stat(directory)).isDirectory()) throw new Error(t("프로젝트 디렉터리를 지정하세요.", "Provide a project directory."));
  const names = [".mcp.json", "package.json", ".github/workflows", "robots.txt", "llms.txt"];
  const found = await Promise.all(names.map(async name => {
    try {
      await projectPath(join(directory, name));
      return true;
    } catch (error) {
      if (missing(error) || error.message === outside().message) return false;
      throw error;
    }
  }));
  return { ...ecosystemRecipe(goal), files: Object.fromEntries(names.map((name, index) => [name, found[index]])) };
}

export function ecosystemResources() {
  return [
    { uri: LATEST_REPORT_URI, name: t("최근 감사 보고서", "Latest saved report"), mimeType: "application/json" },
    { uri: ECOSYSTEM_GUIDE_URI, name: t("MCP 연동 가이드", "MCP ecosystem guide"), mimeType: "text/markdown" },
  ];
}

// The normal report directory already contains saved local audits. A marker tracks
// custom output folders within the same project, without exposing outside paths.
export async function rememberReport(path) {
  const root = await realpath(process.cwd());
  if (!inside(root, resolve(path))) return;
  try {
    const directory = await projectPath("visibility-reports", { create: true });
    await mkdir(directory, { recursive: true });
    const pointer = join(directory, marker);
    // A failed update must not invalidate a successfully created report.
    const temp = await mkdtemp(join(directory, ".latest-"));
    try {
      const file = join(temp, marker);
      await writeFile(file, relative(root, path) + "\n", { mode: 0o600 });
      await rename(file, pointer);
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  } catch { /* A resource can still find reports in the default directory. */ }
}

async function latestReport() {
  const folders = await readdir(await projectPath("visibility-reports"), { withFileTypes: true })
    .catch(error => missing(error) ? [] : Promise.reject(error));
  const paths = folders.filter(entry => entry.isDirectory() && !entry.name.startsWith("."))
    .sort((a, b) => b.name.localeCompare(a.name)).slice(0, 100)
    .map(entry => join("visibility-reports", entry.name, "report.json"));
  try {
    const pointed = (await readProjectText(join("visibility-reports", marker))).trim();
    if (pointed) paths.unshift(pointed);
  } catch { /* fall back to default report folders */ }
  let latest;
  for (const path of paths) {
    try {
      const file = await projectPath(path);
      const info = await stat(file);
      if (!info.isFile() || info.size > MAX_BYTES || (latest && info.mtimeMs < latest.modified)) continue;
      const text = await readFile(file, "utf8");
      const data = JSON.parse(text.replace(/^\uFEFF/, ""));
      if (data.schemaVersion === 1 && data.site?.pages && data.ai) latest = { text, modified: info.mtimeMs };
    } catch { /* Skip unreadable and incomplete artifacts. */ }
  }
  if (!latest) throw new Error(t("프로젝트에 저장된 감사 보고서가 없습니다.", "No saved audit report was found in this project."));
  return latest.text;
}

export async function readEcosystemResource(uri) {
  if (uri === ECOSYSTEM_GUIDE_URI) return { uri, mimeType: "text/markdown", text: ecosystemMarkdown() };
  if (uri === LATEST_REPORT_URI) return { uri, mimeType: "application/json", text: await latestReport() };
  return null;
}

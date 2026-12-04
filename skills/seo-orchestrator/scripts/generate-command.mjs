import { link, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { GENERATION_HTML_BYTES, generationPageUrl, isGenerationHome, isGenerationMarkdown, isGenerationPage,
  pageEvidenceFromHtml, pageEvidenceFromMarkdown } from "./generate-assets.mjs";
import { crawlLimit, crawlSite } from "./internal-crawl.mjs";
import { t } from "./locale.mjs";
import { readRobots, ROBOTS_BYTES } from "./robots.mjs";

const looksWeb = /^https?:\/\//i;

function localSiteUrl(siteUrl) {
  let url;
  try { url = looksWeb.test(siteUrl) ? new URL(siteUrl) : null; } catch {}
  if (!url || url.username || url.password || url.search || url.hash) {
    throw new Error(t("로컬 파일 또는 디렉터리의 게시 주소를 --site-url HTTP(S)로 지정하세요.",
      "Use --site-url with the HTTP(S) publication URL for a local file or directory."));
  }
  return url;
}

async function maybeStat(path) {
  try { return await lstat(path); } catch (err) {
    if (err.code !== "ENOENT") throw err;
    return null;
  }
}

async function localRobots(directory) {
  const file = join(directory, "robots.txt");
  const stat = await maybeStat(file);
  if (!stat) return readRobots({ status: 404 });
  if (!stat.isFile() || stat.size > ROBOTS_BYTES) return undefined;
  return readRobots({ status: 200, body: await readFile(file, "utf8") });
}

async function localPages(input, siteUrl, limit) {
  const source = resolve(input);
  const stat = await lstat(source);
  const pages = [], warnings = [];
  const read = async (file, url, fileStat) => {
    if (fileStat.size > GENERATION_HTML_BYTES) {
      warnings.push({ code: "page-truncated", url: url.href });
      return;
    }
    const body = await readFile(file, "utf8");
    pages.push(isGenerationMarkdown(file) ? pageEvidenceFromMarkdown(body, url.href) :
      pageEvidenceFromHtml(body, url.href, { headersObserved: false }));
  };
  if (stat.isFile() && isGenerationPage(source)) {
    await read(source, siteUrl, stat);
    return { pages, warnings };
  }
  if (!stat.isDirectory()) throw new Error(t("HTML, 마크다운 파일 또는 디렉터리를 지정하세요.", "Specify an HTML or Markdown file or directory."));
  if (!siteUrl.pathname.endsWith("/")) siteUrl.pathname += "/";
  const pending = [[]];
  let count = 0;
  while (pending.length) {
    const path = pending.shift();
    const entries = (await readdir(join(source, ...path), { withFileTypes: true }))
      .filter(entry => !entry.name.startsWith("."))
      .sort((a, b) => Number(isGenerationHome(b.name)) - Number(isGenerationHome(a.name))
        || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const parts = [...path, entry.name];
      if (entry.isDirectory()) pending.push(parts);
      else if (entry.isFile() && isGenerationPage(entry.name)) {
        if (++count > limit) return { pages, robots: await localRobots(source), warnings: [...warnings, { code: "pages-incomplete" }] };
        const file = join(source, ...parts);
        const fileStat = await lstat(file);
        if (fileStat.isFile()) await read(file, generationPageUrl(parts, siteUrl), fileStat);
      }
    }
  }
  return { pages, robots: await localRobots(source), warnings };
}

export async function collectGenerationPages(input, { siteUrl, maxPages } = {}) {
  if (typeof input !== "string" || !input.trim()) throw new Error(t("URL 또는 HTML·마크다운 경로를 지정하세요.", "Specify a URL or HTML/Markdown path."));
  const limit = crawlLimit(true, maxPages === undefined ? undefined : String(maxPages));
  if (!looksWeb.test(input)) return localPages(input, localSiteUrl(siteUrl), limit);
  if (siteUrl !== undefined) throw new Error(t("--site-url은 로컬 입력용입니다.", "--site-url is for local inputs."));
  const pages = [];
  const { report, robots } = await crawlSite(input, limit, { onPage({ url, html, parsed, robotsHeaders }) {
    pages.push(pageEvidenceFromHtml(html, url, { parsed, robotsHeaders }));
  } });
  const warnings = [];
  if (report.truncated) warnings.push({ code: "pages-incomplete" });
  for (const { url } of report.errors) warnings.push({ code: "page-fetch-error", url });
  return { pages, robots, warnings };
}

const VALID_DRAFT_NAME = /^(?:llms(?:-full)?\.txt|robots-ai(?:-patch)?\.txt|structured-data-\d+\.json)$/;
const sameFile = (a, b) => a && b && a.dev === b.dev && a.ino === b.ino;

export async function writeGeneratedAssets({ assets }, outDir, { force = false } = {}) {
  if (!assets.length) return [];
  const names = new Set(assets.map(({ path }) => path));
  if (names.size !== assets.length || [...names].some(name => !VALID_DRAFT_NAME.test(name) || name !== basename(name))) {
    throw new Error(t("출력 파일 이름이 잘못되었습니다.", "Invalid output file name."));
  }
  const output = resolve(outDir);
  await mkdir(output, { recursive: true });
  const staging = await mkdtemp(join(output, ".visibility-drafts-"));
  const published = [];
  try {
    for (const { path, content } of assets) await writeFile(join(staging, path), content, { flag: "wx" });
    for (const { path } of assets) {
      const destination = join(output, path);
      const existing = await maybeStat(destination);
      if (!existing) continue;
      if (!force || !existing.isFile()) {
        throw new Error(t(`출력 파일이 이미 있습니다. ${destination}`, `Output file already exists: ${destination}`));
      }
      await link(destination, join(staging, `previous-${path}`));
    }
    for (const { path } of assets) {
      const destination = join(output, path);
      const draft = join(staging, path);
      const backup = join(staging, `previous-${path}`);
      const backupStat = await maybeStat(backup);
      const draftStat = await lstat(draft);
      if (backupStat) {
        if (!sameFile(backupStat, await maybeStat(destination))) {
          throw new Error(t(`출력 파일이 작성 중에 바뀌었습니다. ${destination}`, `Output file changed during generation: ${destination}`));
        }
        await rename(draft, destination);
      } else {
        await link(draft, destination);
      }
      published.push({ destination, draftStat, backup: backupStat ? backup : null });
    }
    return published.map(({ destination }) => destination);
  } catch (error) {
    for (const { destination, draftStat, backup } of published.reverse()) {
      if (!sameFile(draftStat, await maybeStat(destination))) continue;
      if (backup) await rename(backup, destination);
      else await rm(destination);
    }
    throw error;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

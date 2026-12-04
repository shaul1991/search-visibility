import { createReadStream } from "node:fs";
import { opendir, stat } from "node:fs/promises";
import { join, parse, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { createCrawlerLogAnalysis, MAX_LOG_FILES } from "./crawler-logs.mjs";
import { t } from "./locale.mjs";

const wildcard = /[*?]/;

function matchesName(name, pattern) {
  let index = 0;
  let part = 0;
  let star = -1;
  let used = 0;
  while (index < name.length) {
    if (pattern[part] === "*") {
      star = part++;
      used = index;
    } else if (pattern[part] === "?" || pattern[part] === name[index]) {
      index++;
      part++;
    } else if (star !== -1) {
      index = ++used;
      part = star + 1;
    } else return false;
  }
  return /^\**$/.test(pattern.slice(part));
}

async function* directoryEntries(dir) {
  let handle;
  try { handle = await opendir(dir); }
  catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return;
    throw error;
  }
  yield* handle;
}

async function inputFiles(pathOrGlob) {
  if (typeof pathOrGlob !== "string" || !pathOrGlob.trim()) {
    throw new Error(t("로그 파일 또는 glob을 지정하세요.", "Provide a log file or glob."));
  }
  const absolutePath = resolve(pathOrGlob);
  if (!wildcard.test(absolutePath)) {
    if (!(await stat(absolutePath)).isFile()) throw new Error(t("일반 로그 파일을 지정하세요.", "Provide a regular log file."));
    return [absolutePath];
  }
  try {
    if ((await stat(absolutePath)).isFile()) return [absolutePath];
  } catch (error) {
    if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
  }
  const { root } = parse(absolutePath);
  const parts = absolutePath.slice(root.length).split(sep);
  const files = new Set();
  function addFile(file) {
    files.add(file);
    if (files.size > MAX_LOG_FILES) {
      throw new Error(t(`한 번에 로그 파일을 ${MAX_LOG_FILES}개까지 읽을 수 있습니다.`, `Analyze up to ${MAX_LOG_FILES} log files at a time.`));
    }
  }
  async function walk(dir, index) {
    const part = parts[index];
    const last = index === parts.length - 1;
    const recursive = part === "**";
    if (!wildcard.test(part) && !last) {
      await walk(join(dir, part), index + 1);
      return;
    }
    if (recursive && !last) await walk(dir, index + 1);
    for await (const entry of directoryEntries(dir)) {
      const child = join(dir, entry.name);
      if (recursive && entry.isDirectory()) await walk(child, index);
      if (!matchesName(entry.name, part)) continue;
      if (last && entry.isFile()) addFile(child);
      else if (!last && !recursive && entry.isDirectory()) await walk(child, index + 1);
    }
  }
  await walk(root, 0);
  if (!files.size) throw new Error(t("패턴과 일치하는 로그 파일이 없습니다.", "No log files matched the pattern."));
  return [...files].sort();
}

export async function analyzeCrawlerLogFiles(pathOrGlob, options) {
  const analysis = createCrawlerLogAnalysis(options);
  for (const file of await inputFiles(pathOrGlob)) {
    const reader = createReadStream(file);
    const decompress = /\.gz$/i.test(file) ? [createGunzip()] : [];
    const decoder = new TextDecoder();
    await pipeline(reader, ...decompress, async source => {
      for await (const bytes of source) analysis.write(decoder.decode(bytes, { stream: true }));
    });
    analysis.write(decoder.decode());
    analysis.endFile();
  }
  return analysis.result();
}

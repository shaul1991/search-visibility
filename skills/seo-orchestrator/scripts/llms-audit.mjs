import { fetchResource } from "./fetch-page.mjs";
import { llmsContentFinding, llmsHttpFinding } from "./llms-status.mjs";
import { currentLocale, t } from "./locale.mjs";

const INDEX_PATH = "/llms.txt";
const FULL_PATH = "/llms-full.txt";
const SIZE_LIMITS = { [INDEX_PATH]: 64 * 1024, [FULL_PATH]: 1024 * 1024 };
const HARD_LIMIT = 2 * 1024 * 1024;
const SAMPLE_LIMIT = 5;
const LINK = /\[([^\[\]\n]+)\]\(\s*(?:<([^>\n]+)>|((?:[^\s()<>]|\([^()\s]*\))+))(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)/g;

export function inspectLlmsMarkdown(markdown, url, index) {
  const lines = markdown.trim().split(/\r?\n/);
  const hasTitle = /^#\s+\S/.test(lines[0]);
  const hasDescription = /^>\s*\S/.test(lines.slice(1).find(line => line.trim()) ?? "");
  const internal = new Set();
  const invalidLines = new Set();
  let fence;
  let inComment = false;
  for (const [i, rawLine] of lines.entries()) {
    const marker = !inComment && /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(rawLine);
    if (fence) {
      if (marker?.[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
      continue;
    }
    if (marker) {
      fence = marker[1];
      continue;
    }
    if (!inComment && /^(?: {4}| {0,3}\t)/.test(rawLine)) continue;
    const tokens = [...rawLine.matchAll(/<!--|`+/g)];
    const closingRuns = new Map();
    const nextRun = new Map();
    for (const token of tokens.slice().reverse()) {
      if (token[0] === "<!--") continue;
      nextRun.set(token.index, closingRuns.get(token[0]));
      closingRuns.set(token[0], token.index);
    }
    let line = "";
    let cursor = 0;
    for (const token of tokens) {
      if (token.index < cursor) continue;
      if (inComment) {
        const end = rawLine.indexOf("-->", cursor);
        if (end === -1) break;
        cursor = end + 3;
        inComment = false;
        if (token.index < cursor) continue;
      }
      line += rawLine.slice(cursor, token.index);
      cursor = token.index + token[0].length;
      if (token[0] === "<!--") {
        inComment = true;
        line += " ";
      } else if (nextRun.get(token.index) !== undefined) {
        cursor = nextRun.get(token.index) + token[0].length;
        line += " ";
      } else {
        line += token[0];
      }
    }
    if (inComment) {
      const end = rawLine.indexOf("-->", cursor);
      if (end !== -1) {
        cursor = end + 3;
        inComment = false;
      }
    }
    if (!inComment) line += rawLine.slice(cursor);
    const matches = [...line.matchAll(LINK)];
    if ((index || line.includes("](")) && /^\s*[-+*]\s+\[/.test(line) && !matches.some(match => /^\s*[-+*]\s+$/.test(line.slice(0, match.index)))) {
      invalidLines.add(i + 1);
    }
    for (const match of matches) {
      if (match.index > 0 && ["!", "\\"].includes(line[match.index - 1])) continue;
      const destination = match[2] ?? match[3];
      if (destination.startsWith("#")) continue;
      try {
        const target = new URL(destination, url);
        if (!/^https?:$/.test(target.protocol) || target.username || target.password) {
          if (index) invalidLines.add(i + 1);
          continue;
        }
        target.hash = "";
        if (target.origin === url.origin && target.href !== url.href) internal.add(target.href);
      } catch {
        invalidLines.add(i + 1);
      }
    }
  }
  return { hasTitle, hasDescription, internal: [...internal], invalidLines: [...invalidLines] };
}

export async function auditLlms(origin, userAgent, { allowRequest } = {}) {
  const options = { allowedOrigin: origin, allowRequest, accept: "text/markdown,text/plain,*/*", maxBytes: HARD_LIMIT };
  const deadline = Date.now() + 8000;
  const request = (url, readBody = true) => fetchResource(url, userAgent, {
    ...options, readBody, signal: AbortSignal.timeout(Math.max(1, Math.min(2500, deadline - Date.now()))),
  });
  const locale = currentLocale();
  const samples = new Map();
  const files = [];
  const candidates = new Map();
  for (const path of [INDEX_PATH, FULL_PATH]) {
    const url = new URL(path, origin);
    const file = { path, url: url.href, status: null, contentType: null, findings: [], samples: [] };
    files.push(file);
    const add = (level, detail) => file.findings.push({ level, detail });
    let response;
    try {
      response = await request(url, ({ status, headers }) => !llmsContentFinding({
        status, contentType: headers["content-type"], cfMitigated: headers["cf-mitigated"],
      }, locale));
    } catch (error) {
      if (error.response) {
        file.status = error.response.status;
        file.contentType = error.response.headers["content-type"] ?? null;
        file.finalUrl = error.response.finalUrl;
        const finding = llmsHttpFinding({ status: file.status, redirected: error.response.chain.length > 1 }, locale);
        if (finding) {
          file.missing = finding.missing;
          add(finding.level, finding.detail);
          continue;
        }
      }
      add("WARN", error.message);
      continue;
    }
    const { status, headers, bytes, finalUrl } = response;
    Object.assign(file, { status, contentType: headers["content-type"] ?? null, finalUrl, ...(bytes && { bytes: bytes.length }) });
    const markdown = new TextDecoder().decode(bytes);
    const mime = file.contentType?.split(";")[0].trim().toLowerCase();
    const contentFinding = llmsContentFinding({ status, contentType: mime, body: markdown, cfMitigated: headers["cf-mitigated"] }, locale);
    if (contentFinding) {
      file.reason = contentFinding.reason;
      add(contentFinding.level, contentFinding.detail);
      continue;
    }
    if (status !== 200) {
      const finding = llmsHttpFinding({ status, redirected: response.chain.length > 1 }, locale);
      file.missing = finding?.missing ?? false;
      add(finding?.level ?? "WARN", finding?.detail ??
        t(`HTTP ${status} · 파일을 가져오지 못했습니다.`, `HTTP ${status} · Could not retrieve the file.`));
      continue;
    }
    if (!["text/markdown", "text/plain"].includes(mime)) {
      add("WARN", t("Content-Type은 text/markdown 또는 text/plain이어야 합니다.", "Serve the file as text/markdown or text/plain."));
    }
    if (file.bytes > SIZE_LIMITS[path]) {
      const kib = SIZE_LIMITS[path] / 1024;
      add("WARN", t(`파일이 권장 크기 ${kib} KiB를 넘습니다.`, `File exceeds the recommended size of ${kib} KiB.`));
    }
    const index = path === INDEX_PATH;
    const { hasTitle, hasDescription, internal, invalidLines } = inspectLlmsMarkdown(markdown, new URL(finalUrl), index);
    Object.assign(file, { hasTitle, hasDescription, internalLinkCount: internal.length, invalidLinkCount: invalidLines.length });
    if (!hasTitle) add(index || !markdown.trim() ? "WARN" : "INFO", t("첫 줄에 Markdown H1 제목이 없습니다.", "The first line has no Markdown H1 title."));
    if (index && !hasDescription) add("INFO", t("제목 바로 뒤에 인용문 형식의 설명을 추가할 수 있습니다.", "An optional blockquote summary can follow the title."));
    if (invalidLines.length) add("WARN", t(`Markdown 링크 형식 또는 주소를 확인하세요. 줄 ${invalidLines.slice(0, 5).join(", ")}`, `Check Markdown link syntax or destinations on lines ${invalidLines.slice(0, 5).join(", ")}.`));
    candidates.set(file, internal.slice(0, SAMPLE_LIMIT));
  }
  for (const [file, links] of candidates) {
    const add = (level, detail) => file.findings.push({ level, detail });
    for (const link of links) {
      if (!samples.has(link)) {
        try {
          const { status, finalUrl } = await request(link, false);
          samples.set(link, { url: link, status, finalUrl });
        } catch (error) {
          samples.set(link, { url: link, status: null, error: error.message });
        }
      }
      const sample = samples.get(link);
      file.samples.push(sample);
      if (sample.error || sample.status < 200 || sample.status >= 300) {
        add("WARN", t(`내부 링크 확인 실패 · ${link} · ${sample.error ?? `HTTP ${sample.status}`}`, `Internal link check failed · ${link} · ${sample.error ?? `HTTP ${sample.status}`}`));
      }
    }
    if (!file.findings.some(finding => finding.level === "WARN")) {
      add("INFO", t("HTTP 200 · Markdown 응답을 확인했습니다.", "HTTP 200 · Markdown response checked."));
    }
  }
  const [index, full] = files;
  if (index.missing && full.hasTitle !== undefined) {
    index.findings.push({ level: "WARN", detail: t("llms-full.txt가 게시되어 있으므로 요약 인덱스인 llms.txt도 확인하세요.", "llms-full.txt is published. Consider adding llms.txt as a short index.") });
  }
  return files;
}

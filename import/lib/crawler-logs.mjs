import { CRAWLERS, evaluateRobots, readRobots } from "./robots.mjs";
import { renderAuditHelp } from "./audit-help.mjs";
import { currentLocale, t, withLocale } from "./locale.mjs";
import { REPORT_PREAMBLE, html, number } from "./report-html.mjs";

export const LOG_FORMATS = ["nginx", "clf", "cloudflare-json", "vercel"];
export const MAX_LOG_FILES = 1000;
const MAX_RECORD_LENGTH = 1024 * 1024;
const MAX_TRACKED_PATHS = 1024;
const MAX_PATH_LENGTH = 2048;
const MAX_ROBOTS_CACHE = 512;
const ROBOTS_ONLY = ["Google-Extended", "Applebot-Extended", "__usage_ai-training"];
const crawlers = new Map([
  ...CRAWLERS.filter(({ agent, role }) => role !== "social" && !ROBOTS_ONLY.includes(agent)),
  { agent: "Claude-Web", role: "legacy" },
  { agent: "Bytespider", role: "ai-crawler" },
  { agent: "CCBot", role: "dataset-crawler" },
  { agent: "Amazonbot", role: "ai-crawler" },
].map(({ agent, role }) => [agent.toLowerCase(), { agent, role }]));

const accessLog = /^\S+\s+\S+\s+\S+\s+\[([^\]\r\n]+)\]\s+"((?:\\.|[^"\\])*)"\s+(\d{3})\s+(?:\d+|-)(?:\s+"(?:\\.|[^"\\])*"\s+"((?:\\.|[^"\\])*)")?\s*$/;
const requestLine = /^\S+\s+(\S+)(?:\s+HTTP\/\d(?:\.\d)?)?$/;
const decoder = new TextDecoder();
const decodeLogValue = (value = "") => value.replace(/(?:\\x[\da-f]{2})+|\\["\\]/gi, part => {
  if (part.length === 2) return part.slice(1);
  const bytes = part.match(/[\da-f]{2}/gi).map(code => parseInt(code, 16));
  return decoder.decode(Uint8Array.from(bytes));
});

function parseAccessLog(text) {
  const fields = accessLog.exec(text);
  if (!fields) return null;
  const [, timestamp, request, status, agent] = fields;
  const [, target] = requestLine.exec(request) ?? [];
  return { status, target: decodeLogValue(target), agent: decodeLogValue(agent), queryObserved: true, timestamp };
}

function parseJsonLog(text, format) {
  let row;
  try { row = JSON.parse(text); }
  catch { return null; }
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  if (format === "cloudflare-json") {
    const { ClientRequestURI, ClientRequestPath, ClientRequestHost, ClientRequestScheme, ClientRequestUserAgent, EdgeResponseStatus, EdgeStartTimestamp } = row;
    if (typeof (ClientRequestURI ?? ClientRequestPath) !== "string") return null;
    return { target: ClientRequestURI ?? ClientRequestPath, host: ClientRequestHost, scheme: ClientRequestScheme,
      agent: ClientRequestUserAgent, status: EdgeResponseStatus, queryObserved: typeof ClientRequestURI === "string", timestamp: EdgeStartTimestamp };
  }
  // Build and application messages without proxy evidence are log records without observed UA.
  const requestUri = row.proxy?.path ?? row.requestUri ?? row.request?.url;
  const target = requestUri ?? row.path;
  return { target, host: row.proxy?.host ?? row.host ?? row.request?.host, scheme: row.proxy?.scheme ?? row.scheme ?? row.request?.scheme,
    agent: row.proxy?.userAgent ?? row.userAgent ?? row.request?.headers?.["user-agent"],
    status: row.proxy?.statusCode ?? row.statusCode ?? row.response?.status,
    queryObserved: typeof requestUri === "string" || (typeof target === "string" && target.includes("?")),
    timestamp: row.proxy?.timestamp ?? row.timestamp };
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const isoTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function timestampValue(value, format) {
  if (format === "nginx" || format === "clf") {
    const fields = /^(\d{2})\/([A-Z][a-z]{2})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/.exec(value);
    if (!fields) return NaN;
    const [, day, month, year, hour, minute, second, sign, zoneHour, zoneMinute] = fields;
    const monthIndex = months.indexOf(month);
    if (monthIndex < 0 || Number(zoneHour) > 23 || Number(zoneMinute) > 59) return NaN;
    const iso = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${day}T${hour}:${minute}:${second}`;
    const utc = Date.parse(iso + "Z");
    if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 19) !== iso) return NaN;
    const offset = (Number(zoneHour) * 60 + Number(zoneMinute)) * 60_000;
    return utc + (sign === "+" ? -offset : offset);
  }
  if (typeof value === "string" && isoTime.test(value)) return Date.parse(value);
  const digits = typeof value === "number" || typeof value === "string" ? String(value) : "";
  if (!/^\d{9,20}$/.test(digits)) return NaN;
  if (format === "vercel") return digits.length >= 12 && digits.length <= 13 ? Number(digits) : NaN;
  if (digits.length <= 10) return Number(digits) * 1000;
  if (digits.length >= 18) return Number(digits.slice(0, -6));
  return digits.length <= 13 ? Number(digits) : NaN;
}

function recordReader(accept, acceptsArrays) {
  let mode = null;
  let arrayStage;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  let buffer = "";
  let oversized = false;
  const newline = /[\r\n]/g;

  function append(part) {
    if (oversized) return;
    if (buffer.length + part.length > MAX_RECORD_LENGTH) {
      oversized = true;
      buffer = "";
    } else buffer += part;
  }

  function flush() {
    if (oversized) accept(null);
    else if (buffer.trim()) accept(buffer.trim());
    oversized = false;
    buffer = "";
  }

  return {
    write(chunk) {
      let index = 0;
      while (index < chunk.length) {
        if (mode === null) {
          while (index < chunk.length && /\s/.test(chunk[index])) index++;
          if (index === chunk.length) break;
          if (acceptsArrays && chunk[index] === "[") {
            mode = "array";
            arrayStage = "first";
            index++;
            continue;
          }
          mode = "line";
        }
        if (mode === "line") {
          newline.lastIndex = index;
          const boundary = newline.exec(chunk);
          append(chunk.slice(index, boundary?.index));
          index = boundary ? boundary.index + 1 : chunk.length;
          if (boundary) {
            flush();
            mode = null;
          }
          continue;
        }
        if (!depth) {
          const char = chunk[index++];
          if (/\s/.test(char)) continue;
          if (char === "]" && arrayStage !== "next") {
            mode = null;
            continue;
          }
          if (char === "," && arrayStage === "separator") {
            arrayStage = "next";
            continue;
          }
          if (char !== "{" || arrayStage === "separator") {
            // Count a malformed part once, then resume with the next physical line.
            mode = "line";
            oversized = true;
            continue;
          }
          append(char);
          depth = 1;
        }
        const start = index;
        while (index < chunk.length && depth) {
          const char = chunk[index++];
          if (quoted) {
            if (escaped) escaped = false;
            else if (char === "\\") escaped = true;
            else if (char === '"') quoted = false;
          } else if (char === '"') quoted = true;
          else if (char === "{" || char === "[") depth++;
          else if (char === "}" || char === "]") depth--;
        }
        append(chunk.slice(start, index));
        if (!depth) {
          flush();
          arrayStage = "separator";
        }
      }
    },
    endFile() {
      if (mode === "array") {
        oversized = true;
        depth = 0;
        quoted = escaped = false;
      }
      flush();
      mode = null;
    },
  };
}

function findCrawler(value) {
  const tokens = value.replace(/https?:\/\/[^\s()"<>]+/gi, "").matchAll(/[a-z0-9_-]+/gi);
  for (const [token] of tokens) {
    const crawler = crawlers.get(token.toLowerCase());
    if (crawler) return crawler;
  }
}

const emptyStatuses = () => ({ 200: 0, "301/302": 0, 403: 0, 404: 0, 429: 0, "5xx": 0, other: 0, unverified: 0 });
function statusOf(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d{3}$/.test(value))) return "unverified";
  const code = Number(value);
  if (!Number.isInteger(code) || code < 100 || code > 599) return "unverified";
  if (code >= 500) return "5xx";
  if (code === 301 || code === 302) return "301/302";
  return [200, 403, 404, 429].includes(code) ? String(code) : "other";
}

function requestTarget(value) {
  if (typeof value !== "string" || !value || /[\r\n\t]/.test(value)) return null;
  if (value.startsWith("/")) {
    const [uri] = value.split("#", 1);
    const [pathname] = uri.split("?", 1);
    return { uri, pathname };
  }
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) {
      return { uri: url.pathname + url.search, pathname: url.pathname, origin: url.origin };
    }
  } catch { /* The request target may be absent or use a non-URL form. */ }
  return null;
}

function robotsSnapshot(input) {
  if (input === undefined) return null;
  let url;
  try { url = new URL(input?.url); }
  catch { /* The format checks below provide the same message. */ }
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
      url.pathname !== "/robots.txt" || typeof input?.text !== "string") {
    throw new Error(t("robots에는 HTTP(S) /robots.txt URL과 파일 내용을 지정하세요.", "Provide an HTTP(S) /robots.txt URL and the file text in robots."));
  }
  const source = readRobots({ url: url.href, status: 200, body: input.text });
  const reliable = !source.fetch.truncated && !/^\s*</.test(input.text);
  return { url, source, reliable };
}

function matchesRobotsSite(snapshot, row, target) {
  if (target.origin) return target.origin === snapshot.url.origin;
  if (row.scheme !== undefined && row.scheme !== snapshot.url.protocol.slice(0, -1)) return false;
  if (row.host === undefined) return true;
  if (typeof row.host !== "string" || !row.host || /[\s\\/@?#]/.test(row.host)) return false;
  try {
    return new URL(`${snapshot.url.protocol}//${row.host}`).origin === snapshot.url.origin;
  } catch { return false; }
}

function compareRobots(snapshot, row, target, agent, cache) {
  if (!snapshot?.reliable || !target || target.uri.length > MAX_PATH_LENGTH || !row.queryObserved ||
      !matchesRobotsSite(snapshot, row, target)) return "unverified";
  const key = `${agent} ${target.uri}`;
  if (cache.has(key)) return cache.get(key);
  let result;
  try {
    result = evaluateRobots(snapshot.source, agent, target.uri).decision === "blocked" ? "blockedBySnapshot" : "allowedBySnapshot";
  } catch { return "unverified"; } // A malformed escaped path may not have valid Unicode.
  if (cache.size < MAX_ROBOTS_CACHE) cache.set(key, result);
  return result;
}

// Misra-Gries keeps a fixed number of counters. After a decrement pass, each
// retained count is a lower bound and the number of passes bounds its error.
function pathCounter() {
  const counts = new Map();
  let decrementPasses = 0;
  return {
    add(path) {
      if (counts.has(path)) counts.set(path, counts.get(path) + 1);
      else if (counts.size < MAX_TRACKED_PATHS) counts.set(path, 1);
      else {
        for (const [existing, count] of counts) {
          if (count <= 1) counts.delete(existing);
          else counts.set(existing, count - 1);
        }
        decrementPasses++;
      }
    },
    result() {
      return {
        paths: [...counts].map(([path, requests]) => ({ path, requests }))
          .sort((a, b) => b.requests - a.requests || lexical(a.path, b.path)).slice(0, 20),
        exact: decrementPasses === 0,
        maxUndercount: decrementPasses,
      };
    },
  };
}

const lexical = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const emptyRobotsCounts = () => ({ observed403: 0, allowedBySnapshot: 0, blockedBySnapshot: 0, unverified: 0 });
const emptyErrorCounts = () => ({ 401: 0, 403: 0, 404: 0, 500: 0 });

function crawlerStats(crawler) {
  return {
    ...crawler, requests: 0, statuses: emptyStatuses(), robots403: emptyRobotsCounts(),
    pathSet: new Set(), pathOverflow: false, withoutPath: 0, withoutTimestamp: 0, latestVisit: null,
  };
}

function summarizeCrawler({ statuses, robots403, pathSet, pathOverflow, withoutPath, withoutTimestamp, latestVisit, ...bot }) {
  return { ...bot, statuses: { ...statuses }, robots403: { ...robots403 }, distinctPaths: pathSet.size,
    distinctPathsExact: !pathOverflow && !withoutPath, withoutPath, withoutTimestamp,
    latestVisitAt: latestVisit === null ? null : new Date(latestVisit).toISOString() };
}

export function createCrawlerLogAnalysis({ format = "nginx", robots } = {}) {
  if (!LOG_FORMATS.includes(format)) {
    throw new Error(t(`로그 형식을 지정하세요 (${LOG_FORMATS.join(", ")}).`, `Select a log format (${LOG_FORMATS.join(", ")}).`));
  }
  const snapshot = robotsSnapshot(robots);
  const records = { total: 0, matched: 0, nonCrawler: 0, withoutUserAgent: 0, invalid: 0 };
  const counts403 = emptyRobotsCounts();
  const cache = new Map();
  const bots = new Map();
  const paths = pathCounter();
  const failures = pathCounter();
  const errorResponses = emptyErrorCounts();
  const snapshotComparison = { allowedBySnapshot: 0, blockedBySnapshot: 0, unverified: 0 };
  let withoutPath = 0;
  let lastTimestamp, lastTime = NaN;
  const json = format === "cloudflare-json" || format === "vercel";

  function consume(text) {
    records.total++;
    const row = text === null ? null : json ? parseJsonLog(text, format) : parseAccessLog(text);
    if (!row) {
      records.invalid++;
      return;
    }
    const values = [row.agent].flat().filter(value => typeof value === "string" && value.trim() && value !== "-");
    if (!values.length) {
      records.withoutUserAgent++;
      return;
    }
    const found = values.map(findCrawler).find(Boolean);
    if (!found) {
      records.nonCrawler++;
      return;
    }
    records.matched++;
    if (!bots.has(found.agent)) bots.set(found.agent, crawlerStats(found));
    const crawler = bots.get(found.agent);
    const status = statusOf(row.status);
    crawler.requests++;
    crawler.statuses[status]++;
    if (row.timestamp !== lastTimestamp) {
      lastTimestamp = row.timestamp;
      lastTime = timestampValue(row.timestamp, format);
    }
    if (!Number.isFinite(lastTime)) crawler.withoutTimestamp++;
    else if (crawler.latestVisit === null || crawler.latestVisit < lastTime) crawler.latestVisit = lastTime;
    const target = requestTarget(row.target);
    const path = target && target.pathname.length <= MAX_PATH_LENGTH ? target.pathname : null;
    if (path) {
      paths.add(path);
      if (crawler.pathSet.size < MAX_TRACKED_PATHS) crawler.pathSet.add(path);
      else if (!crawler.pathSet.has(path)) crawler.pathOverflow = true;
    } else {
      withoutPath++;
      crawler.withoutPath++;
    }
    if (status === "unverified") return;
    const error = String(row.status);
    if (!Object.hasOwn(errorResponses, error)) return;
    errorResponses[error]++;
    if (error === "404") {
      if (path) failures.add(JSON.stringify([crawler.agent, path, error]));
      return;
    }
    const comparison = compareRobots(snapshot, row, target, crawler.agent, cache);
    snapshotComparison[comparison]++;
    if (path && comparison === "allowedBySnapshot") failures.add(JSON.stringify([crawler.agent, path, error]));
    if (status === "403") {
      counts403.observed403++;
      counts403[comparison]++;
      crawler.robots403.observed403++;
      crawler.robots403[comparison]++;
    }
  }

  return {
    ...recordReader(consume, format === "vercel"),
    result() {
      const top = paths.result();
      const issues = failures.result();
      return {
        schemaVersion: 1, kind: "crawler-logs", format, attribution: "user-agent-claims",
        records: { ...records },
        byCrawler: [...bots.values()].map(summarizeCrawler)
          .sort((a, b) => b.requests - a.requests || lexical(a.agent, b.agent)),
        topPaths: top.paths,
        pathCoverage: { exact: top.exact, maxUndercount: top.maxUndercount, withoutPath },
        robotsComparison: {
          snapshotUrl: snapshot?.url.href ?? null,
          snapshotState: snapshot ? snapshot.reliable ? "read" : "unverified" : "unprovided",
          scope: "historical-403-vs-user-supplied-snapshot", ...counts403,
        },
        bottlenecks: {
          scope: "allowed-by-user-supplied-snapshot-or-observed-404", errorResponses: { ...errorResponses },
          snapshotComparison: { ...snapshotComparison }, exact: issues.exact, maxUndercount: issues.maxUndercount,
          paths: issues.paths.map(({ path: key, requests }) => {
            const [agent, path, status] = JSON.parse(key);
            return { agent, path, status: Number(status), requests,
              reason: status === "404" ? "observed-not-found" : "allowed-by-snapshot" };
          }),
        },
      };
    },
  };
}

export function analyzeCrawlerLog(text, options) {
  const analysis = createCrawlerLogAnalysis(options);
  analysis.write(text);
  analysis.endFile();
  return analysis.result();
}

export function renderCrawlerLogReport(report, { locale = currentLocale() } = {}) {
  return withLocale(locale, () => renderLogHtml(report));
}

export function renderCrawlerLogSections({ format, records, byCrawler, topPaths, pathCoverage, robotsComparison, bottlenecks }) {
  const title = t("크롤러 액세스 로그", "Crawler access logs");
  const observed = t("관측 로그", "Log records");
  const count = t("요청 기록", "Request records");
  const statuses = Object.keys(emptyStatuses());
  const headers = [
    t("크롤러", "Crawler"), count, t("고유 경로", "Distinct paths"), t("최근 방문 (UTC)", "Latest visit (UTC)"),
    ...statuses.map(status => ({ other: t("기타", "Other"), unverified: t("미확인", "Unverified") }[status] ?? status)),
  ];
  const summary = [
    [observed, records.total], [t("크롤러로 표시된 기록", "Crawler claims"), records.matched],
    [t("그 외 User-Agent", "Other User-Agent"), records.nonCrawler],
    [t("User-Agent 미관측", "User-Agent unobserved"), records.withoutUserAgent],
    [t("파싱 불가", "Unreadable"), records.invalid],
  ];
  const { snapshotUrl, snapshotState, observed403, allowedBySnapshot, blockedBySnapshot, unverified } = robotsComparison;
  const robotsRows = [
    ["HTTP 403", observed403], [t("스냅샷에서 허용", "Allowed by snapshot"), allowedBySnapshot],
    [t("스냅샷에서 차단", "Disallowed by snapshot"), blockedBySnapshot], [t("미확인", "Unverified"), unverified],
  ];
  const snapshotLabel = {
    read: t("스냅샷 확인", "Snapshot read"),
    unverified: t("스냅샷 미확인", "Snapshot unverified"),
    unprovided: t("스냅샷 없음", "No snapshot supplied"),
  }[snapshotState];
  const tables = (columns, rows) => `<div class="table"><table><thead><tr>${columns.map(label =>
    `<th scope="col">${html(label)}</th>`).join("")}</tr></thead><tbody>${rows.map(row =>
    `<tr>${row.map((value, index) => index === 0 ? `<th scope="row">${html(value)}</th>`
      : `<td>${typeof value === "number" ? number(value) : html(value)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const problemRows = (bottlenecks?.paths ?? []).map(({ agent, path, status, requests, reason }) =>
    [path, agent, status, requests, reason === "allowed-by-snapshot" ? t("스냅샷에서 허용", "Allowed by snapshot") : t("기록된 404", "Observed 404")]);
  return `<section aria-label="${title}"><h2>${title}</h2>${renderAuditHelp("bot-logs", currentLocale(), html, title)}<p>${t("입력 형식", "Input format")} · ${html(format)}</p>
<p>${t("각 기록의 User-Agent 주장으로 분류합니다. 방문 주체의 실제 신원과 고유 요청 수는 확인하지 않습니다.",
    "Classification uses User-Agent claims on each record. Bot identity and unique request counts are unverified.")}</p>
<h3>${observed}</h3>${tables([t("종류", "Type"), count], summary)}
<h3>${t("크롤러별 응답 상태", "Responses by crawler")}</h3>
${tables(headers, byCrawler.map(({ agent, requests, statuses: response, distinctPaths, distinctPathsExact, latestVisitAt }) =>
  [agent, requests, distinctPaths === undefined ? "—" : distinctPathsExact ? distinctPaths : `≥ ${number(distinctPaths)}`,
    latestVisitAt ?? "—", ...statuses.map(status => response[status])]))}
<h3>${t("상위 요청 경로", "Top request paths")}</h3>
${tables([t("경로", "Path"), count], topPaths.map(({ path, requests }) => [path, requests]))}
<p>${t("쿼리 문자열을 제외합니다. 집계에서 경로를 확인할 수 없거나 너무 긴 기록", "Query strings are omitted. Records with missing or oversized paths")} · ${number(pathCoverage.withoutPath)}</p>
${pathCoverage.exact ? "" : `<p>${t("경로 수가 상한을 넘어 표시된 요청 건수는 하한입니다. 경로당 최대 과소 집계", "The path limit was exceeded. Shown counts are lower bounds. Maximum undercount per path")} · ${number(pathCoverage.maxUndercount)}</p>`}
<h3>${t("403과 robots.txt 스냅샷 비교", "403 responses and robots.txt snapshot")}</h3>
<p>${html(snapshotLabel)}${snapshotUrl ? ` · ${html(snapshotUrl)}` : ""}</p>${tables([t("분류", "Classification"), count], robotsRows)}
<p>${t("과거의 HTTP 403을 제공된 스냅샷과 비교합니다. 당시 정책이나 HTTP 차단 원인은 확인하지 않습니다.",
    "Historical HTTP 403 records are compared with the supplied snapshot. Policies at the time and the cause of the HTTP block are unverified.")}</p>
${problemRows.length ? `<h3>${t("수집 병목과 찾을 수 없는 페이지", "Crawl bottlenecks and missing pages")}</h3>
${tables([t("경로", "Path"), t("크롤러", "Crawler"), "HTTP", count, t("분류", "Classification")], problemRows)}
<p>${t("401·403·500은 스냅샷에서 허용된 경로만 표시합니다. 404는 응답 기록을 표시합니다.",
    "401, 403 and 500 rows show paths allowed by the supplied snapshot. 404 rows show observed responses.")}</p>
${bottlenecks.exact ? "" : `<p>${t("경로별 건수는 하한입니다.", "Counts per path are lower bounds.")}</p>`}` : ""}
</section>`;
}

function renderLogHtml(report) {
  const title = t("크롤러 액세스 로그", "Crawler access logs");
  return `${REPORT_PREAMBLE}
<html lang="${currentLocale()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title}</title><style>body{font:1rem/1.55 system-ui,sans-serif;margin:1rem;color:#192c29;background:#f5f8f6;overflow-wrap:anywhere}
main{max-width:68rem;margin:auto}section{background:#fff;border:1px solid #becbc5;border-radius:.7rem;padding:1rem;margin:1rem 0}
h1,h2,h3{margin:.25rem 0 .7rem}.table{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{text-align:left;border-bottom:1px solid #becbc5;padding:.4rem .55rem}
.audit-help > summary{cursor:help;font-weight:600}
</style></head><body><main><h1>${title}</h1>${renderCrawlerLogSections(report)}</main></body></html>\n`;
}

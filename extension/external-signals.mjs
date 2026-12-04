import { parseAiReferrals } from "./ai-referrals.mjs";
import { scoreCiPages } from "./ci-gate.mjs";
import { comparableUrl, webUrlOrNull } from "./link-header.mjs";
import { compareRenderingEvidence, renderingEvidence } from "./rendering-evidence.mjs";
import { csvCount, HEADER_NAMES, openTable, parseSearchPerformance } from "./search-performance.mjs";
import { t } from "./locale.mjs";

const MAX_ROWS = 100_000;
const MAX_CAPTURES = 100;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_INPUT_BYTES = 16 * 1024 * 1024;
const enc = new TextEncoder();
const count = value => Number.isSafeInteger(value) && value >= 0;
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const normalizedHeader = text => text.trim().normalize("NFKC").toLowerCase().replace(/\s+/gu, " ");
const trim = value => typeof value === "string" ? value.trim() : "";

const LANDING_HEADERS = new Set([
  "landing page", "landing page + query string", "landing page + query string and screen class",
  "landingpage", "landingpageplusquerystring", "pagepath", "pagepathplusquerystring", "page", "url", "path",
  "방문 페이지", "방문 페이지 + 쿼리 문자열", "랜딩 페이지", "페이지", "ランディング ページ",
  "ランディング ページ + クエリ文字列", "ランディングページ", "página de destino",
  "página de destino + cadena de consulta", "着陆页", "着陆页 + 查询字符串",
]);
const SOURCE_HEADERS = new Set([
  "session source / medium", "session source", "session source/medium", "sessionsource", "sessionsourcemedium",
  "source", "referrer", "referer", "pagereferrer", "세션 소스 / 매체", "세션 소스", "세션 소스/매체", "리퍼러",
  "セッションの参照元", "セッションの参照元 / メディア", "参照 url", "fuente de la sesión",
  "fuente/medio de la sesión", "会话来源", "会话来源/媒介",
]);
const SESSION_HEADERS = new Set(["sessions", "세션", "세션수", "세션 수", "セッション", "セッション数", "sesiones", "会话", "会话数"]);

function readInput(value, label) {
  if (typeof value !== "string") return value;
  if (enc.encode(value).length > MAX_INPUT_BYTES) throw new Error(t(`${label} 파일이 16 MiB를 넘습니다.`, `${label} exceeds 16 MiB.`));
  const text = value.replace(/^\uFEFF/, "").trimStart();
  if (!/^[{[]/u.test(text)) return text;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(t(`${label} JSON 형식이 잘못되었습니다.`, `Invalid ${label} JSON.`));
  }
}

function rowsOf(input, label) {
  const rows = Array.isArray(input) ? input : input?.rows;
  if (!Array.isArray(rows) || rows.length > MAX_ROWS || rows.some(row => !object(row))) {
    throw new Error(t(`${label}에는 최대 ${MAX_ROWS}개의 행이 필요합니다.`, `Provide up to ${MAX_ROWS} ${label} rows.`));
  }
  return rows;
}

function exactCount(value, label, index) {
  if (typeof value === "string") return csvCount(value, label, index);
  if (count(value)) return value;
  throw new Error(t(`${label}에는 음이 아닌 정수가 필요합니다. (${index})`, `Expected a nonnegative integer for ${label} in row ${index}.`));
}

function add(total, value) {
  if (!Number.isSafeInteger(total + value)) throw new Error(t("외부 신호 합계가 안전한 정수 범위를 넘습니다.", "External signal totals exceed the safe integer range."));
  return total + value;
}

function safeUrl(value, base) {
  if (typeof value !== "string" || !value.trim() || /[\u0000-\u0020\\]/u.test(value)) return null;
  const url = webUrlOrNull(value, base);
  return url ? comparableUrl(url) : null;
}

function gscRow(page, query, impressions, clicks, row) {
  return {
    page: safeUrl(trim(page)), queryOnly: !trim(page) && Boolean(trim(query)),
    impressions: exactCount(impressions, "impressions", row), clicks: exactCount(clicks, "clicks", row),
  };
}

function parseGsc(input) {
  if (input?.dimension && Array.isArray(input.rows)) {
    return rowsOf(input, "Search Console").map(({ label, impressions, clicks }, index) =>
      gscRow(input.dimension === "page" ? label : null, input.dimension === "query" ? label : null, impressions, clicks, index + 1));
  }
  if (typeof input === "string") {
    const table = openTable(input, fields => {
      const known = fields.map(field => HEADER_NAMES.get(normalizedHeader(field)));
      const map = new Map();
      for (const [index, field] of known.entries()) {
        if (!field) continue;
        if (map.has(field)) throw new Error(t("Search Console CSV의 열이 중복됩니다.", "Duplicate Search Console CSV columns."));
        map.set(field, index);
      }
      if (!map.has("clicks") || !map.has("impressions") || !["page", "query", "date"].some(key => map.has(key))) {
        throw new Error(t("Search Console CSV에 페이지·검색어·날짜와 클릭·노출 열이 필요합니다.", "Search Console CSV needs a page, query or date dimension and clicks and impressions."));
      }
      return map;
    });
    if (["page", "query", "date"].filter(key => table.indexes.has(key)).length === 1) return parseGsc(parseSearchPerformance(input));
    const output = [];
    for (const { fields, recordNumber } of table.records) {
      if (fields.length !== table.header.fields.length || output.length === MAX_ROWS) {
        throw new Error(t("Search Console CSV의 행 형식 또는 개수가 잘못되었습니다.", "Invalid Search Console CSV row width or count."));
      }
      const field = key => fields[table.indexes.get(key)];
      output.push(gscRow(field("page"), field("query"), field("impressions"), field("clicks"), recordNumber));
    }
    return output;
  }
  const dimensions = input?.dimensions;
  if (dimensions !== undefined && (!Array.isArray(dimensions) || !dimensions.every(value => typeof value === "string"))) {
    throw new Error(t("Search Console dimensions는 문자열 배열이어야 합니다.", "Search Console dimensions must be an array of strings."));
  }
  return rowsOf(input, "Search Console").map((row, index) => {
    const keyed = name => dimensions ? row.keys?.[dimensions.indexOf(name)] : undefined;
    return gscRow(row.page ?? row.url ?? keyed("page"), row.query ?? keyed("query"), row.impressions, row.clicks, index + 1);
  });
}

function gaColumns(fields) {
  const names = fields.map(normalizedHeader);
  const select = matches => {
    const indexes = names.flatMap((name, index) => matches.has(name) ? [index] : []);
    if (indexes.length > 1) throw new Error(t("GA4 열이 중복됩니다.", "Duplicate GA4 columns."));
    return indexes[0];
  };
  const indexes = { page: select(LANDING_HEADERS), source: select(SOURCE_HEADERS), sessions: select(SESSION_HEADERS) };
  if (indexes.page === undefined || indexes.sessions === undefined) {
    throw new Error(t("GA4의 방문 페이지와 세션 열이 필요합니다.", "GA4 needs landing page and sessions columns."));
  }
  return indexes;
}

function gaRows(input) {
  if (typeof input === "string") {
    const table = openTable(input.replace(/^(?:[ \t]*(?:#[^\r\n]*)?(?:\r\n|\n|\r))+/, ""), gaColumns);
    const rows = [];
    for (const { fields, recordNumber } of table.records) {
      if (fields.length !== table.header.fields.length || rows.length === MAX_ROWS) {
        throw new Error(t("GA4 CSV의 행 형식 또는 개수가 잘못되었습니다.", "Invalid GA4 CSV row width or count."));
      }
      const page = trim(fields[table.indexes.page]);
      const source = trim(fields[table.indexes.source]);
      if (!page && !source) continue; // summary row
      rows.push({ page, source, sessions: exactCount(fields[table.indexes.sessions], "sessions", recordNumber) });
    }
    return { rows, observedSources: table.indexes.source !== undefined };
  }
  const rows = rowsOf(input, "GA4");
  if (input?.dimensionHeaders || input?.metricHeaders) {
    if (!Array.isArray(input.dimensionHeaders) || !Array.isArray(input.metricHeaders)) {
      throw new Error(t("GA4 JSON에는 차원·측정항목 헤더가 필요합니다.", "GA4 JSON requires dimension and metric headers."));
    }
    const indexes = gaColumns([...input.dimensionHeaders, ...input.metricHeaders].map(header => trim(header?.name)));
    return {
      rows: rows.map((row, index) => {
        const values = [...(row.dimensionValues ?? []), ...(row.metricValues ?? [])];
        return { page: trim(values[indexes.page]?.value), source: trim(values[indexes.source]?.value),
          sessions: exactCount(values[indexes.sessions]?.value, "sessions", index + 1) };
      }),
      observedSources: indexes.source !== undefined,
    };
  }
  const normalized = rows.map((row, index) => ({
    page: trim(row.landingPage ?? row.landingPagePlusQueryString ?? row.page ?? row.url ?? row.path),
    source: trim(row.sessionSource ?? row.sessionSourceMedium ?? row.source ?? row.referrer),
    sessions: exactCount(row.sessions, "sessions", index + 1),
  }));
  return { rows: normalized, observedSources: rows.some(row =>
    ["sessionSource", "sessionSourceMedium", "source", "referrer"].some(key => Object.hasOwn(row, key))) };
}

const quoteCsv = value => '"' + String(value).replaceAll('"', '""') + '"';

function aiSessionsFromCsv(rows) {
  const csv = ["Landing page,Session source,Sessions",
    ...rows.map(({ page, source, sessions }) => [page, source, sessions].map(quoteCsv).join(","))].join("\n");
  return parseAiReferrals(csv).byEngine.flatMap(engine => engine.landingPages);
}

function pageRegistry(report) {
  const pages = new Map();
  const aliases = new Map();
  for (const page of report.site.pages) {
    const target = safeUrl(page.target);
    const url = safeUrl(page.finalUrl) ?? target;
    if (!url || page.error || (page.status != null && !(page.status >= 200 && page.status < 300))) continue;
    const supplied = page.ciScore?.value;
    const computed = scoreCiPages([{ ciRules: page.ciRules }]).value;
    const score = Number.isInteger(supplied) && supplied >= 0 && supplied <= 100 ? supplied : computed;
    pages.set(url, { url, score, excluded: page.indexing?.intent === "exclude", evidence: page.renderingEvidence });
    if (target) aliases.set(target, url);
  }
  for (const { url: target, checks, renderingEvidence: evidence } of report.site.crawl?.readiness ?? []) {
    const url = safeUrl(target);
    if (url && !pages.has(url)) pages.set(url, { url, score: scoreCiPages([{ ciRules: checks }]).value,
      excluded: checks?.noindex?.reason === "intentionally-excluded", evidence });
  }
  return { pages, resolve: url => pages.has(url) ? url : aliases.get(url) };
}

function gaUrl(value, origin) {
  // A path-only GA4 export requires an unambiguous host. Never join a protocol-relative path to that host.
  if (value.startsWith("/") && !value.startsWith("//") && origin) return safeUrl(value, origin);
  return safeUrl(value);
}

function gatherSearch(rows, resolve) {
  const map = new Map();
  let matched = 0;
  let queryOnly = 0;
  for (const row of rows) {
    if (row.queryOnly) queryOnly++;
    const url = row.page && resolve(row.page);
    if (!url) continue;
    matched++;
    const entry = map.get(url) ?? { impressions: 0, clicks: 0 };
    entry.impressions = add(entry.impressions, row.impressions);
    entry.clicks = add(entry.clicks, row.clicks);
    map.set(url, entry);
  }
  return { map, coverage: { rows: rows.length, matched, queryOnly } };
}

function gatherGa4(input, legacy, origin, resolve) {
  const ga = input == null ? null : gaRows(input);
  const byUrl = new Map(), classified = new Map();
  const incompleteSource = new Set();
  let matched = 0;
  if (ga) for (const row of ga.rows) {
    const url = resolve(gaUrl(row.page, origin));
    if (!url) continue;
    matched++;
    if (!row.source || row.source === "(not set)") incompleteSource.add(url);
    const entry = byUrl.get(url) ?? { sessions: 0 };
    entry.sessions = add(entry.sessions, row.sessions);
    byUrl.set(url, entry);
  }
  const ai = ga ? (ga.observedSources ? aiSessionsFromCsv(ga.rows) : [])
    : (legacy?.byEngine ?? []).flatMap(engine => engine.landingPages);
  for (const row of ai) {
    if (!count(row.sessions) || typeof row.page !== "string") continue;
    const url = resolve(gaUrl(row.page, origin));
    if (url) classified.set(url, add(classified.get(url) ?? 0, row.sessions));
  }
  for (const [url, entry] of byUrl) {
    entry.aiSessions = ga.observedSources && !incompleteSource.has(url) ? classified.get(url) ?? 0 : null;
    if (entry.aiSessions === null && classified.has(url)) entry.observedAiSessions = classified.get(url);
  }
  for (const [url, sessions] of classified) if (!byUrl.has(url)) byUrl.set(url, { sessions: null, aiSessions: sessions });
  const coverage = ga || legacy ? { rows: ga?.rows.length ?? null, matched: ga ? matched : null,
    sourceObserved: ga?.observedSources ?? Object.hasOwn(legacy?.totals ?? {}, "sessions"), origin: origin ?? null } : null;
  return { map: byUrl, coverage };
}

function capturedEvidence(html, label) {
  if (typeof html !== "string" || enc.encode(html).length > MAX_HTML_BYTES) {
    throw new Error(t(`${label}에는 2 MiB 이하의 HTML 문자열이 필요합니다.`, `${label} requires HTML text of at most 2 MiB.`));
  }
  return renderingEvidence(html);
}

function validatedEvidence(value) {
  if (!value || typeof value.bodyComplete !== "boolean" || !count(value.bodyChars) || !count(value.jsonLdBlocks) ||
      !Array.isArray(value.jsonLdTypes) || value.jsonLdTypes.length > 40 || !value.jsonLdTypes.every(type => typeof type === "string") ||
      !["title", "description"].every(field => value[field] === null || typeof value[field] === "string")) return null;
  return {
    title: value.title?.slice(0, 240) ?? null, description: value.description?.slice(0, 400) ?? null,
    jsonLdBlocks: value.jsonLdBlocks, jsonLdTypes: value.jsonLdTypes.map(type => type.slice(0, 120)),
    bodyChars: value.bodyChars, bodyComplete: value.bodyComplete,
  };
}

function compareCaptures(rendered, pages, resolve) {
  if (rendered === undefined) return [];
  const captures = Array.isArray(rendered) ? rendered : [rendered];
  if (captures.length > MAX_CAPTURES || captures.some(capture => !object(capture))) {
    throw new Error(t("렌더링 캡처는 객체 또는 최대 100개 객체 배열이어야 합니다.", "Rendered captures must be a capture object or an array of up to 100 objects."));
  }
  const seen = new Set();
  return captures.map(capture => {
    const supplied = capture.url === undefined && pages.size === 1 ? pages.keys().next().value : safeUrl(capture.url);
    const url = supplied && resolve(supplied);
    if (!url || seen.has(url)) {
      throw new Error(t("렌더링 캡처에는 점검한 URL을 중복 없이 지정하세요.", "Each rendered capture must name a distinct audited URL."));
    }
    seen.add(url);
    const before = capture.staticHtml === undefined ? validatedEvidence(pages.get(url).evidence) : capturedEvidence(capture.staticHtml, "staticHtml");
    const after = capture.html === undefined ? validatedEvidence(capture.evidence) : capturedEvidence(capture.html, "renderedHtml");
    if (!after) throw new Error(t("렌더링 HTML 또는 점검 근거가 필요합니다.", "Provide rendered HTML or rendering evidence."));
    return { url, ...compareRenderingEvidence(before, after) };
  });
}

function prioritize(rows) {
  const relevant = rows.filter(row => !row.excluded && row.score !== null);
  const peak = relevant.reduce((max, row) => ({
    impressions: Math.max(max.impressions, row.search?.impressions ?? 0),
    aiSessions: Math.max(max.aiSessions, row.traffic?.aiSessions ?? 0),
  }), { impressions: 0, aiSessions: 0 });
  const relative = (value, max) => max ? (value ?? 0) / max : 0;
  return relevant.map(({ url, score, search, traffic }) => ({
    url, score, search, traffic,
    priority: (100 - score) / 100 * Math.max(relative(search?.impressions, peak.impressions), relative(traffic?.aiSessions, peak.aiSessions)),
  })).filter(row => row.priority > 0).sort((a, b) => b.priority - a.priority || a.score - b.score ||
    (a.url < b.url ? -1 : a.url > b.url ? 1 : 0)).slice(0, 10);
}

export function mergeExternalSignals({ report, gsc, ga4, ga4Origin, rendered } = {}) {
  if (report?.schemaVersion !== 1 || !Array.isArray(report.site?.pages) || !Array.isArray(report.ai?.byEngine)) {
    throw new Error(t("유효한 검색 가시성 v1 점검 보고서가 필요합니다.", "Provide a valid Search Visibility v1 audit report."));
  }
  const { pages, resolve } = pageRegistry(report);
  const origins = new Set([...pages.keys()].map(url => new URL(url).origin));
  let origin = origins.size === 1 ? origins.values().next().value : undefined;
  if (ga4Origin !== undefined) {
    const explicit = safeUrl(ga4Origin);
    if (!explicit || new URL(explicit).pathname !== "/" || new URL(explicit).search || !origins.has(new URL(explicit).origin)) {
      throw new Error(t("ga4Origin은 점검한 HTTP(S) 출처여야 합니다.", "ga4Origin must be an audited HTTP(S) origin."));
    }
    origin = new URL(explicit).origin;
  }
  const searchInput = readInput(gsc, "Search Console") ?? report.searchPerformance;
  const search = searchInput == null ? { map: new Map(), coverage: null } : gatherSearch(parseGsc(searchInput), resolve);
  const traffic = gatherGa4(readInput(ga4, "GA4"), report.aiReferrals, origin, resolve);
  const rows = [...pages.values()].filter(page => search.map.has(page.url) || traffic.map.has(page.url))
    .map(({ url, score, excluded }) => ({ url, score, excluded, search: search.map.get(url) ?? null, traffic: traffic.map.get(url) ?? null }));
  return {
    ...report,
    externalSignals: {
      version: 1, coverage: { search: search.coverage, traffic: traffic.coverage }, rows,
      priorities: prioritize(rows), rendering: compareCaptures(rendered, pages, resolve),
    },
  };
}

import { csvCount, openTable } from "./search-performance.mjs";
import { t } from "./locale.mjs";

const engines = new Map([
  ["ChatGPT", ["chatgpt.com", "chat.openai.com"]],
  ["Perplexity", ["perplexity.ai"]],
  ["Gemini", ["gemini.google.com"]],
  ["Claude", ["claude.ai"]],
  ["Copilot", ["copilot.microsoft.com"]],
  ["You.com", ["you.com"]],
  ["Phind", ["phind.com"]],
].flatMap(([engine, hosts]) => hosts.map(host => [host, engine])));

const headers = new Map(Object.entries({
  source: ["session source / medium", "session source", "session source/medium", "세션 소스 / 매체", "세션 소스/매체", "세션 소스", "セッションの参照元 / メディア", "セッションの参照元/メディア", "セッションの参照元"],
  referrer: ["referrer", "referer", "리퍼러", "참조 URL", "リファラー", "参照 URL"],
  landing: ["landing page", "landing page + query string", "landing page + query string and screen class", "방문 페이지", "방문 페이지 + 쿼리 문자열", "랜딩 페이지", "ランディング ページ", "ランディング ページ + クエリ文字列", "ランディングページ"],
  path: ["path", "request path", "request uri", "uri", "요청 경로", "リクエスト パス"],
  status: ["status", "status code", "상태 코드", "ステータス コード"],
  method: ["method", "http method", "요청 메서드", "リクエスト メソッド"],
  sessions: ["sessions", "세션", "세션수", "세션 수", "セッション", "セッション数"],
  views: ["views", "pageviews", "page views", "조회수", "조회 수", "페이지뷰", "表示回数", "ページビュー数"],
}).flatMap(([key, names]) => names.map(name => [name.toLowerCase(), key])));

function columns(fields) {
  const indexes = new Map();
  for (const [index, field] of fields.entries()) {
    const key = headers.get(field.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, " "));
    if (!key) continue;
    if (indexes.has(key)) throw new Error(t(`CSV에 ${key} 열이 중복됩니다.`, `Duplicate CSV column: ${key}.`));
    indexes.set(key, index);
  }
  const hasMetric = indexes.has("sessions") || indexes.has("views");
  if (!(indexes.has("source") || indexes.has("referrer")) ||
      (!hasMetric && !(indexes.has("referrer") && (indexes.has("path") || indexes.has("landing"))))) {
    throw new Error(t("AI 유입 CSV에는 소스와 세션·조회수 중 하나, 또는 리퍼러와 요청 경로가 필요합니다.",
      "AI referral CSV requires a source and sessions or views, or a referrer and request path."));
  }
  return indexes;
}

function engineFor(source, ga4Source) {
  const value = (ga4Source ? source.split(/\s+\/\s*/u, 1)[0] : source).trim();
  if (!value || /[\\\s]/u.test(value)) return undefined;
  try {
    const parsed = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return undefined;
    const host = parsed.hostname.replace(/\.$/, "");
    for (const [domain, engine] of engines) {
      if (host === domain || host.endsWith(`.${domain}`)) return engine;
    }
  } catch {
    return undefined;
  }
}

function* csvRows(table) {
  const { records, indexes, header } = table;
  const aggregated = indexes.has("sessions") || indexes.has("views");
  for (const { fields, recordNumber } of records) {
    if (fields.length !== header.fields.length) {
      throw new Error(t(`CSV ${recordNumber}번째 레코드의 열 수가 헤더와 다릅니다.`, `CSV record ${recordNumber} has a different number of fields from the header.`));
    }
    const field = key => fields[indexes.get(key)]?.trim();
    const source = field("source") ?? field("referrer");
    const landing = field("landing") ?? field("path");
    if (aggregated && !source && !landing) continue; // GA4 summary row without dimension values
    const engine = engineFor(source, indexes.has("source"));
    if (!engine) continue;
    if (aggregated) {
      yield {
        engine, landing,
        sessions: indexes.has("sessions") ? csvCount(field("sessions"), "sessions", recordNumber) : null,
        views: indexes.has("views") ? csvCount(field("views"), "views", recordNumber) : null,
      };
    } else if ((!indexes.has("method") || field("method") === "GET") &&
        (!indexes.has("status") || /^2\d\d$/.test(field("status")))) {
      yield { engine, landing, requests: 1 };
    }
  }
}

const combinedLine = /^\S+ \S+ \S+ \[[^\]]+\] "((?:\\.|[^"\\])*)" (\d{3}) (?:\d+|-) "((?:\\.|[^"\\])*)" "(?:\\.|[^"\\])*"$/;

function* logRows(lines) {
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    const match = combinedLine.exec(line.trim());
    if (!match) throw new Error(t(`액세스 로그 ${index + 1}행의 Combined Log 형식을 확인하세요.`, `Expected Combined Log Format at access log line ${index + 1}.`));
    const [, request, status, referrer] = match;
    const engine = engineFor(referrer, false);
    const [, landing] = /^GET (\S+) HTTP\/\d(?:\.\d)?$/.exec(request) ?? [];
    if (engine && landing && status.startsWith("2")) yield { engine, landing, requests: 1 };
  }
}

function blankTotals(metrics) {
  return Object.fromEntries(metrics.map(key => [key, 0]));
}

function addTotals(total, row) {
  for (const key of Object.keys(total)) {
    total[key] += row[key];
    if (!Number.isSafeInteger(total[key])) {
      throw new Error(t("AI 유입 합계가 안전한 정수 범위를 넘습니다.", "AI referral totals exceed the safe integer range."));
    }
  }
}

export function parseAiReferrals(input) {
  const text = input.replace(/^\uFEFF/, "").replace(/^(?:[ \t]*(?:#[^\r\n]*)?(?:\r\n|\n|\r))+/, "");
  const lines = text.split(/\r\n|\n|\r/);
  const combined = /^\S+ \S+ \S+ \[/.test(lines[0]);
  const table = combined ? null : openTable(text, columns);
  const metrics = ["sessions", "views"].filter(key => table?.indexes.has(key));
  const format = combined ? "combined-log" : metrics.length ? "analytics-csv" : "access-csv";
  if (!metrics.length) metrics.push("requests");
  const totals = blankTotals(metrics);
  const byEngine = new Map();
  const landings = new Map();
  for (const row of combined ? logRows(lines) : csvRows(table)) {
    addTotals(totals, row);
    if (!byEngine.has(row.engine)) byEngine.set(row.engine, blankTotals(metrics));
    addTotals(byEngine.get(row.engine), row);
    if (!row.landing || row.landing === "(not set)") continue;
    if (!landings.has(row.engine)) landings.set(row.engine, new Map());
    const pages = landings.get(row.engine);
    if (!pages.has(row.landing)) pages.set(row.landing, blankTotals(metrics));
    addTotals(pages.get(row.landing), row);
  }
  return {
    format, totals,
    byEngine: [...byEngine].map(([engine, counts]) => ({
      engine, ...counts,
      landingPages: [...(landings.get(engine) ?? [])].map(([page, counts]) => ({ page, ...counts })),
    })),
  };
}

export function referralMetric(key) {
  return {
    sessions: t("세션", "Sessions"),
    views: t("조회수", "Views"),
    requests: t("유입 요청", "Referral requests"),
  }[key];
}

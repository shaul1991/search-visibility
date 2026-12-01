// 네이버 서치어드바이저 화면에서 기록한 수집·색인·웹 검색 수치를 단계별로 정리한다.
// 단계마다 모집단과 기준일이 다르므로 전환율을 계산하지 않는다.
import { t } from "./locale.mjs";
import { calendarDate, compareScopes, optionalText, parsePeriod, rejectUnknownKeys, requireObject } from "./scope.mjs";

const COMMON = ["report", "period", "updatedAt", "device", "aggregation"];
const STAGES = { crawl: ["errors"], index: ["metrics"], webSearch: ["impressions", "clicks"] };

function count(value, field) {
  if (value === undefined || value === null) return null;
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(t(`${field}에는 0 이상의 정수를 입력하세요. 수집하지 않은 값은 생략합니다.`, `${field} must be a nonnegative integer. Omit values that were not collected.`));
  return value;
}

function items(value, field, key, shape) {
  if (!Array.isArray(value) || !value.length) throw new Error(t(`${field}에는 항목이 있는 배열을 입력하세요.`, `${field} must be a nonempty array.`));
  const seen = new Set();
  return value.map((entry, index) => {
    const at = `${field}[${index}]`;
    requireObject(entry, at);
    rejectUnknownKeys(entry, Object.keys(shape), at);
    const result = Object.fromEntries(Object.entries(shape).map(([name, read]) => [name, read(entry[name], `${at}.${name}`)]));
    if (!result[key]) throw new Error(t(`${at}.${key}에는 화면에 표시된 이름을 입력하세요.`, `${at}.${key} must be the name shown on screen.`));
    if (seen.has(result[key])) throw new Error(t(`${at}.${key}가 중복됩니다.`, `${at}.${key} is duplicated.`));
    seen.add(result[key]);
    return result;
  });
}

function category(value, field) {
  const text = optionalText(value, field);
  if (text !== null && !["robots", "other"].includes(text)) throw new Error(t(`${field}에는 robots 또는 other를 입력하세요.`, `${field} must be robots or other.`));
  return text;
}

function record(stage, value, field) {
  requireObject(value, field);
  rejectUnknownKeys(value, [...COMMON, ...STAGES[stage]], field);
  const base = {
    report: optionalText(value.report, `${field}.report`),
    period: parsePeriod(value.period, `${field}.period`),
    updatedAt: value.updatedAt === undefined || value.updatedAt === null ? null : calendarDate(value.updatedAt, `${field}.updatedAt`),
    device: optionalText(value.device, `${field}.device`),
    aggregation: optionalText(value.aggregation, `${field}.aggregation`),
  };
  if (!base.report) throw new Error(t(`${field}.report에는 보고서 이름을 입력하세요.`, `${field}.report must name the report.`));
  if (stage === "crawl") {
    const errors = items(value.errors, `${field}.errors`, "type", { type: optionalText, count, category });
    // 분류를 생략하면 이름에 로봇(robots)이 들어간 오류를 차단 규칙 관련으로 본다.
    return { ...base, errors: errors.map((error) => ({ ...error, category: error.category ?? (/robots|로봇/i.test(error.type) ? "robots" : "other") })) };
  }
  if (stage === "index") return { ...base, metrics: items(value.metrics, `${field}.metrics`, "name", { name: optionalText, value: count }) };
  return { ...base, impressions: count(value.impressions, `${field}.impressions`), clicks: count(value.clicks, `${field}.clicks`) };
}

// 조회 기간의 끝으로 정렬하고, 같으면 업데이트 기준일로 정렬한다.
const order = (entry) => `${entry.period?.end ?? entry.updatedAt ?? ""}\u0000${entry.updatedAt ?? ""}`;

// 같은 보고서·기기·집계 단위의 가장 최근 두 기록을 비교한다.
function crawlTrends(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const key = JSON.stringify([entry.report, entry.device, entry.aggregation]);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups.values()].map((group) => {
    const sorted = [...group].sort((a, b) => order(a).localeCompare(order(b)));
    const latest = sorted.at(-1);
    const previous = sorted.at(-2) ?? null;
    // 수집 현황에는 기기 구분이 없을 수 있어, 한쪽이라도 기록했을 때 기기를 대조한다.
    const fields = ["report", "aggregation", ...(previous?.device || latest.device ? ["device"] : [])];
    const comparison = previous ? compareScopes(previous, latest, fields) : { status: "unverified", reasons: [{ code: "missing-previous" }] };
    const types = [...new Set([...(previous?.errors ?? []), ...latest.errors].map((error) => error.type))];
    return {
      report: latest.report, device: latest.device, aggregation: latest.aggregation,
      previous: previous && { period: previous.period, updatedAt: previous.updatedAt },
      latest: { period: latest.period, updatedAt: latest.updatedAt },
      ...comparison,
      errors: types.map((type) => {
        const a = previous?.errors.find((error) => error.type === type);
        const b = latest.errors.find((error) => error.type === type);
        const before = a?.count ?? null;
        const after = b?.count ?? null;
        const delta = comparison.status === "comparable" && before !== null && after !== null ? after - before : null;
        return { type, category: (b ?? a).category, before, after, delta };
      }),
    };
  });
}

function nextActions(stages, trends) {
  const actions = [];
  // 기록 묶음이 둘 이상이면 어느 기기·보고서의 값인지 함께 적는다.
  const observed = (kind) => trends.flatMap((trend) => trend.errors
    .filter((error) => (error.category === "robots") === (kind === "robots") && error.after > 0)
    .map((error) => ({ ...error, label: trends.length > 1 ? `${error.type} (${trend.device ?? trend.report})` : error.type })));
  const robots = observed("robots");
  for (const increased of [true, false]) {
    const matched = robots.filter((error) => (error.delta > 0) === increased);
    if (matched.length) actions.push({ code: "check-robots", types: matched.map((error) => error.label), increased });
  }
  const other = observed("other");
  if (other.length) actions.push({ code: "check-crawl-errors", types: other.map((error) => error.label) });
  const has = {
    crawl: stages.crawl.some((entry) => entry.errors.some((error) => error.count !== null)),
    index: stages.index.some((entry) => entry.metrics.some((metric) => metric.value !== null)),
    webSearch: stages.webSearch.some((entry) => entry.impressions !== null || entry.clicks !== null),
  };
  if (has.index && has.webSearch) actions.push({ code: "review-web-performance" });
  for (const stage of Object.keys(has)) if (!has[stage]) actions.push({ code: "not-collected", stage });
  return actions;
}

export function parseNaverAdvisor(input) {
  requireObject(input, "naverSearchAdvisor");
  rejectUnknownKeys(input, ["site", ...Object.keys(STAGES)], "naverSearchAdvisor");
  const site = optionalText(input.site, "naverSearchAdvisor.site");
  if (!site) throw new Error(t("naverSearchAdvisor.site에는 서치어드바이저에 등록한 사이트를 입력하세요.", "naverSearchAdvisor.site must name the site registered in Search Advisor."));
  const stages = Object.fromEntries(Object.keys(STAGES).map((stage) => {
    const list = input[stage] ?? [];
    if (!Array.isArray(list)) throw new Error(t(`naverSearchAdvisor.${stage}에는 배열을 입력하세요.`, `naverSearchAdvisor.${stage} must be an array.`));
    return [stage, list.map((entry, index) => record(stage, entry, `naverSearchAdvisor.${stage}[${index}]`))];
  }));
  if (Object.values(stages).every((list) => !list.length)) {
    throw new Error(t("naverSearchAdvisor에 crawl, index, webSearch 중 기록을 하나 이상 입력하세요.", "naverSearchAdvisor needs at least one crawl, index or webSearch record."));
  }
  const trends = crawlTrends(stages.crawl);
  return { site, ...stages, trends, actions: nextActions(stages, trends) };
}

export function stageName(stage) {
  return { crawl: t("수집", "Crawl"), index: t("색인", "Index"), webSearch: t("웹 검색 실적", "Web search performance") }[stage];
}

export function actionText(action) {
  const types = action.types?.join(", ");
  switch (action.code) {
    case "check-robots": return action.increased
      ? t(`차단 규칙 확인: ${types} 오류가 늘었습니다. robots.txt와 로봇 메타를 확인하세요.`, `Check blocking rules: ${types} increased. Review robots.txt and robots meta.`)
      : t(`차단 규칙 확인: ${types} 오류가 관측됐습니다. robots.txt와 로봇 메타를 확인하세요.`, `Check blocking rules: ${types} was observed. Review robots.txt and robots meta.`);
    case "check-crawl-errors": return t(`수집 오류 확인: ${types}`, `Check crawl errors: ${types}`);
    case "review-web-performance": return t("웹 검색 조회 기간과 페이지별 실적을 검토하세요. 사이트 합계만으로 특정 URL의 미색인 원인을 판단할 수 없습니다.",
      "Review the web search period and per-page performance. Site totals cannot explain why a specific URL is not indexed.");
    case "not-collected": return t(`${stageName(action.stage)} 자료 미수집: 서치어드바이저에서 확인해 기록하세요.`, `${stageName(action.stage)} data not collected: check Search Advisor and record it.`);
    default: return action.code;
  }
}

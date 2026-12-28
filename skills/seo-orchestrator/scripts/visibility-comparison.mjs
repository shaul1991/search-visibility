import { REPORT_PREAMBLE } from "./report-html.mjs";
import { CI_RULES, CRAWL_SCORE_RULESET, siteCiPages } from "./ci-gate.mjs";
import { currentLocale, t } from "./locale.mjs";
import { auditHelpMap, renderAuditHelp } from "./audit-help.mjs";
import { html, renderCitationGaps, renderPercentBar } from "./visibility-report.mjs";
import { pairObservations } from "./comparison-pairs.mjs";
import { pageAccessIssue } from "./page-access.mjs";
import { compareScopes, comparisonStatus, describeReason, fieldLabel, rowsOutsidePeriod, statusLabel, valueText } from "./scope.mjs";

const SEARCH_FIELDS = ["property", "reportType", "dimension", "searchType", "aggregation", "timeZone", "filters"];

const count = value => Number.isSafeInteger(value) && value >= 0;
const rate = value => value === null || (Number.isFinite(value) && value >= 0 && value <= 1);
const engineKey = name => name.normalize("NFKC").toLowerCase();
export const MAX_HISTORY_REPORTS = 10;
const scoreOf = ({ score }) => typeof score?.ruleset === "string" && Number.isFinite(score.value) &&
  score.value >= 0 && score.value <= 100 ? { value: score.value, ruleset: score.ruleset } : null;
const help = key => renderAuditHelp(key, currentLocale(), html);
const comparisonHelp = keys => auditHelpMap(keys.map(checkId => ({ checkId })), currentLocale());

// 보고서에는 담기지만 전후 비교를 계산하지 않는 자료. 키는 report.json의 위치이며 notCompared의 code로 쓴다.
const NOT_COMPARED = {
  aiPerformance: () => t("Google 생성형 AI 실적·Bing AI Performance", "Google generative AI performance and Bing AI Performance"),
  naverSearchAdvisor: () => t("네이버 서치어드바이저", "Naver Search Advisor"),
  urlInspection: () => t("Google URL 검사", "Google URL Inspection"),
  aiReferrals: () => t("AI 유입", "AI referrals"),
  externalSignals: () => t("외부 신호로 산출한 개선 우선순위", "Improvement priorities from external signals"),
  botLogs: () => t("크롤러 액세스 로그", "Crawler access logs"),
  geoAssets: () => t("검색 가시성 파일 초안", "Search visibility file drafts"),
  probe: () => t("API 질의의 사실 검토와 인용 도메인", "API probe fact review and citation domains"),
  "site.crawl": () => t("내부 링크 크롤링", "Internal link crawl"),
};

function describeNotCompared({ code, sides }) {
  const name = NOT_COMPARED[code]?.() ?? code;
  const where = sides.map(side => (side === "before" ? t("변경 전", "before") : t("변경 후", "after"))).join(", ");
  return t(`${name}: 전후 비교하지 않았습니다(자료가 있는 보고서: ${where}). 각 보고서에서 확인하세요.`,
    `${name}: not compared (present in: ${where}). Review it in each report.`);
}

function snapshot(report, label) {
  const invalid = () => new Error(t(
    `${label} 입력은 유효한 v1 검색 가시성 report.json이어야 합니다.`,
    `The ${label} input must be a valid v1 Search Visibility report.json.`,
  ));
  if (report?.schemaVersion !== 1 || typeof report.generatedAt !== "string" ||
      !Array.isArray(report.site?.pages) || !Array.isArray(report.site.discoveryErrors) ||
      typeof report.site.truncated !== "boolean" || !Array.isArray(report.ai?.byEngine)) {
    throw invalid();
  }

  const site = { pages: report.site.pages.length, auditErrors: 0,
    discoveryErrors: report.site.discoveryErrors.length, truncated: report.site.truncated,
    fail: 0, warn: 0 };
  for (const page of report.site.pages) {
    if (!Array.isArray(page?.results) || typeof page.target !== "string") throw invalid();
    if (page.error) site.auditErrors++;
    for (const finding of page.results) {
      if (typeof finding?.level !== "string") throw invalid();
      if (finding.level === "FAIL") site.fail++;
      if (finding.level === "WARN") site.warn++;
    }
  }
  const targets = report.site.pages.map(page => page.target).sort();
  const ruleset = Number.isInteger(report.site.ruleset) ? report.site.ruleset : null;
  // 지적 건수에 영향을 주는 관측 상태와 점검 설정
  const observed = report.site.pages.map(page => ({
    target: page.target,
    unread: typeof page.robots?.fetch?.state === "string" && !["read", "no-file"].includes(page.robots.fetch.state),
    unavailable: Boolean(page.pageAccess ?? pageAccessIssue({ httpStatus: page.status })),
    intent: page.indexing?.intent ?? null,
  }));
  const search = report.searchPerformance;
  if (search !== null && (!count(search?.clicks) || !count(search?.impressions) ||
      !count(search?.rowCount) || typeof search.dimension !== "string" ||
      !(search.ctr === null || (Number.isFinite(search.ctr) && search.ctr >= 0)))) throw invalid();

  const engines = new Map();
  for (const row of report.ai.byEngine) {
    if (typeof row?.engine !== "string" || !row.engine.trim() || !count(row.sampleSize) ||
        !rate(row.mentionRate) || !rate(row.citationRate)) throw invalid();
    const key = engineKey(row.engine);
    if (engines.has(key)) throw invalid();
    engines.set(key, row);
  }
  const records = report.ai.records ?? [];
  const failures = report.ai.failures ?? [];
  if (!Array.isArray(records) || !Array.isArray(failures) ||
      ![...records, ...failures].every(row => typeof row?.engine === "string" && typeof row.query === "string")) throw invalid();
  const definition = report.ai.definition ?? null;
  if (definition && (typeof definition.brand !== "string" || ![definition.terms, definition.hosts, definition.prefixes].every(Array.isArray))) throw invalid();
  const competition = report.ai.competition ?? null;
  if (competition) {
    const names = new Set();
    const text = value => typeof value === "string" && value.trim();
    const strings = values => Array.isArray(values) && values.every(text);
    if (!Array.isArray(competition.brands) || competition.brands.length < 2 ||
        competition.brands.filter(row => row?.own === true).length !== 1 ||
        typeof competition.tracksCitationGaps !== "boolean" || !Array.isArray(competition.citationGaps)) throw invalid();
    for (const brand of competition.brands) {
      if (!text(brand?.brand) || names.has(engineKey(brand.brand)) || typeof brand.own !== "boolean" ||
          !strings(brand.definition?.terms) || !strings(brand.definition?.hosts) || !strings(brand.definition?.prefixes) ||
          !count(brand.sampleSize) || !rate(brand.mentionRate) || !rate(brand.citationRate) || !rate(brand.shareOfVoice)) throw invalid();
      names.add(engineKey(brand.brand));
    }
    for (const gap of competition.citationGaps) {
      if (!text(gap?.engine) || !text(gap.query) || !text(gap.observedAt) || !Array.isArray(gap.competitors) ||
          !gap.competitors.every(row => text(row?.brand) && strings(row.matchedSources))) throw invalid();
    }
  }
  const metadata = { generatedAt: report.generatedAt, brand: report.brand ?? "", sample: report.sample === true };
  // 이전 버전의 보고서에는 없는 자료이므로 있는지만 확인한다.
  const inputs = Object.keys(NOT_COMPARED).filter(path => {
    const value = path.split(".").reduce((parent, key) => parent?.[key], report);
    return Array.isArray(value) ? value.length > 0 : Boolean(value);
  });
  // A crawl can discover a different set of pages behind the same seed URL.
  let crawlScoreScope;
  if (report.site.score?.ruleset === CRAWL_SCORE_RULESET) {
    if (!Array.isArray(report.site.crawl?.readiness) ||
        report.site.crawl.readiness.some(page => typeof page?.url !== "string" || !page.checks)) throw invalid();
    crawlScoreScope = siteCiPages(report.site).map(({ target, ciRules }) =>
      JSON.stringify([target, CI_RULES.filter(rule => ciRules?.[rule]?.status === "skipped")])
    ).sort();
  }
  return { metadata, site, targets, ruleset, observed, search, engines, competition, records, failures, definition, inputs, crawlScoreScope, score: scoreOf(report.site) };
}

function change(before, after, comparable = true) {
  const delta = comparable && before !== null && after !== null ? after - before : null;
  return { before, after, delta };
}

function siteReasons(before, after) {
  const complete = site => site.pages > 0 && !site.auditErrors && !site.discoveryErrors && !site.truncated;
  const reasons = JSON.stringify(before.targets) === JSON.stringify(after.targets) ? [] : [{ code: "targets-differ" }];
  for (const [side, { site, observed }] of [["before", before], ["after", after]]) {
    if (!complete(site)) reasons.push({ code: "incomplete-audit", side });
    for (const [code, field] of [["robots-unread", "unread"], ["page-unavailable", "unavailable"]]) {
      const count = observed.filter(page => page[field]).length;
      if (count) reasons.push({ code, side, count });
    }
  }
  if (before.ruleset !== after.ruleset) reasons.push({ code: "ruleset-differs", before: before.ruleset ?? "—", after: after.ruleset ?? "—" });
  const intents = new Map(before.observed.map(page => [page.target, page.intent]));
  const changed = after.observed.filter(page => intents.has(page.target) && page.intent && intents.get(page.target) && page.intent !== intents.get(page.target)).length;
  if (changed) reasons.push({ code: "intent-differs", count: changed });
  return reasons.map(reason => ({ ...reason, message: describeReason(reason) }));
}

function compareSearch(before, after) {
  const scope = search => (search ? { ...(search.scope ?? {}), dimension: search.dimension } : null);
  // 행이 없는 내보내기의 0은 측정한 0으로 확인되지 않는다.
  const missing = [["before", before], ["after", after]].filter(([, search]) => !search || search.rowCount === 0)
    .map(([side]) => ({ code: "missing-data", side }));
  let { status, reasons } = missing.length ? { status: "unverified", reasons: missing }
    : compareScopes(scope(before), scope(after), SEARCH_FIELDS);
  const outside = [["before", before], ["after", after]].map(([side, search]) => ({ code: "date-outside-period", side, count: rowsOutsidePeriod(search) }))
    .filter(reason => reason.count);
  if (outside.length) {
    reasons = [...reasons, ...outside];
    status = "different";
  }
  const comparable = status === "comparable";
  const metric = key => change(before?.[key] ?? null, after?.[key] ?? null, comparable);
  return {
    dimensions: { before: before?.dimension ?? null, after: after?.dimension ?? null },
    scope: { before: before?.scope ?? null, after: after?.scope ?? null },
    status, reasons: reasons.map(reason => ({ ...reason, message: describeReason(reason) })), comparable,
    impressions: metric("impressions"), clicks: metric("clicks"), ctr: metric("ctr"),
  };
}

const sameItems = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

// 같은 이름을 다른 언급 판정 규칙으로 센 경우. 규칙 기록은 결과가 달라질 수 있는 이름에만 있다.
const mentionRuleDiffers = (before, after) =>
  sameItems(before.terms, after.terms) && (before.mentionRule ?? 1) !== (after.mentionRule ?? 1);

// 언급·인용 판정에 영향을 주는 설정이 같아야 두 기간의 비율을 비교할 수 있다.
function definitionReasons(before, after) {
  const missing = [["before", before], ["after", after]].filter(([, value]) => !value)
    .map(([side]) => ({ code: "missing-definition", side }));
  if (missing.length) return missing;
  const fields = [
    ...(before.brand.normalize("NFKC").toLowerCase() === after.brand.normalize("NFKC").toLowerCase() ? [] : ["brand"]),
    ...["terms", "hosts", "prefixes"].filter(field => !sameItems(before[field], after[field])),
  ];
  return [...fields.map(field => ({ code: "definition-changed", field })),
    ...(mentionRuleDiffers(before, after) ? [{ code: "mention-rule-differs" }] : [])];
}

// 레코드를 엔진별로 한 번만 나눈다.
function byEngineKey(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = engineKey(row.engine);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

function compareEngine(key, before, after, definition, groups) {
  const first = before.engines.get(key);
  const last = after.engines.get(key);
  const of = rows => groups.get(rows).get(key) ?? [];
  const matched = pairObservations(of(before.records), of(after.records));
  // 집계에 있는 답변의 레코드가 보고서에 없으면 조건을 확인할 수 없다.
  const unlisted = [["before", before, first], ["after", after, last]]
    .filter(([, side, row]) => row && of(side.records).length !== row.sampleSize)
    .map(([side]) => ({ code: "missing-records", side }));
  const failed = of(before.failures).length + of(after.failures).length;
  const reasons = [...definition, ...unlisted, ...matched.reasons];
  let status;
  if (definition.length) status = comparisonStatus(definition);
  else if (unlisted.length) status = "unverified";
  else if (matched.pairs.length) status = "comparable";
  else {
    const uncertain = matched.unverified.before + matched.unverified.after > 0;
    const unanswered = [["before", before], ["after", after]].filter(([, side]) => !of(side.records).length).map(([side]) => ({ code: "missing-answers", side }));
    if (unanswered.length) reasons.push(...unanswered);
    else if (!uncertain) reasons.push({ code: "no-common-pairs" });
    status = unanswered.length || (uncertain && !matched.modelDiffers) ? "unverified" : "different";
  }
  const comparable = status === "comparable";
  const complete = comparable && !matched.onlyBefore && !matched.onlyAfter && !matched.modelDiffers &&
    !matched.unverified.before && !matched.unverified.after;
  const overall = field => change(first?.[field] ?? null, last?.[field] ?? null, complete);
  const paired = field => change(matched.beforeRates[field], matched.afterRates[field], comparable);
  const evidence = side => ({ observedAt: side.observedAt, mentioned: side.mentioned, cited: side.cited });
  const name = last?.engine ?? first?.engine ?? [...of(after.failures), ...of(before.failures)][0].engine;
  return {
    engine: name, status, complete,
    reasons: reasons.map(reason => ({ ...reason, message: describeReason(reason) })),
    sampleSize: overall("sampleSize"), mentionRate: overall("mentionRate"), citationRate: overall("citationRate"),
    paired: {
      pairs: matched.pairs.length, onlyBefore: matched.onlyBefore, onlyAfter: matched.onlyAfter,
      unverified: matched.unverified, modelDiffers: matched.modelDiffers,
      failures: { before: of(before.failures).length, after: of(after.failures).length, total: failed },
      mentionRate: paired("mentionRate"), citationRate: paired("citationRate"),
      observations: matched.pairs.map(({ before: a, after: b }) => ({
        query: a.query, mode: a.mode, locale: a.locale, region: a.region, run: a.run, model: a.model ?? null,
        before: evidence(a), after: evidence(b),
      })),
    },
  };
}

function compareCompetition(before, after, completeSample) {
  if (!before && !after) return null;
  const index = competition => new Map((competition?.brands ?? []).map(row => [engineKey(row.brand), row]));
  const first = index(before);
  const last = index(after);
  const keys = [...new Set([...first.keys(), ...last.keys()])];
  const sameBrand = key => {
    const a = first.get(key);
    const b = last.get(key);
    return a && b && a.own === b.own && JSON.stringify(a.definition) === JSON.stringify(b.definition);
  };
  const sameRoster = Boolean(before && after && keys.every(sameBrand));
  const reasons = keys.filter(key => first.has(key) && last.has(key) && mentionRuleDiffers(first.get(key).definition, last.get(key).definition))
    .map(key => ({ code: "mention-rule-differs", brand: last.get(key).brand }));
  return {
    sameRoster, completeSample,
    reasons: reasons.map(reason => ({ ...reason, message: describeReason(reason) })),
    brands: keys.map(key => {
      const a = first.get(key);
      const b = last.get(key);
      return {
        brand: b?.brand ?? a.brand,
        sampleSize: change(a?.sampleSize ?? null, b?.sampleSize ?? null, Boolean(sameBrand(key)) && completeSample),
        mentionRate: change(a?.mentionRate ?? null, b?.mentionRate ?? null, Boolean(sameBrand(key)) && completeSample),
        citationRate: change(a?.citationRate ?? null, b?.citationRate ?? null, Boolean(sameBrand(key)) && completeSample),
        shareOfVoice: change(a?.shareOfVoice ?? null, b?.shareOfVoice ?? null, sameRoster && completeSample),
      };
    }),
    before: before && { citationGaps: before.citationGaps, tracksCitationGaps: before.tracksCitationGaps },
    after: after && { citationGaps: after.citationGaps, tracksCitationGaps: after.tracksCitationGaps },
  };
}

export function compareReports(beforeReport, afterReport) {
  const before = snapshot(beforeReport, t("변경 전", "before"));
  const after = snapshot(afterReport, t("변경 후", "after"));
  return compareSnapshots(before, after);
}

function compareSnapshots(before, after) {
  const sameTargets = JSON.stringify(before.targets) === JSON.stringify(after.targets);
  const reasons = siteReasons(before, after);
  const siteComparable = reasons.length === 0;
  const siteValue = (site, key) => site.pages > site.auditErrors ? site[key] : null;
  const keys = [...new Set([before, after].flatMap(side => [...side.engines.keys(), ...side.failures.map(row => engineKey(row.engine))]))].sort();
  const definition = definitionReasons(before.definition, after.definition);
  const groups = new Map([before.records, after.records, before.failures, after.failures].map(rows => [rows, byEngineKey(rows)]));
  const byEngine = keys.map(key => compareEngine(key, before, after, definition, groups));
  // 실패 기록만 있는 엔진에는 짝지을 답변이 없으므로 표본 완전성에서 제외한다.
  const answered = keys.map((key, index) => ({ key, engine: byEngine[index] }))
    .filter(({ key }) => before.engines.has(key) || after.engines.has(key));
  const completeSample = answered.length > 0 && answered.every(({ engine }) => engine.complete);
  const notCompared = Object.keys(NOT_COMPARED).flatMap(code => {
    const sides = [["before", before], ["after", after]].filter(([, side]) => side.inputs.includes(code)).map(([name]) => name);
    return sides.length ? [{ code, sides, message: describeNotCompared({ code, sides }) }] : [];
  });
  const score = comparisonScore(before, after, siteComparable);
  return {
    schemaVersion: 1, kind: "comparison", locale: currentLocale(), generatedAt: new Date().toISOString(),
    checkHelp: comparisonHelp(["report-comparison", ...(score ? ["ci-score"] : []), "fail", "warn",
      "search-performance", "ai-observations", ...(before.competition || after.competition ? ["ai-competition"] : [])]),
    before: before.metadata, after: after.metadata,
    site: {
      before: before.site, after: after.site, sameTargets, comparable: siteComparable, reasons,
      fail: change(siteValue(before.site, "fail"), siteValue(after.site, "fail"), siteComparable),
      warn: change(siteValue(before.site, "warn"), siteValue(after.site, "warn"), siteComparable),
      ...(score && { score }),
    },
    searchPerformance: compareSearch(before.search, after.search),
    ai: { competition: compareCompetition(before.competition, after.competition, completeSample), byEngine },
    notCompared,
  };
}

function comparisonScore(before, after, comparable) {
  if (!before.score && !after.score) return null;
  const sameRules = Boolean(before.score && after.score && before.score.ruleset === after.score.ruleset);
  const sameScope = JSON.stringify(before.crawlScoreScope) === JSON.stringify(after.crawlScoreScope);
  return change(before.score?.value ?? null, after.score?.value ?? null, comparable && sameRules && sameScope);
}

export function compareHistory(reports) {
  if (!Array.isArray(reports) || reports.length < 2 || reports.length > MAX_HISTORY_REPORTS) {
    throw new Error(t(`보고서를 2~${MAX_HISTORY_REPORTS}개 지정하세요.`, `Provide 2 to ${MAX_HISTORY_REPORTS} reports.`));
  }
  const snapshots = reports.map((report, index) => snapshot(report, String(index + 1)));
  return {
    schemaVersion: 1, kind: "history", locale: currentLocale(), generatedAt: new Date().toISOString(),
    checkHelp: comparisonHelp(["report-comparison", "ci-score", "fail", "warn",
      ...(snapshots.some(snapshot => snapshot.competition?.brands?.length) ? ["ai-competition"] : [])]),
    snapshots: snapshots.map(({ metadata, site, score, competition, inputs }) => ({
      ...metadata, score, fail: site.pages > site.auditErrors ? site.fail : null,
      warn: site.pages > site.auditErrors ? site.warn : null,
      citations: (competition?.brands ?? []).map(({ brand, citationRate, sampleSize }) => ({ brand, citationRate, sampleSize })),
      ...(inputs.length && { notCompared: inputs }),
    })),
    steps: snapshots.slice(1).map((after, index) => {
      const before = snapshots[index];
      const reasons = siteReasons(before, after);
      const comparable = reasons.length === 0;
      return { comparable, reasons, score: comparisonScore(before, after, comparable),
        fail: change(before.site.fail, after.site.fail, comparable),
        warn: change(before.site.warn, after.site.warn, comparable) };
    }),
  };
}

const comparisonStyles = `
body{font:1rem/1.5 system-ui,sans-serif;color:#14243a;background:#f4f7fa;margin:auto;max-width:56rem;padding:1rem}
table{width:100%;table-layout:fixed;border-collapse:collapse;background:white;margin:1rem 0;overflow-wrap:anywhere}
li{overflow-wrap:anywhere}
caption,th,td{padding:.55rem;text-align:right;border-bottom:1px solid #d8e0e9}
caption,th:first-child{text-align:left}caption{font-weight:bold;background:#dce8f2}
.rate-bar{display:block;width:100%;height:.45rem;margin:.25rem 0}
.trend{display:block;width:100%;height:auto;max-height:14rem;background:white}
@media print{body{background:white}table{break-inside:avoid}}
`;

function scoreTrend(values, steps) {
  if (!values.some(Number.isFinite)) return "";
  const point = (value, index) => [18 + index * 324 / (values.length - 1), 110 - value];
  const marks = values.map((value, index) => {
    if (!Number.isFinite(value)) return "";
    const [x, y] = point(value, index);
    const before = values[index - 1];
    const line = index && steps[index - 1]?.delta != null && Number.isFinite(before)
      ? `<line x1="${point(before, index - 1)[0]}" y1="${point(before, index - 1)[1]}" x2="${x}" y2="${y}" stroke="#15745b" stroke-width="2"/>` : "";
    return `${line}<circle cx="${x}" cy="${y}" r="3" fill="#15745b"/><text x="${x}" y="125" text-anchor="middle" font-size="9">${index + 1}</text>`;
  }).join("");
  return `<svg class="trend" aria-hidden="true" viewBox="0 0 360 130">
    <path d="M 18 10 H 342 M 18 60 H 342 M 18 110 H 342" stroke="#d8e0e9" fill="none"/>${marks}</svg>`;
}

export function renderHistory({ snapshots, steps }) {
  const title = t("검색 가시성 리포트 추이", "Search Visibility report history");
  const measured = value => Number.isFinite(value) ? value : "—";
  const citations = snapshots.map((row, index) => row.citations.length ? `<table><caption>${index + 1} · <time>${html(row.generatedAt)}</time></caption>
<thead><tr><th scope="col">${t("브랜드", "Brand")}</th><th scope="col">${t("답변 표본", "Answer sample")}</th><th scope="col">${t("인용률", "Citation rate")}</th></tr></thead>
<tbody>${row.citations.map(({ brand, citationRate, sampleSize }) => `<tr><th scope="row">${html(brand)}</th><td>${html(sampleSize)}</td>
<td>${Number.isFinite(citationRate) ? new Intl.NumberFormat(currentLocale(), { style: "percent", maximumFractionDigits: 1 }).format(citationRate) : "—"}${renderPercentBar(citationRate)}</td></tr>`).join("")}</tbody></table>` : "").join("");
  return `${REPORT_PREAMBLE}<html lang="${currentLocale()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title}</title><style>${comparisonStyles}</style></head><body><main><h1>${title}</h1>
${help("report-comparison")}${help("ci-score")}
<p>${t("같은 점검 조건에서 관측한 공용 CI 규칙의 점수만 선으로 연결합니다.", "Lines connect common CI rule scores only when audit conditions match.")}</p>
${scoreTrend(snapshots.map(row => row.score?.value), steps.map(step => step.score))}
<table><caption>${t("보고서별 기술 점검", "Technical checks by report")}</caption>
<thead><tr><th scope="col">${t("보고서", "Report")}</th><th scope="col">${t("CI 규칙 점수", "CI rule score")}</th><th scope="col">FAIL</th><th scope="col">WARN</th></tr></thead>
<tbody>${snapshots.map((row, index) => `<tr><th scope="row">${index + 1} · <time>${html(row.generatedAt)}</time> ${html(row.brand)}${row.sample ? t(" (합성 예시)", " (synthetic sample)") : ""}</th>
<td>${measured(row.score?.value)}</td><td>${measured(row.fail)}</td><td>${measured(row.warn)}</td></tr>`).join("")}</tbody></table>
${steps.map((step, index) => step.reasons.length || step.score?.delta === null ? `<p>${index + 1} → ${index + 2} · ${step.reasons.length
  ? step.reasons.map(reason => html(describeReason(reason))).join(" · ")
  : t("CI 점수를 비교하려면 점수 근거, 규칙 버전과 검사 범위가 일치해야 합니다.", "Score comparisons require recorded scores, matching rules and the same audit scope.")}</p>` : "").join("")}
${snapshots.some(row => row.notCompared?.length) ? `<section><h2>${t("추이에 포함하지 않은 자료", "Inputs excluded from the trend")}</h2>
<ul>${snapshots.map((row, index) => row.notCompared?.length ? `<li>${index + 1} · ${row.notCompared.map(code =>
  html(Object.hasOwn(NOT_COMPARED, code) ? NOT_COMPARED[code]() : code)).join(", ")}</li>` : "").join("")}</ul></section>` : ""}
${citations ? `<section><h2>${t("리포트별 경쟁사 인용률", "Competitive citation rates by report")}</h2>${help("ai-competition")}${citations}</section>` : ""}
</main></body></html>\n`;
}

export function renderComparison({ before, after, site, searchPerformance: search, ai, notCompared = [] }) {
  const title = t("검색 가시성 전후 비교", "Search Visibility comparison");
  const beforeLabel = t("변경 전", "Before");
  const afterLabel = t("변경 후", "After");
  const format = new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 4 });
  const row = (label, metric, percentage = false, bars = false) => {
    const cell = (value, delta = false) => {
      if (value === null) return "—";
      const sign = delta && value > 0 ? "+" : "";
      const suffix = percentage ? (delta ? t("%p", " pp") : "%") : "";
      return sign + format.format(percentage ? value * 100 : value) + suffix;
    };
    return `<tr><th scope="row">${html(label)}</th><td>${cell(metric.before)}${bars ? renderPercentBar(metric.before) : ""}</td><td>${cell(metric.after)}${bars ? renderPercentBar(metric.after) : ""}</td><td>${cell(metric.delta, true)}</td></tr>`;
  };
  const table = (caption, rows) => `<table><caption>${html(caption)}</caption><thead><tr><th scope="col">${t("지표", "Metric")}</th><th scope="col">${beforeLabel}</th><th scope="col">${afterLabel}</th><th scope="col">${t("증감", "Change")}</th></tr></thead><tbody>${rows}</tbody></table>`;
  const coverage = (label, key) => row(label, change(site.before[key], site.after[key], false));
  const source = (label, input) => `<li>${label} · ${html(input.generatedAt)} ${html(input.brand)} ${input.sample ? t("(합성 예시)", "(synthetic sample)") : ""}</li>`;
  const verdict = result => `<p><strong>${html(statusLabel(result.status))}</strong></p>${result.reasons?.length ? `<ul>${result.reasons.map(reason => `<li>${html(describeReason(reason))}</li>`).join("")}</ul>` : ""}`;
  const scopeTable = result => {
    const fields = [...SEARCH_FIELDS.filter(field => field !== "dimension"), "period", "recordedAt"];
    return `<table><caption>${t("조회 조건", "Query conditions")}</caption><thead><tr><th scope="col">${t("조건", "Condition")}</th><th scope="col">${beforeLabel}</th><th scope="col">${afterLabel}</th></tr></thead><tbody>${
      fields.map(field => `<tr><th scope="row">${html(fieldLabel(field))}</th><td>${html(valueText(field, result.scope.before?.[field] ?? null))}</td><td>${html(valueText(field, result.scope.after?.[field] ?? null))}</td></tr>`).join("")}</tbody></table>`;
  };
  const answered = value => (value === null || value === undefined ? "—" : value ? t("있음", "Yes") : t("없음", "No"));
  const engineSection = engine => {
    const paired = engine.paired;
    const counts = [
      [t("공통 관측 쌍", "Common pairs"), paired.pairs],
      [t("변경 전에만", "Only before"), paired.onlyBefore],
      [t("변경 후에만", "Only after"), paired.onlyAfter],
      [t("조건 미확인 (전 / 후)", "Unverified conditions (before / after)"), `${paired.unverified.before} / ${paired.unverified.after}`],
      [t("모델이 다른 쌍", "Pairs with different models"), paired.modelDiffers],
      [t("수집 실패·답변 없음 (전 / 후)", "Failed or unanswered (before / after)"), `${paired.failures.before} / ${paired.failures.after}`],
    ];
    return `<section><h3>${html(engine.engine)}</h3>${verdict(engine)}
      <ul>${counts.map(([label, value]) => `<li>${label}: ${html(value)}</li>`).join("")}</ul>
      ${table(`${engine.engine} · ${t("전체 표본", "Full sample")}`,
        row(t("관측 답변", "Observed answers"), engine.sampleSize) +
        row(t("브랜드 언급률", "Brand mention rate"), engine.mentionRate, true) +
        row(t("소유 출처 인용률", "Owned-source citation rate"), engine.citationRate, true))}
      ${table(`${engine.engine} · ${t(`공통 관측 쌍 ${paired.pairs}개`, `${paired.pairs} common pairs`)}`,
        row(t("브랜드 언급률", "Brand mention rate"), paired.mentionRate, true) +
        row(t("소유 출처 인용률", "Owned-source citation rate"), paired.citationRate, true))}
      ${paired.observations.length ? `<details><summary>${t("짝지은 답변 근거", "Paired answer evidence")}</summary><ul>${paired.observations.map(pair =>
        `<li><strong>${html(pair.query)}</strong> · ${html(pair.mode)} · ${html(pair.locale)} · ${html(pair.region)} · #${html(pair.run)}${pair.model ? ` · ${html(pair.model)}` : ""}<br>
        ${[["before", beforeLabel], ["after", afterLabel]].map(([side, label]) => `${label} <time>${html(pair[side].observedAt)}</time> · ${t("언급", "Mention")} ${answered(pair[side].mentioned)} · ${t("인용", "Citation")} ${answered(pair[side].cited)}`).join("<br>")}</li>`).join("")}</ul></details>` : ""}</section>`;
  };
  const excludedSection = notCompared.length ? `<section><h2>${t("비교하지 않은 자료", "Inputs not compared")}</h2>
    <ul>${notCompared.map(entry => `<li>${html(describeNotCompared(entry))}</li>`).join("")}</ul></section>` : "";
  const competition = ai.competition;
  const competitionSection = competition ? `<section><h2>${t("경쟁사 Share of Voice (SoV)", "Competitive Share of Voice (SoV)")}</h2>
    ${help("ai-competition")}
    <p>${t("SoV 증감은 양쪽의 브랜드·설정·언급 집계 규칙이 같고 모든 답변이 같은 조건으로 짝지어질 때 표시합니다.", "SoV changes require the same brands, tracking settings and mention counting rules on both sides, with every answer paired under matching conditions.")}</p>
    ${competition.reasons?.length ? `<ul>${competition.reasons.map(reason => `<li>${html(describeReason(reason))}</li>`).join("")}</ul>` : ""}
    ${competition.brands.map(brand => table(brand.brand,
      row(t("관측 답변", "Observed answers"), brand.sampleSize) +
      row(t("언급률", "Mention rate"), brand.mentionRate, true) +
      row(t("인용률", "Citation rate"), brand.citationRate, true, true) +
      row("SoV", brand.shareOfVoice, true))).join("")}
    <h3>${t("인용 격차", "Citation Gap")}</h3>
    <h4>${beforeLabel}</h4>${renderCitationGaps(competition.before)}
    <h4>${afterLabel}</h4>${renderCitationGaps(competition.after)}</section>` : "";
  return `${REPORT_PREAMBLE}
<html lang="${currentLocale()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title}</title><style>${comparisonStyles}</style></head><body><main><h1>${title}</h1><ul>${source(beforeLabel, before)}${source(afterLabel, after)}</ul>
${help("report-comparison")}
<p>${t("—는 측정값 또는 비교값이 없음을 뜻합니다. 비율 증감은 퍼센트포인트입니다.", "A dash marks an unavailable value or change. Rate changes use percentage points.")}</p>
${excludedSection}<section><h2>${t("사이트 진단", "Site audit")}</h2>
<p>${t("동일한 페이지를 같은 색인 목표와 점검 규칙으로, 오류·잘림 없이 robots.txt까지 읽었을 때 증감을 표시합니다.", "Changes require the same pages, indexing intent and audit rules, with complete audits and readable robots.txt.")}</p>
${site.reasons?.length ? `<ul>${site.reasons.map(reason => `<li>${html(describeReason(reason))}</li>`).join("")}</ul>` : ""}
${site.score ? scoreTrend([site.score.before, site.score.after], [site.score]) : ""}
${site.score ? help("ci-score") : ""}
${table(t("발견 항목", "Findings"), row("FAIL", site.fail) + row("WARN", site.warn) +
    (site.score ? row(t("CI 규칙 점수", "CI rule score"), site.score) : "") +
    coverage(t("페이지 대상", "Page targets"), "pages") +
    coverage(t("페이지 점검 오류", "Page audit errors"), "auditErrors") +
    coverage(t("사이트맵 탐색 오류", "Sitemap discovery errors"), "discoveryErrors"))}</section>
<section><h2>Search Console</h2>
${help("search-performance")}
<p>${t("차원", "Dimensions")} · ${html(search.dimensions.before ?? "—")} → ${html(search.dimensions.after ?? "—")}</p>
<p>${t("같은 속성·보고서 종류·차원·검색 유형·집계 단위·시간대·필터이고 길이가 같은 완료된 기간일 때 증감을 계산합니다.", "Changes require the same property, report type, dimension, search type, aggregation, time zone and filters over completed periods of equal length.")}</p>
${verdict(search)}
${scopeTable(search)}
${table(t("검색 실적", "Search performance"), row(t("노출수", "Impressions"), search.impressions) + row(t("클릭수", "Clicks"), search.clicks) + row("CTR", search.ctr, true))}</section>
<section><h2>${t("엔진별 AI 답변 관측", "AI answer observations by engine")}</h2>
${help("ai-observations")}
<p>${t("질문 원문·엔진·모드·로캘·접속 지역·반복 회차가 같은 답변끼리 짝지어 증감을 계산합니다. 전체 표본의 비율은 항상 표시하며, 두 표본이 모두 짝지어질 때만 전체 증감을 표시합니다.",
  "Changes use answer pairs with the same question, engine, mode, locale, access region and run. Full-sample rates are always shown; a full-sample change appears only when every answer is paired.")}</p>
${ai.byEngine.length ? ai.byEngine.map(engineSection).join("\n")
    : `<p>${t("관측 답변 없음", "No observed answers")}</p>`}</section>${competitionSection}</main></body></html>\n`;
}

// 설정 객체와 자료 읽기 함수로 report.json을 만든다. CLI·MCP·웹·확장이 같은 설정 규칙을 쓴다.
// 브라우저에서도 읽으므로 Node 전용 API를 쓰지 않는다.
import { priorities } from "./action-plan.mjs";
import { currentLocale, t, validateLocale, withLocale } from "./locale.mjs";
import { analyzeObservations } from "./observations.mjs";
import { parseSearchPerformance } from "./search-performance.mjs";
import { parseScope } from "./scope.mjs";
import { parseBingAiPerformance, parseGoogleAiPerformance } from "./ai-performance.mjs";
import { parseNaverAdvisor } from "./naver-advisor.mjs";
import { analyzeUrlInspections, parseUrlInspections } from "./url-inspection.mjs";
import { parseAiReferrals } from "./ai-referrals.mjs";
import { evaluateSiteCiGate, scoreCiSite, validateCiRules, validateMinScore } from "./ci-gate.mjs";
import { probeReportSection } from "./probe-evidence.mjs";

export const CONFIG_KEYS = ["brand", "aliases", "domains", "ownedUrlPrefixes", "competitors", "targets", "sitemap", "limit", "expectIndexable", "intentionallyExcluded", "observations", "searchConsole", "aiReferrals", "googleAiPerformance", "bingAiPerformance", "naverSearchAdvisor", "urlInspection", "sample", "locale", "failOn", "minScore", "probeFacts", "botLogs", "geoAssets"];

// 사이트 지적의 판정 규칙이 바뀌면 올린다. 버전이 다른 보고서의 지적 건수는 비교하지 않는다.
export const RULESET = 5;
const isEntry = (value) => typeof value === "string" && Boolean(value.trim());

// 페이지 점검 설정의 형식. 페이지를 점검하지 않는 화면에서도 CLI·MCP와 같은 설정을 받고 같은 설정을 거절한다.
export function checkSiteSettings({ targets = [], limit = 25, expectIndexable = false, intentionallyExcluded = [] }) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error(t("limit은 1~100 사이 정수여야 합니다.", "limit must be an integer from 1 to 100."));
  if (!Array.isArray(targets)) throw new Error(t("targets는 URL 또는 로컬 HTML 경로의 배열이어야 합니다.", "targets must be an array of URLs or local HTML paths."));
  if (typeof expectIndexable !== "boolean") throw new Error(t("expectIndexable은 true 또는 false여야 합니다.", "expectIndexable must be true or false."));
  if (!Array.isArray(intentionallyExcluded) || !intentionallyExcluded.every(isEntry)) {
    throw new Error(t("intentionallyExcluded는 URL 또는 로컬 HTML 경로의 배열이어야 합니다.", "intentionallyExcluded must be an array of URLs or local HTML paths."));
  }
}

// 설정에서 파일을 가리키는 값. 자료를 직접 올려 받는 화면과 도구가 필요한 파일을 알 수 있게 한다.
export function configFileReferences(config) {
  const references = [];
  for (const key of ["observations", "aiReferrals", "bingAiPerformance", "naverSearchAdvisor"]) {
    if (typeof config?.[key] === "string") references.push(config[key]);
  }
  for (const key of ["searchConsole", "googleAiPerformance"]) {
    const value = config?.[key];
    const file = typeof value === "string" ? value : value?.file;
    if (typeof file === "string") references.push(file);
  }
  for (const file of [config?.urlInspection ?? []].flat()) {
    if (typeof file === "string") references.push(file);
  }
  return references;
}

/**
 * readText(ref)·readJson(ref): 설정에 적힌 파일 값의 내용을 돌려준다.
 * audit(config, locale): 페이지를 점검해 site 객체를 돌려준다. 점검할 수 없는 환경에서는 생략한다.
 */
export async function buildReport(config, { lang, ...sources }) {
  return withLocale(lang ?? "ko", () => {
    if (config && Object.hasOwn(config, "locale")) validateLocale(config.locale);
    const locale = lang ?? config?.locale ?? "ko";
    return withLocale(locale, () => collect(config, locale, sources));
  });
}

// 페이지를 점검하지 않는 환경의 site 객체.
function unauditedSite(config) {
  checkSiteSettings(config);
  if ((config.targets ?? []).some((target) => !isEntry(target))) throw new Error(t("targets 항목에 빈 값이 있습니다.", "targets contains an empty entry."));
  if (config.sitemap !== undefined && !(isEntry(config.sitemap) && /^https?:\/\//i.test(config.sitemap))) {
    throw new Error(t("HTTP(S) 절대 URL을 입력하세요.", "Enter an absolute HTTP(S) URL."));
  }
  const requested = Boolean(config.targets?.length || config.sitemap);
  return {
    ruleset: RULESET, pages: [], limit: config.limit ?? 25, truncated: false, sitemapsRead: 0, discoveryErrors: [],
    warnings: requested ? [t("이 화면에서는 targets·sitemap의 페이지를 점검하지 않았습니다. 페이지 점검과 URL 검사의 현재 선언 대조는 CLI 또는 MCP에서 실행하세요.",
      "Pages in targets and sitemap were not audited here. Run page audits and the comparison with current URL declarations in the CLI or MCP.")] : [],
  };
}

async function collect(config, locale, { readText, readJson, audit, referrals, failOn, minScore }) {
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error(t("설정은 JSON 객체여야 합니다.", "Config must be a JSON object."));
  const keys = new Set(CONFIG_KEYS);
  for (const key of Object.keys(config)) {
    if (!keys.has(key)) throw new Error((currentLocale() === "en" ? `Unknown config setting: ${key}` : `알 수 없는 설정: ${key}`));
  }
  if (config.sample !== undefined && typeof config.sample !== "boolean") throw new Error(t("sample은 true 또는 false여야 합니다.", "sample must be true or false."));
  const configRules = config.failOn === undefined ? undefined : validateCiRules(config.failOn);
  const rules = failOn === undefined ? configRules : validateCiRules(failOn);
  const configScore = config.minScore === undefined ? undefined : validateMinScore(config.minScore);
  const threshold = minScore === undefined ? configScore : validateMinScore(minScore);
  const observations = typeof config.observations === "string" ? await readJson(config.observations) : config.observations;
  const ai = analyzeObservations({
    brand: config.brand, aliases: config.aliases, domains: config.domains,
    ownedUrlPrefixes: config.ownedUrlPrefixes, competitors: config.competitors, observations, probeFacts: config.probeFacts,
  });
  // CSV 입력은 경로 문자열 또는 { file, ...조회 조건 } 객체로 받는다.
  async function csvInput(value, message) {
    const { file, ...settings } = typeof value === "string" ? { file: value } : value && typeof value === "object" && !Array.isArray(value) ? value : {};
    if (typeof file !== "string" || !file.trim()) throw new Error(message);
    return { text: await readText(file), settings };
  }
  async function jsonInput(value, name) {
    if (typeof value !== "string" || !value.trim()) throw new Error(t(`${name}에는 JSON 파일 경로가 필요합니다.`, `${name} must be a JSON file path.`));
    return readJson(value);
  }
  let searchPerformance = null;
  if (config.searchConsole !== undefined) {
    const { text, settings } = await csvInput(config.searchConsole, t("searchConsole에는 CSV 파일 경로가 필요합니다.", "searchConsole must be a CSV file path."));
    searchPerformance = parseSearchPerformance(text);
    if (Object.keys(settings).length) searchPerformance.scope = parseScope(settings, "searchConsole");
  }
  let google = null;
  if (config.googleAiPerformance !== undefined) {
    const { text, settings } = await csvInput(config.googleAiPerformance, t("googleAiPerformance에는 CSV 파일 경로가 필요합니다.", "googleAiPerformance must be a CSV file path."));
    google = parseGoogleAiPerformance(text, settings);
  }
  const bing = config.bingAiPerformance === undefined ? null
    : parseBingAiPerformance(await jsonInput(config.bingAiPerformance, "bingAiPerformance"));
  const aiPerformance = google || bing ? { google, bing } : null;
  const naver = config.naverSearchAdvisor === undefined ? null
    : parseNaverAdvisor(await jsonInput(config.naverSearchAdvisor, "naverSearchAdvisor"));
  let inspections = null;
  if (config.urlInspection !== undefined) {
    const files = [config.urlInspection].flat();
    if (!files.length) throw new Error(t("urlInspection에는 JSON 파일 경로가 필요합니다.", "urlInspection must be a JSON file path."));
    inspections = [];
    for (const file of files) inspections.push(...parseUrlInspections(await jsonInput(file, "urlInspection"), file));
  }
  // referrals: 명령행처럼 설정 밖에서 지정한 AI 유입 자료의 파일 값. 설정의 aiReferrals보다 우선한다.
  const referralFile = referrals ?? config.aiReferrals;
  let aiReferrals = null;
  if (referralFile !== undefined) {
    if (typeof referralFile !== "string" || !referralFile.trim()) {
      throw new Error(t("AI 유입 자료의 파일 경로를 지정하세요.", "Specify a file path for AI referrals."));
    }
    aiReferrals = parseAiReferrals(await readText(referralFile));
  }
  const site = audit ? await audit(config, locale) : unauditedSite(config);
  if (site.pages.length || threshold !== undefined) site.score = scoreCiSite(site);
  const requested = audit && config.sitemap;
  const { botLogs, geoAssets } = config;
  if (botLogs !== undefined && (botLogs?.kind !== "crawler-logs" || botLogs.schemaVersion !== 1 ||
      !botLogs.records || !Array.isArray(botLogs.byCrawler) || !Array.isArray(botLogs.topPaths))) {
    throw new Error(t("유효한 크롤러 로그 결과가 필요합니다.", "Provide a valid crawler log analysis."));
  }
  if (geoAssets !== undefined && (!Array.isArray(geoAssets?.assets) || !Array.isArray(geoAssets.warnings))) {
    throw new Error(t("유효한 생성 초안 결과가 필요합니다.", "Provide a valid generated drafts result."));
  }
  if (!site.pages.length && !site.crawl && !requested && !ai.sampleSize && !ai.failures && !searchPerformance && !aiReferrals &&
      !aiPerformance && !naver && !inspections?.length && !botLogs && !geoAssets) {
    if (!audit && (config.targets?.length || config.sitemap)) {
      throw new Error(t("targets·sitemap의 페이지는 이 화면에서 점검할 수 없습니다. 자료 파일을 추가하거나 CLI 또는 MCP에서 실행하세요.",
        "Pages in targets and sitemap cannot be audited here. Add a data file, or run this config in the CLI or MCP."));
    }
    throw new Error(t("targets, sitemap, observations, searchConsole, aiReferrals, googleAiPerformance, bingAiPerformance, naverSearchAdvisor 또는 urlInspection 중 점검할 자료를 지정하세요.",
      "Specify at least one input: targets, sitemap, observations, searchConsole, aiReferrals, googleAiPerformance, bingAiPerformance, naverSearchAdvisor or urlInspection."));
  }
  const probe = probeReportSection(ai);
  return {
    site:site.pages.length ? {...site,priorities:priorities(site.pages)}:site,
    schemaVersion: 1, locale, generatedAt: new Date().toISOString(), brand: config.brand || "", sample: config.sample === true, searchPerformance, ai,
    ...((rules || threshold !== undefined) && { ciGate: evaluateSiteCiGate(rules ?? [], site, threshold) }),
    ...(aiReferrals && { aiReferrals }), ...(aiPerformance && { aiPerformance }), ...(naver && { naverSearchAdvisor: naver }),
    ...(inspections && { urlInspection: analyzeUrlInspections(inspections, site.pages) }),
    ...(botLogs && { botLogs }), ...(geoAssets && { geoAssets }),
    ...(probe && { probe }),
  };
}

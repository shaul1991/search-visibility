// 운영자가 저장한 Google URL Inspection API 응답을 이번에 점검한 페이지와 대조한다.
// API 응답은 Google 색인에 있는 버전의 정보이며 실시간 테스트 결과가 아니다.
import { t } from "./locale.mjs";
import { requireObject, rejectUnknownKeys, optionalText } from "./scope.mjs";
import { comparableUrl, webUrlOrNull } from "./link-header.mjs";

const TIMESTAMP = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const STATUS_FIELDS = ["verdict", "coverageState", "robotsTxtState", "indexingState", "pageFetchState", "lastCrawlTime", "userCanonical", "googleCanonical", "crawledAs"];

function timestamp(value, field) {
  if (value === undefined || value === null) return null;
  const text = typeof value === "string" ? value.trim() : "";
  const day = TIMESTAMP.exec(text)?.[1];
  const midnight = Date.parse(`${day}T00:00:00Z`);
  if (!day || !Number.isFinite(Date.parse(text)) || !Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== day) {
    throw new Error(t(`${field}에는 시간대가 있는 ISO 일시를 입력하세요.`, `${field} must be an ISO timestamp with a time zone.`));
  }
  return text;
}

// 경로와 쿼리까지 같은 URL만 같은 페이지로 본다. 프래그먼트는 제외한다.
export function pageKey(value) {
  const href = typeof value === "string" ? webUrlOrNull(value) : null;
  return href ? comparableUrl(href) : null;
}

export function parseUrlInspections(input, label = "urlInspection") {
  return [input].flat().map((record, index) => {
    const field = `${label}[${index}]`;
    requireObject(record, field);
    rejectUnknownKeys(record, ["inspectionUrl", "inspectedAt", "deployedAt", "response"], field);
    if (!pageKey(record.inspectionUrl)) {
      throw new Error(t(`${field}.inspectionUrl에는 인증정보 없는 HTTP(S) 절대 URL을 입력하세요.`, `${field}.inspectionUrl must be an absolute HTTP(S) URL without credentials.`));
    }
    const response = requireObject(record.response, `${field}.response`);
    const result = requireObject(response.inspectionResult, `${field}.response.inspectionResult`);
    const status = result.indexStatusResult === undefined ? {} : requireObject(result.indexStatusResult, `${field}.response.inspectionResult.indexStatusResult`);
    const values = Object.fromEntries(STATUS_FIELDS.map((key) => [key, optionalText(status[key], `${field}.indexStatusResult.${key}`)]));
    values.lastCrawlTime = timestamp(status.lastCrawlTime, `${field}.indexStatusResult.lastCrawlTime`);
    return {
      inspectionUrl: record.inspectionUrl.trim(),
      inspectedAt: timestamp(record.inspectedAt, `${field}.inspectedAt`),
      deployedAt: timestamp(record.deployedAt, `${field}.deployedAt`),
      index: values,
    };
  });
}

function currentPage(key, pages) {
  const final = pages.find((page) => pageKey(page.finalUrl) === key);
  const page = final ?? pages.find((candidate) => pageKey(candidate.target) === key);
  if (!page) return { observed: false, reason: "not-audited", html: [], header: [] };
  if (page.error) return { observed: false, reason: "fetch-error", error: page.error, html: [], header: [] };
  const base = { observed: true, target: page.target, finalUrl: page.finalUrl, status: page.status, checkedAt: page.checkedAt };
  // 리다이렉트 대상의 선언은 다른 URL의 결과이므로 섞지 않는다.
  if (!final) return { ...base, reason: "redirect", html: [], header: [] };
  const declared = (entries) => (entries ?? []).map(({ href, url }) => ({ href, url: url ? pageKey(url) : null }));
  // 의도적으로 제외한 페이지의 noindex는 확인 대상이 아니다.
  const noindex = page.indexing?.intent === "exclude" ? [] : (page.indexing?.blocks ?? []).filter(({ scope }) => scope === "robots" || scope === "googlebot");
  return {
    ...base, reason: page.status === 200 ? null : "http-status", noindex: noindex.map(({ scope, directive }) => `${scope}: ${directive}`),
    html: declared(page.canonical?.html), header: declared(page.canonical?.header),
    ...(page.canonical?.omitted && { omitted: page.canonical.omitted }),
  };
}

const held = (reason) => ({ state: "held", reason });

// canonical이 일치해도 색인 판정·가져오기 상태·현재 제외 지시에 문제가 있으면 따로 알린다.
function indexFlags({ verdict, indexingState, pageFetchState, robotsTxtState }, current) {
  return [
    ["verdict", verdict, ["FAIL", "NEUTRAL", "PARTIAL"].includes(verdict)],
    ["indexingState", indexingState, Boolean(indexingState?.startsWith("BLOCKED_"))],
    ["pageFetchState", pageFetchState, Boolean(pageFetchState) && !["SUCCESSFUL", "PAGE_FETCH_STATE_UNSPECIFIED"].includes(pageFetchState)],
    ["robotsTxtState", robotsTxtState, robotsTxtState === "DISALLOWED"],
    ["currentNoindex", current.noindex?.join(", "), Boolean(current.noindex?.length)],
  ].filter(([, , flagged]) => flagged).map(([field, value]) => ({ field, value }));
}

function compare(record, current) {
  const { lastCrawlTime, userCanonical, googleCanonical } = record.index;
  const google = pageKey(googleCanonical);
  const user = pageKey(userCanonical);
  const usable = current.observed && !current.reason;
  const entries = usable ? [...current.html, ...current.header] : [];
  const declared = [...new Set(entries.map(({ url }) => url).filter(Boolean))];
  // 해석할 수 없거나 생략한 선언을 버리면 충돌이 일치로 보일 수 있다.
  const broken = entries.some(({ url }) => !url) || Boolean(current.omitted);
  const unavailable = !usable ? current.reason ?? "not-audited" : declared.length ? null : broken ? "invalid-declaration" : "no-current-canonical";
  const conflicting = declared.length > 1 || (declared.length === 1 && broken);

  const recrawl = !record.deployedAt ? held("no-deployed-at") : !lastCrawlTime ? held("no-last-crawl")
    : { state: Date.parse(lastCrawlTime) < Date.parse(record.deployedAt) ? "pending" : "recrawled" };
  const currentVsGoogle = unavailable ? held(unavailable) : conflicting ? { state: "conflict" }
    : !google ? held("no-google-canonical") : { state: declared[0] === google ? "match" : "mismatch" };
  const userVsGoogle = !user ? held("no-user-canonical") : !google ? held("no-google-canonical") : { state: user === google ? "match" : "mismatch" };
  const currentVsUser = unavailable ? held(unavailable) : conflicting ? { state: "conflict" }
    : !user ? held("no-user-canonical") : { state: declared[0] === user ? "match" : "mismatch" };

  let status = "held";
  if (recrawl.state === "pending") status = "recrawl-needed";
  else if (currentVsGoogle.state === "conflict") status = "declaration-conflict";
  else if (recrawl.state === "recrawled" && currentVsGoogle.state === "mismatch") status = "review-mismatch";
  else if (recrawl.state === "recrawled" && currentVsGoogle.state === "match") status = "consistent";
  const flags = indexFlags(record.index, current);
  if (flags.length && (status === "consistent" || status === "held")) status = "index-review";
  return { status, indexFlags: flags, comparisons: { recrawl, currentVsGoogle, userVsGoogle, currentVsUser } };
}

export function analyzeUrlInspections(records, pages) {
  return records.map((record) => {
    const current = currentPage(pageKey(record.inspectionUrl), pages);
    return { ...record, current, ...compare(record, current) };
  });
}

export function inspectionStatusText(status) {
  return {
    "recrawl-needed": t("배포 후 재수집 확인 필요", "Check for a recrawl after deployment"),
    "review-mismatch": t("불일치 검토 — 배포 후 수집됐지만 현재 선언과 Google 선택이 다름", "Review mismatch: recrawled after deployment, but the current declaration differs from Google's selection"),
    "declaration-conflict": t("현재 canonical 선언 충돌 — HTML과 HTTP 헤더 확인", "Current canonical declarations conflict: check the HTML and HTTP header"),
    consistent: t("배포 후 수집 확인 · 현재 선언과 Google 선택 canonical 일치", "Recrawled after deployment; the current canonical matches Google's selection"),
    "index-review": t("색인 판정·가져오기 상태 확인 필요", "Check the index verdict and fetch state"),
    held: t("비교 보류", "Comparison on hold"),
  }[status];
}

export function comparisonText({ state, reason }) {
  if (state === "held") {
    return `${t("보류", "On hold")} — ${{
      "no-deployed-at": t("배포 시각 없음", "no deployment time"),
      "no-last-crawl": t("마지막 크롤링 시각 없음", "no last crawl time"),
      "no-google-canonical": t("Google 선택 canonical 없음", "no Google-selected canonical"),
      "no-user-canonical": t("수집 당시 사용자 선언 canonical 없음", "no user-declared canonical at crawl time"),
      "no-current-canonical": t("현재 canonical 선언 없음", "no current canonical declaration"),
      "invalid-declaration": t("현재 canonical 선언을 해석할 수 없음", "the current canonical declaration cannot be used"),
      "not-audited": t("이 URL을 이번에 점검하지 않음", "this URL was not audited in this run"),
      "fetch-error": t("현재 페이지 수집 실패", "the current page could not be fetched"),
      redirect: t("현재 URL이 다른 URL로 리다이렉트됨", "the URL now redirects elsewhere"),
      "http-status": t("현재 응답이 200이 아님", "the current response is not 200"),
    }[reason]}`;
  }
  return {
    pending: t("마지막 크롤링이 배포 전", "Last crawl predates the deployment"),
    recrawled: t("마지막 크롤링이 배포 이후", "Last crawl is after the deployment"),
    match: t("일치", "Match"),
    mismatch: t("다름", "Different"),
    conflict: t("현재 선언 충돌", "Current declarations conflict"),
  }[state];
}

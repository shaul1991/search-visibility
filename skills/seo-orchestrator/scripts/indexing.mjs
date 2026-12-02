import { t } from "./locale.mjs";
import { indexingRules, indexingStatus, isExclusion, normalizeIntent } from "./index-status.mjs";

export { indexingRules };

// intent: "index" | "exclude" | "unspecified". 기존 boolean(expectIndexable)도 받는다.
// status: 같은 rules의 indexingStatus() 결과. 제외 의도 지적은 상단 상태와 같은 판정을 따른다.
export function reportIndexing(rules, add, intent, status = indexingStatus({ rules, intent })) {
  const goal = normalizeIntent(intent);
  let genericNoindex = false;
  for (const { scope, value, source } of rules) {
    const excluded = isExclusion(value);
    if (excluded && scope === "robots") genericNoindex = true;
    const level = !excluded || goal === "exclude" ? "INFO" : goal === "index" ? "FAIL" : "WARN";
    const note = !excluded ? ""
      : goal === "exclude" ? t(" — 의도한 색인 제외", " — intended exclusion")
        : t(" — 색인 제외 지시", " — indexing excluded by directive");
    add(level, scope === "robots" ? t("공통", "General") : scope, source === "meta" ? "robots meta" : source, `${scope}: ${value}${note}`, "google-search");
  }
  if (goal === "exclude" && status.verdict !== "intended-exclusion") {
    // 확인할 수 없는 상태는 noindex가 없다고 단정하지 않는다.
    const unverified = status.verdict === "unverified";
    add(unverified ? "INFO" : "WARN", t("공통", "General"), t("색인 제외 의도", "Exclusion intent"),
      unverified ? unverifiedExclusion(status)
        : t("검색 제외를 의도했지만 모든 로봇에 적용되는 noindex가 없습니다.", "Exclusion is intended, but no noindex applies to all robots."), "google-search");
  }
  return genericNoindex;
}

function unverifiedExclusion({ httpStatus }) {
  const httpError = httpStatus !== null && (httpStatus < 200 || httpStatus >= 300);
  return httpError
    ? t(`검색 제외를 의도했지만 페이지가 HTTP ${httpStatus}를 반환해 noindex 적용 여부를 확인하지 못했습니다.`,
      `Exclusion is intended, but the page returned HTTP ${httpStatus}, so whether a noindex applies is unverified.`)
    : t("검색 제외를 의도했습니다. HTML에서 noindex를 찾지 못했고 HTTP 응답 헤더를 관측하지 않아 적용 여부를 확인하지 못했습니다.",
      "Exclusion is intended. The HTML has no noindex and HTTP response headers were not observed, so whether a noindex applies is unverified.");
}

import { t } from "./locale.mjs";
import { indexingRules, isExclusion, normalizeIntent } from "./index-status.mjs";

export { indexingRules };

// intent: "index" | "exclude" | "unspecified". 기존 boolean(expectIndexable)도 받는다.
export function reportIndexing(rules, add, intent) {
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
  if (goal === "exclude" && !genericNoindex) {
    add("WARN", t("공통", "General"), t("색인 제외 의도", "Exclusion intent"),
      t("검색 제외를 의도했지만 모든 로봇에 적용되는 noindex가 없습니다.", "Exclusion is intended, but no noindex applies to all robots."), "google-search");
  }
  return genericNoindex;
}

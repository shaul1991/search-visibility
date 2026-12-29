// 실적 자료의 조회 조건(속성·기간·필터·출처)을 한 가지 방식으로 읽고, 표시하고, 비교한다.
import { t } from "./locale.mjs";

const TEXT_FIELDS = ["property", "reportType", "searchType", "aggregation", "timeZone", "recordedAt"];
export const SCOPE_KEYS = [...TEXT_FIELDS, "filters", "period"];

export function requireObject(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(t(`${field}에는 객체를 입력하세요.`, `${field} must be an object.`));
  return value;
}

export function rejectUnknownKeys(value, keys, field) {
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) throw new Error(t(`알 수 없는 설정: ${field}.${key}`, `Unknown setting: ${field}.${key}`));
  }
}

export function optionalText(value, field) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !value.trim()) throw new Error(t(`${field}에는 문자열을 입력하세요.`, `${field} must be a nonempty string.`));
  return value.trim();
}

export function calendarDate(value, field) {
  const text = typeof value === "string" ? value.trim() : "";
  const time = Date.parse(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== text) {
    throw new Error(t(`${field}에는 실제 날짜(YYYY-MM-DD)를 입력하세요.`, `${field} must be a real date (YYYY-MM-DD).`));
  }
  return text;
}

export function parsePeriod(value, field) {
  if (value === undefined || value === null) return null;
  requireObject(value, field);
  rejectUnknownKeys(value, ["start", "end", "complete"], field);
  const start = calendarDate(value.start, `${field}.start`);
  const end = calendarDate(value.end, `${field}.end`);
  if (end < start) throw new Error(t(`${field}.end가 start보다 앞섭니다.`, `${field}.end is before start.`));
  if (value.complete !== undefined && typeof value.complete !== "boolean") throw new Error(t(`${field}.complete는 true 또는 false여야 합니다.`, `${field}.complete must be true or false.`));
  // 시작일과 종료일을 모두 포함한 일수.
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
  return { start, end, days, complete: value.complete ?? null };
}

// filters: {}는 "필터 없음(전체)", 생략은 "필터 정보 미기록"이다.
export function parseFilters(value, field) {
  if (value === undefined || value === null) return null;
  requireObject(value, field);
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
    const text = optionalText(entry, `${field}.${key}`);
    if (text === null) throw new Error(t(`${field}.${key}에는 문자열을 입력하세요.`, `${field}.${key} must be a nonempty string.`));
    return [key.trim().toLowerCase(), text];
    // 국가·기기의 "전체"만 필터 없음으로 본다. 검색어·페이지 필터의 "all"은 실제 값이다.
  }).filter(([key, text]) => !(["country", "device"].includes(key) && ["all", "전체"].includes(text.toLowerCase())))
    .sort(([a], [b]) => a.localeCompare(b)));
}

export function parseScope(value, field) {
  requireObject(value, field);
  rejectUnknownKeys(value, SCOPE_KEYS, field);
  return {
    ...Object.fromEntries(TEXT_FIELDS.map((key) => [key, optionalText(value[key], `${field}.${key}`)])),
    filters: parseFilters(value.filters, `${field}.filters`),
    period: parsePeriod(value.period, `${field}.period`),
  };
}

// 국가 코드처럼 대소문자만 다른 값은 같게 본다. URL·검색어 필터는 원문을 비교한다.
export function comparableValue(field, value) {
  if (field === "filters") {
    return JSON.stringify(Object.entries(value).map(([key, text]) => [key, ["country", "device"].includes(key) ? text.toLowerCase() : text]).sort(([a], [b]) => a.localeCompare(b)));
  }
  return field === "property" ? String(value) : String(value).toLowerCase();
}

export function comparisonStatus(reasons) {
  if (reasons.some((reason) => !reason.code.startsWith("missing"))) return "different";
  return reasons.length ? "unverified" : "comparable";
}

// fields는 양쪽에서 확인돼야 하는 조건이다. period는 같은 길이의 완료된 기간이어야 한다.
export function compareScopes(before, after, fields) {
  const reasons = [];
  for (const field of fields) {
    const a = before?.[field] ?? null;
    const b = after?.[field] ?? null;
    if (a === null || b === null) reasons.push({ code: "missing", field, before: a, after: b });
    else if (comparableValue(field, a) !== comparableValue(field, b)) reasons.push({ code: "different", field, before: a, after: b });
  }
  const a = before?.period ?? null;
  const b = after?.period ?? null;
  if (!a || !b) reasons.push({ code: "missing", field: "period", before: a, after: b });
  else {
    if (a.days !== b.days) reasons.push({ code: "period-length", field: "period", before: a.days, after: b.days });
    // 같은 기간이나 겹치는 기간은 전후 비교가 아니다.
    if (a.start === b.start && a.end === b.end) reasons.push({ code: "same-period", field: "period" });
    else if (a.start <= b.end && b.start <= a.end) reasons.push({ code: "period-overlap", field: "period" });
    for (const [side, period] of [["before", a], ["after", b]]) {
      if (period.complete === false) reasons.push({ code: "period-incomplete", field: "period.complete", side });
      else if (period.complete !== true) reasons.push({ code: "missing", field: "period.complete", side });
    }
  }
  return { status: comparisonStatus(reasons), reasons };
}

// 날짜 차원 표에서 선언한 조회 기간을 벗어난 행의 수. YYYY-MM-DD 라벨만 확인한다.
export function rowsOutsidePeriod(performance) {
  const period = performance?.scope?.period;
  if (!period || performance.dimension !== "date" || !Array.isArray(performance.rows)) return 0;
  return performance.rows.filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row?.label) && (row.label < period.start || row.label > period.end)).length;
}

export function fieldLabel(field) {
  return {
    property: t("속성", "Property"), reportType: t("보고서 종류", "Report type"), dimension: t("차원", "Dimension"),
    searchType: t("검색 유형", "Search type"), aggregation: t("집계 단위", "Aggregation"), timeZone: t("시간대", "Time zone"),
    filters: t("필터", "Filters"), period: t("조회 기간", "Period"), "period.complete": t("기간 완료 여부", "Period completeness"),
    recordedAt: t("기록일", "Recorded at"), updatedAt: t("업데이트 기준일", "Updated as of"), report: t("보고서 이름", "Report name"),
    device: t("기기", "Device"),
  }[field] ?? field;
}

export function statusLabel(status) {
  return {
    comparable: t("비교 가능", "Comparable"), different: t("조건 다름", "Conditions differ"), unverified: t("조건 미확인", "Conditions unverified"),
  }[status];
}

export function filtersText(filters) {
  if (filters === null || filters === undefined) return t("미기록", "Not recorded");
  const entries = Object.entries(filters);
  return entries.length ? entries.map(([key, value]) => `${key} = ${value}`).join(", ") : t("없음(전체)", "None (all)");
}

export function periodText(period) {
  if (!period) return t("미기록", "Not recorded");
  const complete = period.complete === true ? t("완료", "complete") : period.complete === false ? t("미완료", "incomplete") : t("완료 여부 미기록", "completeness not recorded");
  return `${period.start} – ${period.end} (${t(`${period.days}일`, `${period.days} days`)}, ${complete})`;
}

export function valueText(field, value) {
  if (field === "filters") return filtersText(value);
  if (field === "period" && value && typeof value === "object") return periodText(value);
  return value === null || value === undefined ? t("미기록", "Not recorded") : String(value);
}

export function describeReason(reason) {
  const { code, field, before, after, side, count, fields, brand } = reason;
  const label = field ? fieldLabel(field) : "";
  const sideName = (value) => (value === "before" ? t("변경 전", "before") : t("변경 후", "after"));
  switch (code) {
    case "different": return t(`${label} 다름: ${valueText(field, before)} → ${valueText(field, after)}`, `${label} differs: ${valueText(field, before)} → ${valueText(field, after)}`);
    case "missing": {
      const sides = side ? sideName(side) : [before ?? null, after ?? null].map((value, index) => (value === null ? sideName(index ? "after" : "before") : null)).filter(Boolean).join(", ");
      return t(`${label} 미기록 (${sides})`, `${label} not recorded (${sides})`);
    }
    case "period-length": return t(`기간 길이 다름: ${before}일 → ${after}일`, `Period length differs: ${before} days → ${after} days`);
    case "period-incomplete": return t(`완료되지 않은 기간 (${sideName(side)})`, `Incomplete period (${sideName(side)})`);
    case "missing-data": return t(`실적 자료 없음 (${sideName(side)})`, `No performance data (${sideName(side)})`);
    case "same-period": return t("조회 기간이 같아 두 기간의 비교가 아님", "Both sides cover the same period, so this is not a comparison of two periods");
    case "period-overlap": return t("두 조회 기간이 겹침", "The two periods overlap");
    case "date-outside-period": return t(`선언한 조회 기간 밖의 날짜 ${count}행 (${sideName(side)})`, `${count} date rows fall outside the declared period (${sideName(side)})`);
    case "missing-previous": return t("비교할 이전 수집 기록 없음", "No earlier crawl record to compare");
    case "missing-answers": return t(`답변이 없거나 수집에 실패해 비교할 쌍 없음 (${sideName(side)})`, `No pairs because there are no answers or collection failed (${sideName(side)})`);
    case "targets-differ": return t("점검 대상 URL이 다름", "Audited page targets differ");
    case "incomplete-audit": return t(`수집 오류·잘림이 있거나 점검한 페이지가 없음 (${sideName(side)})`, `Errors, truncation or no audited pages (${sideName(side)})`);
    case "ruleset-differs": return t("점검 규칙 버전이 달라 지적 건수를 비교할 수 없음", "Audit rule versions differ, so finding counts are not comparable");
    case "robots-unread": return t(`robots.txt를 읽지 못한 페이지 ${count}개 (${sideName(side)})`, `${count} pages with unread robots.txt (${sideName(side)})`);
    case "page-unavailable": return t(`HTTP 429·5xx를 반환한 페이지 ${count}개 (${sideName(side)})`, `${count} pages returning HTTP 429 or 5xx (${sideName(side)})`);
    case "intent-differs": return t(`색인 목표 설정이 다른 페이지 ${count}개`, `${count} pages with a different indexing intent`);
    case "missing-records": return t(`답변별 레코드가 없어 조건 확인 불가 (${sideName(side)})`, `Per-answer records are absent, so conditions cannot be checked (${sideName(side)})`);
    case "missing-definition": return t(`브랜드·소유 출처 설정 기록 없음 (${sideName(side)})`, `Brand and ownership settings not recorded (${sideName(side)})`);
    case "definition-changed": {
      const name = { brand: t("브랜드", "Brand"), terms: t("브랜드 별칭", "Brand aliases"), hosts: t("소유 도메인", "Owned domains"), prefixes: t("소유 URL 경로", "Owned URL prefixes") }[field];
      return t(`${name} 설정 다름`, `${name} settings differ`);
    }
    case "mention-rule-differs": return (brand ? `${brand}: ` : "") + t("언급 집계 규칙이 달라 비교할 수 없음. 저장해 둔 관측 파일을 같은 버전으로 다시 집계하세요", "Mention counting rules differ, so the results are not comparable. Re-run both observation files with the same version");
    case "no-common-pairs": return t("조건이 같은 공통 관측 쌍 없음", "No observation pairs with matching conditions");
    case "missing-conditions": return t(`수집 조건 미기록 ${count}건 (${fields.join(", ")})`, `${count} records lack collection conditions (${fields.join(", ")})`);
    case "duplicate-runs": return t(`같은 조건·회차가 중복돼 짝짓지 않은 레코드 ${count}건`, `${count} records share conditions and run number, so they were not paired`);
    case "model-differs": return t(`모델이 달라 제외한 쌍 ${count}개`, `${count} pairs excluded because the model differs`);
    case "missing-model": return t(`한쪽에만 모델이 기록돼 제외한 쌍 ${count}개`, `${count} pairs excluded because only one side records a model`);
    default: return code;
  }
}

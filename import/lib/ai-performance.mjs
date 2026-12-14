// 검색 콘솔이 제공하는 AI 실적(Google 생성형 AI, Bing AI Performance)을 원본 단위 그대로 읽는다.
// 제공되지 않은 값은 null이며 0과 구분한다.
import { t } from "./locale.mjs";
import { csvCount, openTable, HEADER_NAMES } from "./search-performance.mjs";
import { SCOPE_KEYS, optionalText, parseFilters, parsePeriod, parseScope, rejectUnknownKeys, requireObject } from "./scope.mjs";

const EXTRA_HEADERS = new Map(Object.entries({
  country: ["country", "countries", "국가", "国", "land", "länder", "pays", "país", "países"],
  device: ["device", "devices", "기기", "デバイス", "gerät", "geräte", "appareil", "appareils", "dispositivo", "dispositivos"],
}).flatMap(([key, names]) => names.map((name) => [name, key])));
const NOT_PROVIDED = new Set(["", "-", "–", "—", "n/a"]);

function columns(fields) {
  const indexes = new Map();
  for (const [index, field] of fields.entries()) {
    const name = field.trim().normalize("NFC").toLowerCase().replace(/\s+/g, " ");
    const key = HEADER_NAMES.get(name) ?? EXTRA_HEADERS.get(name);
    if (!key) continue;
    if (indexes.has(key)) throw new Error(t(`CSV에 ${key} 열이 중복됩니다.`, `Duplicate CSV column: ${key}.`));
    indexes.set(key, index);
  }
  if (indexes.has("clicks")) {
    throw new Error(t("생성형 AI 실적 입력에는 클릭수 열이 없어야 합니다. 클릭수가 있는 일반 검색 실적 CSV는 searchConsole에 지정하세요.",
      "The generative AI performance input must not have a clicks column. Use searchConsole for a Search results CSV with clicks."));
  }
  const dimensions = ["page", "country", "device", "date"].filter((key) => indexes.has(key));
  if (dimensions.length !== 1 || !indexes.has("impressions")) {
    throw new Error(t("생성형 AI 실적 CSV에는 페이지·국가·기기·날짜 중 한 차원과 노출수 열이 필요합니다.",
      "The generative AI performance CSV requires one dimension (page, country, device or date) and an impressions column."));
  }
  return { dimension: dimensions[0], label: indexes.get(dimensions[0]), impressions: indexes.get("impressions") };
}

function count(value, field) {
  if (value === undefined || value === null) return null;
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(t(`${field}에는 0 이상의 정수를 입력하세요.`, `${field} must be a nonnegative integer.`));
  return value;
}

export function parseGoogleAiPerformance(csv, settings = {}) {
  const { totalImpressions, ...scope } = settings;
  const { records, header, indexes } = openTable(csv.replace(/^﻿/, ""), columns);
  const rows = [];
  const labels = new Set();
  let sum = 0;
  let provided = 0;
  for (const { fields, recordNumber } of records) {
    if (fields.length !== header.fields.length) throw new Error(t(`CSV ${recordNumber}번째 레코드의 열 수가 헤더와 다릅니다.`, `CSV record ${recordNumber} has a different number of fields from the header.`));
    const label = fields[indexes.label].trim();
    if (!label || labels.has(label)) throw new Error(t(`CSV ${recordNumber}번째 레코드의 ${indexes.dimension} 값이 비었거나 중복됩니다.`, `CSV record ${recordNumber} has an empty or duplicate ${indexes.dimension} value.`));
    labels.add(label);
    const cell = fields[indexes.impressions];
    const impressions = NOT_PROVIDED.has(cell.trim().toLowerCase()) ? null : csvCount(cell, t("노출수", "Impressions"), recordNumber);
    if (impressions !== null) {
      sum += impressions;
      provided++;
      if (!Number.isSafeInteger(sum)) throw new Error(t("CSV 합계가 안전한 정수 범위를 넘습니다.", "CSV totals exceed the safe integer range."));
    }
    rows.push({ label, impressions });
  }
  rows.sort((a, b) => (b.impressions ?? -1) - (a.impressions ?? -1));
  return {
    source: "google-search-console", surface: "generative-ai-search",
    scope: parseScope(scope, "googleAiPerformance"),
    // 속성 전체 합계(차트)와 표의 행 합계는 집계 범위가 다를 수 있어 따로 보존한다.
    totalImpressions: count(totalImpressions, "googleAiPerformance.totalImpressions"),
    dimension: indexes.dimension, rowCount: rows.length, rowsWithoutImpressions: rows.length - provided,
    rowImpressions: provided ? sum : null, clicks: null, ctr: null, rows,
  };
}

// 원본이 표시한 비율 문자열을 보존한다. 퍼센트로 확정되는 값만 수치로도 기록한다.
function share(value, field) {
  if (value === undefined || value === null) return { shareText: null, share: null };
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(t(`${field}에는 화면에 표시된 비율 문자열(예: "12.5%")을 입력하세요.`, `${field} must be the rate text shown in the source, such as "12.5%".`));
  }
  const text = value.trim();
  const percent = /^(\d+(?:\.\d+)?)\s*%$/.exec(text);
  const number = percent ? Number(percent[1]) : null;
  if (number !== null && number > 100) throw new Error(t(`${field}는 100% 이하여야 합니다.`, `${field} cannot exceed 100%.`));
  return { shareText: text, share: number === null ? null : number / 100 };
}

export function parseBingAiPerformance(input) {
  requireObject(input, "bingAiPerformance");
  const { totalCitations, citationShare = [], ...scope } = input;
  rejectUnknownKeys(scope, SCOPE_KEYS, "bingAiPerformance");
  if (!Array.isArray(citationShare)) throw new Error(t("bingAiPerformance.citationShare에는 배열을 입력하세요.", "bingAiPerformance.citationShare must be an array."));
  const parsed = parseScope(scope, "bingAiPerformance");
  return {
    source: "bing-webmaster-tools", surface: "ai-performance", scope: parsed,
    totalCitations: count(totalCitations, "bingAiPerformance.totalCitations"),
    citationShare: citationShare.map((entry, index) => {
      const field = `bingAiPerformance.citationShare[${index}]`;
      requireObject(entry, field);
      rejectUnknownKeys(entry, ["groundingQuery", "share", "citations", "period", "filters"], field);
      const groundingQuery = optionalText(entry.groundingQuery, `${field}.groundingQuery`);
      if (!groundingQuery) throw new Error(t(`${field}.groundingQuery를 입력하세요.`, `${field}.groundingQuery is required.`));
      return {
        groundingQuery, citations: count(entry.citations, `${field}.citations`), ...share(entry.share, `${field}.share`),
        period: parsePeriod(entry.period, `${field}.period`) ?? parsed.period,
        filters: parseFilters(entry.filters, `${field}.filters`) ?? parsed.filters,
      };
    }),
  };
}

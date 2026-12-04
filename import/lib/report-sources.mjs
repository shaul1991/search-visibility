// 운영자가 제공한 검색 콘솔 자료(Google URL 검사, AI 실적, 네이버 단계)의 HTML 섹션.
import { currentLocale, t } from "./locale.mjs";
import { renderAuditHelp } from "./audit-help.mjs";
import { html, number, rateText, sourceLink } from "./report-html.mjs";
import { comparableValue, describeReason, fieldLabel, periodText, statusLabel, valueText } from "./scope.mjs";
import { comparisonText, inspectionStatusText } from "./url-inspection.mjs";
import { actionText, stageName } from "./naver-advisor.mjs";

const notProvided = () => t("미제공", "Not provided");
const notRecorded = () => t("미기록", "Not recorded");
const help = key => renderAuditHelp(key, currentLocale(), html);
// 실제 0과 값이 없는 상태를 구분해 표시한다.
const amount = (value, missing = notRecorded) => (value === null || value === undefined ? missing() : number(value));

function table(caption, headings, rows) {
  // 좁은 화면에서는 단어 중간에서 끊지 않고 표 안에서 가로로 스크롤한다.
  return `<div class="scroll" tabindex="0" role="region" aria-label="${html(caption)}"><table><caption>${html(caption)}</caption><thead><tr>${headings.map((heading) => `<th scope="col">${html(heading)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(([first, ...rest]) => `<tr><th scope="row">${first}</th>${rest.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

export function scopeTable(caption, scope) {
  const fields = ["property", "reportType", "searchType", "aggregation", "timeZone", "filters", "period", "recordedAt"];
  return table(caption, [t("조회 조건", "Condition"), t("값", "Value")],
    fields.map((field) => [html(fieldLabel(field)), html(valueText(field, scope?.[field] ?? null))]));
}

// 검색 유형이 기록됐고 웹이 아니면 false, 기록이 없으면 null.
const isWebSearch = (scope) => (scope?.searchType ? /^(?:web\b|웹|ウェブ|网页|網頁)/i.test(scope.searchType) : null);

function sameRange(web, ai) {
  if (isWebSearch(web) === false) {
    return t(`가져온 CSV는 웹 검색 유형이 아닌 ${web.searchType} 자료이므로 생성형 AI 노출과 같은 범위가 아닙니다.`, `The imported CSV covers ${web.searchType}, not the Web search type, so it is not the same scope as generative AI impressions.`);
  }
  const fields = ["property", "timeZone", "filters", "period", "searchType"];
  // 전후 비교와 같은 정규화로 값을 대조한다.
  const value = (scope, field) => {
    if (field === "period") return scope?.period?.complete === true ? `${scope.period.start}/${scope.period.end}` : null;
    const raw = scope?.[field] ?? null;
    if (raw === null) return null;
    return field === "searchType" && isWebSearch(scope) && /^(?:web|웹|ウェブ|网页|網頁)$/i.test(raw) ? "web" : comparableValue(field, raw);
  };
  const unknown = fields.filter((field) => value(web, field) === null || value(ai, field) === null);
  const differing = fields.filter((field) => !unknown.includes(field) && value(web, field) !== value(ai, field));
  if (!unknown.length && !differing.length) {
    return t("웹 검색과 생성형 AI 자료의 속성·기간·시간대·필터·검색 유형 기록이 같습니다. 차원과 집계 단위는 대조하지 않습니다.",
      "The Web search and generative AI records share the same property, period, time zone, filters and search type. Dimensions and aggregation are not compared.");
  }
  const names = (list) => list.map((field) => (field === "period" ? `${fieldLabel(field)}(${t("완료된 기간", "completed")})` : fieldLabel(field))).join(", ");
  return [
    t("웹 검색 총노출과 생성형 AI 노출의 범위가 같은지 확인되지 않았습니다.", "The Web search and generative AI records are not confirmed to cover the same scope."),
    differing.length ? `${t("다름", "Different")}: ${names(differing)}` : "",
    unknown.length ? `${t("미기록", "Not recorded")}: ${names(unknown)}` : "",
  ].filter(Boolean).join(" · ");
}

export function aiPerformanceSection(performance, searchPerformance, ai) {
  if (!performance) return "";
  const { google, bing } = performance;
  const period = (scope) => `${t("조회 기간", "Period")} ${periodText(scope?.period)}`;
  const rows = [];
  const dimensions = { page: t("페이지", "Page"), country: t("국가", "Country"), device: t("기기", "Device"), date: t("날짜", "Date") };
  if (google) {
    const name = t("Google 생성형 AI 실적(검색)", "Google generative AI performance (Search)");
    rows.push(
      [name, t("속성 전체 노출수(차트 합계)", "Property-wide impressions (chart total)"), amount(google.totalImpressions, notProvided), t("노출", "Impressions"), html(period(google.scope))],
      [name, t("가져온 표의 행 합계", "Sum of imported table rows"), amount(google.rowImpressions, notProvided), t("노출", "Impressions"),
        html(t(`${dimensions[google.dimension]}별 ${google.rowCount}행(값 없음 ${google.rowsWithoutImpressions}행). 속성 전체 합계와 집계 단위가 다를 수 있음`,
          `${google.rowCount} ${google.dimension} rows (${google.rowsWithoutImpressions} without a value). Aggregation can differ from the property total`))],
      [name, t("클릭수", "Clicks"), notProvided(), t("클릭", "Clicks"), "—"],
      [name, "CTR", notProvided(), "%", "—"],
    );
  }
  if (searchPerformance) {
    const web = isWebSearch(searchPerformance.scope);
    const relation = web === false
      ? t(`검색 유형 ${searchPerformance.scope.searchType}: 웹 검색 유형이 아닌 합계이며 생성형 AI 노출과 더하지 않음`, `Search type ${searchPerformance.scope.searchType}: not a Web search total; not added to generative AI impressions`)
      : web ? t("웹 검색 유형의 합계에는 AI 기능 노출이 포함되므로 생성형 AI 노출과 더하지 않음", "Web search totals include AI feature impressions, so they are not added to generative AI impressions")
        : t("검색 유형 미기록. 웹 검색 유형의 합계라면 AI 기능 노출이 이미 포함되므로 생성형 AI 노출과 더하지 않음", "Search type not recorded. A Web search total already includes AI feature impressions, so it is not added to generative AI impressions");
    const dimension = { page: t("페이지", "page"), query: t("검색어", "query"), date: t("날짜", "date") }[searchPerformance.dimension] ?? searchPerformance.dimension;
    const sum = t(`가져온 CSV의 ${dimension}별 ${searchPerformance.rowCount}행 합계이며 속성 전체(차트) 합계와 다를 수 있음`,
      `Sum of ${searchPerformance.rowCount} ${dimension} rows in the imported CSV; it can differ from the property chart total`);
    rows.push([t("Google 검색 결과 실적(가져온 CSV)", "Google Search results performance (imported CSV)"), t("총노출수", "Total impressions"),
      searchPerformance.rowCount ? number(searchPerformance.impressions) : t("미제공(집계할 행 없음)", "Not provided (no rows)"), t("노출", "Impressions"),
      html(`${sum}. ${relation}`)]);
  }
  if (bing) {
    const name = "Bing AI Performance";
    rows.push([name, "Total Citations", amount(bing.totalCitations, notProvided), t("인용", "Citations"), html(`${period(bing.scope)} · ${t("선택 기간의 전체 인용", "All citations in the selected period")}`)]);
    for (const entry of bing.citationShare) {
      const scope = html(`${t("분모: 해당 grounding query에서 모든 사이트에 귀속된 인용", "Denominator: citations attributed to all sites for this grounding query")} · ${period(entry)} · ${fieldLabel("filters")} ${valueText("filters", entry.filters)}`);
      const label = `Citation Share · ${html(entry.groundingQuery)}`;
      rows.push([name, label, entry.shareText === null ? notProvided() : html(entry.shareText), "%", scope]);
      if (entry.citations !== null) rows.push([name, `${t("인용 수", "Citations")} · ${html(entry.groundingQuery)}`, number(entry.citations), t("인용", "Citations"), html(period(entry))]);
    }
  }
  rows.push([t("직접 수집한 답변", "Directly observed answers"), t("소유 출처 인용률", "Owned-source citation rate"),
    ai.citationRate === null || ai.citationRate === undefined ? t("측정 안 됨", "Not measured") : `${rateText(ai.citationRate)} (${number(ai.citations)}/${number(ai.sampleSize)})`, "%",
    html(t(`분모: 관측 답변 ${ai.sampleSize}건. 분자: 소유 URL을 한 번 이상 인용한 답변`, `Denominator: ${ai.sampleSize} observed answers. Numerator: answers citing an owned URL at least once`))]);
  const [heading, ...columns] = [t("출처", "Source"), t("지표", "Metric"), t("값", "Value"), t("단위", "Unit"), t("분모·범위", "Denominator and scope")];
  const googleRows = google ? google.rows.slice(0, 10) : [];
  return `<section aria-labelledby="ai-performance"><h2 id="ai-performance">${t("출처별 AI 노출·인용", "AI impressions and citations by source")}</h2>
    ${google ? help("google-ai-performance") : ""}${bing ? help("bing-ai-performance") : ""}
    <p>${t("출처마다 단위와 분모가 다르므로 값을 합치거나 서로 나누지 않습니다.", "Units and denominators differ by source, so values are neither added nor divided across sources.")}</p>
    ${table(t("출처별 지표", "Metrics by source"), [heading, ...columns], rows.map(([source, ...rest]) => [html(source), ...rest]))}
    ${google && searchPerformance?.rowCount ? `<p class="note">${html(sameRange(searchPerformance.scope, google.scope))}</p>` : ""}
    ${google ? `${googleRows.length ? table(t(`생성형 AI 노출 상위 ${googleRows.length}행`, `Top ${googleRows.length} rows by generative AI impressions`),
      [dimensions[google.dimension], t("노출수", "Impressions")], googleRows.map((row) => [html(row.label), amount(row.impressions, notProvided)])) : ""}
      <p class="note">${t("Search Console 내보내기는 화면의 ‘~’, ‘-’ 값을 0으로 저장할 수 있습니다. 0의 의미가 중요하면 화면에서 확인하세요.", "Search Console exports can store on-screen “~” or “-” values as 0. Check the interface when the meaning of a zero matters.")}</p>
      ${scopeTable(t("Google 생성형 AI 조회 조건", "Google generative AI query conditions"), google.scope)}` : ""}
    ${bing ? scopeTable(t("Bing AI Performance 조회 조건", "Bing AI Performance query conditions"), bing.scope) : ""}</section>`;
}

export function naverSection(naver) {
  if (!naver) return "";
  const meta = (entry) => [html(entry.report), html(periodText(entry.period)), html(entry.updatedAt ?? notRecorded()), html(entry.device ?? notRecorded()), html(entry.aggregation ?? notRecorded())];
  const headings = [t("보고서 이름", "Report"), t("조회 기간", "Period"), t("업데이트 기준일", "Updated as of"), t("기기", "Device"), t("집계 단위", "Aggregation")];
  const missing = (stage) => `<p class="notice">${stageName(stage)}: ${t("미수집", "Not collected")}</p>`;
  const crawl = naver.crawl.length
    ? table(t("수집 오류 기록", "Crawl error records"), [...headings, t("오류 유형", "Error type"), t("건수", "Count")],
      naver.crawl.flatMap((entry) => entry.errors.map((error) => [...meta(entry), html(error.type), amount(error.count)])))
    : missing("crawl");
  const trends = naver.trends.map((trend) => `<h4>${html(trend.report)} · ${html(trend.device ?? notRecorded())}</h4>
    <p><strong>${html(statusLabel(trend.status))}</strong>${trend.reasons.length ? ` — ${trend.reasons.map((reason) => html(describeReason(reason))).join(" · ")}` : ""}</p>
    ${table(t("오류 추이", "Error trend"), [t("오류 유형", "Error type"), `${t("이전", "Previous")} (${periodText(trend.previous?.period)})`, `${t("최근", "Latest")} (${periodText(trend.latest.period)})`, t("증감", "Change")],
      trend.errors.map((error) => [html(error.type), amount(error.before), amount(error.after), error.delta === null ? "—" : `${error.delta > 0 ? "+" : ""}${number(error.delta)}`]))}`).join("");
  const index = naver.index.length
    ? table(t("색인 지표", "Index metrics"), [...headings, t("화면의 지표 이름", "Metric name on screen"), t("값", "Value")],
      naver.index.flatMap((entry) => entry.metrics.map((metric) => [...meta(entry), html(metric.name), amount(metric.value)])))
    : missing("index");
  const web = naver.webSearch.length
    ? table(t("웹 검색 노출·클릭", "Web search impressions and clicks"), [...headings, t("노출수", "Impressions"), t("클릭수", "Clicks")],
      naver.webSearch.map((entry) => [...meta(entry), amount(entry.impressions), amount(entry.clicks)]))
    : missing("webSearch");
  return `<section aria-labelledby="naver"><h2 id="naver">${t("네이버 서치어드바이저 단계별 현황", "Naver Search Advisor by stage")}</h2>
    ${help("naver-performance")}
    <p>${html(naver.site)}</p>
    <h3>${t("다음에 확인할 것", "Next checks")}</h3><ul>${naver.actions.map((action) => `<li>${html(actionText(action))}</li>`).join("")}</ul>
    <p class="note">${t("단계마다 대상과 기준일이 달라 단계 간 전환율을 계산하지 않습니다. 웹 검색 지표에는 VIEW·블로그·검색 광고가 포함되지 않으며, AI 브리핑 직접 관측은 AI 답변 관측에서 따로 집계합니다.",
      "Each stage has its own population and reference date, so no stage-to-stage conversion is calculated. Web search metrics exclude VIEW, blog and ad areas. Observed AI Briefing answers are tallied separately under AI answer observations.")}</p>
    <h3>${stageName("crawl")}</h3>${crawl}${trends}
    <h3>${stageName("index")}</h3>${index}
    <h3>${stageName("webSearch")}</h3>${web}</section>`;
}

function inspectionDetails(record) {
  const { index, current, comparisons } = record;
  const value = (entry) => (entry ? html(entry) : notRecorded());
  const declared = (entries) => (!current.observed || current.reason ? t("미관측", "Not observed")
    : entries.length ? entries.map(({ url, href }) => (url ? sourceLink(url) : `${html(href)} (${t("해석 불가", "unresolved")})`)).join("<br>") : t("선언 없음", "None declared"));
  const note = !current.observed
    ? (current.reason === "fetch-error" ? `${t("현재 페이지 수집 실패", "The current page could not be fetched")}: ${html(current.error)}` : t("이번 실행에서 이 URL을 점검하지 않아 저장된 검사 결과만 표시합니다.", "This URL was not audited in this run, so only the saved inspection is shown."))
    : `${t("현재 응답", "Current response")}: HTTP ${html(current.status)}${current.reason === "redirect" ? ` · ${t("리다이렉트 대상", "Redirected to")} ${sourceLink(current.finalUrl)}` : ""}${current.checkedAt ? ` · <time>${html(current.checkedAt)}</time>` : ""}`;
  return `<details open><summary>${html(record.inspectionUrl)} <small>· ${html(inspectionStatusText(record.status))}</small></summary>
    <p>${note}</p>
    ${record.indexFlags?.length ? `<p class="notice">${t("확인할 색인 상태", "Index state to check")}: ${record.indexFlags.map(({ field, value }) =>
      `<code>${html(field === "currentNoindex" ? t("현재 noindex", "current noindex") : field)}</code> ${html(value)}`).join(" · ")}</p>` : ""}
    ${table("canonical", [t("출처", "Source"), "URL"], [
      [t("Google이 선택한 canonical (googleCanonical)", "Google-selected canonical (googleCanonical)"), value(index.googleCanonical)],
      [t("Google 수집 당시 사용자 선언 (userCanonical)", "User-declared canonical at crawl time (userCanonical)"), value(index.userCanonical)],
      [t("현재 HTML <head>", "Current HTML <head>"), declared(current.html)],
      [t("현재 HTTP Link 헤더", "Current HTTP Link header"), declared(current.header)],
    ])}
    ${table(t("대조 결과", "Comparisons"), [t("비교", "Comparison"), t("결과", "Result")], [
      [t("배포 후 재수집", "Recrawl after deployment"), html(comparisonText(comparisons.recrawl))],
      [t("현재 선언 ↔ Google 선택", "Current declaration ↔ Google selection"), html(comparisonText(comparisons.currentVsGoogle))],
      [t("수집 당시 선언 ↔ Google 선택", "Declaration at crawl ↔ Google selection"), html(comparisonText(comparisons.userVsGoogle))],
      [t("현재 선언 ↔ 수집 당시 선언", "Current declaration ↔ declaration at crawl"), html(comparisonText(comparisons.currentVsUser))],
    ])}
    ${table(t("색인 검사 값", "Index status values"), [t("항목", "Field"), t("값", "Value")], [
      [t("배포 시각", "Deployed at"), value(record.deployedAt)],
      [t("마지막 크롤링", "Last crawl"), value(index.lastCrawlTime)],
      [t("검사 시각", "Inspected at"), value(record.inspectedAt)],
      ...["verdict", "coverageState", "pageFetchState", "indexingState", "robotsTxtState", "crawledAs"].map((key) => [`<code>${key}</code>`, value(index[key])]),
    ])}</details>`;
}

export function inspectionSection(records) {
  if (!records) return "";
  return `<section aria-labelledby="url-inspection"><h2 id="url-inspection">${t("Google URL 검사 대조", "Google URL Inspection comparison")}</h2>
    ${help("url-inspection")}
    <p>${t("URL Inspection API 값은 Google 색인에 있는 버전의 정보이며 실시간 테스트가 아닙니다. 현재 선언은 이번 점검 시점의 응답입니다.",
      "URL Inspection API values describe the version in the Google index, not a live test. Current declarations come from the response fetched in this run.")}</p>
    ${records.map(inspectionDetails).join("")}</section>`;
}

export function sourceLinks(report) {
  return [
    report.aiPerformance && ["ai-performance", t("AI 실적", "AI performance")],
    report.naverSearchAdvisor && ["naver", t("네이버 단계", "Naver stages")],
    report.urlInspection && ["url-inspection", t("URL 검사", "URL Inspection")],
  ].filter(Boolean).map(([id, label]) => `<a href="#${id}">${html(label)}</a>`).join("");
}

export function summaryLines(report) {
  const { aiPerformance, urlInspection, naverSearchAdvisor } = report;
  const lines = [];
  if (urlInspection) {
    lines.push(`${t(`URL 검사 ${urlInspection.length}건`, `URL inspections: ${urlInspection.length}`)} · ${urlInspection.map((r) => inspectionStatusText(r.status)).join(" / ")}`);
  }
  if (aiPerformance?.google) {
    const { totalImpressions, rowImpressions } = aiPerformance.google;
    lines.push(`${t("Google 생성형 AI 노출", "Google generative AI impressions")} · ${t("속성 합계", "property total")} ${amount(totalImpressions, notProvided)} · ${t("행 합계", "row sum")} ${amount(rowImpressions, notProvided)}`);
  }
  if (aiPerformance?.bing) lines.push(`Bing AI Performance · Total Citations ${amount(aiPerformance.bing.totalCitations, notProvided)} · Citation Share ${aiPerformance.bing.citationShare.length}${t("개 질의", " queries")}`);
  if (naverSearchAdvisor) lines.push(`${t("네이버 서치어드바이저", "Naver Search Advisor")} · ${naverSearchAdvisor.actions.map(actionText).join(" / ")}`);
  return lines;
}

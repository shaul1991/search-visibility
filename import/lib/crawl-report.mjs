// 내부 링크 크롤링 결과의 요약 문구. 보고서를 브라우저에서도 만들 수 있게 네트워크 코드와 분리한다.
import { currentLocale, t } from "./locale.mjs";
import { auditHelp, auditHelpMap } from "./audit-help.mjs";

const crawlHelpKeys = ["crawl-coverage", "crawl-links", "crawl-discovery", "crawl-readiness"];

export const crawlHelp = () => auditHelpMap(crawlHelpKeys.map(checkId => ({ checkId })), currentLocale());

export function crawlSummary(report) {
  const { visited, brokenLinks, redirectChains, orphanPages, orphanCheckComplete } = report;
  const orphans = orphanCheckComplete ? orphanPages.length : t("판정 보류", "not assessed");
  return t(
    `내부 링크 크롤링 · 방문 ${visited.length} · 깨진 링크 ${brokenLinks.length} · 리다이렉트 체인·루프 ${redirectChains.length} · 고아 페이지 ${orphans}`,
    `Internal link crawl · Visited ${visited.length} · Broken links ${brokenLinks.length} · Redirect chains and loops ${redirectChains.length} · Orphan pages ${orphans}`,
  );
}

export function crawlLines(report, { help = false } = {}) {
  const rows = [crawlSummary(report)];
  if (report.startStatus != null) rows.push(`${report.start} · HTTP ${report.startStatus}`);
  if (report.truncated) rows.push(t("크롤링 한도에 도달했습니다.", "Crawl limit reached."));
  for (const url of report.blocked) rows.push(t("robots.txt 차단", "Blocked by robots.txt") + ` · ${url}`);
  for (const { url, status, finalUrl, sources } of report.brokenLinks) {
    rows.push(t("깨진 링크", "Broken link") + ` · HTTP ${status} · ${url}${url === finalUrl ? "" : ` → ${finalUrl}`} · ${sources.join(", ")}`);
  }
  const reasons = {
    loop: t("루프", "Loop"), limit: t("홉 한도", "Hop limit"), blocked: t("robots.txt 차단", "Blocked by robots.txt"),
    external: t("다른 출처", "Off-origin"), invalid: t("잘못된 주소", "Invalid URL"),
  };
  for (const { chain, issue, destination } of report.redirectChains) {
    const steps = chain.map(({ status, url }) => `${status} ${url}`);
    if (issue && destination) steps.push(destination);
    rows.push(t("리다이렉트", "Redirect") + ` · ${steps.join(" → ")}${issue ? ` · ${reasons[issue]}` : ""}`);
  }
  for (const url of report.orphanPages) rows.push(t("고아 페이지", "Orphan page") + ` · ${url}`);
  for (const { url, error } of report.errors) rows.push(`${url} · ${error}`);
  for (const warning of report.sitemap.warnings) rows.push(warning);
  if (help) {
    rows.push("", t("### 내부 링크 크롤링 도움말", "### Internal link crawl help"));
    for (const key of crawlHelpKeys) {
      rows.push(`- ${auditHelp(key, currentLocale()).text}`);
    }
  }
  return rows;
}

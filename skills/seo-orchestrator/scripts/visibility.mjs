#!/usr/bin/env node
import { t, currentLocale, withLocale } from "./locale.mjs";
import { mkdir, mkdtemp, readFile, rename, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { dirname, basename, join, resolve } from "node:path";
import { isCliEntry } from "./cli-entry.mjs";
import { parseArgs } from "node:util";
import { referralMetric } from "./ai-referrals.mjs";
import { buildReport } from "./report-input.mjs";
import { describeIndexing } from "./index-status.mjs";
import { summaryLines } from "./report-sources.mjs";
import { crawlLimit, crawlLines, crawlSite } from "./internal-crawl.mjs";
import { auditSite } from "./site-audit.mjs";
import { compareReports, renderComparison } from "./visibility-comparison.mjs";
import { serveMcp } from "./mcp.mjs";
import { sendNotifications } from "./notify.mjs";
import { renderReport } from "./visibility-report.mjs";
import { CI_RULES } from "./ci-gate.mjs";
import { html } from "./report-html.mjs";

const help = () => (currentLocale() === "en" ? `Usage: node visibility.mjs <config.json|URL> [--out <new folder>] [--fail-on-findings] [--crawl [--max-pages n]] [--ai-referrals <file>] [--expect-excluded] [--lang en|ko]
       node visibility.mjs --url <URL> [--out <new folder>] [--fail-on-findings] [--crawl [--max-pages n]] [--ai-referrals <file>] [--expect-excluded] [--lang en|ko]
       node visibility.mjs --ai-referrals <file> [--out <new folder>] [--lang en|ko]
       node visibility.mjs init [config.json] [--lang en|ko]
       node visibility.mjs compare <before.report.json> <after.report.json> [--out <new folder>] [--lang en|ko]
       node visibility.mjs mcp [--lang en|ko]
Start an audit with an absolute HTTP(S) URL. init creates visibility.config.json by default.
--expect-excluded marks the audited URL as intentionally excluded from search.
--ci runs the existing FAIL gate when no rules are selected.
--fail-on <rules> overrides config failOn with comma-separated IDs: ${CI_RULES.join(", ")}.
--format <json|markdown> outputs a CI summary and still writes report files.
Config input paths are relative to the config file. --ai-referrals is relative to the current directory. Writes report.json and index.html.
Language: --lang overrides config locale. The default is ko.
The default output is a new folder under visibility-reports/ in the current directory.
Exit codes: 0 completed, 1 gate violation, 2 input, collection, write or unverified gate.` : `사용법: node visibility.mjs <설정.json|URL> [--out <새 폴더>] [--fail-on-findings] [--crawl [--max-pages n]] [--ai-referrals <file>] [--expect-excluded] [--lang en|ko]
        node visibility.mjs --url <URL> [--out <새 폴더>] [--fail-on-findings] [--crawl [--max-pages n]] [--ai-referrals <file>] [--expect-excluded] [--lang en|ko]
        node visibility.mjs --ai-referrals <파일> [--out <새 폴더>] [--lang en|ko]
        node visibility.mjs init [설정.json] [--lang en|ko]
        node visibility.mjs compare <변경전.report.json> <변경후.report.json> [--out <새 폴더>] [--lang en|ko]
        node visibility.mjs mcp [--lang en|ko]
HTTP(S) 절대 URL을 입력하면 해당 URL에서 점검을 시작합니다. init의 기본 파일은 visibility.config.json입니다.
--expect-excluded는 점검하는 URL을 의도적으로 검색에서 제외한 페이지로 지정합니다.
--ci는 선택한 규칙이 없을 때 기존 FAIL 게이트를 실행합니다.
--fail-on <규칙>은 쉼표로 구분한 ID로 설정의 failOn을 재정의합니다: ${CI_RULES.join(", ")}.
--format <json|markdown>은 CI 요약을 출력하고 보고서 파일도 생성합니다.
설정의 상대 경로는 설정 파일, --ai-referrals는 현재 디렉터리를 기준으로 해석합니다. report.json과 index.html을 생성합니다.
언어: --lang이 설정의 locale보다 우선하며 기본값은 ko입니다.
출력 경로를 생략하면 현재 폴더의 visibility-reports/ 아래에 실행별 보고서를 만듭니다.
종료 코드: 0 완료, 1 게이트 위반, 2 입력·수집·쓰기 오류 또는 게이트 미확인.`);

async function readText(file) {
  const info = await stat(file);
  if (!info.isFile() || info.size > 16 * 1024 * 1024) {
    throw new Error((currentLocale() === "en" ? `Expected a regular file of at most 16 MiB: ${file}` : `16 MiB 이하의 일반 파일이 필요합니다: ${file}`));
  }
  return readFile(file, "utf8");
}

async function readJson(file) {
  const text = await readText(file);
  try { return JSON.parse(text.replace(/^\uFEFF/, "")); }
  catch (error) { throw new Error((currentLocale() === "en" ? `Invalid JSON (${file}): ${error.message}` : `JSON 형식 오류 (${file}): ${error.message}`)); }
}

export async function collectReport(configFile, { lang, maxPages, aiReferralsFile, failOn } = {}) {
  return withLocale(lang ?? "ko", async () => {
    const config = await readJson(configFile);
    return collectFrom(config, dirname(resolve(configFile)), { lang, maxPages, aiReferralsFile, failOn });
  });
}

// 설정의 파일 경로는 설정 파일 위치를 기준으로 읽는다.
function collectFrom(config, baseDir, { lang, maxPages, aiReferralsFile, failOn }) {
  return buildReport(config, {
    lang,
    failOn,
    readText: (file) => readText(resolve(baseDir, file)),
    readJson: (file) => readJson(resolve(baseDir, file)),
    referrals: aiReferralsFile,
    audit: async () => {
      if (maxPages !== undefined && (!Array.isArray(config.targets) || config.targets.length !== 1)) {
        throw new Error(t("--crawl에는 targets에 시작 URL 하나가 필요합니다.", "--crawl requires one start URL in targets."));
      }
      const crawlScope = maxPages === undefined ? undefined : await crawlSite(config.targets[0], maxPages, { sitemap: config.sitemap });
      const site = await auditSite({targets: config.targets, sitemap: config.sitemap, limit: config.limit, expectIndexable: config.expectIndexable, intentionallyExcluded: config.intentionallyExcluded, baseDir, crawlScope});
      if (crawlScope) site.crawl = crawlScope.report;
      return site;
    },
  });
}

async function publishReport(report, requestedPath, render = renderReport) {
  const parent = requestedPath ? dirname(resolve(requestedPath)) : resolve("visibility-reports");
  await mkdir(parent, {recursive: true});
  const temp = await mkdtemp(join(parent, ".visibility-"));
  const target = requestedPath ? resolve(requestedPath) : join(parent, report.generatedAt.replace(/:/g, "-") + "-" + basename(temp).slice(-6));
  let reserved = false;
  let publishedJson = false;
  try {
    await writeFile(join(temp, "report.json"), JSON.stringify(report, null, 2) + "\n");
    await writeFile(join(temp, "index.html"), render(report));
    // 같은 이름의 사용자 파일과 이전 보고서는 보존한다.
    await mkdir(target);
    reserved = true;
    await rename(join(temp, "report.json"), join(target, "report.json"));
    publishedJson = true;
    await rename(join(temp, "index.html"), join(target, "index.html"));
    return target;
  } catch (error) {
    if (publishedJson) await rm(join(target, "report.json"), {force: true});
    if (reserved) await rmdir(target).catch(() => {});
    if (error.code === "EEXIST") throw new Error((currentLocale() === "en" ? `Output already exists. Choose a new folder: ${target}` : `출력 경로가 이미 있습니다. 새 폴더 이름을 지정하세요: ${target}`));
    throw error;
  } finally {
    await rm(temp, {recursive: true, force: true});
  }
}

async function initConfig(file) {
  const config = {
    targets: ["https://example.org/"],
    expectIndexable: true,
    competitors: [],
    locale: currentLocale(),
  };
  const path = resolve(file);
  try {
    await writeFile(path, JSON.stringify(config, null, 2) + "\n", {flag: "wx"});
  } catch (error) {
    if (error.code === "EEXIST") {
      throw new Error(t(`설정 경로가 이미 있습니다: ${path}`, `Config path already exists: ${path}`));
    }
    throw error;
  }
  console.log(t(`설정을 생성했습니다: ${path}`, `Created config: ${path}`));
  return 0;
}

async function main() {
  const {values, positionals, tokens} = parseArgs({allowPositionals:true, tokens:true, options:{
    "ai-referrals":{type:"string"}, "expect-excluded":{type:"boolean"}, crawl:{type:"boolean"}, "max-pages":{type:"string"}, out:{type:"string"}, url:{type:"string"}, lang:{type:"string"}, "fail-on-findings":{type:"boolean"},
    "notify-discord":{type:"string"}, "notify-slack":{type:"string"}, "notify-telegram":{type:"string"}, "notify-on":{type:"string"},
    ci:{type:"boolean"}, "fail-on":{type:"string"}, format:{type:"string"},
    help:{type:"boolean", short:"h"},
  }});
  return withLocale(values.lang ?? "ko", async () => {
    if (values.help) {
      console.log(help());
      return 0;
    }
    const urlOptions = tokens.filter(token => token.kind === "option" && token.name === "url");
    if (urlOptions.length > 1) {
      throw new Error(t("--url은 한 번만 지정하세요.", "Specify --url only once."));
    }
    const referralOptions = tokens.filter(token => token.kind === "option" && token.name === "ai-referrals");
    if (referralOptions.length > 1 || values["ai-referrals"] === "") {
      throw new Error(t("--ai-referrals에 파일 경로 하나를 지정하세요.", "Specify one file path with --ai-referrals."));
    }
    const aiReferralsFile = values["ai-referrals"] === undefined ? undefined : resolve(values["ai-referrals"]);
    const maxPages = crawlLimit(values.crawl, values["max-pages"]);
    const failOn = values["fail-on"]?.split(",").map(rule => rule.trim());
    const format = values.format;
    for (const name of ["ci", "fail-on", "format"]) {
      if (tokens.filter(token => token.kind === "option" && token.name === name).length > 1) {
        throw new Error(t(`--${name}은 한 번만 지정하세요.`, `Specify --${name} only once.`));
      }
    }
    if (format !== undefined && !["json", "markdown"].includes(format)) {
      throw new Error(t("--format에는 json 또는 markdown을 지정하세요.", "Choose json or markdown for --format."));
    }
    const ciOptions = values.ci || failOn !== undefined || format !== undefined;
    const [input, configPath] = positionals;
    if (input === "mcp") {
      if (positionals.length !== 1 || tokens.some(token => token.kind === "option" && token.name !== "lang")) {
        throw new Error(help());
      }
      return serveMcp();
    }
    const excluded = values["expect-excluded"];
    if (input === "compare") {
      if (ciOptions || positionals.length !== 3 || values.url !== undefined || values["fail-on-findings"] !== undefined || maxPages !== undefined || aiReferralsFile !== undefined || excluded) {
        throw new Error(help());
      }
      const [before, after] = await Promise.all(positionals.slice(1).map(readJson));
      const report = compareReports(before, after);
      const target = await publishReport(report, values.out, renderComparison);
      console.log(t("전후 비교 보고서를 생성했습니다.", "Created before-and-after comparison.") +
        `\nHTML ${join(target, "index.html")}\nJSON ${join(target, "report.json")}`);
      for (const { message } of report.notCompared ?? []) console.log(message);
      return 0;
    }
    if (input === "init") {
      if (ciOptions || positionals.length > 2 || values.url !== undefined || values.out !== undefined || values["fail-on-findings"] !== undefined || maxPages !== undefined || aiReferralsFile !== undefined || excluded) {
        throw new Error(help());
      }
      return initConfig(configPath ?? "visibility.config.json");
    }
    if (values.url === undefined ? positionals.length !== 1 && !(positionals.length === 0 && aiReferralsFile) : positionals.length !== 0) {
      throw new Error(help());
    }
    const url = values.url ?? (/^(?:https?:|[a-z][a-z\d+.-]*:\/\/|\/\/)/i.test(input) ? input : undefined);
    if (url !== undefined && !/^https?:\/\/[^/\\\s?#]/i.test(url)) {
      throw new Error(t("HTTP(S) 절대 URL을 입력하세요.", "Enter an absolute HTTP(S) URL."));
    }
    if (excluded && url === undefined) {
      throw new Error(t("--expect-excluded는 URL 점검에만 사용합니다. 설정 파일에는 intentionallyExcluded를 지정하세요.", "--expect-excluded applies to URL audits. In a config file, use intentionallyExcluded."));
    }
    // 의도적 제외는 지정한 URL에만 적용하고, 함께 발견한 다른 페이지는 색인 대상으로 점검한다.
    const urlConfig = url === undefined ? {} : {targets: [url], expectIndexable: true, ...(excluded && {intentionallyExcluded: [url]})};
    const report = url === undefined && input !== undefined
      ? await collectReport(input, {lang: values.lang, maxPages, aiReferralsFile, failOn})
      : await collectFrom(urlConfig, process.cwd(), {lang: currentLocale(), maxPages, aiReferralsFile, failOn});
    return withLocale(report.locale, () => writeAndSummarize(report, values));
  });
}

// 색인 차단이나 의도와 다른 상태는 터미널에서도 건수보다 먼저 알 수 있게 한다.
const INDEXING_ALERTS = new Set(["unintended-block", "confirm-block", "intended-partial", "intended-but-open", "scope-unverified"]);
const MAX_ALERT_LINES = 10;
function indexingLines(pages) {
  // HTML 보고서처럼 HTTP 오류로 확인하지 못한 페이지도 알린다. 헤더가 없는 로컬 파일은 제외한다.
  const alerts = pages.filter(({ indexing }) => INDEXING_ALERTS.has(indexing?.verdict) ||
    (indexing?.verdict === "unverified" && indexing.httpStatus !== null && (indexing.httpStatus < 200 || indexing.httpStatus >= 300)));
  const lines = alerts.slice(0, MAX_ALERT_LINES).map((page) => `${describeIndexing(page.indexing, currentLocale()).title} — ${page.target}`);
  if (alerts.length > MAX_ALERT_LINES) lines.push(`… +${alerts.length - MAX_ALERT_LINES}`);
  return lines;
}

async function writeAndSummarize(report, values) {
  const { ciGate } = report;
  if (ciGate && values["fail-on-findings"]) {
    throw new Error(t("규칙별 게이트와 --fail-on-findings 중 하나만 지정하세요.", "Choose either a rule-specific gate or --fail-on-findings."));
  }
  if (values.format && !values.ci && !ciGate) {
    throw new Error(t("--format에는 --ci 또는 규칙별 게이트가 필요합니다.", "--format requires --ci or a rule-specific gate."));
  }
  const target = await publishReport(report, values.out);
  const legacy = legacyAuditResult(report.site);
  const ciMode = values.ci || ciGate;
  if (ciMode) {
    const result = ciGate ?? legacy;
    if (values.format === "json") console.log(JSON.stringify(result, null, 2));
    else console.log(ciMarkdown(result));
    console.error(`HTML ${join(target, "index.html")}\nJSON ${join(target, "report.json")}`);
  } else {
    printAuditSummary(report, target);
  }
  await notify(report, values, ciMode ? console.error : console.log);
  if (ciMode) {
    const { status } = ciGate ?? legacy;
    return status === "pass" ? 0 : status === "fail" ? 1 : 2;
  }
  if (legacy.status === "unverified") return 2;
  return values["fail-on-findings"] && legacy.status === "fail" ? 1 : 0;
}

function printAuditSummary(report, target) {
  const { pages } = report.site;
  const rows = report.searchPerformance?.rowCount ?? 0;
  const answers = report.ai.sampleSize;
  const sample = report.sample ? t("[예시 데이터] ", "[Sample data] ") : "";
  const summary = currentLocale() === "en"
    ? `Pages: ${pages.length} · Search Console rows: ${rows} · AI answers: ${answers}`
    : `페이지 ${pages.length}개 · Search Console ${rows}행 · AI 답변 ${answers}건`;
  console.log(`${sample}${summary}
HTML ${join(target, "index.html")}
JSON ${join(target, "report.json")}`);
  for (const line of summaryLines(report)) console.log(line);
  for (const line of indexingLines(pages)) console.log(line);
  if (report.aiReferrals) {
    const { totals, byEngine } = report.aiReferrals;
    console.log(t(`AI 유입 엔진 ${byEngine.length}개`, `AI referral engines: ${byEngine.length}`) +
      Object.entries(totals).map(([key, value]) => ` · ${referralMetric(key)} ${value}`).join(""));
  }
  if (report.site.crawl) console.log(crawlLines(report.site.crawl).join("\n"));
}

function legacyAuditResult({ pages, crawl, discoveryErrors }) {
  const findings = pages.flatMap(page => page.results.filter(finding => finding.level === "FAIL")
    .map(finding => ({ target: page.finalUrl ?? page.target, item: finding.item, detail: finding.detail })));
  for (const { url, status } of crawl?.brokenLinks ?? []) {
    findings.push({ target: url, item: t("깨진 내부 링크", "Broken internal link"), detail: `HTTP ${status}` });
  }
  if ((crawl?.startStatus ?? 0) >= 400) {
    findings.push({ target: crawl.start, item: t("크롤링 시작 URL", "Crawl start URL"), detail: `HTTP ${crawl.startStatus}` });
  }
  const auditError = discoveryErrors.length || pages.some(page => page.error) || (crawl && !pages.length && !findings.length);
  const status = auditError ? "unverified" : findings.length ? "fail" : "pass";
  return { status, findings, ...(auditError && { reason: "audit-error" }) };
}

function ciMarkdown({ status, rules, checks = [], findings = [], reason }) {
  const heading = t("CI 게이트", "CI gate");
  // Escape Markdown and HTML in targets and report evidence.
  const text = value => html(value).replace(/[\\`*_\[\]()~!|]/g, "\\$&").replace(/[\r\n]+/g, " ");
  const rows = [
    ...checks.map(check => `- \`${check.rule}\` **${check.status}** · ${text(check.target)} · \`${check.reason}\`${check.values.length ? ` · ${check.values.map(text).join(", ")}` : ""}`),
    ...findings.map(finding => `- ${text(finding.item)} · ${text(finding.target)} · ${text(finding.detail)}`),
  ];
  return [`## ${heading} · ${status}`, ...(reason ? [`\n\`${reason}\``] : []),
    ...(rules ? [`\n${t("규칙", "Rules")} · ${rules.map(rule => `\`${rule}\``).join(", ")}`] : []),
    ...(rows.length ? ["", ...rows] : []), ""].join("\n");
}

async function notify(report, values, log) {
  if (values["notify-discord"] || values["notify-slack"] || values["notify-telegram"]) {
    const notifyRes = await sendNotifications(report, {
      locale: currentLocale(),
      discord: values["notify-discord"],
      slack: values["notify-slack"],
      telegram: values["notify-telegram"],
      notifyOn: values["notify-on"] || "always",
    });
    if (!notifyRes.skipped) {
      const summaryLine = notifyRes.results.map(r => `${r.channel}:${r.ok ? "ok" : (r.error || r.status)}`).join(", ");
      log(t(`알림 전송: ${summaryLine}`, `Notifications: ${summaryLine}`));
    }
  }
}

if (isCliEntry(import.meta.url)) {
  main().then(code => { process.exitCode = code; }).catch(error => {
    console.error(error.message);
    process.exitCode = 2;
  });
}

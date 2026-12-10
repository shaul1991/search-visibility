#!/usr/bin/env node
import { t, currentLocale, withLocale } from "./locale.mjs";
import { link, mkdir, mkdtemp, readFile, rename, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { dirname, basename, join, relative, resolve } from "node:path";
import { isCliEntry } from "./cli-entry.mjs";
import { parseArgs } from "node:util";
import { referralMetric } from "./ai-referrals.mjs";
import { buildReport } from "./report-input.mjs";
import { describeIndexing } from "./index-status.mjs";
import { summaryLines } from "./report-sources.mjs";
import { auditHelp, findingHelpKey } from "./audit-help.mjs";
import { crawlLimit, crawlLines, crawlSite } from "./internal-crawl.mjs";
import { auditSite } from "./site-audit.mjs";
import { compareHistory, compareReports, renderComparison, renderHistory } from "./visibility-comparison.mjs";
import { serveMcp } from "./mcp.mjs";
import { sendNotifications } from "./notify.mjs";
import { renderReport, renderSavedReport } from "./visibility-report.mjs";
import { CI_RULES, CI_SEVERITIES, applyCiSeverity, checkCiRules, ciGateSarif, ciSiteFindings, scoreCiPages, validateMinScore } from "./ci-gate.mjs";
import { html } from "./report-html.mjs";
import { collectProbe } from "./probe.mjs";
import { parseGenerationTargets, generateGeoAssets } from "./generate-assets.mjs";
import { collectGenerationPages, writeGeneratedAssets } from "./generate-command.mjs";
import { analyzeCrawlerLogFiles } from "./crawler-logs-cli.mjs";
import { renderCrawlerLogReport } from "./crawler-logs.mjs";
import { githubAnnotations, localAuditTargets, writeCiWorkflow, writeMonitorWorkflow } from "./ci-workflow.mjs";
import { rememberReport } from "./mcp-local.mjs";
import { mergeReportInputs } from "./merge-input.mjs";

const help = () => (currentLocale() === "en" ? `Usage: node visibility.mjs <config.json|URL> [--out <new folder>] [--fail-on-findings] [--crawl [--max-pages n]] [--ai-referrals <file>] [--expect-excluded] [--lang en|ko]
       node visibility.mjs --url <URL> [--out <new folder>] [--fail-on-findings] [--crawl [--max-pages n]] [--ai-referrals <file>] [--expect-excluded] [--lang en|ko]
       node visibility.mjs --ai-referrals <file> [--out <new folder>] [--lang en|ko]
       node visibility.mjs init [config.json] [--lang en|ko]
       node visibility.mjs compare <before.report.json> <after.report.json> [--out <new folder>] [--lang en|ko]
       node visibility.mjs render <report.json> --output <new file.html>
       node visibility.mjs --compare <report.json> <report.json> [--html|--output <file.html>]
       node visibility.mjs <URL|directory> --generate [targets] [--format llms|jsonld|all] [--out-dir <directory>] [--site-url <URL>] [--robots-policy <policy>] [--force]
       node visibility.mjs --probe <prompts.json> [--facts <facts.json>] [--dry-run] [--max-requests <N>] [--out <new folder>]
       node visibility.mjs --parse-logs <file|glob> [--format nginx|clf|cloudflare-json|vercel] [--robots-file <file> --robots-url <URL>]
       node visibility.mjs --merge-signals <report.json> [--gsc <file>] [--ga4 <file>] [--rendered-html <file>] [--rendered-url <URL>] [--out <folder>|--output <file.html>]
       node visibility.mjs mcp [--lang en|ko]
Start an audit with an absolute HTTP(S) URL. init creates visibility.config.json by default.
--expect-excluded marks the audited URL as intentionally excluded from search.
--ci runs the existing FAIL gate when no rules are selected.
--fail-on <rules> overrides config failOn with comma-separated IDs: ${CI_RULES.join(", ")}.
--min-score <0–100> gates the score from the common CI rules.
--fail-on error|warning and --ci-format text|json|github-annotations use the deployment policy (default score 80, severity error).
--init-ci creates .github/workflows/search-visibility.yml without replacing an existing file.
--init-monitor creates .github/workflows/search-visibility-monitor.yml (scheduled audit, trend dashboard, optional alerts & probes) without replacing an existing file.
--probe --prompts <file> is equivalent to --probe <file>. --parse-logs and --generate accept --out to save an importable report.
--format <json|markdown|sarif> outputs a CI summary and still writes report files.
--output <new file.html> exports standalone HTML for an audit, a saved report or a comparison. Compare 3 or more reports for a history.
Config input paths are relative to the config file. --ai-referrals is relative to the current directory. Writes report.json and index.html.
Language: --lang overrides config locale. The default is ko.
The default output is a new folder under visibility-reports/ in the current directory.
Exit codes: 0 completed, 1 gate violation, 2 input, collection, write or unverified gate.` : `사용법: node visibility.mjs <설정.json|URL> [--out <새 폴더>] [--fail-on-findings] [--crawl [--max-pages n]] [--ai-referrals <file>] [--expect-excluded] [--lang en|ko]
        node visibility.mjs --url <URL> [--out <새 폴더>] [--fail-on-findings] [--crawl [--max-pages n]] [--ai-referrals <file>] [--expect-excluded] [--lang en|ko]
        node visibility.mjs --ai-referrals <파일> [--out <새 폴더>] [--lang en|ko]
        node visibility.mjs init [설정.json] [--lang en|ko]
        node visibility.mjs compare <변경전.report.json> <변경후.report.json> [--out <새 폴더>] [--lang en|ko]
        node visibility.mjs render <report.json> --output <새 파일.html>
        node visibility.mjs --compare <report.json> <report.json> [--html|--output <파일.html>]
        node visibility.mjs <URL|디렉터리> --generate [대상] [--format llms|jsonld|all] [--out-dir <디렉터리>] [--site-url <URL>] [--robots-policy <정책>] [--force]
        node visibility.mjs --probe <prompts.json> [--facts <facts.json>] [--dry-run] [--max-requests <N>] [--out <새 폴더>]
        node visibility.mjs --parse-logs <파일|glob> [--format nginx|clf|cloudflare-json|vercel] [--robots-file <파일> --robots-url <URL>]
        node visibility.mjs --merge-signals <report.json> [--gsc <파일>] [--ga4 <파일>] [--rendered-html <파일>] [--rendered-url <URL>] [--out <폴더>|--output <파일.html>]
        node visibility.mjs mcp [--lang en|ko]
HTTP(S) 절대 URL을 입력하면 해당 URL에서 점검을 시작합니다. init의 기본 파일은 visibility.config.json입니다.
--expect-excluded는 점검하는 URL을 의도적으로 검색에서 제외한 페이지로 지정합니다.
--ci는 선택한 규칙이 없을 때 기존 FAIL 게이트를 실행합니다.
--fail-on <규칙>은 쉼표로 구분한 ID로 설정의 failOn을 재정의합니다: ${CI_RULES.join(", ")}.
--min-score <0–100>은 공통 CI 규칙 점수에 임계값을 적용합니다.
--fail-on error|warning과 --ci-format text|json|github-annotations는 배포 정책을 적용합니다. 기본 점수는 80, 심각도는 error입니다.
--init-ci는 기존 파일을 덮어쓰지 않고 .github/workflows/search-visibility.yml을 생성합니다.
--init-monitor는 기존 파일을 덮어쓰지 않고 주간 모니터링·추이 대시보드 워크플로(.github/workflows/search-visibility-monitor.yml)를 생성합니다.
--probe --prompts <파일>은 --probe <파일>과 같습니다. --parse-logs와 --generate에 --out을 지정하면 가져오기용 보고서를 저장합니다.
--format <json|markdown|sarif>는 CI 요약을 출력하고 보고서 파일도 생성합니다.
--output <새 파일.html>은 점검·저장 보고서·비교를 단일 HTML로 내보냅니다. 보고서 3개 이상 비교 시 추이를 표시합니다.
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

export async function collectReport(configFile, { lang, maxPages, aiReferralsFile, failOn, minScore } = {}) {
  return withLocale(lang ?? "ko", async () => {
    const config = await readJson(configFile);
    return collectFrom(config, dirname(resolve(configFile)), { lang, maxPages, aiReferralsFile, failOn, minScore });
  });
}

// 설정의 파일 경로는 설정 파일 위치를 기준으로 읽는다.
function collectFrom(config, baseDir, { lang, maxPages, aiReferralsFile, failOn, minScore, localAudit = false }) {
  return buildReport(config, {
    lang,
    failOn,
    minScore,
    readText: (file) => readText(resolve(baseDir, file)),
    readJson: (file) => readJson(resolve(baseDir, file)),
    referrals: aiReferralsFile,
    audit: async () => {
      if (maxPages !== undefined && (!Array.isArray(config.targets) || config.targets.length !== 1)) {
        throw new Error(t("--crawl에는 targets에 시작 URL 하나가 필요합니다.", "--crawl requires one start URL in targets."));
      }
      const crawlScope = maxPages === undefined ? undefined : await crawlSite(config.targets[0], maxPages, { sitemap: config.sitemap,
        expectIndexable: config.expectIndexable ?? false, intentionallyExcluded: config.intentionallyExcluded });
      const site = await auditSite({targets: config.targets, sitemap: config.sitemap, limit: config.limit, expectIndexable: config.expectIndexable, intentionallyExcluded: config.intentionallyExcluded, baseDir, crawlScope});
      if (crawlScope) site.crawl = crawlScope.report;
      if (localAudit) {
        for (const page of site.pages.filter(page => !page.error)) {
          page.ciScope = "local-html";
          const htmlRules = checkCiRules({ indexing: { ...page.indexing, headersObserved: true }, canonical: page.canonical });
          page.ciRules = {
            ...htmlRules,
            "blocked-ai-bots": { status: "skipped", reason: "local-html-only", values: [] },
          };
          page.ciScore = scoreCiPages([page]);
        }
      }
      return site;
    },
  });
}

async function publishReport(report, requestedPath, render = renderReport, probeConfig) {
  const files = [["report.json", JSON.stringify(report, null, 2) + "\n"], ["index.html", render(report)]];
  if (probeConfig) files.push(["observations.config.json", JSON.stringify(probeConfig, null, 2) + "\n"]);
  const parent = requestedPath ? dirname(resolve(requestedPath)) : resolve("visibility-reports");
  await mkdir(parent, {recursive: true});
  const temp = await mkdtemp(join(parent, ".visibility-"));
  const target = requestedPath ? resolve(requestedPath) : join(parent, report.generatedAt.replace(/:/g, "-") + "-" + basename(temp).slice(-6));
  let reserved = false;
  const published = [];
  try {
    for (const [name, contents] of files) await writeFile(join(temp, name), contents);
    // 같은 이름의 사용자 파일과 이전 보고서는 보존한다.
    await mkdir(target);
    reserved = true;
    for (const [name] of files) {
      const output = join(target, name);
      await rename(join(temp, name), output);
      published.push(output);
    }
    if (report.site && report.ai) await rememberReport(join(target, "report.json"));
    return target;
  } catch (error) {
    for (const output of published) await rm(output, {force: true});
    if (reserved) await rmdir(target).catch(() => {});
    if (error.code === "EEXIST") throw new Error((currentLocale() === "en" ? `Output already exists. Choose a new folder: ${target}` : `출력 경로가 이미 있습니다. 새 폴더 이름을 지정하세요: ${target}`));
    throw error;
  } finally {
    await rm(temp, {recursive: true, force: true});
  }
}

async function writeStandalone(path, contents) {
  if (!/\.html?$/i.test(path)) throw new Error(t("--output에는 HTML 파일 경로가 필요합니다.", "--output requires an HTML file path."));
  const target = resolve(path);
  await mkdir(dirname(target), { recursive: true });
  const temp = await mkdtemp(join(dirname(target), ".visibility-"));
  try {
    const file = join(temp, "index.html");
    await writeFile(file, contents);
    await link(file, target);
  } catch (error) {
    if (error.code === "EEXIST") {
      throw new Error(t(`출력 파일이 이미 있습니다. ${target}`, `Output file already exists. ${target}`));
    }
    throw error;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
  return target;
}

async function reportFiles(report, values, render = renderReport) {
  const branded = (values["brand-name"] || values["brand-logo"] || values["accent-color"])
    ? { ...report, branding: { brandName: values["brand-name"] || "", brandLogo: values["brand-logo"] || "", accentColor: values["accent-color"] || "" } }
    : report;
  if (values.output !== undefined) return `HTML ${await writeStandalone(values.output, render(branded))}`;
  const target = await publishReport(branded, values.out, render);
  return `HTML ${join(target, "index.html")}\nJSON ${join(target, "report.json")}`;
}

function requireMode(tokens, names) {
  if (tokens.some(token => token.kind === "option" && token.name !== "lang" && !names.includes(token.name))) {
    throw new Error(help());
  }
}

function policyOptions(option) {
  if (option === undefined) return {};
  const entries = option.split(",").map(pair => pair.split("=").map(value => value.trim()));
  if (entries.some(([role, decision, ...rest]) => !["search", "training", "grounding", "user"].includes(role) ||
      !["allow", "block"].includes(decision) || rest.length) || new Set(entries.map(([role]) => role)).size !== entries.length) {
    throw new Error(t("robots 정책을 search=allow,training=block 형태로 지정하세요.", "Use robots policy entries such as search=allow,training=block."));
  }
  return Object.fromEntries(entries);
}

async function runExpansion(values, positionals, tokens) {
  const actions = ["generate", "probe", "parse-logs", "merge-signals"].filter(key => values[key] !== undefined);
  if (actions.length > 1) throw new Error(help());
  if (values.generate !== undefined) {
    requireMode(tokens, ["generate", "out-dir", "site-url", "robots-policy", "force", "max-pages", "format", "out"]);
    if (positionals.length !== 1) throw new Error(help());
    const formats = { llms: "llms.txt,llms-full.txt", jsonld: "json-ld", all: "all" };
    const format = values.format === undefined ? undefined : formats[values.format];
    if (values.format !== undefined && (!format || values.generate)) throw new Error(help());
    const targets = parseGenerationTargets(format ?? (values.generate || "all"));
    const robotsPolicy = policyOptions(values["robots-policy"]);
    const source = await collectGenerationPages(positionals[0], { siteUrl: values["site-url"], maxPages: crawlLimit(true, values["max-pages"]) });
    const result = generateGeoAssets({ targets, robotsPolicy, ...source });
    result.warnings.unshift(...(source.warnings ?? []));
    const files = await writeGeneratedAssets(result, values["out-dir"] ?? (values.generate ? "visibility-assets" : "search-visibility-patches"), { force: values.force });
    if (values.out !== undefined) {
      const report = await buildReport({ geoAssets: result }, { lang: currentLocale() });
      console.error(`JSON ${join(await publishReport(report, values.out), "report.json")}`);
    }
    console.log(JSON.stringify({ ...result, files }, null, 2));
    return 0;
  }
  if (values.probe !== undefined) {
    requireMode(tokens, ["probe", "prompts", "facts", "dry-run", "max-requests", "out"]);
    if (positionals.length || (values.probe && values.prompts) || !(values.probe || values.prompts)) throw new Error(help());
    const config = await readJson(values.probe || values.prompts);
    const facts = values.facts === undefined ? config?.facts : await readJson(values.facts);
    const result = await collectProbe({ ...config, facts }, { dryRun: values["dry-run"],
      maxRequests: values["max-requests"] === undefined ? undefined : Number(values["max-requests"]),
      onPlan: plan => console.error(t("프로브 요청 계획", "Probe request plan"), JSON.stringify(plan)) });
    if (!result.config) {
      console.log(JSON.stringify(result.plan, null, 2));
      return 0;
    }
    const report = await buildReport(result.config, { lang: currentLocale() });
    const path = await publishReport(report, values.out, renderReport, { ...result.config, locale: currentLocale() });
    printAuditSummary(report, `HTML ${join(path, "index.html")}\nJSON ${join(path, "report.json")}`);
    console.log(`Observations ${join(path, "observations.config.json")}`);
    return report.ai.sampleSize ? 0 : 2;
  }
  if (values["parse-logs"] !== undefined) {
    requireMode(tokens, ["parse-logs", "format", "robots-file", "robots-url", "output", "out"]);
    if (positionals.length || Boolean(values["robots-file"]) !== Boolean(values["robots-url"])) throw new Error(help());
    const robots = values["robots-file"] ? { url: values["robots-url"], text: await readText(values["robots-file"]) } : undefined;
    const report = await analyzeCrawlerLogFiles(values["parse-logs"], { format: values.format, robots });
    if (values.output !== undefined) {
      console.error(`HTML ${await writeStandalone(values.output, renderCrawlerLogReport(report, { locale: currentLocale() }))}`);
    }
    if (values.out !== undefined) {
      const saved = await buildReport({ botLogs: report }, { lang: currentLocale() });
      console.error(`JSON ${join(await publishReport(saved, values.out), "report.json")}`);
    }
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  if (values["merge-signals"] !== undefined) {
    requireMode(tokens, ["merge-signals", "gsc", "ga4", "ga4-origin", "rendered-html", "rendered-url", "static-html", "out", "output"]);
    if (positionals.length || (values["static-html"] && !values["rendered-html"]) ||
        (values.out !== undefined && values.output !== undefined)) throw new Error(help());
    const report = await mergeReportInputs({
      auditReportPath: values["merge-signals"], gscDataPath: values.gsc, ga4DataPath: values.ga4, ga4Origin: values["ga4-origin"],
      renderedHtmlPath: values["rendered-html"], renderedUrl: values["rendered-url"], staticHtmlPath: values["static-html"],
    }, readText);
    const localized = { ...report, locale: values.lang ?? report.locale ?? currentLocale() };
    console.log(await reportFiles(localized, values));
    return 0;
  }
  return null;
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
  const argv = process.argv.slice(2);
  const args = argv.map((arg, index) => ["--generate", "--probe"].includes(arg) &&
    (argv[index + 1] === undefined || argv[index + 1].startsWith("-")) ? arg + "=" : arg);
  const {values, positionals, tokens} = parseArgs({args, allowPositionals:true, tokens:true, options:{
    "ai-referrals":{type:"string"}, "expect-excluded":{type:"boolean"}, crawl:{type:"boolean"}, "max-pages":{type:"string"}, out:{type:"string"}, url:{type:"string"}, lang:{type:"string"}, "fail-on-findings":{type:"boolean"},
    "notify-discord":{type:"string"}, "notify-slack":{type:"string"}, "notify-telegram":{type:"string"}, "notify-on":{type:"string"},
    ci:{type:"boolean"}, "fail-on":{type:"string"}, "min-score":{type:"string"}, format:{type:"string"}, output:{type:"string"},
    generate:{type:"string"}, "out-dir":{type:"string"}, "site-url":{type:"string"}, "robots-policy":{type:"string"}, force:{type:"boolean"},
    probe:{type:"string"}, "dry-run":{type:"boolean"}, "max-requests":{type:"string"},
    prompts:{type:"string"}, facts:{type:"string"}, html:{type:"boolean"}, compare:{type:"boolean"},
    "init-ci":{type:"boolean"}, "init-monitor":{type:"boolean"}, "ci-format":{type:"string"}, severity:{type:"string"},
    "brand-name":{type:"string"}, "brand-logo":{type:"string"}, "accent-color":{type:"string"},
    "parse-logs":{type:"string"}, "robots-file":{type:"string"}, "robots-url":{type:"string"},
    "merge-signals":{type:"string"}, gsc:{type:"string"}, ga4:{type:"string"}, "ga4-origin":{type:"string"},
    "rendered-html":{type:"string"}, "rendered-url":{type:"string"}, "static-html":{type:"string"},
    help:{type:"boolean", short:"h"},
  }});
  return withLocale(values.lang ?? "ko", async () => {
    if (values.help) {
      console.log(help());
      return 0;
    }
    if (values["init-ci"]) {
      requireMode(tokens, ["init-ci"]);
      if (positionals.length) throw new Error(help());
      console.log(await writeCiWorkflow());
      return 0;
    }
    if (values["init-monitor"]) {
      requireMode(tokens, ["init-monitor"]);
      if (positionals.length) throw new Error(help());
      console.log(await writeMonitorWorkflow(undefined, { lang: values.lang ?? "en" }));
      return 0;
    }
    if (values.prompts !== undefined && values.probe === undefined) values.probe = "";
    for (const name of ["ci", "fail-on", "min-score", "format", "output", "generate", "probe", "parse-logs", "out-dir",
      "site-url", "robots-policy", "force", "prompts", "facts", "dry-run", "max-requests", "robots-file", "robots-url", "init-ci", "init-monitor", "ci-format", "html", "compare",
      "brand-name", "brand-logo", "accent-color",
      "merge-signals", "gsc", "ga4", "ga4-origin", "rendered-html", "rendered-url", "static-html", "severity"]) {
      if (tokens.filter(token => token.kind === "option" && token.name === name).length > 1) {
        throw new Error(t(`--${name}은 한 번만 지정하세요.`, `Specify --${name} only once.`));
      }
    }
    const expansion = await runExpansion(values, positionals, tokens);
    if (expansion !== null) return expansion;
    if (["out-dir", "site-url", "robots-policy", "force", "facts", "dry-run", "max-requests", "robots-file", "robots-url",
      "gsc", "ga4", "ga4-origin", "rendered-html", "rendered-url", "static-html"].some(key => values[key] !== undefined) ||
        (values.out !== undefined && values.output !== undefined)) throw new Error(help());
    if (values.compare) {
      if (positionals[0] === "compare") throw new Error(help());
      positionals.unshift("compare");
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
    const severity = CI_SEVERITIES.includes(values["fail-on"]) ? values["fail-on"] : undefined;
    if (values.severity !== undefined && (severity || !CI_SEVERITIES.includes(values.severity))) throw new Error(help());
    values.severity ??= severity ?? (values["ci-format"] !== undefined ? "error" : undefined);
    const failOn = severity ? undefined : values["fail-on"]?.split(",").map(rule => rule.trim());
    const format = values.format;
    if (values["ci-format"] !== undefined && (format !== undefined || !["text", "json", "github-annotations"].includes(values["ci-format"]))) {
      throw new Error(t("--ci-format에는 text, json, github-annotations 중 하나를 지정하세요.", "Choose text, json or github-annotations for --ci-format without --format."));
    }
    const minimum = values["min-score"];
    const minScore = minimum === undefined ? (values.severity ? 80 : undefined) : validateMinScore(/^\d{1,3}$/.test(minimum) ? Number(minimum) : NaN);
    if (format !== undefined && !["json", "markdown", "sarif"].includes(format)) {
      throw new Error(t("--format에는 json, markdown, sarif 중 하나를 지정하세요.", "Choose json, markdown or sarif for --format."));
    }
    const ciOptions = values.ci || failOn !== undefined || minScore !== undefined || format !== undefined;
    const [input, configPath] = positionals;
    if (values.html && values.output === undefined && values.out === undefined) {
      values.output = input === "compare" ? "comparison.html" : "report.html";
    }
    if (input === "mcp") {
      if (positionals.length !== 1 || tokens.some(token => token.kind === "option" && token.name !== "lang")) {
        throw new Error(help());
      }
      return serveMcp();
    }
    const excluded = values["expect-excluded"];
    if (input === "render") {
      requireMode(tokens, ["output", "html"]);
      if (positionals.length !== 2 || values.output === undefined) throw new Error(help());
      const report = await readJson(configPath);
      console.log(`HTML ${await writeStandalone(values.output, renderSavedReport(report, values.lang))}`);
      return 0;
    }
    if (input === "compare") {
      if (ciOptions || positionals.length < 3 || positionals.length > 11 || values.url !== undefined || values["fail-on-findings"] !== undefined || maxPages !== undefined || aiReferralsFile !== undefined || excluded) {
        throw new Error(help());
      }
      const inputs = await Promise.all(positionals.slice(1).map(readJson));
      const history = inputs.length > 2;
      const report = history ? compareHistory(inputs) : compareReports(...inputs);
      const files = await reportFiles(report, values, history ? renderHistory : renderComparison);
      console.log(t("전후 비교 보고서를 생성했습니다.", "Created before-and-after comparison.") +
        `\n${files}`);
      for (const { message } of report.notCompared ?? []) console.log(message);
      return 0;
    }
    if (input === "init") {
      if (ciOptions || positionals.length > 2 || values.url !== undefined || values.out !== undefined || values.output !== undefined || values["fail-on-findings"] !== undefined || maxPages !== undefined || aiReferralsFile !== undefined || excluded) {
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
    if (url === undefined && input !== undefined) {
      const absolute = resolve(input);
      if ((await stat(absolute)).isDirectory()) {
        if (maxPages !== undefined) throw new Error(t("--crawl에는 HTTP(S) URL이 필요합니다.", "--crawl requires an HTTP(S) URL."));
        const { targets, root } = await localAuditTargets(absolute);
        const cwd = process.cwd();
        const projectTargets = targets.map(target => relative(cwd, join(root, target)));
        const report = await collectFrom({ targets: projectTargets, limit: 100, expectIndexable: true }, cwd,
          { lang: currentLocale(), minScore, failOn, aiReferralsFile, localAudit: true });
        return writeAndSummarize(report, values);
      }
      if (values.output !== undefined && !ciOptions && maxPages === undefined && aiReferralsFile === undefined && !values["fail-on-findings"]) {
        const saved = await readJson(absolute);
        if (saved?.schemaVersion === 1 && saved.site && saved.ai) {
          console.log(`HTML ${await writeStandalone(values.output, renderSavedReport(saved, values.lang))}`);
          return 0;
        }
      }
    }
    // 의도적 제외는 지정한 URL에만 적용하고, 함께 발견한 다른 페이지는 색인 대상으로 점검한다.
    const urlConfig = url === undefined ? {} : {targets: [url], expectIndexable: true, ...(excluded && {intentionallyExcluded: [url]})};
    const report = url === undefined && input !== undefined
      ? await collectReport(input, {lang: values.lang, maxPages, aiReferralsFile, failOn, minScore})
      : await collectFrom(urlConfig, process.cwd(), {lang: currentLocale(), maxPages, aiReferralsFile, failOn, minScore});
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
  if (values.format === "sarif" && !ciGate) {
    throw new Error(t("SARIF에는 규칙별 또는 점수 게이트가 필요합니다.", "SARIF requires a rule or score gate."));
  }
  const legacy = legacyAuditResult(report.site, values.severity === "warning");
  const ciMode = values.ci || ciGate || values.severity;
  const result = values.severity
    ? applyCiSeverity(ciGate, legacy.findings, values.severity, legacy.status === "unverified") : ciGate ?? legacy;
  const { status } = result;
  const files = await reportFiles(values.severity ? { ...report, ciGate: result } : report, values);
  if (ciMode) {
    if (values.format === "sarif") console.log(JSON.stringify(ciGateSarif(result), null, 2));
    else if (values.format === "json" || values["ci-format"] === "json") console.log(JSON.stringify(result, null, 2));
    else if (values["ci-format"] === "github-annotations") {
      const annotations = [
        ...legacy.findings,
        ...(ciGate?.checks ?? []).filter(check => check.status === "fail")
          .map(check => ({ item: check.rule, target: check.target, detail: [check.reason, ...check.values].join(" · ") })),
      ];
      if (ciGate?.scoreStatus === "fail") annotations.push({ item: t("최소 CI 점수 미달", "CI score below minimum"), detail: `${ciGate.score.value} < ${ciGate.minScore}` });
      if (status === "unverified") annotations.push({ item: t("CI 판정 미확인", "CI result unverified"), detail: ciGate?.reason ?? legacy.reason });
      for (const line of githubAnnotations(annotations)) console.log(line);
    }
    else console.log(ciMarkdown(result));
    console.error(files);
  } else {
    printAuditSummary(report, files);
  }
  await notify(report, values, ciMode ? console.error : console.log);
  if (ciMode) {
    return status === "pass" ? 0 : status === "fail" ? 1 : 2;
  }
  if (legacy.status === "unverified") return 2;
  return values["fail-on-findings"] && legacy.status === "fail" ? 1 : 0;
}

function printAuditSummary(report, files) {
  const { pages } = report.site;
  const rows = report.searchPerformance?.rowCount ?? 0;
  const answers = report.ai.sampleSize;
  const sample = report.sample ? t("[예시 데이터] ", "[Sample data] ") : "";
  const summary = currentLocale() === "en"
    ? `Pages: ${pages.length} · Search Console rows: ${rows} · AI answers: ${answers}`
    : `페이지 ${pages.length}개 · Search Console ${rows}행 · AI 답변 ${answers}건`;
  console.log(`${sample}${summary}\n${files}`);
  for (const line of summaryLines(report)) console.log(line);
  for (const line of indexingLines(pages)) console.log(line);
  if (report.aiReferrals) {
    const { totals, byEngine } = report.aiReferrals;
    console.log(t(`AI 유입 엔진 ${byEngine.length}개`, `AI referral engines: ${byEngine.length}`) +
      Object.entries(totals).map(([key, value]) => ` · ${referralMetric(key)} ${value}`).join(""));
  }
  if (report.site.crawl) console.log(crawlLines(report.site.crawl).join("\n"));
}

function legacyAuditResult(site, includeWarnings = false) {
  const { pages, crawl, discoveryErrors } = site;
  const findings = ciSiteFindings(site).filter(({ level }) => level === "FAIL" || (includeWarnings && level === "WARN"));
  for (const { url, status } of crawl?.brokenLinks ?? []) {
    findings.push({ target: url, item: t("깨진 내부 링크", "Broken internal link"), detail: `HTTP ${status}`, level: "FAIL", checkId: "crawl-links" });
  }
  if ((crawl?.startStatus ?? 0) >= 400) {
    findings.push({ target: crawl.start, item: t("크롤링 시작 URL", "Crawl start URL"), detail: `HTTP ${crawl.startStatus}`, level: "FAIL", checkId: "access" });
  }
  const auditError = discoveryErrors.length || pages.some(page => page.error) || (crawl && !pages.length && !findings.length);
  const status = auditError ? "unverified" : findings.length ? "fail" : "pass";
  return { status, findings, ...(auditError && { reason: "audit-error" }) };
}

function ciMarkdown({ status, rules, checks = [], findings = [], reason, score, minScore, severity }) {
  const heading = t("CI 게이트", "CI gate");
  // Escape Markdown and HTML in targets and report evidence.
  const text = value => html(value).replace(/[\\`*_\[\]()~!|]/g, "\\$&").replace(/[\r\n]+/g, " ");
  const rows = [
    ...checks.map(check => `- \`${check.rule}\` **${check.status}** · ${text(check.target)} · \`${check.reason}\`${check.values.length ? ` · ${check.values.map(text).join(", ")}` : ""}`),
    ...findings.map(finding => `- ${text(finding.item)} · ${text(finding.target)} · ${text(finding.detail)} · \`${findingHelpKey(finding)}\``),
  ];
  const helpKeys = new Set([
    "ci-gate", status, ...(minScore !== undefined ? ["ci-score"] : []), ...(severity ? ["ci-severity"] : []),
    ...(rules ?? []), ...checks.map(check => check.status), ...findings.map(findingHelpKey),
  ]);
  const explanation = [...helpKeys].map(key => `- \`${key}\` · ${text(auditHelp(key, currentLocale()).text)}`);
  return [`## ${heading} · ${status}`, ...(reason ? [`\n\`${reason}\``] : []),
    ...(rules?.length ? [`\n${t("규칙", "Rules")} · ${rules.map(rule => `\`${rule}\``).join(", ")}`] : []),
    ...(minScore !== undefined ? [`\n${t("CI 점수 / 통과 기준", "CI score / minimum")} · ${score.value ?? "—"} / ${minScore}`] : []),
    ...(rows.length ? ["", ...rows] : []),
    "", t("### 항목별 도움말", "### Check help"), ...explanation, ""].join("\n");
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

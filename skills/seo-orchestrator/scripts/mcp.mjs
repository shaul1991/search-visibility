import { runLab } from "./visibility-lab.mjs";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { currentLocale, t } from "./locale.mjs";
import { VERSION } from "./version.mjs";
import { analyzeObservations } from "./observations.mjs";
import { buildReport } from "./report-input.mjs";
import { run } from "./seo-check.mjs";
import { auditSite, PAGE_BYTES, TIMEOUT_MS } from "./site-audit.mjs";
import { compareHistory, compareReports } from "./visibility-comparison.mjs";
import { CI_RULES, CI_SEVERITIES, applyCiSeverity, ciGateSarif, ciPageFindings, ciSiteFindings, evaluateCiGate, evaluateSiteCiGate, scoreCiPages, scoreCiSite, validateCiRules } from "./ci-gate.mjs";
import { renderSavedReport } from "./visibility-report.mjs";
import { generateGeoAssets, GENERATION_HTML_BYTES, GENERATION_TARGETS, pageEvidenceFromHtml } from "./generate-assets.mjs";
import { collectGenerationPages } from "./generate-command.mjs";
import { analyzeCrawlerLog, LOG_FORMATS } from "./crawler-logs.mjs";
import { collectProbe } from "./probe.mjs";
import { crawlSite } from "./internal-crawl.mjs";
import { dirname, join, relative } from "node:path";
import { ECOSYSTEM_GOALS, ecosystemPrompt, ecosystemPrompts } from "./mcp-ecosystem.mjs";
import { checkEcosystem, ecosystemResources, projectPath, readEcosystemResource, readProjectText, rememberReport, writeProjectJson } from "./mcp-local.mjs";
import { analyzeCrawlerLogFiles } from "./crawler-logs-cli.mjs";
import { writeGeneratedAssets } from "./generate-command.mjs";
import { mergeReportInputs } from "./merge-input.mjs";

const versions = ["2025-11-25", "2025-06-18"];
const object = { type: "object" };
const string = { type: "string" };
const url = { type: "string", pattern: "^https?://", format: "uri" };
const boolean = { type: "boolean" };
const array = (items, maxItems) => ({ type: "array", items, maxItems });
const failOnSchema = { ...array({ type: "string", enum: CI_RULES }, CI_RULES.length), minItems: 1, uniqueItems: true,
  description: "Optional CI gate rules. ciGate reports pass, fail or unverified using audit evidence." };
const minScoreSchema = { type: "integer", minimum: 0, maximum: 100 };
const severitySchema = { type: "string", enum: CI_SEVERITIES };
const data = { anyOf: [string, object, array(object, 50000)] };
const records = { anyOf: [object, array(object, 100)] };
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

function tool(name, description, required, properties, runTool, openWorldHint = false, readOnlyHint = true) {
  return {
    definition: {
      name, description, inputSchema: { type: "object", required, properties, additionalProperties: false },
      annotations: { readOnlyHint, openWorldHint },
    },
    runTool,
  };
}

const MAX_FILE_BYTES = 16 * 1024 * 1024;
const isWebAddress = (value) => typeof value === "string" && matches(value, url);

// 명령행 설정과 같은 형식을 받고, 파일 내용은 files에서 읽는다. 서버의 파일은 읽지 않는다.
function reportFromInline({ config, files = {} }) {
  for (const [name, content] of Object.entries(files)) {
    if (typeof content !== "string" || Buffer.byteLength(content) > MAX_FILE_BYTES) {
      throw new Error(t(`files.${name}에는 16 MiB 이하의 문자열이 필요합니다.`, `files.${name} must be a string of at most 16 MiB.`));
    }
  }
  const readText = async (name) => {
    if (!Object.hasOwn(files, name)) throw new Error(t(`files에 ${name}의 내용이 필요합니다.`, `files must include the content of ${name}.`));
    return files[name];
  };
  return buildReport(config, {
    lang: config.locale === undefined ? currentLocale() : undefined,
    readText,
    readJson: async (name) => {
      const content = await readText(name);
      try { return JSON.parse(content.replace(/^\uFEFF/, "")); }
      catch (error) { throw new Error(t(`JSON 형식 오류 (${name}): ${error.message}`, `Invalid JSON (${name}): ${error.message}`)); }
    },
    audit: () => {
      const addresses = [config.targets ?? [], config.intentionallyExcluded ?? []];
      if (!addresses.every((list) => Array.isArray(list) && list.every(isWebAddress)) || (config.sitemap !== undefined && !isWebAddress(config.sitemap))) {
        throw new Error(t("targets, sitemap, intentionallyExcluded에는 HTTP(S) URL만 지정할 수 있습니다.", "targets, sitemap and intentionallyExcluded accept HTTP(S) URLs only."));
      }
      return auditSite({ targets: config.targets, sitemap: config.sitemap, limit: config.limit, expectIndexable: config.expectIndexable, intentionallyExcluded: config.intentionallyExcluded });
    },
  });
}

const tools = new Map([
  tool("audit_url", "Audit one HTTP(S) page for technical SEO, indexing, image alt text and image-only content, llms.txt and robots.txt crawler rules, including Kimi search, user requests and training. DeepSeek crawler access cannot be assessed from robots.txt. Set expectIndexable for a page meant for search or expectExcluded for a page intentionally kept out of search; without either, noindex is reported for confirmation. Sitemaps, counterpart pages and titles or descriptions shared with other pages are not checked (use audit_site).", ["url"],
    { url, expectIndexable: boolean, expectExcluded: boolean, failOn: failOnSchema, minScore: minScoreSchema, severity: severitySchema, sarif: boolean }, async args => {
      if (args.expectIndexable && args.expectExcluded) throw new Error(t("expectIndexable과 expectExcluded 중 하나만 지정하세요.", "Set only one of expectIndexable and expectExcluded."));
      const rules = args.failOn === undefined ? undefined : validateCiRules(args.failOn);
      const minScore = args.minScore ?? (args.severity ? 80 : undefined);
      if (args.sarif && !rules && minScore === undefined) throw new Error(t("SARIF에는 CI 게이트가 필요합니다.", "SARIF requires a CI gate."));
      const page = await run(args.url, { expectIndexable: args.expectIndexable, expectExcluded: args.expectExcluded, network: { maxBytes: PAGE_BYTES, signal: AbortSignal.timeout(TIMEOUT_MS) } });
      const pages = [{ ...page, target: page.finalUrl ?? page.target }];
      if (rules || minScore !== undefined) page.ciGate = evaluateCiGate(rules ?? [], pages, { score: scoreCiPages(pages), minScore });
      if (args.severity) page.ciGate = applyCiSeverity(page.ciGate, ciPageFindings(page), args.severity);
      if (args.sarif) page.sarif = ciGateSarif(page.ciGate);
      return page;
    }, true),
  tool("audit_site", "Audit HTTP(S) targets and discover pages from their sitemap or an explicit sitemap URL. Indexable pages of the same site that share a title or description get a warning listing the other pages. Set crawl to follow internal links from one target and return crawl topology and observed readiness signals. With crawl, only the start page gets the full page checks, so shared titles and descriptions are not compared.", [],
    { targets: array(url, 100), sitemap: url, limit: { type: "integer", minimum: 1, maximum: 100 }, expectIndexable: boolean,
      intentionallyExcluded: array(url, 100), failOn: failOnSchema, minScore: minScoreSchema, severity: severitySchema, sarif: boolean, crawl: boolean,
      maxPages: { type: "integer", minimum: 1, maximum: 100 } },
    async args => {
      if (!args.targets?.length && !args.sitemap) throw new Error(t("targets 또는 sitemap을 지정하세요.", "Provide targets or sitemap."));
      const rules = args.failOn === undefined ? undefined : validateCiRules(args.failOn);
      const minScore = args.minScore ?? (args.severity ? 80 : undefined);
      if (args.sarif && !rules && minScore === undefined) throw new Error(t("SARIF에는 CI 게이트가 필요합니다.", "SARIF requires a CI gate."));
      if (args.maxPages !== undefined && !args.crawl) throw new Error(t("maxPages에는 crawl이 필요합니다.", "maxPages requires crawl."));
      if (args.crawl && args.targets?.length !== 1) throw new Error(t("crawl에는 targets에 시작 URL 하나가 필요합니다.", "crawl requires one start URL in targets."));
      const crawlScope = args.crawl ? await crawlSite(args.targets[0], args.maxPages ?? 40, {
        expectIndexable: args.expectIndexable ?? false, intentionallyExcluded: args.intentionallyExcluded, sitemap: args.sitemap,
      }) : undefined;
      const site = await auditSite({ ...args, crawlScope });
      if (crawlScope) site.crawl = crawlScope.report;
      site.score = scoreCiSite(site);
      if (rules || minScore !== undefined) site.ciGate = evaluateSiteCiGate(rules ?? [], site, minScore);
      if (args.severity) site.ciGate = applyCiSeverity(site.ciGate, ciSiteFindings(site), args.severity, site.ciGate.reason === "audit-error");
      if (args.sarif) site.sarif = ciGateSarif(site.ciGate);
      return site;
    }, true),
  tool("build_report", "Build a Search Visibility report.json from the CLI config settings, with each referenced file passed as text in files. Covers Search Console CSV, Google generative AI performance, Bing AI Performance, Naver Search Advisor, URL Inspection, AI answers and AI referrals, plus audits of HTTP(S) targets or a sitemap. Set config.failOn to evaluate a CI gate. Pass the result to compare_reports.", ["config"],
    { config: object, files: object }, reportFromInline, true),
  tool("compare_reports", "Compare two inline Search Visibility report.json objects (from build_report or the CLI). Changes are null, with reasons, when collection conditions differ or are not recorded. Inputs that are not compared are listed in notCompared.", ["before", "after"],
    { before: object, after: object }, ({ before, after }) => compareReports(before, after)),
  tool("compare_report_history", "Compare 2–10 Search Visibility reports in supplied order. Each adjacent pair respects the same comparison conditions.", ["reports"],
    { reports: array(object, 10) }, ({ reports }) => compareHistory(reports)),
  tool("visibility_lab", "Local optimization review. input accepts pages [{url,html,type?}], questions, brand, domains, competitors, competitorPages, observations, facts, officialFacts [{label,value,source,from,until?,region?,locale?}], reviewBefore, queryPages, conversions, reports, searchConsole CSV, before and after reports, change {target,control,date,hypothesis}. Returns candidates, drafts and measured changes. No publication.", ["input"], {input:object}, ({input})=>runLab(input)),
  tool("render_report", "Return self-contained HTML for a saved Search Visibility v1 report.", ["report"],
    { report: object, lang: { type: "string", enum: ["ko", "en"] } }, ({ report, lang }) => ({ html: renderSavedReport(report, lang) })),
  tool("generate_geo_assets", "Generate local-review drafts from a site URL or inline pages. Provide pages as objects with html, url, and optionally observed X-Robots-Tag lines in robotsHeaders. Provide robotsText for inline robots rules. robotsPolicy accepts search/training/grounding/user set to allow or block.", [],
    { url, pages: array(object, 100), targets: array({ type: "string", enum: GENERATION_TARGETS }, GENERATION_TARGETS.length),
      robotsText: string, robotsPolicy: object, maxPages: { type: "integer", minimum: 1, maximum: 100 } }, async args => {
      if (args.url !== undefined && args.pages !== undefined) throw new Error(t("url 또는 pages 중 하나만 지정하세요.", "Provide either url or pages."));
      if (Buffer.byteLength(args.robotsText ?? "") > MAX_FILE_BYTES) throw new Error(t("robotsText 크기가 상한을 초과합니다.", "robotsText exceeds the size limit."));
      const source = args.url ? await collectGenerationPages(args.url, { maxPages: args.maxPages }) : {
        pages: (args.pages ?? []).map(page => {
          if (!isWebAddress(page.url) || typeof page.html !== "string" || Buffer.byteLength(page.html) > GENERATION_HTML_BYTES) {
            throw new Error(t("pages에는 URL과 크기 상한 이하의 HTML이 필요합니다.", "Each inline page needs an HTTP(S) URL and HTML within the size limit."));
          }
          const { robotsHeaders } = page;
          if (robotsHeaders !== undefined && (!Array.isArray(robotsHeaders) || robotsHeaders.length > 128 ||
            robotsHeaders.some(line => typeof line !== "string" || Buffer.byteLength(line) > 16 * 1024))) {
            throw new Error(t("robotsHeaders에 관측한 X-Robots-Tag 헤더 문자열을 지정하세요.",
              "robotsHeaders must contain observed X-Robots-Tag header lines."));
          }
          return pageEvidenceFromHtml(page.html, page.url, { headersObserved: robotsHeaders !== undefined, robotsHeaders });
        }),
        robotsText: args.robotsText,
      };
      const result = generateGeoAssets({ ...args, ...source });
      result.warnings.unshift(...(source.warnings ?? []));
      return result;
    }, true),
  tool("probe_ai_answers", "Plan or collect paid AI search API observations with local environment keys. Dry run by default; execute=true makes provider calls. Review the plan and request limit before executing.", ["config"],
    { config: object, execute: boolean, maxRequests: { type: "integer", minimum: 1, maximum: 200 } }, async ({ config, execute, maxRequests }, signal) => {
      const result = await collectProbe(config, { dryRun: execute !== true, maxRequests, signal });
      if (result.config) result.report = await buildReport(result.config, { lang: currentLocale() });
      return result;
    }, true, false),
  tool("analyze_crawler_logs", "Summarize inline access logs locally. UA matches are unverified; historical 403 responses can be compared with the supplied robots snapshot.", ["text"],
    { text: string, format: { type: "string", enum: LOG_FORMATS }, robots: object }, ({ text, format, robots }) => {
      if (Buffer.byteLength(text) > MAX_FILE_BYTES) throw new Error(t("큰 로그 파일은 CLI에서 분석하세요.", "Use the CLI to analyze large log files."));
      return analyzeCrawlerLog(text, { format, robots });
    }),
  tool("analyze_observations", "Analyze recorded AI answers for brand mentions, citations and competitor gaps.", ["observations"],
    { brand: string, aliases: array(string, 100), domains: array(string, 100), ownedUrlPrefixes: array(string, 100),
      competitors: array({ ...object, description: "Each competitor has brand and optional aliases, domains and ownedUrlPrefixes." }, 100),
      observations: array({ ...object, description: "Each record has engine, query, observedAt, answer and sources (HTTP(S) URL array). Comparisons also need mode, locale, region and run (repetition number). status failed or no-answer records an attempt without answer and sources." }, 10000) }, analyzeObservations),
  tool("check_ecosystem", "Check project-local integration files and return opt-in MCP setup recipes without reading credential contents.", [],
    { projectDir: string, goal: { type: "string", enum: ECOSYSTEM_GOALS } }, checkEcosystem),
  tool("merge_external_signals", "Merge project-local GSC/GA4 exports or inline data and compare supplied rendered HTML. With an auditReportPath, write merged-report.json alongside it unless save=false. Supply a new outputPath to choose another project-local destination.", [],
    { auditReportPath: string, gscDataPath: string, ga4DataPath: string, renderedHtmlPath: string, staticHtmlPath: string,
      renderedUrl: url, ga4Origin: url, outputPath: string, save: boolean, report: object, gsc: data, ga4: data,
      rendered: records }, async args => {
      if (Boolean(args.auditReportPath) === Boolean(args.report) || (args.staticHtmlPath && !args.renderedHtmlPath)) {
        throw new Error(t("auditReportPath 또는 report 중 하나를 지정하세요.", "Provide one of auditReportPath or report."));
      }
      const report = await mergeReportInputs(args, readProjectText);
      const name = args.outputPath ?? (args.auditReportPath && join(dirname(args.auditReportPath), "merged-report.json"));
      if (!name || args.save === false) return { report };
      const outputPath = await writeProjectJson(name, report);
      await rememberReport(outputPath);
      return { report, outputPath };
    }, false, false),
  tool("generate_geo_patches", "Write review drafts to a project-local output folder. Existing files are preserved unless force=true. Use sourceDir with siteUrl for a local build, or supply a site URL.", ["outDir"],
    { url, sourceDir: string, siteUrl: url, outDir: string, force: boolean,
      targets: array({ type: "string", enum: GENERATION_TARGETS }, GENERATION_TARGETS.length), robotsPolicy: object,
      maxPages: { type: "integer", minimum: 1, maximum: 100 } }, async args => {
      if (Boolean(args.url) === Boolean(args.sourceDir)) throw new Error(t("url 또는 sourceDir 중 하나를 지정하세요.", "Provide one of url or sourceDir."));
      const input = args.url ?? await projectPath(args.sourceDir);
      const output = await projectPath(args.outDir, { create: true });
      const source = await collectGenerationPages(input, { siteUrl: args.siteUrl, maxPages: args.maxPages });
      const result = generateGeoAssets({ ...args, ...source });
      result.warnings.unshift(...(source.warnings ?? []));
      const files = await writeGeneratedAssets(result, output, { force: args.force });
      return { ...result, files: files.map(file => relative(process.cwd(), file)) };
    }, true, false),
  tool("parse_bot_logs", "Stream one project-local access log and optionally compare HTTP failures with a project-local robots.txt snapshot.", ["logPath"],
    { logPath: string, format: { type: "string", enum: LOG_FORMATS }, robotsFilePath: string, robotsUrl: url }, async args => {
      if (Boolean(args.robotsFilePath) !== Boolean(args.robotsUrl)) {
        throw new Error(t("robotsFilePath와 robotsUrl을 함께 지정하세요.", "Provide robotsFilePath and robotsUrl together."));
      }
      if (/[?*]/.test(args.logPath)) throw new Error(t("MCP 로그 분석에는 파일 하나를 지정하세요.", "Pass a single log file to MCP."));
      const robots = args.robotsFilePath ? { url: args.robotsUrl, text: await readProjectText(args.robotsFilePath) } : undefined;
      const path = await projectPath(args.logPath);
      return analyzeCrawlerLogFiles(path, { format: args.format, robots });
    }),
].map(entry => [entry.definition.name, entry]));

function matches(value, schema) {
  if (schema.anyOf) return schema.anyOf.some(choice => matches(value, choice));
  switch (schema.type) {
    case "object": return isObject(value);
    case "boolean": return typeof value === "boolean";
    case "integer": return Number.isInteger(value) && value >= schema.minimum && value <= schema.maximum;
    case "array": return Array.isArray(value) && value.length <= schema.maxItems && value.every(item => matches(item, schema.items));
    case "string": {
      if (typeof value !== "string" || (schema.enum && !schema.enum.includes(value))) return false;
      if (schema !== url) return true;
      if (!/^https?:\/\/[^/\\\s?#]/.test(value)) return false;
      try {
        const parsed = new URL(value);
        return Boolean(parsed.hostname) && !parsed.username && !parsed.password;
      } catch {
        return false;
      }
    }
  }
}

function validateArgs(args, schema) {
  if (schema.required.some(key => !Object.hasOwn(args, key))) {
    throw new Error(t(`필수 입력: ${schema.required.join(", ")}`, `Required arguments: ${schema.required.join(", ")}`));
  }
  for (const [key, value] of Object.entries(args)) {
    if (!Object.hasOwn(schema.properties, key) || !matches(value, schema.properties[key])) {
      throw new Error(t(`잘못된 도구 인수: ${key}`, `Invalid tool argument: ${key}`));
    }
  }
}

function rpcError(code, message) {
  return { error: { code, message } };
}

export async function serveMcp() {
  // 스킬 폴더만 따로 설치하면 package.json이 없다. --version과 같은 version.mjs 값을 쓴다.
  const version = VERSION;
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let initialized = false;
  let negotiated;

  async function handle(request, signal) {
    const { method, params } = request;
    if (params !== undefined && !isObject(params)) return rpcError(-32602, "Invalid params");
    if (method === "ping") return { result: {} };
    if (method === "initialize") {
      if (negotiated) return rpcError(-32600, "Already initialized");
      if (typeof params?.protocolVersion !== "string" || !isObject(params.capabilities) ||
          typeof params.clientInfo?.name !== "string" || typeof params.clientInfo?.version !== "string") {
        return rpcError(-32602, "Invalid initialization params");
      }
      negotiated = versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0];
      return { result: { protocolVersion: negotiated, capabilities: { tools: {}, resources: {}, prompts: {} }, serverInfo: { name: "search-visibility", version } } };
    }
    if (!initialized) return rpcError(-32000, "Server not initialized");
    if (method === "resources/list") return { result: { resources: ecosystemResources() } };
    if (method === "resources/templates/list") return { result: { resourceTemplates: [] } };
    if (method === "resources/read") {
      if (typeof params?.uri !== "string") return rpcError(-32602, "A resource URI is required");
      try {
        const resource = await readEcosystemResource(params.uri);
        return resource ? { result: { contents: [resource] } } : rpcError(-32002, "Unknown resource");
      } catch (error) { return rpcError(-32002, error.message); }
    }
    if (method === "prompts/list") return { result: { prompts: ecosystemPrompts() } };
    if (method === "prompts/get") {
      const args = params?.arguments ?? {};
      if (typeof params?.name !== "string" || !isObject(args) || Object.keys(args).some(key => key !== "target") ||
          (args.target !== undefined && (typeof args.target !== "string" || args.target.length > 2048))) {
        return rpcError(-32602, "Invalid prompt arguments");
      }
      const prompt = ecosystemPrompt(params.name, args.target);
      return prompt ? { result: prompt } : rpcError(-32602, "Unknown prompt");
    }
    if (method === "tools/list") return { result: { tools: [...tools.values()].map(entry => entry.definition) } };
    if (method !== "tools/call") return rpcError(-32601, "Method not found");
    if (typeof params?.name !== "string" || (params.arguments !== undefined && !isObject(params.arguments))) {
      return rpcError(-32602, "Invalid tool call params");
    }
    const entry = tools.get(params.name);
    if (!entry) return rpcError(-32602, "Unknown tool");
    try {
      const args = params.arguments ?? {};
      validateArgs(args, entry.definition.inputSchema);
      const result = await entry.runTool(args, signal);
      return { result: { content: [{ type: "text", text: JSON.stringify(result) }] } };
    } catch (error) {
      return { result: { isError: true, content: [{ type: "text", text: error.message }] } };
    }
  }

  async function reply(id, response) {
    if (!process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, ...response }) + "\n")) {
      await once(process.stdout, "drain");
    }
  }

  // Execute tools in arrival order, but keep reading control messages while
  // a paid probe is running or queued. Register its ID before it can start.
  const probes = new Map();
  let pending = Promise.resolve();
  try {
    for await (const line of lines) {
      let request;
      try { request = JSON.parse(line); }
      catch { await reply(null, rpcError(-32700, "Parse error")); continue; }
      const validId = ["string", "number"].includes(typeof request?.id);
      if (!isObject(request) || request.jsonrpc !== "2.0" || typeof request.method !== "string" ||
          (Object.hasOwn(request, "id") && !validId)) {
        await reply(null, rpcError(-32600, "Invalid request"));
        continue;
      }
      if (!validId) {
        if (request.method === "notifications/initialized" && negotiated) initialized = true;
        if (request.method === "notifications/cancelled") probes.get(request.params?.requestId)?.abort();
        continue;
      }
      if (probes.has(request.id)) {
        await reply(request.id, rpcError(-32600, "Request ID already in use"));
        continue;
      }
      if (request.method === "ping") {
        await reply(request.id, await handle(request));
        continue;
      }
      const paidProbe = request.method === "tools/call" && request.params?.name === "probe_ai_answers" &&
        request.params.arguments?.execute === true;
      const controller = paidProbe ? new AbortController() : undefined;
      if (controller) probes.set(request.id, controller);
      pending = pending.then(async () => {
        try {
          if (controller?.signal.aborted) return;
          const response = await handle(request, controller?.signal);
          if (!controller?.signal.aborted) await reply(request.id, response);
        } finally {
          if (controller) probes.delete(request.id);
        }
      });
      // Finish the handshake before reading the initialized notification. Tool
      // execution stays serial while later cancellation messages can still arrive.
      if (request.method === "initialize") await pending;
    }
  } finally {
    for (const controller of probes.values()) controller.abort();
    await pending;
  }
  return 0;
}

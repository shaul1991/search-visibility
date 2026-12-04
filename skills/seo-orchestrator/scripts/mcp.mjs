import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { currentLocale, t } from "./locale.mjs";
import { analyzeObservations } from "./observations.mjs";
import { buildReport } from "./report-input.mjs";
import { run } from "./seo-check.mjs";
import { auditSite, PAGE_BYTES, TIMEOUT_MS } from "./site-audit.mjs";
import { compareReports } from "./visibility-comparison.mjs";
import { CI_RULES, evaluateCiGate, evaluateSiteCiGate, validateCiRules } from "./ci-gate.mjs";

const versions = ["2025-11-25", "2025-06-18"];
const object = { type: "object" };
const string = { type: "string" };
const url = { type: "string", pattern: "^https?://", format: "uri" };
const boolean = { type: "boolean" };
const array = (items, maxItems) => ({ type: "array", items, maxItems });
const failOnSchema = { ...array({ type: "string", enum: CI_RULES }, CI_RULES.length), minItems: 1, uniqueItems: true,
  description: "Optional CI gate rules. ciGate reports pass, fail or unverified using audit evidence." };
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

function tool(name, description, required, properties, runTool, openWorldHint = false) {
  return {
    definition: {
      name, description, inputSchema: { type: "object", required, properties, additionalProperties: false },
      annotations: { readOnlyHint: true, openWorldHint },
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
  tool("audit_url", "Audit one HTTP(S) page for technical SEO, indexing, llms.txt and robots.txt crawler rules, including Kimi search, user requests and training. DeepSeek crawler access cannot be assessed from robots.txt. Set expectIndexable for a page meant for search or expectExcluded for a page intentionally kept out of search; without either, noindex is reported for confirmation. Sitemaps and counterpart pages are not checked (use audit_site).", ["url"],
    { url, expectIndexable: boolean, expectExcluded: boolean, failOn: failOnSchema }, async args => {
      if (args.expectIndexable && args.expectExcluded) throw new Error(t("expectIndexable과 expectExcluded 중 하나만 지정하세요.", "Set only one of expectIndexable and expectExcluded."));
      const rules = args.failOn === undefined ? undefined : validateCiRules(args.failOn);
      const page = await run(args.url, { expectIndexable: args.expectIndexable, expectExcluded: args.expectExcluded, network: { maxBytes: PAGE_BYTES, signal: AbortSignal.timeout(TIMEOUT_MS) } });
      if (rules) page.ciGate = evaluateCiGate(rules, [{ ...page, target: page.finalUrl ?? page.target }]);
      return page;
    }, true),
  tool("audit_site", "Audit HTTP(S) targets and discover pages from their sitemap or an explicit sitemap URL.", [],
    { targets: array(url, 100), sitemap: url, limit: { type: "integer", minimum: 1, maximum: 100 }, expectIndexable: boolean, intentionallyExcluded: array(url, 100), failOn: failOnSchema },
    async args => {
      if (!args.targets?.length && !args.sitemap) throw new Error(t("targets 또는 sitemap을 지정하세요.", "Provide targets or sitemap."));
      const rules = args.failOn === undefined ? undefined : validateCiRules(args.failOn);
      const site = await auditSite(args);
      if (rules) site.ciGate = evaluateSiteCiGate(rules, site);
      return site;
    }, true),
  tool("build_report", "Build a Search Visibility report.json from the CLI config settings, with each referenced file passed as text in files. Covers Search Console CSV, Google generative AI performance, Bing AI Performance, Naver Search Advisor, URL Inspection, AI answers and AI referrals, plus audits of HTTP(S) targets or a sitemap. Set config.failOn to evaluate a CI gate. Pass the result to compare_reports.", ["config"],
    { config: object, files: object }, reportFromInline, true),
  tool("compare_reports", "Compare two inline Search Visibility report.json objects (from build_report or the CLI). Changes are null, with reasons, when collection conditions differ or are not recorded. Inputs that are not compared are listed in notCompared.", ["before", "after"],
    { before: object, after: object }, ({ before, after }) => compareReports(before, after)),
  tool("analyze_observations", "Analyze recorded AI answers for brand mentions, citations and competitor gaps.", ["observations"],
    { brand: string, aliases: array(string, 100), domains: array(string, 100), ownedUrlPrefixes: array(string, 100),
      competitors: array({ ...object, description: "Each competitor has brand and optional aliases, domains and ownedUrlPrefixes." }, 100),
      observations: array({ ...object, description: "Each record has engine, query, observedAt, answer and sources (HTTP(S) URL array). Comparisons also need mode, locale, region and run (repetition number). status failed or no-answer records an attempt without answer and sources." }, 10000) }, analyzeObservations),
].map(entry => [entry.definition.name, entry]));

function matches(value, schema) {
  switch (schema.type) {
    case "object": return isObject(value);
    case "boolean": return typeof value === "boolean";
    case "integer": return Number.isInteger(value) && value >= schema.minimum && value <= schema.maximum;
    case "array": return Array.isArray(value) && value.length <= schema.maxItems && value.every(item => matches(item, schema.items));
    case "string": {
      if (typeof value !== "string") return false;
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
  const { version } = JSON.parse(await readFile(new URL("../../../package.json", import.meta.url), "utf8"));
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let initialized = false;
  let negotiated;

  async function handle(request) {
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
      return { result: { protocolVersion: negotiated, capabilities: { tools: {} }, serverInfo: { name: "search-visibility", version } } };
    }
    if (!initialized) return rpcError(-32000, "Server not initialized");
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
      const result = await entry.runTool(args);
      return { result: { content: [{ type: "text", text: JSON.stringify(result) }] } };
    } catch (error) {
      return { result: { isError: true, content: [{ type: "text", text: error.message }] } };
    }
  }

  async function respond(line) {
    let request;
    try { request = JSON.parse(line); }
    catch { return { id: null, ...rpcError(-32700, "Parse error") }; }
    const validId = ["string", "number"].includes(typeof request?.id);
    if (!isObject(request) || request.jsonrpc !== "2.0" || typeof request.method !== "string" ||
        (Object.hasOwn(request, "id") && !validId)) {
      return { id: validId ? request.id : null, ...rpcError(-32600, "Invalid request") };
    }
    if (!validId) {
      if (request.method === "notifications/initialized" && negotiated) initialized = true;
      return;
    }
    return { id: request.id, ...await handle(request) };
  }

  for await (const line of lines) {
    const response = await respond(line);
    if (response && !process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...response }) + "\n")) {
      await once(process.stdout, "drain");
    }
  }
  return 0;
}

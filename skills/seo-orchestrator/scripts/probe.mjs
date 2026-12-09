import { t } from "./locale.mjs";
import { analyzeObservations } from "./observations.mjs";
import { checkProbeFacts } from "./probe-evidence.mjs";
import { setTimeout as wait } from "node:timers/promises";

const authorization = key => ({ authorization: `Bearer ${key}` });
const outputs = data => (data.output ?? []).flatMap(item => item.type === "message" ? item.content ?? [] : []);
const textParts = parts => parts.map(part => part.text).filter(text => typeof text === "string").join("\n").trim();
const annotationUrls = parts => parts.flatMap(part => (part.annotations ?? []).map(annotation => annotation.url ?? annotation.url_citation?.url));
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ANSWER_BYTES = 24 * 1024;
const MAX_RETRIES = 2;
const MAX_RETRY_DELAY = 30_000;
const sonarEfforts = new Map([["sonar", "fast"], ["sonar-pro", "fast"], ["sonar-reasoning-pro", "low"], ["sonar-deep-research", "high"]]);

const PROVIDERS = {
  openai: {
    env: "OPENAI_API_KEY", model: "gpt-5-mini", endpoint: "https://api.openai.com/v1/responses",
    headers: authorization,
    body: (model, input, max) => ({ model, input, tools: [{ type: "web_search" }], max_tool_calls: 1, max_output_tokens: max, store: false }),
    read: data => {
      const parts = outputs(data);
      return { answer: textParts(parts), sources: annotationUrls(parts), model: data.model,
        grounded: data.output?.some(item => item.type === "web_search_call" && item.status === "completed") };
    },
  },
  anthropic: {
    env: "ANTHROPIC_API_KEY", model: "claude-haiku-5-5", endpoint: "https://api.anthropic.com/v1/messages",
    headers: key => ({ "x-api-key": key, "anthropic-version": "2023-06-01" }),
    body: (model, content, max) => ({ model, messages: [{ role: "user", content }], max_tokens: max,
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 1 }] }),
    read: data => {
      const parts = (data.content ?? []).filter(part => part.type === "text");
      const sources = parts.flatMap(part => (part.citations ?? []).map(citation => citation.url));
      return { answer: textParts(parts), sources, grounded: sources.length > 0, model: data.model };
    },
  },
  gemini: {
    env: "GEMINI_API_KEY", model: "gemini-3.8-flash",
    endpoint: model => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    headers: key => ({ "x-goog-api-key": key }),
    body: (_model, text, max) => ({ contents: [{ parts: [{ text }] }], tools: [{ googleSearch: {} }],
      generationConfig: { maxOutputTokens: max } }),
    read: data => {
      const candidate = data.candidates?.[0];
      const metadata = candidate?.groundingMetadata;
      const chunks = metadata?.groundingChunks ?? [];
      const indices = new Set((metadata?.groundingSupports ?? []).flatMap(support => support.groundingChunkIndices ?? []));
      const sources = [...indices].map(index => chunks[index]?.web?.uri);
      return { answer: textParts((candidate?.content?.parts ?? []).filter(part => !part.thought)),
        sources, grounded: !!metadata?.webSearchQueries?.length || sources.length > 0, model: data.modelVersion };
    },
  },
  perplexity: {
    env: "PERPLEXITY_API_KEY", model: "openai/gpt-6.2-sol", endpoint: "https://api.perplexity.ai/v1/agent",
    headers: authorization,
    body: (model, input, max) => {
      const effort = sonarEfforts.get(model.replace(/^perplexity\//, ""));
      return { ...(effort ? { effort } : { model }), input, tools: [{ type: "web_search" }], max_steps: 1,
        max_output_tokens: max, store: false };
    },
    read: data => {
      // Retained Sonar responses have a direct URL array instead of numbered search results.
      if (Array.isArray(data.choices)) {
        const sources = Array.isArray(data.citations) ? data.citations : [];
        return { answer: data.choices[0]?.message?.content, sources, grounded: sources.length > 0, model: data.model };
      }
      const parts = outputs(data);
      const answer = textParts(parts);
      const resultIds = new Set([...answer.matchAll(/\[(?:web:)?(\d+)\]/giu)].map(match => Number(match[1])));
      const results = (data.output ?? []).flatMap(item => item.type === "search_results" ? item.results ?? [] : []);
      return { answer, sources: [...annotationUrls(parts), ...results.filter(result => resultIds.has(result.id)).map(result => result.url)],
        grounded: results.length > 0, model: data.model };
    },
  },
};

const invalid = (ko, en) => { throw new Error(t(ko, en)); };
const plain = value => value && typeof value === "object" && !Array.isArray(value);

function checkConfig(config) {
  if (!plain(config)) invalid("프로브 JSON 객체가 필요합니다.", "Provide a probe JSON object.");
  const { brand, aliases, domains, ownedUrlPrefixes, competitors = [], prompts: originalPrompts, queries, facts = {}, models = {},
    locale = "en", region, repeats = 1, maxOutputTokens = 1024 } = config;
  if (Object.keys(config).some(key => !["brand", "aliases", "domains", "ownedUrlPrefixes", "competitors", "prompts", "queries", "facts", "models",
    "locale", "region", "repeats", "maxOutputTokens"].includes(key))) {
    invalid("지원하지 않는 프로브 설정 키가 있습니다.", "The probe config has an unsupported key.");
  }
  if (typeof brand !== "string" || !brand.trim()) invalid("brand가 필요합니다.", "A brand is required.");
  if (originalPrompts !== undefined && queries !== undefined) {
    invalid("prompts와 queries 중 하나를 지정하세요.", "Choose one of prompts or queries.");
  }
  const prompts = originalPrompts === undefined ? queries : originalPrompts;
  if (!Array.isArray(prompts) || !prompts.length || prompts.length > 100 ||
      !prompts.every(prompt => typeof prompt === "string" && prompt.trim() && prompt.length <= 4000) ||
      new Set(prompts.map(prompt => prompt.trim())).size !== prompts.length) {
    invalid("prompts에는 4,000자 이하의 서로 다른 질문을 1~100개 지정하세요.", "Provide 1–100 distinct prompts of at most 4,000 characters.");
  }
  if (!plain(models) || Object.entries(models).some(([id, model]) => !Object.hasOwn(PROVIDERS, id) ||
      typeof model !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,119}$/.test(model))) {
    invalid("models에는 공급자별 유효한 모델 ID가 필요합니다.", "models must map supported providers to valid model IDs.");
  }
  if (!Number.isSafeInteger(repeats) || repeats < 1 || repeats > 10 ||
      !Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 128 || maxOutputTokens > 4096 ||
      typeof locale !== "string" || !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,4}$/.test(locale) ||
      (region !== undefined && (typeof region !== "string" || !region.trim() || region.length > 100))) {
    invalid("repeats, maxOutputTokens, locale 또는 region 값이 유효하지 않습니다.", "Invalid repeats, maxOutputTokens, locale or region.");
  }
  checkProbeFacts(facts);
  const normalizedCompetitors = Array.isArray(competitors)
    ? competitors.map(entry => typeof entry === "string" ? { brand: entry } : entry) : competitors;
  const reportInput = { brand, aliases, domains, ownedUrlPrefixes, competitors: normalizedCompetitors, probeFacts: facts };
  analyzeObservations(reportInput); // Validate brand tracking before any billable work.
  return { reportInput, prompts: prompts.map(value => value.trim()), models, locale, region: region?.trim(), repeats, maxOutputTokens };
}

export function planProbe(config, { env = process.env, maxRequests = 20 } = {}) {
  const checked = checkConfig(config);
  if (!Number.isSafeInteger(maxRequests) || maxRequests < 1 || maxRequests > 200) {
    invalid("maxRequests는 1~200 사이 정수여야 합니다.", "maxRequests must be an integer from 1 to 200.");
  }
  const providers = Object.entries(PROVIDERS).map(([id, provider]) => ({
    id, model: checked.models[id] ?? provider.model, keyVariable: provider.env, configured: Boolean(env[provider.env]?.trim()),
  }));
  const configured = providers.filter(item => item.configured);
  const requests = configured.length * checked.prompts.length * checked.repeats;
  const estimatedPromptTokens = Math.ceil(checked.prompts.reduce((sum, text) => sum + Buffer.byteLength(text), 0) / 4);
  const plan = {
    providers, requests, maxRequests, withinLimit: requests <= maxRequests,
    retryBudget: Math.max(0, Math.min(requests * MAX_RETRIES, maxRequests - requests)),
    estimatedPromptTokens: estimatedPromptTokens * checked.repeats * configured.length,
    maxOutputTokens: requests * checked.maxOutputTokens,
  };
  return { ...checked, plan };
}

async function readProviderJson(response) {
  if (!response.body) return {};
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error("response-too-large");
    }
    text += decoder.decode(part.value, { stream: true });
  }
  return JSON.parse(text + decoder.decode());
}

function citedUrls(values) {
  const unique = new Set();
  for (const value of values) {
    try {
      const url = new URL(value);
      if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) unique.add(url.href);
    } catch { /* Invalid provider metadata cannot serve as citation evidence. */ }
  }
  return [...unique];
}

function retryDelay(response, attempt) {
  const value = response.headers.get("retry-after");
  const now = Date.now();
  const requested = value && (/^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now);
  return Math.max(500 * 2 ** attempt, requested || 0);
}

// Keep the timeout and caller cancellation active until the body has been read.
async function requestProvider(fetchImpl, endpoint, options, signal) {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  signal?.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(() => controller.abort(new DOMException("Provider timeout", "TimeoutError")), 45_000);
  try {
    const response = await fetchImpl(endpoint, { ...options, signal: controller.signal });
    if (response.ok) return { response, data: await readProviderJson(response) };
    await response.body?.cancel().catch(() => {});
    return { response };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}

export async function collectProbe(config, { env = process.env, fetchImpl = fetch, dryRun = false, maxRequests, onPlan, sleep = wait, signal } = {}) {
  signal?.throwIfAborted();
  const { plan, reportInput, prompts, locale, region, repeats, maxOutputTokens } = planProbe(config, { env, maxRequests });
  onPlan?.(plan);
  if (dryRun) return { plan };
  if (!plan.requests) invalid(
    "공급자 API 키를 환경 변수로 지정하세요. 수동으로 기록한 답변 JSON은 구성의 observations로 지정하거나 웹·확장 가져오기 화면에서 여세요.",
    "Set at least one provider API key in the environment. To import manually collected AI answers, set observations in a config file or open the JSON on the web or extension import page.",
  );
  if (!plan.withinLimit) invalid("예상 요청이 상한을 초과했습니다.", "The planned requests exceed the request limit.");
  const observations = [];
  const configured = plan.providers.filter(item => item.configured);
  const execution = { requests: 0, retries: 0, rateLimited: 0 };
  for (let run = 1; run <= repeats; run++) {
    for (const query of prompts) {
      for (const { id, model, keyVariable } of configured) {
        const provider = PROVIDERS[id];
        const row = { engine: id, model, mode: "api-web-search", query, locale, region, run, observedAt: new Date().toISOString() };
        const fail = (status, reason) => observations.push({ ...row, status, reason, probe: true });
        try {
          const endpoint = typeof provider.endpoint === "function" ? provider.endpoint(model) : provider.endpoint;
          const body = JSON.stringify(provider.body(model, query, maxOutputTokens));
          const request = () => {
            execution.requests++;
            return requestProvider(fetchImpl, endpoint, {
              method: "POST", redirect: "error",
              headers: { "content-type": "application/json", ...provider.headers(env[keyVariable].trim()) },
              body,
            }, signal);
          };
          let { response, data } = await request();
          let attempt = 0;
          while (response.status === 429) {
            execution.rateLimited++;
            const delay = retryDelay(response, attempt);
            if (attempt >= MAX_RETRIES || execution.retries >= plan.retryBudget || delay > MAX_RETRY_DELAY) break;
            await sleep(delay, undefined, { signal });
            execution.retries++;
            attempt++;
            ({ response, data } = await request());
          }
          if (!response.ok) {
            fail("failed", `HTTP ${response.status}`);
            continue;
          }
          data = provider.read(data);
          const answer = typeof data.answer === "string" ? data.answer.trim() : "";
          const sources = citedUrls(data.sources);
          if (Buffer.byteLength(answer) > MAX_ANSWER_BYTES || sources.length > 32 || sources.some(url => url.length > 1536)) {
            fail("failed", "observation-too-large");
            continue;
          }
          if (!answer) fail("no-answer", "empty-answer");
          else observations.push({ ...row, model: typeof data.model === "string" && data.model.trim() ? data.model : model,
            mode: data.grounded ? "api-web-search" : "api-search-unobserved", answer, sources,
            probe: true });
        } catch (error) {
          signal?.throwIfAborted();
          // Provider messages and request headers may contain credentials; preserve only stable reasons.
          fail("failed", ["AbortError", "TimeoutError"].includes(error.name) ? "timeout" : "provider-response-error");
        }
      }
    }
  }
  return { plan, execution, config: { ...reportInput, observations } };
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { planImport, readFileEntry, runImport } from "../extension/import-app.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { collectProbe } from "../skills/seo-orchestrator/scripts/probe.mjs";
import { probeReportSection } from "../skills/seo-orchestrator/scripts/probe-evidence.mjs";
import { buildReport } from "../skills/seo-orchestrator/scripts/report-input.mjs";
import { startHttpFixture } from "./loopback.mjs";

const env = {
  OPENAI_API_KEY: "fixture-openai-credential",
  ANTHROPIC_API_KEY: "fixture-anthropic-credential",
  GEMINI_API_KEY: "fixture-gemini-credential",
  PERPLEXITY_API_KEY: "fixture-perplexity-credential",
};
const config = {
  brand: "RiverTech",
  domains: ["river.example"],
  competitors: [{ brand: "CedarWorks", domains: ["cedar.example"] }],
  facts: { price: ["$19", "$20"] },
  prompts: ["Which services are useful?"],
  locale: "en-US",
  region: "US",
  repeats: 2,
  maxOutputTokens: 512,
};
const text = "RiverTech is reliable. CedarWorks is another option. https://uncited.example/\nprice: $9";
const output = (answer, annotations = []) => ({
  type: "message", role: "assistant", content: [{ type: "output_text", text: answer, annotations }],
});
const response = data => new Response(JSON.stringify(data), { headers: { "content-type": "application/json" } });
const fixtures = {
  "api.openai.com": {
    model: "gpt-5-mini-test",
    output: [{ type: "web_search_call", status: "completed" }, output(text, [
      { type: "url_citation", url: "https://river.example/a" },
      { type: "url_citation", url: "https://river.example/a" },
      { type: "url_citation", url: "file:///tmp/wrong" },
      { type: "url_citation", url: "https://username:password@ignored.example/" },
    ])],
  },
  "api.anthropic.com": {
    model: "claude-haiku-5-5-test",
    content: [
      { type: "server_tool_use", name: "web_search", id: "tool_1" },
      { type: "web_search_tool_result", tool_use_id: "tool_1", content: [
        { type: "web_search_result", url: "https://unused.example/" },
      ] },
      { type: "text", text, citations: [{ type: "web_search_result_location", url: "https://cedar.example/guide" }] },
    ],
  },
  "generativelanguage.googleapis.com": {
    modelVersion: "gemini-3-flash-test",
    candidates: [{
      content: { parts: [{ text: "Thought about a reference", thought: true }, { text }] },
      groundingMetadata: {
        webSearchQueries: ["services"],
        groundingChunks: [{ web: { uri: "https://unused.example/" } }, { web: { uri: "https://river.example/a" } }],
        groundingSupports: [{ groundingChunkIndices: [1, 1] }],
      },
    }],
  },
  "api.perplexity.ai": {
    model: "openai/gpt-6.2-sol-test",
    output: [
      { type: "search_results", results: [
        { id: 1, url: "https://unused.example/" },
        { id: 2, url: "https://review.example/guide" },
        { id: 3, url: "https://cedar.example/guide" },
      ] },
      output(text.replace("reliable.", "reliable [web:2][3].")),
    ],
  },
};

test("the probe executes configured providers and keeps only cited evidence", async () => {
  const calls = [];
  let plan;
  const collect = await collectProbe(config, {
    env,
    maxRequests: 8,
    onPlan: result => { plan = result; },
    fetchImpl: async (target, options) => {
      const url = new URL(target);
      calls.push({ url, ...options, body: JSON.parse(options.body), planned: plan?.requests });
      return response(fixtures[url.hostname]);
    },
  });
  assert.equal(calls.length, 8);
  const [openai, anthropic, gemini, perplexity] = calls;
  assert.equal(openai.url.pathname, "/v1/responses");
  assert.deepEqual(openai.body.tools, [{ type: "web_search" }]);
  assert.equal(openai.body.max_output_tokens, 512);
  assert.equal(openai.body.store, false);
  assert.equal(openai.headers.authorization, "Bearer " + env.OPENAI_API_KEY);
  assert.equal(anthropic.url.pathname, "/v1/messages");
  assert.equal(anthropic.headers["x-api-key"], env.ANTHROPIC_API_KEY);
  assert.deepEqual(anthropic.body.tools, [{ type: "web_search_20250305", name: "web_search", max_uses: 1 }]);
  assert.match(gemini.url.pathname, /^\/v1beta\/models\/[^/]+:generateContent$/);
  assert.equal(gemini.headers["x-goog-api-key"], env.GEMINI_API_KEY);
  assert.deepEqual(gemini.body.tools, [{ googleSearch: {} }]);
  assert.equal(gemini.url.search, "");
  assert.equal(perplexity.url.pathname, "/v1/agent");
  assert.equal(perplexity.headers.authorization, "Bearer " + env.PERPLEXITY_API_KEY);
  assert.equal(perplexity.body.max_steps, 1);
  assert.deepEqual(perplexity.body.tools, [{ type: "web_search" }]);
  for (const { planned, redirect, method } of calls) {
    assert.equal(planned, 8);
    assert.equal(redirect, "error");
    assert.equal(method, "POST");
  }
  const first = collect.config.observations.slice(0, 4);
  assert.deepEqual(first.map(({ engine }) => engine), ["openai", "anthropic", "gemini", "perplexity"]);
  assert.deepEqual(first.map(({ sources }) => sources), [
    ["https://river.example/a"], ["https://cedar.example/guide"], ["https://river.example/a"],
    ["https://review.example/guide", "https://cedar.example/guide"],
  ]);
  assert.deepEqual(first.map(({ model }) => model), [
    "gpt-5-mini-test", "claude-haiku-5-5-test", "gemini-3-flash-test", "openai/gpt-6.2-sol-test",
  ]);
  for (const [index, { query, locale, region, run, mode, observedAt, answer }] of collect.config.observations.entries()) {
    assert.equal(query, config.prompts[0]);
    assert.equal(locale, "en-US");
    assert.equal(region, "US");
    assert.equal(run, index < 4 ? 1 : 2);
    assert.equal(mode, "api-web-search");
    assert.ok(Number.isFinite(Date.parse(observedAt)));
    assert.doesNotMatch(answer, /Thought about a reference/);
  }
  assert.doesNotMatch(JSON.stringify(collect), /fixture-.*-credential/);
  const cli = await buildReport(collect.config, { lang: "en" });
  const json = JSON.stringify(collect.config);
  const entry = await readFileEntry({ name: "observations.config.json", size: Buffer.byteLength(json), text: async () => json });
  const browser = await runImport(planImport([entry]), { lang: "en" });
  assert.deepEqual(browser.report.ai, cli.ai);
  assert.equal(cli.ai.sampleSize, 8);
  assert.equal(cli.ai.mentionRate, 1);
  assert.equal(cli.ai.citationRate, 0.5);
  assert.deepEqual(cli.ai.probe.citationDomains, [
    { domain: "cedar.example", answers: 4 }, { domain: "river.example", answers: 4 },
    { domain: "review.example", answers: 2 },
  ]);
  assert.deepEqual(cli.ai.records[0].probe.mentionOrder.map(({ brand }) => brand), ["RiverTech", "CedarWorks"]);
  assert.equal(cli.ai.records[0].probe.sentiment, "positive");
  assert.deepEqual(cli.ai.records[0].probe.factMismatches,
    [{ label: "price", value: "$9", expected: ["$19", "$20"] }]);
});

test("dry runs and request limits are checked before any provider call", async () => {
  await withLocale("en", async () => {
    let attempted = 0;
    const forbidFetch = async () => { attempted++; throw new Error("Unexpected provider call"); };
    const preview = await collectProbe(config, { env, dryRun: true, maxRequests: 7, fetchImpl: forbidFetch });
    assert.deepEqual(Object.keys(preview), ["plan"]);
    assert.equal(preview.plan.requests, 8);
    assert.equal(preview.plan.withinLimit, false);
    assert.equal(preview.plan.maxOutputTokens, 4096);
    assert.doesNotMatch(JSON.stringify(preview), /fixture-.*-credential/);
    await assert.rejects(collectProbe(config, { env, maxRequests: 7, fetchImpl: forbidFetch }), /request limit/);
    await assert.rejects(collectProbe(config, { env: {}, fetchImpl: forbidFetch }), /provider API key/);
    await assert.rejects(collectProbe({ ...config, prompts: ["x", " x "] }, { env, fetchImpl: forbidFetch }), /distinct prompts/);
    assert.equal((await collectProbe(config, { env: {}, dryRun: true, fetchImpl: forbidFetch })).plan.requests, 0);
    assert.equal(attempted, 0);
  });
});

test("a single configured provider retains failure classes without reflecting credentials", async () => {
  const prompts = ["HTTP failure", "Invalid JSON", "Timed out", "Missing answer", "Ungrounded answer"];
  const responses = [
    () => new Response("provider message containing " + env.OPENAI_API_KEY, { status: 429 }),
    () => new Response("<invalid provider response " + env.OPENAI_API_KEY + ">"),
    () => { throw new DOMException("provider timeout with " + env.OPENAI_API_KEY, "TimeoutError"); },
    () => response({ output: [] }),
    () => response({ output: [output(text)] }),
  ];
  const result = await collectProbe({ ...config, prompts, repeats: 1, models: { openai: "gpt-custom" } }, {
    env: { OPENAI_API_KEY: env.OPENAI_API_KEY },
    maxRequests: prompts.length,
    fetchImpl: async (target, options) => {
      assert.equal(new URL(target).hostname, "api.openai.com");
      assert.equal(JSON.parse(options.body).model, "gpt-custom");
      return responses.shift()();
    },
  });
  assert.deepEqual(result.plan.providers.filter(({ configured }) => configured).map(({ id }) => id), ["openai"]);
  const attempts = result.config.observations.map(({ status, reason, mode, sources }) => ({ status, reason, mode, sources }));
  assert.deepEqual(attempts, [
    { status: "failed", reason: "HTTP 429", mode: "api-web-search", sources: undefined },
    { status: "failed", reason: "provider-response-error", mode: "api-web-search", sources: undefined },
    { status: "failed", reason: "timeout", mode: "api-web-search", sources: undefined },
    { status: "no-answer", reason: "empty-answer", mode: "api-web-search", sources: undefined },
    { status: undefined, reason: undefined, mode: "api-search-unobserved", sources: [] },
  ]);
  const report = await buildReport(result.config, { lang: "en" });
  assert.equal(report.ai.sampleSize, 1);
  assert.deepEqual(report.ai.failures.map(({ reason }) => reason), attempts.slice(0, 4).map(({ reason }) => reason));
  assert.doesNotMatch(JSON.stringify({ result, report }), /fixture-.*-credential|provider message containing|invalid provider response/);
  assert.equal(responses.length, 0);
});

test("429 retries back off while reserving the first attempt for every planned question", async () => {
  const { prompts, ...input } = config;
  const delays = [], sent = [];
  const throttled = [new Response("throttled", { status: 429 }), new Response("throttled", { status: 429 })];
  const result = await collectProbe({ ...input, queries: ["First question", "Second question"], competitors: ["CedarWorks"], repeats: 1 }, {
    env: { OPENAI_API_KEY: env.OPENAI_API_KEY },
    maxRequests: 4,
    sleep: async milliseconds => delays.push(milliseconds),
    fetchImpl: async (_target, options) => {
      const { input: prompt } = JSON.parse(options.body);
      sent.push(prompt);
      if (prompt === "First question") return throttled.shift() ?? response(fixtures["api.openai.com"]);
      return new Response(null, { status: 429, headers: { "Retry-After": "1" } });
    },
  });
  assert.equal(result.plan.retryBudget, 2);
  assert.deepEqual(result.execution, { requests: 4, retries: 2, rateLimited: 3 });
  assert.deepEqual(delays, [500, 1000]);
  assert.deepEqual(sent, ["First question", "First question", "First question", "Second question"]);
  assert.deepEqual(result.config.competitors, [{ brand: "CedarWorks" }]);
  assert.equal(result.config.observations[1].reason, "HTTP 429");
});

test("429 Retry-After is honored within the wait bound and never retried early", async () => {
  const delays = [];
  const queue = ["3", "60"];
  const result = await collectProbe({ ...config, prompts: ["Wait and defer"], repeats: 1 }, {
    env: { OPENAI_API_KEY: env.OPENAI_API_KEY },
    maxRequests: 3,
    sleep: async milliseconds => delays.push(milliseconds),
    fetchImpl: async () => new Response(null, { status: 429, headers: { "Retry-After": queue.shift() } }),
  });
  assert.deepEqual(delays, [3000]);
  assert.deepEqual(result.execution, { requests: 2, retries: 1, rateLimited: 2 });
  assert.equal(result.config.observations[0].status, "failed");
});

test("Sonar models use the supported Agent API and retain explicit citations from compatibility responses", async () => {
  const result = await collectProbe({ ...config, prompts: ["What is pricing?"], facts: { "pricing": "$20", "c++": "included" },
    competitors: ["CedarWorks"], models: { perplexity: "sonar" }, repeats: 1 }, {
    env: { PERPLEXITY_API_KEY: env.PERPLEXITY_API_KEY },
    fetchImpl: async (target, options) => {
      assert.equal(new URL(target).pathname, "/v1/agent");
      assert.equal(JSON.parse(options.body).effort, "fast");
      assert.equal(Object.hasOwn(JSON.parse(options.body), "model"), false);
      return response({ model: "sonar", choices: [{ message: { content: "RiverTech and CedarWorks are popular." } }],
        citations: ["https://cedar.example/", "https://cedar.example/", "https://reviews.example/"] });
    },
  });
  assert.deepEqual(result.config.observations[0].sources, ["https://cedar.example/", "https://reviews.example/"]);
  const report = await buildReport(result.config, { lang: "en" });
  const stats = probeReportSection(report.ai);
  assert.deepEqual(stats.brands, [
    { brand: "RiverTech", own: true, mentions: 1, shareOfVoice: 0.5, mentionRate: 1 },
    { brand: "CedarWorks", own: false, mentions: 1, shareOfVoice: 0.5, mentionRate: 1 },
  ]);
  assert.equal(stats.factCheck.omissions, 1);
  assert.deepEqual(report.ai.records[0].probe.missingFacts, [{ label: "pricing", expected: ["$20"] }]);
});

test("loopback HTTP fixtures parse four provider schemas and retry one rate-limited response", async t => {
  const seen = [];
  const { origin } = await startHttpFixture(t, requested => {
    const provider = requested.pathname.slice(1);
    seen.push(provider);
    if (seen.length === 1) return { status: 429, headers: { "Retry-After": "0" }, body: "fixture throttled" };
    return { headers: { "Content-Type": "application/json" }, body: JSON.stringify(fixtures[provider]) };
  });
  const delays = [];
  const result = await collectProbe({ ...config, repeats: 1 }, {
    env, maxRequests: 5, sleep: async delay => delays.push(delay),
    fetchImpl: (address, options) => fetch(origin + "/" + new URL(address).hostname, options),
  });
  assert.deepEqual(seen, ["api.openai.com", "api.openai.com", "api.anthropic.com", "generativelanguage.googleapis.com", "api.perplexity.ai"]);
  assert.deepEqual(delays, [500]);
  assert.deepEqual(result.execution, { requests: 5, retries: 1, rateLimited: 1 });
  assert.equal(result.config.observations.filter(entry => entry.answer?.length).length, 4);
});

test("cancelling rate-limit backoff prevents retries and subsequent prompts", async () => {
  const controller = new AbortController();
  let calls = 0;
  let enteredBackoff;
  const waiting = new Promise(resolve => { enteredBackoff = resolve; });
  const result = collectProbe({ ...config, prompts: ["First", "Second"], repeats: 1 }, {
    env: { OPENAI_API_KEY: env.OPENAI_API_KEY }, signal: controller.signal,
    fetchImpl: async () => {
      calls++;
      return new Response(null, { status: 429 });
    },
    sleep: async (delay, value, options) => {
      enteredBackoff();
      await wait(delay, value, options);
    },
  });
  await waiting;
  controller.abort();
  await assert.rejects(result, { name: "AbortError" });
  assert.equal(calls, 1);
});

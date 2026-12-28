import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { analyzeObservations } from "../skills/seo-orchestrator/scripts/observations.mjs";
import { parseScope } from "../skills/seo-orchestrator/scripts/scope.mjs";
import { parseSearchPerformance } from "../skills/seo-orchestrator/scripts/search-performance.mjs";
import { compareReports, renderComparison } from "../skills/seo-orchestrator/scripts/visibility-comparison.mjs";

const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url));
const example = (path) => fileURLToPath(new URL(`../examples/${path}`, import.meta.url));

const baseScope = {
  property: "sc-domain:example.org", reportType: "search-results", searchType: "web", aggregation: "property",
  timeZone: "America/Los_Angeles", filters: {}, period: { start: "2026-11-02", end: "2026-11-08", complete: true },
};
const week = { start: "2026-11-09", end: "2026-11-15", complete: true };

function report({ clicks = 10, scope = baseScope, observations = [], brand = "Acme", domains = ["acme.example"], aliases } = {}) {
  const searchPerformance = parseSearchPerformance(`Pages,Clicks,Impressions\n/a,${clicks},100`);
  if (scope) searchPerformance.scope = parseScope(scope, "searchConsole");
  return {
    schemaVersion: 1, generatedAt: "2026-12-01T00:00:00Z", brand, site: { pages: [], discoveryErrors: [], truncated: false },
    searchPerformance, ai: analyzeObservations({ brand, aliases, domains, observations }),
  };
}

const answer = (query, extra = {}) => ({
  engine: "example-search", query, observedAt: "2026-11-05T09:00:00+09:00", mode: "web", locale: "ko-KR", region: "KR", run: 1,
  answer: "Acme is one option.", sources: ["https://acme.example/guide"], ...extra,
});
const search = (before, after) => compareReports(before, after).searchPerformance;
const reasons = (result) => result.reasons.map((reason) => [reason.code, reason.field ?? reason.side ?? null]);
const deltas = (result) => [result.clicks.delta, result.impressions.delta, result.ctr.delta];

test("site comparisons withhold diagnostic changes when a page could not be read", () => {
  const target = "https://example.org/";
  const after = report();
  after.site.pages.push({ target, status: 200, results: [] });
  for (const unavailable of [
    { status: 403 },
    { status: 200, pageAccess: { reason: "page-access-challenge", httpStatus: 200 } },
  ]) {
    const before = report();
    before.site.pages.push({ target, ...unavailable, results: [{ level: "FAIL" }, { level: "WARN" }] });
    const { site } = compareReports(before, after);
    assert.equal(site.comparable, false);
    assert.deepEqual(reasons(site), [["page-unavailable", "before"]]);
    assert.deepEqual([site.fail.delta, site.warn.delta], [null, null]);
  }
});

test("two completed seven-day windows with the same conditions are compared in original units", () => {
  const result = search(report({ clicks: 10 }), report({ clicks: 25, scope: { ...baseScope, period: week } }));
  assert.equal(result.status, "comparable");
  assert.deepEqual(result.reasons, []);
  assert.deepEqual(result.clicks, { before: 10, after: 25, delta: 15 });
  assert.deepEqual(result.impressions, { before: 100, after: 100, delta: 0 });
  assert.deepEqual([result.scope.before.period.start, result.scope.after.period.end], ["2026-11-02", "2026-11-15"]);
});

test("period length, filters, completeness and missing legacy conditions withhold changes with reasons", () => {
  const cases = [
    ["28 days", { ...baseScope, period: { start: "2026-11-09", end: "2026-12-06", complete: true } }, "different", [["period-length", "period"]]],
    ["same window", baseScope, "different", [["same-period", "period"]]],
    ["overlapping window", { ...baseScope, period: { start: "2026-11-03", end: "2026-11-09", complete: true } }, "different", [["period-overlap", "period"]]],
    ["country filter", { ...baseScope, period: week, filters: { country: "kor" } }, "different", [["different", "filters"]]],
    ["incomplete", { ...baseScope, period: { ...week, complete: false } }, "different", [["period-incomplete", "period.complete"]]],
    ["time zone", { ...baseScope, period: week, timeZone: "Asia/Seoul" }, "different", [["different", "timeZone"]]],
    ["aggregation", { ...baseScope, period: week, aggregation: "page" }, "different", [["different", "aggregation"]]],
    ["filters missing", { ...baseScope, period: week, filters: undefined }, "unverified", [["missing", "filters"]]],
    ["completeness missing", { ...baseScope, period: { start: week.start, end: week.end } }, "unverified", [["missing", "period.complete"]]],
  ];
  for (const [name, scope, status, expected] of cases) {
    const result = search(report(), report({ clicks: 25, scope }));
    assert.equal(result.status, status, name);
    assert.deepEqual(reasons(result), expected, name);
    assert.deepEqual(deltas(result), [null, null, null], name);
    assert.deepEqual([result.clicks.before, result.clicks.after], [10, 25], name);
  }
  const legacy = search(report({ scope: null }), report({ clicks: 25 }));
  assert.equal(legacy.status, "unverified");
  assert.deepEqual(reasons(legacy).map(([, field]) => field), ["property", "reportType", "searchType", "aggregation", "timeZone", "filters", "period"]);
  assert.deepEqual(deltas(legacy), [null, null, null]);
  assert.equal(legacy.clicks.before, 10);
  // "all"은 필터 없음과 같다.
  assert.equal(search(report({ scope: { ...baseScope, filters: { device: "All" } } }), report({ scope: { ...baseScope, period: week } })).status, "comparable");
});

test("questions A·B and B·C pair only B and report one-sided answers", () => {
  const before = report({ observations: [answer("A"), answer("B", { answer: "none", sources: [] })] });
  const after = report({ observations: [answer("B"), answer("C", { answer: "none", sources: [] })] });
  const [engine] = compareReports(before, after).ai.byEngine;
  assert.equal(engine.status, "comparable");
  assert.equal(engine.complete, false);
  assert.deepEqual([engine.paired.pairs, engine.paired.onlyBefore, engine.paired.onlyAfter, engine.paired.unverified], [1, 1, 1, { before: 0, after: 0 }]);
  assert.deepEqual(engine.paired.mentionRate, { before: 0, after: 1, delta: 1 });
  assert.deepEqual(engine.paired.citationRate, { before: 0, after: 1, delta: 1 });
  // 전체 표본의 원래 수치는 보이되, 표본 구성이 달라 전체 증감은 비운다.
  assert.deepEqual(engine.mentionRate, { before: 0.5, after: 0.5, delta: null });
  assert.deepEqual(engine.sampleSize, { before: 2, after: 2, delta: null });
  assert.deepEqual(engine.paired.observations.map((pair) => pair.query), ["B"]);
  assert.equal(engine.paired.observations[0].before.observedAt, "2026-11-05T09:00:00+09:00");
});

test("a different market, mode, region or run creates no pair", () => {
  for (const change of [{ locale: "ja-JP" }, { region: "JP" }, { mode: "app" }, { run: 2 }]) {
    const [engine] = compareReports(report({ observations: [answer("A")] }), report({ observations: [answer("A", change)] })).ai.byEngine;
    assert.deepEqual([engine.status, engine.paired.pairs, engine.paired.onlyBefore, engine.paired.onlyAfter], ["different", 0, 1, 1], JSON.stringify(change));
    assert.deepEqual(engine.reasons.map((reason) => reason.code), ["no-common-pairs"]);
    assert.deepEqual([engine.mentionRate.delta, engine.paired.mentionRate.delta], [null, null]);
  }
});

test("missing conditions, duplicate runs, model and ownership differences are never paired silently", () => {
  const engineOf = (before, after) => compareReports(before, after).ai.byEngine[0];
  const legacyAnswer = answer("A", { mode: undefined, region: undefined, run: undefined });
  for (const key of ["mode", "region", "run"]) delete legacyAnswer[key];
  const legacy = engineOf(report({ observations: [legacyAnswer] }), report({ observations: [answer("A")] }));
  assert.deepEqual([legacy.status, legacy.paired.pairs, legacy.paired.unverified], ["unverified", 0, { before: 1, after: 0 }]);
  assert.deepEqual(legacy.reasons[0].fields, ["mode", "region", "run"]);

  const duplicated = engineOf(report({ observations: [answer("A"), answer("A", { answer: "none" })] }), report({ observations: [answer("A")] }));
  assert.deepEqual([duplicated.status, duplicated.paired.pairs, duplicated.paired.unverified], ["unverified", 0, { before: 2, after: 1 }]);
  assert.ok(duplicated.reasons.some((reason) => reason.code === "duplicate-runs"));

  const model = engineOf(report({ observations: [answer("A", { model: "m1" })] }), report({ observations: [answer("A", { model: "m2" })] }));
  assert.deepEqual([model.status, model.paired.pairs, model.paired.modelDiffers], ["different", 0, 1]);
  const oneModel = engineOf(report({ observations: [answer("A", { model: "m1" })] }), report({ observations: [answer("A")] }));
  assert.equal(oneModel.status, "unverified");

  for (const [change, field] of [[{ domains: ["other.example"] }, "hosts"], [{ aliases: ["에이크미"] }, "terms"]]) {
    const result = engineOf(report({ observations: [answer("A")] }), report({ observations: [answer("A")], ...change }));
    assert.equal(result.status, "different", field);
    assert.deepEqual(result.reasons.map((reason) => [reason.code, reason.field]), [["definition-changed", field]]);
    assert.deepEqual([result.paired.pairs, result.paired.mentionRate.delta, result.mentionRate.delta], [1, null, null]);
  }
  const undefinedBefore = report({ observations: [answer("A")] });
  delete undefinedBefore.ai.definition;
  assert.equal(engineOf(undefinedBefore, report({ observations: [answer("A")] })).status, "unverified");
});

test("an answer without citations stays in the sample; failed and unanswered attempts do not", () => {
  const observations = [answer("A", { sources: [] }), { engine: "example-search", query: "B", observedAt: "2026-11-05", status: "failed", reason: "timeout" },
    { engine: "example-search", query: "C", observedAt: "2026-11-05", status: "no-answer" }];
  const ai = analyzeObservations({ brand: "Acme", domains: ["acme.example"], observations });
  assert.deepEqual([ai.sampleSize, ai.citations, ai.citationRate, ai.failures.map((row) => row.status)], [1, 0, 0, ["failed", "no-answer"]]);
  const result = compareReports(report({ observations }), report({ observations: [answer("A")] }));
  assert.deepEqual(result.ai.byEngine[0].paired.failures, { before: 2, after: 0, total: 2 });
  assert.deepEqual(result.ai.byEngine[0].paired.citationRate, { before: 0, after: 1, delta: 1 });
  const onlyFailures = compareReports(report({ observations: [observations[1]] }), report({ observations: [observations[1]] }));
  assert.equal(onlyFailures.ai.byEngine[0].engine, "example-search");
  assert.equal(onlyFailures.ai.byEngine[0].sampleSize.before, null);
  for (const bad of [{ status: "failed", answer: "x" }, { status: "failed", sources: [] }, { status: "skipped" }, { run: 0 }]) {
    assert.throws(() => analyzeObservations({ brand: "Acme", observations: [{ engine: "e", query: "q", observedAt: "2026-11-05", ...bad }] }), /observations\[0\]/);
  }
});

function mcpCompare(before, after) {
  const child = spawn(process.execPath, [cli, "mcp", "--lang", "en"], { stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = (message) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  return (async () => {
    send({ id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
    await lines.next();
    send({ method: "notifications/initialized" });
    send({ id: 2, method: "tools/call", params: { name: "compare_reports", arguments: { before, after } } });
    const { value } = await lines.next();
    child.stdin.end();
    await once(child, "close");
    return JSON.parse(JSON.parse(value).result.content[0].text);
  })();
}

test("old v1 and new reports give the same changes and withholding reasons in CLI, MCP and HTML", { timeout: 30000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "visibility-conditions-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const run = (...args) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: "utf8", timeout: 15000 });
    assert.equal(result.status, 0, result.stderr);
  };
  const load = async (path) => JSON.parse(await readFile(join(dir, path), "utf8"));
  run(example("search-console/before.config.json"), "--out", "before");
  run(example("search-console/after.config.json"), "--out", "after");
  run(example("search-console/config.json"), "--out", "legacy");
  const reports = { before: await load("before/report.json"), after: await load("after/report.json") };
  // 조건·판정 설정이 없는 이전 v1 보고서
  const old = structuredClone(await load("legacy/report.json"));
  assert.equal(old.searchPerformance.scope, undefined);
  old.ai = { sampleSize: 1, mentions: 1, citations: 0, mentionRate: 1, citationRate: 0,
    byEngine: [{ engine: "example-search", sampleSize: 1, mentionRate: 1, citationRate: 0 }],
    records: [{ engine: "example-search", query: "A", observedAt: "2026-10-01", mentioned: true, cited: false }] };
  await writeFile(join(dir, "old.json"), JSON.stringify(old));
  reports.old = old;

  for (const [first, second, status] of [["old", "old", "unverified"], ["old", "after", "unverified"], ["before", "after", "comparable"]]) {
    const out = `diff-${first}-${second}`;
    const path = (name) => (name === "old" ? "old.json" : `${name}/report.json`);
    run("compare", path(first), path(second), "--out", out, "--lang", "en");
    const fromCli = await load(`${out}/report.json`);
    const fromMcp = await mcpCompare(reports[first], reports[second]);
    assert.equal(fromCli.searchPerformance.status, status, out);
    assert.deepEqual(fromMcp.searchPerformance, fromCli.searchPerformance);
    assert.deepEqual(fromMcp.ai, fromCli.ai);
    assert.deepEqual(fromMcp.site, fromCli.site);
    const html = await readFile(join(dir, out, "index.html"), "utf8");
    for (const reason of fromCli.searchPerformance.reasons) assert.ok(html.includes(reason.message), reason.message);
    if (status === "comparable") {
      assert.equal(fromCli.searchPerformance.clicks.delta, 5);
      assert.equal(fromCli.searchPerformance.impressions.delta, 290);
      assert.match(html, /Comparable/);
      assert.match(html, /\+290/);
    } else {
      assert.deepEqual(deltas(fromCli.searchPerformance), [null, null, null]);
      assert.match(html, /Conditions unverified/);
    }
  }
});

test("the documented AI comparison example pairs both questions", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "visibility-ai-example-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const args of [[example("ai-comparison/before.config.json"), "--out", "before"], [example("ai-comparison/after.config.json"), "--out", "after"], ["compare", "before/report.json", "after/report.json", "--out", "diff"]]) {
    assert.equal(spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: "utf8", timeout: 15000 }).status, 0);
  }
  const [engine] = JSON.parse(await readFile(join(dir, "diff/report.json"), "utf8")).ai.byEngine;
  assert.deepEqual([engine.status, engine.paired.pairs, engine.citationRate], ["comparable", 2, { before: 0.5, after: 1, delta: 0.5 }]);
  const html = await readFile(join(dir, "diff/index.html"), "utf8");
  assert.match(html, /\+50%p/);
  assert.match(html, /공통 관측 쌍 2개/);
});

// 1.10.1까지의 보고서: 언급 판정 규칙 기록이 없고 '가온에서는'을 언급으로 세지 않았다.
function beforeMentionRule(current) {
  const old = structuredClone(current);
  delete old.ai.definition.mentionRule;
  for (const brand of old.ai.competition?.brands ?? []) delete brand.definition.mentionRule;
  return old;
}

test("reports counted with different mention rules are not compared when a Korean name is tracked", () => {
  const observations = [answer("A", { answer: "가온에서는 Acme 연동을 지원합니다." })];
  const withRival = (brand, rival) => {
    const current = report({ brand, observations });
    current.ai = analyzeObservations({ brand, domains: ["acme.example"], competitors: [{ brand: rival }], observations });
    return current;
  };

  const korean = report({ brand: "가온", observations });
  const old = beforeMentionRule(korean);
  old.ai.mentionRate = old.ai.byEngine[0].mentionRate = 0;
  old.ai.records[0].mentioned = false;
  for (const [before, after] of [[old, korean], [korean, old]]) {
    const result = compareReports(before, after);
    const [engine] = result.ai.byEngine;
    assert.equal(engine.status, "different");
    assert.deepEqual(engine.reasons.map((reason) => reason.code), ["mention-rule-differs"]);
    assert.deepEqual([engine.mentionRate.delta, engine.paired.mentionRate.delta], [null, null]);
    assert.match(renderComparison(result), /언급 집계 규칙이 달라/);
  }
  assert.equal(compareReports(korean, korean).ai.byEngine[0].status, "comparable");
  assert.equal(compareReports(old, old).ai.byEngine[0].status, "comparable");

  // 한글로 끝나는 이름이 없으면 두 규칙의 결과가 같으므로 계속 비교한다.
  const latin = report({ observations });
  assert.equal(compareReports(beforeMentionRule(latin), latin).ai.byEngine[0].mentionRate.delta, 0);
  const latinOnly = withRival("Acme", "Nova");
  assert.equal(compareReports(beforeMentionRule(latinOnly), latinOnly).ai.competition.brands[0].shareOfVoice.delta, 0);

  // 경쟁사만 한글이면 자사 언급률은 비교하고, 그 경쟁사의 비율과 전체 SoV는 비교하지 않는다.
  const mixed = withRival("Acme", "가온");
  const result = compareReports(beforeMentionRule(mixed), mixed);
  const [own, rival] = result.ai.competition.brands;
  assert.equal(result.ai.byEngine[0].status, "comparable");
  assert.deepEqual([own.mentionRate.delta, own.shareOfVoice.delta, rival.mentionRate.delta, rival.shareOfVoice.delta], [0, null, null, null]);
  assert.deepEqual(result.ai.competition.reasons.map((reason) => [reason.code, reason.brand]), [["mention-rule-differs", "가온"]]);
  assert.match(renderComparison(result), /가온: 언급 집계 규칙이 달라/);
  assert.deepEqual(compareReports(mixed, mixed).ai.competition.reasons, []);
});

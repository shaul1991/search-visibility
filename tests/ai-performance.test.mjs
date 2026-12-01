import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseBingAiPerformance, parseGoogleAiPerformance } from "../skills/seo-orchestrator/scripts/ai-performance.mjs";

const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url));
const example = (path) => fileURLToPath(new URL(`../examples/${path}`, import.meta.url));

async function publish(t, config, lang = "ko") {
  const dir = await mkdtemp(join(tmpdir(), "visibility-ai-performance-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const result = spawnSync(process.execPath, [cli, config, "--out", "report", "--lang", lang], { cwd: dir, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return {
    dir, stdout: result.stdout,
    json: JSON.parse(await readFile(join(dir, "report/report.json"), "utf8")),
    html: await readFile(join(dir, "report/index.html"), "utf8"),
  };
}
const rowsOf = (html) => [...html.matchAll(/<tr><th scope="row">(.*?)<\/th>(.*?)<\/tr>/g)]
  .map(([, first, rest]) => [first, ...[...rest.matchAll(/<td>(.*?)<\/td>/g)].map(([, cell]) => cell)]);

test("the existing Search Console CSV keeps 15 clicks, 1,250 impressions and 1.2% CTR", async (t) => {
  const { json, html } = await publish(t, example("search-console/config.json"));
  assert.deepEqual([json.searchPerformance.clicks, json.searchPerformance.impressions, json.searchPerformance.ctr], [15, 1250, 0.012]);
  assert.equal(json.aiPerformance, undefined);
  assert.match(html, /<dt>클릭률<\/dt><dd>1\.2%/);
});

test("web search impressions and generative AI impressions are shown side by side, never added", async (t) => {
  const { json, html, stdout } = await publish(t, example("google-ai/performance.config.json"));
  assert.equal(json.searchPerformance.impressions, 1250);
  const { google, bing } = json.aiPerformance;
  assert.equal(bing, null);
  assert.deepEqual([google.totalImpressions, google.rowImpressions, google.clicks, google.ctr, google.dimension], [200, 230, null, null, "page"]);
  assert.equal(google.scope.reportType, "generative-ai-search");
  assert.deepEqual(google.scope.period, { start: "2026-11-09", end: "2026-11-15", days: 7, complete: true });
  const rows = rowsOf(html);
  const value = (source, metric) => rows.find((row) => row[0].startsWith(source) && row[1] === metric)?.slice(2, 4);
  const googleName = "Google 생성형 AI 실적(검색)";
  assert.deepEqual(value(googleName, "속성 전체 노출수(차트 합계)"), ["200", "노출"]);
  assert.deepEqual(value(googleName, "가져온 표의 행 합계"), ["230", "노출"]);
  assert.deepEqual(value(googleName, "클릭수"), ["미제공", "클릭"]);
  assert.deepEqual(value(googleName, "CTR"), ["미제공", "%"]);
  assert.deepEqual(value("Google 검색 결과 실적", "총노출수"), ["1,250", "노출"]);
  assert.doesNotMatch(html, /1,450|1,480/);
  assert.match(html, /더하지 않음/);
  assert.match(html, /속성·기간·시간대·필터·검색 유형 기록이 같습니다/);
  assert.match(stdout, /속성 합계 200 · 행 합계 230/);
});

test("Bing Citation Share keeps its source rate and its own denominator next to the observed citation rate", async (t) => {
  const { json, html } = await publish(t, example("bing-ai/performance.config.json"), "en");
  const { bing } = json.aiPerformance;
  assert.equal(bing.totalCitations, 42);
  assert.deepEqual(bing.citationShare.map((row) => [row.shareText, row.share, row.citations]), [["12.5%", 0.125, 5], ["0%", 0, 0], [null, null, null]]);
  assert.equal(bing.citationShare[0].period.days, 7);
  assert.equal(json.ai.citationRate, 0.5);
  const rows = rowsOf(html);
  const share = rows.find((row) => row[1] === "Citation Share · deutsche Kinderbücher online");
  assert.deepEqual(share.slice(0, 4), ["Bing AI Performance", "Citation Share · deutsche Kinderbücher online", "12.5%", "%"]);
  assert.match(share[4], /Denominator: citations attributed to all sites for this grounding query/);
  const observed = rows.find((row) => row[0] === "Directly observed answers");
  assert.deepEqual(observed.slice(1, 4), ["Owned-source citation rate", "50% (1/2)", "%"]);
  assert.match(observed[4], /Denominator: 2 observed answers/);
  assert.equal(rows.find((row) => row[1] === "Citation Share · German picture books")[2], "Not provided");
  assert.equal(rows.find((row) => row[1] === "Citation Share · 독일어 그림책 서점")[2], "0%");
});

test("a real zero differs from a value that was not provided", () => {
  const google = parseGoogleAiPerformance("Pages,Impressions\n/a,0\n/b,-\n/c,", { totalImpressions: 0 });
  assert.deepEqual([google.totalImpressions, google.rowImpressions, google.rowsWithoutImpressions, google.rows.map((row) => row.impressions)], [0, 0, 2, [0, null, null]]);
  const empty = parseGoogleAiPerformance("날짜,노출수\n");
  assert.deepEqual([empty.totalImpressions, empty.rowImpressions, empty.rowCount, empty.scope.filters, empty.scope.period], [null, null, 0, null, null]);
  assert.deepEqual([parseBingAiPerformance({ totalCitations: 0 }).totalCitations, parseBingAiPerformance({}).totalCitations], [0, null]);
  assert.deepEqual(parseBingAiPerformance({ citationShare: [{ groundingQuery: "q", share: "<1%" }] }).citationShare[0].share, null);
});

test("each new input alone publishes a report, and mislabelled or malformed inputs are rejected", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "visibility-ai-input-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "ai.csv"), "Countries,Impressions\nKOR,5\n");
  await writeFile(join(dir, "bing.json"), JSON.stringify({ totalCitations: 3 }));
  await writeFile(join(dir, "web.csv"), "Pages,Clicks,Impressions\n/a,1,5\n");
  const run = (config) => {
    return writeFile(join(dir, "config.json"), JSON.stringify(config))
      .then(() => spawnSync(process.execPath, [cli, "config.json", "--lang", "en"], { cwd: dir, encoding: "utf8" }));
  };
  for (const config of [{ googleAiPerformance: "ai.csv" }, { bingAiPerformance: "bing.json" }]) assert.equal((await run(config)).status, 0, JSON.stringify(config));
  const wrong = await run({ googleAiPerformance: "web.csv" });
  assert.equal(wrong.status, 2);
  assert.match(wrong.stderr, /searchConsole/);
  for (const config of [{ googleAiPerformance: 1 }, { googleAiPerformance: { file: "ai.csv", totalImpressions: -1 } }, { googleAiPerformance: { file: "ai.csv", periods: {} } },
    { bingAiPerformance: "absent.json" }, { searchConsole: { file: "web.csv", period: { start: "2026-11-02", end: "2026-11-01" } } }]) {
    assert.equal((await run(config)).status, 2, JSON.stringify(config));
  }
  for (const bad of [{ citationShare: [{ groundingQuery: "q", share: 12.5 }] }, { citationShare: [{ share: "1%" }] }, { citationShare: [{ groundingQuery: "q", share: "120%" }] }, { totalCitation: 1 }]) {
    assert.throws(() => parseBingAiPerformance(bad));
  }
});

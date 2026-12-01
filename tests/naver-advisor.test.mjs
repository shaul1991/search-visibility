import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseNaverAdvisor } from "../skills/seo-orchestrator/scripts/naver-advisor.mjs";

const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url));
const example = (path) => fileURLToPath(new URL(`../examples/korea-search/${path}`, import.meta.url));

async function publish(t, config) {
  const dir = await mkdtemp(join(tmpdir(), "visibility-naver-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const result = spawnSync(process.execPath, [cli, example(config), "--out", "report", "--lang", "ko"], { cwd: dir, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const json = JSON.parse(await readFile(join(dir, "report/report.json"), "utf8"));
  const html = await readFile(join(dir, "report/index.html"), "utf8");
  return { json, html, section: html.slice(html.indexOf('<section aria-labelledby="naver">')), naver: json.naverSearchAdvisor };
}
const codes = (naver) => naver.actions.map((action) => (action.stage ? `${action.code}:${action.stage}` : action.code));

test("(a) rising robots errors between comparable periods lead to a blocking rule check", async (t) => {
  const { naver, section } = await publish(t, "advisor-blocked.config.json");
  assert.deepEqual(codes(naver), ["check-robots", "not-collected:index", "not-collected:webSearch"]);
  assert.equal(naver.actions[0].increased, true);
  const [trend] = naver.trends;
  assert.equal(trend.status, "comparable");
  assert.deepEqual(trend.errors.map((error) => [error.type, error.before, error.after, error.delta]), [["로봇 비허용", 2, 31, 29], ["서버 오류", 0, 0, 0]]);
  assert.match(section, /차단 규칙 확인: 로봇 비허용 오류가 늘었습니다/);
  assert.match(section, /2026-11-16 – 2026-11-22/);
  assert.match(section, /2026-11-24/);
  assert.match(section, /색인: 미수집/);
});

test("(b) crawl and index values with little web exposure lead to a period and page performance review", async (t) => {
  const { naver, section } = await publish(t, "advisor-low-exposure.config.json");
  assert.deepEqual(codes(naver), ["review-web-performance"]);
  assert.deepEqual([naver.webSearch[0].impressions, naver.webSearch[0].clicks, naver.webSearch[0].updatedAt], [3, 0, "2026-11-15"]);
  assert.deepEqual(naver.index[0].metrics.map((metric) => [metric.name, metric.value]), [["색인", 120], ["수집제한", 4], ["색인제외", 0]]);
  for (const text of [/웹 검색 조회 기간과 페이지별 실적을 검토/, /특정 URL의 미색인 원인을 판단할 수 없습니다/, /업데이트 기준일/, /조회 기간/, /PC \+ Mobile/,
    /전환율을 계산하지 않습니다/, /VIEW·블로그·검색 광고가 포함되지 않으며/]) assert.match(section, text);
  assert.doesNotMatch(JSON.stringify(naver), /rate|ratio|ctr/i);
});

test("(c) crawl-only data marks index and performance as not collected, and omitted counts stay distinct from zero", async (t) => {
  const { naver, section } = await publish(t, "advisor-crawl-only.config.json");
  assert.deepEqual(codes(naver), ["not-collected:index", "not-collected:webSearch"]);
  assert.deepEqual(naver.crawl[0].errors.map((error) => error.count), [0, null]);
  assert.equal(naver.crawl[0].period, null);
  assert.equal(naver.trends[0].status, "unverified");
  assert.match(section, /로봇 비허용<\/td><td>0<\/td>/);
  assert.match(section, /서버 오류<\/td><td>미기록<\/td>/);
  assert.match(section, /웹 검색 실적: 미수집/);
});

test("trends are withheld for different conditions, and invalid records are rejected", () => {
  const entry = (start, end, extra = {}) => ({ report: "수집 현황", aggregation: "사이트", period: { start, end, complete: true }, errors: [{ type: "로봇 비허용", count: 5 }], ...extra });
  const different = parseNaverAdvisor({ site: "s", crawl: [entry("2026-11-01", "2026-11-07", { errors: [{ type: "로봇 비허용", count: 1 }] }), entry("2026-11-08", "2026-11-30")] });
  assert.equal(different.trends[0].status, "different");
  assert.equal(different.trends[0].errors[0].delta, null);
  assert.deepEqual([different.actions[0].code, different.actions[0].increased], ["check-robots", false]);
  const devices = parseNaverAdvisor({ site: "s", crawl: [entry("2026-11-01", "2026-11-07", { device: "PC" }), entry("2026-11-08", "2026-11-14")] });
  assert.equal(devices.trends[0].status, "unverified");
  for (const bad of [
    {}, { site: "s" }, { site: "s", crawl: [] }, { site: "s", index: [{ report: "r", metrics: [] }] },
    { site: "s", webSearch: [{ report: "r", impressions: -1 }] }, { site: "s", webSearch: [{ report: "r", ctr: 1 }] },
    { site: "s", crawl: [{ errors: [{ type: "x", count: 1 }] }] }, { site: "s", crawl: [entry("2026-11-01", "2026-11-07", { errors: [{ count: 1 }] })] },
    { site: "s", crawl: [entry("2026-11-01", "2026-11-07", { errors: [{ type: "a", category: "x" }] })] },
  ]) assert.throws(() => parseNaverAdvisor(bad), undefined, JSON.stringify(bad));
});

test("the existing Naver AI Briefing example keeps its observed citation rate", async (t) => {
  const { json } = await publish(t, "naver-ai-briefing.config.json");
  assert.deepEqual([json.ai.sampleSize, json.ai.mentions, json.ai.citations, json.ai.citationRate], [2, 2, 1, 0.5]);
  assert.equal(json.naverSearchAdvisor, undefined);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { analyzeObservations } from "../skills/seo-orchestrator/scripts/observations.mjs";
import { compareReports, renderComparison } from "../skills/seo-orchestrator/scripts/visibility-comparison.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";

const config = JSON.parse(await readFile(new URL("./fixtures/competition.json", import.meta.url)));
const report = ai => ({
  schemaVersion: 1, generatedAt: "2026-11-29", brand: config.brand,
  site: { pages: [], discoveryErrors: [], truncated: false }, searchPerformance: null, ai,
});

test("competitive rates count a brand once per answer and retain exact gap evidence", () => {
  const { competition } = analyzeObservations(config);
  assert.deepEqual(competition.brands.map(row => [row.mentionRate, row.citationRate, row.shareOfVoice]),
    [[0.5, 0.5, 1 / 3], [0.5, 0.5, 1 / 3], [0.5, null, 1 / 3]]);
  assert.deepEqual(competition.citationGaps.map(({ query, competitors }) => [query, competitors]), [
    ["<hubble>", [{ brand: "Nova", matchedSources: ["https://profiles.example/nova/docs"] }]],
  ]);
});

test("competition distinguishes missing ownership, an empty sample, and invalid definitions", () => {
  const unknown = analyzeObservations({ ...config, domains: [] }).competition;
  assert.equal(unknown.tracksCitationGaps, false);
  assert.deepEqual(unknown.citationGaps, []);
  assert.equal(analyzeObservations({ ...config, observations: [] }).competition.brands[0].shareOfVoice, null);
  assert.equal(analyzeObservations({ ...config, competitors: [] }).competition, undefined);
  assert.throws(() => analyzeObservations({ ...config, competitors: [null] }), /competitors/);
  assert.throws(() => analyzeObservations({ ...config, competitors: [{ brand: "ＮＯＶＡ" }, config.competitors[0]] }), /Nova/);
});

test("competitive comparison handles order, changed rosters, legacy data, and HTML input", () => {
  const before = report(analyzeObservations(config));
  const after = report(analyzeObservations({ ...config,
    competitors: config.competitors.slice().reverse(), observations: config.observations.slice(1),
  }));
  const comparison = compareReports(before, after);
  assert.equal(comparison.ai.competition.sameRoster, true);
  // 표본 구성이 다르고 수집 조건이 없으면 SoV 증감을 비운다.
  assert.equal(comparison.ai.competition.completeSample, false);
  assert.deepEqual(comparison.ai.competition.brands[0].shareOfVoice, { before: 1 / 3, after: 0.5, delta: null });
  const conditions = { mode: "web", locale: "ko-KR", region: "KR", run: 1 };
  const observed = config.observations.map(row => ({ ...row, ...conditions }));
  const matched = compareReports(report(analyzeObservations({ ...config, observations: observed })),
    report(analyzeObservations({ ...config, observations: observed.map((row, index) => ({ ...row, answer: index ? row.answer : "가온" })) })));
  assert.equal(matched.ai.competition.completeSample, true);
  assert.equal(typeof matched.ai.competition.brands[0].shareOfVoice.delta, "number");
  assert.equal(comparison.ai.competition.before.citationGaps.length, 1);
  assert.equal(comparison.ai.competition.after.citationGaps.length, 0);
  const html = withLocale("en", () => renderComparison(comparison));
  assert.match(html, /Citation Gap/);
  assert.match(html, /&lt;hubble&gt;/);
  const changed = report(analyzeObservations({ ...config, competitors: config.competitors.slice(0, 1) }));
  assert.equal(compareReports(before, changed).ai.competition.brands[0].shareOfVoice.delta, null);
  const legacy = report(analyzeObservations({ ...config, competitors: [] }));
  assert.equal(compareReports(legacy, before).ai.competition.brands[0].shareOfVoice.before, null);
});

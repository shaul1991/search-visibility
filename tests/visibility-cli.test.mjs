import test from "node:test";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile, spawnSync } from "node:child_process";

import { promisify } from "node:util";
import { auditHelp } from "../skills/seo-orchestrator/scripts/audit-help.mjs";
import { startHttpFixture } from "./loopback.mjs";

const exec = promisify(execFile);
const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url));
const demo = fileURLToPath(new URL("../examples/demo/config.json", import.meta.url));

function run(cwd, ...args) {
  return spawnSync(process.execPath, [cli, ...args], {cwd, encoding:"utf8", timeout:15000});
}

test("seo-check identifies the same help in JSON and terminal output", () => {
  const checker = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/seo-check.mjs", import.meta.url));
  const file = fileURLToPath(new URL("./fixtures/good.html", import.meta.url));
  for (const language of ["ko", "en"]) {
    const invoke = (...options) => spawnSync(process.execPath, [checker, file, "--lang", language, ...options], { encoding: "utf8" });
    const { results, checkHelp } = JSON.parse(invoke("--json").stdout);
    const title = results.find(finding => finding.item === "<title>");
    assert.equal(title.checkId, "title");
    assert.deepEqual(checkHelp.title, auditHelp("title", language));
    for (const { checkId } of results) assert.ok(Object.hasOwn(checkHelp, checkId), checkId);
    const output = invoke().stdout;
    assert.match(output, language === "en" ? /Check help/ : /항목별 도움말/);
    assert.ok(output.includes(checkHelp.title.text));
  }
});

test("offline demonstration produces both formats, gates findings and preserves previous output", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-demo-"));
  t.after(() => rm(cwd, {recursive:true, force:true}));
  const first = run(cwd, demo, "--out", "report");
  assert.equal(first.status, 0, first.stderr);
  const json = await readFile(join(cwd, "report", "report.json"), "utf8");
  const report = JSON.parse(json);
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.sample, true);
  assert.equal(report.site.pages.length, 2);
  assert.deepEqual([report.ai.sampleSize, report.ai.mentions, report.ai.citations], [3,2,1]);
  assert.deepEqual([report.searchPerformance.clicks, report.searchPerformance.impressions], [20,350]);
  assert.match(await readFile(join(cwd, "report", "index.html"), "utf8"), /합성 예시/);
  assert.equal(run(cwd, demo, "--out", "report").status, 2);
  assert.equal(await readFile(join(cwd, "report", "report.json"), "utf8"), json);
  assert.equal(run(cwd, demo, "--out", "strict", "--fail-on-findings").status, 1);
});

test("collection failures retain partial results, invalid configuration creates no report", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-partial-"));
  t.after(() => rm(cwd, {recursive:true, force:true}));
  await writeFile(join(cwd, "page.html"), "<title>Test</title>");
  await writeFile(join(cwd, "site.json"), JSON.stringify({targets:["missing.html","page.html"]}));
  assert.equal(run(cwd, "site.json", "--out", "partial").status, 2);
  const report = JSON.parse(await readFile(join(cwd, "partial/report.json"), "utf8"));
  assert.ok(report.site.pages[0].error);
  assert.ok(report.site.pages[1].results.length);
  assert.equal(report.ai.mentionRate, null);
  await writeFile(join(cwd, "broken.json"), JSON.stringify({serchConsole:"typo.csv"}));
  assert.equal(run(cwd, "broken.json", "--out", "invalid").status, 2);
  await assert.rejects(readFile(join(cwd, "invalid/index.html")), {code:"ENOENT"});
});

test("CLI attributes citations to the selected account on a shared international host", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-account-"));
  t.after(() => rm(cwd, {recursive: true, force: true}));
  const account = "https://bücher.example/링킵";
  const config = {
    brand: "lnkib",
    ownedUrlPrefixes: [account],
    observations: [account + "/guide", account + "-other/guide"].map(source => ({
      engine: "Example", locale: "de-DE", query: "Hilfe", observedAt: "2026-11-26",
      answer: "Ein Leitfaden.", sources: [source],
    })),
  };
  await writeFile(join(cwd, "config.json"), JSON.stringify(config));
  const result = run(cwd, "config.json", "--out", "report");
  assert.equal(result.status, 0, result.stderr);
  const {ai} = JSON.parse(await readFile(join(cwd, "report/report.json"), "utf8"));
  assert.equal(ai.citationRate, 0.5);
  assert.deepEqual(ai.records.map(row => row.cited), [true, false]);
  assert.equal(ai.records[0].matchedSources[0], new URL(account + "/guide").href);
  const html = await readFile(join(cwd, "report/index.html"), "utf8");
  assert.match(html, /소유 출처 인용률/);
});

test("both CLIs run through a symlinked skill directory", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-installed-"));
  t.after(() => rm(cwd, {recursive: true, force: true}));
  const skillLink = join(cwd, "seo-orchestrator");
  await symlink(dirname(dirname(cli)), skillLink, "junction");

  const report = spawnSync(process.execPath, [
    join(skillLink, "scripts", "visibility.mjs"), demo, "--out", "report",
  ], {cwd, encoding: "utf8", timeout: 15000});
  assert.equal(report.status, 0, report.stderr);
  assert.equal(JSON.parse(await readFile(join(cwd, "report", "report.json"), "utf8")).sample, true);

  const page = fileURLToPath(new URL("./fixtures/good.html", import.meta.url));
  const audit = spawnSync(process.execPath, [
    join(skillLink, "scripts", "seo-check.mjs"), page, "--json", "--lang", "en",
  ], {cwd, encoding: "utf8", timeout: 15000});
  assert.equal(audit.status, 0, audit.stderr);
  const { results } = JSON.parse(audit.stdout);
  assert.ok(results.some(finding => finding.channel === "General" && finding.item === "Scope"));
});

test("language precedence localizes output while preserving measurements and input text", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-language-"));
  t.after(() => rm(cwd, {recursive: true, force: true}));
  await writeFile(join(cwd, "page.html"), "<html lang=ko><title>쿠버네티스</title>");
  await writeFile(join(cwd, "search.csv"), "\uFEFF검색어,클릭수,노출수\n쿠버네티스,123,1234\n");
  await writeFile(join(cwd, "config.json"), JSON.stringify({
    locale: "en", targets: ["page.html"], searchConsole: "search.csv",
  }));

  const reports = [];
  for (const lang of ["en", "ko"]) {
    const flags = lang === "en" ? [] : ["--lang=ko"];
    const result = run(cwd, "config.json", "--out", lang, ...flags);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, lang === "en" ? /Pages: 1/ : /페이지 1개/);
    const json = JSON.parse(await readFile(join(cwd, lang, "report.json"), "utf8"));
    const html = await readFile(join(cwd, lang, "index.html"), "utf8");
    assert.equal(json.locale, lang);
    assert.match(html, new RegExp(`<html lang="${lang}">`));
    assert.match(html, lang === "en" ? /Technical checks by page/ : /페이지별 기술 진단/);
    assert.match(html, /1,234/);
    assert.match(html, /쿠버네티스/);
    const image = json.site.pages[0].results.find(finding => finding.item === "og:image");
    assert.equal(image.detail, lang === "en" ? "Missing" : "없음");
    const canonical = json.site.pages[0].results.find(finding => finding.item === "canonical");
    assert.equal(canonical.channel, lang === "en" ? "General" : "공통");
    assert.equal(canonical.detail, lang === "en" ? "Missing" : "없음");
    reports.push(json);
  }

  assert.deepEqual(reports[0].searchPerformance, reports[1].searchPerformance);
  assert.deepEqual(reports[0].ai, reports[1].ai);
  const levels = report => report.site.pages[0].results.map(finding => [finding.level, finding.skill]);
  assert.deepEqual(levels(reports[0]), levels(reports[1]));
});

test("language help and validation work before collecting inputs", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-language-validation-"));
  t.after(() => rm(cwd, {recursive: true, force: true}));
  // Without --lang, --help follows the environment locale (LC_ALL first).
  assert.match(spawnSync(process.execPath, [cli, "--help"], {cwd, encoding:"utf8", timeout:15000, env:{...process.env, LC_ALL:"ko_KR.UTF-8"}}).stdout, /사용법/);
  assert.match(run(cwd, "--help", "--lang", "en").stdout, /Usage:/);
  assert.equal(run(cwd, "--help", "--lang", "de").status, 2);
  await writeFile(join(cwd, "config.json"), JSON.stringify({locale: null}));
  assert.match(run(cwd, "config.json").stderr, /Language must be en or ko/);
  await writeFile(join(cwd, "config.json"), JSON.stringify({locale: "en", searchConsole: 42}));
  assert.match(run(cwd, "config.json").stderr, /searchConsole must be a CSV file path/);
  assert.match(run(cwd, "config.json", "--lang", "ko").stderr, /CSV 파일 경로가 필요합니다/);
});

test("selected CI rules gate URLs and configs, retain artifacts, and preserve application-error exits", { timeout: 30000 }, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-ci-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  let robotsReadable = true;
  const { origin, tcp } = await startHttpFixture(t, url => {
    if (url.pathname === "/robots.txt") return robotsReadable
      ? { headers: { "content-type": "text/plain" }, body: "User-agent: GPTBot\nDisallow: /\nUser-agent: ChatGPT-User\nDisallow: /" }
      : { status: 503 };
    if (url.pathname === "/guide") return {
      headers: { "content-type": "text/html", link: `<${url.href}>; rel="canonical"` },
      body: '<title>CI Fixture</title><meta name="robots" content="none">',
    };
    if (url.pathname === "/no-canonical") return {
      headers: { "content-type": "text/html" }, body: "<title>CI Fixture</title>",
    };
    if (url.pathname === "/unavailable") return {
      status: 503, headers: { "content-type": "text/html" },
      body: `<head><title>Temporarily unavailable</title><link rel="canonical" href="${url.href}"></head>`,
    };
    return { status: 404 };
  });
  if (!tcp) return t.skip("CLI child process requires the TCP transport");

  const url = origin + "/guide";
  async function audit(out, args) {
    const result = await exec(process.execPath, [cli, ...args, "--out", out, "--lang", "en"], { cwd, timeout: 15000 })
      .then(output => ({ ...output, code: 0 }), error => {
        if (typeof error.code !== "number") throw error;
        return error;
      });
    const artifact = JSON.parse(await readFile(join(cwd, out, "report.json"), "utf8"));
    return { ...result, artifact };
  }

  const pass = await audit("selected-pass", [url, "--fail-on", "missing-canonical,blocked-ai-bots", "--format", "json"]);
  assert.equal(pass.code, 0, pass.stderr);
  assert.equal(pass.artifact.ciGate.status, "pass");
  assert.deepEqual(JSON.parse(pass.stdout), pass.artifact.ciGate);
  assert.ok(pass.artifact.site.pages[0].results.some(finding => finding.level === "FAIL"));
  assert.equal(pass.artifact.site.pages[0].ciRules.noindex.status, "fail");

  const legacy = await audit("legacy-ci", [url, "--ci"]);
  assert.equal(legacy.code, 1, legacy.stderr);

  const missing = await audit("missing", [origin + "/no-canonical", "--ci", "--fail-on", "missing-canonical", "--format", "markdown"]);
  assert.equal(missing.code, 1, missing.stderr);
  assert.equal(missing.artifact.ciGate.status, "fail");
  assert.match(missing.stdout, /missing-canonical/);
  assert.match(missing.stdout, /no-canonical/);
  assert.match(missing.stdout, /Check help/);
  assert.match(missing.stdout, /Developers use this CI rule to catch missing canonical declarations/);

  const text = await audit("severity-text", [origin + "/no-canonical", "--ci", "--ci-format", "text"]);
  assert.equal(text.code, 1, text.stderr);
  assert.match(text.stdout, /Check help/);
  assert.match(text.stdout, /\x60ci-score\x60/);
  assert.match(text.stdout, /\x60ci-severity\x60/);

  const excluded = await audit("excluded", [url, "--expect-excluded", "--fail-on", "noindex", "--format", "json"]);
  assert.equal(excluded.code, 0, excluded.stderr);
  assert.equal(excluded.artifact.ciGate.checks[0].status, "skipped");

  const unavailable = await audit("unavailable", [origin + "/unavailable", "--fail-on", "missing-canonical,blocked-ai-bots", "--format", "json"]);
  assert.equal(unavailable.code, 2, unavailable.stderr);
  const [unavailablePage] = unavailable.artifact.site.pages;
  assert.deepEqual(unavailablePage.pageAccess, { reason: "page-http-error", httpStatus: 503 });
  assert.deepEqual(unavailablePage.canonical.html, []);
  assert.ok(!unavailablePage.results.some(({ detail }) => detail.includes("Temporarily unavailable")));
  assert.equal(unavailable.artifact.site.score.value, null);
  assert.match(await readFile(join(cwd, "unavailable", "index.html"), "utf8"), /1 with unavailable page content/);
  assert.equal(unavailablePage.robots.fetch.state, "read");
  assert.equal(unavailable.artifact.ciGate.status, "unverified");
  assert.deepEqual(unavailable.artifact.ciGate.checks.map(({ reason, values }) => [reason, values]), [
    ["page-http-error", ["503"]],
    ["page-http-error", ["503"]],
  ]);

  await writeFile(join(cwd, "config.json"), JSON.stringify({ targets: [url], failOn: ["blocked-ai-bots"] }));
  robotsReadable = false;
  const unknown = await audit("unknown", ["config.json", "--ci", "--format", "json"]);
  assert.equal(unknown.code, 2, unknown.stderr);
  assert.equal(unknown.artifact.ciGate.status, "unverified");
  assert.deepEqual(JSON.parse(unknown.stdout), unknown.artifact.ciGate);

  await writeFile(join(cwd, "config.json"), JSON.stringify({ targets: ["missing.html"], failOn: ["noindex"] }));
  const partial = await audit("partial", ["config.json", "--ci", "--format", "json"]);
  assert.equal(partial.code, 2, partial.stderr);
  assert.equal(partial.artifact.ciGate.status, "unverified");
  assert.ok(partial.artifact.site.pages[0].error);
});

test("invalid CI flags and configured rule IDs are rejected before creating reports", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-ci-invalid-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(join(cwd, "config.json"), JSON.stringify({ failOn: ["unknown-check"] }));
  for (const [input, ...options] of [
    ["config.json"],
    ["https://example.invalid/", "--fail-on", "noindex,unknown-check"],
    ["https://example.invalid/", "--ci", "--format", "sarif"],
  ]) {
    const result = run(cwd, input, ...options, "--out", "invalid", "--lang", "en");
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /failOn|fail-on|sarif|format/i);
    await assert.rejects(readFile(join(cwd, "invalid", "index.html")), { code: "ENOENT" });
  }
});

test("URL audit modes follow redirects and publish the same findings as a config", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-url-"));
  t.after(() => rm(cwd, {recursive: true, force: true}));
  const {origin, tcp} = await startHttpFixture(t, url => {
    if (url.pathname === "/old") return {status: 302, headers: {Location: "/guide"}};
    if (url.pathname === "/guide") {
      return {headers: {"Content-Type": "text/html"}, body: '<title>Guide</title><meta name="robots" content="noindex">'};
    }
    return {status: 404};
  });
  if (!tcp) return t.skip("CLI subprocess needs a loopback server.");

  const url = origin + "/old";
  await writeFile(join(cwd, "config.json"), JSON.stringify({targets: [url], expectIndexable: true, locale: "en"}));
  const reports = [];
  for (const [folder, args] of [["direct", [url]], ["flag", ["--url", url]], ["config", ["config.json"]]]) {
    const command = exec(process.execPath, [cli, ...args, "--out", folder, "--lang", "en", "--fail-on-findings"], {cwd, timeout: 15000});
    await assert.rejects(command, error => error.code === 1 && /Pages: 1/.test(error.stdout));
    const report = JSON.parse(await readFile(join(cwd, folder, "report.json"), "utf8"));
    assert.equal(report.site.pages[0].target, url);
    assert.ok(report.site.pages[0].results.some(finding => finding.level === "FAIL" && /noindex/i.test(finding.detail)));
    assert.match(await readFile(join(cwd, folder, "index.html"), "utf8"), /<html lang="en">/);
    const {checkedAt, ...page} = report.site.pages[0];
    assert.ok(Number.isFinite(Date.parse(checkedAt)));
    reports.push({...report.site, pages: [page]});
  }
  assert.deepEqual(reports[0], reports[2]);
  assert.deepEqual(reports[1], reports[2]);
});

test("init writes a localized starter and preserves existing paths", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-init-"));
  t.after(() => rm(cwd, {recursive: true, force: true}));
  const result = run(cwd, "init", "--lang", "en");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Created config:/);
  const path = join(cwd, "visibility.config.json");
  const original = await readFile(path, "utf8");
  const config = JSON.parse(original);
  assert.equal(config.locale, "en");
  assert.equal(config.expectIndexable, true);
  assert.deepEqual(config.competitors, []);
  assert.equal(new URL(config.targets[0]).protocol, "https:");
  assert.equal(run(cwd, "init").status, 2);
  assert.equal(await readFile(path, "utf8"), original);

  const custom = run(cwd, "init", "project.json");
  assert.equal(custom.status, 0, custom.stderr);
  assert.equal(JSON.parse(await readFile(join(cwd, "project.json"), "utf8")).locale, "ko");
  await symlink("absent.json", join(cwd, "linked.json"));
  assert.equal(run(cwd, "init", "linked.json").status, 2);
  await assert.rejects(readFile(join(cwd, "absent.json")), {code: "ENOENT"});

  await writeFile(join(cwd, "page.html"), "<title>Editable starter</title>");
  await writeFile(path, JSON.stringify({...config, targets: ["page.html"]}));
  assert.equal(run(cwd, "visibility.config.json", "--out", "report").status, 0);
});

test("URL and init argument errors exit 2 before writing any artifacts", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-arguments-"));
  t.after(() => rm(cwd, {recursive: true, force: true}));
  for (const args of [
    ["--url", "page.html"], ["http:example.org"], ["https:///example.org"],
    ["--url", "https://:bad"], ["--url", "https://user:pass@example.org"],
    ["--url", "https://example.org", "--url=https://example.net"],
    ["ftp://example.org"], ["//example.org"], ["config.json", "--url", "https://example.org"],
    ["init", "--out", "report"], ["init", "--fail-on-findings"], ["init", "a.json", "b.json"],
  ]) {
    const result = run(cwd, ...args, "--lang", "en");
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, /HTTP\(S\)|URLs with credentials|--url only once|Usage:/);
  }
  await assert.rejects(readFile(join(cwd, "visibility.config.json")), {code: "ENOENT"});
  await assert.rejects(readFile(join(cwd, "visibility-reports")), {code: "ENOENT"});
});

test("compare reports preserves zero, marks unavailable deltas and escapes HTML", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-comparison-"));
  t.after(() => rm(cwd, {recursive:true, force:true}));
  assert.equal(run(cwd, demo, "--out", "baseline").status, 0);
  const beforeFile = "baseline/report.json";
  const afterFile = "after.json";
  const before = JSON.parse(await readFile(join(cwd, beforeFile), "utf8"));
  before.searchPerformance.scope = {property: "sc-domain:example.org", reportType: "search-results", searchType: "web",
    aggregation: "property", timeZone: "America/Los_Angeles", filters: {}, period: {start: "2026-11-01", end: "2026-11-07", days: 7, complete: true}};
  const after = structuredClone(before);
  after.searchPerformance.scope.period = {start: "2026-11-08", end: "2026-11-14", days: 7, complete: true};
  const engine = "<img src=x>";
  const answer = (name, query, mentioned, cited) => ({engine: name, query, mode: "web", locale: "ko-KR", region: "KR", run: 1,
    observedAt: "2026-11-01", mentioned, cited});
  before.ai.byEngine = [{engine: engine.toUpperCase(), sampleSize: 2, mentionRate: 0, citationRate: null}];
  before.ai.records = [answer(engine.toUpperCase(), "q1", false, null), answer(engine.toUpperCase(), "q2", false, null)];
  after.ai.byEngine = [
    {engine, sampleSize: 2, mentionRate: 0.5, citationRate: 0},
    {engine: "New", sampleSize: 1, mentionRate: 1, citationRate: 0},
  ];
  after.ai.records = [answer(engine, "q1", true, false), answer(engine, "q2", false, false), answer("New", "q1", true, false)];
  after.site.pages[0].results.push({level:"FAIL"}, {level:"WARN"});
  after.searchPerformance.clicks = 35;
  after.searchPerformance.ctr = 0.1;
  await writeFile(join(cwd, beforeFile), JSON.stringify(before));
  await writeFile(join(cwd, afterFile), JSON.stringify(after));

  const result = run(cwd, "compare", beforeFile, afterFile, "--out", "diff", "--lang", "en");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Created before-and-after comparison/);
  const json = JSON.parse(await readFile(join(cwd, "diff/report.json"), "utf8"));
  assert.equal(json.kind, "comparison");
  assert.equal(json.site.fail.delta, 1);
  assert.equal(json.site.warn.delta, 1);
  assert.equal(json.searchPerformance.impressions.delta, 0);
  assert.equal(json.searchPerformance.clicks.delta, 15);
  assert.ok(Math.abs(json.searchPerformance.ctr.delta - (0.1 - 20 / 350)) < 1e-12);
  assert.equal(json.searchPerformance.status, "comparable");
  assert.equal(json.ai.byEngine[0].status, "comparable");
  assert.deepEqual(json.ai.byEngine[0].mentionRate, {before:0, after:0.5, delta:0.5});
  assert.deepEqual(json.ai.byEngine[0].paired.mentionRate, {before:0, after:0.5, delta:0.5});
  assert.deepEqual(json.ai.byEngine[0].citationRate, {before:null, after:0, delta:null});
  assert.equal(json.ai.byEngine[1].mentionRate.delta, null);
  const html = await readFile(join(cwd, "diff/index.html"), "utf8");
  assert.match(html, /lang="en"/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(html, /<img src=x>/);
  assert.match(html, /\+50 pp/);
  assert.equal(run(cwd, "compare", beforeFile, afterFile, "--out", "diff").status, 2);

  after.site.pages[0].error = "Unavailable";
  after.searchPerformance.dimension = "date";
  delete after.ai.records;
  await writeFile(join(cwd, afterFile), JSON.stringify(after));
  assert.equal(run(cwd, "compare", beforeFile, afterFile, "--out", "partial").status, 0);
  const partial = JSON.parse(await readFile(join(cwd, "partial/report.json"), "utf8"));
  assert.equal(partial.site.fail.delta, null);
  assert.equal(partial.searchPerformance.clicks.delta, null);
  assert.deepEqual(partial.searchPerformance.reasons.map(reason => [reason.code, reason.field]), [["different", "dimension"]]);
  assert.equal(partial.ai.byEngine[0].status, "unverified");
  assert.deepEqual(partial.ai.byEngine[0].mentionRate, {before:0, after:0.5, delta:null});
  assert.match(await readFile(join(cwd, "partial/index.html"), "utf8"), /lang="ko"/);

  const invalid = run(cwd, "compare", beforeFile, "diff/report.json", "--out", "invalid", "--lang", "en");
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /after input must be a valid v1/);
  await assert.rejects(readFile(join(cwd, "invalid/report.json")), {code:"ENOENT"});
});

test("AI referral CLI supports standalone input and overrides config-relative paths", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-referrals-"));
  t.after(() => rm(cwd, {recursive: true, force: true}));
  const csv = fileURLToPath(new URL("../examples/ai-referrals/ga4.csv", import.meta.url));
  const standalone = run(cwd, "--ai-referrals", csv, "--out", "standalone", "--lang", "en");
  assert.equal(standalone.status, 0, standalone.stderr);
  assert.match(standalone.stdout, /AI referral engines: 2 · Sessions 6 · Views 11/);
  await writeFile(join(cwd, "access.csv"), "Referrer,Path\nhttps://claude.ai/,/vpa");
  await writeFile(join(cwd, "config.json"), JSON.stringify({ aiReferrals: "access.csv" }));
  const config = run(cwd, "config.json", "--out", "config", "--lang", "ko");
  assert.equal(config.status, 0, config.stderr);
  assert.match(config.stdout, /AI 유입 엔진 1개 · 유입 요청 1/);
  const override = run(cwd, "config.json", "--ai-referrals", csv, "--out", "override");
  assert.equal(override.status, 0, override.stderr);
  assert.deepEqual(JSON.parse(await readFile(join(cwd, "override/report.json"), "utf8")).aiReferrals.totals,
    { sessions: 6, views: 11 });
  for (const args of [
    ["--ai-referrals", "missing.csv"], ["--ai-referrals", csv, "--ai-referrals", csv],
    ["init", "--ai-referrals", csv], ["compare", "before.json", "after.json", "--ai-referrals", csv],
  ]) assert.equal(run(cwd, ...args).status, 2);
});

test("--notify-baseline names new and resolved issues in the webhook and rejects unusable input", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-notify-"));
  t.after(() => rm(cwd, {recursive: true, force: true}));
  let down = false, title = "";
  const {origin, tcp} = await startHttpFixture(t, url => {
    if (url.pathname === "/a" && down) return {status: 500};
    if (["/", "/a"].includes(url.pathname)) return {headers: {"Content-Type": "text/html"}, body: `<html lang="en"><head>${url.pathname === "/" ? title : ""}</head><body>Hello</body></html>`};
    return {status: 404};
  });
  if (!tcp) return t.skip("CLI subprocess needs a loopback server.");
  const received = [];
  const receiver = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    received.push(JSON.parse(body));
    response.end("ok");
  });
  await new Promise(resolve => receiver.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => receiver.close(resolve)));
  const hook = `http://127.0.0.1:${receiver.address().port}/hook`;
  await writeFile(join(cwd, "config.json"), JSON.stringify({targets: [origin + "/", origin + "/a"], locale: "en"}));
  const audit = (...args) => exec(process.execPath, [cli, "config.json", "--notify-slack", hook, ...args], {cwd, timeout: 15000});

  await audit("--out", "first");
  assert.doesNotMatch(received[0].blocks[1].text.text, /previous report/);
  title = "<title>Home page</title>";
  down = true;
  await audit("--out", "second", "--notify-baseline", "first/report.json");
  const text = received[1].blocks[1].text.text;
  assert.match(text, /Since the previous report \(\d{4}-\d\d-\d\d\): 1 new · 1 resolved/);
  assert.ok(text.includes(`New: FAIL HTTP status (500) — ${origin}/a`), text);
  assert.ok(text.includes(`Resolved: FAIL &lt;title&gt; (Missing) — ${origin}/`), text);
  assert.ok(text.includes(`Pages that could not be read: 1 — ${origin}/a`), text);

  await writeFile(join(cwd, "bad.json"), "{}");
  for (const args of [
    ["config.json", "--notify-baseline", "first/report.json"],
    ["config.json", "--notify-slack", hook, "--notify-baseline", "bad.json"],
    ["config.json", "--notify-slack", hook, "--notify-baseline", "missing.json"],
    ["compare", "first/report.json", "second/report.json", "--notify-slack", hook, "--notify-baseline", "first/report.json"],
  ]) assert.equal(run(cwd, ...args, "--out", "rejected").status, 2);
  assert.equal(received.length, 2);
});

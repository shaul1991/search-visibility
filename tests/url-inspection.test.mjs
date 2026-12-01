import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { analyzeUrlInspections, parseUrlInspections } from "../skills/seo-orchestrator/scripts/url-inspection.mjs";
import { parseLinkHeader } from "../skills/seo-orchestrator/scripts/link-header.mjs";
import { startHttpFixture } from "./loopback.mjs";

const exec = promisify(execFile);
const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url));
const example = fileURLToPath(new URL("../examples/url-inspection/config.json", import.meta.url));

const url = "https://example.org/ko/book";
const record = (indexStatusResult = {}, extra = {}) => ({
  inspectionUrl: url, inspectedAt: "2026-11-26T09:00:00Z", deployedAt: "2026-11-25T08:00:00Z",
  response: { inspectionResult: { indexStatusResult: { verdict: "PASS", lastCrawlTime: "2026-11-26T12:00:00Z",
    userCanonical: url, googleCanonical: "https://example.org/book", ...indexStatusResult } } },
  ...extra,
});
const page = (canonical = { html: [{ href: url, url }], header: [] }, extra = {}) => ({ target: url, finalUrl: url, status: 200, canonical, ...extra });
const analyze = (input, pages = []) => analyzeUrlInspections(parseUrlInspections(input), pages)[0];

test("the documented example asks for a recrawl check after deployment", () => {
  const result = analyze(record({ lastCrawlTime: "2026-11-24T12:00:00Z" }), [page()]);
  assert.equal(result.status, "recrawl-needed");
  assert.equal(result.comparisons.recrawl.state, "pending");
  assert.equal(result.comparisons.userVsGoogle.state, "mismatch");
  // 시간대 표기가 달라도 같은 순간으로 비교한다.
  assert.equal(analyze(record({ lastCrawlTime: "2026-11-25T17:30:00+09:00" })).comparisons.recrawl.state, "recrawled");
});

test("a recrawl after deployment with a different Google selection is reviewed; matches are consistent", () => {
  assert.equal(analyze(record(), [page()]).status, "review-mismatch");
  assert.equal(analyze(record({ googleCanonical: url }), [page()]).status, "consistent");
  const conflict = analyze(record(), [page({ html: [{ href: url, url }], header: [{ href: "/book", url: "https://example.org/book" }] })]);
  assert.equal(conflict.status, "declaration-conflict");
  assert.deepEqual([conflict.current.html[0].url, conflict.current.header[0].url], [url, "https://example.org/book"]);
  const headerOnly = analyze(record(), [page({ html: [], header: [{ href: url, url }] })]);
  assert.deepEqual([headerOnly.status, headerOnly.comparisons.currentVsGoogle.state, headerOnly.comparisons.currentVsUser.state], ["review-mismatch", "mismatch", "match"]);
});

test("missing times or canonicals put only the affected comparisons on hold", () => {
  const states = (result) => Object.fromEntries(Object.entries(result.comparisons).map(([key, value]) => [key, value.reason ?? value.state]));
  assert.deepEqual(states(analyze(record({}, { deployedAt: undefined }), [page()])),
    { recrawl: "no-deployed-at", currentVsGoogle: "mismatch", userVsGoogle: "mismatch", currentVsUser: "match" });
  assert.equal(analyze(record({}, { deployedAt: undefined }), [page()]).status, "held");
  assert.equal(analyze(record({ lastCrawlTime: undefined }), [page()]).comparisons.recrawl.reason, "no-last-crawl");
  assert.deepEqual(states(analyze(record({ googleCanonical: undefined }), [page()])),
    { recrawl: "recrawled", currentVsGoogle: "no-google-canonical", userVsGoogle: "no-google-canonical", currentVsUser: "match" });
  assert.deepEqual(states(analyze(record({ userCanonical: undefined }), [page({ html: [], header: [] })])),
    { recrawl: "recrawled", currentVsGoogle: "no-current-canonical", userVsGoogle: "no-user-canonical", currentVsUser: "no-current-canonical" });
});

test("only the same path and query are linked; redirects and error responses are not mixed in", () => {
  const other = [page(undefined, { target: `${url}?page=2`, finalUrl: `${url}?page=2` }), page(undefined, { target: `${url}/`, finalUrl: `${url}/` })];
  const saved = analyze(record(), other);
  assert.deepEqual([saved.current.observed, saved.current.reason, saved.status], [false, "not-audited", "held"]);
  assert.deepEqual(saved.current.html, []);
  const fragment = analyze(record(), [page(undefined, { target: `${url}#top` })]);
  assert.equal(fragment.current.observed, true);
  const redirected = analyze(record(), [page(undefined, { finalUrl: "https://example.org/book" })]);
  assert.deepEqual([redirected.current.reason, redirected.current.html, redirected.comparisons.currentVsGoogle.reason], ["redirect", [], "redirect"]);
  assert.equal(analyze(record(), [page(undefined, { status: 404 })]).comparisons.currentVsGoogle.reason, "http-status");
  assert.equal(analyze(record(), [{ target: url, error: "down", results: [] }]).current.reason, "fetch-error");
});

test("invalid inspection records are rejected", () => {
  for (const bad of [
    { response: record().response }, { ...record(), inspectionUrl: "/ko/book" }, { ...record(), inspectionUrl: "https://user:pw@example.org/" },
    { ...record(), deployedAt: "2026-11-25" }, { ...record(), inspectedAt: "2026-02-30T00:00:00Z" }, { ...record(), response: {} },
    { ...record(), deployAt: "2026-11-25T00:00:00Z" }, record({ lastCrawlTime: "yesterday" }), record({ verdict: 1 }),
  ]) assert.throws(() => parseUrlInspections(bad), /urlInspection\[0\]/);
});

test("Link headers keep canonical and alternate declarations from the same response", () => {
  const links = parseLinkHeader([
    '</a,b>; rel="canonical", <https://example.org/en>; rel=alternate; hreflang="en"; hreflang=de',
    '<https://example.org/x>; rel="canonical"; anchor="#part"', "garbage, <https://example.org/y>; title=\"a, <b>\"; rel=\"preload canonical\"",
  ], "https://example.org/ko");
  assert.deepEqual(links.map((link) => [link.url, link.rels, link.hreflang]), [
    ["https://example.org/a,b", ["canonical"], []], ["https://example.org/en", ["alternate"], ["en", "de"]], ["https://example.org/y", ["preload", "canonical"], []],
  ]);
});

test("the CLI runs the synthetic example offline and matches live pages, including header-only canonicals", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "visibility-inspection-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const offline = spawnSync(process.execPath, [cli, example, "--out", "offline"], { cwd: dir, encoding: "utf8" });
  assert.equal(offline.status, 0, offline.stderr);
  assert.match(offline.stdout, /URL 검사 2건/);
  const saved = JSON.parse(await readFile(join(dir, "offline/report.json"), "utf8"));
  assert.deepEqual(saved.urlInspection.map((row) => [row.status, row.current.reason]), [["recrawl-needed", "not-audited"], ["index-review", "not-audited"]]);
  assert.deepEqual(saved.urlInspection[1].indexFlags, [{ field: "verdict", value: "NEUTRAL" }]);
  const html = await readFile(join(dir, "offline/index.html"), "utf8");
  assert.match(html, /배포 후 재수집 확인 필요/);
  assert.match(html, /https:\/\/example\.org\/book/);
  assert.match(html, /미관측/);
  assert.match(html, /실시간 테스트가 아닙니다/);

  const { origin, tcp } = await startHttpFixture(t, (requested) => {
    if (requested.pathname === "/header") return { headers: { "content-type": "text/html", link: `</header>; rel="canonical"` }, body: "<title>Header only</title>" };
    if (requested.pathname === "/both") {
      return { headers: { "content-type": "text/html", link: [`</other>; rel="canonical"`, `</both?lang=en>; rel="alternate"; hreflang="en"`] },
        body: `<title>Both</title><link rel="canonical" href="${requested.origin}/both">` };
    }
    return { status: 404 };
  });
  if (!tcp) return t.skip("CLI subprocess needs a loopback server.");
  const records = ["/header", "/both", "/saved"].map((path) => ({
    inspectionUrl: origin + path, deployedAt: "2026-11-25T00:00:00Z",
    response: { inspectionResult: { indexStatusResult: { lastCrawlTime: "2026-11-26T00:00:00Z", googleCanonical: origin + path, userCanonical: origin + path } } },
  }));
  await writeFile(join(dir, "records.json"), JSON.stringify(records));
  await writeFile(join(dir, "config.json"), JSON.stringify({ targets: [`${origin}/header`, `${origin}/both`], urlInspection: ["records.json"] }));
  await exec(process.execPath, [cli, "config.json", "--out", "live", "--lang", "en"], { cwd: dir });
  const report = JSON.parse(await readFile(join(dir, "live/report.json"), "utf8"));
  assert.deepEqual(report.urlInspection.map((row) => row.status), ["consistent", "declaration-conflict", "held"]);
  const [header, both] = report.urlInspection;
  assert.deepEqual([header.current.html, header.current.header[0].url], [[], `${origin}/header`]);
  assert.deepEqual([both.current.html[0].url, both.current.header[0].url], [`${origin}/both`, `${origin}/other`]);
  const results = report.site.pages[0].results.filter((row) => row.item === "canonical");
  assert.ok(results.some((row) => row.level === "INFO" && /HTTP Link header/.test(row.detail)));
  assert.ok(!results.some((row) => row.level === "WARN"));
  assert.ok(report.site.pages[1].results.some((row) => row.item === "canonical" && row.level === "FAIL" && /HTML and HTTP Link header canonicals differ/.test(row.detail)));
  assert.ok(report.site.pages[1].hreflang.declarations.some((entry) => entry.source === "http-header" && entry.lang === "en"));
  const live = await readFile(join(dir, "live/index.html"), "utf8");
  assert.match(live, /Current declarations conflict|canonical declarations conflict/);
});

// 브라우저 가져오기·비교 화면. 확장에 복사한 모듈을 불러 CLI와 같은 결과를 내는지 확인한다.
import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import { readFileSync } from "node:fs";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  FILE_TYPES, IMPORT_COPY, MAX_FILE_BYTES, UI_LANGS, buildFileConfig, defaultReportLang, detectUiLang, guessFileType,
  mountImportApp, planImport, previewHtml, readFileEntry, runComparison, runImport, runView,
} from "../extension/import-app.mjs";
import { configFileReferences } from "../extension/report-input.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { compareReports, renderComparison } from "../skills/seo-orchestrator/scripts/visibility-comparison.mjs";
import { renderReport } from "../skills/seo-orchestrator/scripts/visibility-report.mjs";
import { collectReport } from "../skills/seo-orchestrator/scripts/visibility.mjs";
import { startHttpFixture } from "./loopback.mjs";

const examples = fileURLToPath(new URL("../examples/", import.meta.url));
// File에서 화면이 쓰는 부분만 흉내 낸다(Node 18에는 전역 File이 없다).
const fileOf = (name, text) => ({ name, size: Buffer.byteLength(text), text: async () => text });
const fromDisk = async (path) => fileOf(basename(path), await readFile(path, "utf8"));
const example = (path) => fromDisk(join(examples, path));
const entriesOf = (files) => Promise.all(files.map(readFileEntry));
const codes = (plan) => plan.problems.map((problem) => problem.code);
const fields = (report) => {
  const { generatedAt, site, ...rest } = JSON.parse(JSON.stringify(report));
  return rest;
};
const timeless = (value) => ({ ...JSON.parse(JSON.stringify(value)), generatedAt: null });

const CONFIGS = [
  "search-console/config.json", "search-console/before.config.json", "search-console/after.config.json",
  "google-ai/config.json", "google-ai/performance.config.json",
  "bing-ai/config.json", "bing-ai/performance.config.json",
  "korea-search/advisor-blocked.config.json", "korea-search/advisor-crawl-only.config.json",
  "korea-search/advisor-low-exposure.config.json", "korea-search/naver-ai-briefing.config.json",
  "url-inspection/config.json", "ai-comparison/before.config.json", "ai-comparison/after.config.json",
];

test("a selected CLI config gives the same report fields and HTML as the CLI", async () => {
  for (const name of CONFIGS) {
    const path = join(examples, name);
    const config = JSON.parse(await readFile(path, "utf8"));
    const referenced = [...new Set(configFileReferences(config))].map((reference) => resolve(dirname(path), reference));
    const entries = await entriesOf([...await Promise.all(referenced.map(fromDisk)), await fromDisk(path)]);
    const plan = planImport(entries);
    assert.equal(plan.mode, "config", name);
    assert.deepEqual(plan.problems, [], name);
    assert.equal(plan.configEntry.name, basename(path));
    for (const lang of ["ko", "en"]) {
      const result = await runImport(plan, { lang });
      const cli = await collectReport(path, { lang });
      assert.deepEqual(fields(result.report), fields(cli), `${name} ${lang}`);
      assert.equal(result.report.locale, lang);
      assert.deepEqual(result.report.site.pages, []);
      assert.equal(result.html, renderReport({ ...cli, generatedAt: result.report.generatedAt, site: result.report.site }), `${name} ${lang} HTML`);
    }
  }
});

test("pages in targets are reported as not audited and the other inputs still match the CLI", async () => {
  const entries = await entriesOf(await Promise.all(["demo/config.json", "demo/queries.csv", "demo/answers.json"].map(example)));
  const plan = planImport(entries);
  assert.equal(plan.unaudited, true);
  assert.deepEqual(plan.problems, []);
  const { report, html } = await runImport(plan, { lang: "en" });
  assert.equal(report.site.pages.length, 0);
  assert.match(report.site.warnings.join(" "), /were not audited here/);
  assert.match(html, /were not audited here/);
  const cli = await collectReport(join(examples, "demo/config.json"), { lang: "en" });
  assert.deepEqual(fields(report), fields(cli));
});

test("configuration import preserves a CI policy while leaving unaudited pages unverified", async () => {
  const entries = await entriesOf([fileOf("config.json", JSON.stringify({
    targets: ["https://docs.example/guide"],
    expectIndexable: true,
    failOn: ["noindex", "missing-canonical"],
    searchConsole: "query.csv",
  })), fileOf("query.csv", "query,clicks,impressions\nexample,1,12\n")]);
  const plan = planImport(entries);
  assert.equal(plan.unaudited, true);
  assert.deepEqual(plan.problems, []);
  const { report, html } = await runImport(plan, { lang: "en" });
  assert.deepEqual(report.site.pages, []);
  assert.equal(report.ciGate.status, "unverified");
  assert.deepEqual(report.ciGate.rules, ["noindex", "missing-canonical"]);
  assert.match(html, /noindex/);
});

test("file types are guessed from content", async () => {
  const guesses = {
    "search-console/pages.csv": "searchConsole", "demo/queries.csv": "searchConsole",
    "google-ai/gen-ai-pages.csv": "googleAiPerformance", "bing-ai/ai-performance.json": "bingAiPerformance",
    "korea-search/advisor-blocked.json": "naverSearchAdvisor", "korea-search/advisor-crawl-only.json": "naverSearchAdvisor",
    "url-inspection/inspections.json": "urlInspection", "demo/answers.json": "observations",
    "ai-comparison/before.answers.json": "observations", "ai-referrals/ga4.csv": "aiReferrals",
    ...Object.fromEntries(CONFIGS.map((name) => [name, "config"])),
  };
  for (const [path, type] of Object.entries(guesses)) {
    assert.equal(guessFileType(basename(path), await readFile(join(examples, path), "utf8")), type, path);
  }
  const report = await collectReport(join(examples, "search-console/config.json"), { lang: "en" });
  const comparison = withLocale("en", () => compareReports(report, report));
  for (const [name, text, type] of [
    ["report.json", JSON.stringify(report), "report"],
    ["comparison.json", JSON.stringify(comparison), null],
    ["one.json", '{"inspectionUrl":"https://example.org/","response":{}}', "urlInspection"],
    ["bom.csv", "﻿Pages;Clicks;Impressions\r\n", "searchConsole"],
    ["dates.csv", "Date,Impressions\n2026-11-01,3\n", "googleAiPerformance"],
    ["access.log", '203.0.113.1 - - [01/Nov/2026:00:00:00 +0000] "GET /a HTTP/1.1" 200 5 "https://chatgpt.com/" "agent"\n', "aiReferrals"],
    ["access.csv", "referrer,path\nhttps://chatgpt.com/,/a\n", "aiReferrals"],
    ["notes.txt", "hello\n", null],
    ["empty.csv", "", null],
    ["other.json", '{"unrelated":true}', null],
    ["broken.json", "{", null],
    ["visibility.config.json", "{", "config"],
  ]) assert.equal(guessFileType(name, text), type, name);
});

test("files typed by hand give the same report as the equivalent CLI config", async () => {
  const sources = {
    searchConsole: "search-console/pages.csv", googleAiPerformance: "google-ai/gen-ai-pages.csv",
    bingAiPerformance: "bing-ai/ai-performance.json", naverSearchAdvisor: "korea-search/advisor-low-exposure.json",
    urlInspection: "url-inspection/inspections.json", observations: "demo/answers.json", aiReferrals: "ai-referrals/ga4.csv",
  };
  const entries = await entriesOf(await Promise.all(Object.values(sources).map(example)));
  assert.deepEqual(entries.map((entry) => entry.type), Object.keys(sources));
  const plan = planImport(entries, { brand: " 예시 사이트 ", domains: "example.com， example.org\n" });
  assert.equal(plan.mode, "files");
  assert.deepEqual(plan.problems, []);

  const folder = await mkdtemp(join(tmpdir(), "visibility-import-"));
  try {
    const config = { brand: "예시 사이트", domains: ["example.com", "example.org"] };
    for (const [type, source] of Object.entries(sources)) {
      await copyFile(join(examples, source), join(folder, basename(source)));
      config[type] = type === "urlInspection" ? [basename(source)] : basename(source);
    }
    assert.deepEqual(plan.config, config);
    await writeFile(join(folder, "config.json"), JSON.stringify(config));
    for (const lang of ["ko", "en"]) {
      const cli = await collectReport(join(folder, "config.json"), { lang });
      assert.deepEqual(fields((await runImport(plan, { lang })).report), fields(cli), lang);
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("several URL inspection files are all read, even when they share a name", async () => {
  const file = await example("url-inspection/inspections.json");
  const second = fileOf(file.name, JSON.stringify(JSON.parse(await file.text()).slice(0, 1)));
  const entries = await entriesOf([file, second]);
  const { config, files } = buildFileConfig(entries);
  assert.deepEqual(config.urlInspection, ["inspections.json", "inspections.json (2)"]);
  assert.equal(files.size, 2);
  const { report } = await runImport(planImport(entries), { lang: "en" });
  assert.equal(report.urlInspection.length, 3);
});

test("two report.json files compare in generation order, can be swapped, and equal the CLI comparison", async () => {
  for (const folder of ["search-console", "ai-comparison"]) {
    const before = await collectReport(join(examples, folder, "before.config.json"), { lang: "en" });
    const after = await collectReport(join(examples, folder, "after.config.json"), { lang: "en" });
    before.generatedAt = "2026-11-16T00:00:00.000Z";
    after.generatedAt = "2026-11-23T00:00:00.000Z";
    // 나중 보고서를 먼저 골라도 생성 시각 순서로 놓는다.
    const entries = await entriesOf([after, before].map((report) => fileOf("report.json", `${JSON.stringify(report)}\n`)));
    for (const [swap, first, last] of [[false, before, after], [true, after, before]]) {
      const plan = planImport(entries, { swap });
      assert.equal(plan.mode, "compare");
      assert.deepEqual(plan.problems, []);
      assert.deepEqual(plan.reports.map((entry) => entry.generatedAt), [first.generatedAt, last.generatedAt]);
      for (const lang of ["ko", "en"]) {
        const result = runComparison(plan, { lang });
        const expected = withLocale(lang, () => compareReports(first, last));
        assert.equal(result.kind, "comparison");
        assert.deepEqual(timeless(result.report), timeless(expected), `${folder} ${lang} swap=${swap}`);
        assert.equal(result.html, withLocale(lang, () => renderComparison(expected)));
      }
    }
  }
});

test("reports without a usable generation time keep the selected order", async () => {
  const entries = await entriesOf(["b", "a"].map((brand) => fileOf(`${brand}.json`, JSON.stringify({ schemaVersion: 1, brand, site: { pages: [] } }))));
  assert.deepEqual(planImport(entries).reports.map((entry) => entry.name), ["b.json", "a.json"]);
  assert.throws(() => runComparison(planImport(entries), { lang: "en" }), /must be a valid v1 Search Visibility report\.json/);
  assert.throws(() => runComparison(planImport(entries), { lang: "ko" }), /유효한 v1 검색 가시성 report\.json/);
  entries[0].text = "{";
  assert.throws(() => runComparison(planImport(entries), { lang: "en" }), /Invalid JSON \(b\.json\)/);
});

const config = (value) => fileOf("visibility.config.json", JSON.stringify(value));
const csv = (name = "pages.csv") => fileOf(name, "Pages,Clicks,Impressions\nhttps://example.org/,1,2\n");

test("config references are resolved by base name and problems name the files", async () => {
  const plan = async (...files) => planImport(await entriesOf(files));

  const missing = await plan(config({ searchConsole: "data/pages.csv" }), csv("other.csv"));
  assert.deepEqual(missing.problems, [{ code: "missing-file", name: "pages.csv", reference: "data/pages.csv" }]);
  assert.equal(missing.ready, false);

  const twice = await plan(config({ searchConsole: "pages.csv" }), csv(), fileOf("pages.csv", "Pages,Clicks,Impressions\n"));
  assert.deepEqual(twice.problems, [{ code: "ambiguous-file", name: "pages.csv", count: 2 }]);

  const folders = await plan(config({ urlInspection: ["a/x.json", "b/x.json"] }), fileOf("x.json", "[]"));
  assert.deepEqual(folders.problems, [{ code: "ambiguous-reference", name: "x.json", references: ["a/x.json", "b/x.json"] }]);

  // 같은 위치를 다르게 적은 경로, Windows 구분자, 분해형(NFD) 파일 이름은 같은 파일이다.
  for (const [references, name] of [
    [{ searchConsole: "./pages.csv", googleAiPerformance: "pages.csv" }, "pages.csv"],
    [{ searchConsole: "data\\exports\\pages.csv" }, "pages.csv"],
    [{ searchConsole: "../자료/검색어.csv" }, "검색어.csv".normalize("NFD")],
  ]) {
    const resolved = await plan(config(references), csv(name), csv("unused.csv"));
    assert.deepEqual(resolved.problems, [], name);
    assert.deepEqual([...resolved.uses.keys()].map((entry) => entry.name), [name]);
    // 연결한 파일 내용으로 보고서를 만든다(같은 파일의 생성형 AI 입력은 형식이 달라 제외).
    const { report } = await runImport({ ...resolved, config: { searchConsole: references.searchConsole } }, { lang: "en" });
    assert.equal(report.searchPerformance.rowCount, 1);
  }

  assert.deepEqual(codes(await plan(config({ sample: true }), fileOf("second.config.json", '{"brand":"x"}'))), ["multiple-configs"]);
  const broken = await plan(fileOf("visibility.config.json", "{ brand"));
  assert.deepEqual(codes(broken), ["invalid-json"]);
  assert.equal(broken.problems[0].name, "visibility.config.json");
  const array = await entriesOf([fileOf("list.json", "[]")]);
  array[0].type = "config";
  assert.deepEqual(codes(planImport(array)), ["invalid-config"]);
});

test("the per-file limit matches the CLI and unreadable files are reported", async () => {
  assert.equal(MAX_FILE_BYTES, 16 * 1024 * 1024);
  assert.match(readFileSync(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url), "utf8"), /info\.size > 16 \* 1024 \* 1024/);
  const huge = { name: "pages.csv", size: MAX_FILE_BYTES + 1, text: async () => assert.fail("an oversized file must not be read") };
  const unreadable = { name: "locked.csv", size: 1, text: async () => { throw new Error("denied"); } };
  const exact = { ...csv("edge.csv"), size: MAX_FILE_BYTES };
  const [large, locked, edge] = await entriesOf([huge, unreadable, exact]);
  assert.equal(large.error, "too-large");
  assert.equal(edge.type, "searchConsole");
  assert.deepEqual(planImport([large, locked, edge]).problems, [
    { code: "too-large", name: "pages.csv", message: undefined },
    { code: "unreadable", name: "locked.csv", message: "denied" },
  ]);
  // 설정 모드에서는 CLI처럼 설정이 가리키는 파일만 막는다.
  const referenced = planImport([...await entriesOf([config({ searchConsole: "pages.csv" })]), large]);
  assert.deepEqual(codes(referenced), ["too-large"]);
  const ignored = planImport([...await entriesOf([config({ searchConsole: "edge.csv" })]), edge, large]);
  assert.deepEqual(ignored.problems, []);
});

test("manual selections are checked before running", async () => {
  const report = (name) => fileOf(name, '{"schemaVersion":1,"generatedAt":"2026-11-01T00:00:00Z","site":{"pages":[]}}');
  const answers = fileOf("answers.json", '[{"engine":"e","query":"q","observedAt":"2026-11-01","answer":"a","sources":[]}]');
  const plan = async (files, form) => planImport(await entriesOf(files), form);
  assert.deepEqual(codes(await plan([])), ["no-input"]);
  assert.deepEqual(codes(await plan([fileOf("notes.txt", "hello")])), ["no-input"]);
  assert.deepEqual((await plan([csv("a.csv"), csv("b.csv")])).problems, [{ code: "duplicate-type", type: "searchConsole", names: ["a.csv", "b.csv"] }]);
  assert.deepEqual(codes(await plan([answers])), ["brand-required"]);
  assert.deepEqual(codes(await plan([answers], { brand: "Example" })), []);
  const single = await plan([report("a.json")]);
  assert.deepEqual(codes(single), []);
  assert.equal(single.mode, "view");
  assert.equal(single.reportEntry.name, "a.json");
  assert.throws(() => runView(single, { lang: "en" }), /a\.json could not be opened as a v1 Search Visibility report/);
  assert.deepEqual(codes(await plan([report("a.json"), csv()])), ["mixed-compare"]);
  assert.deepEqual(codes(await plan([report("a.json"), report("b.json"), report("c.json")])), []);
  assert.deepEqual(codes(await plan(Array.from({ length: 11 }, (_, index) => report(`report-${index}.json`)))), ["too-many-reports"]);
  assert.deepEqual(codes(await plan([report("a.json"), report("b.json"), csv()])), ["mixed-compare"]);
  const entries = await entriesOf([report("a.json"), report("b.json"), csv()]);
  entries[2].type = "ignore";
  assert.equal(planImport(entries).ready, true);
  const duplicated = await plan([csv("a.csv"), csv("b.csv")]);
  await assert.rejects(runImport(duplicated, { lang: "en" }), /Resolve the file selection problems/);
  await assert.rejects(runImport(duplicated, { lang: "ko" }), /파일 선택의 문제/);
  assert.throws(() => runComparison(single, { lang: "en" }), /Resolve the file selection problems/);
});

test("parser errors reach the caller in the report language", async () => {
  const invalid = planImport(await entriesOf([fileOf("pages.csv", "Pages,Clicks,Impressions\nhttps://example.org/,x,1\n")]));
  await assert.rejects(runImport(invalid, { lang: "en" }), /CSV record 2, Clicks: enter a nonnegative integer\./);
  await assert.rejects(runImport(invalid, { lang: "ko" }), /CSV 2번째 레코드/);
  const json = planImport(await entriesOf([config({ bingAiPerformance: "ai.json" }), fileOf("ai.json", "{")]));
  await assert.rejects(runImport(json, { lang: "en" }), /Invalid JSON \(ai\.json\)/);
  await assert.rejects(runImport(json, { lang: "ko" }), /JSON 형식 오류 \(ai\.json\)/);
  const unknown = planImport(await entriesOf([config({ serchConsole: "x.csv", sample: true })]));
  await assert.rejects(runImport(unknown, { lang: "en" }), /Unknown config setting: serchConsole/);
  // 주소 형식은 호스트 이름으로 맞추고(v1.10.1), 호스트로 읽을 수 없는 값은 CLI와 같은 문구로 거부한다.
  assert.deepEqual(planImport(await entriesOf([csv()]), { domains: "https://Example.org/" }).config.domains, ["example.org"]);
  const domains = planImport(await entriesOf([csv()]), { domains: "bad_host" });
  await assert.rejects(runImport(domains, { lang: "en" }), /Invalid hostname in domains: bad_host/);
});

test("the report language follows the config, then the interface language", () => {
  assert.equal(defaultReportLang({ config: { locale: "en" } }, "ko"), "en");
  assert.equal(defaultReportLang({ config: { locale: "ko" } }, "ja"), "ko");
  assert.equal(defaultReportLang({ config: {} }, "ko"), "ko");
  for (const lang of ["en", "ja", "es", "zh"]) assert.equal(defaultReportLang({ mode: "compare" }, lang), "en");
});

test("the preview keeps section links inside the frame and disables external links only", async () => {
  const entries = await entriesOf([await example("bing-ai/performance.config.json"), await example("bing-ai/ai-performance.json")]);
  entries[0].text = entries[0].text.replace("Example Studio\",", "<a href=\\\"#x\\\">\",");
  const { html } = await runImport(planImport(entries), { lang: "en" });
  const preview = previewHtml(html);
  assert.match(preview, /<a href="about:srcdoc#pages">/);
  assert.doesNotMatch(preview, /<a href="#/);
  assert.match(preview, /<a data-href="https:/);
  assert.doesNotMatch(preview, /<a [^>]*(?<![-\w])href="https?:/);
  assert.match(preview, /&lt;a href=&quot;#x&quot;&gt;/);
  assert.equal(preview.replaceAll("about:srcdoc#", "#").replaceAll('<a data-href="', '<a href="'), html);
});

test("interface language comes from ?lang=, then the browser, then English", () => {
  assert.equal(detectUiLang("?lang=ja", ["ko-KR"]), "ja");
  assert.equal(detectUiLang("?lang=fr", ["zh-CN"]), "zh");
  assert.equal(detectUiLang("", ["fr-FR", "es-MX", "ko"]), "es");
  assert.equal(detectUiLang("", ["fr"]), "en");
  assert.equal(detectUiLang(), "en");
});

test("the import screen strings exist in all five languages with the same placeholders", () => {
  assert.deepEqual(Object.keys(IMPORT_COPY).sort(), [...UI_LANGS].sort());
  const flat = (value, prefix = "") => Object.entries(value).flatMap(([key, entry]) =>
    (typeof entry === "object" ? flat(entry, `${prefix}${key}.`) : [[prefix + key, entry]]));
  const shape = (lang) => Object.fromEntries(flat(IMPORT_COPY[lang]).map(([key, value]) => {
    assert.ok(typeof value === "string" && value.trim(), `${lang} ${key}`);
    return [key, [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()];
  }));
  for (const lang of UI_LANGS) assert.deepEqual(shape(lang), shape("en"), lang);
  assert.deepEqual(Object.keys(IMPORT_COPY.en.types), FILE_TYPES);
  const source = readFileSync(new URL("../skills/seo-orchestrator/scripts/browser/import-app.mjs", import.meta.url), "utf8");
  const raised = new Set([...source.matchAll(/(?:code: |failed\()"([a-z-]+)"/g)].map((match) => match[1]).concat("too-large", "unreadable"));
  assert.deepEqual([...raised].sort(), Object.keys(IMPORT_COPY.en.problems).sort());
});

test("the import screen has no HTML injection or network path and isolates the preview", () => {
  const source = readFileSync(new URL("../skills/seo-orchestrator/scripts/browser/import-app.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/);
  assert.doesNotMatch(source, /\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|indexedDB/);
  assert.doesNotMatch(source, /allow-same-origin|allow-scripts/);
});

// 화면 시험에 필요한 만큼의 DOM. innerHTML을 쓰면 실패한다.
class FakeNode {
  constructor(tag, document) {
    Object.assign(this, { tag, ownerDocument: document, children: [], attributes: new Map(), listeners: new Map(), hidden: false, disabled: false, value: "", own: "" });
  }
  set innerHTML(value) { assert.fail(`innerHTML: ${value}`); }
  get textContent() { return this.own + this.children.map((child) => (typeof child === "string" ? child : child.textContent)).join(""); }
  set textContent(value) { this.children = []; this.own = String(value); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.own = ""; this.children = nodes; }
  addEventListener(type, listener) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]); }
  dispatch(type, event = {}) { return Promise.all((this.listeners.get(type) ?? []).map((listener) => listener({ target: this, ...event }))); }
  focus() { this.ownerDocument.activeElement = this; }
}

function screen(options) {
  const document = { title: "", activeElement: null, documentElement: {} };
  document.createElement = (tag) => new FakeNode(tag, document);
  const root = document.createElement("main");
  mountImportApp(root, options);
  // 숨긴 조상 아래의 요소는 보이지 않는다.
  const all = (node = root, visible = true) => {
    const shown = visible && !node.hidden;
    return [{ node, shown }, ...node.children.filter((child) => typeof child !== "string").flatMap((child) => all(child, shown))];
  };
  const find = (test) => all().map(({ node }) => node).filter(test);
  const byId = (id) => find((node) => node.getAttribute("id") === id)[0];
  const button = (label) => find((node) => node.tag === "button" && node.textContent === label)[0];
  const shown = (text) => all().some(({ node, shown }) => shown && node.own.includes(text));
  const pick = (...files) => {
    const input = byId("sv-files");
    input.files = files;
    return input.dispatch("change");
  };
  const type = (id, value, event = "input") => {
    byId(id).value = value;
    return byId(id).dispatch(event);
  };
  return { document, find, byId, button, shown, pick, type };
}

test("the screen builds a report, previews it in an empty sandbox and offers both downloads", async () => {
  const app = screen({ search: "?lang=ko", languages: ["en-US"], homeHref: "../" });
  const words = IMPORT_COPY.ko;
  assert.equal(app.document.documentElement.lang, "ko");
  assert.equal(app.document.title, `${words.title} · Search Visibility`);
  assert.equal(app.find((node) => node.tag === "a")[0].getAttribute("href"), "../?lang=ko");
  assert.equal(app.shown(words.runTitle), false);
  for (const id of ["sv-lang", "sv-files", "sv-brand", "sv-domains", "sv-report-lang"]) {
    assert.ok(app.find((node) => node.tag === "label" && node.getAttribute("for") === id).length, `label for ${id}`);
  }

  // 파일 이름은 글자로만 보인다.
  const hostile = '"><img src=x onerror=alert(1)>.csv';
  const answers = fileOf("answers.json", '[{"engine":"e","query":"q","observedAt":"2026-11-01","answer":"Example","sources":[]}]');
  await app.pick(csv(hostile), answers);
  await app.pick(csv(hostile));
  assert.equal(app.find((node) => node.tag === "li" && node.getAttribute("class") === null && node.children.length === 4).length, 2);
  assert.equal(app.find((node) => node.tag === "strong" && node.textContent === hostile).length, 1);
  assert.equal(app.find((node) => node.tag === "img").length, 0);
  assert.equal(app.find((node) => node.tag === "select" && node.getAttribute("aria-label") === words.typeFor.replace("{name}", "answers.json"))[0].value, "observations");
  assert.equal(app.button(words.create).disabled, true);
  assert.equal(app.shown(words.problems["brand-required"]), true);
  await app.type("sv-brand", "Example");
  assert.equal(app.button(words.create).disabled, false);
  assert.equal(app.byId("sv-report-lang").value, "ko");

  await app.button(words.create).dispatch("click");
  const [frame] = app.find((node) => node.tag === "iframe");
  assert.equal(frame.getAttribute("sandbox"), "");
  assert.deepEqual([...frame.attributes.keys()], ["sandbox", "title", "srcdoc"]);
  assert.match(frame.getAttribute("srcdoc"), /<a href="about:srcdoc#pages">/);
  const links = () => app.find((node) => node.tag === "a" && node.getAttribute("download"));
  assert.deepEqual(links().map((link) => link.getAttribute("download")), ["report.json", "report.html"]);
  const [json, html] = await Promise.all(links().map((link) => resolveObjectURL(link.getAttribute("href")).text()));
  assert.equal(JSON.parse(json).brand, "Example");
  assert.equal(JSON.parse(json).locale, "ko");
  assert.ok(json.endsWith("}\n"));
  assert.match(html, /<a href="#pages">/);
  assert.equal(app.shown(words.ready), true);
  assert.equal(app.document.activeElement, app.byId("sv-preview-title"));

  // 화면 언어를 바꿔도 만든 결과는 남는다.
  await app.type("sv-lang", "es", "change");
  assert.equal(app.document.documentElement.lang, "es");
  assert.deepEqual(links().map((link) => link.textContent), ["Descargar report.json", "Descargar report.html"]);
  assert.equal(frame.getAttribute("title"), IMPORT_COPY.es.preview);
  assert.equal(app.find((node) => node.tag === "a")[0].getAttribute("href"), "../?lang=es");

  // 입력이 바뀌면 이전 결과와 내려받기 주소를 지운다.
  const url = links()[0].getAttribute("href");
  await app.type("sv-domains", "example.org");
  assert.equal(app.find((node) => node.tag === "iframe").length, 0);
  assert.equal(links().length, 0);
  assert.equal(resolveObjectURL(url), undefined);
});

test("the screen shows parser errors, compares two reports and clears the selection", async () => {
  const app = screen({ languages: ["en-GB"] });
  const words = IMPORT_COPY.en;
  assert.equal(app.find((node) => node.tag === "a").length, 0);
  await app.pick(fileOf("pages.csv", "Pages,Clicks,Impressions\nhttps://example.org/,x,1\n"));
  await app.button(words.create).dispatch("click");
  const [alert] = app.find((node) => node.getAttribute("role") === "alert");
  assert.equal(alert.hidden, false);
  assert.ok(alert.textContent.startsWith(words.failed));
  assert.match(alert.textContent, /CSV record 2, Clicks/);
  assert.equal(app.find((node) => node.tag === "iframe").length, 0);

  await app.find((node) => node.getAttribute("aria-label") === "Remove pages.csv")[0].dispatch("click");
  assert.equal(app.document.activeElement, app.byId("sv-files"));
  assert.equal(alert.hidden, true);

  const report = await collectReport(join(examples, "search-console/before.config.json"), { lang: "en" });
  await app.pick(
    fileOf("later.json", JSON.stringify({ ...report, generatedAt: "2026-11-23T00:00:00.000Z" })),
    fileOf("earlier.json", JSON.stringify({ ...report, generatedAt: "2026-11-16T00:00:00.000Z" })),
  );
  const order = () => app.find((node) => node.tag === "dd").map((node) => node.textContent.split(" · ")[0]);
  assert.deepEqual(order(), ["earlier.json", "later.json"]);
  await app.button(words.swap).dispatch("click");
  assert.deepEqual(order(), ["later.json", "earlier.json"]);
  await app.button(words.compare).dispatch("click");
  const downloads = app.find((node) => node.tag === "a" && node.getAttribute("download"));
  assert.deepEqual(downloads.map((link) => link.getAttribute("download")), ["comparison.json", "comparison.html"]);
  const comparison = JSON.parse(await resolveObjectURL(downloads[0].getAttribute("href")).text());
  assert.equal(comparison.kind, "comparison");
  assert.equal(comparison.before.generatedAt, "2026-11-23T00:00:00.000Z");

  await app.button(words.clear).dispatch("click");
  assert.equal(app.find((node) => node.tag === "iframe").length, 0);
  assert.equal(app.shown(words.none), true);
  assert.equal(app.shown(words.runTitle), false);
});

test("a dropped CLI crawl report opens locally with coverage and findings and retains the JSON", async t => {
  const { origin } = await startHttpFixture(t, url => {
    switch (url.pathname) {
      case "/":
        return {
          headers: { "content-type": "text/html" },
          body: '<title>Crawl fixture</title><a href="/gone">Broken</a><a href="/old">Redirect</a>',
        };
      case "/old": return { status: 301, headers: { location: "/previous" } };
      case "/previous": return { status: 302, headers: { location: "/present" } };
      case "/present": return { headers: { "content-type": "text/html" }, body: "<title>Present</title>" };
      case "/sitemap.xml":
        return { body: `<urlset><url><loc>${url.origin}/orphan</loc></url></urlset>` };
      default: return { status: 404 };
    }
  });
  const dir = await mkdtemp(join(tmpdir(), "visibility-crawl-import-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const configFile = join(dir, "config.json");
  const hostile = '<img src=x onerror="alert(1)">';
  await writeFile(configFile, JSON.stringify({ targets: [origin + "/"], brand: hostile, locale: "en" }));
  const report = JSON.parse(JSON.stringify(await collectReport(configFile, { maxPages: 10 })));
  assert.deepEqual(report.site.crawl.orphanPages, [origin + "/orphan"]);
  assert.equal(report.site.crawl.brokenLinks.length, 1);
  assert.equal(report.site.crawl.redirectChains.length, 1);
  const serialized = JSON.stringify(report, null, 4) + "\r\n";
  const file = fileOf("crawl.json", serialized);
  const plan = planImport(await entriesOf([file]));
  assert.match(runView(plan).html, /<html lang="en">/);
  const localized = runView(plan, { lang: "ko" });
  assert.equal(localized.kind, "report");
  assert.deepEqual(localized.report, report);
  assert.match(localized.html, /<html lang="ko">/);
  assert.match(localized.html, /내부 링크 크롤링/);
  assert.doesNotMatch(localized.html, /<img src=x/);

  const app = screen({ languages: ["en"] });
  const drop = app.byId("sv-drop");
  let prevented = 0;
  const preventDefault = () => { prevented += 1; };
  await drop.dispatch("dragover", { dataTransfer: { types: ["text/plain"] }, preventDefault });
  assert.equal(prevented, 0);
  await drop.dispatch("dragover", { dataTransfer: { types: ["Files"] }, preventDefault });
  await drop.dispatch("drop", { dataTransfer: { types: ["Files"], files: [file] }, preventDefault });
  assert.equal(prevented, 2);
  await app.button(IMPORT_COPY.en.open).dispatch("click");
  const [frame] = app.find(node => node.tag === "iframe");
  assert.equal(frame.getAttribute("sandbox"), "");
  assert.match(frame.getAttribute("srcdoc"), /\/gone/);
  assert.match(frame.getAttribute("srcdoc"), /\/old.*\/previous.*\/present/);
  assert.match(frame.getAttribute("srcdoc"), /\/orphan/);
  const [download] = app.find(node => node.getAttribute("download") === "report.json");
  assert.equal(await resolveObjectURL(download.getAttribute("href")).text(), serialized);
  await app.button(IMPORT_COPY.en.clear).dispatch("click");
});

test("a web or extension audit result is explained instead of silently ignored", async () => {
  const content = JSON.stringify({ checkedAt: "2026-12-01", items: [], crawlerMatrix: [] });
  const entry = await readFileEntry({ name: "audit.json", size: content.length, text: async () => content });
  const plan = planImport([entry]);
  assert.deepEqual(plan.problems.map((problem) => problem.code), ["no-input", "audit-result"]);
  for (const copy of Object.values(IMPORT_COPY)) assert.ok(copy.problems?.["audit-result"] ?? copy["audit-result"]);
});

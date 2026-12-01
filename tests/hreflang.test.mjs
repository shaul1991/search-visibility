import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { validHreflang } from "../skills/seo-orchestrator/scripts/hreflang.mjs";
import { run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { auditSite } from "../skills/seo-orchestrator/scripts/site-audit.mjs";
import { runWebAudit } from "../web/audit.mjs";
import { startHttpFixture } from "./loopback.mjs";

const link = (lang, href) => `<link rel="alternate" hreflang="${lang}" href="${href}">`;
const doc = (body) => ({ headers: { "content-type": "text/html" }, body: `<html><head><title>Localized</title>${body}</head></html>` });
const items = (page, item) => page.results.filter((row) => row.item === item);
const detail = (page, item) => items(page, item).map((row) => row.detail).join("\n");

test("language, script and region codes follow the documented forms", () => {
  for (const code of ["en", "ko", "en-CA", "EN-gb", "zh-Hant", "zh-Hans-US", "x-default"]) assert.equal(validHreflang(code), true, code);
  for (const code of ["", "en-UK", "en_US", "es-419", "KR-ko", "eng", "zh-Abcd", "US", "x-other", "en-", "ko-Latn-ZZ"]) assert.equal(validHreflang(code), false, code);
});

test("a complete HTTP header-only or sitemap-only declaration set is accepted", async (t) => {
  const { origin } = await startHttpFixture(t, (url) => {
    const at = url.origin;
    const header = ["en", "zh-Hant"].map((lang) => `<${at}/h/${lang}>; rel="alternate"; hreflang="${lang}"`).join(", ");
    if (url.pathname.startsWith("/h/")) return { headers: { "content-type": "text/html", link: header }, body: "<title>Header</title>" };
    if (url.pathname === "/map.xml") {
      const links = ["en", "ko"].map((lang) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${at}/s/${lang}"/>`).join("");
      return { body: `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${["en", "ko"].map((lang) => `<url>${links}<loc>${at}/s/${lang}</loc></url>`).join("")}</urlset>` };
    }
    if (url.pathname.startsWith("/s/")) return doc("");
    return { status: 404 };
  });
  for (const [report, source] of [
    [await auditSite({ targets: [`${origin}/h/en`, `${origin}/h/zh-Hant`] }), "http-header"],
    [await auditSite({ sitemap: `${origin}/map.xml` }), "sitemap"],
  ]) {
    assert.equal(report.pages.length, 2);
    for (const page of report.pages) {
      assert.deepEqual([...new Set(page.hreflang.declarations.map((entry) => entry.source))], [source]);
      assert.equal(page.hreflang.declarations.length, 2);
      const problems = page.results.filter((row) => /hreflang|canonical target/.test(row.item) && row.level !== "INFO");
      assert.deepEqual(problems, [], source);
      assert.equal(items(page, "hreflang x-default")[0].level, "INFO");
    }
  }
  const sitemap = await auditSite({ sitemap: `${origin}/map.xml` });
  assert.equal(sitemap.pages[0].hreflang.declarations[0].sitemap, `${origin}/map.xml`);
});

test("invalid codes, missing self references, conflicts and missing return links are separate findings", async (t) => {
  const { origin } = await startHttpFixture(t, (url) => {
    const at = url.origin;
    switch (url.pathname) {
      case "/bad-code": return doc(link("en-UK", `${at}/bad-code`) + link("en", `${at}/bad-code`) + link("ko", "/relative"));
      case "/no-self": return doc(link("ko", `${at}/ko`));
      case "/conflict": return doc(link("en", `${at}/conflict`) + link("ko", `${at}/ko`) + link("ko", `${at}/ko-2`));
      case "/en": return doc(link("en", `${at}/en`) + link("ko", `${at}/ko`));
      case "/ko": return doc(link("ko", `${at}/ko`));
      default: return { status: 404 };
    }
  });
  const report = await auditSite({ targets: ["/bad-code", "/no-self", "/conflict", "/en", "/ko"].map((path) => origin + path) });
  const [bad, noSelf, conflict, english, korean] = report.pages;
  assert.match(detail(bad, "hreflang"), /"en-uk"/);
  assert.match(detail(bad, "hreflang"), /절대 URL이 필요합니다: \/relative/);
  assert.equal(items(noSelf, "hreflang self")[0].level, "WARN");
  assert.equal(items(english, "hreflang self").length, 0);
  assert.match(detail(conflict, "hreflang"), /ko 하나가 서로 다른 URL/);
  assert.match(detail(english, "hreflang reciprocity"), new RegExp(`${origin}/ko 페이지에`));
  assert.equal(items(korean, "hreflang reciprocity").length, 0);
});

test("targets outside the sample or beyond the limit stay unverified, with the reason", async (t) => {
  const { origin } = await startHttpFixture(t, (url) => (url.pathname === "/robots.txt" ? { status: 404 }
    : doc(link("en", `${url.origin}/en`) + link("ko", `${url.origin}/ko`))));
  const targets = [`${origin}/en`, `${origin}/ko`];
  const limited = await auditSite({ targets, limit: 1 });
  assert.match(detail(limited.pages[0], "hreflang unverified"), /수집 한도에 도달/);
  assert.equal(items(limited.pages[0], "hreflang reciprocity").length, 0);
  const outside = await auditSite({ targets: [targets[0]] });
  assert.match(detail(outside.pages[0], "hreflang unverified"), /수집 범위 밖/);
  assert.equal(items(outside.pages[0], "hreflang unverified")[0].level, "INFO");
  const single = await run(targets[0]);
  assert.match(detail(single, "hreflang unverified"), /단일 URL 점검/);
});

test("sampled targets show redirects, errors, exclusions and canonicals that point to another language", async (t) => {
  const { origin } = await startHttpFixture(t, (url) => {
    const at = url.origin;
    const set = ["en", "ko", "ja", "fr"].map((lang) => link(lang, `${at}/${lang}`)).join("");
    switch (url.pathname) {
      case "/en": return doc(`${set}<link rel="canonical" href="${at}/en">`);
      case "/ko": return { status: 301, headers: { location: "/en" } };
      case "/ja": return { status: 404 };
      case "/fr": return doc(`${set}<meta name="robots" content="noindex"><link rel="canonical" href="${at}/en">`);
      default: return { status: 404 };
    }
  });
  const report = await auditSite({ targets: ["en", "ko", "ja", "fr"].map((lang) => `${origin}/${lang}`) });
  const [english, , , french] = report.pages;
  const target = detail(english, "hreflang target");
  assert.match(target, new RegExp(`${origin}/ko이 ${origin}/en\\(으\\)로 리다이렉트`));
  assert.match(target, new RegExp(`${origin}/ja이 HTTP 404`));
  assert.match(target, new RegExp(`${origin}/fr에 색인 제외 지시`));
  assert.match(target, new RegExp(`${origin}/fr의 canonical이 다른 주소`));
  assert.match(detail(french, "canonical target"), /다른 언어\(en\) 버전/);
});

test("the web single-URL result names the sources it read and the scope it checked", async () => {
  const audit = (head, headers = {}) => runWebAudit("https://demo.example/en", { lang: "en", fetchImpl: async (url) => (url === "https://demo.example/en"
    ? new Response(`<html><head>${head}</head></html>`, { headers: { "content-type": "text/html", ...headers } }) : new Response("", { status: 404 })) });
  const report = await audit(link("en", "https://demo.example/en") + link("zh-Hant", "https://demo.example/zh"),
    { link: '<https://demo.example/ko>; rel="alternate"; hreflang="ko"' });
  const summary = report.items.find((item) => item.label === "hreflang");
  assert.equal(summary.level, "PASS");
  assert.match(summary.detail, /3 declarations \(en, zh-hant, ko\) · Sources: HTML <head> 2, HTTP Link header 1/);
  assert.match(summary.detail, /Sitemaps and counterpart pages were not checked/);
  assert.deepEqual([report.hreflang.sourcesRead, report.hreflang.sitemapRead], [["html", "http-header"], false]);
  assert.match(report.items.find((item) => item.label === "hreflang unverified").detail, /single-URL audit/);
  const none = await audit("");
  assert.match(none.items.find((item) => item.label === "hreflang").detail, /No declarations.*Sitemaps and counterpart pages were not checked/);
});

test("the local Korean, English and Canadian English example stays free of false hreflang warnings", async () => {
  const baseDir = fileURLToPath(new URL("../examples/localized-pages/", import.meta.url));
  const report = await auditSite({ baseDir, targets: ["en.html", "ko.html", "en-ca.html"], expectIndexable: true });
  for (const page of report.pages) {
    assert.deepEqual(page.results.filter((row) => /hreflang|canonical|robots/.test(row.item) && ["FAIL", "WARN"].includes(row.level)), []);
    assert.deepEqual(page.hreflang.declarations.map((entry) => entry.lang).sort().slice(0, 3), ["en", "en-ca", "ko"]);
    assert.match(detail(page, "hreflang unverified"), /로컬 파일/);
  }
});

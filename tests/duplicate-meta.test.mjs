import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { applyCiSeverity, ciSiteFindings, evaluateSiteCiGate, scoreCiSite } from "../skills/seo-orchestrator/scripts/ci-gate.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { run } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { auditSite } from "../skills/seo-orchestrator/scripts/site-audit.mjs";
import worker from "../web/worker.mjs";
import { startHttpFixture } from "./loopback.mjs";

const TITLE = "Handmade oak chairs";
const DESCRIPTION = "Solid oak chairs built to order in our workshop.";
const doc = ({ title = TITLE, description = DESCRIPTION, lang = "en", head = "" } = {}) =>
  `<!doctype html><html${lang ? ` lang="${lang}"` : ""}><head><title>${title}</title>` +
  `${description ? `<meta name="description" content="${description}">` : ""}${head}</head><body><h1>Chairs</h1></body></html>`;
const canonical = (href) => `<link rel="canonical" href="${href}">`;
const alternate = (lang, href) => `<link rel="alternate" hreflang="${lang}" href="${href}">`;

const duplicates = (page, item) => page.results.filter((row) => row.level === "WARN" && row.item === item && /다른 색인 대상 페이지|other indexable page/.test(row.detail));
const titles = (page) => duplicates(page, "<title>");
const descriptions = (page) => duplicates(page, "meta description");
const none = (report) => {
  for (const page of report.pages) assert.deepEqual([...titles(page), ...descriptions(page)], [], page.target);
};

// routes: 경로 → HTML 문자열, 응답 객체 또는 origin을 받는 함수.
async function site(t, routes, { robots, ...options } = {}) {
  const { origin } = await startHttpFixture(t, (url) => {
    if (url.pathname === "/robots.txt" && robots) return { headers: { "content-type": "text/plain" }, body: robots };
    const route = routes[url.pathname + url.search];
    const value = typeof route === "function" ? route(url.origin) : route;
    if (value === undefined) return { status: 404 };
    return { headers: { "content-type": "text/html" }, ...(typeof value === "string" ? { body: value } : value) };
  });
  const { intentionallyExcluded = [], ...rest } = options;
  const report = await auditSite({
    targets: Object.keys(routes).map((path) => origin + path), intentionallyExcluded: intentionallyExcluded.map((path) => origin + path), ...rest,
  });
  return { origin, report };
}

test("indexable pages that share a title and description each list the other pages", async (t) => {
  const { origin, report } = await site(t, {
    "/a": doc(), "/b": doc({ title: `\n ${TITLE.replace(" ", "  ")} ` }), "/c": doc({ description: "Another description." }), "/d": doc({ title: "Walnut tables" }),
  });
  const [a, b, c, d] = report.pages;
  assert.equal(titles(a).length, 1);
  assert.equal(titles(a)[0].detail, `다른 색인 대상 페이지 2개와 제목이 같음: ${origin}/b, ${origin}/c`);
  assert.equal(titles(b)[0].detail, `다른 색인 대상 페이지 2개와 제목이 같음: ${origin}/a, ${origin}/c`);
  assert.equal(titles(c).length, 1);
  assert.equal(titles(d).length, 0);
  assert.equal(descriptions(a)[0].detail, `다른 색인 대상 페이지 2개와 설명이 같음: ${origin}/b, ${origin}/d`);
  assert.equal(descriptions(c).length, 0);
  assert.deepEqual([titles(a)[0].checkId, descriptions(a)[0].checkId], ["title", "meta-description"]);
  assert.ok(report.pages.every((page) => !("head" in page)));
  const english = await withLocale("en", () => auditSite({ targets: [`${origin}/a`, `${origin}/b`] }));
  assert.equal(titles(english.pages[0])[0].detail, `Same title as 1 other indexable page: ${origin}/b`);
});

test("missing titles and descriptions are not reported as duplicates", async (t) => {
  const { report } = await site(t, { "/a": doc({ title: "", description: "" }), "/b": doc({ title: " ", description: "" }) });
  none(report);
});

test("titles and descriptions that could not be decoded are not compared", async (t) => {
  // EUC-KR의 '공지사항'과 '고객센터'는 UTF-8로 읽으면 같은 대체 문자열이 된다.
  const [notice, support] = ["b0f8c1f6bbe7c7d7", "b0edb0b4bcbec5cd"].map((hex) => Buffer.from(hex, "hex"));
  assert.equal(notice.toString(), support.toString());
  const page = (title, description) => ({
    headers: { "content-type": "text/html; charset=euc-kr" },
    body: Buffer.concat(["<html><head><title>", title, '</title><meta name="description" content="', description, '"></head></html>'].map((part) => Buffer.from(part))),
  });
  none((await site(t, { "/notice": page(notice, notice), "/support": page(support, support) })).report);
  // 읽을 수 있는 값은 같은 페이지에서도 계속 비교한다.
  const { report } = await site(t, { "/a": page("Notice", notice), "/b": page("Notice", support) });
  assert.deepEqual(report.pages.map((entry) => [titles(entry).length, descriptions(entry).length]), [[1, 0], [1, 0]]);
});

test("long page lists are shortened with the omitted count", async (t) => {
  const { report } = await site(t, Object.fromEntries(Array.from({ length: 23 }, (_, index) => [`/${index}`, doc()])));
  assert.match(titles(report.pages[0])[0].detail, /^다른 색인 대상 페이지 22개와 제목이 같음: .* 외 2개$/);
});

test("pages kept out of the index are not compared", async (t) => {
  const { report } = await site(t, {
    "/open": doc(),
    "/meta": doc({ head: '<meta name="robots" content="noindex">' }),
    "/google": doc({ head: '<meta name="googlebot" content="noindex">' }),
    "/header": { headers: { "content-type": "text/html", "x-robots-tag": "none" }, body: doc() },
    "/planned": doc(),
    "/blocked": doc(),
  }, { intentionallyExcluded: ["/planned"], robots: "User-agent: *\nDisallow: /blocked\n" });
  none(report);
});

test("failed pages are not compared", async (t) => {
  const { report } = await site(t, {
    "/open": doc(),
    "/missing": { status: 404, body: doc() },
    "/down": { status: 503, body: doc() },
    "/not-200": { status: 203, body: doc() },
    "/challenge": { headers: { "content-type": "text/html", "cf-mitigated": "challenge" }, body: doc() },
    "/escaped": { status: 301, headers: { location: "https://example.invalid/" } },
  });
  none(report);
});

test("language versions are not duplicates, with hreflang or with different html lang values", async (t) => {
  const set = (origin) => ["en", "ko", "ja"].map((lang) => alternate(lang, `${origin}/${lang}`)).join("");
  // html lang이 모두 같아도 hreflang으로 연결된 언어판이면 경고하지 않는다.
  none((await site(t, Object.fromEntries(["en", "ko", "ja"].map((lang) => [`/${lang}`, (origin) => doc({ head: set(origin) })])))).report);
  // 한 페이지만 점검한 다른 두 언어판을 선언해도 셋은 같은 묶음이다.
  none((await site(t, { "/en": (origin) => doc({ head: set(origin) }), "/ko": doc(), "/ja": doc() })).report);
  none((await site(t, { "/ko": doc({ lang: "ko" }), "/en": doc({ lang: "en" }), "/tw": doc({ lang: "zh-TW" }), "/cn": doc({ lang: "zh_CN" }) })).report);
  // 자기 참조 없이 상대만 선언하거나, 리다이렉트되는 주소로 선언해도 언어판이다.
  none((await site(t, { "/en": (origin) => doc({ head: alternate("ko", `${origin}/ko`) }), "/ko": doc() })).report);
  none((await site(t, {
    "/en": (origin) => doc({ head: alternate("en", `${origin}/en`) + alternate("ko", `${origin}/ko-old`) }), "/ko-old": { status: 301, headers: { location: "/ko" } }, "/ko": doc(),
  })).report);
  // 서로 연결되지 않은 문서도 자기 참조 언어가 다르면 언어판으로 본다.
  none((await site(t, { "/en/2": (origin) => doc({ head: alternate("en", `${origin}/en/2`) }), "/ko/1": (origin) => doc({ head: alternate("ko", `${origin}/ko/1`) }) })).report);
});

test("sitemap language declarations also link language versions", async (t) => {
  const { origin } = await startHttpFixture(t, (url) => {
    if (url.pathname === "/map.xml") {
      const links = ["en", "ko"].map((lang) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${url.origin}/${lang}"/>`).join("");
      return { body: `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${["en", "ko"].map((lang) => `<url><loc>${url.origin}/${lang}</loc>${links}</url>`).join("")}</urlset>` };
    }
    return ["/en", "/ko"].includes(url.pathname) ? { headers: { "content-type": "text/html" }, body: doc({ lang: null }) } : { status: 404 };
  });
  const report = await auditSite({ sitemap: `${origin}/map.xml` });
  assert.equal(report.pages.length, 2);
  none(report);
});

test("the same language is still compared across pages of a localized site", async (t) => {
  const { report: regional } = await site(t, { "/a": doc({ title: "Caf\u00e9", lang: "ko" }), "/b": doc({ title: "Cafe\u0301", lang: "ko_KR" }) });
  assert.equal(titles(regional.pages[0]).length, 1);
  // 모든 페이지가 홈의 언어판을 자기 언어판으로 잘못 선언해도 서로 다른 문서끼리는 비교한다.
  const head = (origin) => alternate("ko", `${origin}/ko-home`);
  const { origin, report } = await site(t, { "/a": (at) => doc({ head: head(at) }), "/b": (at) => doc({ lang: "en-US", head: head(at) }) });
  assert.match(titles(report.pages[0])[0].detail, new RegExp(`${origin}/b$`));
  assert.match(titles(report.pages[1])[0].detail, new RegExp(`${origin}/a$`));
});

test("pages with the same representative URL are not duplicates", async (t) => {
  none((await site(t, {
    "/item": (origin) => doc({ head: canonical(`${origin}/item`) }),
    "/item?ref=1": (origin) => doc({ head: canonical(`${origin}/item`) }),
    "/item?ref=2": (origin) => ({ headers: { "content-type": "text/html", link: `<${origin}/item>; rel="canonical"` }, body: doc() }),
    "/old": { status: 301, headers: { location: "/item" } },
  })).report);
  // 대표 주소가 점검 범위에 없어도 변형끼리는 경고하지 않는다.
  none((await site(t, {
    "/item?ref=1": (origin) => doc({ head: canonical(`${origin}/item`) }), "/item?ref=2": (origin) => doc({ head: canonical(`${origin}/item`) }),
  })).report);
});

test("a malformed canonical does not stop the audit", async (t) => {
  const { origin, report } = await site(t, {
    "/a": doc(), "/b": doc({ head: canonical("//") }), "/c": { headers: { "content-type": "text/html", link: '<//>; rel="canonical"' }, body: doc() },
    "/d": doc({ head: canonical("//{{ host }}/d") }),
  });
  assert.equal(titles(report.pages[0])[0].detail, `다른 색인 대상 페이지 3개와 제목이 같음: ${origin}/b, ${origin}/c, ${origin}/d`);
});

test("pages whose canonical is the requested URL that redirects to them are compared", async (t) => {
  const page = (path) => ({ [path]: { status: 301, headers: { location: `${path}/` } }, [`${path}/`]: (origin) => doc({ head: canonical(origin + path) }) });
  const { origin } = await site(t, { ...page("/s"), ...page("/t") });
  const report = await auditSite({ targets: [`${origin}/s`, `${origin}/t`] });
  assert.equal(titles(report.pages[0])[0].detail, `다른 색인 대상 페이지 1개와 제목이 같음: ${origin}/t/`);
});

test("a page keeps its own language when another language's address redirects to it", async (t) => {
  // 번역이 없는 /ko/1은 영어 페이지로 넘어간다. 그 페이지의 언어는 최종 주소의 선언을 따른다.
  const { origin } = await site(t, {
    "/ko/1": { status: 302, headers: { location: "/en/1" } },
    "/en/1": (at) => doc({ head: alternate("ko", `${at}/ko/1`) + alternate("x-default", `${at}/en/1`) + alternate("en", `${at}/en/1`) }), "/en/2": doc(),
  });
  const report = await auditSite({ targets: [`${origin}/ko/1`, `${origin}/en/2`] });
  assert.equal(titles(report.pages[0])[0].detail, `다른 색인 대상 페이지 1개와 제목이 같음: ${origin}/en/2`);
  // 자기 참조가 x-default뿐이면 언어를 알 수 없으므로 html lang을 따른다.
  const { report: fallback } = await site(t, { "/a": (at) => doc({ head: alternate("x-default", `${at}/a`) }), "/b": doc() });
  assert.equal(titles(fallback.pages[0]).length, 1);
  // 한 페이지가 여러 지역을 맡으면 하나라도 겹치는 페이지와 비교한다.
  const regions = (at, path, langs) => doc({ head: langs.map((lang) => alternate(lang, at + path)).join("") });
  const { report: regional } = await site(t, { "/a": (at) => regions(at, "/a", ["en-us", "en-gb"]), "/b": (at) => regions(at, "/b", ["en-gb", "en-us"]) });
  assert.equal(titles(regional.pages[0]).length, 1);
});

test("hreflang copied from another page does not hide duplicates in the same language", async (t) => {
  // 목록의 2쪽이나 추적 매개변수가 붙은 주소는 자기 참조 없이 원래 주소의 언어판을 그대로 선언하곤 한다.
  const set = (at) => alternate("en", `${at}/list`) + alternate("ko", `${at}/ko/list`);
  const { origin, report } = await site(t, {
    "/list": (at) => doc({ lang: "en-US", head: canonical(`${at}/list`) + set(at) }),
    "/list?page=2": (at) => doc({ lang: "en-US", head: canonical(`${at}/list?page=2`) + set(at) }),
    "/ko/list": (at) => doc({ lang: "ko", head: canonical(`${at}/ko/list`) + set(at) }),
  });
  assert.equal(titles(report.pages[0])[0].detail, `다른 색인 대상 페이지 1개와 제목이 같음: ${origin}/list?page=2`);
  assert.equal(titles(report.pages[1])[0].detail, `다른 색인 대상 페이지 1개와 제목이 같음: ${origin}/list`);
  none({ pages: [report.pages[2]] });
  // 자기 참조가 없어도 서로를 다른 언어로 선언하면 html lang이 같아도 언어판이다.
  none((await site(t, { "/en": (at) => doc({ head: alternate("ko", `${at}/ko`) }), "/ko": (at) => doc({ head: alternate("en", `${at}/en`) }) })).report);
  // html lang이 ko인 페이지가 ko-KR을 선언하면 지역판이다.
  none((await site(t, { "/ko": (at) => doc({ lang: "ko", head: alternate("ko-KR", `${at}/kr`) }), "/kr": doc({ lang: "ko" }) })).report);
  // html lang도 자기 참조도 없으면 선언한 상대와 다른 언어로 본다.
  none((await site(t, { "/x": (at) => doc({ lang: null, head: alternate("en", `${at}/en`) }), "/en": doc() })).report);
});

test("an x-default home page is compared in its own language, but a language selector is not", async (t) => {
  const self = (at, path) => alternate("en", at + path) + alternate("x-default", `${at}/`);
  const { origin, report } = await site(t, { "/": (at) => doc({ head: self(at, "/") + alternate("ko", `${at}/ko`) }), "/en/1": (at) => doc({ head: self(at, "/en/1") }) });
  assert.equal(titles(report.pages[0])[0].detail, `다른 색인 대상 페이지 1개와 제목이 같음: ${origin}/en/1`);
  none((await site(t, { "/": doc(), "/en": (at) => doc({ head: self(at, "/en") }) })).report);
  none((await site(t, { "/": (at) => doc({ head: self(at, "/en") }), "/en": doc() })).report);
});

test("redirected variants that declare one canonical are one page, and conflicting canonicals do not hide a duplicate", async (t) => {
  const page = (at) => doc({ head: canonical(`${at}/p`) });
  const { origin } = await site(t, {
    "/p": { status: 302, headers: { location: "/p?sid=1" } }, "/%70": { status: 302, headers: { location: "/p?sid=2" } }, "/p?sid=1": page, "/p?sid=2": page,
  });
  none(await auditSite({ targets: [`${origin}/p`, `${origin}/%70`] }));
  const { report } = await site(t, { "/a": (at) => doc({ head: canonical(`${at}/b`) + canonical(`${at}/a`) }), "/b": doc() });
  assert.equal(titles(report.pages[0]).length, 1);
});

test("a local page and copies that name it as canonical are one page", async (t) => {
  const baseDir = await mkdtemp(join(tmpdir(), "duplicate-meta-"));
  t.after(() => rm(baseDir, { recursive: true, force: true }));
  const audit = async (files) => {
    for (const [name, head] of Object.entries(files)) await writeFile(join(baseDir, name), doc({ head }));
    return auditSite({ baseDir, targets: Object.keys(files) });
  };
  for (const [name, href] of [["[slug].html", "[slug].html"], ["~u.html", "~u.html"], ["a-b.html", "a%2Db.html"], ["한글 1.html", "한글 1.html"], ["d.html", "d.html#top"]]) {
    none(await audit({ [name]: "", "print.html": canonical(href) }));
  }
  // 주소로 쓸 수 없는 canonical은 같은 값이어도 같은 페이지라는 근거가 아니다.
  for (const href of ["", "//", "javascript:void(0)", "ftp://h/"]) {
    const report = await audit({ "x.html": canonical(href), "y.html": canonical(href) });
    assert.equal(titles(report.pages[0]).length, 1, href);
  }
});

test("redirects to one page are listed once", async (t) => {
  const { origin, report } = await site(t, { "/a": doc(), "/b": doc(), "/old": { status: 301, headers: { location: "/b" } } });
  assert.equal(titles(report.pages[0])[0].detail, `다른 색인 대상 페이지 1개와 제목이 같음: ${origin}/b`);
});

test("a staging copy whose canonicals name the production host is still compared", async (t) => {
  const { report } = await site(t, {
    "/a": doc({ head: canonical("https://shop.example/a") }), "/b": doc({ head: canonical("https://shop.example/b") }),
  });
  assert.equal(titles(report.pages[0]).length, 1);
  assert.equal(titles(report.pages[1]).length, 1);
});

test("local files are compared with each other by canonical, not with a deployed site", async (t) => {
  const baseDir = await mkdtemp(join(tmpdir(), "duplicate-meta-"));
  t.after(() => rm(baseDir, { recursive: true, force: true }));
  const files = {
    "a.html": doc(), "b.html": doc(),
    "c.html": doc({ title: "Shared", description: "", head: canonical("https://shop.example/c") }),
    "c-print.html": doc({ title: "Shared", description: "", head: canonical("https://shop.example/c") }),
    "d.html": doc({ title: "Relative", description: "", head: canonical("d.html") }),
    "d-print.html": doc({ title: "Relative", description: "", head: canonical("d.html") }),
    "en.html": doc({ title: "Brand", description: "", head: canonical("https://shop.example/en") + alternate("en", "https://shop.example/en") + alternate("ko", "https://shop.example/ko") }),
    "ko.html": doc({ title: "Brand", description: "", head: canonical("https://shop.example/ko") }),
  };
  for (const [name, body] of Object.entries(files)) await writeFile(join(baseDir, name), body);
  const { origin } = await startHttpFixture(t, (url) => (url.pathname === "/a" ? { headers: { "content-type": "text/html" }, body: doc() } : { status: 404 }));
  const { pages } = await auditSite({ baseDir, targets: [...Object.keys(files), `${origin}/a`] });
  assert.equal(titles(pages[0])[0].detail, "다른 색인 대상 페이지 1개와 제목이 같음: b.html");
  assert.equal(titles(pages[1])[0].detail, "다른 색인 대상 페이지 1개와 제목이 같음: a.html");
  none({ pages: pages.slice(2) });
});

test("duplicate warnings keep the CI score and fail only the warning severity gate", async (t) => {
  const routes = (title) => ({
    "/a": (origin) => doc({ head: canonical(`${origin}/a`) }), "/b": (origin) => doc({ title, description: "Other", head: canonical(`${origin}/b`) }),
  });
  const options = { expectIndexable: true, robots: "User-agent: *\nAllow: /\n" };
  const { report: same } = await site(t, routes(TITLE), options);
  const { report: unique } = await site(t, routes("Walnut tables"), options);
  assert.equal(titles(same.pages[0]).length, 1);
  assert.equal(scoreCiSite(same).value, 100);
  assert.deepEqual(scoreCiSite(same), scoreCiSite(unique));
  const matches = (severity) => applyCiSeverity(evaluateSiteCiGate([], same, 80), ciSiteFindings(same), severity).findings
    .filter(({ checkId, detail }) => checkId === "title" && /제목이 같음/.test(detail)).length;
  assert.deepEqual([matches("error"), matches("warning")], [0, 2]);
});

test("a single-page audit does not judge duplicates", async (t) => {
  const { origin } = await site(t, { "/a": doc(), "/b": doc() });
  const page = await run(`${origin}/a`);
  assert.deepEqual([...titles(page), ...descriptions(page)], []);
  assert.equal("head" in page, false);
});

test("the web result says other pages were not compared in every language", async () => {
  const html = await (await worker.fetch(new Request("https://visibility.example/"), {}, {})).text();
  const popup = await readFile(new URL("../extension/popup.mjs", import.meta.url), "utf8");
  for (const source of [html, popup]) {
    assert.equal(source.match(/^ +singlePageNote: "/gm).length, 5);
    assert.match(source, /esc\((?:c|t)\.singlePageNote\)/);
  }
});

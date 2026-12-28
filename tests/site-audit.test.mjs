import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { auditSite, discoverCrawlSitemaps } from "../skills/seo-orchestrator/scripts/site-audit.mjs";
import { crawlSite } from "../skills/seo-orchestrator/scripts/internal-crawl.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { summarizeReportForNotification } from "../skills/seo-orchestrator/scripts/notify.mjs";
import { startHttpFixture } from "./loopback.mjs";

const baseDir = fileURLToPath(new URL("./fixtures/", import.meta.url));
const loc = (tag, url) => `<${tag}><loc>${url}</loc></${tag}>`;
const html = "<html><head><title>Fixture</title></head><body></body></html>";

test("relative HTML and explicit duplicates are deterministic; missing files do not hide successful pages", async () => {
  const report = await auditSite({ baseDir, targets: ["good.html", "./good.html", "missing.html", "bad.html"], limit: 2 });
  assert.deepEqual(report.pages.map(p => p.target), ["good.html", "missing.html"]);
  assert.ok(report.pages[0].results.some(r => r.skill === "seo-orchestrator"));
  assert.deepEqual(report.pages[1].results, []);
  assert.match(report.pages[1].error, /ENOENT/);
  assert.ok(report.truncated);
  assert.ok(report.warnings.length);
});

test("sitemap indexes decode escaped locations, ignore extension URLs and stay on origin", async (t) => {
  const requested = new Set();
  const fixture = await startHttpFixture(t, (url) => {
    requested.add(url.pathname + url.search);
    const origin = url.origin;
    if (url.pathname === "/index") return { body: `<sitemapindex>${loc("sitemap", origin + "/nested.xml.gz")}${loc("sitemap", origin + "/index")}${loc("sitemap", "https://example.invalid/sitemap")}</sitemapindex>` };
    if (url.pathname === "/nested.xml.gz") return { body: gzipSync(`<?xml version="1.0"?><sm:urlset xmlns:sm="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
      <sm:url><sm:loc>${origin}/p?a=1&amp;b=2#fragment</sm:loc><image:image><image:loc>${origin}/not-a-page</image:loc></image:image></sm:url>
      <sm:url><sm:loc><![CDATA[${origin}/redirect]]></sm:loc></sm:url>
      <sm:url><sm:loc>${origin}/good</sm:loc></sm:url>
      </sm:urlset>`) };
    if (url.pathname === "/redirect") return { status: 301, headers: { location: "https://example.invalid/escaped" } };
    if (url.pathname === "/robots.txt") return { status: 404 };
    return { body: html };
  });
  const { origin } = fixture;
  const report = await auditSite({ baseDir, targets: ["good.html", origin + "/good"], sitemap: origin + "/index" });
  assert.deepEqual(report.pages.map(p => p.target), ["good.html", origin + "/good", origin + "/p?a=1&b=2", origin + "/redirect"]);
  assert.equal(report.sitemapsRead, 2);
  assert.deepEqual(report.discoveryErrors, []);
  assert.equal(report.truncated, false);
  assert.ok(report.warnings.some(w => w.includes("다른 출처")));
  assert.match(report.pages[3].error, /출처/);
  assert.ok(requested.has("/p?a=1&b=2"));
  assert.ok(!requested.has("/not-a-page"));
});

test("discovery reports partial coverage when a sitemap fails or the page cap is reached", async (t) => {
  const requested = new Set();
  const { origin } = await startHttpFixture(t, (url) => {
    requested.add(url.pathname);
    if (url.pathname === "/index") return { body: `<sitemapindex>${["/bad", "/ok"].map(p => loc("sitemap", url.origin + p)).join("")}</sitemapindex>` };
    if (url.pathname === "/bad") return { body: "<html>not a sitemap</html>" };
    if (url.pathname === "/ok") return { body: `<urlset>${["/1", "/2", "/3"].map(p => loc("url", url.origin + p)).join("")}</urlset>` };
    if (url.pathname === "/robots.txt") return { status: 404 };
    return { body: html };
  });
  const report = await auditSite({ sitemap: origin + "/index", limit: 1 });
  assert.equal(report.truncated, true);
  assert.deepEqual(report.pages.map(p => p.target), [origin + "/1"]);
  assert.deepEqual(report.discoveryErrors.map(err => err.target), [origin + "/bad"]);
  assert.equal(report.sitemapsRead, 2);
  assert.ok(!requested.has("/2"));
});

test("site audit rejects unsupported inputs before starting the audit", async () => {
  for (const args of [{ limit: 101 }, { limit: 1.5 }, { targets: "site" }, { targets: [null] },
    { targets: ["ftp://example.org/page"] }, { sitemap: "sitemap.xml" }, { sitemap: "https://user:pass@example.org/sitemap" }]) {
    await assert.rejects(auditSite(args));
  }
});

test("size limits apply to compressed sitemaps and uncompressed page bodies", async (t) => {
  const { origin } = await startHttpFixture(t, (url) => {
    if (url.pathname === "/map") return { body: gzipSync(Buffer.alloc(50 * 1024 * 1024 + 1, 32)) };
    return { body: Buffer.alloc(4 * 1024 * 1024 + 1, 32) };
  });
  const report = await auditSite({ sitemap: origin + "/map", targets: [origin + "/large"] });
  assert.equal(report.discoveryErrors.length, 1);
  assert.match(report.pages[0].error, /한도/);
});

test("sitemap document budget includes the index itself", async (t) => {
  const paths = [];
  const { origin } = await startHttpFixture(t, (url) => {
    paths.push(url.pathname);
    if (url.pathname === "/index") {
      const maps = Array.from({ length: 14 }, (_, i) => loc("sitemap", url.origin + "/" + i));
      return { body: `<sitemapindex>${maps.join("")}</sitemapindex>` };
    }
    return { body: "<urlset/>" };
  });
  const report = await auditSite({ sitemap: origin + "/index" });
  assert.equal(paths.length, 10);
  assert.equal(report.sitemapsRead, 10);
  assert.equal(report.truncated, true);
  assert.ok(report.warnings.some(w => w.includes("10개 문서")));
});

test("sitemap-derived pages restrict social preview and llms.txt redirects to the site but follow a robots.txt redirect", async (t) => {
  let robotsLocation;
  const { origin, tcp } = await startHttpFixture(t, (url) => {
    if (url.pathname === "/map") return { body: `<urlset>${loc("url", url.origin + "/page")}</urlset>` };
    if (url.pathname === "/page") return { body: `<html><head><meta property="og:image" content="${url.origin}/img"></head></html>` };
    if (url.pathname === "/robots.txt") return { status: 302, headers: { location: robotsLocation } };
    return { status: 302, headers: { location: "https://example.invalid/resource" } };
  });
  if (!tcp) return t.skip("A second origin requires the TCP transport");
  const other = await startHttpFixture(t, () => ({ body: "User-agent: *\nDisallow: /page\n" }));
  robotsLocation = other.origin + "/robots.txt";
  const report = await auditSite({ sitemap: origin + "/map" });
  const skipped = report.pages[0].results.filter(r => r.detail.includes("허용된 출처"));
  assert.deepEqual(skipped.map(r => r.item), ["og:image 응답", "/llms.txt", "/llms-full.txt"]);
  assert.equal(report.pages[0].robots.fetch.state, "read");
});

test("robots sitemap discovery stays on the final origin and checks audited language variants", async (t) => {
  const requested = [];
  const { origin } = await startHttpFixture(t, (url) => {
    requested.push(url.pathname);
    const { origin, pathname } = url;
    if (pathname === "/start") return { status: 302, headers: { location: "/en" } };
    if (pathname === "/robots.txt") return { body: `User-agent: GPTBot
Disallow: /en
User-agent: OAI-SearchBot
Allow: /
Sitemap: ${origin}/map # primary
Sitemap: ${origin}/map
Sitemap: https://example.invalid/map
Sitemap: /relative` };
    if (pathname === "/map") return { body: `<urlset>${loc("url", origin + "/ko")}</urlset>` };
    if (pathname === "/explicit") return { body: "<urlset/>" };
    const links = pathname === "/en" ? [["en", "/en"], ["ko", "/ko"], ["x-default", "/en"]] : [
      ["ko", "/ko"], ["fr", "/en"], ["ja", "/unselected"],
    ];
    return { body: `<html><head>${links.map(([lang, path]) =>
      `<link rel="alternate" hreflang="${lang}" href="${origin + path}">`).join("")}</head></html>` };
  });
  const report = await auditSite({ targets: [origin + "/start"] });
  assert.deepEqual(report.pages.map(page => page.target), [origin + "/start", origin + "/ko"]);
  assert.equal(report.sitemapsRead, 1);
  assert.equal(requested.filter(path => path === "/map").length, 1);
  assert.deepEqual(report.discoveryErrors, []);
  assert.ok(!requested.includes("/relative"));
  assert.ok(!requested.includes("/unselected"));
  const [english, korean] = report.pages;
  assert.equal(english.hreflang.url, origin + "/en");
  assert.ok(english.results.some(r => r.item === "hreflang reciprocity"));
  assert.ok(!english.results.some(r => r.item === "hreflang x-default"));
  assert.ok(korean.results.some(r => r.item === "hreflang x-default"));
  assert.ok(!korean.results.some(r => r.item === "hreflang reciprocity"));
  assert.deepEqual(english.robots.crawlers.find(bot => bot.agent === "GPTBot"), {
    agent: "GPTBot", purpose: "training", decision: "blocked", allowed: false, basis: "rule", via: "own", group: "gptbot",
    rule: { type: "disallow", path: "/en" }, reference: null,
  });
  assert.equal(english.robots.crawlers.find(bot => bot.agent === "OAI-SearchBot").decision, "allowed");
  assert.equal(korean.robots.crawlers.find(bot => bot.agent === "GPTBot").decision, "allowed");
  const explicit = await auditSite({ targets: [origin + "/start"], sitemap: origin + "/explicit" });
  assert.equal(explicit.sitemapsRead, 1);
  assert.equal(explicit.pages.length, 1);
  assert.equal(requested.filter(path => path === "/map").length, 1);
});

test("sitemaps declared on another origin or with an unusable URL are reported with the reason, in audits and crawls", async (t) => {
  const { origin } = await startHttpFixture(t, (url) => {
    if (url.pathname === "/robots.txt") return { body: "Sitemap: https://cdn.example.invalid/map.xml\nSitemap: /relative.xml\n" };
    if (url.pathname === "/sitemap.xml") return { status: 404 };
    return { body: html };
  });
  const check = warnings => {
    assert.ok(warnings.some(w => w.includes("건너뛰었습니다") && w.includes("다른 출처") && w.includes("https://cdn.example.invalid/map.xml")), warnings.join("\n"));
    assert.ok(warnings.some(w => w.includes("건너뛰었습니다") && w.includes("절대 URL") && w.includes("/relative.xml")));
  };
  const report = await auditSite({ targets: [origin + "/"] });
  assert.equal(report.pages.length, 1);
  assert.deepEqual(report.discoveryErrors, []);
  check(report.warnings);
  const { report: crawl } = await crawlSite(origin + "/", 5);
  assert.deepEqual(crawl.sitemap.discoveryErrors, []);
  check(crawl.sitemap.warnings);
  const english = await withLocale("en", () => auditSite({ targets: [origin + "/"] }));
  assert.ok(english.warnings.some(w => w.includes("different origin") && w.includes("https://cdn.example.invalid/map.xml")));
});

test("sitemap indexes name skipped child sitemaps and cap a long list", async (t) => {
  const { origin } = await startHttpFixture(t, (url) => {
    if (url.pathname === "/index") return { body: `<sitemapindex>${Array.from({ length: 12 }, (_, i) => loc("sitemap", `https://cdn.example.invalid/${i}.xml`)).join("")}</sitemapindex>` };
    return { body: html };
  });
  const { warnings } = await auditSite({ sitemap: origin + "/index" });
  const warning = warnings.find(w => w.includes("사이트맵 12개"));
  assert.ok(warning?.includes("https://cdn.example.invalid/9.xml"));
  assert.ok(warning.endsWith("… +2"));
});

test("valid sitemaps over 2 MiB are read, plain and compressed", async (t) => {
  const { origin } = await startHttpFixture(t, (url) => {
    if (url.pathname === "/robots.txt") return { status: 404 };
    if (!url.pathname.startsWith("/map")) return { body: html };
    const body = `<urlset>${`<!--${"x".repeat(1000)}-->`.repeat(3 * 1024)}${loc("url", url.origin + "/page")}</urlset>`;
    return { body: url.pathname === "/map.gz" ? gzipSync(body) : body };
  });
  for (const path of ["/map", "/map.gz"]) {
    const report = await auditSite({ sitemap: origin + path });
    assert.deepEqual(report.discoveryErrors, []);
    assert.deepEqual(report.pages.map(p => p.target), [origin + "/page"]);
  }
});

test("sitemap reading stops after 100 MiB in total and says how many were left", async (t) => {
  const requested = [];
  const large = gzipSync(`<urlset>${" ".repeat(50 * 1024 * 1024 - 17)}</urlset>`);
  const { origin } = await startHttpFixture(t, (url) => {
    requested.push(url.pathname);
    if (url.pathname === "/index") return { body: `<sitemapindex>${["/1", "/2", "/3", "/4"].map(p => loc("sitemap", url.origin + p)).join("")}</sitemapindex>` };
    return { body: large };
  });
  const report = await auditSite({ sitemap: origin + "/index" });
  assert.deepEqual(requested, ["/index", "/1", "/2"]);
  assert.deepEqual(report.discoveryErrors, []);
  assert.equal(report.truncated, true);
  assert.ok(report.warnings.some(w => w.includes("100 MiB") && w.includes("2개")));
  assert.deepEqual(report.unreadSitemaps, ["/3", "/4"].map(path => ({ target: origin + path, reason: "size-limit" })));
});

test("notification counts include sitemap failures past the page limit but not a guessed /sitemap.xml", async (t) => {
  let robots = "";
  const { origin } = await startHttpFixture(t, (url) => {
    if (url.pathname === "/robots.txt") return { body: robots };
    if (url.pathname === "/ok.xml") return { body: `<urlset>${["/1", "/2"].map(p => loc("url", url.origin + p)).join("")}</urlset>` };
    if (url.pathname === "/bad.xml") return { status: 503 };
    return { body: html };
  });
  const failures = site => summarizeReportForNotification({ site }).sitemapErrors;
  const crawled = async () => failures({ pages: [], crawl: (await crawlSite(origin + "/", 1)).report });
  assert.equal(await crawled(), 0);
  for (const order of [["ok", "bad"], ["bad", "ok"]]) {
    robots = order.map(name => `Sitemap: ${origin}/${name}.xml\n`).join("");
    assert.equal(failures(await auditSite({ targets: [origin + "/"], limit: 1 })), 1);
    assert.equal(await crawled(), 1);
  }
});

test("a sitemap read for another target is not reported as skipped, and credentials are masked", async (t) => {
  const first = await startHttpFixture(t, (url) => {
    if (url.pathname === "/robots.txt") return { body: `Sitemap: ${other}/child.xml\nSitemap: https://user:secret@example.invalid/map.xml\n` };
    return { body: html };
  });
  if (!first.tcp) return t.skip("A second origin requires the TCP transport");
  const second = await startHttpFixture(t, (url) => {
    if (url.pathname === "/robots.txt") return { body: `Sitemap: ${url.origin}/index.xml\n` };
    if (url.pathname === "/index.xml") return { body: `<sitemapindex>${loc("sitemap", url.origin + "/child.xml")}</sitemapindex>` };
    if (url.pathname === "/child.xml") return { body: "<urlset/>" };
    return { body: html };
  });
  const other = second.origin;
  const { warnings, sitemapsRead } = await auditSite({ targets: [first.origin + "/", other + "/"] });
  assert.equal(sitemapsRead, 2);
  assert.ok(!warnings.some(w => w.includes("child.xml")), warnings.join("\n"));
  assert.ok(warnings.some(w => w.includes("https://***@example.invalid/map.xml")));
  assert.ok(!warnings.some(w => w.includes("secret")));
});

test("skipped sitemap warnings mask credentials in malformed URLs and keep @ in valid paths", async (t) => {
  const values = ["https://user:se/cret@example.invalid/m.xml", "https:user:secret@example.invalid/m.xml", "https:\\\\user:secret@example.invalid/m.xml",
    "user:secret@example.invalid/m.xml", "https://us er:secret@example.invalid/m.xml", "https://cdn.example.invalid/@team/m.xml"];
  const { origin } = await startHttpFixture(t, (url) => url.pathname === "/robots.txt"
    ? { body: values.map(value => `Sitemap: ${value}\n`).join("") } : { body: html });
  const skipped = (await auditSite({ targets: [origin + "/"] })).warnings.filter(w => w.includes("건너뛰었습니다")).join("\n");
  assert.equal(skipped.match(/\*\*\*@example\.invalid\/m\.xml/g)?.length, 5, skipped);
  assert.doesNotMatch(skipped, /secret|se\/cret|user/);
  assert.ok(skipped.includes("https://cdn.example.invalid/@team/m.xml"));
});

test("a sitemap failure past the page limit keeps its address and reason", async (t) => {
  const { origin } = await startHttpFixture(t, (url) => {
    if (url.pathname === "/index") return { body: `<sitemapindex>${["/ok", "/bad"].map(p => loc("sitemap", url.origin + p)).join("")}</sitemapindex>` };
    if (url.pathname === "/ok") return { body: `<urlset>${["/1", "/2"].map(p => loc("url", url.origin + p)).join("")}</urlset>` };
    if (url.pathname === "/bad") return { status: 503 };
    return { body: html };
  });
  const report = await auditSite({ sitemap: origin + "/index", limit: 1 });
  assert.deepEqual(report.discoveryErrors, []);
  assert.equal(report.sitemapsFailed, 1);
  assert.deepEqual(report.failedSitemaps, [{ target: origin + "/bad", error: "사이트맵 HTTP 503" }]);
});

test("sitemaps cut off by the tool's time limit are unverified, while a silent server is a failure", async (t) => {
  const requested = [];
  const server = http.createServer((req, res) => {
    requested.push(req.url);
    if (req.url === "/fast") res.end("<urlset/>");
    else if (req.url === "/streaming") res.write("<urlset>");
    else if (req.url === "/error-streaming") res.writeHead(503).write("x");
    // 그 밖의 주소에는 응답하지 않는다.
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections?.(); server.close(); });
  const at = path => new URL(path, `http://127.0.0.1:${server.address().port}`);
  const failures = sitemap => summarizeReportForNotification({ site: { pages: [], crawl: { sitemap } } }).sitemapErrors;

  // 전체 시간이 먼저 끝나면 읽던 파일과 요청하지 않은 파일 모두 확인하지 못한 것이다.
  const cut = await discoverCrawlSitemaps([at("/fast"), at("/silent"), at("/never")], { deadline: Date.now() + 400 });
  // 타이머가 몇 ms 먼저 끝나면 /never도 요청할 수 있지만 판정은 같다.
  assert.deepEqual(requested.slice(0, 2), ["/fast", "/silent"]);
  assert.equal(cut.sitemapsRead, 1);
  assert.deepEqual([cut.sitemapsFailed, cut.failedSitemaps, failures(cut)], [0, [], 0]);
  assert.deepEqual(cut.unreadSitemaps, ["/silent", "/never"].map(path => ({ target: at(path).href, reason: "time-limit" })));
  assert.equal(cut.truncated, true);
  assert.ok(cut.warnings.some(w => w.includes("시간 제한") && w.includes(at("/silent").href) && w.includes(at("/never").href)), cut.warnings.join("\n"));
  assert.ok(!cut.warnings.some(w => w.includes("확인 실패")));

  // 파일 하나의 제한 시간 동안 응답이 없으면 실패, 정상 응답을 받는 중이었으면 확인하지 못한 것이다.
  const own = await discoverCrawlSitemaps(["/silent", "/streaming", "/error-streaming", "/fast"].map(at), { timeoutMs: 1000 });
  assert.deepEqual(own.failedSitemaps.map(({ target }) => target), [at("/silent").href, at("/error-streaming").href]);
  assert.deepEqual(own.unreadSitemaps, [{ target: at("/streaming").href, reason: "time-limit" }]);
  assert.equal(own.sitemapsRead, 1);
  assert.equal(failures(own), 2);
});

test("a crawl that uses up its time reports the declared sitemap as unverified", async (t) => {
  const now = Date.now;
  let elapsed = 0;
  t.after(() => { Date.now = now; });
  Date.now = () => now() + elapsed;
  const requested = [];
  const { origin } = await startHttpFixture(t, (url) => {
    requested.push(url.pathname);
    if (url.pathname === "/robots.txt") return { body: `Sitemap: ${url.origin}/map.xml\n` };
    elapsed = 61_000;
    return { body: html };
  });
  const { report } = await crawlSite(origin + "/", 1);
  assert.ok(!requested.includes("/map.xml"));
  assert.deepEqual(report.sitemap.unreadSitemaps, [{ target: origin + "/map.xml", reason: "time-limit" }]);
  assert.equal(report.sitemap.sitemapsFailed, 0);
  assert.equal(report.orphanCheckComplete, false);
});

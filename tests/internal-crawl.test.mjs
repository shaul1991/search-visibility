import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { crawlLimit, crawlSite } from "../skills/seo-orchestrator/scripts/internal-crawl.mjs";
import { startHttpFixture } from "./loopback.mjs";

const scripts = new URL("../skills/seo-orchestrator/scripts/", import.meta.url);
const cli = (name, ...args) => promisify(execFile)(process.execPath, [new URL(name, scripts).pathname, ...args]);
const html = body => ({
  headers: { "content-type": "text/html; charset=utf-8" },
  body: `<!doctype html><html lang="en"><head><title>Crossplane platform guide</title></head><body><h1>Crossplane</h1>${body}</body></html>`,
});
const redirect = location => ({ status: 302, headers: { location } });

async function crossplane(t) {
  const requests = [];
  let deployed = false;
  const { origin, tcp } = await startHttpFixture(t, url => {
    requests.push(url.pathname);
    switch (url.pathname) {
      case "/":
        return html(`<a href="/compositions#intro">Compositions</a>
          <a href="/v1/provider">Provider</a><a href="/missing">Missing</a>
          <a href="/loop">Loop</a><a href="/internal">Internal</a>
          <a href="/guarded">Redirect to a blocked page</a>
          <a href="/external">Cross-origin redirect</a>
          ${deployed ? '<a href="/managed-resources">Managed resources</a>' : ''}
          <script>const example = '<a href="/script-only">Example</a>';</script>`);
      case "/compositions":
        return html('<a href="/missing#details">Old guide</a><a href="/functions">Composition functions</a>');
      case "/functions":
      case "/provider":
      case "/managed-resources":
        return html("");
      case "/missing": return deployed ? redirect("/functions") : { status: 404 };
      case "/v1/provider": return redirect("/v2/provider");
      case "/v2/provider": return redirect("/provider");
      case "/loop": return redirect("/loop");
      case "/guarded": return redirect("/internal");
      case "/external": return redirect("http://127.0.0.1:1/outside");
      case "/robots.txt":
        return { headers: { "content-type": "text/plain" }, body: `User-agent: seo-skills-check\nDisallow: /internal\nSitemap: ${url.origin}/crossplane.xml\n` };
      case "/crossplane.xml":
        return { body: `<sitemapindex><sitemap><loc>${url.origin}/guides.xml</loc></sitemap></sitemapindex>` };
      case "/guides.xml":
        return { body: `<urlset>${["/", "/provider", "/managed-resources", "/internal"].map(path => `<url><loc>${url.origin}${path}</loc></url>`).join("")}</urlset>` };
      default: return { status: 404 };
    }
  });
  return { origin, tcp, requests, deploy: () => { deployed = true; } };
}

test("validates the optional crawl limit", () => {
  assert.equal(crawlLimit(false), undefined);
  assert.equal(crawlLimit(true), 40);
  assert.equal(crawlLimit(true, "100"), 100);
  assert.throws(() => crawlLimit(false, "2"));
  for (const value of ["0", "101", "1e1", "1.5", ""]) assert.throws(() => crawlLimit(true, value));
});

test("Crossplane BFS reports status, referring pages, redirect chains and sitemap orphans", async t => {
  const { origin, requests } = await crossplane(t);
  const { report } = await crawlSite(origin, 40);
  const path = url => new URL(url).pathname;
  assert.deepEqual(report.visited.map(path), ["/", "/compositions", "/v1/provider", "/missing", "/loop", "/guarded", "/external", "/functions"]);
  assert.deepEqual(report.brokenLinks, [{
    url: origin + "/missing", finalUrl: origin + "/missing", status: 404, sources: [origin + "/", origin + "/compositions"],
  }]);
  assert.deepEqual(report.redirectChains[0].chain.map(step => step.status), [302, 302, 200]);
  assert.equal(report.redirectChains[1].issue, "loop");
  assert.deepEqual(report.blocked, [origin + "/internal"]);
  assert.equal(report.sitemap.sitemapsRead, 2);
  assert.deepEqual(report.orphanPages, [origin + "/managed-resources"]);
  assert.equal(report.orphanCheckComplete, true);
  assert.equal(requests.filter(p => p === "/missing").length, 1);
  assert.ok(!requests.includes("/managed-resources") && !requests.includes("/internal") && !requests.includes("/script-only"));
  assert.deepEqual(report.errors, []);
});

test("unavailable entry documents preserve HTTP status without adding crawl evidence", async t => {
  const requests = [];
  const { origin } = await startHttpFixture(t, url => {
    requests.push(url.pathname);
    const page = html('<a href="/from-challenge">Link in the response</a>');
    if (url.pathname === "/forbidden") return { ...page, status: 403 };
    if (url.pathname === "/challenge") return { ...page, headers: { ...page.headers, "cf-mitigated": "challenge" } };
    if (url.pathname === "/empty") return { ...page, body: " \n " };
    return { status: 404 };
  });
  for (const [path, status] of [["/forbidden", 403], ["/challenge", 200], ["/empty", 200]]) {
    const observed = [];
    const { report, seedPage } = await crawlSite(origin + path, 10, { onPage: page => observed.push(page.url) });
    assert.equal(seedPage, undefined);
    assert.equal(report.startStatus, status);
    assert.deepEqual(report.visited, [origin + path]);
    assert.equal(report.topology[0].status, status);
    assert.deepEqual(report.readiness, []);
    assert.deepEqual(observed, []);
    assert.equal(report.orphanCheckComplete, false);
    if (status === 200) assert.match(report.errors[0].error, /HTTP 200/);
  }
  assert.ok(!requests.includes("/from-challenge"));
});

test("short traversal withholds orphan findings", async t => {
  const { origin } = await crossplane(t);
  const { report } = await crawlSite(origin, 1);
  assert.equal(report.truncated, true);
  assert.equal(report.orphanCheckComplete, false);
  assert.deepEqual(report.orphanPages, []);
});

test("robots fetch failure prevents graph and sitemap requests", async t => {
  const requests = [];
  const { origin } = await startHttpFixture(t, url => {
    requests.push(url.pathname);
    return { status: 503 };
  });
  const { report } = await crawlSite(origin, 40);
  assert.deepEqual(requests, ["/robots.txt"]);
  assert.deepEqual(report.visited, []);
  assert.match(report.errors[0].error, /503/);
});

test("Crossplane live CLI writes Korean and English reports before and after deployment", async t => {
  const { origin, tcp, deploy, requests } = await crossplane(t);
  if (!tcp) return t.skip("CLI integration requires a loopback listener.");
  const folder = await mkdtemp(join(tmpdir(), "visibility-crossplane-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const before = join(folder, "before");
  const after = join(folder, "after");
  const config = join(folder, "site.json");
  await writeFile(config, JSON.stringify({ targets: [origin], sitemap: origin + "/crossplane.xml" }));
  const first = await cli("visibility.mjs", "--url", origin, "--crawl", "--lang", "ko", "--out", before, "--fail-on-findings").catch(error => error);
  assert.equal(first.code, 1);
  assert.match(first.stdout, /깨진 링크 1.*고아 페이지 1/);
  const check = await cli("seo-check.mjs", origin, "--crawl", "--json", "--lang", "en").catch(error => error);
  assert.equal(check.code, 1);
  assert.equal(JSON.parse(check.stdout).crawl.brokenLinks[0].status, 404);

  deploy();
  const second = await cli("visibility.mjs", config, "--crawl", "--max-pages", "40", "--lang", "en", "--out", after);
  assert.match(second.stdout, /Broken links 0.*Orphan pages 0/);
  const korean = await readFile(join(before, "index.html"), "utf8");
  const english = await readFile(join(after, "index.html"), "utf8");
  assert.match(korean, /고아 페이지 · .*\/managed-resources/);
  assert.match(english, /Redirect · 302 .*\/v1\/provider → 302 .*\/v2\/provider → 200 .*\/provider/);
  assert.match(english, /Loop/);
  const crawl = JSON.parse(await readFile(join(after, "report.json"), "utf8")).site.crawl;
  assert.equal(crawl.orphanCheckComplete, true);
  assert.ok(crawl.checkHelp["crawl-links"].text);
  assert.ok(crawl.checkHelp["crawl-discovery"].text);
  assert.ok(!requests.includes("/internal"));
});

import assert from "node:assert/strict";
import test from "node:test";
import { detectFramework } from "../skills/seo-orchestrator/scripts/framework-detect.mjs";
import { tokens } from "../skills/seo-orchestrator/scripts/html.mjs";
import { auditSite } from "../skills/seo-orchestrator/scripts/site-audit.mjs";
import { runWebAudit } from "../web/audit.mjs";
import { startHttpFixture } from "./loopback.mjs";

const LIMIT_MS = 1000;
const xml = body => ({ headers: { "Content-Type": "application/xml" }, body });
const page = (body = "") => ({ headers: { "Content-Type": "text/html" }, body: `<html lang="ko"><head><title>제목</title></head><body><h1>제목</h1>본문</body></html>${body}` });

async function timed(run) {
  const start = performance.now();
  const result = await run();
  const elapsed = performance.now() - start;
  assert.ok(elapsed < LIMIT_MS, `${Math.round(elapsed)} ms`);
  return result;
}

async function auditSitemap(t, body) {
  const { origin } = await startHttpFixture(t, url => (url.pathname === "/map.xml" ? xml(body(url.origin)) : page()));
  return { origin, site: await timed(() => auditSite({ sitemap: `${origin}/map.xml` })) };
}

test("a malformed sitemap fails quickly", async t => {
  const space = " ".repeat(8500);
  for (const [name, body] of Object.entries({
    "unclosed tag": `<urlset><url${space}`, "unclosed closing tag": `<urlset></urlset${space}`,
    "line breaks": `<urlset><url${"\t\n".repeat(4000)}`, "next tag": `<urlset><url${space}<loc>`,
  })) {
    const { site } = await auditSitemap(t, () => body);
    assert.deepEqual([site.sitemapsFailed, site.sitemapsRead], [1, 0], name);
    assert.match(site.failedSitemaps[0].error, /사이트맵 XML 구조를 읽을 수 없습니다/, name);
  }
});

test("a sitemap with unusual spacing keeps its URLs and language declarations", async t => {
  const { origin, site } = await auditSitemap(t, base => `<?xml version="1.0"?>\n<urlset  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n\txmlns:xhtml = "http://www.w3.org/1999/xhtml" >
    <url ><loc\n>${base}/a?x=1&amp;y=2</loc ><image:image><image:loc>${base}/i.png</image:loc></image:image><xhtml:link   rel="alternate" hreflang="ko"\n href="${base}/a?x=1&amp;y=2" /><lastmod/></url\t>
    <url><loc><![CDATA[${base}/b]]></loc></url><!-- <url><loc>${base}/c</loc></url> --></urlset >`);
  assert.deepEqual(site.pages.map(({ target }) => target), [`${origin}/a?x=1&y=2`, `${origin}/b`]);
  assert.deepEqual([site.sitemapsRead, site.sitemapsFailed, site.pages[0].hreflang.alternates.length], [1, 0, 1]);
});

test("an invalid sitemap address is masked and reported quickly", async t => {
  const { site } = await auditSitemap(t, () => `<sitemapindex><sitemap><loc>https:${"/".repeat(200_000)}</loc></sitemap><sitemap><loc>https://user:p@ss@[bad/x.xml</loc></sitemap></sitemapindex>`);
  const warning = site.warnings.find(text => text.includes("***@"));
  assert.match(warning, /https:\/\/\*\*\*@\[bad\/x\.xml/);
  assert.doesNotMatch(warning, /user|p@ss/);
});

test("HTML with many unclosed tags is audited quickly", async t => {
  const inputs = ["<!", "<?", "<a", "'<a'", '"<a" ', "<meta property", "<script ", 'type="module" ', "<link ", '<link rel="icon '].map(unit => unit.repeat(400_000 / unit.length));
  // 여러 태그가 이름의 끝을 함께 쓰는 경우와 닫히지 않은 rel 값 하나가 긴 경우
  inputs.push("<a".repeat(100_000) + " ".repeat(200_000), `<a${'"<a'.repeat(100_000)}${"/".repeat(200_000)}`, `<link rel="${"icon ".repeat(80_000)}`);
  for (const input of inputs) {
    const unit = input.slice(0, 20);
    const fetchImpl = async url => new Response(new URL(url).pathname === "/" ? page(input).body : "", {
      status: new URL(url).pathname === "/" ? 200 : 404, headers: { "Content-Type": "text/html" } });
    const report = await timed(() => runWebAudit("https://demo.example/", { fetchImpl }));
    assert.equal(report.pageAccess ?? null, null, unit);
    const { origin } = await startHttpFixture(t, () => page(input));
    const site = await timed(() => auditSite({ targets: [`${origin}/`] }));
    assert.equal(site.pages[0].error, undefined, unit);
  }
});

test("tags are read the same way around quotes, comments and unclosed markup", () => {
  const read = html => [...tokens(html)].map(({ text, name, closing, attrs }) => text ?? [closing ? `/${name}` : name, attrs]);
  assert.deepEqual(read(`<a title="1 > 0" data-x='"'>x</a >`), [["a", { title: "1 > 0", "data-x": '"' }], "x", ["/a", {}]]);
  assert.deepEqual(read(`a <b c<i>d</i><!-- <p> --><br/>`), ["a <b c", ["i", {}], "d", ["/i", {}], ["br", {}]]);
  assert.deepEqual(read(`<a"b c">x`), [["a", { "b": "", c: "" }], "x"]);
  assert.deepEqual(read(`x <! y <i z <!-- <p `), ["x <! y <i z "]);
  assert.deepEqual(read(`<script>if (a<b) "</p>"</script><p>`), [["script", {}], ["p", {}]]);
});

test("the web audit reads icon and manifest links from the same tag only", async () => {
  const details = async (head, rest = "</head><body>본문</body></html>") => {
    const fetchImpl = async url => new Response(new URL(url).pathname === "/" ? `<html><head><title>제목</title>${head}${rest}` : "", {
      status: new URL(url).pathname === "/" ? 200 : 404, headers: { "Content-Type": "text/html" } });
    const { items } = await runWebAudit("https://demo.example/", { fetchImpl });
    return ["favicon", "apple-touch-icon", "Web Manifest"].map(label => { const { level, detail } = items.find(item => item.label === label); return level === "PASS" ? detail : level; });
  };
  assert.deepEqual(await details(`<link rel='shortcut icon' href="/f.ico"><link sizes="180x180" rel="apple-touch-icon"\n href="/t.png"><link rel="manifest" href="/m.json">`), ["/f.ico", "/t.png", "/m.json"]);
  assert.deepEqual(await details(`<link rel="stylesheet" href="/icon.css"><meta name="x" content='rel="manifest"'>`), ["WARN", "INFO", "INFO"]);
  assert.deepEqual((await details('<meta name="x" content="y">본문', '<link rel="manifest apple-touch-icon" href="/m.json"')).slice(1), ["INFO", "INFO"]);
});

test("frameworks are detected from attributes of the same tag only", () => {
  const id = html => detectFramework({ html })?.id ?? null;
  assert.equal(id('<script\n type="application/json" id="__NEXT_DATA__">'), "nextjs");
  assert.equal(id('<script></script><p id="__NEXT_DATA__">'), null);
  assert.equal(id('<script type="module" crossorigin src="/src/main.ts"></script>'), "vite");
  assert.equal(id('<script type="module"></script><img src="/src/main.png">'), null);
});

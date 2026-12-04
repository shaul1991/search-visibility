import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { collectGenerationPages, writeGeneratedAssets } from "../skills/seo-orchestrator/scripts/generate-command.mjs";
import { generateGeoAssets, pageEvidenceFromHtml, pageEvidenceFromMarkdown } from "../skills/seo-orchestrator/scripts/generate-assets.mjs";
import { mountGeoGenerator } from "../skills/seo-orchestrator/scripts/generate-assets-ui.mjs";
import { inspectLlmsMarkdown } from "../skills/seo-orchestrator/scripts/llms-audit.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { decideRobotsPath, parseRobots, readRobots } from "../skills/seo-orchestrator/scripts/robots.mjs";
import { runWebAudit } from "../web/audit.mjs";
import { startHttpFixture } from "./loopback.mjs";

const origin = "https://example.org";
const source = (path, html, options) => pageEvidenceFromHtml(html, origin + path, options);
const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url));

test("llms drafts use same-origin observed text and omit excluded, truncated and hidden pages", () => {
  const pages = [
    source("/", `<html><head><title>Site</title><meta property="og:site_name" content="Docs [Guide]"><meta name="description" content="Useful guide"></head>
      <body><nav>Unrelated navigation</nav><main><p>Observed &amp; public body.</p><div hidden>Hidden content</div>
      <script>HTML script content</script><template>Unrendered template</template><aside>Side panel</aside></main></body></html>`),
    source("/guides/intro", "<title>Introduction</title><main>Start here.</main>"),
    source("/hidden", "<title>Private text</title><p>Restricted data</p>", { robotsHeaders: ["noindex"] }),
    source("/partial", "<title>Partial</title>", { bodyComplete: false }),
    pageEvidenceFromHtml("<title>Different origin</title>", "https://example.net/"),
  ];
  const result = withLocale("en", () => generateGeoAssets({ targets: "llms.txt,llms-full.txt", pages }));
  const [index, full] = result.assets.map(({ content }) => content);
  assert.match(index, /^# Docs &#91;Guide&#93;\n\n> Useful guide/);
  assert.match(index, /## guides\n\n- \[Introduction\]\(<https:\/\/example.org\/guides\/intro>\)/);
  assert.equal(inspectLlmsMarkdown(index, new URL(origin + "/llms.txt"), true).invalidLines.length, 0);
  assert.match(full, /Observed &#38; public body/);
  assert.match(full, /Start here/);
  assert.doesNotMatch(full + index, /Hidden content|Restricted data|Private text|Partial|HTML script|Unrendered|Side panel|Different origin|Unrelated/);
  assert.deepEqual(result.warnings.map(row => row.code), ["page-noindex", "page-truncated", "page-other-origin"]);
});

test("schema drafts contain only observed organization, article, offer and FAQ fields", () => {
  const pages = [
    source("/", '<title>Home</title><meta property="og:site_name" content="Observed Org">'),
    source("/story", `<title>Article &lt;/script&gt;</title><meta property="og:type" content="article">
      <meta property="article:published_time" content="2026-12-04T13:00:00+09:00"><meta property="og:image" content="/article.jpg"><main>Story</main>`),
    source("/sku", `<title>Blue Mug</title><meta property="og:type" content="product">
      <meta property="product:price:amount" content="19.95"><meta property="product:price:currency" content="usd"><main>Blue mug</main>`),
    source("/other", '<title>Incomplete Product</title><meta property="og:type" content="product"><meta property="product:price:amount" content="15">'),
    source("/another", '<title>Existing Article</title><meta property="og:type" content="article"><script type="application/ld+json">{"@type":"NewsArticle"}</script>'),
    source("/faq", "<title>FAQ</title><main><details><summary>How?</summary><p>Follow the instructions.</p></details><details hidden><summary>Secret?</summary>Hidden.</details></main>"),
  ];
  const { assets, warnings } = generateGeoAssets({ targets: "json-ld", pages });
  assert.deepEqual(assets.map(asset => asset.url), [origin + "/", origin + "/story", origin + "/sku", origin + "/faq"]);
  assert.ok(!assets[1].content.includes("</script>"));
  const [site, article, product, faq] = assets.map(asset => JSON.parse(asset.content));
  assert.deepEqual(site["@graph"], [
    { "@type": "Organization", name: "Observed Org", url: origin + "/" },
    { "@type": "WebSite", name: "Observed Org", url: origin + "/" },
  ]);
  assert.equal(article.headline, "Article </script>");
  assert.equal(article.datePublished, "2026-12-04T13:00:00+09:00");
  assert.equal(article.image, origin + "/article.jpg");
  assert.ok(!Object.hasOwn(article, "author"));
  assert.deepEqual(product.offers, { "@type": "Offer", price: "19.95", priceCurrency: "USD", url: origin + "/sku" });
  assert.deepEqual(faq.mainEntity, [
    { "@type": "Question", name: "How?", acceptedAnswer: { "@type": "Answer", text: "Follow the instructions." } },
  ]);
  assert.deepEqual(warnings, [{ code: "product-offer-unobserved", target: "json-ld", url: origin + "/other" }]);
});

test("robots policy preserves narrower exclusions and withholds unread policy evidence", () => {
  const robotsPolicy = { search: "allow", training: "block" };
  const input = {
    targets: "robots-ai", robotsPolicy,
    robotsText: "User-agent: *\nDisallow: /private\nUser-agent: OAI-SearchBot\nDisallow: /*$\nDisallow: /members\n",
  };
  const { assets: [draft, patch] } = generateGeoAssets(input);
  assert.equal(draft.path, "robots-ai.txt");
  assert.equal(patch.path, "robots-ai-patch.txt");
  assert.match(patch.content, /@@ OAI-SearchBot @@\n-User-agent: oai-searchbot\n-Disallow: \/\*\$\n-Disallow: \/members\n\+User-agent: OAI-SearchBot\n\+Allow: \/\n\+Disallow: \/members/u);
  assert.match(patch.content, /@@ Claude-SearchBot @@\n-User-agent: \*\n-Disallow: \/private\n\+User-agent: Claude-SearchBot/u);
  const { groups } = parseRobots(draft.content);
  assert.equal(decideRobotsPath(groups, "OAI-SearchBot", "/").blocked, false);
  assert.equal(decideRobotsPath(groups, "OAI-SearchBot", "/members").blocked, true);
  assert.equal(decideRobotsPath(groups, "Claude-SearchBot", "/private").blocked, true);
  assert.equal(decideRobotsPath(groups, "GPTBot", "/").blocked, true);
  assert.doesNotMatch(draft.content, /^User-agent: (?:Google-Extended|Claude-User)$/m);
  assert.match(draft.content, /^# Google-Extended/m);
  const unread = generateGeoAssets({ targets: "robots-ai", robotsPolicy });
  assert.deepEqual(unread, { assets: [], warnings: [{ code: "robots-policy-unobserved", target: "robots-ai" }] });
  assert.deepEqual(generateGeoAssets({ targets: "robots-ai", robotsPolicy, robots: readRobots({ status: 403 }) }), unread);
  assert.throws(() => generateGeoAssets({ targets: "all,llms.txt" }), /all/);
  assert.throws(() => generateGeoAssets({ targets: "robots-ai", robotsPolicy: { keyword: "allow" } }), /robotsPolicy|크롤러 정책/);
});

test("CLI collection maps a bounded local directory and drafts keep existing files unless forced", async t => {
  const base = await mkdtemp(join(tmpdir(), "sv-generation-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const input = join(base, "site");
  await mkdir(join(input, "guides"), { recursive: true });
  await writeFile(join(input, "index.html"), "<title>Home</title><main>Introduction</main>");
  await writeFile(join(input, "guides", "index.html"), "<title>Guide</title><main>Details</main>");
  await writeFile(join(input, "robots.txt"), "User-agent: *\nDisallow: /downloads\n");
  await symlink(join(input, "guides"), join(input, "alias"));
  const { pages, robots } = await collectGenerationPages(input, { siteUrl: origin + "/docs", maxPages: 2 });
  assert.deepEqual(pages.map(({ url }) => url), [origin + "/docs/", origin + "/docs/guides/"]);
  assert.ok(pages.every(({ headersObserved }) => headersObserved === false));
  const { assets } = generateGeoAssets({ targets: "llms.txt,robots-ai", pages, robots, robotsPolicy: { search: "allow" } });
  const output = join(base, "drafts");
  await mkdir(output);
  await writeFile(join(output, "robots-ai.txt"), "previous\n");
  await assert.rejects(writeGeneratedAssets({ assets }, output), /robots-ai\.txt/);
  assert.deepEqual(await readdir(output), ["robots-ai.txt"]);
  const paths = await writeGeneratedAssets({ assets }, output, { force: true });
  assert.deepEqual(paths, [join(output, "llms.txt"), join(output, "robots-ai.txt"), join(output, "robots-ai-patch.txt")]);
  assert.match(await readFile(paths[1], "utf8"), /Disallow: \/downloads/);
});

test("URL collection reuses the crawler's robots decision and fetches linked HTML only once", async t => {
  const urls = [];
  const { origin } = await startHttpFixture(t, url => {
    urls.push(url.pathname);
    if (url.pathname === "/") return { headers: { "content-type": "text/html" }, body: '<title>Home</title><a href="/story">Story</a><a href="/private">Private</a>' };
    if (url.pathname === "/robots.txt") return { headers: { "content-type": "text/plain" }, body: "User-agent: *\nDisallow: /private\n" };
    if (url.pathname === "/story") return { headers: { "content-type": "text/html", "x-robots-tag": ["noindex"] }, body: "<title>Story</title><main>Story text</main>" };
    return { status: 404 };
  });
  const { pages, robots } = await collectGenerationPages(origin);
  assert.deepEqual(pages.map(({ url, noindex }) => [url, noindex]), [[origin + "/", false], [origin + "/story", true]]);
  assert.equal(robots.fetch.state, "read");
  assert.equal(urls.filter(path => path === "/story").length, 1);
  assert.ok(!urls.includes("/private"));
});

async function generateOverMcp(args) {
  const child = spawn(process.execPath, [cli, "mcp", "--lang", "en"], { stdio: ["pipe", "pipe", "pipe"] });
  const completion = once(child, "close");
  let output = "", errors = "";
  child.stdout.setEncoding("utf8").on("data", chunk => { output += chunk; });
  child.stderr.setEncoding("utf8").on("data", chunk => { errors += chunk; });
  const method = (name, params, id) => ({ jsonrpc: "2.0", method: name, params, id });
  const messages = [
    method("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } }, 1),
    method("notifications/initialized"),
    method("tools/call", { name: "generate_geo_assets", arguments: args }, 2),
  ];
  child.stdin.end(messages.map(message => JSON.stringify(message)).join("\n") + "\n");
  assert.deepEqual(await completion, [0, null], errors);
  const [init, response] = output.trim().split("\n").map(line => JSON.parse(line));
  const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(init.result.serverInfo.version, version);
  assert.equal(response?.result?.isError, undefined, JSON.stringify(response));
  return JSON.parse(response.result.content[0].text);
}

test("CLI and MCP generate identical drafts from the same crawl", { timeout: 15_000 }, async t => {
  const robotsText = "User-agent: *\nDisallow: /private\n";
  const html = '<title>Guide</title><meta property="og:site_name" content="Guide Project"><main>Observed text</main>';
  const { origin, tcp } = await startHttpFixture(t, url => {
    if (url.pathname === "/") return { headers: { "content-type": "text/html" }, body: html };
    if (url.pathname === "/robots.txt") return { headers: { "content-type": "text/plain" }, body: robotsText };
    return { status: 404 };
  });
  if (!tcp) return t.skip("Child processes require the TCP transport");
  const output = await mkdtemp(join(tmpdir(), "sv-generation-parity-"));
  t.after(() => rm(output, { recursive: true, force: true }));
  const targets = ["llms.txt", "llms-full.txt", "json-ld", "robots-ai"];
  const robotsPolicy = { search: "allow", training: "block" };
  const execution = await promisify(execFile)(process.execPath, [cli, origin, "--generate", "all", "--out-dir", output,
    "--robots-policy", "search=allow,training=block", "--lang", "en"], { timeout: 10_000 });
  const { assets, warnings, files } = JSON.parse(execution.stdout);
  assert.deepEqual({ assets, warnings }, await generateOverMcp({ url: origin, targets, robotsPolicy }));
  assert.deepEqual({ assets, warnings }, await generateOverMcp({ pages: [{ url: origin, html, robotsHeaders: [] }], targets, robotsText, robotsPolicy }));
  assert.deepEqual(await Promise.all(files.map(file => readFile(file, "utf8"))), assets.map(({ content }) => content));
  const unobserved = await generateOverMcp({ pages: [{ url: origin, html }], targets: ["llms.txt"] });
  assert.ok(unobserved.warnings.some(warning => warning.code === "page-headers-unobserved"));
});

test("Worker drafts match pure generation and withhold HTML with excluded or partial evidence", async () => {
  const html = '<title>Test guide</title><meta name="description" content="A guide"><main>Public contents</main>';
  const robotsText = "User-agent: *\nDisallow: /private\n";
  const generation = { targets: ["llms.txt", "llms-full.txt", "robots-ai"], robotsPolicy: { search: "allow", training: "block" } };
  const run = (body, headers = {}) => runWebAudit(origin, {
    lang: "en", generation,
    fetchImpl: async input => {
      switch (new URL(input).pathname) {
        case "/": return new Response(body, { headers: { "content-type": "text/html", ...headers } });
        case "/robots.txt": return new Response(robotsText, { headers: { "content-type": "text/plain" } });
        default: return new Response(null, { status: 404 });
      }
    },
  });
  const expected = withLocale("en", () => generateGeoAssets({ ...generation, pages: [source("/", html)], robotsText }));
  assert.deepEqual((await run(html)).generation, expected);
  const excluded = (await run(html, { "x-robots-tag": "GPTBot: nofollow, noindex" })).generation;
  assert.deepEqual(excluded.assets.map(({ path }) => path), ["robots-ai.txt", "robots-ai-patch.txt"]);
  assert.ok(excluded.warnings.some(({ code }) => code === "page-noindex"));
  const partial = (await run(html + "x".repeat(2 * 1024 * 1024))).generation;
  assert.deepEqual(partial.assets.map(({ path }) => path), ["robots-ai.txt", "robots-ai-patch.txt"]);
  assert.ok(partial.warnings.some(({ code }) => code === "page-truncated"));
});

test("browser generation reads HTML and Markdown locally and offers the same draft bytes", async () => {
  class Element {
    children = [];
    listeners = {};
    constructor(tag) { this.tag = tag; }
    append(...children) { this.children.push(...children); }
    addEventListener(type, listener) { this.listeners[type] = listener; }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this[name] = value; }
  }
  function* elements(node) {
    yield node;
    for (const child of node.children) if (child instanceof Element) yield* elements(child);
  }
  const drafts = new Map();
  let id = 0;
  const root = new Element("section");
  root.ownerDocument = {
    defaultView: {
      Blob, URL: {
        createObjectURL(blob) { const url = "blob:fixture-" + ++id; drafts.set(url, blob); return url; },
        revokeObjectURL(url) { drafts.delete(url); },
      },
    },
    createElement: tag => new Element(tag),
  };
  let lang = "en";
  const sourceHtml = '<title>Docs</title><meta property="og:site_name" content="Guide Project"><main>Local guide</main>';
  const { renderLanguage } = mountGeoGenerator(root, { lang: () => lang });
  const input = (tag, type) => [...elements(root)].find(node => node.tag === tag && (type === undefined || type === node.type));
  input("input", "url").value = origin;
  const sourceMd = "---\ntitle: Markdown guide\npermalink: /manual/\n---\n# Manual\n\nUseful evidence.";
  input("input", "file").files = [
    { name: "index.html", size: sourceHtml.length, text: async () => sourceHtml },
    { name: "manual.md", size: sourceMd.length, text: async () => sourceMd },
  ];
  await input("button").listeners.click();
  const result = withLocale("en", () => generateGeoAssets({ pages: [
    source("/", sourceHtml, { headersObserved: false }), pageEvidenceFromMarkdown(sourceMd, origin + "/manual.md"),
  ] }));
  const fromBrowser = [...elements(root)].filter(node => node.tag === "a").map(node => [node.download, drafts.get(node.href).text()]);
  assert.deepEqual(await Promise.all(fromBrowser.map(async ([path, body]) => [path, await body])),
    result.assets.map(({ path, content }) => [path, content]));
  for (const locale of ["ko", "ja", "es", "zh"]) {
    lang = locale;
    renderLanguage();
    assert.notEqual(input("button").textContent, "Generate drafts");
    assert.equal(drafts.size, fromBrowser.length);
  }
});

test("question headings emit only visible, observed FAQ answers and do not duplicate declarations", () => {
  const observed = source("/install", `<title>Install docs</title><main>
    <h2>How do I <em>install</em>?</h2><p>Run the package installer.</p>
    <h3>Can I run it offline？</h3><p>Use a saved report.</p>
    <h2>No evidence?</h2><p hidden>Do not include this.</p>
    <h2 hidden>Hidden question?</h2>
    <h2>Next chapter</h2><p>Unrelated paragraph.</p>
  </main>`);
  const schema = JSON.parse(generateGeoAssets({ targets: "json-ld", pages: [observed] }).assets[0].content);
  assert.deepEqual(schema.mainEntity.map(row => [row.name, row.acceptedAnswer.text]), [
    ["How do I install?", "Run the package installer."],
    ["Can I run it offline？", "Use a saved report."],
  ]);
  const existing = source("/", '<meta property="og:site_name" content="Docs"><script type="application/ld+json">{"@type":"WebSite"}</script>');
  const [draft] = generateGeoAssets({ targets: "json-ld", pages: [existing] }).assets;
  assert.equal(JSON.parse(draft.content)["@type"], "Organization");
});

test("local Markdown honors publication paths, flat metadata and exclusions without copying code blocks", async t => {
  const input = await mkdtemp(join(tmpdir(), "sv-generation-markdown-"));
  t.after(() => rm(input, { recursive: true, force: true }));
  const markdown = [
    "---", "title: 'Install docs'", "description: Installation guide", "site_name: Example", "permalink: /manual/",
    "type: article", "date: 2026-12-04", "---", "# Ignored heading title", "", "## How do I install?", "",
    "Follow the [guide](https://example.org/guide/).", "", "```sh", "<!-- Internal key", "```", "",
    "<div hidden>", "<div>Nested internal text</div>", "Hidden after nested close", "</div>", "",
    "Plain text after the hidden block.",
  ].join("\n");
  await writeFile(join(input, "manual.markdown"), markdown);
  await writeFile(join(input, "index.md"), "# Home\n\nPublished introduction.");
  await writeFile(join(input, "private.md"), "---\ndraft: false\nnoindex: true\n---\n# Internal only.");
  await writeFile(join(input, "external.md"), "---\npermalink: https://unexpected.example/\n---\n# Safe same-origin fallback");
  const { pages } = await collectGenerationPages(input, { siteUrl: origin });
  assert.deepEqual(pages.map(({ url }) => url), [origin + "/", origin + "/external.md", origin + "/manual/", origin + "/private.md"]);
  const { assets, warnings } = withLocale("en", () => generateGeoAssets({ targets: "llms.txt,llms-full.txt,json-ld", pages }));
  const [index, full, draft] = assets;
  assert.match(index.content, /\[Install docs\]\(<https:\/\/example\.org\/manual\/>\): Installation guide/u);
  assert.match(full.content, /Plain text after the hidden block/u);
  assert.doesNotMatch(full.content, /Internal key|Internal only|Nested internal text|Hidden after nested close|unexpected\.example/u);
  const [article, faq] = JSON.parse(draft.content)["@graph"];
  assert.equal(article.datePublished, "2026-12-04");
  assert.equal(faq.mainEntity[0].acceptedAnswer.text, "Follow the guide.");
  assert.ok(warnings.some(warning => warning.code === "page-noindex" && warning.url.endsWith("/private.md")));
});

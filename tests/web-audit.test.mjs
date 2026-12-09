import assert from "node:assert/strict";
import test from "node:test";
import { runWebAudit, validatePublicUrl } from "../web/audit.mjs";
import worker from "../web/worker.mjs";

test("validatePublicUrl blocks private, local, metadata, and non-http targets", () => {
  const blocked = [
    "http://localhost/",
    "http://127.0.0.1:8080/",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.1/",
    "http://192.168.1.1/",
    "http://172.16.0.1/",
    "http://[::1]/",
    "http://user:pass@example.com/",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "internal",
  ];
  for (const target of blocked) {
    assert.throws(() => validatePublicUrl(target), `expected ${target} to be blocked`);
  }
  assert.equal(validatePublicUrl("example.com").href, "https://example.com/");
});

test("runWebAudit scores HTML, robots.txt AI crawlers, llms.txt, social tags, and JSON-LD", async () => {
  const responses = new Map([
    [
      "https://demo.example/",
      new Response(
        `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="google-site-verification" content="abc123"><title>Demo Cloud — Search Visibility Guide</title><meta name="description" content="Production SEO and AI visibility guide."><link rel="canonical" href="https://demo.example/"><link rel="icon" href="/favicon.ico"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta property="og:title" content="Demo Cloud"><meta property="og:description" content="SEO & GEO guide"><meta property="og:image" content="https://demo.example/og.png"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Demo Cloud"><meta name="twitter:image" content="https://demo.example/og.png"><script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Demo Cloud"}</script></head><body><h1>Demo Cloud</h1></body></html>`,
        { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
      ),
    ],
    [
      "https://demo.example/robots.txt",
      new Response(
        `User-agent: *\nAllow: /\nUser-agent: GPTBot\nDisallow: /\nSitemap: https://demo.example/sitemap.xml\n`,
        { status: 200, headers: { "Content-Type": "text/plain" } }
      ),
    ],
    [
      "https://demo.example/llms.txt",
      new Response(
        `# Demo Cloud\n> Docs\n- [Home](https://demo.example/)\n`,
        { status: 200, headers: { "Content-Type": "text/markdown" } }
      ),
    ],
    [
      "https://demo.example/llms-full.txt",
      new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain" } }),
    ],
  ]);

  const fetchImpl = async (url) => responses.get(url) || new Response("Not found", { status: 404 });
  const report = await runWebAudit("https://demo.example/", { lang: "ko", fetchImpl });

  assert.equal(report.status, 200);
  assert.equal(report.counts.FAIL, 0);
  assert.ok(report.score >= 90, `expected high score, got ${report.score}`);
  const oai = report.crawlerMatrix.find((b) => b.agent === "OAI-SearchBot");
  const gpt = report.crawlerMatrix.find((b) => b.agent === "GPTBot");
  const tg = report.crawlerMatrix.find((b) => b.agent === "TelegramBot");
  const discord = report.crawlerMatrix.find((b) => b.agent === "Discordbot");
  const meta = report.crawlerMatrix.find((b) => b.agent === "facebookexternalhit");
  assert.equal(oai.allowed, true);
  assert.equal(gpt.allowed, false);
  assert.equal(tg.allowed, true);
  assert.equal(discord.allowed, true);
  assert.equal(meta.allowed, true);
  assert.equal(report.llms[0].present, true);
  assert.equal(report.llms[1].present, false);
  const platformItems = report.items.filter((i) => i.category === "platform");
  assert.equal(platformItems.find((i) => i.label === "viewport")?.level, "PASS");
  assert.equal(platformItems.find((i) => i.label === "apple-touch-icon")?.level, "PASS");
  assert.match(platformItems.find((i) => i.detail.includes("Google"))?.detail || "", /Google/);

  // Verify regional search & messenger crawlers are evaluated in the matrix
  for (const agent of ["Baiduspider", "360Spider", "YisouSpider", "YandexBot", "Qwantbot", "Linespider", "HatenaBookmark", "WhatsApp", "Bluesky Cardyb"]) {
    const bot = report.crawlerMatrix.find((b) => b.agent === agent);
    assert.ok(bot, `missing regional crawler in matrix: ${agent}`);
    assert.equal(bot.allowed, true);
  }
});

test("regional crawlers and Baidu/Yandex verification tags match across web and extension", async () => {
  const html = `<!doctype html><html><head>
    <meta name="baidu-site-verification" content="code-baidu">
    <meta name="yandex-verification" content="code-yandex">
    <title>Regional Test</title>
  </head><body><p>Hello</p></body></html>`;
  const robots = [
    "User-agent: Baiduspider", "Disallow: /",
    "User-agent: Linespider", "Disallow: /",
    "User-agent: Bluesky Cardyb", "Disallow: /",
    "User-agent: *", "Allow: /",
  ].join("\n");
  const { evaluatePageSnapshot } = await import("../extension/evaluator.mjs");
  const ext = evaluatePageSnapshot({
    url: "https://example.org/",
    meta: { "baidu-site-verification": "code-baidu", "yandex-verification": "code-yandex" },
    title: "Regional Test",
    robots: { status: 200, body: robots, contentType: "text/plain" },
  }, "en");
  const verItem = ext.items.find((i) => i.label === "Site Verification Meta");
  assert.match(verItem?.detail || "", /Baidu/);
  assert.match(verItem?.detail || "", /Yandex/);
  assert.equal(ext.crawlerMatrix.find((b) => b.agent === "Baiduspider")?.allowed, false);
  assert.equal(ext.crawlerMatrix.find((b) => b.agent === "Linespider")?.allowed, false);
  assert.equal(ext.crawlerMatrix.find((b) => b.agent === "Bluesky Cardyb")?.allowed, false);
  assert.equal(ext.crawlerMatrix.find((b) => b.agent === "WhatsApp")?.allowed, true);
  assert.equal(ext.crawlerMatrix.find((b) => b.agent === "YandexBot")?.allowed, true);
});

test("worker serves UI, robots.txt, llms.txt, and rejects SSRF on /api/audit", async () => {
  const home = await worker.fetch(new Request("https://visibility.shaul.kr/"), {}, {});
  assert.equal(home.status, 200);
  const homeHtml = await home.text();
  assert.match(homeHtml, /Search Visibility/);
  assert.match(homeHtml, /buildAiPrompt/);
  assert.match(homeHtml, /copy-prompt-btn/);
  assert.match(homeHtml, /data-bot-toggle/);
  assert.match(homeHtml, /getBotChanges/);
  assert.match(homeHtml, /class="site-footer"/);
  const pkg = JSON.parse((await import("node:fs")).readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(homeHtml.includes(`v${pkg.version}`), `missing version badge v${pkg.version} in web UI`);
  for (const url of [
    "https://github.com/shaul1991/search-visibility",
    "https://github.com/shaul1991/search-visibility/discussions",
    "https://discord.gg/kqWReH2dcR",
    "https://www.npmjs.com/package/search-visibility",
    "https://glama.ai/mcp/servers/shaul1991/search-visibility",
    "https://x.com/shaul1991",
    "https://www.threads.com/@shaul1991",
    "https://www.linkedin.com/in/jihoon-kim-2a31b5449/",
    "https://dev.to/shaul1991",
    "https://www.reddit.com/user/shaul_1991/",
    "https://news.hada.io/user/shaul1991",
    "https://disquiet.io/profiles/OgtQJ1",
  ]) {
    assert.ok(homeHtml.includes(url), `missing footer channel URL: ${url}`);
  }
  assert.match(homeHtml, /공식 채널 · 커뮤니티/);
  assert.match(homeHtml, /公式チャンネル・コミュニティ/);
  assert.match(homeHtml, /Canales oficiales y comunidad/);
  assert.match(homeHtml, /官方频道与社区/);

  const llms = await worker.fetch(new Request("https://visibility.shaul.kr/llms.txt"), {}, {});
  assert.equal(llms.status, 200);
  assert.match(await llms.text(), /# Search Visibility Checklist/);

  const ssrf = await worker.fetch(new Request("https://visibility.shaul.kr/api/audit?url=http://127.0.0.1/"), {}, {});
  assert.equal(ssrf.status, 400);
});

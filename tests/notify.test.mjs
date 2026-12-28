import assert from "node:assert/strict";
import test from "node:test";
import { crawlSite } from "../skills/seo-orchestrator/scripts/internal-crawl.mjs";
import { auditSite } from "../skills/seo-orchestrator/scripts/site-audit.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { startHttpFixture } from "./loopback.mjs";
import {
  buildDiscordPayload,
  buildSlackPayload,
  buildTelegramPayload,
  sendNotifications,
  shouldSendNotification,
  summarizeReportForNotification,
} from "../skills/seo-orchestrator/scripts/notify.mjs";
import { compareForNotification } from "../skills/seo-orchestrator/scripts/notify-changes.mjs";

const sampleReport = {
  brand: "Acme Cloud",
  generatedAt: "2026-11-30T08:00:00.000Z",
  site: {
    pages: [
      {
        target: "https://acme.example/",
        results: [
          { level: "FAIL", detail: "Missing title" },
          { level: "WARN", detail: "Missing og:image" },
          { level: "INFO", detail: "HTTP 200" },
        ],
      },
    ],
    crawl: { brokenLinks: [{ url: "https://acme.example/broken" }], orphanPages: [] },
  },
  ai: { total: 10, mentionRate: 0.7, citationRate: 0.5 },
};

test("summarizeReportForNotification and shouldSendNotification evaluate thresholds accurately", () => {
  const summary = summarizeReportForNotification(sampleReport);
  assert.equal(summary.target, "Acme Cloud");
  assert.equal(summary.fail, 1);
  assert.equal(summary.warn, 1);
  assert.equal(summary.brokenLinks, 1);
  assert.equal(shouldSendNotification(summary, "fail"), true);
  assert.equal(shouldSendNotification({ ...summary, fail: 0, brokenLinks: 0 }, "fail"), false);
  assert.equal(shouldSendNotification({ ...summary, fail: 0, brokenLinks: 0 }, "warn"), true);
  assert.equal(shouldSendNotification({ ...summary, fail: 0, warn: 0, brokenLinks: 0 }, "warn"), false);
});

test("sitemap read failures count as FAIL in audits and crawls", () => {
  const discoveryErrors = [{ target: "https://acme.example/sitemap.xml", error: "HTTP 503" }];
  for (const site of [{ pages: [], discoveryErrors }, { pages: [], discoveryErrors: [], crawl: { sitemap: { discoveryErrors } } }]) {
    const summary = summarizeReportForNotification({ site });
    assert.equal(summary.fail, 1);
    assert.equal(summary.sitemapErrors, 1);
    assert.equal(shouldSendNotification(summary, "fail"), true);
    assert.match(buildSlackPayload(summary, "ko").text, /FAIL 1[\s\S]*사이트맵 읽기 실패 1건/);
    assert.match(buildSlackPayload(summary, "en").text, /could not be read: 1/);
  }
});

test("build payloads for Discord, Slack, and Telegram", () => {
  const summary = summarizeReportForNotification(sampleReport);
  const discord = buildDiscordPayload(summary, "en");
  assert.equal(discord.embeds[0].color, 0xdc2626);
  assert.match(discord.embeds[0].description, /FAIL 1/);

  const slack = buildSlackPayload(summary, "ko");
  assert.match(slack.text, /Acme Cloud/);
  assert.equal(slack.blocks.length, 2);

  const tg = buildTelegramPayload(summary, "en", "12345");
  assert.equal(tg.chat_id, "12345");
  assert.match(tg.text, /AI observations: 10/);
});

test("sendNotifications posts to Discord, Slack, and Telegram webhooks", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response("ok", { status: 200 });
  };

  const res = await sendNotifications(
    sampleReport,
    {
      locale: "en",
      discord: "https://discord.com/api/webhooks/123/abc",
      slack: "https://hooks.slack.com/services/T00/B00/XXX",
      telegram: "123456:ABCDEF:-100999",
      notifyOn: "fail",
    },
    fetchImpl
  );

  assert.equal(res.skipped, false);
  assert.equal(res.results.length, 3);
  assert.ok(res.results.every((r) => r.ok && r.status === 200));
  assert.equal(calls.length, 3);
  assert.equal(calls[2].url, "https://api.telegram.org/bot123456%3AABCDEF/sendMessage");
  assert.equal(calls[2].body.chat_id, "-100999");
});

const at = path => `https://acme.example${path}`;
const finding = (level, item, detail, extra = {}) => ({ level, item, detail, skill: "google-search", checkId: item, ...extra });
const readPage = (path, results = [], extra = {}) => ({
  target: at(path), finalUrl: at(path), status: 200, results, robots: { fetch: { state: "read" } }, ...extra,
});
const reportOf = (pages, site = {}, extra = {}) => ({
  schemaVersion: 1, locale: "ko", brand: "Acme", generatedAt: "2026-12-21T00:00:00.000Z",
  site: { ruleset: 4, truncated: false, sitemapsRead: 0, sitemapsFailed: 0, discoveryErrors: [], pages, ...site }, ai: {}, ...extra,
});
const names = list => list.map(({ label, target }) => `${label} ${target.replace("https://acme.example", "")}`).sort();
const compared = (before, after) => {
  const { added, resolved, unverified } = compareForNotification(before, after);
  return { added: names(added), resolved: names(resolved), unverified: names(unverified) };
};

async function received(report, options) {
  const bodies = [];
  await sendNotifications(report, { slack: "http://127.0.0.1/slack", discord: "http://127.0.0.1/discord", telegram: "1:a:2", ...options },
    async (_, init) => { bodies.push(JSON.parse(init.body)); return new Response("ok"); });
  const [discord, slack, telegram] = bodies;
  return { discord: discord.embeds[0].description, slack: slack.blocks[1].text.text, telegram: telegram.text };
}

test("notifications without a baseline keep the previous wording", async () => {
  const one = reportOf([readPage("/", [finding("FAIL", "<title>", "없음")])]);
  const { slack, discord } = await received(one, {});
  assert.equal(slack, "페이지 1개 · FAIL 1 · WARN 0 · INFO 0");
  assert.equal(discord, slack);
});

test("a baseline names new and resolved issues with their pages", async () => {
  const before = reportOf([readPage("/", [finding("FAIL", "<title>", "없음")]), readPage("/a", [finding("WARN", "canonical", "없음")])]);
  const after = reportOf([readPage("/", [finding("FAIL", "robots meta", "robots: noindex")]), readPage("/a", [finding("WARN", "canonical", "없음")])]);
  const { slack, discord, telegram } = await received(after, { baseline: before });
  assert.equal(slack, [
    "페이지 2개 · FAIL 1 · WARN 1 · INFO 0",
    "지난 결과 (2026-12-21) 대비 새로 생긴 문제 1건 · 해결된 문제 1건",
    "• 새로 생김: FAIL robots meta (robots: noindex) — https://acme.example/",
    "• 해결됨: FAIL &lt;title&gt; (없음) — https://acme.example/",
  ].join("\n"));
  assert.match(discord, /해결됨: FAIL \\<title\\> \(없음\)/);
  assert.match(telegram, /해결됨: FAIL <title> \(없음\)/);
  assert.match((await received(after, { baseline: { ...before, locale: "en" }, locale: "en" })).slack, /report languages differ/);
});

test("issues on a page that failed to load are never resolved", async () => {
  const issue = finding("FAIL", "<title>", "없음");
  const before = reportOf([readPage("/", []), readPage("/a", [issue])]);
  const http500 = readPage("/a", [finding("FAIL", "HTTP 상태", "500")], { status: 500, pageAccess: { reason: "page-http-error", httpStatus: 500 } });
  assert.deepEqual(compared(before, reportOf([readPage("/"), http500])), { added: ["HTTP 상태 /a"], resolved: [], unverified: ["<title> /a"] });
  assert.deepEqual(compared(before, reportOf([readPage("/"), { target: at("/a"), results: [], error: "timeout" }])), { added: ["페이지 읽기 실패 /a"], resolved: [], unverified: ["<title> /a"] });
  assert.deepEqual(compared(before, reportOf([readPage("/")])), { added: [], resolved: [], unverified: ["<title> /a"] });
  // Recovery resolves the HTTP error, but the content issues may have been there all along.
  assert.deepEqual(compared(reportOf([readPage("/"), http500]), before), { added: [], resolved: ["HTTP 상태 /a"], unverified: ["<title> /a"] });
  const { slack } = await received(reportOf([readPage("/"), http500]), { baseline: before });
  assert.match(slack, /해결된 문제 0건/);
  assert.match(slack, /읽지 못한 페이지 1개 — https:\/\/acme\.example\/a\n비교하지 못한 문제 1건/);
});

test("issues that depend on an unread file or counterpart page are not resolved", () => {
  const blocked = finding("FAIL", "robots.txt Googlebot", "/ — 차단");
  const llms = [{ path: "/llms.txt", url: at("/llms.txt"), status: 200 }];
  const heading = finding("WARN", "/llms.txt", "제목 없음");
  const before = reportOf([readPage("/", [blocked, heading], { llms }), readPage("/a", [finding("WARN", "hreflang reciprocity", `${at("/b")}에 반환 선언 없음`)]), readPage("/b")]);

  const unread = reportOf([
    readPage("/", [finding("FAIL", "robots.txt", "HTTP 503"), finding("WARN", "/llms.txt", "HTTP 503")], { robots: { fetch: { state: "server-error" } }, llms: [{ ...llms[0], status: 503 }] }),
    readPage("/a"), { target: at("/b"), results: [], error: "timeout" },
  ]);
  assert.deepEqual(compared(before, unread), { added: ["/llms.txt /llms.txt", "robots.txt /", "페이지 읽기 실패 /b"], resolved: [],
    unverified: ["/llms.txt /llms.txt", "hreflang reciprocity /a", "robots.txt Googlebot /"] });

  // llms.txt findings move to another page when the first page is not read.
  const moved = reportOf([{ target: at("/"), results: [], error: "timeout" }, readPage("/a", [heading], { llms }), readPage("/b")]);
  assert.deepEqual(compared(before, moved), { added: ["페이지 읽기 실패 /"], resolved: ["hreflang reciprocity /a"], unverified: ["robots.txt Googlebot /"] });
});

test("audits with other rules, languages, intents or incomplete scope do not report false changes", async () => {
  const issue = [finding("WARN", "viewport", "없음")];
  const before = reportOf([readPage("/")]);
  const other = reportOf([readPage("/", issue)], { ruleset: 5 });
  assert.deepEqual(compared(before, other), { added: [], resolved: [], unverified: [] });
  assert.deepEqual(compared(other, before), { added: [], resolved: [], unverified: [] });
  assert.match((await received(other, { baseline: before })).slack, /\n지난 결과 \(2026-12-21\)와 문제를 비교하지 못함: 점검 규칙 버전이 다름$/);
  assert.equal(compareForNotification({ ...before, locale: "en" }, before).notCompared, "locale-differs");

  const intent = value => ({ indexing: { intent: value } });
  assert.deepEqual(compared(reportOf([readPage("/", [], intent("exclude"))]), reportOf([readPage("/", issue, intent("index"))])).added, []);

  const added = reportOf([readPage("/"), readPage("/new", issue)]);
  assert.deepEqual(compared(before, added), { added: [], resolved: [], unverified: ["viewport /new"] });
  assert.match((await received(added, { baseline: before })).slack, /지난 결과에 없던 페이지 1개 — https:\/\/acme\.example\/new\n비교하지 못한 문제 1건/);
});

test("sitemap failures and broken links are named without counting them twice", () => {
  const down = [{ target: at("/map.xml"), error: "HTTP 503" }];
  const ok = reportOf([readPage("/")], { sitemapsRead: 1 });
  const failed = reportOf([readPage("/")], { sitemapsFailed: 1, discoveryErrors: down });
  assert.deepEqual(compared(ok, failed).added, ["사이트맵 읽기 실패 /map.xml"]);
  assert.deepEqual(compared(failed, ok).resolved, ["사이트맵 읽기 실패 /map.xml"]);
  // robots.txt was not read, so the sitemap was not requested.
  assert.deepEqual(compared(failed, reportOf([readPage("/")])).unverified, ["사이트맵 읽기 실패 /map.xml"]);
  assert.equal(summarizeReportForNotification(failed).fail, 1);

  const crawl = (statuses, brokenLinks = [], extra = {}) => reportOf([readPage("/")], { crawl: {
    maxPages: 10, truncated: false, errors: [], brokenLinks, topology: Object.entries(statuses).map(([path, status]) => ({ url: at(path), finalUrl: at(path), status })),
    readiness: Object.keys(statuses).filter(path => statuses[path] === 200).map(path => ({ url: at(path) })), ...extra } });
  const broken = crawl({ "/": 200, "/x": 404 }, [{ url: at("/x"), status: 404, sources: [at("/")] }]);
  assert.deepEqual(compared(crawl({ "/": 200, "/x": 200 }), broken).added, ["깨진 내부 링크 /x"]);
  assert.deepEqual(compared(broken, crawl({ "/": 200, "/x": 200 })).resolved, ["깨진 내부 링크 /x"]);
  assert.deepEqual(compared(broken, crawl({ "/": 200 })).resolved, ["깨진 내부 링크 /x"]);
  assert.deepEqual(compared(broken, crawl({ "/": 500 })), { added: [], resolved: [], unverified: ["깨진 내부 링크 /x"] });
  assert.deepEqual(compared(broken, reportOf([readPage("/")])).unverified, ["깨진 내부 링크 /x"]);
});

test("issue lists are grouped, capped and escaped", async () => {
  const long = "가".repeat(400);
  const pages = Array.from({ length: 25 }, (_, n) => readPage(`/${n}`, [
    finding("WARN", "viewport", "없음"),
    ...Array.from({ length: 6 }, (_, k) => finding("FAIL", `규칙 ${k}`, `${long}${n}`)),
    finding("FAIL", "<title>", `<!channel> [x](https://evil.example) & ${n}`),
  ]));
  const clean = pages.map(page => ({ ...page, results: [] }));
  for (const [before, after] of [[clean, pages], [pages, clean]]) {
    const { slack, discord, telegram } = await received(reportOf(after), { baseline: reportOf(before) });
    for (const text of [slack, discord, telegram]) {
      assert.ok(text.length < 3000, String(text.length));
      assert.equal(text.match(/^• .* — https/gm).length <= 5, true);
      assert.match(text, /그 밖의 \d+건/);
    }
    assert.ok(!slack.includes("<!channel>"));
  }
  const query = n => `/${n}?${"&".repeat(170)}`;
  const issues = (from, count) => Array.from({ length: count }, (_, k) => finding("FAIL", `규칙 ${from + k}`, "&".repeat(80)));
  const worst = await received(reportOf([readPage(query(1), issues(9, 9)), readPage(query(2)), { target: at(query(3)), results: [], error: "timeout" }]),
    { baseline: reportOf([readPage(query(1), issues(0, 9))]) });
  assert.ok(worst.slack.length < 3000, String(worst.slack.length));
  const injected = finding("FAIL", "<title>", "<!channel> [x](https://evil.example)");
  const { slack, discord } = await received(reportOf([readPage("/", [injected]), readPage("/b", [injected])]), { baseline: reportOf([readPage("/"), readPage("/b")]) });
  assert.match(slack, /&lt;!channel&gt;.* — https:\/\/acme\.example\/ 외 1곳$/m);
  assert.match(discord, /\\\[x\\\]\\\(/);
});

// 실제 점검 결과로 비교한다. routes(state)는 경로별 응답이고, state를 바꾸어 두 번 점검한다.
async function auditTwice(t, routes, options = {}, locale = "ko") {
  let state = "before";
  const { origin } = await startHttpFixture(t, url => {
    const route = routes(state, url.origin)[url.pathname] ?? { status: 404 };
    return typeof route === "string" ? { headers: { "Content-Type": "text/html" }, body: route } : route;
  });
  const audit = async () => {
    const { crawl, targets = ["/"], ...rest } = typeof options === "function" ? options(state, origin) : options;
    const scope = crawl && await crawlSite(origin + "/", crawl);
    // 시작 페이지를 읽었을 때만 페이지 결과가 있다.
    const site = scope ? { ruleset: 4, pages: scope.seedPage ? [readPage("/", [], { target: origin + "/" })] : [], discoveryErrors: [], truncated: false, crawl: scope.report }
      : await auditSite({ targets: targets.map(path => origin + path), ...rest });
    return { schemaVersion: 1, locale, generatedAt: "2026-12-21T00:00:00.000Z", site, ai: {} };
  };
  return withLocale(locale, async () => {
    const before = await audit();
    state = "after";
    const after = await audit();
    const changes = compareForNotification(before, after);
    const short = list => list.map(({ label, target }) => `${label} ${target.replace(origin, "")}`);
    return { before, after, changes, added: short(changes.added), resolved: short(changes.resolved), unverified: short(changes.unverified) };
  });
}
const doc = (body = "본문", head = "") => `<html lang="ko"><head><title>제목</title>${head}</head><body><h1>제목</h1>${body}</body></html>`;
const robotsFile = body => ({ headers: { "Content-Type": "text/plain" }, body });

test("a broken link is resolved only when the link was checked again", async t => {
  const link = '<a href="/x">x</a>';
  const cases = {
    fixed: [{ "/": doc(link), "/x": doc() }, 10, 1],
    removed: [{ "/": doc() }, 10, 1],
    "page limit": [{ "/": doc(`<a href="/1">1</a><a href="/2">2</a>${link}`), "/1": doc(), "/2": doc() }, 3, 0],
    "blocked by robots.txt": [{ "/": doc(link), "/robots.txt": robotsFile("User-agent: *\nDisallow: /x\n") }, 10, 0],
    "empty source": [{ "/": doc('<a href="/s">s</a>'), "/s": " " }, 10, 0, { "/": doc('<a href="/s">s</a>'), "/s": doc(link) }],
  };
  for (const [name, [after, crawl, resolved, before = { "/": doc(link) }]] of Object.entries(cases)) {
    const result = await auditTwice(t, state => (state === "before" ? before : after), { crawl });
    assert.equal(result.before.site.crawl.brokenLinks.length, 1, name);
    assert.deepEqual([result.resolved.length, result.unverified.length], [resolved, 1 - resolved], name);
  }
});

test("hreflang issues are not compared when a sitemap or counterpart page was not read", async t => {
  const alternate = (origin, path) => `<link rel="alternate" hreflang="${path === "/" ? "ko" : "en"}" href="${origin}${path}">`;
  const pair = origin => ({ "/": doc("본문", alternate(origin, "/") + alternate(origin, "/b")), "/b": doc() });
  const hreflang = list => list.filter(name => name.startsWith("hreflang"));

  const narrower = await auditTwice(t, (state, origin) => pair(origin), state => ({ targets: state === "before" ? ["/", "/b"] : ["/"] }));
  assert.ok(hreflang(narrower.unverified).length > 0);
  assert.deepEqual([...hreflang(narrower.resolved), ...hreflang(narrower.added)], []);
  const wider = await auditTwice(t, (state, origin) => pair(origin), state => ({ targets: state === "before" ? ["/"] : ["/", "/b"] }));
  assert.deepEqual(hreflang(wider.added), []);

  const sitemap = await auditTwice(t, (state, origin) => ({
    "/": doc(), "/robots.txt": robotsFile(`Sitemap: ${origin}/map.xml\n`),
    "/map.xml": state === "after" ? { status: 503 } : { body: `<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${origin}/</loc><xhtml:link rel="alternate" hreflang="en_US" href="${origin}/"/></url></urlset>` },
  }));
  assert.ok(hreflang(sitemap.unverified).length > 0);
  assert.deepEqual([sitemap.added, sitemap.resolved], [["사이트맵 읽기 실패 /map.xml"], []]);

  // robots.txt gains a Sitemap line, or loses it, while the sitemap itself is unchanged.
  for (const listed of ["before", "after"]) {
    const result = await auditTwice(t, (state, origin) => ({
      "/": doc(), "/robots.txt": robotsFile(state === listed ? `Sitemap: ${origin}/map.xml\n` : "User-agent: *\nAllow: /\n"),
      "/map.xml": { body: `<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${origin}/</loc><xhtml:link rel="alternate" hreflang="en_US" href="${origin}/"/></url></urlset>` },
    }));
    assert.deepEqual([...hreflang(result.added), ...hreflang(result.resolved)], []);
    assert.ok(hreflang(result.unverified).length > 0);
  }

  // The self reference is declared only in the sitemap, so its failure must not look like a new HTML issue.
  const self = await auditTwice(t, (state, origin) => ({
    "/": doc("본문", alternate(origin, "/b")), "/robots.txt": robotsFile(`Sitemap: ${origin}/map.xml\n`),
    "/map.xml": state === "after" ? { status: 503 } : { body: `<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${origin}/</loc><xhtml:link rel="alternate" hreflang="ko" href="${origin}/"/></url></urlset>` },
  }));
  assert.deepEqual([self.added, hreflang(self.unverified)], [["사이트맵 읽기 실패 /map.xml"], ["hreflang self /"]]);

  const fixed = await auditTwice(t, (state, origin) => ({ ...pair(origin), ...(state === "after" && { "/b": doc("본문", alternate(origin, "/") + alternate(origin, "/b")) }) }), { targets: ["/", "/b"] });
  assert.ok(hreflang(fixed.resolved).length > 0);
});

test("a failed image or robots.txt request does not resolve the issues that depend on it", async t => {
  const image = await auditTwice(t, (state, origin) => ({
    "/": doc("본문", `<meta property="og:image" content="${origin}/i.png">`),
    "/i.png": state === "after" ? { status: 503 } : { body: Buffer.alloc(3000) },
  }));
  assert.deepEqual([image.added, image.resolved, image.unverified], [["og:image 응답 /"], [], ["og:image 용량 /"]]);

  const robots = await auditTwice(t, state => ({
    "/": doc("본문", '<meta name="robots" content="noindex">'),
    "/robots.txt": state === "after" ? { status: 503 } : robotsFile("User-agent: *\nDisallow: /\n"),
  }), (state, origin) => ({ intentionallyExcluded: [origin + "/"] }));
  assert.deepEqual(robots.resolved, []);
  assert.ok(robots.unverified.includes("색인 제외 의도 /"));

  // The severity of the wildcard rule depends on the page's noindex.
  const down = await auditTwice(t, state => ({
    "/": state === "after" ? { status: 500 } : doc("본문", '<meta name="robots" content="noindex">'),
    "/robots.txt": robotsFile("User-agent: *\nDisallow: /\n"),
  }));
  assert.deepEqual([down.added, down.resolved], [["HTTP 상태 /"], []]);
});

test("pages first seen after an outage are not reported as new issues", async t => {
  // A redirect loop makes the page fail without a response.
  for (const [broken, failure] of [["/", { status: 302, headers: { Location: "/" } }], ["/robots.txt", { status: 503 }]]) {
    const result = await auditTwice(t, (state, origin) => ({
      "/": doc(), "/a": doc(), "/robots.txt": robotsFile(`Sitemap: ${origin}/map.xml\n`),
      "/map.xml": { body: `<urlset><url><loc>${origin}/a</loc></url></urlset>` },
      ...(state === "before" && { [broken]: failure }),
    }));
    assert.deepEqual(result.added.filter(name => name.endsWith(" /a")), [], broken);
    assert.ok(result.unverified.some(name => name.endsWith(" /a")), broken);
  }
});

test("an issue whose measured number changed continues", async t => {
  const result = await auditTwice(t, state => ({ "/": doc(state === "after" ? "본문 하나 더" : "본문") }));
  assert.deepEqual([result.added, result.resolved, result.unverified], [[], [], []]);
});

test("crawl alerts name an unread start page and skip a guessed sitemap", async t => {
  const start = await auditTwice(t, state => ({ "/": state === "after" ? { status: 500 } : doc() }), { crawl: 5 });
  assert.equal(start.changes.unreadPages.length, 1);
  const guessed = await auditTwice(t, state => ({ "/": doc(), "/sitemap.xml": state === "after" ? { status: 500 } : { body: "<urlset/>" } }), { crawl: 5 });
  assert.deepEqual([guessed.added, summarizeReportForNotification(guessed.after).fail], [[], 0]);

  const query = `/?${"a=1&".repeat(70)}`;
  const { slack } = await received(reportOf([readPage(query, [finding("FAIL", "<title>", "없음")])]), { baseline: reportOf([readPage(query)]) });
  assert.match(slack, /새로 생김: FAIL &lt;title&gt;/);
});

// 시작 페이지를 읽지 못하는 경우. 일반 점검과 --crawl에서 같은 사이트가 모두 실패로 나와야 한다.
const outages = {
  "503 everywhere": [{ "/": { status: 503 }, "/robots.txt": { status: 503 } }, "robots.txt: HTTP 503"],
  "503 with a readable robots.txt": [{ "/": { status: 503 }, "/robots.txt": { headers: { "Content-Type": "text/plain" }, body: "User-agent: *\nAllow: /\n" } }, "HTTP 503"],
  "503 without robots.txt": [{ "/": { status: 503 } }, "HTTP 503"],
  "blocked by robots.txt": [{ "/": doc(), "/robots.txt": { headers: { "Content-Type": "text/plain" }, body: "User-agent: *\nDisallow: /\n" } }, "robots.txt 차단"],
  "not HTML": [{ "/": { headers: { "Content-Type": "image/png" }, body: "x" } }, "읽을 수 있는 HTML 응답 없음"],
};

test("an unread start page counts as FAIL and is sent by every --notify-on mode", async t => {
  for (const [name, [routes, reason]] of Object.entries(outages)) {
    const { before, after, changes } = await auditTwice(t, state => (state === "after" ? routes : { "/": doc() }), { crawl: 5 });
    const start = after.site.crawl.start;
    const summary = summarizeReportForNotification(after);
    assert.deepEqual([summary.fail, summary.target, summary.unreadPages], [1, start, [start]], name);
    for (const mode of ["always", "warn", "fail"]) assert.equal(shouldSendNotification(summary, mode), true, `${name} ${mode}`);
    assert.equal(buildDiscordPayload(summary).embeds[0].color, 0xdc2626, name);
    const { slack } = await received(after, {});
    assert.equal(slack, `페이지 0개 · FAIL 1 · WARN 0 · INFO 0\n읽지 못한 페이지 1개(FAIL에 포함) — ${start}`, name);

    assert.deepEqual(changes.added, [{ level: "FAIL", label: "페이지 읽기 실패", detail: reason, target: start }], name);
    assert.deepEqual(changes.resolved, [], name);
    const again = compareForNotification(after, after);
    assert.deepEqual([again.added, again.resolved, again.unverified, again.firstPages], [[], [], [], []], name);
    assert.equal((await received(after, { baseline: before })).slack.match(/읽지 못한 페이지/g).length, 1, name);
    // 시작 페이지는 지난번에도 점검 대상이었으므로 복구해도 처음 보는 페이지가 아니다.
    const page = readPage("/", [], { target: start });
    const back = compareForNotification(after, { ...before, site: { ...before.site, pages: [page] } });
    assert.deepEqual([back.added, back.resolved.map(({ label }) => label), back.firstPages], [[], ["페이지 읽기 실패"], []], name);
  }
});

test("a refused connection counts as FAIL in audits and crawls", async t => {
  const { createServer } = await import("node:http");
  const server = createServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const start = `http://127.0.0.1:${server.address().port}/`;
  await new Promise(resolve => server.close(resolve));
  const shell = site => ({ schemaVersion: 1, locale: "ko", site: { ruleset: 4, pages: [], discoveryErrors: [], ...site }, ai: {} });
  const audit = shell(await auditSite({ targets: [start] }));
  audit.site.ruleset = 4;
  const crawl = shell({ crawl: (await crawlSite(start, 5)).report });
  for (const report of [audit, crawl]) {
    const summary = summarizeReportForNotification(report);
    assert.deepEqual([summary.fail, summary.target], [1, start]);
    assert.equal(shouldSendNotification(summary, "fail"), true);
    const change = compareForNotification(shell({ pages: [readPage("/", [], { target: start })] }), report);
    assert.deepEqual(change.added.map(({ label }) => label), ["페이지 읽기 실패"]);
  }
  // 점검 방식이 달라도 같은 장애로 본다.
  for (const [a, b] of [[audit, crawl], [crawl, audit]]) assert.deepEqual([compareForNotification(a, b).added, compareForNotification(a, b).resolved], [[], []]);
});

test("a page that keeps failing in another way is not a new or resolved failure", () => {
  const http503 = readPage("/a", [finding("FAIL", "HTTP 상태", "503")], { status: 503 });
  const refused = { target: at("/a"), results: [], error: "ECONNREFUSED" };
  const [one, two] = [reportOf([readPage("/"), http503]), reportOf([readPage("/"), refused])];
  assert.deepEqual(compared(one, two), { added: [], resolved: [], unverified: [] });
  assert.deepEqual(compared(two, one), { added: [], resolved: [], unverified: [] });
  const http500 = readPage("/a", [finding("FAIL", "HTTP 상태", "500")], { status: 500 });
  const empty = readPage("/a", [finding("FAIL", "페이지 본문", "콘텐츠 없음")], { pageAccess: { reason: "page-content-unavailable", httpStatus: 200 } });
  for (const [a, b] of [[http500, http503], [http503, empty], [empty, refused], [refused, empty]]) {
    assert.deepEqual(compared(reportOf([readPage("/"), a]), reportOf([readPage("/"), b])), { added: [], resolved: [], unverified: [] });
  }
  // 접속하지 못했을 때는 robots.txt의 상태도 알 수 없었다. 읽지 못하는 robots.txt의 이유만 바뀌면 이어지는 문제다.
  const robots = (detail, state = "server-error") => ({ ...http503, results: [...http503.results, finding("FAIL", "robots.txt", detail)], robots: { fetch: { state } } });
  assert.deepEqual(compared(two, reportOf([readPage("/"), robots("HTTP 503")])), { added: [], resolved: [], unverified: ["robots.txt /a"] });
  assert.deepEqual(compared(reportOf([readPage("/"), robots("HTTP 503")]), reportOf([readPage("/"), robots("시간 초과", "timeout")])), { added: [], resolved: [], unverified: [] });
  assert.deepEqual(compared(two, reportOf([readPage("/"), readPage("/a")])).resolved, ["페이지 읽기 실패 /a"]);
  assert.deepEqual(compared(two, reportOf([readPage("/")])).unverified, ["페이지 읽기 실패 /a"]);
  assert.deepEqual(compared(reportOf([readPage("/")]), two).unverified, ["페이지 읽기 실패 /a"]);
  // 심각도가 올라간 실패는 새 문제다.
  const readable = (level, detail, state) => reportOf([readPage("/", [finding(level, "robots.txt", detail)], { robots: { fetch: { state } } })]);
  assert.deepEqual(compared(readable("WARN", "HTTP 429", "rate-limited"), readable("FAIL", "HTTP 503", "server-error")).added, ["robots.txt /"]);
  const llms = status => reportOf([{ ...http503, results: [...http503.results, finding("WARN", "/llms.txt", `HTTP ${status}`)], llms: [{ path: "/llms.txt", url: at("/llms.txt"), status }] }]);
  assert.deepEqual(compared(llms(503), llms(500)), { added: [], resolved: [], unverified: [] });
  assert.equal(summarizeReportForNotification(two).fail, 1);
  assert.equal(compareForNotification(reportOf([], { crawl: { start: "손상된 주소", errors: [{ url: "x", error: "오류" }] } }), one).resolved.length, 0);
  // HTTP 오류는 페이지 결과에 FAIL로 있으므로 다시 세지 않는다.
  assert.equal(summarizeReportForNotification(one).fail, 1);
});

test("a new issue is still named when unrelated parts of the audit changed or stay broken", async t => {
  const invalid = '<link rel="alternate" hreflang="en_US" href="https://acme.example/">';
  const urls = (origin, paths) => ({ body: `<urlset>${paths.map(path => `<url><loc>${origin}${path}</loc></url>`).join("")}</urlset>` });
  const scope = (state, origin, paths, extra) => ({ "/": doc("본문", state === "after" ? invalid : ""), "/b": doc(), "/c": doc(),
    "/robots.txt": robotsFile(`Sitemap: ${origin}/map.xml\nSitemap: ${origin}/dead.xml\n`), "/map.xml": urls(origin, paths), ...extra });
  for (const [routes, options] of [
    [(state, origin) => scope(state, origin, ["/b", "/c"]), { limit: 2 }],
    [(state, origin) => scope(state, origin, state === "after" ? ["/b", "/c"] : ["/b"]), {}],
    [(state, origin) => scope(state, origin, ["/b", "/gone"]), {}],
  ]) {
    const result = await auditTwice(t, routes, options);
    assert.ok(result.added.includes("hreflang /"), JSON.stringify(result.unverified));
  }

  const blocked = await auditTwice(t, state => ({ "/": state === "after" ? { status: 500 } : doc(),
    "/robots.txt": robotsFile(state === "after" ? "User-agent: *\nDisallow: /\n" : "User-agent: *\nAllow: /\n") }), { expectIndexable: true });
  assert.ok(blocked.added.includes("robots.txt * /"));

  const second = await auditTwice(t, (state, origin) => ({ "/": doc(), "/robots.txt": robotsFile(`Sitemap: ${origin}/dead.xml\nSitemap: ${origin}/two.xml\nSitemap: ${origin}/ok.xml\n`),
    "/ok.xml": urls(origin, ["/"]), "/two.xml": state === "after" ? { status: 503 } : urls(origin, ["/"]) }));
  assert.deepEqual(second.added, ["사이트맵 읽기 실패 /two.xml"]);
});

test("issues whose surrounding text or image response changed are not resolved", async t => {
  const wildcard = "User-agent: *\nDisallow: /\n";
  const robots = await auditTwice(t, state => ({ "/": doc(), "/robots.txt": robotsFile(wildcard + (state === "after" ? "User-agent: Bingbot\nAllow: /\n" : "")) }));
  assert.deepEqual([...robots.added, ...robots.resolved].filter(name => name.startsWith("robots.txt *")), []);

  const block = body => `<script type="application/ld+json">${body}</script>`;
  const jsonld = await auditTwice(t, state => ({ "/": doc("본문", (state === "after" ? block('{"@context":"https://schema.org","@type":"Thing","name":"a"}') : "") + block("{broken")) }));
  assert.deepEqual([...jsonld.added, ...jsonld.resolved].filter(name => /JSON-LD/.test(name)), []);

  const image = await auditTwice(t, (state, origin) => ({ "/": doc("본문", `<meta property="og:image" content="${origin}/i.png">`),
    "/i.png": { body: state === "after" ? "<html>".padEnd(6000) : Buffer.alloc(3000) } }));
  assert.deepEqual([image.resolved, image.unverified], [[], ["og:image 용량 /"]]);
});

test("a sitemap that fails after the page limit is named as new and as resolved", async t => {
  const paths = Array.from({ length: 4 }, (_, n) => `/p${n}`);
  const urlset = (origin, list) => ({ body: `<urlset>${list.map(path => `<url><loc>${origin}${path}</loc></url>`).join("")}</urlset>` });
  const routes = failing => (state, origin) => ({
    ...Object.fromEntries(["/", ...paths].map(path => [path, doc()])), "/robots.txt": robotsFile(`Sitemap: ${origin}/index.xml\n`),
    "/index.xml": { body: `<sitemapindex>${["/posts.xml", "/products.xml"].map(path => `<sitemap><loc>${origin}${path}</loc></sitemap>`).join("")}</sitemapindex>` },
    "/posts.xml": urlset(origin, paths), "/products.xml": state === failing ? { status: 503 } : urlset(origin, ["/"]),
  });
  const name = "사이트맵 읽기 실패 /products.xml";
  const failed = await auditTwice(t, routes("after"), { limit: 2 });
  assert.deepEqual(failed.after.site.discoveryErrors, []);
  assert.deepEqual([failed.added, failed.resolved, failed.unverified], [[name], [], []]);
  const recovered = await auditTwice(t, routes("before"), { limit: 2 });
  assert.deepEqual([recovered.added, recovered.resolved, recovered.unverified], [[], [name], []]);
});

test("a sitemap that was not verified is neither new nor resolved", () => {
  const failure = { target: at("/map.xml"), error: "HTTP 503" };
  const site = ({ failed = [], unread = [], read = 1 }) => ({ sitemapsRead: read, sitemapsFailed: failed.length, failedSitemaps: failed, unreadSitemaps: unread, truncated: unread.length > 0 });
  const name = "사이트맵 읽기 실패 /map.xml";
  const failed = site({ failed: [failure] });
  const shapes = [state => reportOf([readPage("/")], state), state => reportOf([readPage("/")], { crawl: { sitemap: state } })];
  for (const report of shapes) {
    for (const reason of ["time-limit", "size-limit"]) {
      const unread = site({ unread: [{ target: failure.target, reason }] });
      assert.deepEqual(compared(report(failed), report(unread)), { added: [], resolved: [], unverified: [name] }, reason);
      assert.deepEqual(compared(report(unread), report(failed)), { added: [], resolved: [], unverified: [name] }, reason);
      assert.deepEqual(compared(report(site({})), report(unread)), { added: [], resolved: [], unverified: [] }, reason);
    }
    // The page limit also sets truncated, but every sitemap was read.
    assert.deepEqual(compared(report(site({})), report(failed)).added, [name]);
    assert.deepEqual(compared(report(failed), report(site({}))).resolved, [name]);
  }
  // Ten documents were requested, one of them failed, so other sitemaps may have been left out.
  const capped = { ...site({ failed: [{ target: at("/other.xml"), error: "HTTP 503" }], read: 9 }), truncated: true };
  const both = site({ failed: [failure, { target: at("/other.xml"), error: "HTTP 503" }] });
  assert.deepEqual(compared(shapes[0](both), shapes[0](capped)), { added: [], resolved: [], unverified: [name] });
});

test("shared titles and descriptions are not resolved or new when a counterpart page was not read", async t => {
  const page = name => `<html lang="ko"><head><title>${name}</title><meta name="description" content="${name} 설명"></head><body><h1>제목</h1>본문</body></html>`;
  const shared = list => list.filter(name => /^(<title>|meta description) /.test(name)).sort();
  const both = (...paths) => ["<title>", "meta description"].flatMap(label => paths.map(path => `${label} ${path}`));
  const targets = ["/a", "/b"];
  const pair = { "/a": page("같음"), "/b": page("같음") };
  const failures = {
    "HTTP error": { status: 503 },
    "bot challenge": { headers: { "Content-Type": "text/html", "cf-mitigated": "challenge" }, body: page("같음") },
    "no response": { status: 302, headers: { Location: "/b" } },
  };
  for (const locale of ["ko", "en"]) {
    for (const [name, failure] of Object.entries(failures)) {
      const down = { ...pair, "/b": failure };
      const lost = await auditTwice(t, state => (state === "before" ? pair : down), { targets }, locale);
      assert.deepEqual([shared(lost.added), shared(lost.resolved), shared(lost.unverified)], [[], [], both("/a", "/b")], `${locale} ${name}`);
      const back = await auditTwice(t, state => (state === "before" ? down : pair), { targets }, locale);
      assert.deepEqual([shared(back.added), shared(back.resolved), shared(back.unverified)], [[], [], both("/a", "/b")], `${locale} ${name} recovery`);
    }
    const fixed = await auditTwice(t, state => ({ ...pair, ...(state === "after" && { "/b": page("다름") }) }), { targets }, locale);
    assert.deepEqual([shared(fixed.added), shared(fixed.resolved), shared(fixed.unverified)], [[], both("/a", "/b"), []], locale);
    const appeared = await auditTwice(t, state => ({ ...pair, ...(state === "before" && { "/b": page("다름") }) }), { targets }, locale);
    assert.deepEqual([shared(appeared.added), shared(appeared.resolved), shared(appeared.unverified)], [both("/a", "/b"), [], []], locale);

    // The remaining pages still share the value, so their warning continues with a shorter list.
    const three = { ...pair, "/c": page("같음") };
    const partial = await auditTwice(t, state => ({ ...three, ...(state === "after" && { "/c": { status: 503 } }) }), { targets: ["/a", "/b", "/c"] }, locale);
    assert.deepEqual([shared(partial.added), shared(partial.resolved), shared(partial.unverified)], [[], [], both("/c")], locale);

    // The warning lists 20 pages, so an unread page can be among the omitted ones.
    const many = Array.from({ length: 23 }, (_, n) => `/${n}`);
    const omitted = await auditTwice(t, state => Object.fromEntries(many.map((path, n) => [path,
      state === "before" || n === 0 ? page("같음") : n > 20 ? { status: 503 } : page(`다름 ${n}`)])), { targets: many }, locale);
    assert.ok(!omitted.resolved.includes("<title> /0") && omitted.unverified.includes("<title> /0"), locale);
  }

  const narrower = await auditTwice(t, () => pair, state => ({ targets: state === "before" ? targets : ["/a"] }));
  assert.deepEqual([shared(narrower.resolved), shared(narrower.unverified)], [[], both("/a", "/b")]);
});

test("titles that become shared are new even when another counterpart was not read before", async t => {
  const page = name => `<html lang="ko"><head><title>${name}</title></head><body><h1>제목</h1>본문</body></html>`;
  const titles = list => list.filter(name => name.startsWith("<title> ")).sort();
  const names = paths => paths.map(path => `<title> ${path}`).sort();
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, n) => `/p${from + n}`);
  // before: each page has its own title. after: every page has the same one.
  const spread = (paths, down = []) => state => Object.fromEntries(paths.map(path =>
    [path, state === "after" ? page("같음") : down.includes(path) ? { status: 503 } : page(path)]));
  const old = range(1, 5);
  for (const locale of ["ko", "en"]) {
    const added = await auditTwice(t, spread([...old, "/new"]), state => ({ targets: state === "before" ? old : [...old, "/new"] }), locale);
    assert.deepEqual([titles(added.added), titles(added.unverified)], [names(old), ["<title> /new"]], locale);
    const recovered = await auditTwice(t, spread(old, ["/p5"]), { targets: old }, locale);
    assert.deepEqual([titles(recovered.added), titles(recovered.unverified)], [names(range(1, 4)), ["<title> /p5"]], locale);

    // Every listed counterpart was unread, but the warning leaves out pages that were read.
    const many = range(1, 23);
    const listed = await auditTwice(t, spread(many, range(1, 21)), { targets: many, limit: 30 }, locale);
    assert.deepEqual(titles(listed.added), names(["/p22", "/p23"]), locale);
    const unknown = await auditTwice(t, spread(many, range(1, 22)), { targets: many, limit: 30 }, locale);
    assert.deepEqual(titles(unknown.added), [], locale);
  }

  // Local file names can end with, or contain after a comma, the name of a file that was read before.
  const local = (known, added, listed) => {
    const files = (names, detail) => reportOf(names.map(target => ({ target, results: detail && target === "z.html" ? [finding("WARN", "<title>", detail)] : [] })));
    const { added: isNew, unverified } = compareForNotification(files(known), files([...known, ...added], `다른 색인 대상 페이지 1개와 제목이 같음: ${listed}`));
    return [isNew.length, unverified.length];
  };
  assert.deepEqual(local(["z.html", "index.html"], ["blog/index.html"], "blog/index.html"), [0, 1]);
  assert.deepEqual(local(["z.html", "b.html"], ["a, b.html"], "a, b.html"), [0, 1]);
  assert.deepEqual(local(["z.html", "a, b.html"], ["new.html"], "a, b.html"), [1, 0]);
});

test("an image-only page keeps its warning when a few characters are added", async t => {
  const images = '<img src="/1.png"><img src="/2.png"><img src="/3.png"><img src="/4.png">';
  const label = { ko: "이미지 위주 본문 /", en: "Image-only content /" };
  for (const locale of ["ko", "en"]) {
    for (const [first, second] of [["", "문의 02"], ["문의 02", ""]]) {
      const page = text => `<html lang="ko"><head><title>제목</title></head><body>${images}${text}</body></html>`;
      const result = await auditTwice(t, state => ({ "/": page(state === "before" ? first : second) }), {}, locale);
      for (const report of [result.before, result.after]) {
        assert.ok(report.site.pages[0].results.some(({ level, item }) => level === "WARN" && `${item} /` === label[locale]));
      }
      assert.deepEqual([...result.added, ...result.resolved].filter(name => name === label[locale]), [], locale);
    }
  }
});

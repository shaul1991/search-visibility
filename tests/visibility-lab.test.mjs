import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { runLab } from "../skills/seo-orchestrator/scripts/visibility-lab.mjs";
import { runLab as browser } from "../extension/visibility-lab.mjs";
import { labHtml } from "../extension/lab-ui.mjs";
import { actionPlan, actionView, contentView } from "../extension/action-plan.mjs";
import { previewHead } from "../skills/seo-orchestrator/scripts/review-pr.mjs";
import { deployment } from "../extension/change-review.mjs";
import { runWebAudit } from "../web/audit.mjs";
import { evaluateSelectedAudit } from "../extension/evaluator.mjs";
const file = "examples/demo/lab.json";
const input = JSON.parse(readFileSync(file));
const page = input.pages[0];

test("lab CLI, browser import and shared engine agree on review and observation data", () => {
  const result = JSON.parse(
    execFileSync(process.execPath, ["skills/seo-orchestrator/scripts/visibility.mjs", "lab", file]),
  );
  assert.deepEqual(result, JSON.parse(JSON.stringify(browser(input))));
  assert.deepEqual(browser(input), runLab(input));
  assert.equal(result.pages[0].coverage.aeo, 50);
  assert.equal(result.pages[0].coverage.structured, null);
  assert.equal(result.editorialQueue[0].options[0].url, page.url);
  assert.equal(result.factsToVerify[0].value, "60 days");
  assert.equal(result.opportunities[0].label, page.url);
  assert.equal(result.competingPages.length, 1);
  assert.equal(result.patches.length, 2);
});

test("worker drafts and selected URL use the same content and ignore partial input", async () => {
  const result = await runWebAudit(page.url, {
    lang: "en",
    generation: { targets: ["json-ld"] },
    fetchImpl: async (url) =>
      url === page.url
        ? new Response(page.html, { headers: { "content-type": "text/html" } })
        : new Response(null, { status: 404 }),
  });
  assert.deepEqual(result.contentReview.edits, runLab(input).pages[0].edits);
  assert.deepEqual(evaluateSelectedAudit(result, page.url).contentReview, result.contentReview);
  assert.deepEqual(runLab({ pages: [{ ...page, bodyComplete: false }] }).patches, []);
  assert.deepEqual(runLab({ pages: [{ ...page, robotsHeaders: ["noindex"] }] }).patches, []);
});

test("access, intentional exclusion, incomplete data and combined headers", () => {
  const indexing = {
    intent: "index",
    blocks: [
      { source: "meta", directive: "noindex" },
      { source: "header", directive: "none" },
    ],
  };
  const issue = actionPlan({ indexing, ciRules: { noindex: { status: "fail" } } });
  assert.equal(issue.length, 1);
  assert.equal(issue[0].evidence.length, 2);
  assert.deepEqual(actionPlan({ indexing: { ...indexing, intent: "exclude" } }), []);
  assert.deepEqual(actionPlan({ page: {}, truncated: true }), []);
  assert.deepEqual(
    actionPlan({ indexing, pageAccess: { status: 403 }, page: {} }).map((r) => r.id),
    ["access"],
  );
});

test("untrusted lab and action fields remain inert in all locales", () => {
  const hostile = "<script>alert(23)</script>";
  const result = runLab({ ...input, questions: [hostile] });
  for (const lang of ["ko", "en", "es", "zh", "ja"]) {
    assert.ok(!labHtml(result, lang).includes(hostile));
    assert.ok(!contentView(result.pages[0], lang).includes(hostile));
    assert.ok(!actionView([{ id: "title", evidence: [hostile], draft: hostile }], lang).includes(hostile));
  }
});

test("deployment records only demonstrated transitions and flags missing targets", () => {
  const p = (status) => ({ target: "a", ciRules: { noindex: { status } } });
  assert.equal(deployment([p("pass")], [p("fail")])[0].state, "regression");
  assert.equal(deployment([p("fail")], [p("pass")])[0].state, "resolved");
  assert.equal(deployment([p("fail")], [{ target: "a", error: "unavailable" }])[0].state, "unverified");
  assert.equal(deployment([p("fail")], [])[0].state, "missing");
});

test("PR previews require unambiguous static source and re-parse the result", () => {
  assert.match(previewHead(page).html, /<title>Cloud plan<\/title>/);
  assert.throws(() =>
    previewHead({ ...page, html: page.html.replace("<head>", "<head><title>duplicate</title>") }),
  );
  assert.throws(() =>
    previewHead({ ...page, html: page.html.replace("<head>", '<head><meta name="robots" content="noindex">') }),
  );
});

test("competitor source gaps, conversion denominators and framework drafts use supplied evidence", () => {
  const competitorPages = [
    { url: "https://other.example/plans", html: "<h2>How about backups?</h2><p>Keep a copy offline.</p>" },
  ];
  const result = runLab({
    ...input,
    competitorPages,
    conversions: [{ landing: "/", engine: "Demo", sessions: 8, convertedSessions: 2 }],
  });
  assert.deepEqual(result.editorialQueue[0].brief.outline, ["Data retention?", "How about backups?"]);
  assert.equal(result.conversions[0].rate, 0.25);
  assert.equal(Object.keys(result.pages[0].snippets).length, 8);
  assert.throws(() => runLab({ conversions: [{ engine: "x", landing: "/", sessions: 1, convertedSessions: 2 }] }));
  assert.equal(
    runLab({
      pages: [
        {
          ...page,
          html: '<script type="application/ld+json">{"@type":"Product","offers":{"price":12}}</script>',
          type: "product",
        },
      ],
    }).pages[0].missingFields.includes("price"),
    false,
  );
});

test("control-page contrast requires a matching scope and an intervening change", async () => {
  const { parseScope } = await import("../skills/seo-orchestrator/scripts/scope.mjs");
  const { parseSearchPerformance } = await import("../skills/seo-orchestrator/scripts/search-performance.mjs");
  const snapshot = (start, end, clicks) => {
    const searchPerformance = parseSearchPerformance("Pages,Clicks,Impressions\n/a," + clicks + ",100\n/b,12,100");
    searchPerformance.scope = parseScope(
      {
        property: "sc-domain:example.org",
        reportType: "search-results",
        searchType: "web",
        aggregation: "property",
        timeZone: "UTC",
        filters: {},
        period: { start, end, complete: true },
      },
      "searchConsole",
    );
    return {
      schemaVersion: 1,
      generatedAt: end + "T12:00:00Z",
      site: { pages: [], discoveryErrors: [], truncated: false },
      ai: { byEngine: [] },
      searchPerformance,
    };
  };
  const before = snapshot("2026-01-01", "2026-01-07", 7);
  const after = snapshot("2026-01-09", "2026-01-15", 11);
  const change = { date: "2026-01-08", target: "/a", control: "/b" };
  assert.equal(runLab({ before, after, change }).history.contrast.clicks, 4);
  assert.equal(runLab({ before, after, change: { ...change, date: "2026-02-01" } }).history.contrast, null);
  after.searchPerformance.scope.property = "sc-domain:other.example";
  assert.equal(runLab({ before, after, change }).history.contrast, null);
});

test("dated official evidence only applies inside the supplied market and effective dates", () => {
  const reference = {
    label: "Retention",
    value: "30 days",
    from: "2025-12-01",
    until: "2026-01-31",
    source: "https://example.org/terms",
    region: "US",
  };
  const review = (ref) => runLab({ ...input, facts: {}, officialFacts: [ref] }).factsToVerify;
  assert.equal(review(reference)[0].reference.source, reference.source);
  assert.deepEqual(review({ ...reference, region: "KR" }), []);
  assert.deepEqual(review({ ...reference, until: "2025-12-31" }), []);
  assert.throws(() => review({ ...reference, until: "2025-02-30" }));
});

test("known translations, unobserved targets and older evidence are distinct", () => {
  const output = runLab({
    reviewBefore: "2025-01-01",
    pages: [
      {
        url: "https://example.org/",
        html: '<html lang="en"><head><link rel="alternate" hreflang="ko" href="/ko"><link rel="alternate" hreflang="es" href="/es"></head><body><time datetime="2024-01-01">2024</time></body>',
      },
      {
        url: "https://example.org/ko",
        html: '<html lang="ko"><head><link rel="alternate" hreflang="en" href="/"></head></html>',
      },
    ],
  });
  assert.deepEqual(
    output.localizedPages[0].alternates.map((a) => a.returnLink),
    [true, null],
  );
  assert.equal(output.olderDateCandidates.length, 1);
});

test("priorities group repeated findings and avoid drafting on excluded pages", async () => {
  const { priorities } = await import("../extension/action-plan.mjs");
  const pages = ["/a", "/b"].map((target) => ({ target, actions: actionPlan({ page: { h1: ["Example"] } }) }));
  const top = priorities([{ target: "/blocked", error: "404" }, ...pages]);
  assert.equal(top[0].id, "access");
  assert.equal(top[1].affected, 2);
  assert.equal(top[1].draft, undefined);
  assert.deepEqual(actionPlan({ page: {}, indexing: { intent: "exclude" } }), []);
});

test("CLI, Worker and both popup modes prioritize the same crawl and robots meta evidence", async (t) => {
  const { run } = await import("../skills/seo-orchestrator/scripts/seo-check.mjs");
  const { startHttpFixture } = await import("./loopback.mjs");
  const { evaluatePageSnapshot } = await import("../extension/evaluator.mjs");
  const url = "https://example.org/",
    body = '<meta name="robots" content="noindex">';
  const robots = "User-agent: *\nDisallow: /\n";
  const { origin } = await startHttpFixture(t, (req) =>
    req.pathname === "/robots.txt" ? { body: robots } : { headers: { "content-type": "text/html" }, body },
  );
  const cli = await run(origin + "/", { expectIndexable: true });
  const worker = await runWebAudit(url, {
    lang: "en",
    intent: "index",
    fetchImpl: async (u) =>
      u === url
        ? new Response(body, { headers: { "content-type": "text/html" } })
        : u.endsWith("/robots.txt")
          ? new Response(robots)
          : new Response("", { status: 404 }),
  });
  const current = evaluatePageSnapshot(
    { url, meta: { robots: "noindex" }, robots: { status: 200, body: robots } },
    "en",
    { intent: "index" },
  );
  assert.deepEqual(
    cli.actions.map((a) => a.id),
    ["index", "robots"],
  );
  for (const report of [current, worker, evaluateSelectedAudit(worker, url)])
    assert.deepEqual(report.actions, cli.actions);
});

test("review-pr runs in an isolated worktree, rejects stale approval, and leaves the original intact", async (t) => {
  const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join, resolve } = await import("node:path");
  const cwd = mkdtempSync(join(tmpdir(), "sv-review-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const opts = {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      GIT_ALLOW_PROTOCOL: "file",
      GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
    },
  };
  const git = (...args) => execFileSync("git", args, opts);
  git("init", "--quiet");
  git("remote", "add", "origin", "https://github.com/example/example.git");
  writeFileSync(join(cwd, "page.html"), page.html);
  git("add", "page.html");
  git("-c", "user.name=Demo", "-c", "user.email=test@example.invalid", "commit", "-qm", "initial");
  const command = [resolve("skills/seo-orchestrator/scripts/visibility.mjs"), "review-pr", "page.html", page.url];
  const preview = JSON.parse(execFileSync(process.execPath, command, opts));
  assert.match(preview.diff, /Cloud plan/);
  assert.equal(preview.repo, "example/example");
  assert.throws(() => execFileSync(process.execPath, [...command, "--approve", "stale"], opts), /Preview changed/);
  assert.equal(git("status", "--porcelain"), "");
  assert.equal(git("worktree", "list").trim().split("\n").length, 1);
});

test("only actual citation gap runs are repeated within a collection context", () => {
  const row = input.observations[0];
  const observations = [
    row,
    { ...row, run: 2, sources: [page.url] },
    { ...row, region: "CA", run: 3 },
    { ...row, mode: "api", run: 4 },
    { ...row, run: 5 },
  ];
  const queue = runLab({ ...input, observations }).editorialQueue;
  assert.equal(queue.length, 3);
  assert.deepEqual(queue[0].repeat.map(r => r.run), [1, 5]);
  assert.deepEqual(queue.map(group => group.runs), [2, 1, 1]);
  const legacy = { schemaVersion: 1, site: { pages: [] }, ai: structuredClone(runLab(input).ai) };
  delete legacy.ai.competition.citationGaps[0].run;
  assert.equal(runLab({after: legacy}).editorialQueue[0].repeat[0].run, undefined);
});

test("partial fetches and absent schema details do not establish deployment changes", () => {
  const p = { target: "/docs", ciRules: { noindex: { status: "fail" } }, structuredData: { types: ["Article"] } };
  const next = { ...p, ciRules: { noindex: { status: "pass" } }, structuredData: {} };
  for (const evidence of [{truncated:true}, {indexing:{bodyComplete:false}}, {indexing:{httpStatus:403}}]) {
    assert.deepEqual(deployment([p], [{...next, ...evidence}]), [{target:p.target, state:"unverified"}]);
  }
  assert.equal(deployment([p],[next]).some(row=>row.state==="schema-loss"), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { auditLlms, inspectLlmsMarkdown } from "../skills/seo-orchestrator/scripts/llms-audit.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { startHttpFixture } from "./loopback.mjs";

const markdown = { "content-type": "text/markdown; charset=utf-8" };

test("Markdown inspection resolves and deduplicates internal links and ignores examples and fragments", () => {
  const result = inspectLlmsMarkdown([
    "# Falco", "", "> Summary", "", "## Guides",
    '- [Rules](<rules(v2).md> "Rules")', "- [Duplicate](rules(v2).md#install)",
    "- [Broken](oops", "- [Invalid](http://[)",
    "[External](https://example.net)", "[Fragment](#details)", "![Image](/logo.png)",
    "~~~md", "- [Sample](/ignore)", "~~~",
    "Example: `[Inline](/inline)` and ``[Multi](/multi)``",
    "<!-- [Hidden](/hidden)",
    "[Still hidden](/still-hidden) --> [Visible](/visible)",
    "<!-- [Hidden](/hidden) --> `<!--`",
    "", "    [Indented](/indented)", "\t[Tab](/tab)",


  ].join("\n"), new URL("https://example.com/docs/llms.txt"), true);
  assert.deepEqual(result, {
    hasTitle: true, hasDescription: true,
    internal: ["https://example.com/docs/rules(v2).md", "https://example.com/visible"], invalidLines: [8, 9],
  });
});

test("root files distinguish ordinary absence, redirected 404, HTML fallback and a full-only site", async t => {
  let variant = "absent";
  const { origin } = await startHttpFixture(t, url => {
    if (url.pathname === "/llms.txt" && variant === "broken") return { status: 302, headers: { location: "/missing" } };
    if (url.pathname === "/llms-full.txt" && variant === "broken") return { headers: markdown, body: "<!doctype html><title>Missing</title>" };
    if (url.pathname === "/llms-full.txt" && variant === "full") return { headers: markdown, body: "# Full guide" };
    return { status: 404 };
  });
  const audit = () => withLocale("en", () => auditLlms(origin, "Fixture"));
  assert.ok((await audit()).every(file => file.status === 404 && file.findings.every(finding => finding.level === "INFO")));
  variant = "broken";
  const [index, full] = await audit();
  assert.equal(index.status, 404);
  assert.equal(index.findings[0].level, "WARN");
  assert.deepEqual([full.status, full.reason, full.findings[0].level], [200, "html-response", "FAIL"]);
  assert.match(full.findings[0].detail, /HTTP 200.*returned HTML/);
  variant = "full";
  assert.match((await audit())[0].findings.find(finding => finding.level === "WARN").detail, /short index/);
});

test("HTML file responses fail while a challenge or an HTML fragment stays a warning", async t => {
  const requests = [];
  const document = "<!doctype html><html><body>SPA shell\n[Do not sample](/not-a-markdown-link)</body></html>";
  let responses = [
    { headers: { "content-type": "application/xhtml+xml" }, body: '<?xml version="1.0"?><html/>' },
    { headers: markdown, body: "<!-- shell -->" + document },
  ];
  const { origin } = await startHttpFixture(t, url => {
    requests.push(url.pathname);
    if (url.pathname === "/llms.txt") return responses[0];
    if (url.pathname === "/llms-full.txt") return responses[1];
    return { status: 404 };
  });
  const audit = () => withLocale("en", () => auditLlms(origin, "Fixture"));
  const statuses = files => files.map(file => [file.status, file.reason, file.findings[0].level]);
  const fallback = await audit();
  assert.deepEqual(statuses(fallback), [[200, "html-response", "FAIL"], [200, "html-response", "FAIL"]]);
  assert.equal(fallback[0].bytes, undefined);
  assert.ok(fallback[1].bytes > 0);
  assert.ok(fallback.every(file => !file.missing && file.hasTitle === undefined && file.samples.length === 0));
  responses = [
    { headers: { "content-type": "text/html", "cf-mitigated": "challenge" }, body: document },
    { headers: markdown, body: "<!-- before fragment -->\n<main>Markdown fragment</main>" },
  ];
  assert.deepEqual(statuses(await audit()), [[200, "access-challenge", "WARN"], [200, "html-fragment", "WARN"]]);
  assert.ok(!requests.includes("/not-a-markdown-link"));
});

test("link sampling is bounded and rejects an off-origin redirect before sending it", async t => {
  const visited = [];
  const { origin } = await startHttpFixture(t, url => {
    visited.push(url.pathname);
    if (url.pathname === "/llms.txt") return { headers: markdown, body: "# Falco\n\n## Guides\n" +
      Array.from({ length: 7 }, (_, i) => `- [Guide ${i}](/guide/${i})`).join("\n") + "\n- [External](http://127.0.0.1:1/external)" };
    if (url.pathname === "/llms-full.txt") return { headers: markdown, body: "# Falco\n\n[Same](/guide/0)" };
    if (url.pathname === "/guide/1") return { status: 302, headers: { location: "http://127.0.0.1:1/external" } };
    if (url.pathname === "/guide/2") return { status: 404 };
    return { status: 200 };
  });
  const [index, full] = await withLocale("en", () => auditLlms(origin, "Fixture"));
  assert.equal(index.internalLinkCount, 7);
  assert.deepEqual(index.samples.map(sample => sample.status), [200, null, 404, 200, 200]);
  assert.match(index.samples[1].error, /outside the allowed origin/);
  assert.equal(full.samples[0].status, 200);
  assert.equal(visited.filter(path => path === "/guide/0").length, 1);
  assert.ok(!visited.includes("/guide/5"));
});

test("warnings cover invalid MIME, missing H1, recommended size, and compressed hard limit", async t => {
  const { origin } = await startHttpFixture(t, url => url.pathname === "/llms.txt"
    ? { headers: { "content-type": "application/octet-stream" }, body: "x".repeat(65537) }
    : { headers: { ...markdown, "content-encoding": "gzip" }, body: gzipSync("x".repeat(2097153)) });
  const [index, full] = await withLocale("en", () => auditLlms(origin, "Fixture"));
  assert.deepEqual(index.findings.map(finding => finding.level), ["WARN", "WARN", "WARN", "INFO"]);
  assert.match(index.findings[1].detail, /64 KiB/);
  assert.equal(full.status, 200);
  assert.match(full.findings[0].detail, /audit limit/);
});

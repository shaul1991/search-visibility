import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeJsonLd } from "../skills/seo-orchestrator/scripts/structured-data.mjs";
import { checkJsonLd } from "../skills/seo-orchestrator/scripts/seo-check.mjs";
import { withLocale } from "../skills/seo-orchestrator/scripts/locale.mjs";
import { evaluatePageSnapshot } from "../extension/evaluator.mjs";
import { runWebAudit } from "../web/audit.mjs";

const event = { "@type": "Event", name: "Expo", startDate: "2026-12-04", location: { "@type": "Place", name: "Hall", address: "1 Road" } };
const blocks = {
  broken: '{"@type":"Event",',
  empty: "{}",
  graph: JSON.stringify({ "@context": "https://schema.org", "@graph": [{ "@type": "WebSite", name: "Site", url: "https://demo.example/" }, { "@id": "#ref" }] }),
  missing: JSON.stringify({ "@type": "Event", name: "Expo", startDate: "2026-12-04", location: { "@type": "Place", name: "Hall" } }),
  unsupported: JSON.stringify({ "@type": "https://schema.org/Product", name: "Thing" }),
};

test("syntax errors, empty objects, @graph nodes, missing required properties and unsupported types are distinct", () => {
  const { blocks: result } = analyzeJsonLd(Object.values(blocks));
  assert.deepEqual(result.map((block) => [block.state, block.level]), [
    ["syntax-error", "FAIL"], ["no-type", "WARN"], ["checked", "PASS"], ["missing-required", "FAIL"], ["unsupported", "INFO"],
  ]);
  assert.deepEqual(result[2].types, ["WebSite"]);
  assert.deepEqual(result[4].types, ["Product"]);
  const failed = result[3].checks.filter((check) => !check.ok && check.requirement === "required");
  assert.deepEqual(failed.map((check) => [check.property, check.source]), [["Event.location.address", "google"]]);
});

test("required and recommended properties are labelled by source for the existing feature checks", () => {
  const checks = (data) => analyzeJsonLd([JSON.stringify(data)]).blocks[0];
  const complete = checks(event);
  assert.equal(complete.state, "issues"); // image is recommended
  assert.deepEqual(complete.checks.filter((check) => !check.ok).map((check) => [check.property, check.requirement, check.level]),
    [["Event.eventStatus", "recommended", "INFO"], ["Event.image", "recommended", "WARN"]]);
  const crumbs = checks({ "@type": "BreadcrumbList", itemListElement: [{ name: "Docs" }, { "@type": "ListItem", position: 2, name: "API" }] });
  assert.deepEqual(crumbs.checks.filter((check) => !check.ok).map((check) => [check.property, check.source, check.level]),
    [["BreadcrumbList.position", "google", "WARN"], ["BreadcrumbList.item", "google", "WARN"]]);
  assert.equal(crumbs.state, "missing-required");
  assert.equal(checks({ "@type": "Organization", name: "Acme" }).state, "unsupported");
  const channel = checks({ "@type": "Organization", sameAs: ["https://x.example/a"] });
  assert.deepEqual(channel.checks.filter((check) => !check.ok).map((check) => [check.property, check.source]),
    [["Organization.name", "naver"], ["Organization.url", "naver"]]);
});

test("CLI, web and extension report each block and limit pass wording to checked properties", async () => {
  const rows = [];
  withLocale("en", () => checkJsonLd(Object.values(blocks), (level, channel, item, detail) => rows.push({ level, item, detail })));
  const find = (item) => rows.find((row) => row.item === item);
  assert.equal(find("JSON-LD #1").level, "FAIL");
  assert.deepEqual([find("JSON-LD #2").level, /no @type/.test(find("JSON-LD #2").detail)], ["WARN", true]);
  assert.match(find("JSON-LD coverage #3").detail, /Properties checked: WebSite\.name, WebSite\.url · Only these properties were checked, not rich result eligibility/);
  assert.equal(find("Event.location.address").level, "FAIL");
  assert.match(find("JSON-LD coverage #5").detail, /Type identified; detailed check not supported: Product/);

  const html = Object.values(blocks).map((block) => `<script type="application/ld+json">${block}</script>`).join("");
  const web = await runWebAudit("https://demo.example/", { lang: "en", fetchImpl: async (url) => (url === "https://demo.example/"
    ? new Response(`<html><head>${html}</head></html>`, { headers: { "content-type": "text/html" } }) : new Response("", { status: 404 })) });
  const extension = evaluatePageSnapshot({ url: "https://demo.example/", meta: {}, jsonLd: Object.values(blocks) }, "en");
  for (const report of [web, extension]) {
    const items = report.items.filter((item) => item.category === "structuredData");
    assert.deepEqual(items.map((item) => [item.label, item.level]),
      [["JSON-LD #1", "FAIL"], ["JSON-LD #2", "WARN"], ["JSON-LD #3", "PASS"], ["JSON-LD #4", "FAIL"], ["JSON-LD #5", "INFO"], ["Event regions", "INFO"]]);
    assert.match(items[1].detail, /no @type was identified/);
    assert.doesNotMatch(items.map((item) => item.detail).join(" "), /valid block/);
    assert.deepEqual(report.structuredData.blocks.map((block) => block.state), ["syntax-error", "no-type", "checked", "missing-required", "unsupported"]);
  }
});

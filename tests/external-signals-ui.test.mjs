import assert from "node:assert/strict";
import { test } from "node:test";
import { readExternalSignalFiles } from "../skills/seo-orchestrator/scripts/external-signals-ui.mjs";
import { mergeExternalSignals } from "../skills/seo-orchestrator/scripts/external-signals.mjs";
import { renderingEvidence } from "../skills/seo-orchestrator/scripts/rendering-evidence.mjs";

const target = "https://example.org/docs";
const staticHtml = "<body><div id='app'></div></body>";
const renderedHtml = "<head><title>Docs</title></head><body><h1>Documentation</h1></body>";
const file = text => ({ size: Buffer.byteLength(text), text: async () => text });
const report = {
  schemaVersion: 1, ai: { byEngine: [] },
  site: { pages: [{ target, finalUrl: target, renderingEvidence: renderingEvidence(staticHtml) }] },
};

test("browser file selections share external signal merge with inline local inputs", async () => {
  const gsc = `Page,Clicks,Impressions\n${target},14,600\n`;
  const ga4 = `Landing page,Sessions,Session source\n/docs,9,perplexity.ai\n`;
  const selected = await readExternalSignalFiles({
    report: file("\uFEFF" + JSON.stringify(report)), gsc: file(gsc), ga4: file(ga4),
    ga4Origin: "https://example.org", renderedUrl: target, renderedHtml: file(renderedHtml), staticHtml: file(staticHtml),
  });
  assert.deepEqual(mergeExternalSignals(selected), mergeExternalSignals({
    report, gsc, ga4, ga4Origin: "https://example.org", rendered: { url: target, html: renderedHtml, staticHtml },
  }));
  assert.equal(mergeExternalSignals(selected).externalSignals.rows[0].traffic.aiSessions, 9);
});

test("missing or oversized local files fail before parsing", async () => {
  await assert.rejects(readExternalSignalFiles({}), { code: "reportError" });
  await assert.rejects(readExternalSignalFiles({ report: file("bad") }), { code: "reportError" });
  await assert.rejects(readExternalSignalFiles({ report: file(JSON.stringify(report)), staticHtml: file(staticHtml) }), { code: "captureError" });
  const oversized = { size: 2 * 1024 * 1024 + 1, text: async () => assert.fail("must not read oversized HTML") };
  await assert.rejects(readExternalSignalFiles({ report: file(JSON.stringify(report)), renderedHtml: oversized }), { code: "size" });
});

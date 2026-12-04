import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../skills/seo-orchestrator/scripts/visibility.mjs", import.meta.url));
const execute = (cwd, ...args) => spawnSync(process.execPath, [cli, ...args, "--lang", "en"], { cwd, encoding: "utf8" });

test("v2 CLI aliases preserve the original report and create standalone HTML and CI workflow", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "visibility-v2-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, "site"));
  await writeFile(join(cwd, "site", "index.html"), '<html><head><title>Fixture</title></head><body><main>Fixture</main></body></html>');
  const audit = execute(cwd, "site", "--ci", "--fail-on", "warning", "--ci-format", "json", "--out", "before");
  assert.equal(audit.status, 1, audit.stderr);
  const gate = JSON.parse(audit.stdout);
  assert.equal(gate.minScore, 80);
  assert.equal(gate.score.ruleset, "ci-local-rules-v1");
  assert.equal(gate.severity, "warning");
  assert.deepEqual(JSON.parse(await readFile(join(cwd, "before", "report.json"), "utf8")).ciGate, gate);
  const annotated = execute(cwd, "site", "--ci-format", "github-annotations", "--out", "other");
  assert.equal(annotated.status, 1, annotated.stderr);
  assert.match(annotated.stdout, /::error::CI score below minimum/);
  assert.match(annotated.stdout, /::error file=site\/index\.html::/);
  assert.equal(execute(cwd, "before/report.json", "--html").status, 0);
  assert.match(await readFile(join(cwd, "report.html"), "utf8"), /Content-Security-Policy/);
  assert.equal(execute(cwd, "--compare", "before/report.json", "other/report.json", "--html").status, 0);
  assert.match(await readFile(join(cwd, "comparison.html"), "utf8"), /comparison/i);
  assert.equal(execute(cwd, "--init-ci").status, 0);
  const workflow = join(cwd, ".github", "workflows", "search-visibility.yml");
  assert.match(await readFile(workflow, "utf8"), /\$\{\{ vars\.SEARCH_VISIBILITY_URL \}\}/);
  assert.equal(execute(cwd, "--init-ci").status, 2);
  const generation = execute(cwd, "site", "--generate", "--format", "llms", "--site-url", "https://example.org/");
  assert.equal(generation.status, 0, generation.stderr);
  assert.match(await readFile(join(cwd, "search-visibility-patches", "llms.txt"), "utf8"), /# Fixture/);
});

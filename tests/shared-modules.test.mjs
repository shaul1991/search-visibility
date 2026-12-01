import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, relative, resolve } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8");
const SHARED = ["robots.mjs", "index-status.mjs", "structured-data.mjs", "hreflang.mjs", "link-header.mjs", "canonical.mjs"];

// 상대 경로 import를 따라간다.
function imports(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const [, specifier] of read(entry).matchAll(/^(?:import|export)[^;]*?from\s+"([^"]+)";/gms)) {
    if (specifier.startsWith(".")) imports(relative(root, resolve(root, dirname(entry), specifier)), seen);
    else assert.ok(!entry.startsWith("extension/"), `${entry} imports ${specifier}, which the browser cannot load`);
  }
  return seen;
}

test("the standalone extension holds identical copies of the shared modules and loads only its own files", () => {
  for (const name of SHARED) {
    assert.equal(read(`extension/${name}`), read(`skills/seo-orchestrator/scripts/${name}`), `${name}: run npm run sync:extension`);
  }
  for (const entry of ["extension/popup.mjs", "extension/background.mjs"]) {
    for (const file of imports(entry)) assert.match(file, /^extension\/[^/]+\.mjs$/);
  }
  assert.deepEqual([...read("scripts/sync-extension.mjs").match(/SHARED_MODULES = \[(.*?)\]/)[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]), SHARED);
});

test("web deployment triggers include every module the Worker bundles", () => {
  const workflow = read(".github/workflows/deploy-web.yml");
  for (const file of imports("web/worker.mjs")) {
    assert.ok(file.startsWith("web/") || workflow.includes(`- "${file}"`), `deploy-web.yml paths are missing ${file}`);
  }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import worker from "../web/worker.mjs";

const LOCALES = ["en", "es", "ja", "ko", "zh"];

// 객체 리터럴 원문을 격리된 컨텍스트에서 평가한다.
function literal(source, start, end) {
  const from = source.indexOf(start);
  assert.ok(from >= 0, start);
  const body = source.slice(from + start.length - 1, source.indexOf(end, from) + end.length - 1);
  return vm.runInNewContext(`(${body})`);
}
const keys = (value, prefix = "") => Object.entries(value).flatMap(([key, entry]) =>
  (entry && typeof entry === "object" && !Array.isArray(entry) ? keys(entry, `${prefix}${key}.`) : [prefix + key])).sort();

function assertSameKeys(table, name) {
  assert.deepEqual(Object.keys(table).sort(), LOCALES, name);
  for (const locale of LOCALES) {
    assert.deepEqual(keys(table[locale]), keys(table.en), `${name} ${locale}`);
    for (const key of keys(table[locale])) {
      const value = key.split(".").reduce((node, part) => node[part], table[locale]);
      assert.ok(Array.isArray(value) || String(value).length > 0, `${name} ${locale} ${key}`);
    }
  }
}

test("web copy, AI prompt strings, extension UI and extension prompt keep all five locales in sync", async () => {
  const html = await (await worker.fetch(new Request("https://visibility.example/"), {}, {})).text();
  assertSameKeys(literal(html, "const COPY = {", "\n    };"), "web COPY");
  const popup = readFileSync(new URL("../extension/popup.mjs", import.meta.url), "utf8");
  assertSameKeys(literal(popup, "const UI = {", "\n};"), "extension UI");
  for (const [source, start, end, name] of [
    [html, "const P = {", "\n      };", "web prompt"],
    [readFileSync(new URL("../extension/evaluator.mjs", import.meta.url), "utf8"), "const P = {", "\n  };", "extension prompt"],
  ]) {
    // 프롬프트 문구는 보고서 값을 이어 붙이므로 키 목록만 비교한다.
    const from = source.indexOf(start);
    const body = source.slice(from, source.indexOf(end, from));
    const byLocale = Object.fromEntries([...body.matchAll(/^ +(en|ko|ja|es|zh): \{\n([\s\S]*?)\n +\},?$/gm)]
      .map(([, locale, block]) => [locale, [...block.matchAll(/^ +([a-zA-Z]+):/gm)].map((match) => match[1]).sort()]));
    assert.deepEqual(Object.keys(byLocale).sort(), LOCALES, name);
    for (const locale of LOCALES) assert.deepEqual(byLocale[locale], byLocale.en, `${name} ${locale}`);
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import worker from "../web/worker.mjs";
import { usageClient } from "../web/usage.mjs";
import { openPage, inlineScript, fixtureReport } from "../scripts/check-web-page.mjs";

const origin = "https://search-visibility.js.org";
const api = "https://search-visibility-web.shaul1991.workers.dev/api/usage";
const visitor = randomUUID();
const id = randomUUID();
globalThis.crypto ??= webcrypto;
function post(body, env, headers = {}) {
  return worker.fetch(new Request(api, { method: "POST", headers: {
    Origin: origin, "Content-Length": String(body.length), "User-Agent": "Mozilla/5.0", ...headers,
  }, body }), env, {});
}

test("usage endpoint accepts only the small, closed event format and never binds raw visitor data", async () => {
  const writes = [];
  const env = { USAGE_DB: { prepare: () => ({ bind: (...values) => ({ run: () => writes.push(values) }) }) } };
  const body = ["visit", visitor, id].join(":");
  for (const [headers, status] of [[{ Origin: "https://bad.example" }, 403], [{ DNT: "1" }, 204],
    [{ "Sec-GPC": "1" }, 204], [{ "User-Agent": "Googlebot" }, 204], [{ "Content-Length": "900" }, 400]]) {
    assert.equal((await post(body, env, headers)).status, status);
  }
  for (const bad of [body + ":url", body.replace("visit", "read"), body.replace(id, "invalid")]) {
    assert.equal((await post(bad, env)).status, 400);
  }
  assert.equal((await post(body, { ...env, USAGE_LIMIT: { limit: () => ({ success: false }) } })).status, 429);
  assert.equal((await post(body, {})).status, 503);
  assert.equal((await worker.fetch(new Request(api), env)).status, 405);
  assert.equal(writes.length, 0);
  const response = await post(body, env);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal(response.status, 204);
  assert.match(writes[0][1], /^[a-f0-9]{64}$/);
  assert.deepEqual([writes[0][0], writes[0][2]], [id, "visit"]);
});

test("opt-in, browser privacy preferences, trusted GitHub clicks, expiry and revocation", () => {
  const state = new Map(), events = [], listeners = {};
  function load(navigator = {}, search = "") {
    const toggle = { addEventListener: (_, cb) => { toggle.change = cb; } };
    const link = { addEventListener: (kind, cb) => { listeners[kind] = cb; } };
    vm.runInNewContext("(" + usageClient.toString() + ")()", {
      document: { getElementById: () => toggle, querySelectorAll: () => [link] },
      localStorage: { getItem: k => state.get(k) ?? null, setItem: (k,v) => state.set(k,v), removeItem: k => state.delete(k) },
      location: { origin, search }, URLSearchParams, navigator, crypto: webcrypto,
      fetch: async (url, options) => events.push({url, ...options}),
    });
    return toggle;
  }
  const first = load();
  assert.equal(state.size, 0);
  first.checked = true;
  first.change();
  for (const prefs of [{ webdriver: true }, { globalPrivacyControl: true }, { doNotTrack: "1" }]) load(prefs);
  load({}, "?metrics=off");
  assert.equal(events.length, 1);
  const next = load();
  listeners.click({ isTrusted: false, button: 0 });
  listeners.click({ isTrusted: true, button: 0 });
  assert.deepEqual(events.map(e => e.body.split(":")[0]), ["visit", "visit", "github"]);
  assert.equal(new Set(events.map(e => e.body.split(":")[1])).size, 1);
  for (const event of events) {
    assert.equal(event.url, api);
    assert.equal(event.credentials, "omit");
    assert.equal(event.referrerPolicy, "no-referrer");
  }
  next.checked = false;
  next.change();
  assert.equal(state.size, 0);
  state.set("sv_usage_v1", JSON.stringify({ until: 1, id }));
  assert.equal(load().checked, false);
  assert.equal(state.size, 0);
});

test("served checklist counts manual outcomes, exports and only successful prompt copies", async () => {
  const html = await (await worker.fetch(new Request(origin), {})).text();
  const { context, elements } = openPage(inlineScript(html), "?lang=ko", { writeText: async () => {} });
  const events = [];
  const report = await fixtureReport();
  report.finalUrl = "https://demo.org/?secret=private";
  context.crypto = webcrypto;
  context.fetch = async (url, opts) => {
    if (opts?.body) { events.push(opts.body); return; }
    return { ok: true, json: async () => report };
  };
  const toggle = elements.get("usage-opt");
  toggle.checked = true;
  toggle.listeners.change();
  await context.runAudit("https://example.org", false, true);
  await context.runAudit(report.finalUrl);
  await context.runAudit(report.finalUrl, false, true);
  const click = id => elements.get(id).listeners.click({ currentTarget: elements.get(id) });
  await click("download-json-btn");
  await click("download-html-btn");
  await click("copy-prompt-btn");
  context.navigator.clipboard.writeText = async () => { throw new Error("denied"); };
  await click("copy-prompt-btn");
  context.fetch = async (_, opts) => { if (opts?.body) events.push(opts.body); else throw new Error("offline"); };
  await context.runAudit(report.finalUrl, false, true);
  assert.deepEqual(events.map(e => e.split(":")[0]), ["visit","start","complete","json","html","prompt","start","failed"]);
  assert.equal(events[1].split(":")[2], events[2].split(":")[2]);
  assert.doesNotMatch(events.join(" "), /private|demo.org/);
});

test("D1 SQL deduplicates attempts, calculates rates, expires old rows", async t => {
  if (!process.getBuiltinModule?.("node:sqlite")) return t.skip("SQLite requires modern Node");
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  const sql = file => readFileSync(new URL("../web/" + file, import.meta.url), "utf8");
  db.exec(sql("migrations/0001_usage.sql"));
  const env = { USAGE_DB: { prepare: s => ({ bind: (...args) => ({ run: () => db.prepare(s).run(...args) }), run: () => db.exec(s) }) } };
  const report = () => db.prepare(sql("usage-report.sql")).get();
  assert.equal(report().completion_pct, null);
  for (const kind of ["complete","start","failed","complete"]) await post([kind,visitor,id].join(":"),env);
  for (const kind of ["github","github","failed","json","html","prompt"]) await post([kind,visitor,randomUUID()].join(":"),env);
  db.exec("INSERT INTO usage_events VALUES ('old',date('now','-30 days'),'gone','visit'), ('v',date('now','-1 day'),'second','visit'), ('v2',date('now'),'second','visit')");
  await worker.scheduled({}, env);
  assert.equal(db.prepare("SELECT count(*) n FROM usage_events WHERE event_id='old'").get().n,0);
  assert.deepEqual({...report()}, { browsers:2, returning_browsers:1, return_pct:50, audit_browsers:1, audits:2, completed:1, failed:1, completion_pct:50, json_downloads:1, html_downloads:1, prompt_copies:1, github_clicks:2, github_browsers:1, github_pct:50 });
  db.close();
});

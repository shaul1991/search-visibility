import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDiscordPayload,
  buildSlackPayload,
  buildTelegramPayload,
  sendNotifications,
  shouldSendNotification,
  summarizeReportForNotification,
} from "../skills/seo-orchestrator/scripts/notify.mjs";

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

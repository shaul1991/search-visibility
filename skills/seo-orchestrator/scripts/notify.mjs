import { t, withLocale } from "./locale.mjs";
import { changeLines, compareForNotification, pageLine, unreadPageErrors } from "./notify-changes.mjs";

const NOTIFY_TIMEOUT_MS = 10_000;

export function summarizeReportForNotification(report) {
  const pages = report?.site?.pages || [];
  let fail = 0;
  let warn = 0;
  let info = 0;
  for (const page of pages) {
    for (const item of page.results || []) {
      if (item.level === "FAIL") fail += 1;
      else if (item.level === "WARN") warn += 1;
      else if (item.level === "INFO") info += 1;
    }
  }
  // 접속 실패처럼 결과 없이 끝난 페이지와 읽지 못한 --crawl 시작 페이지도 FAIL에 더한다.
  const unreadPages = [...unreadPageErrors(report).keys()];
  fail += unreadPages.length;
  // 사이트맵 읽기 실패는 페이지 결과에 없으므로 따로 세어 FAIL에 더한다. --crawl의 실패는 crawl.sitemap에 있다.
  const sitemapErrors = [report?.site, report?.site?.crawl?.sitemap]
    .reduce((sum, source) => sum + (source?.sitemapsFailed ?? source?.discoveryErrors?.length ?? 0), 0);
  fail += sitemapErrors;
  const brokenLinks = report?.site?.crawl?.brokenLinks?.length || 0;
  const orphanPages = report?.site?.crawl?.orphanPages?.length || 0;
  const aiTotal = report?.ai?.total || 0;
  const mentionRate = typeof report?.ai?.mentionRate === "number" ? Math.round(report.ai.mentionRate * 1000) / 10 : null;
  const citationRate = typeof report?.ai?.citationRate === "number" ? Math.round(report.ai.citationRate * 1000) / 10 : null;
  const target = report?.brand || pages[0]?.target || report?.site?.crawl?.start || "Search Visibility";

  return {
    target,
    pages: pages.length,
    fail,
    warn,
    info,
    unreadPages,
    sitemapErrors,
    brokenLinks,
    orphanPages,
    aiTotal,
    mentionRate,
    citationRate,
    generatedAt: report?.generatedAt || new Date().toISOString(),
  };
}

export function shouldSendNotification(summary, notifyOn = "always") {
  const mode = String(notifyOn || "always").toLowerCase();
  if (mode === "fail") return summary.fail > 0 || summary.brokenLinks > 0;
  if (mode === "warn") return summary.fail > 0 || summary.warn > 0 || summary.brokenLinks > 0;
  return true;
}

// 점검한 사이트에서 온 글자가 Slack 멘션·링크나 Discord 서식으로 바뀌지 않게 한다.
const escapeSlack = value => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// 주소에 백슬래시를 넣으면 Discord의 자동 링크가 끊긴다.
const escapeDiscord = (value, isTarget) => (isTarget && /^https?:/i.test(value) ? value : value.replace(/[\\`*_~|[\]()<>#]/g, "\\$&"));

export function formatSummaryLines(summary, locale = "ko", escape) {
  return withLocale(locale === "en" ? "en" : "ko", () => {
    const statusIcon = summary.fail > 0 || summary.brokenLinks > 0 ? "🔴" : summary.warn > 0 ? "🟡" : "🟢";
    const title = `${statusIcon} Search Visibility · ${summary.target}`;
    const lines = [
      t(
        `페이지 ${summary.pages}개 · FAIL ${summary.fail} · WARN ${summary.warn} · INFO ${summary.info}`,
        `Pages: ${summary.pages} · FAIL ${summary.fail} · WARN ${summary.warn} · INFO ${summary.info}`
      ),
    ];
    // 지난 결과와 비교하면 changeLines가 읽지 못한 페이지를 모두 알린다.
    if (summary.unreadPages?.length && (!summary.changes || summary.changes.notCompared)) {
      const count = summary.unreadPages.length;
      lines.push(pageLine(t(`읽지 못한 페이지 ${count}개(FAIL에 포함)`, `Pages that could not be read: ${count} (included in FAIL)`), summary.unreadPages, escape));
    }
    if (summary.sitemapErrors > 0) {
      lines.push(t(`사이트맵 읽기 실패 ${summary.sitemapErrors}건(FAIL에 포함)`, `Sitemaps that could not be read: ${summary.sitemapErrors} (included in FAIL)`));
    }
    if (summary.brokenLinks > 0 || summary.orphanPages > 0) {
      lines.push(
        t(
          `내부 링크 크롤링: 깨진 링크 ${summary.brokenLinks} · 고아 페이지 ${summary.orphanPages}`,
          `Internal crawl: ${summary.brokenLinks} broken links · ${summary.orphanPages} orphan pages`
        )
      );
    }
    if (summary.aiTotal > 0) {
      lines.push(
        t(
          `AI 관측 ${summary.aiTotal}건 · 언급률 ${summary.mentionRate ?? "-"}% · 인용률 ${summary.citationRate ?? "-"}%`,
          `AI observations: ${summary.aiTotal} · Mention ${summary.mentionRate ?? "-"}% · Citation ${summary.citationRate ?? "-"}%`
        )
      );
    }
    if (summary.changes) lines.push(...changeLines(summary.changes, escape));
    return { title, body: lines.join("\n") };
  });
}

export function buildDiscordPayload(summary, locale = "ko") {
  const { title, body } = formatSummaryLines(summary, locale, escapeDiscord);
  const color = summary.fail > 0 || summary.brokenLinks > 0 ? 0xdc2626 : summary.warn > 0 ? 0xd97706 : 0x16a34a;
  return {
    embeds: [
      {
        title,
        description: body,
        color,
        timestamp: summary.generatedAt,
        footer: { text: "shaul1991/search-visibility" },
      },
    ],
  };
}

export function buildSlackPayload(summary, locale = "ko") {
  const { title, body } = formatSummaryLines(summary, locale, escapeSlack);
  return {
    text: `${title}\n${body}`,
    blocks: [
      { type: "header", text: { type: "plain_text", text: title.slice(0, 150) } },
      { type: "section", text: { type: "mrkdwn", text: body } },
    ],
  };
}

export function buildTelegramPayload(summary, locale = "ko", chatId) {
  const { title, body } = formatSummaryLines(summary, locale);
  return {
    chat_id: String(chatId),
    text: `${title}\n\n${body}`,
    disable_web_page_preview: true,
  };
}

function validateWebhookUrl(rawUrl, channel) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid ${channel} webhook URL`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`${channel} webhook URL must use http or https`);
  }
  return parsed.href;
}

function parseTelegramSpec(spec, envToken, envChatId) {
  if (spec) {
    const lastColon = spec.lastIndexOf(":");
    if (lastColon === -1) throw new Error("Telegram notification must be formatted as <botToken>:<chatId>");
    const token = spec.slice(0, lastColon).trim();
    const chatId = spec.slice(lastColon + 1).trim();
    if (!token || !chatId) throw new Error("Telegram notification requires both botToken and chatId");
    return { token, chatId };
  }
  if (envToken && envChatId) return { token: envToken.trim(), chatId: envChatId.trim() };
  return null;
}

async function postJson(url, payload, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NOTIFY_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return { ok: res.ok, status: res.status };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendNotifications(report, options = {}, fetchImpl = fetch) {
  const locale = options.locale === "en" ? "en" : "ko";
  const summary = summarizeReportForNotification(report);
  if (options.baseline) summary.changes = withLocale(locale, () => compareForNotification(options.baseline, report));
  const notifyOn = options.notifyOn || "always";

  const targets = [];
  if (options.discord) {
    targets.push({
      channel: "discord",
      url: validateWebhookUrl(options.discord, "Discord"),
      payload: buildDiscordPayload(summary, locale),
    });
  }
  if (options.slack) {
    targets.push({
      channel: "slack",
      url: validateWebhookUrl(options.slack, "Slack"),
      payload: buildSlackPayload(summary, locale),
    });
  }
  const telegram = parseTelegramSpec(options.telegram, options.telegramBotToken, options.telegramChatId);
  if (telegram) {
    targets.push({
      channel: "telegram",
      url: `https://api.telegram.org/bot${encodeURIComponent(telegram.token)}/sendMessage`,
      payload: buildTelegramPayload(summary, locale, telegram.chatId),
    });
  }

  if (targets.length === 0) return { skipped: true, reason: "no-channels", results: [] };
  if (!shouldSendNotification(summary, notifyOn)) return { skipped: true, reason: `notify-on:${notifyOn}`, results: [] };

  const results = await Promise.all(
    targets.map(async (target) => {
      try {
        const res = await postJson(target.url, target.payload, fetchImpl);
        return { channel: target.channel, ok: res.ok, status: res.status };
      } catch (err) {
        return { channel: target.channel, ok: false, status: null, error: err instanceof Error ? err.message : String(err) };
      }
    })
  );
  return { skipped: false, results };
}

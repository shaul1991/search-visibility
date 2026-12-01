import { fetchResource } from "./fetch-page.mjs";
import { parseHtml } from "./html.mjs";
import { t } from "./locale.mjs";
import { robotsAllowsPath, UA } from "./seo-check.mjs";
import { discoverCrawlSitemaps } from "./site-audit.mjs";

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const MAX_HOPS = 5;
const MAX_BYTES = 2 * 1024 * 1024;

function httpUrl(raw, base) {
  try {
    const url = new URL(raw, base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

export function crawlLimit(enabled, raw) {
  if (!enabled && raw === undefined) return undefined;
  if (!enabled) throw new Error(t("--max-pages에는 --crawl이 필요합니다.", "--max-pages requires --crawl."));
  const limit = raw === undefined ? 40 : Number(raw);
  if ((raw !== undefined && !/^\d+$/.test(raw)) || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error(t("--max-pages는 1~100 사이 정수여야 합니다.", "--max-pages must be an integer from 1 to 100."));
  }
  return limit;
}

export async function crawlSite(start, maxPages, { sitemap } = {}) {
  const seed = typeof start === "string" && /^https?:\/\//i.test(start) && httpUrl(start);
  if (!seed) throw new Error(t("--crawl에는 HTTP(S) 시작 URL이 필요합니다.", "--crawl requires an HTTP(S) start URL."));
  const origin = seed.origin;
  const explicit = sitemap === undefined ? null : httpUrl(sitemap);
  if (sitemap !== undefined && explicit?.origin !== origin) {
    throw new Error(t("크롤링 사이트맵은 시작 URL과 출처가 같아야 합니다.", "The crawl sitemap must share the start URL's origin."));
  }

  const deadline = Date.now() + 60_000;
  const request = (url, options = {}) => fetchResource(url, UA, {
    allowedOrigin: origin, maxBytes: MAX_BYTES,
    signal: AbortSignal.timeout(Math.max(1, Math.min(5000, deadline - Date.now()))), ...options,
  });
  const report = {
    start: seed.href, startStatus: null, maxPages, visited: [], truncated: false, blocked: [],
    brokenLinks: [], redirectChains: [], orphanPages: [], errors: [],
    sitemap: { sitemapsRead: 0, truncated: false, discoveryErrors: [], warnings: [] },
    orphanCheckComplete: false,
  };
  let robots = "", robotsAvailable = false;
  const robotsUrl = new URL("/robots.txt", seed);
  try {
    const { status, bytes } = await request(robotsUrl);
    if (status >= 200 && status < 300) robots = new TextDecoder().decode(bytes);
    else if (![404, 410].includes(status)) throw new Error(`HTTP ${status}`);
    robotsAvailable = true;
  } catch (error) {
    report.errors.push({ url: robotsUrl.href, error: error.message });
  }
  const allowsPath = robotsAllowsPath(robots, UA.split("/")[0]);
  const allowRequest = url => robotsAvailable && url.origin === origin && allowsPath(url.pathname + url.search);
  if (!robotsAvailable) return { report, allowRequest, origin };

  let seedPage;
  let sitemapHreflang;
  const reachable = new Set();
  const blocked = new Set();
  const parsed = new Set();
  const queued = new Set([seed.href]);
  const queue = [seed.href];
  const sources = new Map();
  const responses = new Map();
  const terminal = new Map();
  const isHtml = ({ status, headers }) =>
    status >= 200 && status < 300 && /^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(headers["content-type"] ?? "");

  while (queue.length && report.visited.length < maxPages && Date.now() < deadline) {
    const entry = queue.shift();
    const chain = [];
    const seen = new Set();
    let url = new URL(entry);
    let issue;
    while (url?.origin === origin && Date.now() < deadline) {
      if (!allowRequest(url)) {
        blocked.add(url.href);
        issue = "blocked";
        break;
      }
      if (seen.has(url.href) || chain.length > MAX_HOPS) {
        issue = seen.has(url.href) ? "loop" : "limit";
        break;
      }
      seen.add(url.href);
      reachable.add(url.href);
      let response;
      try {
        if (!responses.has(url.href)) responses.set(url.href, await request(url, { followRedirects: false, readBody: isHtml }));
        response = responses.get(url.href);
      } catch (error) {
        report.errors.push({ url: url.href, error: error.message });
        break;
      }
      const { status, headers, bytes } = response;
      chain.push({ url: url.href, status });
      if (REDIRECTS.has(status) && headers.location) {
        url = httpUrl(headers.location, url);
        if (url?.origin !== origin) issue = url ? "external" : "invalid";
        continue;
      }
      terminal.set(entry, { url: entry, finalUrl: url.href, status });
      if (entry === seed.href && bytes) {
        seedPage = { ...response, chain: [...chain], html: new TextDecoder().decode(bytes) };
      }
      if (bytes?.length && !parsed.has(url.href)) {
        parsed.add(url.href);
        const { anchors, baseHref } = parseHtml(new TextDecoder().decode(bytes));
        const base = baseHref === null ? url : httpUrl(baseHref, url);
        if (base) for (const href of anchors) {
          const link = httpUrl(href, base);
          if (link?.origin !== origin) continue;
          if (!allowRequest(link)) {
            if (blocked.size < maxPages) blocked.add(link.href);
            continue;
          }
          // Retain source URLs for queued targets without storing an unbounded frontier.
          if (!queued.has(link.href)) {
            if (queued.size >= maxPages) {
              if (!reachable.has(link.href)) report.truncated = true;
              continue;
            }
            queued.add(link.href);
            queue.push(link.href);
          }
          if (!sources.has(link.href)) sources.set(link.href, new Set());
          sources.get(link.href).add(url.href);
        }
      }
      delete response.bytes;
      break;
    }
    if (chain.length) report.visited.push(entry);
    const hops = chain.length - (terminal.has(entry) ? 1 : 0);
    if (hops >= 2 || issue === "loop" || issue === "limit") {
      report.redirectChains.push({ url: entry, chain, issue: issue ?? null, destination: url?.href ?? null });
    }
  }
  report.truncated ||= queue.length > 0 || Date.now() >= deadline;
  report.blocked = [...blocked];
  report.brokenLinks = [...terminal.values()].filter(({ url, status }) => sources.has(url) && status >= 400 && status <= 599);
  report.startStatus = terminal.get(seed.href)?.status ?? null;
  for (const finding of [...report.brokenLinks, ...report.redirectChains]) {
    finding.sources = [...(sources.get(finding.url) ?? [])];
  }

  const declared = [...robots.matchAll(/^\s*sitemap[ \t]*:[ \t]*([^#\r\n]+)/gim)]
    .map(([, raw]) => httpUrl(raw.trim())).filter(url => url?.origin === origin);
  const roots = explicit ? [explicit] : declared.length ? declared : [new URL("/sitemap.xml", seed)];
  if (Date.now() < deadline) {
    const { urls, hreflang, ...metadata } = await discoverCrawlSitemaps(roots, {
      allowRequest, optionalMissing: !explicit && !declared.length,
      signal: AbortSignal.timeout(Math.max(1, Math.min(10_000, deadline - Date.now()))),
    });
    report.sitemap = metadata;
    sitemapHreflang = hreflang;
    report.orphanCheckComplete = !!seedPage && !!metadata.sitemapsRead && !metadata.truncated && !metadata.discoveryErrors.length &&
      !report.truncated && !report.errors.length && !report.redirectChains.some(chain => chain.issue === "limit");
    if (report.orphanCheckComplete) report.orphanPages = urls.filter(url => !reachable.has(url) && allowRequest(new URL(url)));
  }
  return { report, allowRequest, origin, seedPage, hreflang: sitemapHreflang };
}

export function crawlSummary(report) {
  const { visited, brokenLinks, redirectChains, orphanPages, orphanCheckComplete } = report;
  const orphans = orphanCheckComplete ? orphanPages.length : t("판정 보류", "not assessed");
  return t(
    `내부 링크 크롤링 · 방문 ${visited.length} · 깨진 링크 ${brokenLinks.length} · 리다이렉트 체인·루프 ${redirectChains.length} · 고아 페이지 ${orphans}`,
    `Internal link crawl · Visited ${visited.length} · Broken links ${brokenLinks.length} · Redirect chains and loops ${redirectChains.length} · Orphan pages ${orphans}`,
  );
}

export function crawlLines(report) {
  const rows = [crawlSummary(report)];
  if (report.startStatus != null) rows.push(`${report.start} · HTTP ${report.startStatus}`);
  if (report.truncated) rows.push(t("크롤링 한도에 도달했습니다.", "Crawl limit reached."));
  for (const url of report.blocked) rows.push(t("robots.txt 차단", "Blocked by robots.txt") + ` · ${url}`);
  for (const { url, status, finalUrl, sources } of report.brokenLinks) {
    rows.push(t("깨진 링크", "Broken link") + ` · HTTP ${status} · ${url}${url === finalUrl ? "" : ` → ${finalUrl}`} · ${sources.join(", ")}`);
  }
  const reasons = {
    loop: t("루프", "Loop"), limit: t("홉 한도", "Hop limit"), blocked: t("robots.txt 차단", "Blocked by robots.txt"),
    external: t("다른 출처", "Off-origin"), invalid: t("잘못된 주소", "Invalid URL"),
  };
  for (const { chain, issue, destination } of report.redirectChains) {
    const steps = chain.map(({ status, url }) => `${status} ${url}`);
    if (issue && destination) steps.push(destination);
    rows.push(t("리다이렉트", "Redirect") + ` · ${steps.join(" → ")}${issue ? ` · ${reasons[issue]}` : ""}`);
  }
  for (const url of report.orphanPages) rows.push(t("고아 페이지", "Orphan page") + ` · ${url}`);
  for (const { url, error } of report.errors) rows.push(`${url} · ${error}`);
  for (const warning of report.sitemap.warnings) rows.push(warning);
  return rows;
}

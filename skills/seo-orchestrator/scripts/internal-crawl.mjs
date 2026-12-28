import { fetchResource } from "./fetch-page.mjs";
import { canonicalDeclarations, parseHtml } from "./html.mjs";
import { currentLocale, t } from "./locale.mjs";
import { crawlHelp, crawlLines, crawlSummary } from "./crawl-report.mjs";
import { CRAWLERS, evaluateRobots, robotsPathFor } from "./robots.mjs";
import { checkCiRules, checkNoindex } from "./ci-gate.mjs";
import { indexingRules, indexingStatus } from "./index-status.mjs";
import { parseLinkHeader } from "./link-header.mjs";
import { fetchRobots, UA } from "./seo-check.mjs";
import { discoverCrawlSitemaps, sortDeclaredSitemaps } from "./site-audit.mjs";
import { renderingEvidence } from "./rendering-evidence.mjs";
import { describePageAccess, pageAccessIssue } from "./page-access.mjs";

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const MAX_HOPS = 5;
const MAX_BYTES = 2 * 1024 * 1024;
const AI_SEARCH_AGENTS = CRAWLERS.filter(({ role }) => role === "ai-search").map(({ agent }) => agent);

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

export async function crawlSite(start, maxPages, { sitemap, onPage, expectIndexable = true, intentionallyExcluded = [] } = {}) {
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
    sitemap: { sitemapsRead: 0, sitemapsFailed: 0, truncated: false, discoveryErrors: [], warnings: [] },
    orphanCheckComplete: false, topology: [], readiness: [],
    checkHelp: crawlHelp(),
  };
  const robots = await fetchRobots(seed, { signal: AbortSignal.timeout(Math.max(1, Math.min(5000, deadline - Date.now()))) });
  // 429를 제외한 4xx는 파일 없음(제한 없음)이다. 429·5xx·네트워크 실패처럼 규칙을 읽지 못하면 크롤링하지 않는다.
  const robotsAvailable = ["read", "no-file"].includes(robots.fetch.state);
  if (!robotsAvailable) {
    const { url, status, error } = robots.fetch;
    report.errors.push({ url, error: status ? `HTTP ${status}` : error });
  }
  const allowsPath = path => evaluateRobots(robots, UA.split("/")[0], path).decision !== "blocked";
  const allowRequest = url => robotsAvailable && url.origin === origin && allowsPath(url.pathname + url.search);
  if (!robotsAvailable) return { report, allowRequest, origin, robots };

  let seedPage;
  let sitemapHreflang;
  const reachable = new Set();
  const blocked = new Set();
  const parsed = new Set();
  const queued = new Set([seed.href]);
  const queue = [seed.href];
  const parents = new Map();
  const exclusions = new Set(intentionallyExcluded.map(value => httpUrl(value)?.href).filter(Boolean));
  const exclusionDestinations = new Map();
  const sources = new Map();
  const responses = new Map();
  const terminal = new Map();
  const canReadHtml = ({ status, headers }) =>
    !pageAccessIssue({ httpStatus: status, cfMitigated: headers["cf-mitigated"] }) &&
    /^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(headers["content-type"] ?? "");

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
        if (!responses.has(url.href)) responses.set(url.href, await request(url, { followRedirects: false, readBody: canReadHtml }));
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
      const html = bytes ? new TextDecoder().decode(bytes) : undefined;
      const pageAccess = pageAccessIssue({
        httpStatus: status, cfMitigated: headers["cf-mitigated"], emptyBody: html !== undefined && !html.trim(),
      });
      if (pageAccess && pageAccess.reason !== "page-http-error" && (entry === seed.href || html !== undefined || pageAccess.reason === "page-access-challenge")) {
        report.errors.push({ url: url.href, error: describePageAccess(pageAccess, currentLocale()) });
      }
      if (!pageAccess && html !== undefined && entry === seed.href) {
        seedPage = { ...response, chain: [...chain], html };
      }
      if (!pageAccess && html !== undefined && !parsed.has(url.href)) {
        parsed.add(url.href);
        const page = parseHtml(html);
        const { anchors, baseHref } = page;
        const indexing = indexingStatus({
          rules: indexingRules(page.metaTags, response.robotsHeaders),
          intent: expectIndexable,
          httpStatus: status,
        });
        const canonical = canonicalDeclarations(page, url.href, parseLinkHeader(response.linkHeaders, url.href));
        const crawlers = AI_SEARCH_AGENTS.map(agent => ({
          agent, ...evaluateRobots(robots, agent, robotsPathFor(url)),
        }));
        report.readiness.push({ url: url.href, checks: checkCiRules({ indexing, canonical, crawlers }),
          renderingEvidence: renderingEvidence(html, { parsed: page }) });
        onPage?.({ url: url.href, html, parsed: page, robotsHeaders: response.robotsHeaders, linkHeaders: response.linkHeaders });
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
            parents.set(link.href, { parent: entry, via: url.href });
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
    const result = terminal.get(entry);
    // Include intermediate hops even when another link already supplied the final HTML.
    if (result && parsed.has(result.finalUrl)) {
      for (const hop of chain) {
        if (exclusions.has(hop.url)) exclusionDestinations.set(hop.url, result.finalUrl);
      }
    }
    report.topology.push({ url: entry, parent: null, ...parents.get(entry), status: result?.status ?? null, finalUrl: result?.finalUrl ?? null });
    const hops = chain.length - (terminal.has(entry) ? 1 : 0);
    if (hops >= 2 || issue === "loop" || issue === "limit") {
      report.redirectChains.push({ url: entry, chain, issue: issue ?? null, destination: url?.href ?? null });
    }
  }
  // An excluded alias may be encountered after its destination has already been parsed.
  // Apply the intent once all observed redirect destinations are known.
  const excludedFinals = new Set(exclusionDestinations.values());
  for (const page of report.readiness) {
    if (excludedFinals.has(page.url)) page.checks.noindex = checkNoindex({ intent: "exclude" });
  }
  report.truncated ||= queue.length > 0 || Date.now() >= deadline;
  report.blocked = [...blocked];
  report.brokenLinks = [...terminal.values()].filter(({ url, status }) => sources.has(url) && status >= 400 && status <= 599);
  report.startStatus = terminal.get(seed.href)?.status ?? null;
  for (const finding of [...report.brokenLinks, ...report.redirectChains]) {
    finding.sources = [...(sources.get(finding.url) ?? [])];
  }

  const { roots: sameOrigin, skipped: skippedSitemaps } = sortDeclaredSitemaps(explicit ? [] : robots.sitemaps, origin);
  const declared = [...sameOrigin.values()];
  const roots = explicit ? [explicit] : declared.length ? declared : [new URL("/sitemap.xml", seed)];
  if (Date.now() < deadline) {
    const { urls, hreflang, ...metadata } = await discoverCrawlSitemaps(roots, {
      allowRequest, skippedSitemaps, optionalMissing: !explicit && !declared.length,
      signal: AbortSignal.timeout(Math.max(1, Math.min(10_000, deadline - Date.now()))),
    });
    report.sitemap = metadata;
    sitemapHreflang = hreflang;
    report.orphanCheckComplete = !!seedPage && !!metadata.sitemapsRead && !metadata.truncated && !metadata.discoveryErrors.length &&
      !report.truncated && !report.errors.length && !report.redirectChains.some(chain => chain.issue === "limit");
    if (report.orphanCheckComplete) report.orphanPages = urls.filter(url => !reachable.has(url) && allowRequest(new URL(url)));
  }
  return { report, allowRequest, origin, seedPage, robots, hreflang: sitemapHreflang, exclusionDestinations };
}

export { crawlLines, crawlSummary };

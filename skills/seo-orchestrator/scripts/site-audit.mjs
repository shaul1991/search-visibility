import { t, currentLocale } from "./locale.mjs";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { fetchResource } from "./fetch-page.mjs";
import { addHreflangFindings, attachPageCheckHelp, hreflangRecord, hreflangSummary, run, trimHreflang, UA } from "./seo-check.mjs";
import { analyzeHreflang, declaration } from "./hreflang.mjs";
import { comparableUrl } from "./link-header.mjs";
import { addDuplicateMetaFindings } from "./duplicate-meta.mjs";
import { checkSiteSettings, RULESET } from "./report-input.mjs";

const MAX_SITEMAPS = 10;
const PAGE_CONCURRENCY = 4;
// 사이트맵 프로토콜의 비압축 한도(52,428,800바이트). 압축 파일은 풀린 크기에도 적용한다.
const SITEMAP_BYTES = 50 * 1024 * 1024;
// 한 실행에서 읽은 크기가 이 값에 닿으면 남은 사이트맵을 읽지 않아 메모리 사용을 제한한다.
const SITEMAP_TOTAL_BYTES = 100 * 1024 * 1024;
const MAX_LISTED_SITEMAPS = 10;
// 페이지 하나의 점검 한도. MCP의 audit_url도 같은 값을 쓴다.
export const PAGE_BYTES = 4 * 1024 * 1024;
export const TIMEOUT_MS = 15_000;
const MAX_ALTERNATES = 500;

function webUrl(raw) {
  if (typeof raw !== "string" || !/^https?:\/\//i.test(raw)) throw new Error(t("HTTP(S) 절대 URL을 입력하세요.", "Enter an absolute HTTP(S) URL."));
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(t("유효한 HTTP(S) URL을 입력하세요.", "Enter a valid HTTP(S) URL."));
  }
  if (url.username || url.password) throw new Error(t("인증정보가 포함된 URL은 사용할 수 없습니다.", "URLs with credentials are not supported."));
  url.hash = "";
  return url;
}

function decodeLocation(text) {
  const entities = { amp: "&", lt: "<", gt: ">", apos: "'", quot: '"' };
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|apos|quot);/gi, (_, name) => {
    if (name[0] !== "#") return entities[name] ?? _;
    return String.fromCodePoint(name[1] === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
  });
}

const XHTML = "http://www.w3.org/1999/xhtml";

function xmlAttributes(token) {
  const attributes = {};
  for (const [, name, double, single] of token.matchAll(/\s([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attributes[name] = decodeLocation(double ?? single);
  return attributes;
}

// Extract only the direct loc child of url or sitemap, excluding image/video extensions,
// plus the xhtml:link language alternates of each url entry.
function parseSitemap(xml) {
  const tokens = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<\/?[\w:.-]+(?:\s[^<>]*)?\/?>|[^<]+/gy;
  const stack = [];
  const locations = [];
  const alternates = [];
  const xhtmlPrefixes = new Set();
  let type, entry, location, offset = 0;
  let links = [], entryLocation;
  const invalid = () => new Error(t("사이트맵 XML 구조를 읽을 수 없습니다.", "Invalid sitemap XML structure."));
  while (offset < xml.length) {
    const match = tokens.exec(xml);
    if (!match) throw invalid();
    offset = tokens.lastIndex;
    const token = match[0];
    if (token.startsWith("<!--") || token.startsWith("<?")) continue;
    if (!token.startsWith("<") || token.startsWith("<![CDATA[")) {
      if (location !== undefined) location += token.startsWith("<") ? token.slice(9, -3) : decodeLocation(token);
      else if (!stack.length && token.trim()) throw invalid();
      continue;
    }
    const [, closing, tag] = /^<(\/?)([\w:.-]+)/.exec(token);
    const local = tag.split(":").pop();
    if (closing) {
      if (stack.pop() !== tag) throw invalid();
      if (location !== undefined && stack.length === 2) {
        locations.push(location.trim());
        entryLocation = location.trim();
        location = undefined;
      }
      if (stack.length === 1) {
        if (entryLocation && links.length) alternates.push({ location: entryLocation, links });
        links = [];
        entryLocation = undefined;
      }
      continue;
    }
    if (location !== undefined || stack.length >= 128) throw invalid();
    if (!stack.length) {
      if (type || !["sitemapindex", "urlset"].includes(local)) throw invalid();
      type = local;
      entry = type === "urlset" ? "url" : "sitemap";
    }
    const attributes = token.includes("=") ? xmlAttributes(token) : {};
    for (const [name, value] of Object.entries(attributes)) {
      if (name.startsWith("xmlns:") && value === XHTML) xhtmlPrefixes.add(name.slice(6));
    }
    if (stack.length === 2 && type === "urlset" && local === "link" && tag.includes(":") &&
        xhtmlPrefixes.has(tag.split(":")[0]) && attributes.rel?.toLowerCase() === "alternate" && attributes.hreflang !== undefined) {
      links.push({ lang: attributes.hreflang, href: attributes.href });
    }
    if (token.endsWith("/>")) continue;
    if (stack.length === 2 && stack[1].split(":").pop() === entry && local === "loc") location = "";
    stack.push(tag);
  }
  if (stack.length || !type) throw invalid();
  return { type, locations, alternates };
}

// robots.txt 선언을 읽을 사이트맵(roots)과 건너뛸 사이트맵(skipped: URL → 이유)으로 나눈다.
export function sortDeclaredSitemaps(values, origin, roots = new Map(), skipped = new Map()) {
  for (const value of values) {
    let url;
    try { url = webUrl(value); } catch { skipped.set(value, "invalid"); continue; }
    if (url.origin === origin) roots.set(url.href, url);
    else skipped.set(url.href, "origin");
  }
  return { roots, skipped };
}

function skippedSitemapWarnings(skipped) {
  const reasons = {
    origin: t("다른 출처(프로토콜·호스트·포트)", "different origin (protocol, host or port)"),
    invalid: t("올바른 HTTP(S) 절대 URL이 아니거나 인증정보가 포함됨", "not a valid absolute HTTP(S) URL, or it contains credentials"),
  };
  return Object.keys(reasons).flatMap(reason => {
    const urls = [...skipped].filter(([, value]) => value === reason).map(([url]) => url);
    if (!urls.length) return [];
    // 올바르지 않은 URL은 인증정보의 위치를 알 수 없으므로 마지막 @ 앞을 모두 가린다.
    const mask = url => (url.includes("@") ? `${/^https?:[\\/]*/i.exec(url)?.[0] ?? ""}***${url.slice(url.lastIndexOf("@"))}` : url);
    const show = url => (reason === "invalid" ? mask(url) : url).slice(0, 300);
    const list = urls.slice(0, MAX_LISTED_SITEMAPS).map(show).join(", ") + (urls.length > MAX_LISTED_SITEMAPS ? ` … +${urls.length - MAX_LISTED_SITEMAPS}` : "");
    return [t(`사이트맵 ${urls.length}개를 읽지 않고 건너뛰었습니다. 이유: ${reasons[reason]} — ${list}`,
      `Sitemaps skipped without reading: ${urls.length}. Reason: ${reasons[reason]} — ${list}`)];
  });
}

async function discover(roots, selected, report, { allowRequest, deadline = Infinity, timeoutMs = TIMEOUT_MS, optionalMissing, hreflang = new Map(), skippedSitemaps = new Map() } = {}) {
  const queue = roots.slice(0, MAX_SITEMAPS).map(url => url.href);
  const seen = new Set(queue), fetched = new Set();
  let skipped = 0, cappedSitemaps = roots.length > MAX_SITEMAPS, totalBytes = 0;
  // 점검 상한에 도달해도 사이트맵의 언어 선언은 읽는다. 문서 수는 MAX_SITEMAPS로 제한한다.
  while (queue.length && totalBytes < SITEMAP_TOTAL_BYTES && Date.now() < deadline) {
    // 상한 이후의 사이트맵은 언어 선언 확인용이므로 읽기 실패를 수집 오류(discoveryErrors)로 세지 않는다.
    const beyondLimit = selected.size >= report.limit;
    if (beyondLimit) report.truncated = true;
    const target = queue.shift();
    fetched.add(target);
    const origin = new URL(target).origin;
    const remaining = deadline - Date.now();
    const signal = AbortSignal.timeout(Math.max(1, Math.min(timeoutMs, remaining)));
    try {
      const res = await fetchResource(target, UA, {
        allowedOrigin: origin, maxBytes: SITEMAP_BYTES, allowRequest, signal, accept: "application/xml,text/xml,*/*",
      });
      if (optionalMissing && target === roots[0].href && res.chain.length === 1 && [404, 410].includes(res.status)) continue;
      if (res.status !== 200) throw new Error((currentLocale() === "en" ? `Sitemap HTTP ${res.status}` : `사이트맵 HTTP ${res.status}`));
      // .xml.gz files may also be served without a Content-Encoding header.
      const bytes = res.bytes[0] === 0x1f && res.bytes[1] === 0x8b ? gunzipSync(res.bytes, { maxOutputLength: SITEMAP_BYTES }) : res.bytes;
      totalBytes += bytes.length;
      const { type, locations, alternates } = parseSitemap(new TextDecoder().decode(bytes));
      report.sitemapsRead++;
      // 점검 상한을 넘는 항목의 선언도 상호 참조 확인에 쓴다.
      for (const { location, links } of alternates) {
        let url;
        try { url = webUrl(location); } catch { continue; }
        if (url.origin !== origin) continue;
        const key = comparableUrl(url.href);
        if (!hreflang.has(key)) hreflang.set(key, []);
        const declared = hreflang.get(key);
        const known = new Set(declared.map(({ lang, href }) => `${lang}\u0000${href}`));
        for (const { lang, href } of links) {
          const entry = declaration("sitemap", lang, href, { sitemap: target, page: key });
          const id = `${entry.lang}\u0000${entry.href}`;
          if (known.has(id)) continue;
          if (declared.length >= MAX_ALTERNATES) {
            const warning = t(`사이트맵에서 한 URL의 언어 선언은 ${MAX_ALTERNATES}개까지만 읽습니다: ${key}`, `Only ${MAX_ALTERNATES} sitemap language declarations are read per URL: ${key}`);
            if (!report.warnings.includes(warning)) report.warnings.push(warning);
            break;
          }
          known.add(id);
          declared.push(entry);
        }
      }
      for (const raw of locations) {
        let url;
        try { url = webUrl(raw); } catch { /* 아래에서 건너뛴 이유를 남긴다. */ }
        if (url?.origin !== origin) {
          if (type === "sitemapindex") skippedSitemaps.set(url?.href ?? raw, url ? "origin" : "invalid");
          else skipped++;
          continue;
        }
        if (type === "sitemapindex") {
          if (seen.has(url.href)) continue;
          if (seen.size >= MAX_SITEMAPS) { cappedSitemaps = true; continue; }
          seen.add(url.href);
          queue.push(url.href);
        } else if (!selected.has(url.href)) {
          if (selected.size >= report.limit) { report.truncated = true; break; }
          selected.set(url.href, { target: url.href, allowedOrigin: origin });
        }
      }
    } catch (error) {
      // 정상 응답을 받던 중이거나 전체 시간이 먼저 끝났으면 서버의 실패가 아니라 확인하지 못한 것이다.
      if (signal.aborted && (error.response ? error.response.status === 200 : remaining < timeoutMs)) {
        report.unreadSitemaps.push({ target, reason: "time-limit" });
        if (!beyondLimit) report.discoveryErrors.push({ target, error: t("시간 제한으로 끝까지 읽지 못했습니다.", "Not fully read within the time limit.") });
        continue;
      }
      // 상한 이후의 실패도 남긴다. 선언 없이 추측한 /sitemap.xml의 실패는 뺀다.
      if (!(optionalMissing && target === roots[0].href)) {
        report.sitemapsFailed++;
        report.failedSitemaps.push({ target, error: error.message });
      }
      if (!beyondLimit) report.discoveryErrors.push({ target, error: error.message });
      report.warnings.push((currentLocale() === "en" ? `Could not read sitemap ${target} — ${error.message}` : `사이트맵 ${target} 확인 실패 — ${error.message}`));
    }
  }
  for (const url of fetched) skippedSitemaps.delete(url);
  report.warnings.push(...skippedSitemapWarnings(skippedSitemaps));
  const sizeLimited = totalBytes >= SITEMAP_TOTAL_BYTES;
  for (const target of queue) report.unreadSitemaps.push({ target, reason: sizeLimited ? "size-limit" : "time-limit" });
  const timedOut = report.unreadSitemaps.filter(({ reason }) => reason === "time-limit").map(({ target }) => target);
  if (timedOut.length) {
    report.truncated = true;
    report.warnings.push(t(`시간 제한 때문에 사이트맵 ${timedOut.length}개를 확인하지 못했습니다. 읽기 실패로 세지 않습니다. — ${timedOut.join(", ")}`,
      `Sitemaps not verified because of the time limit (not counted as failures): ${timedOut.length} — ${timedOut.join(", ")}`));
  }
  if (sizeLimited && queue.length) {
    report.truncated = true;
    const megabytes = SITEMAP_TOTAL_BYTES / 1024 / 1024;
    report.warnings.push(t(`읽은 사이트맵이 합계 ${megabytes} MiB에 도달해 남은 ${queue.length}개를 읽지 않았습니다.`, `Sitemaps left unread after ${megabytes} MiB in total: ${queue.length}.`));
  }
  if (skipped) report.warnings.push((currentLocale() === "en" ? `Skipped ${skipped} sitemap entries because they were outside the sitemap origin or not valid HTTP(S) URLs.` : `다른 출처이거나 올바른 HTTP(S) URL이 아닌 사이트맵 항목 ${skipped}개를 생략했습니다.`));
  if (cappedSitemaps) {
    report.truncated = true;
    report.warnings.push((currentLocale() === "en" ? `Sitemap discovery is limited to ${MAX_SITEMAPS} documents.` : `사이트맵 탐색은 최대 ${MAX_SITEMAPS}개 문서까지입니다.`));
  }
}

export async function discoverCrawlSitemaps(roots, options) {
  const selected = new Map();
  const hreflang = new Map();
  const report = { limit: 1000, truncated: false, sitemapsRead: 0, sitemapsFailed: 0, failedSitemaps: [], unreadSitemaps: [], discoveryErrors: [], warnings: [] };
  await discover(roots, selected, report, { ...options, hreflang });
  return { ...report, urls: [...selected.keys()], hreflang };
}

export async function auditSite({ targets = [], sitemap, baseDir = process.cwd(), limit = 25, expectIndexable = false, intentionallyExcluded = [], crawlScope } = {}) {
  checkSiteSettings({ targets, limit, expectIndexable, intentionallyExcluded });
  if (typeof baseDir !== "string" || !baseDir) throw new Error(t("baseDir에는 디렉터리 경로를 지정하세요.", "baseDir must be a directory path."));
  // targets와 같은 방식으로 해석해 경로·쿼리가 같은 페이지에만 적용한다.
  const sourceOf = target => (/^[a-z][a-z\d+.-]*:/i.test(target) && !/^[a-z]:[\\/]/i.test(target) ? webUrl(target).href : resolve(baseDir, target));
  const excluded = new Map(intentionallyExcluded.map(value => [sourceOf(value.trim()), value.trim()]));
  const matchedExclusions = new Set(crawlScope?.exclusionDestinations?.keys());
  const excludedFinals = new Set(crawlScope?.exclusionDestinations?.values());
  const root = !crawlScope && sitemap !== undefined ? webUrl(sitemap) : null;
  const selected = new Map();
  const report = { ruleset: RULESET, pages: [], limit, truncated: false, sitemapsRead: 0, sitemapsFailed: 0, failedSitemaps: [], unreadSitemaps: [], discoveryErrors: [], warnings: [] };
  const sitemapHreflang = new Map(crawlScope?.hreflang ?? []);
  for (const input of (crawlScope && !crawlScope.seedPage ? [] : targets)) {
    if (typeof input !== "string" || !input.trim()) throw new Error(t("targets 항목에 빈 값이 있습니다.", "targets contains an empty entry."));
    const target = input.trim();
    const windowsDrive = /^[a-z]:[\\/]/i.test(target);
    const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(target) && !windowsDrive;
    if (target.startsWith("//")) throw new Error(t("웹 주소는 http:// 또는 https://로 시작해야 합니다.", "Web addresses must start with http:// or https://."));
    const source = hasScheme ? webUrl(target).href : resolve(baseDir, target);
    if (selected.has(source)) continue;
    if (selected.size >= limit) report.truncated = true;
    else selected.set(source, { target: hasScheme ? source : target, local: !hasScheme });
  }
  const audited = new Map();
  const llmsByOrigin = new Map();
  async function auditSelected() {
    const pending = [...selected].filter(([source]) => !audited.has(source));
    const pages = new Array(pending.length);
    let next = 0;
    async function worker() {
      while (next < pending.length) {
        const index = next++;
        pages[index] = await auditPage(...pending[index]);
      }
    }
    await Promise.all(Array.from({ length: Math.min(PAGE_CONCURRENCY, pending.length) }, worker));
    pending.forEach(([source], index) => audited.set(source, pages[index]));
  }

  async function auditPage(source, { target, local, allowedOrigin }) {
    try {
      if (local) {
        const file = await stat(source);
        if (!file.isFile() || file.size > PAGE_BYTES) throw new Error((currentLocale() === "en" ? `Local HTML must be a regular file of at most ${PAGE_BYTES} bytes.` : `로컬 HTML은 ${PAGE_BYTES}바이트 이하의 일반 파일이어야 합니다.`));
      }
      const network = { allowedOrigin: crawlScope?.origin ?? allowedOrigin, allowRequest: crawlScope?.allowRequest, maxBytes: PAGE_BYTES, signal: AbortSignal.timeout(TIMEOUT_MS) };
      const expectExcluded = excluded.has(source) || excludedFinals.has(crawlScope?.seedPage?.finalUrl);
      if (excluded.has(source)) matchedExclusions.add(source);
      const page = await run(source, { expectIndexable: expectIndexable && !expectExcluded, expectExcluded, network, llmsByOrigin, fetchedPage: crawlScope?.seedPage, deferHreflang: true });
      return { ...page, target };
    } catch (error) {
      return { target, results: [], error: error.message };
    }
  }
  if (root) {
    await discover([root], selected, report, { hreflang: sitemapHreflang });
  } else if (!crawlScope) {
    await auditSelected();
    const roots = new Map(), skippedSitemaps = new Map();
    for (const page of audited.values()) {
      const finalUrl = page.hreflang?.url;
      const declared = page.robots?.sitemaps ?? [];
      if (declared.length) sortDeclaredSitemaps(declared, new URL(finalUrl).origin, roots, skippedSitemaps);
    }
    if (roots.size || skippedSitemaps.size) await discover([...roots.values()], selected, report, { hreflang: sitemapHreflang, skippedSitemaps });
  }
  if (report.truncated && selected.size >= limit) report.warnings.push((currentLocale() === "en" ? `Selected up to ${limit} pages to audit. Split the targets across runs to cover the full set.` : `최대 ${limit}페이지까지 선택하여 점검했습니다. 전체 범위를 확인하려면 대상을 나눠 실행하세요.`));
  if (root && !selected.size && !report.discoveryErrors.length) report.warnings.push(t("사이트맵에서 점검할 페이지를 찾지 못했습니다.", "The sitemap contained no pages to audit."));
  await auditSelected();
  report.pages = [...audited.values()];
  const seenLlms = new Set();
  for (const page of report.pages) {
    if (!page.llms) continue;
    if (seenLlms.has(page.llms)) {
      const paths = new Set(page.llms.map(file => file.path));
      page.results = page.results.filter(finding => !paths.has(finding.item));
      delete page.llms;
    } else {
      seenLlms.add(page.llms);
    }
  }
  checkHreflang([...audited], sitemapHreflang, report.truncated || Boolean(crawlScope?.report.truncated));
  addDuplicateMetaFindings([...audited]);
  for (const page of report.pages) if (!page.error) attachPageCheckHelp(page);
  for (const [source, value] of excluded) {
    if (!matchedExclusions.has(source)) report.warnings.push(t(`intentionallyExcluded 항목을 점검 대상에서 찾지 못했습니다: ${value}`,
      `No audited page matches this intentionallyExcluded entry: ${value}`));
  }
  return report;
}

function checkHreflang(audited, sitemapHreflang, truncated) {
  const records = audited.map(([source, page]) => {
    const requested = /^https?:/i.test(source) ? comparableUrl(source) : null;
    if (page.pageAccess) return hreflangRecord(page, requested);
    // 리다이렉트된 페이지는 요청 URL에 적힌 선언도 보존한다.
    const urls = page.hreflang?.url ? new Set([page.hreflang.url, requested].filter(Boolean)) : [];
    const declared = [...urls].flatMap(url => sitemapHreflang.get(url) ?? []);
    if (declared.length) {
      for (const entry of declared) page.hreflang.declarations.push(entry);
      page.hreflang.alternates = hreflangSummary(page.hreflang.declarations);
    }
    return hreflangRecord(page, requested);
  });
  const findings = analyzeHreflang(records, { truncated, sitemapDeclarations: sitemapHreflang });
  audited.forEach(([, page], index) => {
    addHreflangFindings(findings[index], (level, channel, item, detail, skill) => page.results.push({ level, channel, item, detail, skill }));
    trimHreflang(page.hreflang);
  });
}

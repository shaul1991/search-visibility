import { t } from "./locale.mjs";
import { createSnapshotRecord, diffSnapshots } from "./popup-export.mjs";

const MAX_LISTED = 5;
// 목록 하나의 길이 상한. 두 목록을 더해도 Slack section의 3000자를 넘지 않는다.
const MAX_LIST_CHARS = 900;

const okStatus = status => status >= 200 && status < 300;
const records = value => (Array.isArray(value) ? value : []);
const unreadPage = page => Boolean(page.error || page.pageAccess || (page.status != null && !okStatus(page.status)));

export function validateNotifyBaseline(report) {
  if (report?.schemaVersion !== 1 || !Array.isArray(report.site?.pages) ||
      report.site.pages.some(page => typeof page?.target !== "string" || !Array.isArray(page.results))) {
    throw new Error(t("--notify-baseline에는 이전 점검의 report.json을 지정하세요.", "--notify-baseline needs the report.json of a previous audit."));
  }
  return report;
}

const unreadRobots = page => Boolean(page.error || (page.robots?.fetch?.state && !["read", "no-file"].includes(page.robots.fetch.state)));
const sitemapSources = ({ site }) => [site, site.crawl?.sitemap].filter(Boolean);

/** 페이지, robots.txt, llms.txt는 따로 읽으므로 읽지 못한 상태도 따로 기록한다. */
function auditRecords(report) {
  const found = new Map();
  const add = (kind, target, unread, results, page) => found.set(`${kind} ${target}`, {
    target, page,
    record: createSnapshotRecord({
      url: target, error: unread,
      items: results.map(({ skill, level, item, detail, checkId }) => ({ category: skill, level, label: item, detail, checkId })),
    }),
  });
  for (const page of report.site.pages) {
    const files = records(page.llms);
    const paths = new Set(files.map(file => file.path));
    const isRobots = ({ item }) => /^robots\.txt/i.test(item ?? "");
    add("page", page.target, unreadPage(page), page.results.filter(finding => !isRobots(finding) && !paths.has(finding.item)), page);
    add("robots", page.target, unreadRobots(page), page.results.filter(isRobots), page);
    // llms.txt 결과는 출처마다 한 페이지에만 남고, 그 페이지는 실행마다 달라질 수 있다.
    for (const file of files) {
      add("llms", file.url ?? file.path, !okStatus(file.status) && ![404, 410].includes(file.status),
        page.results.filter(finding => finding.item === file.path));
    }
  }
  return found;
}

function sitemapState(report) {
  const sources = sitemapSources(report);
  const count = source => source.sitemapsFailed ?? records(source.discoveryErrors).length;
  // failedSitemaps가 없는 이전 보고서에서는 discoveryErrors를 쓴다. 선언 없이 찾아본 /sitemap.xml의 실패는 건수에 없으므로 뺀다.
  const errors = new Map(sources.flatMap(source => source.failedSitemaps ?? (count(source) > 0 ? records(source.discoveryErrors) : []))
    .map(({ target, error }) => [target, error]));
  const failed = sources.reduce((sum, source) => sum + count(source), 0);
  return {
    errors, read: sources.some(source => source.sitemapsRead > 0),
    unread: new Set([...errors.keys(), ...sources.flatMap(source => [...records(source.discoveryErrors), ...records(source.unreadSitemaps)]).map(({ target }) => target)]),
    // 이전 보고서에는 페이지 상한 뒤의 실패가 건수로만 남는다. 문서 10개 상한에 걸리면 요청하지 않은 사이트맵의 주소가 남지 않는다.
    partial: failed > errors.size || sources.some(source => source.truncated && (source.sitemapsRead + count(source) >= 10 ||
      (!source.unreadSitemaps && records(source.warnings).some(text => /100 MiB/.test(text))))),
  };
}
// 문제가 없는 쪽(absent)에서만 읽지 못한 사이트맵이 있으면 그 안의 선언을 확인할 수 없다.
const sitemapsKnown = (absent, present) => !absent.partial && [...absent.unread].every(target => present.unread.has(target));

// 여러 페이지의 같은 제목·설명 경고(duplicate-meta.mjs)
const isSharedMeta = detail => /^(다른 색인 대상 페이지 \d+개와|Same (title|description) as \d+ other indexable page)/.test(detail);

/** 문제에 적힌 상대 페이지(all이면 모든 페이지)를 문제가 없는 쪽(absent)에서 읽지 못했는지 확인한다. */
function missesCounterpart(detail, absent, present, all = false) {
  // 루트 주소가 다른 주소의 앞부분과 맞지 않게 주소가 끝나는 곳을 확인한다.
  const mentioned = url => url && detail.split(url).slice(1).some(rest => !/^(?:[\w/?#%&=~+-]|\.\w)/.test(rest));
  return present.site.pages.some(page => page.target !== present.page.target &&
    (all || [page.target, page.finalUrl, page.hreflang?.url].some(mentioned)) &&
    !absent.site.pages.some(other => other.target === page.target && !unreadPage(other)));
}

/**
 * 같은 제목·설명 경고가 새로 나왔을 때, 적힌 상대 페이지를 지난 결과(absent)에서 하나도 읽지 못했는지 확인한다.
 * 하나라도 읽었다면 그때는 그 페이지와 같지 않았으므로 새 문제다.
 */
function sharedOnlyWithUnread(detail, absent, present) {
  let list = `, ${detail.slice(detail.indexOf(": ") + 2).replace(/( 외 \d+개| and \d+ more)$/, "")}, `;
  const unread = page => !absent.site.pages.some(other => other.target === page.target && !unreadPage(other));
  const others = present.site.pages.filter(page => page.target !== present.page.target);
  const labelsOf = page => [page.target, page.finalUrl, page.hreflang?.url].filter(Boolean);
  // 파일 이름에 쉼표가 있을 수 있어 긴 이름부터 목록에서 찾아 지운다.
  for (const label of [...new Set(others.flatMap(labelsOf))].sort((a, b) => b.length - a.length)) {
    if (!list.includes(`, ${label}, `)) continue;
    if (others.some(page => labelsOf(page).includes(label) && !unread(page))) return false;
    list = list.replace(`, ${label}, `, () => ", , ");
  }
  // 목록에서 생략한 페이지까지 모두 읽지 못한 페이지일 수 있는지 수로 확인한다.
  return others.filter(unread).length >= Number(detail.match(/\d+/)[0]);
}

/** 문제가 없는 쪽(absent)이 그 문제를 확인할 근거를 읽지 못했는지 판단한다. 각 쪽은 { site, sitemaps, page }다. */
function lacksEvidence({ label, detail }, absent, present, isNew) {
  if (/^(hreflang|canonical target)/i.test(label)) {
    // 잘못된 코드처럼 선언 자체의 문제는 선언한 곳만, 누락 문제는 양쪽의 사이트맵 선언까지 읽어야 비교할 수 있다.
    const fromSitemap = /XML (사이트맵|sitemap)/.test(detail);
    const usesSitemap = label === "hreflang" ? fromSitemap : !/^canonical/i.test(label) || /다른 언어|another language/.test(detail);
    if (usesSitemap && absent.sitemaps.read !== present.sitemaps.read) return true;
    if (usesSitemap && (unreadRobots(absent.page) || !sitemapsKnown(absent.sitemaps, present.sitemaps))) return true;
    if (usesSitemap && !fromSitemap && (unreadRobots(present.page) || !sitemapsKnown(present.sitemaps, absent.sitemaps))) return true;
    return /target|reciprocity/i.test(label) && missesCounterpart(detail, absent, present);
  }
  if (isSharedMeta(detail) && isNew) return sharedOnlyWithUnread(detail, absent, present);
  // 목록에서 생략한 페이지는 이름을 알 수 없으므로 읽지 못한 페이지가 하나라도 있으면 확인하지 못한 것으로 본다.
  if (isSharedMeta(detail)) return missesCounterpart(detail, absent, present, /( 외 \d+개| and \d+ more)$/.test(detail));
  if (/^(색인 제외 의도|Exclusion intent)$/.test(label)) return unreadRobots(absent.page);
  if (/^og:image (?!응답|response)/.test(label)) {
    return absent.page.results.some(({ item, detail: found }) => /^og:image (응답|response)$/.test(item) ||
      (item === "og:image" && /크기 판별 불가|Dimensions unavailable/.test(found)));
  }
  // 색인 의도를 정하지 않은 페이지에서는 전체 봇 규칙의 심각도가 페이지의 noindex에 따라 달라진다.
  if (label === "robots.txt *") return present.page.indexing?.intent !== "index" && unreadPage(absent.page) !== unreadPage(present.page);
  return false;
}

// 글자 수나 용량처럼 숫자만 달라진 문제는 이어지는 문제로 본다. 주소 안의 숫자는 구분한다.
// 전체 봇 규칙의 적용 봇 목록, 제목·설명이 같은 상대 페이지 목록, JSON-LD 블록의 순번은 다른 곳을 고쳐도 바뀐다.
// 이미지 위주 본문은 글자가 0자일 때만 안내 문장이 붙는다.
const issueIdentity = ({ level, label, detail }) => JSON.stringify([level, label.replace(/^JSON-LD #\d+/, "JSON-LD"),
  label === "robots.txt *" || /^(이미지 위주 본문|Image-only content)$/.test(label) ? "" : isSharedMeta(detail) ? "shared" : detail.replace(/https?:\/\/\S+|\d[\d.,]*/gi, part => (/^http/i.test(part) ? part : "#"))]);

function dropContinuing(resolved, regressed) {
  const remaining = [...resolved];
  const added = regressed.filter(item => {
    const index = remaining.findIndex(old => issueIdentity(old) === issueIdentity(item));
    if (index < 0) return true;
    remaining.splice(index, 1);
    return false;
  });
  return [remaining, added];
}

function comparePages(previous, current, changes) {
  const before = auditRecords(previous);
  const after = auditRecords(current);
  const [oldSite, newSite] = [previous, current].map(report => ({ site: report.site, sitemaps: sitemapState(report) }));
  const push = (list, target, items) => { for (const item of items) list.push({ ...item, target }); };
  const issues = ({ items }) => items.filter(({ level }) => level === "FAIL" || level === "WARN");

  for (const [key, { target, page, record }] of after) {
    const old = before.get(key);
    // 지난 결과에 없던 페이지의 문제는 전부터 있었는지 알 수 없다.
    if (!old) {
      push(changes.unverified, target, issues(record));
      continue;
    }
    const diff = diffSnapshots(old.record, record);
    const [resolved, regressed] = dropContinuing(diff.resolved, diff.regressed);
    const [was, is] = [old.page?.indexing?.intent, page?.indexing?.intent];
    const sameIntent = !was || !is || was === is;
    // 양쪽 모두 읽지 못했으면 접속 실패, HTTP 오류, 빈 본문처럼 이유만 바뀐 것이므로 이어지는 실패다.
    // robots.txt와 llms.txt는 심각도가 달라졌으면 이어지는 문제로 보지 않는다.
    const sameIssue = ({ level, label }) => [old.record, record].every(({ items }) => items.some(item => item.level === level && item.label === label));
    const continues = item => old.record.unreadable && record.unreadable && (key.startsWith("page ")
      ? /^(HTTP 상태|HTTP status|페이지 본문|Page content)$/.test(item.label) : sameIssue(item));
    // 접속하지 못한 실행에서는 robots.txt의 상태도 알 수 없다.
    const unknownNew = item => !sameIntent || (item.label === "robots.txt" && old.page?.error) || (page && lacksEvidence(item, { ...oldSite, page: old.page }, { ...newSite, page }, true));
    const unknownGone = item => !sameIntent || (page && lacksEvidence(item, { ...newSite, page }, { ...oldSite, page: old.page }));
    push(changes.added, target, regressed.filter(item => !continues(item) && !unknownNew(item)));
    push(changes.resolved, target, resolved.filter(item => !continues(item) && !unknownGone(item)));
    push(changes.unverified, target, [...diff.unverified, ...regressed.filter(unknownNew), ...resolved.filter(unknownGone)].filter(item => !continues(item)));
  }
  for (const [key, { target, record }] of before) {
    if (!after.has(key)) push(changes.unverified, target, issues(record));
  }
}

function compareSitemaps(previous, current, changes) {
  const [before, after] = [sitemapState(previous), sitemapState(current)];
  // 시간이나 용량 제한으로 확인하지 못한 사이트맵은 실패했는지도 정상인지도 알 수 없다.
  const known = (target, absent, present) => absent.read && !absent.unread.has(target) && sitemapsKnown(absent, present);
  const item = ([target, error]) => ({ level: "FAIL", label: t("사이트맵 읽기 실패", "Sitemap could not be read"), detail: error, target });
  for (const entry of after.errors) if (!before.errors.has(entry[0])) (known(entry[0], before, after) ? changes.added : changes.unverified).push(item(entry));
  for (const entry of before.errors) if (!after.errors.has(entry[0])) (known(entry[0], after, before) ? changes.resolved : changes.unverified).push(item(entry));
}

/** --crawl의 시작 페이지를 읽지 못하면 페이지 결과가 없고 크롤링 기록에만 이유가 남는다. */
function crawlStartFailure({ start, startStatus, errors, blocked }) {
  if (startStatus != null && !okStatus(startStatus)) return `HTTP ${startStatus}`;
  const [failure] = records(errors);
  if (failure) return /^https?:\/\/[^/]+\/robots\.txt$/i.test(failure.url) && !/\/robots\.txt$/i.test(start) ? `robots.txt: ${failure.error}` : failure.error;
  return records(blocked).length ? t("robots.txt 차단", "Blocked by robots.txt") : t("읽을 수 있는 HTML 응답 없음", "No readable HTML response");
}

/** 결과 없이 끝난 페이지와 그 이유. HTTP 오류처럼 페이지 결과에 FAIL로 남는 실패는 넣지 않는다. */
export function unreadPageErrors({ site } = {}) {
  const pages = records(site?.pages);
  const failures = new Map(pages.filter(page => page.error).map(page => [page.target, page.error]));
  if (!pages.length && site?.crawl?.start) failures.set(site.crawl.start, crawlStartFailure(site.crawl));
  return failures;
}

function comparePageErrors(previous, current, changes) {
  const [before, after] = [unreadPageErrors(previous), unreadPageErrors(current)];
  const item = ([target, error]) => ({ level: "FAIL", label: t("페이지 읽기 실패", "Page could not be read"), detail: error, target });
  const compare = (present, absent, { site }, changed) => {
    for (const entry of present) {
      if (absent.has(entry[0])) continue;
      const page = site.pages.find(({ target }) => target === entry[0]);
      if (!page) changes.unverified.push(item(entry));
      // 다른 쪽에서는 HTTP 오류로 읽지 못했다면 이어지는 실패다.
      else if (!unreadPage(page)) changed.push(item(entry));
    }
  };
  compare(after, before, previous, changes.added);
  compare(before, after, current, changes.resolved);
}

function compareBrokenLinks(previous, current, changes) {
  const side = ({ site: { crawl } }) => {
    const topology = records(crawl?.topology);
    return {
      links: new Map(records(crawl?.brokenLinks).map(link => [link.url, link])),
      visited: new Set(topology.map(({ url }) => url)),
      reachable: new Set(topology.filter(({ status }) => okStatus(status)).map(({ url }) => url)),
      // 링크를 실제로 읽은 HTML 페이지
      parsed: new Set(records(crawl?.readiness).map(({ url }) => url)),
      blocked: new Set(records(crawl?.blocked)),
      complete: Boolean(crawl) && !crawl.truncated && !records(crawl.errors).length,
    };
  };
  const [before, after] = [side(previous), side(current)];
  const item = ({ url, status }) => ({ level: "FAIL", label: t("깨진 내부 링크", "Broken internal link"), detail: `HTTP ${status}`, target: url });
  for (const [url, link] of after.links) {
    if (!before.links.has(url)) (before.complete || before.reachable.has(url) ? changes.added : changes.unverified).push(item(link));
  }
  for (const [url, link] of before.links) {
    if (after.links.has(url)) continue;
    const sources = records(link.sources);
    const removed = after.complete && !after.visited.has(url) && !after.blocked.has(url) &&
      after.blocked.size < current.site.crawl.maxPages && sources.length > 0 && sources.every(source => after.parsed.has(source));
    (after.reachable.has(url) || removed ? changes.resolved : changes.unverified).push(item(link));
  }
}

/** 지난 보고서와 견주어 새로 생긴 문제와 해결된 문제를 가려낸다. 확인하지 못한 문제는 어느 쪽에도 넣지 않는다. */
export function compareForNotification(previous, current) {
  const changes = { previousAt: previous.generatedAt ?? null, added: [], resolved: [], unverified: [], unreadPages: [], firstPages: [] };
  const version = ({ site }) => (Number.isInteger(site.ruleset) ? site.ruleset : null);
  if (version(previous) !== version(current)) return { ...changes, notCompared: "ruleset-differs" };
  // 문제 이름과 근거가 보고서 언어로 저장된다.
  if ((previous.locale ?? "ko") !== (current.locale ?? "ko")) return { ...changes, notCompared: "locale-differs" };
  comparePages(previous, current, changes);
  comparePageErrors(previous, current, changes);
  compareSitemaps(previous, current, changes);
  compareBrokenLinks(previous, current, changes);
  const { pages } = current.site;
  changes.unreadPages = [...new Set([...unreadPageErrors(current).keys(), ...pages.filter(unreadPage).map(page => page.target)])];
  const known = new Set([...unreadPageErrors(previous).keys(), ...previous.site.pages.map(page => page.target)]);
  changes.firstPages = pages.filter(page => !known.has(page.target)).map(page => page.target);
  return changes;
}

const clip = (value, max) => {
  const text = [...String(value ?? "").replace(/\s+/g, " ").trim()];
  return text.length > max ? `${text.slice(0, max - 1).join("")}…` : text.join("");
};

function listLines(heading, items, escape) {
  // 여러 페이지에 같은 문제가 있으면 한 줄로 묶는다.
  const groups = new Map();
  for (const item of [...items].sort((a, b) => (a.level === "FAIL" ? 0 : 1) - (b.level === "FAIL" ? 0 : 1))) {
    const key = JSON.stringify([item.level, item.label, item.detail]);
    if (!groups.has(key)) groups.set(key, { ...item, count: 0 });
    groups.get(key).count += 1;
  }
  const lines = [];
  let shown = 0, length = 0;
  for (const { level, label, detail, target, count } of groups.values()) {
    const more = count > 1 ? t(` 외 ${count - 1}곳`, ` and ${count - 1} more`) : "";
    const format = size => `• ${heading}: ${level} ${escape(clip(label, 60))}${detail ? ` (${escape(clip(detail, 60))})` : ""} — ${escape(clip(target, size), true)}${more}`;
    // 이스케이프로 길어진 주소 때문에 문제 이름까지 빠지지 않게 한다.
    const line = format(300).length > MAX_LIST_CHARS ? format(60) : format(300);
    if (lines.length === MAX_LISTED || length + line.length > MAX_LIST_CHARS) break;
    lines.push(line);
    length += line.length;
    shown += count;
  }
  if (shown < items.length) lines.push(t(`• ${heading}: 그 밖의 ${items.length - shown}건`, `• ${heading}: ${items.length - shown} more`));
  return lines;
}

export function pageLine(label, pages, escape = value => value) {
  const more = pages.length > 1 ? t(` 외 ${pages.length - 1}곳`, ` and ${pages.length - 1} more`) : "";
  const target = escape(clip(pages[0], 150), true);
  return `${label} — ${target.length > 300 ? escape(clip(pages[0], 60), true) : target}${more}`;
}

/** escape(text, isTarget): 점검한 사이트에서 온 글자를 채널의 서식으로 해석하지 않게 바꾼다. */
export function changeLines(changes, escape = value => value) {
  const time = Date.parse(changes.previousAt);
  const since = Number.isFinite(time) ? ` (${new Date(time).toISOString().slice(0, 10)})` : "";
  if (changes.notCompared) {
    const reason = changes.notCompared === "ruleset-differs"
      ? t("점검 규칙 버전이 다름", "audit rule versions differ") : t("보고서 언어가 다름", "report languages differ");
    return [t(`지난 결과${since}와 문제를 비교하지 못함: ${reason}`, `Issues not compared with the previous report${since}: ${reason}`)];
  }
  const { added, resolved, unverified, unreadPages, firstPages } = changes;
  const lines = [
    t(`지난 결과${since} 대비 새로 생긴 문제 ${added.length}건 · 해결된 문제 ${resolved.length}건`,
      `Since the previous report${since}: ${added.length} new · ${resolved.length} resolved`),
    ...listLines(t("새로 생김", "New"), added, escape),
    ...listLines(t("해결됨", "Resolved"), resolved, escape),
  ];
  if (unreadPages.length) lines.push(pageLine(t(`읽지 못한 페이지 ${unreadPages.length}개`, `Pages that could not be read: ${unreadPages.length}`), unreadPages, escape));
  if (firstPages.length) lines.push(pageLine(t(`지난 결과에 없던 페이지 ${firstPages.length}개`, `Pages not in the previous report: ${firstPages.length}`), firstPages, escape));
  if (unverified.length) {
    lines.push(t(`비교하지 못한 문제 ${unverified.length}건(접속 실패 또는 점검 범위 차이)`,
      `Issues that could not be compared: ${unverified.length} (access failure or different audit scope)`));
  }
  return lines;
}

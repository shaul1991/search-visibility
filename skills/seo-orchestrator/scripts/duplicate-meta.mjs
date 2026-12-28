// 한 번에 점검한 같은 사이트의 색인 대상 페이지끼리 제목과 설명을 비교한다. 여러 페이지를 읽는 사이트 감사 전용이다.
import { pathToFileURL } from "node:url";
import { usable } from "./hreflang.mjs";
import { comparableUrl } from "./link-header.mjs";
import { t } from "./locale.mjs";

const MAX_LISTED = 20;
const normalize = (text) => (text ?? "").replace(/\s+/g, " ").trim().normalize("NFC");

// 로컬 파일의 상대 canonical은 파일 위치를 기준으로 해석한다. 배포 주소는 모르지만 같은 파일을 가리키는지는 알 수 있다.
// 인코딩 표기와 프래그먼트만 다른 값은 같은 파일로 보고, 파일 주소가 아닌 값은 버린다.
function localTarget(href, source) {
  const value = href.trim();
  try {
    const { protocol, host, pathname, search } = new URL(value, pathToFileURL(source));
    if (protocol !== "file:" || (!host && value.startsWith("//"))) return null;
    return `file://${host}${decodeURIComponent(pathname)}${search}`;
  } catch {
    return null;
  }
}

// 색인 대상이 아니거나 내용을 읽지 못한 페이지는 null을 돌려준다.
function record(source, page) {
  if (!page.head || (page.status !== undefined && page.status !== 200)) return null;
  if (page.indexing.intent === "exclude" || page.indexing.blocks.some(({ scope }) => scope === "robots" || scope === "googlebot")) return null;
  if (page.robots?.otherCrawlers.some(({ agent, decision }) => agent === "Googlebot" && decision === "blocked")) return null;
  const { url, declarations } = page.hreflang;
  const canonicals = [...page.canonical.html, ...page.canonical.header]
    .map((link) => (link.url ? comparableUrl(link.url) : url ? null : localTarget(link.href, source))).filter(Boolean);
  const build = (site, id, urls, label) => {
    // 자기 참조 hreflang이 있으면 html lang보다 우선한다. 최종 주소의 선언을 먼저 보고, 여러 지역이면 모두 남긴다.
    const own = urls.map((address) => declarations.filter((entry) => usable(entry) && entry.lang !== "x-default" && entry.url === address))
      .find((entries) => entries.length);
    return {
      site, id, urls, label, declarations, title: normalize(page.head.title), description: normalize(page.head.description),
      languages: (own?.map(({ lang }) => lang) ?? [page.head.lang ?? ""]).map((lang) => lang.trim().toLowerCase().replaceAll("_", "-").split("-")),
    };
  };
  // 로컬 파일은 canonical을 그 페이지의 주소로 본다.
  if (!url) return build("local", canonicals[0] ?? localTarget(pathToFileURL(source).href, source), canonicals, page.target);
  const addresses = [...new Set([url, comparableUrl(source)])];
  // 대표 주소가 다른 페이지는 색인 대상이 아니다. 호스트만 다르면 운영 주소를 적은 스테이징 사본으로 보고 비교한다.
  const path = (value) => { const { pathname, search } = new URL(value); return pathname + search; };
  const own = canonicals.filter((value) => addresses.some((address) => path(address) === path(value)));
  if (canonicals.length && !own.length) return null;
  return build(new URL(url).origin, own[0] ?? url, [...new Set([...addresses, ...own])], url);
}

// ko와 ko-KR은 같은 언어로, zh-CN과 zh-TW는 다른 언어판으로 본다. lang이 없으면 알 수 없으므로 구분하지 않는다.
function differentLanguage([a, ...restA], [b, ...restB]) {
  if (!a || !b) return false;
  return a !== b || Boolean(restA.length && restB.length && restA.join("-") !== restB.join("-"));
}

// 페이지마다 자신과 자신이 hreflang으로 선언한 URL을 한 묶음의 언어판으로 본다.
function languageSets(records) {
  return records.filter(({ declarations }) => declarations.some(usable)).map(({ urls, declarations }) => {
    const languages = new Map(urls.map((url) => [url, new Set()]));
    for (const { url, lang } of declarations.filter(usable)) {
      if (!languages.has(url)) languages.set(url, new Set());
      languages.get(url).add(lang);
    }
    // 자기 참조가 없으면 언어를 알 수 없으므로 선언한 대상과 다른 언어로 본다.
    return ({ urls: candidates }) => {
      const known = candidates.filter((url) => languages.has(url));
      return known.length ? new Set(known.flatMap((url) => [...languages.get(url)])) : null;
    };
  });
}

function languageVersions(a, b, sets) {
  return a.languages.every((first) => b.languages.every((second) => differentLanguage(first, second))) || sets.some((languagesOf) => {
    const [first, second] = [languagesOf(a), languagesOf(b)];
    if (!first || !second) return false;
    return !first.size || !second.size || [...first].some((lang) => [...second].some((other) => other !== lang));
  });
}

function describe(field, labels) {
  const count = labels.length;
  const rest = count - MAX_LISTED;
  const list = labels.slice(0, MAX_LISTED).join(", ") + (rest > 0 ? t(` 외 ${rest}개`, ` and ${rest} more`) : "");
  return field === "title"
    ? t(`다른 색인 대상 페이지 ${count}개와 제목이 같음: ${list}`, `Same title as ${count} other indexable page${count > 1 ? "s" : ""}: ${list}`)
    : t(`다른 색인 대상 페이지 ${count}개와 설명이 같음: ${list}`, `Same description as ${count} other indexable page${count > 1 ? "s" : ""}: ${list}`);
}

// audited: [[점검 대상의 절대 주소 또는 경로, run()의 결과]]. 지적은 각 페이지의 results에 더한다.
export function addDuplicateMetaFindings(audited) {
  const records = audited.map(([source, page]) => record(source, page));
  // 같은 페이지로 이어지는 주소는 어느 주소로 선언해도 그 페이지로 본다.
  const urlsById = new Map();
  for (const entry of records) if (entry) urlsById.set(entry.id, [...new Set([...(urlsById.get(entry.id) ?? []), ...entry.urls])]);
  for (const entry of records) if (entry) entry.urls = urlsById.get(entry.id);
  const sets = languageSets(records.filter(Boolean));
  for (const [field, item, checkId] of [["title", "<title>", "title"], ["description", "meta description", "meta-description"]]) {
    const groups = new Map();
    for (const entry of records) {
      if (!entry?.[field]) continue;
      const key = `${entry.site}\u0000${entry[field]}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
    records.forEach((entry, index) => {
      if (!entry?.[field]) return;
      const others = groups.get(`${entry.site}\u0000${entry[field]}`)
        .filter((other) => other.id !== entry.id && !languageVersions(entry, other, sets));
      // 같은 주소로 리다이렉트된 페이지는 한 번만 적는다.
      const labels = [...new Map(others.map(({ id, label }) => [id, label])).values()];
      if (labels.length) audited[index][1].results.push({ level: "WARN", channel: t("공통", "General"), item, detail: describe(field, labels), skill: "google-search", checkId });
    });
  }
  for (const [, page] of audited) delete page.head;
}

import { currentLocale, t } from "./locale.mjs";
import { canonicalDeclarations, describeCanonical, evaluateCanonical, httpUrl } from "./canonical.mjs";

// 서버 HTML에 실제로 선언된 메타데이터만 읽습니다. JavaScript를 실행하지 않습니다.
const HEAD_ELEMENTS = new Set("html head base basefont bgsound link meta noframes noscript script style template title".split(" "));
const RAW_TEXT = new Set("script style title textarea iframe xmp noembed noframes noscript".split(" "));

function decodeEntities(value) {
  const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
  return value.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi, (entity, key) => {
    if (key[0] !== "#") return entities[key.toLowerCase()];
    const code = key[1].toLowerCase() === "x" ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "\ufffd";
  });
}

function parseAttrs(source) {
  const attrs = {};
  const attribute = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  for (const [, name, doubleQuoted, singleQuoted, unquoted] of source.matchAll(attribute)) {
    const key = name.toLowerCase();
    if (!(key in attrs)) attrs[key] = decodeEntities(doubleQuoted ?? singleQuoted ?? unquoted ?? "");
  }
  return attrs;
}

// 속성의 따옴표 안 '>'와 주석·원시 텍스트 안의 태그 모양 문자열을 건너뜁니다.
function* tokens(html) {
  const tag = /<!--([\s\S]*?)(?:--!?>|$)|<![^>]*>|<\?[^>]*>|<(\/?)([a-z][^\s/>]*)((?:[^"'<>]|"[^"]*"|'[^']*')*)>/gi;
  let end = 0;
  for (let match; (match = tag.exec(html));) {
    if (end < match.index) yield { text: html.slice(end, match.index) };
    end = tag.lastIndex;
    if (!match[3]) continue;
    const name = match[3].toLowerCase();
    const closing = match[2] === "/";
    let content = "";
    if (!closing && RAW_TEXT.has(name)) {
      const close = new RegExp(`</${name}\\s*>`, "ig");
      close.lastIndex = end;
      const found = close.exec(html);
      content = html.slice(end, found?.index ?? html.length);
      end = tag.lastIndex = found ? close.lastIndex : html.length;
    }
    yield { name, closing, attrs: parseAttrs(match[4]), content, selfClosing: match[0].endsWith("/>") };
  }
  if (end < html.length) yield { text: html.slice(end) };
}

export function parseHtml(html) {
  const page = {
    title: null, lang: null, meta: {}, metaTags: [], canonical: null, canonicalLinks: [], baseHref: null,
    alternates: [], icons: [], jsonLd: [], anchors: [], bodyTextLength: 0, h1: [], verificationInBody: false,
  };
  // In the HTML "after head" insertion mode, link/meta/base and other head
  // metadata are still inserted into head until body starts (even implicitly).
  let inHead = true;
  let afterHead = false;
  const inert = [];
  const bodyText = [];
  let heading = null;
  function finishHeading() {
    if (heading !== null) page.h1.push(heading.trim());
    heading = null;
  }
  for (const token of tokens(html)) {
    const { name, closing, attrs, content, text } = token;
    if (name === "template" || name === "math" || name === "svg") {
      if (closing && name === inert.at(-1)) inert.pop();
      else if (!closing) {
        if (!inert.length && name !== "template") inHead = false;
        if (name === "template" || !token.selfClosing) inert.push(name);
      }
      continue;
    }
    if (inert.length) continue;
    if (text !== undefined) {
      if (inHead && /[^\t\n\f\r ]/.test(decodeEntities(text))) inHead = false;
      if (!inHead) bodyText.push(text);
      if (heading !== null) heading += text;
      continue;
    }
    if (closing) {
      if (name === "head") afterHead = true;
      if (name === "body" || name === "html" || name === "br") inHead = false;
      if (name === "h1" || name === "body") finishHeading();
      continue;
    }
    if (!HEAD_ELEMENTS.has(name) || (afterHead && name === "noscript")) inHead = false;
    switch (name) {
      case "html":
        page.lang ??= attrs.lang ?? null;
        break;
      case "title":
        page.title ??= decodeEntities(content.replace(/\s+/g, " ").trim());
        break;
      case "meta": {
        page.metaTags.push(attrs);
        const key = (attrs.property || attrs.name || "").toLowerCase();
        if (key && attrs.content !== undefined && !(key in page.meta)) page.meta[key] = attrs.content.trim();
        if (!inHead && attrs.name?.toLowerCase() === "naver-site-verification") page.verificationInBody = true;
        break;
      }
      case "base":
        if (inHead) page.baseHref ??= attrs.href ?? null;
        break;
      case "link": {
        const rel = (attrs.rel || "").toLowerCase().split(/\s+/);
        if (inHead && rel.includes("alternate") && attrs.hreflang !== undefined) {
          page.alternates.push({ lang: attrs.hreflang.trim().toLowerCase(), href: attrs.href?.trim() });
        }
        if (rel.includes("canonical")) {
          page.canonicalLinks.push({ href: attrs.href, inHead });
          if (inHead) page.canonical ??= attrs.href ?? null;
        }
        if (attrs.href && rel.some(r => ["icon", "apple-touch-icon", "apple-touch-icon-precomposed"].includes(r))) {
          page.icons.push(attrs.href);
        }
        break;
      }
      case "a":
        if (attrs.href !== undefined) page.anchors.push(attrs.href);
        break;
      case "h1":
        finishHeading();
        heading = "";
        break;
      case "script":
        if (attrs.type?.trim().toLowerCase() === "application/ld+json") page.jsonLd.push(content.trim());
        break;
    }
  }
  finishHeading();
  page.bodyTextLength = bodyText.join(" ").replace(/\s+/g, " ").trim().length;
  return page;
}

export { canonicalDeclarations, httpUrl };

// 한 개의 유효한 대상을 확인했을 때만 OG나 최종 응답 URL과 대조합니다.
export function checkCanonical(page, add, pageUrl, linkHeader = []) {
  const links = page.canonicalLinks ?? (page.canonical ? [{ href: page.canonical, inHead: true }] : []);
  const { findings, target } = evaluateCanonical({ links, baseHref: page.baseHref, pageUrl, linkHeader });
  for (const finding of findings) {
    add(finding.level, t("공통", "General"), "canonical", describeCanonical(finding, currentLocale()), "google-search");
  }
  return target;
}

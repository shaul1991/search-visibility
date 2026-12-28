import { currentLocale, t } from "./locale.mjs";
import { canonicalDeclarations, describeCanonical, evaluateCanonical, httpUrl } from "./canonical.mjs";

// 서버 HTML에 실제로 선언된 메타데이터만 읽습니다. JavaScript를 실행하지 않습니다.
const HEAD_ELEMENTS = new Set("html head base basefont bgsound link meta noframes noscript script style template title".split(" "));
export const RAW_TEXT = new Set("script style title textarea iframe xmp noembed noframes noscript".split(" "));

export function decodeEntities(value) {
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
// 닫히지 않은 태그가 많은 문서도 길이에 비례한 시간에 읽도록, 한 번 확인한 위치는 다시 훑지 않습니다.
export function* tokens(html) {
  const open = /<(?:!--|[!?]|(\/?)(?=[a-z]))/gi;
  const commentEnd = /--!?>|$/g, nameEnd = /[\s/>]|$/g, quote = /["']|$/g, special = /["'<>]|$/g;
  const from = (pattern, index) => { pattern.lastIndex = index; return pattern.exec(html); };
  let end = 0, boundary = -1, quoted = -1, unclosed = false;
  const failed = new Set();
  // 따옴표 밖의 '>' 위치를 찾는다. '<'나 문서 끝을 먼저 만나면 태그가 아니며, 지나온 위치도 같은 결과이므로 기억한다.
  const tagEnd = index => {
    if (failed.has(index)) return -1;
    const visited = [index];
    for (let at = from(special, index).index; !failed.has(at); at = from(special, at).index) {
      if (html[at] === ">") return at;
      visited.push(at);
      const close = html[at] === '"' || html[at] === "'" ? html.indexOf(html[at], at + 1) : -1;
      if (close < 0) break;
      at = close + 1;
    }
    for (const at of visited) failed.add(at);
    return -1;
  };
  for (let match; (match = open.exec(html));) {
    const start = match.index, body = open.lastIndex;
    let stop, name, source, closing;
    if (match[0] === "<!--") {
      from(commentEnd, body);
      stop = commentEnd.lastIndex;
    } else if (unclosed) continue;
    else if (match[1] === undefined) {
      stop = html.indexOf(">", body) + 1;
      // 뒤에 '>'가 없으면 남은 태그도 모두 닫히지 않았다.
      if (!stop) { unclosed = true; continue; }
    } else {
      if (boundary < body) boundary = from(nameEnd, body).index;
      if (quoted < body) quoted = from(quote, body).index;
      closing = match[1] === "/";
      // 이름에 따옴표가 붙은 태그는 이름 끝에서 닫히지 않으면 첫 따옴표부터 속성으로 읽는다.
      let nameStop = boundary;
      let close = tagEnd(boundary);
      if (close < 0 && quoted < boundary) close = tagEnd(nameStop = quoted);
      if (close < 0) continue;
      stop = close + 1;
      name = html.slice(body, nameStop).toLowerCase();
      source = html.slice(nameStop, close);
    }
    if (end < start) yield { text: html.slice(end, start) };
    end = open.lastIndex = stop;
    if (!name) continue;
    let content = "";
    if (!closing && RAW_TEXT.has(name)) {
      const close = new RegExp(`</${name}\\s*>`, "ig");
      close.lastIndex = end;
      const found = close.exec(html);
      content = html.slice(end, found?.index ?? html.length);
      end = open.lastIndex = found ? close.lastIndex : html.length;
    }
    yield { name, closing, attrs: parseAttrs(source), content, selfClosing: html[stop - 2] === "/" };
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

const NON_CONTENT = new Set("aside footer form header iframe nav script style template math svg noscript textarea".split(" "));
export const VOID_ELEMENTS = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
const CONTENT_LIMIT = 6000;

// Extract observed text for draft files. Prefer main/article and skip inert or explicitly hidden elements.
export function extractPageContent(html) {
  const frames = [];
  const open = new Map();
  const faq = [];
  let body = "";
  let primary = "";
  let detail = null;
  let details = 0;
  let summaries = 0;
  let ignored = 0;
  let main = 0;
  let inBody = false;
  let headingPair = null;
  const add = (value, chunk, limit) => value.length >= limit ? value : (value + " " + chunk).slice(0, limit);
  const clean = value => value.replace(/\s+/g, " ").trim();
  function finishHeadingPair() {
    if (!headingPair) return;
    const question = clean(headingPair.question), answer = clean(headingPair.answer);
    if (/[?？؟]$/u.test(question) && answer && faq.length < 20) faq.push({ question, answer, source: "heading" });
    headingPair = null;
  }
  for (const token of tokens(html)) {
    const { name, attrs, closing, text } = token;
    if (text !== undefined) {
      const chunk = decodeEntities(text);
      if (!inBody && chunk.trim()) inBody = true;
      if (!inBody || ignored || !chunk.trim()) continue;
      body = add(body, chunk, CONTENT_LIMIT);
      if (main) primary = add(primary, chunk, CONTENT_LIMIT);
      if (detail && details === 1) {
        const field = summaries ? "question" : "answer";
        detail[field] = add(detail[field], chunk, summaries ? 300 : 2000);
      }
      if (headingPair?.headingOpen && headingPair.question.length < 300) {
        headingPair.question = (headingPair.question + chunk).slice(0, 300);
      } else if (headingPair?.answerFrame && headingPair.answer.length < 2000) {
        headingPair.answer = (headingPair.answer + chunk).slice(0, 2000);
      }
      continue;
    }
    if (closing) {
      const start = open.get(name)?.at(-1);
      if (start === undefined) continue;
      while (frames.length > start) {
        const frame = frames.pop();
        open.get(frame.name).pop();
        ignored -= frame.hidden;
        main -= frame.primary;
        summaries -= frame.summary;
        details -= frame.details;
        if (frame === headingPair?.headingFrame) {
          headingPair.headingOpen = false;
          if (!/[?？؟]\s*$/u.test(headingPair.question)) headingPair = null;
        } else if (frame === headingPair?.answerFrame || (frame.primary && !main)) finishHeadingPair();
        if (frame.details && details === 0 && detail) {
          const question = clean(detail.question), answer = clean(detail.answer);
          if (question && answer && faq.length < 20) faq.push({ question, answer });
          detail = null;
        }
      }
      continue;
    }
    if (!HEAD_ELEMENTS.has(name)) inBody = true;
    if (VOID_ELEMENTS.has(name) || RAW_TEXT.has(name) || token.selfClosing) continue;
    const hidden = Number(NON_CONTENT.has(name) || Object.hasOwn(attrs, "hidden") || attrs["aria-hidden"]?.trim().toLowerCase() === "true"
      || /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(attrs.style ?? ""));
    const frame = { name, hidden, primary: Number(name === "main" || name === "article"),
      summary: Number(name === "summary" && details === 1), details: Number(name === "details") };
    const positions = open.get(name) ?? [];
    open.set(name, positions);
    positions.push(frames.length);
    frames.push(frame);
    ignored += frame.hidden;
    main += frame.primary;
    summaries += frame.summary;
    if (frame.details && details++ === 0) detail = ignored ? null : { question: "", answer: "" };
    if (!ignored && !details && /^h[1-6]$/.test(name)) {
      finishHeadingPair();
      if (name === "h2" || name === "h3") headingPair = { headingFrame: frame, headingOpen: true, question: "", answer: "" };
    } else if (headingPair && !headingPair.headingOpen && !headingPair.answerFrame && !ignored && !details && /^(p|li|dd)$/.test(name)) {
      headingPair.answerFrame = frame;
    }
  }
  finishHeadingPair();
  return { text: clean(primary || body), faq };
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

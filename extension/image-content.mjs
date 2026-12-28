import { decodeEntities, tokens, RAW_TEXT, VOID_ELEMENTS } from "./html.mjs";

// 이미지 수와 alt를 세고, 본문이 이미지 위주인지 판정한다. 모든 채널이 같은 HTML 문자열을 넘긴다.
// 잘못된 경고를 줄이는 쪽으로 기준을 잡는다. alt 글자도 읽을 수 있는 글로 치고, 링크 목록은 본문이
// 시작되기 전에 나온 메뉴만 뺀다. 숨긴 글(display:none)도 검색로봇이 읽는 HTML이므로 센다.
const MIN_TEXT = 40;        // 이보다 적고 제목 외의 글도 없으면 이미지가 한 장이어도 글이 없는 본문으로 본다.
const PLAIN_TEXT = 12;      // "신청이 완료되었습니다." 같은 한 문장
const SHORT_TEXT = 200;     // 서버 HTML 본문 경고와 같은 기준
const TEXT_PER_IMAGE = 10;  // 사이에 글이 없이 이어진 alt 없는 이미지 한 장당 글자
const SITE_MENU = 6;        // 링크가 이보다 적은 메뉴 뒤에는 본 메뉴가 더 나올 수 있다.
const ICON_SIZE = 32;
const MAX_SOURCES = 5;

const LANDMARKS = { navigation: "nav", contentinfo: "footer", banner: "header", complementary: "aside", main: "main" };
const SECTIONING = new Set(["main", "article", "section"]);
const NOT_COUNTED = new Set(["nav", "aside", "select"]);
const INERT = new Set(["template", "svg", "math"]);
const HOME_LINK = /^(?:https?:\/\/[^/?#]+)?\/?(?:(?:index|main)\.\w+)?(?:[?#].*)?$/i;
const NOT_TYPED = new Set("hidden submit button image reset checkbox radio file range color number".split(" "));

const textLength = (value) => decodeEntities(value).replace(/[\s\u200b]+/gu, " ").trim().length;

// div로 만든 머리글·바닥글은 역할이나 이름이 정확히 같을 때만 같은 요소로 본다.
function landmark(name, attrs) {
  const role = LANDMARKS[attrs.role?.trim().toLowerCase()];
  if (role) return role;
  if (name !== "div") return name;
  return `${attrs.id ?? ""} ${attrs.class ?? ""}`.toLowerCase().split(/\s+/).find((value) => value === "footer" || value === "header") ?? name;
}

function imageSize(attrs, side) {
  const size = attrs[side] ?? attrs.style?.match(new RegExp(`(?:^|;)\\s*${side}\\s*:\\s*(\\d+)(?:px)?\\s*(?:;|!|$)`, "i"))?.[1];
  return /^\s*\d+(?:px)?\s*$/i.test(size ?? "") ? parseInt(size, 10) : Infinity;
}

// 주소의 계정 정보·쿼리·조각·세션 ID는 남기지 않는다. 해석할 수 없는 주소는 비운다.
function imageSource(attrs) {
  const src = attrs.src?.trim();
  const source = (!src || /^data:/i.test(src) ? attrs["data-src"]?.trim() || src : src) ?? "";
  try {
    // 기준 주소가 http(s)이면 "https:/계정@호스트"를 상대 경로로 읽으므로 ftp를 쓴다.
    const { protocol, host, pathname } = new URL(source, "ftp://relative.invalid");
    if (!/^(?:https?|ftp):$/.test(protocol)) return protocol;
    return (host === "relative.invalid" ? source : `${protocol === "ftp:" ? "" : protocol}//${host}${pathname}`).split(/[?#;]/)[0].slice(0, 120);
  } catch { return ""; }
}

export function imageEvidence(html, { bodyComplete = true } = {}) {
  const found = { total: 0, missingAlt: 0, emptyAlt: 0, missingAltSources: [] };
  // 지금까지 읽은 본문 후보의 누적값. 메뉴나 바닥글이 끝나면 시작할 때의 값으로 되돌린다.
  // plain은 링크와 제목이 아닌 글자, sectionChars는 main 밖의 section·article에 든 링크 아닌 글자, run은 사이에 글이 없이 이어진 alt 없는 이미지 수, longest는 그 최댓값이다.
  let seen = { chars: 0, linkChars: 0, links: 0, plain: 0, altChars: 0, images: 0, missing: 0, named: 0, fields: 0, run: 0, longest: 0, sectionChars: 0 };
  const main = { ...seen };
  const frames = [];
  const open = new Map();
  const depth = { inert: 0, section: 0, main: 0, skipped: 0, link: 0, home: 0, heading: 0 };
  // 메뉴 앞의 이미지는 로고나 홍보 띠, 입력란 하나는 검색창으로 보고 본문에서 뺀다.
  // 메뉴가 나온 뒤의 이미지와 글, 또는 제목부터 본문이 시작된 것으로 본다.
  let started = false;
  let menuSeen = false;
  let menus = 0;
  let between = null; // 메뉴와 작은 하단 링크 사이에 있던 이미지
  const since = (start) => Object.fromEntries(Object.keys(seen).map((key) => [key, seen[key] - start[key]]));

  function close(frame) {
    open.get(frame.name).pop();
    for (const key of frame.depths) depth[key]--;
    const part = since(frame.start);
    if (frame.kind === "a" || frame.kind === "button") {
      if (part.chars) seen.links++;
      return;
    }
    if (frame.kind === "main") {
      if (depth.main) return;
      const longest = Math.max(main.longest, seen.longest);
      for (const key of Object.keys(main)) main[key] += Math.max(0, part[key]);
      main.longest = longest;
      seen.longest = Math.max(seen.longest, frame.start.longest);
      return;
    }
    // main 안에서는 메뉴까지 감싼 경우만 뺀다. 앞에 메뉴나 이미지가 있으면 링크 목록도 본문이다.
    const menu = !frame.started && !(depth.main && (menuSeen || frame.start.images)) && part.links >= 3 && part.images <= 0 && part.fields <= 0
      && part.linkChars >= part.chars * 0.8 && part.linkChars <= part.links * 25;
    // 소개 글이 든 header는 본문으로 남긴다.
    const banner = !depth.section && (frame.kind === "footer" || (frame.kind === "header" && part.chars - part.linkChars < MIN_TEXT));
    if (menu || banner || NOT_COUNTED.has(frame.kind)) seen = frame.start;
    if (menu) {
      const { images, missing, named, altChars, run, longest } = seen;
      if (!depth.main && images && part.links < SITE_MENU && (menus || longest >= 3)) between = { images, missing, named, altChars, run, longest };
      menus++;
      seen = { ...seen, images: 0, missing: 0, named: 0, altChars: 0, run: 0, longest: 0, fields: seen.fields === 1 ? 0 : seen.fields };
    }
    if (frame.kind === "nav" || (menu && part.links >= SITE_MENU)) menuSeen = true;
  }
  const closeTo = (position) => { while (frames.length > position) close(frames.pop()); };
  const last = (name) => open.get(name)?.at(-1) ?? -1;

  for (const { name, attrs, closing, selfClosing, text } of tokens(html)) {
    if (text !== undefined) {
      const chars = depth.inert ? 0 : textLength(text);
      seen.chars += chars;
      if (chars) seen.run = 0;
      if (depth.link) seen.linkChars += chars;
      else {
        if (!depth.heading) seen.plain += chars;
        if (depth.section && !depth.main) seen.sectionChars += chars;
        if (!depth.skipped && (depth.heading ? chars : menuSeen && chars > 1)) started = true;
      }
      continue;
    }
    if (closing) {
      if (last(name) >= 0) closeTo(last(name));
      continue;
    }
    if (!depth.inert) {
      if (name === "img") {
        const [width, height] = [imageSize(attrs, "width"), imageSize(attrs, "height")];
        if (Math.min(width, height) <= 1) continue; // 추적용 픽셀
        const alt = attrs.alt?.trim();
        const decorative = alt === "" || (alt === undefined
          && (/^(?:presentation|none)$/i.test(attrs.role?.trim() ?? "") || attrs["aria-hidden"]?.trim().toLowerCase() === "true"));
        found.total++;
        if (decorative) found.emptyAlt++;
        else if (!alt) {
          found.missingAlt++;
          const source = found.missingAltSources.length < MAX_SOURCES && imageSource(attrs);
          if (source && !found.missingAltSources.includes(source)) found.missingAltSources.push(source);
        }
        if (depth.home || Math.max(width, height) <= ICON_SIZE) continue; // 로고와 아이콘은 본문 이미지가 아니다.
        seen.images++;
        if (alt) { seen.named++; seen.altChars += alt.length; seen.run = 0; }
        else if (!decorative) { seen.missing++; seen.longest = Math.max(seen.longest, ++seen.run); }
        if (menuSeen && !depth.skipped) {
          if (!started && seen.fields === 1) seen.fields = 0;
          started = true;
        }
        continue;
      }
      if (name === "input" && !NOT_TYPED.has(attrs.type?.trim().toLowerCase())) {
        seen.fields += attrs.type?.trim().toLowerCase() === "password" ? 2 : 1;
      }
      if (name === "textarea") seen.fields++;
    }
    if (VOID_ELEMENTS.has(name) || RAW_TEXT.has(name) || (selfClosing && (depth.inert || INERT.has(name)))) continue;
    // 닫는 태그를 생략할 수 있는 li와, 겹칠 수 없는 a는 앞의 것을 먼저 닫는다.
    if (name === "a" && last("a") >= 0) closeTo(last("a"));
    if (name === "li" && last("li") > Math.max(last("ul"), last("ol"))) closeTo(last("li"));
    const kind = landmark(name, attrs);
    const depths = [
      INERT.has(name) && "inert", SECTIONING.has(kind) && "section", kind === "main" && "main",
      (NOT_COUNTED.has(kind) || (!depth.section && (kind === "header" || kind === "footer"))) && "skipped",
      (kind === "a" || kind === "button") && "link", kind === "a" && HOME_LINK.test(attrs.href?.trim() ?? "#") && "home",
      /^h[1-6]$/.test(name) && "heading",
    ].filter(Boolean);
    for (const key of depths) depth[key]++;
    if (!open.has(name)) open.set(name, []);
    open.get(name).push(frames.length);
    frames.push({ name, kind, depths, started, start: { ...seen } });
    if (kind === "main" && depth.main === 1) seen.run = seen.longest = 0;
  }
  closeTo(0);

  if (between && !seen.images) Object.assign(seen, between);
  const content = main.chars || main.images ? main : seen;
  const readable = content.chars + content.altChars;
  // 여러 장이면 글 없이 이어진 이미지만 본다. 이미지마다 alt나 설명이 있으면 갤러리나 목록이다.
  // 빈 alt는 장식이므로 한두 장이면 본문 이미지로 보지 않는다. 여러 장이면 본문을 조각낸 이미지일 수 있다.
  const informative = content.missing + content.named;
  const pictures = informative === 1 || content.longest >= 2 || (!informative && content.images >= 3);
  const form = content.fields >= Math.max(1, Math.min(2, content.images));
  // 한 문장짜리 안내에 그림이 붙은 화면은 이미지 위주로 보지 않는다. 이미지가 이어지면 문장이 있어도 본다.
  const notice = content.longest < 2 && (content.plain >= PLAIN_TEXT || (content.links > 0 && content.chars >= PLAIN_TEXT));
  // main을 이미지에만 쓰고 글은 옆의 section에 둔 화면은 seen.sectionChars로 거른다.
  const imageOnly = !form && seen.sectionChars < SHORT_TEXT && ((pictures && readable < MIN_TEXT && !notice)
    || (content.longest >= 3 && readable < SHORT_TEXT && readable < content.longest * TEXT_PER_IMAGE));
  return { ...found, contentImages: content.images, textChars: content.chars, imageOnly: bodyComplete ? imageOnly : null };
}

export const IMAGE_COPY = {
  en: {
    images: "Images", content: "Image-only content",
    counts: "Total: {total} · without an alt attribute: {missing} · decorative (empty alt): {empty}",
    sources: "Without alt: ", partial: "Counted in the part that was read",
    warning: "Main content: {chars} characters of text, images: {images}. Search engines and AI may not be able to read information that exists only inside images. Add the key information as HTML text and describe meaningful images with alt",
    scripted: "If JavaScript renders this page, also check the rendered HTML",
  },
  ko: {
    images: "이미지", content: "이미지 위주 본문",
    counts: "{total}개 · alt 없음 {missing}개 · 장식용(빈 alt) {empty}개",
    sources: "alt 없는 이미지: ", partial: "읽은 범위에서 센 수",
    warning: "본문 글자 {chars}자, 본문 이미지 {images}개. 이미지 안에만 있는 내용은 검색엔진과 AI가 읽지 못할 수 있음. 핵심 내용은 HTML 글자로 넣고, 뜻이 있는 이미지에는 alt로 설명을 넣으세요",
    scripted: "JavaScript로 그리는 화면이라면 렌더링된 HTML도 확인하세요",
  },
  ja: {
    images: "画像", content: "画像中心の本文",
    counts: "{total}件 · alt なし {missing}件 · 装飾用（空の alt）{empty}件",
    sources: "alt のない画像: ", partial: "読み取った範囲の件数",
    warning: "本文の文字数は {chars}、本文の画像は {images}件です。画像の中にしかない情報は検索エンジンや AI が読み取れない可能性があります。重要な内容を HTML テキストで記載し、意味のある画像には alt で説明を付けてください",
    scripted: "JavaScript で描画するページの場合は、レンダリング後の HTML も確認してください",
  },
  es: {
    images: "Imágenes", content: "Contenido formado por imágenes",
    counts: "Total: {total} · sin atributo alt: {missing} · decorativas (alt vacío): {empty}",
    sources: "Sin alt: ", partial: "Recuento de la parte leída",
    warning: "Contenido principal: {chars} caracteres de texto, imágenes: {images}. Es posible que los buscadores y la IA no puedan leer la información que solo aparece dentro de imágenes. Añade la información clave como texto HTML y describe con alt las imágenes relevantes",
    scripted: "Si JavaScript genera esta página, comprueba también el HTML renderizado",
  },
  zh: {
    images: "图片", content: "正文以图片为主",
    counts: "{total} 张 · 缺少 alt {missing} 张 · 装饰图片（空 alt）{empty} 张",
    sources: "缺少 alt 的图片: ", partial: "仅统计已读取的部分",
    warning: "正文文字 {chars} 个字符，正文图片 {images} 张。搜索引擎和 AI 可能无法读取仅存在于图片中的信息。请将关键内容写成 HTML 文本，并用 alt 描述有意义的图片",
    scripted: "如果页面由 JavaScript 渲染，请同时检查渲染后的 HTML",
  },
};

// 웹 화면에도 함수째 넣으므로 IMAGE_COPY 밖의 이름을 쓰지 않는다.
export function imageFindings(images, lang) {
  if (!images) return [];
  const copy = IMAGE_COPY[lang] ?? IMAGE_COPY.en;
  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);
  const findings = [{ level: "INFO", label: copy.images, checkId: "images", detail: [
    fill(copy.counts, { total: images.total, missing: images.missingAlt, empty: images.emptyAlt }),
    ...(images.missingAltSources.length ? [copy.sources + images.missingAltSources.join(", ")] : []),
    ...(images.imageOnly === null ? [copy.partial] : []),
  ].join(" · ") }];
  if (images.imageOnly) findings.unshift({ level: "WARN", label: copy.content, checkId: "image-content", detail: [
    fill(copy.warning, { chars: images.textChars, images: images.contentImages }),
    ...(images.textChars ? [] : [copy.scripted]),
  ].join(". ") });
  return findings;
}

export function localizeImageItems(items, images, lang) {
  const findings = imageFindings(images, lang);
  return items.map((item) => {
    const finding = findings.find(({ checkId }) => checkId === item.checkId);
    return finding ? { ...item, label: finding.label, detail: finding.detail } : item;
  });
}

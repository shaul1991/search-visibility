import { detectFramework } from "./framework-detect.mjs";
import { snippets } from "./publishing.mjs";
import { analyzeJsonLd } from "./structured-data.mjs";
import { parseHtml, tokens } from "./html.mjs";
import { pageEvidenceFromHtml, generateGeoAssets } from "./generate-assets.mjs";

const profiles = {
  product: ["Product", "price", "availability", "image"],
  article: ["Article", "author", "datePublished", "headline"],
  docs: ["TechArticle", "headline", "dateModified"],
  local: ["LocalBusiness", "address", "telephone"],
  software: ["SoftwareApplication", "operatingSystem", "offers"],
  company: ["Organization", "name", "url"],
  repository: ["SoftwareSourceCode", "codeRepository", "programmingLanguage"],
  page: ["WebPage", "name", "description"],
};
const normalize = (text) => text.normalize("NFKC").toLowerCase();
const terms = (text) => normalize(text).match(/[\p{L}\p{N}]{2,}/gu) || [];
const escape = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const percent = (n, d) => (d ? Math.round((n * 100) / d) : null);
const overlap = (query, text) => {
  const words = [...new Set(terms(query))].slice(0, 30);
  const body = normalize(text);
  return percent(words.filter((w) => body.includes(w)).length, words.length);
};

export function candidates(question, passages) {
  return passages
    .map((text, index) => ({
      position: index + 1,
      excerpt: text.slice(0, 350),
      termCoverage: overlap(question, text),
    }))
    .filter((row) => row.termCoverage > 0)
    .sort((a, b) => b.termCoverage - a.termCoverage)
    .slice(0, 3);
}

export function reviewPage(
  { html, url, type, robotsHeaders, mergedHeaders = false, bodyComplete = true },
  questions = [],
) {
  const parsed = parseHtml(html);
  const page = pageEvidenceFromHtml(html, url, {
    parsed,
    robotsHeaders,
    mergedHeaders,
    headersObserved: Array.isArray(robotsHeaders),
    bodyComplete,
  });
  const inferred =
    page.price || page.existingTypes.includes("Product")
      ? "product"
      : page.publishedAt || page.type === "article"
        ? "article"
        : /\/docs?\//.test(page.url)
          ? "docs"
          : "page";
  type ??= inferred;
  if (!Object.hasOwn(profiles, type)) throw new Error("pages[].type");
  const levels = [],
    skipped = [],
    links = [],
    images = [],
    dates = [],
    entities = [];
  const base = new URL(page.url);
  let previous = 0;
  for (const { name, attrs, closing } of tokens(html)) {
    if (!name || closing) continue;
    if (/^h[1-6]$/.test(name)) {
      const level = Number(name[1]);
      if (level > previous + 1) skipped.push(levels.length + 1);
      levels.push(level);
      previous = level;
    }
    if (name === "a" && attrs.href && links.length < 500) {
      try {
        const link = new URL(attrs.href, new URL(parsed.baseHref || page.url, base));
        link.hash = "";
        if (/^https?:$/.test(link.protocol) && !link.username && !link.password)
          links.push({ url: link.href, external: link.origin !== base.origin });
      } catch {
        /* malformed link */
      }
    }
    if (name === "img" && images.length < 100)
      images.push({ alt: attrs.alt ?? null, width: attrs.width, height: attrs.height, loading: attrs.loading });
    if (name === "time" && attrs.datetime && dates.length < 30) dates.push(attrs.datetime);
    if (name === "meta" && attrs.property === "article:modified_time" && dates.length < 30)
      dates.push(attrs.content);
  }
  const lines = page.text
    .split(/(?<=[.!?])\s+|(?<=[。！？])\s*/u)
    .filter(Boolean)
    .slice(0, 250);
  const counts = new Map();
  for (const word of terms(page.text)) counts.set(word, (counts.get(word) || 0) + 1);
  const keywords = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12);
  const duplicates = [...new Set(lines.filter((s, i) => s.length >= 24 && lines.indexOf(s) !== i))];
  const heading = parsed.h1[0]?.trim().slice(0, 90);
  const summary = lines.find((line) => line.length >= 24 && line.length <= 180 && !/[?？]$/.test(line));
  const edits = [];
  if (!page.noindex && bodyComplete) {
    if (heading && heading !== parsed.title)
      edits.push({
        field: "title",
        before: parsed.title,
        after: heading,
        html: "<title>" + escape(heading) + "</title>",
      });
    if (summary && summary !== parsed.meta.description)
      edits.push({
        field: "description",
        before: parsed.meta.description ?? null,
        after: summary,
        html: '<meta name="description" content="' + escape(summary) + '">',
      });
  }
  const [schema, ...reviewFields] = profiles[type];
  const fields = new Set();
  for (const block of parsed.jsonLd) {
    let data;
    try {
      data = JSON.parse(block);
    } catch {
      continue;
    }
    for (const node of [data?.["@graph"] ?? data].flat()) {
      if (typeof node?.name === "string") entities.push({ name: node.name, type: node["@type"] });
      if ([node?.["@type"]].flat().includes(schema)) {
        for (const key of Object.keys(node)) if (node[key] != null && node[key] !== "") fields.add(key);
        if (node.offers)
          for (const offer of [node.offers].flat())
            for (const key of ["price", "availability"]) if (offer?.[key] != null) fields.add(key);
      }
    }
  }
  const answers = [...new Set([...questions, ...page.faq.map((f) => f.question)])]
    .slice(0, 60)
    .map((question) => ({
      question,
      exactFaq: page.faq.find((f) => normalize(f.question) === normalize(question))?.answer ?? null,
      candidates: candidates(question, lines),
    }));
  const excerptLength = page.text.length;
  const sources = links.filter((l) => l.external).map((l) => l.url);
  const structured = analyzeJsonLd(parsed.jsonLd);
  const signals = {
    structured: structured.blocks
      .filter((b) => b.level === "PASS" || b.level === "FAIL")
      .map((b) => b.level === "PASS"),
    content: [parsed.h1.length === 1, !skipped.length, Boolean(summary), !duplicates.length && lines.length > 0],
    geo: [
      Boolean(sources.length),
      Boolean(page.publishedAt || dates.length),
      Boolean(page.siteName || entities.length),
      Boolean(page.existingTypes.length),
    ],
    aeo: answers.map((a) => Boolean(a.exactFaq)),
    social: ["og:title", "og:image", "og:description", "twitter:card"].map((key) => Boolean(parsed.meta[key])),
  };
  return {
    excerptLength,
    excerptLimit: 6000,
    url: page.url,
    type,
    lang: parsed.lang,
    alternates: parsed.alternates.slice(0, 100).flatMap((a) => {
      if (!a.href) return [];
      try {
        return [{ lang: a.lang, href: new URL(a.href, base).href }];
      } catch {
        return [];
      }
    }),
    headersObserved: page.headersObserved,
    bodyComplete,
    noindex: page.noindex,
    title: parsed.title,
    description: parsed.meta.description ?? null,
    titleOverlap: overlap(parsed.title || "", page.text),
    descriptionOverlap: overlap(page.description || "", page.text),
    levels: levels.slice(0, 100),
    skipped: skipped.slice(0, 100),
    keywords,
    duplicates,
    images,
    meanSentenceLength: lines.length ? Math.round(lines.join("").length / lines.length) : null,
    answers,
    sources,
    links,
    dates: [page.publishedAt, ...dates].filter(Boolean).slice(0, 30),
    entities,
    framework: detectFramework({ html, meta: parsed.meta }),
    schema,
    reviewFields,
    missingFields: reviewFields.filter((key) => !fields.has(key)),
    structured,
    existingTypes: page.existingTypes,
    evidence: lines.filter((s) => /\d/u.test(s)).slice(0, 10),
    edits,
    snippets: snippets(edits),
    faqDraft:
      page.noindex || !bodyComplete
        ? []
        : page.faq.map(
            ({ question, answer }) => "<h2>" + escape(question) + "</h2>\n<p>" + escape(answer) + "</p>",
          ),
    headingDraft: levels
      .slice(0, 100)
      .reduce((levels, n) => [...levels, Math.min(n, (levels.at(-1) || 0) + 1)], []),
    preview: {
      url: page.url,
      title: edits.find((e) => e.field === "title")?.after ?? parsed.title,
      description: edits.find((e) => e.field === "description")?.after ?? parsed.meta.description,
    },
    drafts: generateGeoAssets({ pages: [page], targets: ["json-ld"] }),
    signals,
    coverage: Object.fromEntries(
      Object.entries(signals).map(([k, v]) => [
        k,
        bodyComplete ? percent(v.filter(Boolean).length, v.length) : null,
      ]),
    ),
  };
}

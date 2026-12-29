import { priorities } from "./action-plan.mjs";
import { attribution } from "./publishing.mjs";
import { buildPortfolioSummary } from "./popup-export.mjs";
import { reviewPage, candidates } from "./content-review.mjs";
import { changeReview, factReview } from "./change-review.mjs";
import { analyzeObservations } from "./observations.mjs";
import { parseSearchPerformance } from "./search-performance.mjs";
import { withLocale } from "./locale.mjs";

function editorialQueue(ai, pages, rivals) {
  const groups = new Map();
  for (const gap of ai?.competition?.citationGaps ?? []) {
    const key = JSON.stringify([gap.query, gap.engine, gap.locale]);
    const rows = groups.get(key) ?? [];
    rows.push(gap);
    groups.set(key, rows);
  }
  return [...groups.values()]
    .sort((a, b) => b.length - a.length)
    .slice(0, 50)
    .map((rows) => {
      const { query, engine, locale } = rows[0];
      const options = pages
        .filter((page) => !page.noindex && page.bodyComplete)
        .flatMap((page) => {
          const answer = page.answers.find((a) => a.question === query);
          const hits = answer?.candidates ?? candidates(query, [page.title || "", page.description || ""]);
          return hits.length ? [{ url: page.url, ...hits[0] }] : [];
        })
        .sort((a, b) => b.termCoverage - a.termCoverage)
        .slice(0, 3);
      const references = [...new Set(rows.flatMap((r) => r.competitors.flatMap((c) => c.matchedSources)))].slice(
        0,
        20,
      );
      const sources = rivals.filter((r) => references.includes(r.url));
      const own = pages.find((p) => p.url === options[0]?.url);
      const gaps = sources.map((r) => ({
        url: r.url,
        termsToReview: r.keywords.map(([term]) => term).filter((t) => !own?.keywords.some(([k]) => k === t)),
        questions: r.answers
          .filter((a) => a.exactFaq && !own?.answers.some((o) => o.question === a.question && o.exactFaq))
          .map((a) => a.question),
      }));
      const answer = own?.answers.find((a) => a.question === query);
      const brief = {
        heading: query,
        excerpt: answer?.exactFaq ?? answer?.candidates[0]?.excerpt ?? null,
        source: own?.url ?? null,
        outline: [query, ...new Set(gaps.flatMap((g) => g.questions).filter((q) => q !== query))],
      };
      return {
        query,
        engine,
        locale,
        runs: rows.length,
        options,
        gaps,
        brief,
        task: options.length ? "review-page" : "consider-new-page",
        references,
        repeat: ai.records
          .filter((r) => r.query === query && r.engine === engine && r.locale === locale)
          .map(({ query, engine, locale, region, mode, run }) => ({ query, engine, locale, region, mode, run })),
      };
    });
}

function networks(pages) {
  return pages.map((p) => {
    const targets = new Set(p.links.map((l) => l.url));
    const internal = pages.filter((other) => other !== p && new URL(other.url).origin === new URL(p.url).origin);
    const related = internal.flatMap((q) => {
      if (!q.title || q.noindex || targets.has(q.url)) return [];
      const common = p.keywords
        .filter(([term]) => q.keywords.some(([word]) => term === word))
        .map(([term]) => term);
      return common.length >= 2 ? [{ target: q.url, anchor: q.title, common }] : [];
    });
    return {
      url: p.url,
      outgoing: [...targets],
      related,
      entities: p.entities,
      sharedTitles: internal.filter((q) => p.title && p.title === q.title).map((q) => q.url),
    };
  });
}

function opportunities(search) {
  if (!search?.impressions || !["query", "page"].includes(search.dimension)) return [];
  const avg = search.clicks / search.impressions;
  return search.rows
    .filter((r) => r.impressions > 0 && r.clicks / r.impressions < avg)
    .map((r) => ({ dimension: search.dimension, ...r, ctr: r.clicks / r.impressions, referenceCtr: avg }))
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 50);
}

export function runLab(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("input");
  const {
    pages = [],
    competitorPages = [],
    questions = [],
    after,
    before,
    observations = [],
    facts = {},
    queryPages = [],
  } = input;
  if (
    ![pages, competitorPages, questions, observations, queryPages].every(Array.isArray) ||
    pages.length + competitorPages.length > 30 ||
    questions.length > 50 ||
    questions.some((q) => typeof q !== "string" || !q.trim() || q.length > 500) ||
    [...pages, ...competitorPages].some((p) => typeof p?.html !== "string" || p.html.length > 2097152) ||
    !(
      pages.length ||
      observations.length ||
      after ||
      input.searchConsole ||
      queryPages.length ||
      input.conversions?.length ||
      input.reports?.length
    )
  )
    throw new Error("pages / questions / observations / after / searchConsole / queryPages");
  if (before && !after) throw new Error("after");
  if (after && (after.schemaVersion !== 1 || !Array.isArray(after.site?.pages)))
    throw new Error("after · report.json");
  if (
    input.reports &&
    (!Array.isArray(input.reports) ||
      input.reports.length > 10 ||
      input.reports.some((r) => r?.schemaVersion !== 1 || !Array.isArray(r.site?.pages)))
  )
    throw new Error("reports · report.json");
  return withLocale(input.lang ?? "en", () => {
    const ai = observations.length ? analyzeObservations(input) : after?.ai;
    const prompts = [
      ...new Set([...questions, ...(ai?.competition?.citationGaps ?? []).map((g) => g.query)]),
    ].slice(0, 50);
    const reviews = pages.map((p) => reviewPage(p, prompts));
    const observedDates = reviews.map((p) => ({
      url: p.url,
      dates: p.dates
        .filter((v) => typeof v === "string" && Number.isFinite(Date.parse(v)))
        .sort((a, b) => Date.parse(a) - Date.parse(b)),
    }));
    const olderThan = input.reviewBefore;
    if (olderThan && !Number.isFinite(Date.parse(olderThan))) throw new Error("reviewBefore");
    const oldPages = olderThan
      ? observedDates.filter((d) => d.dates.length && Date.parse(d.dates.at(-1)) < Date.parse(olderThan))
      : null;
    const rivals = competitorPages.map((p) => reviewPage(p, prompts));
    const conflicts = new Map();
    for (const { query, url } of queryPages) {
      if (typeof query !== "string" || typeof url !== "string") throw new Error("queryPages");
      const set = conflicts.get(query) ?? new Set();
      set.add(url);
      conflicts.set(query, set);
    }
    const search = input.searchConsole ? parseSearchPerformance(input.searchConsole) : after?.searchPerformance;
    return {
      priorities: priorities(after?.site?.pages ?? []),
      portfolio: buildPortfolioSummary(input.reports),
      conversions: attribution(input.conversions),
      pages: reviews,
      network: networks(reviews),
      olderDateCandidates: oldPages,
      localizedPages: reviews.map((p) => ({
        url: p.url,
        lang: p.lang,
        alternates: p.alternates.map((a) => {
          const other = reviews.find((o) => o.url === a.href);
          return {
            ...a,
            observedLanguage: other?.lang ?? null,
            returnLink: other ? other.alternates.some((t) => t.href === p.url) : null,
          };
        }),
      })),
      ai,
      editorialQueue: editorialQueue(ai, reviews, rivals),
      factsToVerify: factReview(facts, observations, input.officialFacts),
      opportunities: opportunities(search),
      competingPages: [...conflicts].filter(([, s]) => s.size > 1).map(([query, s]) => ({ query, urls: [...s] })),
      history: changeReview(input),
      change: input.change,
      patches: reviews.flatMap((p) => p.edits.map((e) => ({ url: p.url, ...e }))),
    };
  });
}

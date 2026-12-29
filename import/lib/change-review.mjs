import { compareReports } from "./visibility-comparison.mjs";
import { checkProbeFacts, inspectProbeAnswer } from "./probe-evidence.mjs";

function validDate(value) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

export function factReview(facts = {}, answers = [], references = []) {
  const expected = checkProbeFacts(facts);
  if (!Array.isArray(references) || references.length > 30) throw new Error("officialFacts");
  const scoped = references.map((ref) => {
    if (!validDate(ref.from) || (ref.until && (!validDate(ref.until) || ref.until < ref.from)) || !ref.label)
      throw new Error("officialFacts");
    const url = new URL(ref.source);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password)
      throw new Error("officialFacts.source");
    const values = checkProbeFacts({ [ref.label]: ref.value });
    const key = [...values.keys()][0];
    if (expected.has(key)) throw new Error("facts / officialFacts");
    return { ref, key, values };
  });
  return answers.flatMap(({ answer, engine, query, observedAt, region, locale }) => {
    if (typeof answer !== "string") return [];
    const date = observedAt.slice(0, 10);
    const active = new Map(expected);
    const evidence = new Map();
    for (const { ref, key, values } of scoped) {
      if (
        date < ref.from ||
        (ref.until && date > ref.until) ||
        (ref.region && region !== ref.region) ||
        (ref.locale && locale !== ref.locale)
      )
        continue;
      if (active.has(key)) throw new Error("Overlapping officialFacts");
      active.set(key, values.get(key));
      evidence.set(key, ref);
    }
    const result = inspectProbeAnswer(answer, [], active, query);
    return result.factMismatches.map((m) => ({
      engine,
      query,
      observedAt,
      region,
      locale,
      reference: evidence.get(m.label),
      ...m,
    }));
  });
}

// Deploy previews must not convert incomplete fetches to fixes.
export function deployment(before, after) {
  const old = new Map(before.map((p) => [p.target, p]));
  if (old.size !== before.length) throw new Error("Duplicate target");
  const changes = [];
  const seen = new Set();
  for (const page of after) {
    const { target } = page;
    if (seen.has(target)) throw new Error("Duplicate target");
    seen.add(target);
    const previous = old.get(target);
    if (
      !previous ||
      [previous, page].some((p) => {
        const status = p.status ?? p.indexing?.httpStatus;
        return p.truncated || p.indexing?.bodyComplete === false || (status != null && (status < 200 || status >= 300));
      }) ||
      previous.error ||
      page.error ||
      previous.pageAccess ||
      page.pageAccess ||
      previous.indexing?.intent !== page.indexing?.intent
    ) {
      changes.push({ target, state: previous ? "unverified" : "added" });
      continue;
    }
    for (const rule of ["noindex", "blocked-ai-bots", "missing-canonical"]) {
      const from = previous.ciRules?.[rule]?.status,
        to = page.ciRules?.[rule]?.status;
      if (from === "skipped" && to === "skipped") continue;
      const state =
        from === "pass" && to === "fail"
          ? "regression"
          : from === "fail" && to === "pass"
            ? "resolved"
            : [from, to].every((x) => ["pass", "fail"].includes(x))
              ? "stable"
              : "unverified";
      if (state !== "stable") changes.push({ target, rule, state, from, to });
    }
    if (
      previous.structuredData &&
      page.structuredData &&
      !page.structuredData.omittedBlocks &&
      !previous.structuredData.omittedBlocks &&
      Array.isArray(page.structuredData.types) &&
      Array.isArray(previous.structuredData.types)
    )
      for (const type of previous.structuredData.types ?? [])
        if (!page.structuredData.types?.includes(type)) changes.push({ target, rule: type, state: "schema-loss" });
  }
  for (const target of old.keys()) if (!seen.has(target)) changes.push({ target, state: "missing" });
  return changes;
}

function pageMetrics(before, after, comparison) {
  const latest = after.searchPerformance;
  if (!comparison.searchPerformance.comparable || latest?.dimension !== "page") return [];
  const old = new Map(before.searchPerformance.rows.map((r) => [r.label, r]));
  return latest.rows.flatMap((row) => {
    const prev = old.get(row.label);
    if (!prev) return [];
    return [
      {
        url: row.label,
        clicks: row.clicks - prev.clicks,
        impressions: row.impressions - prev.impressions,
        ctr:
          row.impressions && prev.impressions
            ? row.clicks / row.impressions - prev.clicks / prev.impressions
            : null,
      },
    ];
  });
}

export function changeReview({ before, after, change }) {
  if (!before || !after) return null;
  const comparison = compareReports(before, after);
  const deltas = pageMetrics(before, after, comparison);
  const treated = deltas.find((d) => d.url === change?.target);
  const control = deltas.find((d) => d.url === change?.control);
  const interval =
    validDate(change?.date) &&
    before.searchPerformance?.scope?.period?.end < change?.date &&
    change?.date <= after.searchPerformance?.scope?.period?.start;
  const contrast =
    interval && treated && control && treated !== control
      ? {
          clicks: treated.clicks - control.clicks,
          ctr: treated.ctr !== null && control.ctr !== null ? treated.ctr - control.ctr : null,
        }
      : null;
  const { generatedAt, ...stable } = comparison;
  return {
    change,
    comparison: stable,
    deltas,
    contrast,
    declines: deltas.filter((d) => d.clicks < 0),
    deployment:
      Number.isInteger(before.site?.ruleset) && before.site.ruleset === after.site?.ruleset
        ? deployment(before.site?.pages ?? [], after.site?.pages ?? [])
        : null,
  };
}

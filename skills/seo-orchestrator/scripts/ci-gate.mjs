import { CRAWLERS } from "./robots.mjs";
import { isSearchScope } from "./index-status.mjs";
import { t } from "./locale.mjs";

export const CI_RULES = ["noindex", "missing-canonical", "blocked-ai-bots"];
const searchBots = new Set(CRAWLERS.filter(({ role }) => role === "ai-search").map(({ agent }) => agent));

export function validateCiRules(rules) {
  if (!Array.isArray(rules) || !rules.length || rules.some(rule => !CI_RULES.includes(rule)) ||
      new Set(rules).size !== rules.length) {
    const supported = CI_RULES.join(", ");
    throw new Error(t(`failOn에는 다음 규칙 ID를 중복 없이 하나 이상 지정하세요. ${supported}`,
      `failOn requires one or more distinct supported rule IDs. Supported rules: ${supported}`));
  }
  return [...rules];
}

const check = (status, reason, values = []) => ({ status, reason, values });

function checkNoindex(indexing) {
  if (!indexing) return check("unverified", "indexing-evidence-missing");
  if (indexing.intent === "exclude") return check("skipped", "intentionally-excluded");
  if (indexing.intent !== "index") return check("unverified", "indexing-intent-unspecified");
  const blocks = indexing.blocks.filter(({ directive }) => ["noindex", "none"].includes(directive));
  const confirmed = blocks.filter(({ scope, ambiguous }) => !ambiguous && isSearchScope(scope));
  if (confirmed.length) {
    const scopes = [...new Set(confirmed.map(({ scope }) => scope))].sort();
    return check("fail", "indexing-directive", scopes);
  }
  if (blocks.some(({ ambiguous }) => ambiguous) || indexing.omitted || !indexing.headersObserved || indexing.bodyComplete === false) {
    return check("unverified", "indexing-evidence-incomplete");
  }
  return check("pass", "no-indexing-directive");
}

function checkCanonical(indexing, canonical, bodyComplete) {
  if (canonical?.html?.length || canonical?.header?.length) return check("pass", "canonical-declared");
  if (!canonical || !indexing?.headersObserved || !bodyComplete || indexing.bodyComplete === false) {
    return check("unverified", "canonical-evidence-incomplete");
  }
  return check("fail", "canonical-absent");
}

function checkSearchBots(crawlers) {
  const bots = (crawlers ?? []).filter(({ agent }) => searchBots.has(agent));
  const blocked = bots.filter(({ decision }) => decision === "blocked").map(({ agent }) => agent).sort();
  if (blocked.length) return check("fail", "crawler-blocked", blocked);
  if (bots.filter(({ decision }) => decision === "allowed").length !== searchBots.size) {
    return check("unverified", "robots-unverified");
  }
  return check("pass", "no-crawler-block");
}

export function checkCiRules({ indexing, canonical, crawlers, bodyComplete = true }) {
  const status = indexing?.httpStatus;
  if (status != null && (status < 200 || status >= 300)) {
    return Object.fromEntries(CI_RULES.map(rule => [rule, check("unverified", "page-http-error", [String(status)])]));
  }
  return {
    noindex: checkNoindex(indexing),
    "missing-canonical": checkCanonical(indexing, canonical, bodyComplete),
    "blocked-ai-bots": checkSearchBots(crawlers),
  };
}

// The checklist uses this function in its standalone browser script.
export function evaluateCiGate(rules, pages, { incomplete = false, auditError = false } = {}) {
  const checks = pages.flatMap(({ target, ciRules }) => rules.map(rule => ({
    rule, target, ...(ciRules?.[rule] ?? { status: "unverified", reason: "rule-unobserved", values: [] }),
  })));
  const failed = checks.some(({ status }) => status === "fail");
  const unresolved = checks.some(({ status }) => status === "unverified");
  const reason = auditError ? "audit-error" : !pages.length ? "no-pages" : incomplete ? "audit-incomplete" : null;
  const status = auditError ? "unverified" : failed ? "fail" : reason || unresolved ? "unverified" : "pass";
  return { status, rules, checks, ...(reason && { reason }) };
}

export function evaluateSiteCiGate(rules, site) {
  const { pages, crawl } = site;
  return evaluateCiGate(rules, pages.map(page => ({ ...page, target: page.finalUrl ?? page.target })), {
    incomplete: site.truncated || crawl?.truncated,
    auditError: Boolean(site.discoveryErrors?.length || pages.some(page => page.error) || crawl?.errors?.length),
  });
}

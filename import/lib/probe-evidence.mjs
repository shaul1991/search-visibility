import { t } from "./locale.mjs";

const clean = value => value.normalize("NFKC").trim().toLowerCase();
const positive = /\b(?:recommend|excellent|reliable|easy to use|strong choice)\b|추천|우수|안정적/iu;
const negative = /\b(?:avoid|unreliable|poor|difficult to use|not recommended)\b|비추천|불안정|어렵/iu;
const negativeTerms = new RegExp(negative.source, "giu");

export function checkProbeFacts(facts = {}) {
  if (!facts || typeof facts !== "object" || Array.isArray(facts) || Object.keys(facts).length > 30) {
    throw new Error(t("facts에는 최대 30개 항목의 객체를 지정하세요.", "facts must be an object with up to 30 entries."));
  }
  const pairs = Object.entries(facts).map(([label, input]) => {
    const values = Array.isArray(input) ? input : [input];
    if (!label.trim() || label.length > 100 || !values.length || values.length > 20 ||
        !values.every(value => typeof value === "string" && value.trim() && value.length <= 300)) {
      throw new Error(t("facts 값은 비어 있지 않은 문자열 또는 허용 값 배열이어야 합니다.", "facts values must be nonempty strings or arrays of accepted strings."));
    }
    return [clean(label), values.map(clean)];
  });
  if (new Set(pairs.map(([label]) => label)).size !== pairs.length) {
    throw new Error(t("정규화 후 같은 기준 정보 이름을 한 번만 지정하세요.", "Use distinct fact labels after normalization."));
  }
  return new Map(pairs);
}

function containsPhrase(text, phrase) {
  const normalized = phrase.replace(/_/g, " ").replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  const particle = /[가-힣]$/u.test(phrase) ? "(?:은|는|이|가|을|를|의|에|에서|에게|와|과|도|로|으로|입니다|인가요)?" : "";
  return new RegExp(`(?<![\\p{L}\\p{N}])${normalized}${particle}(?![\\p{L}\\p{N}])`, "u").test(text);
}

function matchesFact(value, expected) {
  if (expected.includes(value)) return true;
  const listed = value.split(/[,;、]/u).map(item => item.trim());
  return listed.length > 1 && listed.every(item => expected.includes(item));
}

export function inspectProbeAnswer(answer, mentionPatterns, facts, query = "") {
  const context = answer.split(/[.!?。！？\n]+/u).filter(part => mentionPatterns.some(pattern => pattern.test(part)));
  const negativeContext = context.some(part => negative.test(part));
  const positiveContext = context.some(part => positive.test(part.replace(negativeTerms, "")));
  const sentiment = positiveContext === negativeContext ? "neutral" : positiveContext ? "positive" : "negative";
  const mismatches = [];
  const labeledFacts = new Set();
  for (const line of answer.split(/\r?\n/)) {
    const found = /^\s*[-*]?\s*\**([^:：]{1,100})[:：]\**\s*(.{1,300})\s*$/u.exec(line);
    if (!found) continue;
    const label = clean(found[1].replace(/\*+$/u, ""));
    const expected = facts.get(label);
    const value = clean(found[2]);
    if (expected && value) {
      labeledFacts.add(label);
      if (!matchesFact(value, expected)) mismatches.push({ label, value, expected });
    }
    if (mismatches.length === 30) break;
  }
  const question = clean(query).replace(/_/g, " ");
  const text = clean(answer).replace(/_/g, " ");
  const missingFacts = [...facts].flatMap(([label, expected]) =>
    containsPhrase(question, label) && !labeledFacts.has(label) && !containsPhrase(text, label) &&
      !expected.some(value => containsPhrase(text, value)) ? [{ label, expected }] : []);
  return { sentiment, factMismatches: mismatches, ...(missingFacts.length && { missingFacts }) };
}

export function probeCitationDomains(records) {
  const hits = new Map();
  for (const record of records) {
    const domains = new Set(record.sources.map(value => new URL(value))
      .filter(url => !(url.hostname === "vertexaisearch.cloud.google.com" && url.pathname.startsWith("/grounding-api-redirect/")))
      .map(url => url.hostname.toLowerCase().replace(/\.$/, "")));
    for (const domain of domains) hits.set(domain, (hits.get(domain) ?? 0) + 1);
  }
  return [...hits].map(([domain, answers]) => ({ domain, answers }))
    .sort((a, b) => b.answers - a.answers || a.domain.localeCompare(b.domain, "en")).slice(0, 20);
}

export function probeReportSection(ai) {
  const answers = (ai.records ?? []).filter(record => record.probe);
  const failures = (ai.failures ?? []).filter(record => record.probe === true);
  if (!answers.length && !failures.length) return undefined;
  const brands = new Map((ai.competition?.brands ?? []).map(({ brand, own }) => [brand, { brand, own, mentions: 0 }]));
  if (!brands.size && ai.definition?.brand) {
    const brand = ai.definition.brand;
    brands.set(brand, { brand, own: true, mentions: 0 });
  }
  let totalMentions = 0;
  const byModel = new Map();
  for (const answer of answers) {
    const { engine, model, mode, mentioned, probe } = answer;
    const key = JSON.stringify([engine, model, mode]);
    if (!byModel.has(key)) byModel.set(key, { engine, model, mode, sampleSize: 0, mentions: 0 });
    const modelData = byModel.get(key);
    modelData.sampleSize++;
    if (mentioned) modelData.mentions++;
    for (const { brand } of probe.mentionOrder) {
      if (!brands.has(brand)) continue;
      brands.get(brand).mentions++;
      totalMentions++;
    }
  }
  return {
    evidence: "provider-api-observations",
    sampleSize: answers.length,
    failedAttempts: failures.length,
    byModel: [...byModel.values()].map(row => ({ ...row, mentionRate: row.mentions / row.sampleSize })),
    brands: [...brands.values()].map(row => ({
      ...row, mentionRate: answers.length ? row.mentions / answers.length : null,
      shareOfVoice: totalMentions ? row.mentions / totalMentions : null,
    })),
    citationDomains: probeCitationDomains(answers),
    factCheck: {
      method: "heuristic-labeled-values-and-query-coverage",
      mismatches: answers.reduce((sum, record) => sum + record.probe.factMismatches.length, 0),
      omissions: answers.reduce((sum, record) => sum + (record.probe.missingFacts?.length ?? 0), 0),
    },
  };
}

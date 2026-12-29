import { t, currentLocale } from "./locale.mjs";
import { checkProbeFacts, inspectProbeAnswer, probeCitationDomains } from "./probe-evidence.mjs";

function requiredText(value, field) {
  if (typeof value !== "string" || !value.trim()) throw new Error((currentLocale() === "en" ? `${field} must be a nonempty string.` : `${field}에는 문자열을 입력하세요.`));
  return value.trim();
}

function list(value, field) {
  if (!Array.isArray(value)) throw new Error((currentLocale() === "en" ? `${field} must be an array.` : `${field}에는 배열을 입력하세요.`));
  return value;
}

function parseSource(value, field) {
  const text = requiredText(value, field);
  let url;
  try {
    if (/^https?:\/\//i.test(text) && !/[\s\\]/u.test(text)) url = new URL(text);
  } catch { /* 공통 입력 오류에 필드 위치를 포함한다. */ }
  if (!url || url.username || url.password) throw new Error((currentLocale() === "en" ? `${field} must be an HTTP(S) source URL.` : `${field}에는 HTTP(S) 출처 URL을 입력하세요.`));
  return url;
}

// node:url의 domainToASCII와 같은 WHATWG 호스트 해석. 브라우저에서도 동작한다.
function asciiDomain(input) {
  try { return new URL(`http://${input}`).hostname; } catch { return ""; }
}

function canonicalDomain(value) {
  const input = requiredText(value, "domains");
  // The URL parser also accepts some delimiters and strips the suffix.
  if (/[\s:/@?#%\\]/u.test(input)) throw new Error((currentLocale() === "en" ? `Use hostnames in domains: ${input}` : `domains에는 URL 대신 호스트명을 입력하세요: ${input}`));
  const domain = asciiDomain(input).replace(/\.$/, "");
  const labels = domain.split(".");
  if (domain.length > 253 || labels.length < 2 ||
      !labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    throw new Error((currentLocale() === "en" ? `Invalid hostname in domains: ${input}` : `domains의 호스트명이 유효하지 않습니다: ${input}`));
  }
  return domain;
}

function comparablePath(url) {
  // Decode only unreserved characters: an encoded slash is data, not a segment boundary.
  return url.pathname.replace(/%([0-9a-f]{2})/gi, (escape, hex) => {
    const char = String.fromCharCode(parseInt(hex, 16));
    return /^[a-z0-9._~-]$/i.test(char) ? char : escape.toUpperCase();
  });
}

function ownedPrefix(value) {
  const url = parseSource(value, "ownedUrlPrefixes");
  if (/[?#]/.test(url.href) || !/[^/]/.test(url.pathname) || /%(?![a-f\d]{2})/i.test(url.pathname)) {
    throw new Error(t("ownedUrlPrefixes에는 쿼리·프래그먼트 없는 유효한 계정 경로 URL을 입력하세요.", "ownedUrlPrefixes requires valid account URLs without queries or fragments."));
  }
  return { origin: url.origin, path: comparablePath(url).replace(/\/$/, "") };
}

function observationDate(value, field) {
  const text = requiredText(value, field);
  const date = text.slice(0, 10);
  const validFormat = /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/i;
  const midnight = Date.parse(date + "T00:00:00Z");
  if (!validFormat.test(text) || !Number.isFinite(Date.parse(text)) || !Number.isFinite(midnight) ||
      new Date(midnight).toISOString().slice(0, 10) !== date) {
    throw new Error((currentLocale() === "en" ? `${field} must be a valid date (YYYY-MM-DD) or an ISO timestamp with a time zone.` : `${field}에는 실제 날짜(YYYY-MM-DD) 또는 시간대가 있는 ISO 일시를 입력하세요.`));
  }
  return text;
}

// 이름 바로 뒤에 붙어도 이름의 언급으로 보는 조사.
const PARTICLE = "은|는|이|가|을|를|의|에|에서|에게|와|과|도|로|으로|만|까지|부터|처럼|보다|입니다|이다";

// 한글 이름은 조사 결합('에서는', '만의')과 '이다'의 활용('이라는', '이며')까지 센다.
// 받침에 맞는 형태만 인정하고, '아리랑'·'바나나'·'지니며'처럼 다른 낱말이 되기 쉬운
// 받침 없는 이름의 준말과 '대로'·'하고'·'인'은 넣지 않는다.
function hangulParticle(syllable) {
  const final = (syllable.charCodeAt(0) - 0xac00) % 28;
  const and = final ? "과" : "와";
  const to = final && final !== 8 ? "으로" : "로"; // 8은 ㄹ 받침
  const quote = "라(?:는|면|도|서|며|고(?:는|도)?|기보다(?:는)?)|란";
  const past = "(?:다|고|던|으며|지만|는데|습니다)";
  const copula = `이(?:며|고|자|면|지만|므로|니까|거나|기도|었${past})|인데(?:요|도)?|인지|인가(?:요)?|입니(?:다만|까)|` +
    (final ? `이(?:${quote}|라|나|랑|든|든지|야말로|어서|에요|죠)` : `${quote}|였${past}|여서|예요|죠`);
  return `${PARTICLE}|${copula}|` +
    `(?:에서|에게|에게서|한테|한테서|에|${to}|${to}서|${to}써|${to}부터|${and}|까지|부터|처럼|만큼)(?:는|도|만|만은|만의|의)?|` +
    `만(?:은|의|도|을|이|으로|으로는|으로도)|보다(?:는|도)|(?:에서|에게)(?:부터|까지|처럼|보다)|(?:에|${to})까지|` +
    "까지(?:가|를)|부터가|조차(?:도)?|마저(?:도)?|마다|밖에|께서(?:는|도)?|뿐(?:만|이다|이며|이고|입니다)?";
}

// 한글로 끝나는 이름의 언급 판정 규칙 버전. 판정이 달라지게 고치면 올린다.
// 기록이 없으면 1(1.10.1까지의 규칙)이다. 다른 이름은 두 규칙의 결과가 같아 기록하지 않는다.
const MENTION_RULE = 2;
const endsInHangul = name => /[가-힣]$/.test(name.normalize("NFKC"));

function termPattern(term) {
  const name = term.normalize("NFKC");
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const word = "[\\p{L}\\p{N}\\p{M}_]";
  // 한글 조사까지 하나의 경계로 처리한다. '가온은'은 가온의 언급이지만 '가온누리'는 별개다.
  const particle = endsInHangul(name) ? hangulParticle(name.at(-1)) : PARTICLE;
  return new RegExp(`(?<!${word})${escaped}(?=(?:${particle})?(?!${word}))`, "iu");
}

// 답변을 얻지 못한 시도. 언급률·인용률의 표본에서 제외하고 따로 센다.
const UNANSWERED = new Set(["failed", "no-answer"]);

// 전후 비교의 짝을 맞추는 수집 조건. 형식이 맞지 않는 mode·region·run은 기록하지 않아 "조건 미확인"이 된다.
function conditions(row, record, field) {
  for (const name of ["model", "locale"]) {
    if (row[name] !== undefined) record[name] = requiredText(row[name], field + "." + name);
  }
  for (const name of ["mode", "region"]) {
    if (typeof row[name] === "string" && row[name].trim()) record[name] = row[name].trim();
  }
  const run = typeof row.run === "string" && /^\d+$/.test(row.run.trim()) ? Number(row.run) : row.run;
  if (Number.isSafeInteger(run) && run >= 1) record.run = run;
  return record;
}

function wilsonInterval(successes, sampleSize) {
  if (!sampleSize) return null;
  const z = 1.959963984540054;
  const rate = successes / sampleSize;
  const adjustment = z ** 2 / sampleSize;
  const center = (rate + adjustment / 2) / (1 + adjustment);
  const margin = z * Math.sqrt((rate * (1 - rate) + adjustment / 4) / sampleSize) / (1 + adjustment);
  return {
    lower: successes === 0 ? 0 : Math.max(0, center - margin),
    upper: successes === sampleSize ? 1 : Math.min(1, center + margin),
  };
}

function summarize(records, tracksCitations) {
  const sampleSize = records.length;
  const mentions = records.filter(row => row.mentioned).length;
  const citations = records.filter(row => row.cited).length;
  return {
    sampleSize, mentions, citations,
    sampleConfidence: sampleSize < 30 ? "low" : sampleSize < 100 ? "medium" : "high",
    mentionInterval: wilsonInterval(mentions, sampleSize),
    citationInterval: tracksCitations ? wilsonInterval(citations, sampleSize) : null,
    mentionRate: sampleSize ? mentions / sampleSize : null,
    citationRate: sampleSize && tracksCitations ? citations / sampleSize : null,
  };
}

const brandKey = name => name.normalize("NFKC").toLowerCase();

function brandMatcher({ brand, aliases = [], domains = [], ownedUrlPrefixes = [] }) {
  const terms = new Map();
  for (const name of [brand, ...list(aliases, "aliases").map(name => requiredText(name, "aliases"))].filter(Boolean)) {
    const key = brandKey(name);
    if (!terms.has(key)) terms.set(key, { name, pattern: termPattern(name) });
  }
  const hosts = [...new Set(list(domains, "domains").map(canonicalDomain))];
  const prefixes = list(ownedUrlPrefixes, "ownedUrlPrefixes").map(ownedPrefix);
  const tracksCitations = hosts.length > 0 || prefixes.length > 0;
  const definition = {
    terms: [...terms.keys()].sort(), hosts: hosts.slice().sort(),
    prefixes: [...new Set(prefixes.map(({ origin, path }) => origin + path))].sort(),
    ...([...terms.keys()].some(endsInHangul) && { mentionRule: MENTION_RULE }),
  };
  function match(body, urls) {
    const matchedTerms = [...terms.values()].filter(({ pattern }) => pattern.test(body)).map(({ name }) => name);
    const matchedSources = [];
    for (const url of urls.values()) {
      const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
      const path = comparablePath(url);
      const owned = hosts.some(host => hostname === host || hostname.endsWith("." + host)) ||
        prefixes.some(prefix => url.origin === prefix.origin && (path === prefix.path || path.startsWith(prefix.path + "/")));
      if (owned) matchedSources.push(url.href);
    }
    return { mentioned: matchedTerms.length > 0, matchedTerms,
      cited: tracksCitations ? matchedSources.length > 0 : null, matchedSources };
  }
  const patterns = [...terms.values()].map(({ pattern }) => pattern);
  const firstMention = (body) => {
    const matches = patterns.map(pattern => body.search(pattern)).filter(index => index >= 0);
    return matches.length ? Math.min(...matches) : null;
  };
  return { brand, tracksCitations, definition, match, patterns, firstMention };
}

export function analyzeObservations({ brand, aliases, domains, ownedUrlPrefixes, competitors = [], observations = [], probeFacts } = {}) {
  list(observations, "observations");
  list(competitors, "competitors");
  const brandName = brand === undefined && !observations.length && !competitors.length ? "" : requiredText(brand, "brand");
  const own = brandMatcher({ brand: brandName, aliases, domains, ownedUrlPrefixes });
  const seen = new Set([brandKey(brandName)]);
  const rivals = competitors.map((entry, index) => {
    const field = `competitors[${index}]`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(t(`${field}에는 경쟁사 객체를 입력하세요.`, `${field} must be a competitor object.`));
    }
    const name = requiredText(entry.brand, field + ".brand");
    const key = brandKey(name);
    if (seen.has(key)) throw new Error(t(`중복 브랜드: ${name}`, `Duplicate brand: ${name}`));
    seen.add(key);
    return brandMatcher({ ...entry, brand: name });
  });
  const rivalRecords = rivals.map(() => []);
  const citationGaps = [];
  const engines = new Map();
  const failures = [];
  const facts = checkProbeFacts(probeFacts);

  const records = observations.flatMap((row, index) => {
    const field = `observations[${index}]`;
    if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error((currentLocale() === "en" ? `${field} must be an observation object.` : `${field}에는 관측 레코드를 입력하세요.`));
    const engine = requiredText(row.engine, field + ".engine");
    const query = requiredText(row.query, field + ".query");
    const observedAt = observationDate(row.observedAt, field + ".observedAt");
    // failed·no-answer 외의 값은 기존처럼 답변 레코드로 읽는다.
    const status = row.status;
    if (UNANSWERED.has(status)) {
      if (row.answer !== undefined || row.sources !== undefined) {
        throw new Error(t(`${field}: ${status} 시도에는 answer와 sources를 넣지 않습니다. 답변을 받았지만 출처가 없으면 sources: []를 사용하세요.`,
          `${field}: a ${status} attempt must omit answer and sources. For an answer without citations, use sources: [].`));
      }
      const failure = conditions(row, { engine, query, observedAt, status }, field);
      if (row.reason !== undefined) failure.reason = requiredText(row.reason, field + ".reason");
      if (row.probe === true) failure.probe = true;
      failures.push(failure);
      return [];
    }
    const answer = requiredText(row.answer, field + ".answer").normalize("NFKC");
    // 링크 대상의 호스트·경로에 있는 이름은 답변 본문의 브랜드 언급에서 제외한다.
    const body = answer.replace(/https?:\/\/[^\s<>()\[\]{}]+/giu, " ");
    const urls = new Map();
    for (const value of list(row.sources, field + ".sources")) {
      const url = parseSource(value, field + ".sources");
      urls.set(url.href, url);
    }
    const record = { engine, query, observedAt, ...own.match(body, urls), sources: [...urls.keys()] };
    if (row.probe === true) {
      const mentionOrder = [own, ...rivals].map(matcher => ({
        brand: matcher.brand, position: matcher.firstMention(body),
      })).filter(({ position }) => position !== null).sort((a, b) => a.position - b.position)
        .map((entry, index) => ({ ...entry, rank: index + 1 }));
      record.probe = { mentionOrder, ...inspectProbeAnswer(body, own.patterns, facts, query) };
    }
    if (row.evidenceUrl !== undefined) record.evidenceUrl = parseSource(row.evidenceUrl, field + ".evidenceUrl").href;
    conditions(row, record, field);
    const citedCompetitors = [];
    rivals.forEach((rival, index) => {
      const result = rival.match(body, urls);
      rivalRecords[index].push(result);
      if (result.cited) citedCompetitors.push({ brand: rival.brand, matchedSources: result.matchedSources });
    });
    if (record.cited === false && citedCompetitors.length) {
      const { engine, query, observedAt, model, locale, evidenceUrl, region, mode, run } = record;
      citationGaps.push({ engine, query, observedAt, model, locale, evidenceUrl, region, mode, run, competitors: citedCompetitors });
    }
    const engineKey = engine.normalize("NFKC").toLowerCase();
    if (!engines.has(engineKey)) engines.set(engineKey, []);
    engines.get(engineKey).push(record);
    return [record];
  });

  const byEngine = [...engines.values()].map(rows => ({
    engine: rows[0].engine, ...summarize(rows, own.tracksCitations),
  }));
  const summary = summarize(records, own.tracksCitations);
  const report = { ...summary, byEngine, records };
  const probes = records.filter(record => record.probe);
  if (probes.length) report.probe = { citationDomains: probeCitationDomains(probes) };
  if (failures.length) report.failures = failures;
  // 언급·인용 판정에 쓴 설정. 전후 비교에서 같은 판정 기준인지 확인한다.
  if (brandName) report.definition = { brand: brandName, ...own.definition };
  if (rivals.length) {
    const brands = [summary, ...rivals.map((rival, index) => summarize(rivalRecords[index], rival.tracksCitations))];
    const totalMentions = brands.reduce((total, row) => total + row.mentions, 0);
    report.competition = {
      brands: [own, ...rivals].map(({ brand, definition }, index) => ({
        brand, own: index === 0, definition, ...brands[index],
        shareOfVoice: totalMentions ? brands[index].mentions / totalMentions : null,
      })),
      citationGaps,
      tracksCitationGaps: own.tracksCitations && rivals.some(rival => rival.tracksCitations),
    };
  }
  return report;
}

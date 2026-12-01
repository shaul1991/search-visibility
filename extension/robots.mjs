// robots.txt 판정 — CLI·웹·확장이 같은 입력에 같은 결과를 내도록 의존성 없이 작성한다.
// 브라우저 확장은 이 파일의 사본(extension/robots.mjs)을 읽는다. 수정하면 `npm run sync:extension`.

// "googlebot/1.2", "googlebot*" 같은 표기는 제품 토큰만 비교한다.
// 외부 파일의 긴 줄에도 선형 시간으로 처리하도록 문자열 연산을 쓴다.
function agentToken(value) {
  const token = value.toLowerCase();
  const slash = token.indexOf("/", 1);
  if (slash > 0) return token.slice(0, slash);
  let end = token.length;
  while (end > 1 && token[end - 1] === "*") end--;
  return token.slice(0, end);
}

export function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let current = null;
  for (const raw of String(text ?? "").split(/\r\n|\r|\n/)) {
    const comment = raw.indexOf("#");
    const match = (comment < 0 ? raw : raw.slice(0, comment)).trim().match(/^([a-zA-Z-]+)\s*:(.*)$/s);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (key === "user-agent") {
      if (!current || current.rules.length) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(agentToken(value));
    } else if ((key === "allow" || key === "disallow") && current) current.rules.push({ type: key, path: value });
    else if (key === "sitemap" && value) sitemaps.push(value);
  }
  return { groups, sitemaps };
}

// RFC 9309: 비 ASCII는 UTF-8 퍼센트 인코딩으로, 인코딩된 비예약 ASCII는 원래 문자로 비교한다.
// %2F 같은 예약 문자는 /와 다르며, 유니코드 경로의 대소문자도 보존한다.
export function normalizeRobotsPath(path) {
  return path.replace(/%[\da-f]{2}|[^\x21-\x7e]/giu, (part) => {
    if (!part.startsWith("%")) return encodeURIComponent(part);
    const char = String.fromCharCode(parseInt(part.slice(1), 16));
    return /[a-zA-Z0-9._~-]/.test(char) ? char : part.toUpperCase();
  });
}

// 규칙은 경로와 쿼리에 적용한다. 프래그먼트는 요청에 포함되지 않는다.
export function robotsPathFor(url) {
  const parsed = new URL(url);
  return parsed.pathname + parsed.search;
}

// 앞에서부터 일치시키고, * 사이의 리터럴은 순서대로 찾는다. 마지막 $는 쿼리를 포함한 URL 끝을 뜻한다.
function matchesRobotsPath(pattern, path) {
  const exact = pattern.endsWith("$");
  const pieces = (exact ? pattern.slice(0, -1) : pattern).split("*");
  const first = pieces.shift();
  if (!path.startsWith(first)) return false;
  if (!pieces.length) return !exact || path.length === first.length;

  const last = exact ? pieces.pop() : "";
  if (!path.endsWith(last)) return false;
  let cursor = first.length;
  for (const piece of pieces) {
    const found = path.indexOf(piece, cursor);
    if (found < 0) return false;
    cursor = found + piece.length;
  }
  return cursor <= path.length - last.length;
}

function matchingGroupName(groups, agent) {
  let best = "";
  for (const group of groups) {
    for (const name of group.agents) {
      if (name !== "*" && name.length > best.length && agent.startsWith(name)) best = name;
    }
  }
  return best;
}

// path는 normalizeRobotsPath를 거친 값이다.
export function decideRobotsPath(groups, agent, path) {
  const name = agent.toLowerCase();
  let groupName = matchingGroupName(groups, name);
  let via = "own";
  if (!groupName && name === "applebot") {
    groupName = matchingGroupName(groups, "googlebot");
    via = "fallback";
  }
  if (!groupName) {
    groupName = "*";
    via = groups.some((g) => g.agents.includes("*")) ? "*" : null;
  }
  let rule = null;
  let bestLength = -1;
  for (const group of groups) {
    if (!group.agents.includes(groupName)) continue;
    for (const candidate of group.rules) {
      if (!candidate.path || !candidate.path.startsWith("/")) continue;
      const pattern = normalizeRobotsPath(candidate.path);
      if (!matchesRobotsPath(pattern, path)) continue;
      const length = pattern.replace(/%[\da-f]{2}/gi, "_").length;
      if (length > bestLength || (length === bestLength && candidate.type === "allow")) {
        bestLength = length;
        rule = candidate;
      }
    }
  }
  return { blocked: rule?.type === "disallow", via, groupName, rule };
}

// read: 2xx 규칙을 읽음 · no-file: 429를 제외한 4xx
// 나머지는 규칙을 읽지 못한 상태다. 이때 봇의 허용 여부는 판정하지 않는다.
export function robotsFetchState({ status = null, errorKind = null } = {}) {
  if (errorKind === "timeout") return "timeout";
  if (errorKind || !status) return "network-error";
  if (status >= 200 && status < 300) return "read";
  if (status === 429) return "rate-limited";
  if (status >= 400 && status < 500) return "no-file";
  if (status >= 500) return "server-error";
  return "redirect";
}

export function readRobots({ url = null, status = null, body = "", contentType = "", error = null, errorKind = null } = {}) {
  const state = robotsFetchState({ status, errorKind });
  const parsed = state === "read" ? parseRobots(body) : { groups: [], sitemaps: [] };
  return {
    fetch: {
      url, status: status || null, state, error: error || null,
      html: state === "read" && /text\/html/i.test(contentType),
    },
    ...parsed,
  };
}

// 조회 실패 처리 방식은 문서를 확인한 엔진에만 적용한다. 그 밖의 봇은 RFC 9309를 근거로 표시한다.
const DOCUMENTED_ENGINES = new Map([["googlebot", "google"], ["google-extended", "google"], ["yeti", "naver"]]);

export function robotsEngine(agent) {
  return DOCUMENTED_ENGINES.get(agent.toLowerCase()) ?? "rfc9309";
}

export function evaluateRobots(source, agent, path) {
  const state = source.fetch.state;
  if (state === "read") {
    const { blocked, via, groupName, rule } = decideRobotsPath(source.groups, agent, normalizeRobotsPath(path));
    return {
      decision: blocked ? "blocked" : "allowed", allowed: !blocked,
      basis: rule ? "rule" : "no-matching-rule", via, group: via ? groupName : null,
      rule: rule ? { type: rule.type, path: rule.path } : null, reference: null,
    };
  }
  const missing = state === "no-file";
  return {
    decision: missing ? "allowed" : "unknown", allowed: missing ? true : null,
    basis: missing ? "no-file" : "unread", via: null, group: null, rule: null, reference: robotsEngine(agent),
  };
}

const pick = (locale, ko, en) => (locale === "en" ? en : ko);

export function describeRobotsFetch({ fetch }, locale) {
  const { state, status, error } = fetch;
  const http = status ? `HTTP ${status}` : "";
  switch (state) {
    case "read": return pick(locale, `${http} · 규칙을 읽음`, `${http} · Rules read`);
    case "no-file": return pick(locale, `${http} · robots.txt 파일 없음`, `${http} · No robots.txt file`);
    case "rate-limited": return pick(locale, `${http} · 요청량 제한으로 규칙을 읽지 못함`, `${http} · Rate limited; rules were not read`);
    case "server-error": return pick(locale, `${http} · 서버 오류로 규칙을 읽지 못함`, `${http} · Server error; rules were not read`);
    case "timeout": return pick(locale, "응답 시간 초과로 규칙을 읽지 못함", "Timed out; rules were not read");
    case "redirect": return pick(locale, `${http} · 리다이렉트를 끝까지 따라가지 못해 규칙을 읽지 못함`, `${http} · Redirect not resolved; rules were not read`);
    default: return pick(locale, `네트워크 오류로 규칙을 읽지 못함${error ? ` (${error})` : ""}`, `Network error; rules were not read${error ? ` (${error})` : ""}`);
  }
}

// 문서화된 처리 방식(2026-12-01 확인, REFERENCES.md). 이번 점검에서 실제 봇의 접근이나 이전에 저장한 사본은 관측하지 않는다.
export function describeRobotsHandling({ fetch }, engine, locale) {
  const { state, status } = fetch;
  if (state === "read") return "";
  if (state === "no-file") {
    if (engine === "google") return pick(locale, "Google 문서: 429를 제외한 4xx는 크롤링 제한 규칙이 없는 것으로 처리", "Google documentation: 4xx responses other than 429 are treated as no crawl restrictions");
    if (engine === "naver") return pick(locale, "네이버 문서: 4xx는 모두 허용", "Naver documentation: 4xx allows all crawling");
    return pick(locale, "RFC 9309: 파일을 이용할 수 없으면(4xx) 크롤러가 접근할 수 있음. 이 봇의 개별 문서는 확인하지 않음", "RFC 9309: crawlers may access resources when the file is unavailable (4xx). Bot-specific documentation was not verified");
  }
  const unreachable = ["server-error", "timeout", "network-error"].includes(state);
  if (engine === "google" && (unreachable || state === "rate-limited")) {
    return pick(locale, "Google 문서: 429·5xx·네트워크 오류·타임아웃은 서버 오류로 처리. 처음 12시간은 크롤링을 멈추고 재시도하며, 이후 30일까지 마지막 정상 사본을 사용(사본이 없으면 제한 없음으로 간주)",
      "Google documentation: 429, 5xx, network errors and timeouts are server errors. Crawling pauses for the first 12 hours, then the last good copy is used for up to 30 days (no restrictions are assumed without a copy)");
  }
  if (engine === "naver" && state === "server-error") {
    return pick(locale, "네이버 문서: 5xx는 모두 허용하지 않음(이전에 정상 수집한 규칙이 있으면 일시 사용 가능)", "Naver documentation: 5xx disallows all crawling (previously fetched rules may be used temporarily)");
  }
  if (engine === "rfc9309" && unreachable) {
    return pick(locale, "그 밖의 봇: 개별 문서 미확인. 표준(RFC 9309)은 서버·네트워크 오류를 전체 차단으로 간주", "Other bots: bot-specific documentation not verified. RFC 9309 assumes a full disallow on server or network errors");
  }
  const name = { google: "Google", naver: pick(locale, "네이버", "Naver") }[engine] ?? pick(locale, "그 밖의 봇", "Other bots");
  return pick(locale, `${name}: ${status ? `HTTP ${status}` : "이 오류"} 처리 방식을 따로 설명한 문서를 확인하지 못함`, `${name}: no verified documentation specific to ${status ? `HTTP ${status}` : "this error"}`);
}

export function describeRobotsDecision(result, locale) {
  const verdict = result.decision === "blocked" ? pick(locale, "차단", "Blocked")
    : result.decision === "allowed" ? pick(locale, "허용", "Allowed") : pick(locale, "미확인", "Unverified");
  if (result.basis === "rule") return `${verdict} (User-agent: ${result.group}, ${result.rule.type}: ${result.rule.path})`;
  if (result.basis === "no-matching-rule") return `${verdict} (${pick(locale, "일치하는 규칙 없음", "No matching rule")}${result.group ? `, User-agent: ${result.group}` : ""})`;
  return verdict;
}

import test from "node:test";
import assert from "node:assert/strict";
import { analyzeObservations as analyzeInExtension } from "../extension/observations.mjs";
import { analyzeObservations } from "../skills/seo-orchestrator/scripts/observations.mjs";

const sample = {
  engine: "ChatGPT", query: "어디에서 확인할 수 있나요?", observedAt: "2026-01-02",
  answer: "공식 안내 페이지를 참고하세요.", sources: [],
};
const config = { brand: "가온", aliases: ["Gaon", "C++"], domains: ["Example.org."] };

test("separates mentions from source citations and gives each observed answer one vote", () => {
  const result = analyzeObservations({ ...config, observations: [
    { ...sample, answer: "가온은 검색 결과를 제공합니다. ＧＡＯＮ도 지원합니다.",
      observedAt: "2026-01-02T13:00:00+09:00", locale: "ko-KR", model: "test", evidenceUrl: "https://records.test/1" },
    { ...sample, engine: "chatgpt", sources: ["https://EXAMPLE.ORG/a", "https://example.org/a", "https://sub.example.org/b"] },
    { ...sample, engine: "다른 엔진", answer: "C++를 지원합니다.", sources: ["https://example.org/b"] },
    { ...sample, engine: "다른 엔진", answer: "다른 브랜드입니다." },
  ] });
  const { byEngine, records, definition, sampleConfidence, mentionInterval, citationInterval, ...totals } = result;
  assert.deepEqual(definition, { brand: "가온", terms: ["c++", "gaon", "가온"], hosts: ["example.org"], prefixes: [], mentionRule: 2 });
  assert.deepEqual(totals, { sampleSize: 4, mentions: 2, citations: 2, mentionRate: 0.5, citationRate: 0.5 });
  assert.equal(sampleConfidence, "low");
  assert.equal(mentionInterval.lower.toFixed(4), "0.1500");
  assert.equal(mentionInterval.upper.toFixed(4), "0.8500");
  assert.deepEqual(citationInterval, mentionInterval);
  assert.deepEqual(byEngine.map(entry => [entry.engine, entry.sampleSize, entry.mentions, entry.citations]), [
    ["ChatGPT", 2, 1, 1], ["다른 엔진", 2, 1, 1],
  ]);
  assert.deepEqual(records[0].matchedTerms, ["가온", "Gaon"]);
  assert.equal(records[0].evidenceUrl, "https://records.test/1");
  assert.equal(records[0].locale, "ko-KR");
  assert.equal(records[0].model, "test");
  assert.deepEqual(records[1].matchedSources, ["https://example.org/a", "https://sub.example.org/b"]);
  assert.equal(records[1].mentioned, false);
  assert.equal(records[0].cited, false);
  assert.ok(!Object.hasOwn(records[0], "answer"));
});

test("counts visible text and exact hosts/subdomains, with literal aliases", () => {
  const result = analyzeObservations({ ...config, observations: [
    { ...sample, answer: "dagAon! 가온누리와 외가온, CC 그리고 [출처](https://Gaon.example/Gaon).",
      sources: ["https://notexample.org/a", "https://example.org.other.test/", "https://other.test/go?next=example.org"] },
    { ...sample, answer: "가온에서 제공하는 [C++](https://other.test) 문서입니다." },
  ] });
  assert.deepEqual(result.records.map(row => row.mentioned), [false, true]);
  assert.deepEqual(result.records[1].matchedTerms, ["가온", "C++"]);
  assert.equal(result.citations, 0);
  const idn = analyzeObservations({
    brand: "한글", domains: ["예시.한국"], observations: [{ ...sample, sources: ["https://도움.예시.한국/"] }],
  });
  assert.equal(idn.citations, 1);
});

test("distinguishes no observations, no tracked domains, and measured zero", () => {
  const empty = analyzeObservations();
  assert.equal(empty.mentionRate, null);
  assert.equal(empty.citationRate, null);
  const untracked = analyzeObservations({ brand: "가온", observations: [sample] });
  assert.equal(untracked.mentionRate, 0);
  assert.equal(untracked.citationRate, null);
  assert.equal(untracked.byEngine[0].citationRate, null);
  assert.equal(untracked.records[0].cited, null);
  const measured = analyzeObservations({ ...config, observations: [sample] });
  assert.equal(measured.citationRate, 0);
});

test("attributes shared host citations to the exact account or a descendant on the same origin", () => {
  const own = "https://blog.naver.com/my-shop";
  const sources = [own + "?tab=posts#latest", own + "/123", own + "-2/123", own + "%2F123", own + "%3Ftab",
    "https://blog.naver.com/other-shop/123", "https://m.blog.naver.com/my-shop/123",
    "http://blog.naver.com/my-shop", "https://blog.naver.com:8443/my-shop", "https://blog.naver.com/My-Shop"];
  const result = analyzeObservations({
    brand: "가온", ownedUrlPrefixes: [own + "/"],
    observations: sources.map(source => ({ ...sample, sources: [source] })),
  });
  assert.deepEqual(result.records.map(row => row.cited), [true, true, ...Array(8).fill(false)]);
  assert.equal(result.citationRate, 2 / 10);
  assert.equal(result.byEngine[0].citations, 2);
  assert.deepEqual(result.records[1].matchedSources, [own + "/123"]);
  assert.equal(analyzeObservations({brand:"가온", ownedUrlPrefixes:[own]}).citationRate, null);
});

test("combines whole domains with international account URLs while preserving reserved escapes", () => {
  const result = analyzeObservations({
    brand: "가온", domains: ["example.org"],
    ownedUrlPrefixes: ["https://github.com/%61cme", "https://예시.한국/가온", "https://example.net/one%2ftwo"],
    observations: [{ ...sample, sources: [
      "https://api.example.org/a", "https://github.com/acme/manual",
      new URL("https://예시.한국/가온").href.replace(/%[0-9A-F]{2}/g, e => e.toLowerCase()) + "/docs",
      "https://example.net/one%2Ftwo/child", "https://example.net/one/two/child",
      "https://github.com/acme-old", "https://github.com/acme/../elsewhere",
    ] }],
  });
  assert.deepEqual(result.records[0].matchedSources, result.records[0].sources.slice(0, 4));
  assert.equal(result.citations, 1);
});

test("rejects invalid ownership scopes before analyzing any data", () => {
  for (const ownedUrlPrefixes of [
    "https://github.com/acme", [""], ["github.com/acme"], ["https://github.com"], ["https://github.com///"],
    ["https://github.com/acme/.."], ["https://github.com/acme?"], ["https://github.com/acme#"],
    ["https://github.com/acme?tab=repos"], ["https://github.com/acme#section"],
    ["https://user:secret@github.com/acme"], ["https://github.com/acme%2"], ["ftp://github.com/acme"],
  ]) {
    assert.throws(() => analyzeObservations({ ownedUrlPrefixes }), /ownedUrlPrefixes/);
  }
});

test("rejects missing evidence, non-HTTP URLs and impossible or ambiguous observation dates", () => {
  const invalid = [
    ["answer", " "], ["sources", undefined], ["sources", ["javascript:void(0)"]],
    ["sources", ["https://example.org@other.test"]], ["sources", ["//example.org"]],
    ["evidenceUrl", "file:///answer.md"], ["observedAt", "2026-02-29"],
    ["observedAt", "2026-11-21T13:30"], ["observedAt", "yesterday"], ["query", ""],
  ];
  for (const [key, value] of invalid) {
    assert.throws(() => analyzeObservations({ ...config, observations: [sample, { ...sample, [key]: value }] }),
      error => error.message.includes("observations[1]." + key));
  }
  assert.throws(() => analyzeObservations({ observations: [sample] }), /brand/);
  for (const domain of ["example.org/path", "*.example.org", "example.org:44", "com", "a..org"]) {
    assert.throws(() => analyzeObservations({ ...config, domains: [domain] }), /domains/);
  }
});

test("Wilson intervals cover empty, untracked and boundary outcomes with answer-count confidence", () => {
  const empty = analyzeObservations(config);
  assert.equal(empty.mentionInterval, null);
  assert.equal(empty.citationInterval, null);
  const result = analyzeObservations({
    brand: "가온", competitors: [{ brand: "Other", domains: ["other.example"] }],
    observations: [{ ...sample, answer: "가온", sources: [] }],
  });
  assert.equal(result.mentionInterval.upper, 1);
  assert.equal(result.mentionInterval.lower.toFixed(4), "0.2065");
  assert.equal(result.citationInterval, null);
  assert.deepEqual(result.byEngine[0].mentionInterval, result.mentionInterval);
  assert.equal(result.competition.brands[1].citationInterval.lower, 0);
  assert.equal(result.competition.brands[1].citationInterval.upper.toFixed(4), "0.7935");

  for (const [size, confidence] of [[29, "low"], [30, "medium"], [99, "medium"], [100, "high"]]) {
    const observed = analyzeObservations({ ...config, observations: Array(size).fill(sample) });
    assert.equal(observed.sampleConfidence, confidence);
    assert.equal(observed.byEngine[0].sampleConfidence, confidence);
    assert.equal(observed.mentionInterval.lower, 0);
  }
});

// CLI·MCP가 쓰는 모듈과 웹·확장이 쓰는 사본의 판정이 같은지 함께 확인한다.
const mentioned = (brand, answer) => {
  const [result, copy] = [analyzeObservations, analyzeInExtension].map(analyze =>
    analyze({ brand, observations: [{ ...sample, answer }] }).records[0].mentioned);
  assert.equal(copy, result);
  return result;
};

test("counts Korean brand names followed by single and combined particles", () => {
  for (const suffix of [
    // 이전부터 세던 조사
    "은", "는", "이", "가", "을", "를", "의", "에", "에서", "에게", "와", "과", "도", "로", "으로", "만", "까지", "부터", "처럼", "보다", "입니다", "이다",
    // 조사 결합과 '이다' 활용
    "에서는", "만의", "이라는", "이며", "에는", "에서도", "에서의", "에게는", "으로는", "과의", "까지도", "보다는",
    "이라고", "이란", "이지만", "이나", "이고", "뿐만", "께서", "마다", "에서만은", "으로부터의", "이라고도", "이었다", "인데",
    "이었으며", "이었지만", "인가요", "에까지", "으로까지", "입니다만", "이거나", "이라",
  ]) assert.equal(mentioned("가온", `추천 목록에서 가온${suffix} 눈에 띕니다.`), true, `가온${suffix}`);
  for (const suffix of ["와의", "로는", "로부터", "라는", "라고", "란", "라면", "였다", "였으며", "이지만", "예요", "이며", "만을", "만이"]) {
    assert.equal(mentioned("노바", `노바${suffix} 확인했습니다.`), true, `노바${suffix}`);
  }
  // ㄹ 받침 뒤에는 '으로'가 아니라 '로'가 온다.
  assert.equal(mentioned("한글", "한글로는 쓸 수 있습니다."), true);
});

test("keeps other names that start with the brand name out of mentions", () => {
  for (const name of [
    "가온누리", "가온누리는", "가온길", "가온마을", "가온고", "가온중", "가온전선", "가온칩스", "가온미디어", "가온나라", "가온라이프",
    "가온아이", "가온이엔지", "가온에너지", "가온에듀", "가온에프앤비", "가온의원", "가온만두", "가온도서관", "가온도시락", "가온과학",
    "가온은행", "가온로지스", "가온인", "가온인테리어", "가온일보", "가온대로", "가온하다", "가온보다폰", "가온로는", "외가온에서는",
  ]) assert.equal(mentioned("가온", `${name} 소식입니다.`), false, name);
  // 받침이 맞지 않는 결합과 준말은 다른 낱말일 수 있다.
  for (const [brand, word] of [["아리", "아리랑"], ["바나", "바나나"], ["노바", "노바고"], ["노바", "노바다"], ["신", "신라면"], ["사랑", "사랑하고"], ["지니", "지니며"], ["누리", "누리지만"]]) {
    assert.equal(mentioned(brand, `${word} 이야기입니다.`), false, word);
  }
});

test("keeps the particle rule for names that do not end in Hangul", () => {
  for (const brand of ["Gaon", "C++", "가온24"]) {
    for (const suffix of ["", "은", "에서", "입니다"]) assert.equal(mentioned(brand, `${brand}${suffix} 추천합니다.`), true, brand + suffix);
    for (const suffix of ["에서는", "이라는", "누리", "x"]) assert.equal(mentioned(brand, `${brand}${suffix} 추천합니다.`), false, brand + suffix);
  }
});

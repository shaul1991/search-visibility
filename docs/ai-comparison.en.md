# Compare AI citations before and after a change

[한국어 안내](ai-comparison.ko.md)

1. Before changing your site, save the exact prompts and a sampling plan. Use the same engine, product surface, search mode, model when known, location, language, and number of attempts in each period. Start each attempt in a fresh conversation and keep account and personalization settings consistent where you can. Record the collection window and time zone. Location can affect results even when the prompt text stays the same. [ChatGPT search documentation](https://help.openai.com/en/articles/9237897-searching-the-web-with-chatgpt)
2. Collect again after the change. Keep `brand`, `aliases`, `domains`, and `ownedUrlPrefixes` the same when scoring both periods. Record each returned answer and its displayed source URLs. Use `sources: []` when a returned answer has no sources. Log failed attempts separately and compare the same completed prompt and repeat slots. Report the missing slots alongside the comparison.
3. Record the comparison conditions on every observation: `engine` (engine and product surface), `query` (exact prompt), `mode` (search mode), `locale`, `region` (actual access region) and `run` (repetition number, 1 or more) are required, and `model` is added when known. Record an attempt without an answer as `status: "failed"` (collection failed) or `"no-answer"` (no AI answer appeared) and omit `answer` and `sources`. An answer without citations uses `sources: []`. Report answer counts alongside rates. Changes in the sample describe the observed answers and cannot establish what caused them.

```json
{"engine": "google-ai-mode", "query": "weekend events", "mode": "web", "locale": "en-CA", "region": "CA", "run": 1,
 "observedAt": "2026-11-25T10:00:00-05:00", "answer": "…", "sources": []}
```

## Read the comparison

`compare` always shows each period's original figures. Search Console and each AI engine are labelled **comparable / different / unverified** with reasons, and site FAIL/WARN results carry `comparable` with the reasons a change is withheld.

- AI answers are paired only when all conditions above match. `paired` holds the mention and citation rates of the common pairs, their difference in percentage points, and the counts of pairs, one-sided answers, unverified records and failed attempts. Duplicate runs under the same conditions are never paired arbitrarily; when every record names a different model on both sides, they are paired per model. A side without answers (including failed collection) is unverified. The full-sample `mentionRate`/`citationRate` have a delta only when every answer on both sides is paired.
- A different `brand`, `aliases`, `domains` or `ownedUrlPrefixes` withholds changes (different). Older reports without these settings or conditions are unverified with `delta: null`.
- Reports that counted a name ending in Hangul with different mention rules (`definition.mentionRule`) get no rate change for that brand and no SoV change. Re-run both observation files with the same version to compare them.
- Competitor rates and SoV changes appear only when every answer is paired.
- See the [Search Console guide](search-console.en.md) for performance conditions.

## Run a synthetic example

From the repository root, with Node.js 18 or later, use two new output directories.

```sh
npm run visibility -- examples/ai-comparison/before.config.json --out ./ai-before
npm run visibility -- examples/ai-comparison/after.config.json --out ./ai-after
npm run visibility -- compare ./ai-before/report.json ./ai-after/report.json --out ./ai-diff --lang en
```

Open `ai-diff/index.html` or read `ai-diff/report.json` for before, after, and after-minus-before values. JSON rates use fractions (a delta of `0.5` is +50 percentage points). Missing measurements or conditions yield a null delta. Site deltas require the same targets and complete audits. Both questions in this example are paired, so the engine is `comparable` with two common pairs.

Open each `index.html` for the summary and inspect `ai.records` in each `report.json` for the matched answers. Both runs have two answers and two brand mentions. Owned citations rise from 1/2 to 2/2, a change of 50 percentage points. The Korean prompt goes from no citation to an owned citation. The English prompt cites the owned host in both runs. The inputs demonstrate UTF-8 questions, a Unicode hostname normalized to ASCII in the report, and timestamps with explicit UTC offsets for Seoul and New York.

Google Search Console's Web search totals include traffic from AI Overviews and AI Mode. Keep those traffic metrics separate from the answer-level citation rates in this example. [Google Search Central documentation](https://developers.google.com/search/docs/appearance/ai-features)

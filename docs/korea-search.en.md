# Measure visibility in Korean search

[한국어 안내](korea-search.ko.md)

| Surface | What to record |
| --- | --- |
| Naver web search | For a verified site, record clicks, impressions, the displayed date range and device filter in Search Advisor. Its web search scope excludes areas such as VIEW, blog results and ads. Check the report's update date before comparing periods. [Naver Search Advisor](https://searchadvisor.naver.com/guide/report-expose-ctr) |
| Daum web search | For a site you manage, use the free Webmaster Tools Beta search report for web document clicks and impressions. Keep crawl and index counts in their own columns. [Daum Help](https://cs.daum.net/faq/service/15/category/4118/detail/38325) |
| Naver AI Briefing | Record whether a briefing appeared and copy the visible answer and its source URLs. Treat AI Tab conversations as a separate surface. [AI Briefing](https://help.naver.com/service/5626/contents/24119) · [AI Tab](https://help.naver.com/service/5626/contents/25122?lang=ko&osType=COMMONOS) |

Run the same Korean query on the public Naver and Daum search pages. For each surface, record the exact query, access region, device, session or sign-in state and observation time with an offset such as `+09:00`. For ordinary results, record the result section and the matching URL if visible. Compare the same device, region and surface over time. The CLI's CSV input is for Google Search Console; import Naver Search Advisor figures [as JSON](#naver-search-advisor-by-stage).

For AI Briefing, use `engine: "naver-ai-briefing"` and `locale: "ko-KR"` for an answer observed in Korean for the Korean market. Put the actual access region in `region`. To compare periods, put `mode`, `locale`, `region` and `run` on each observation ([comparison guide](ai-comparison.en.md)). Save attempts without a briefing or with a load error in that log. Use `sources: []` when a briefing was visible and displayed no links. Report both briefing appearances per attempt and answers citing an owned URL per observed briefing. Keep any native profile citation totals in a separate column, with their reporting period. [Naver profile citation counts](https://help.naver.com/service/30056/contents/25217?lang=ko&osType=COMMONOS)

From the repository root, use a fresh output directory to run this synthetic sample offline.

```sh
npm run visibility -- examples/korea-search/naver-ai-briefing.config.json --out ./naver-briefing-sample
```

In `report.json`, expect two brand mentions and one owned citation across two answers (50%). The Korean domain is normalized and the similar-looking Naver Blog account is outside the configured account path. The first observation is November 1 in Korea and October 31 in UTC. Use the recorded offset when assigning observations to local reporting dates. For a before-and-after study, follow the matching procedure. [Before-and-after guide](ai-comparison.en.md)

## Naver Search Advisor by stage

Set `naverSearchAdvisor` to a JSON file recording values read from Search Advisor. Provide `site` and any of `crawl`, `index` and `webSearch`.

```json
{
  "site": "https://blocked.example",
  "crawl": [
    {"report": "수집 현황", "period": {"start": "2026-11-16", "end": "2026-11-22", "complete": true}, "updatedAt": "2026-11-24",
     "aggregation": "사이트", "errors": [{"type": "로봇 비허용", "count": 31}, {"type": "서버 오류", "count": 0}]}
  ],
  "index": [{"report": "사이트 진단", "updatedAt": "2026-11-24", "metrics": [{"name": "색인", "value": 120}]}],
  "webSearch": [{"report": "콘텐츠 노출 및 클릭", "period": {"start": "2026-11-09", "end": "2026-11-15"}, "updatedAt": "2026-11-15",
    "device": "PC + Mobile", "impressions": 3, "clicks": 0}]
}
```

- Every record needs `report` (the on-screen report name). `period`, `updatedAt` (the reference date of the update), `device` and `aggregation` can differ per report, and the report shows both the period and the update date.
- An omitted value is **not recorded**, a missing stage is **not collected**, and `0` is a measured zero. Copy index metric names exactly into `name`.
- Crawl error changes are calculated only between two completed, non-overlapping periods of equal length for the same report and aggregation (and device, if recorded). Two records of the same period are ordered by update date, without a change. Errors whose name contains `로봇` or `robots` lead to a blocking rule check (or set `"category": "robots" | "other"`).
- Stages cover different populations, so no conversion rate is calculated and site totals never explain why a specific URL is not indexed. Web search metrics exclude VIEW, blog and ad areas; tally observed AI Briefing answers with `observations`. [Crawl report](https://searchadvisor.naver.com/guide/report-crawl-refine) · [Site diagnosis](https://searchadvisor.naver.com/guide/report-diagnosis) · [Impressions and clicks](https://searchadvisor.naver.com/guide/report-expose-ctr)

```sh
npm run visibility -- examples/korea-search/advisor-blocked.config.json --out ./naver-blocked --lang en
npm run visibility -- examples/korea-search/advisor-low-exposure.config.json --out ./naver-low-exposure --lang en
npm run visibility -- examples/korea-search/advisor-crawl-only.config.json --out ./naver-crawl-only --lang en
```

These synthetic sites show rising robots-blocked errors (check blocking rules), crawl and index values with little web exposure (review the period and page performance), and crawl data only (index and performance not collected).

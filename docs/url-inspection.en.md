# Compare Google URL Inspection results with the current page

[한국어 안내](url-inspection.ko.md)

Save responses from the [URL Inspection API](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect) and set `urlInspection` to the file path (or an array of paths). Nothing signs in or calls the API for you. The API describes **the version in the Google index**; it is not a live test.

Responses do not always include the requested URL, so record each one together with `inspectionUrl`. A file holds one record or an array.

```json
{
  "inspectionUrl": "https://example.org/ko/book",
  "inspectedAt": "2026-11-26T09:00:00Z",
  "deployedAt": "2026-11-25T08:00:00Z",
  "response": {"inspectionResult": {"indexStatusResult": {
    "verdict": "PASS", "lastCrawlTime": "2026-11-24T12:00:00Z",
    "userCanonical": "https://example.org/ko/book", "googleCanonical": "https://example.org/book"
  }}}
}
```

- `inspectedAt` is when you inspected, `deployedAt` (optional) is when the change shipped, and `lastCrawlTime` is Google's last crawl. All are ISO timestamps with a time zone.
- When `targets` in the same run contains **the same URL, including path and query**, the current canonical from the HTML and the HTTP `Link` header is compared too. A redirect or a non-200 response puts current-declaration comparisons on hold.

| Result | Condition |
| --- | --- |
| Check for a recrawl after deployment | The last crawl predates the deployment |
| Review mismatch | Crawled after deployment, but the current declaration differs from Google's selection |
| Current declarations conflict | HTML and header (or several declarations) disagree; both sources are shown |
| Check index verdict and fetch state | No canonical problem above, but `verdict` (FAIL or NEUTRAL), `indexingState` (blocked), `pageFetchState` (not successful), `robotsTxtState` (disallowed) or a current noindex needs attention |
| Consistent | Crawled after deployment and the current canonical matches Google's selection |
| On hold | A time, canonical or current response is missing (the reason is shown) |

Unusable current declarations (an empty `href` or a non-HTTP(S) address) are not dropped: with a valid one they are a conflict, alone they put the comparison on hold. URLs that differ only in percent-encoding case are the same URL.

```sh
npm run visibility -- examples/url-inspection/config.json --out ./url-inspection-sample --lang en
```

The synthetic example runs without an account. `/ko/book` asks for a **recrawl check**. `/en/book` has no deployment time or canonicals, so canonical comparisons are on hold, and its `verdict: NEUTRAL` asks you to **check the index verdict and fetch state**. No page is audited, so only saved values are shown. See [UrlInspectionResult](https://developers.google.com/webmaster-tools/v1/urlInspection.index/UrlInspectionResult) for the fields and [consolidating duplicate URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) for canonical declarations.

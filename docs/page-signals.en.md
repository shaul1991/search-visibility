# How robots.txt, indexing directives and JSON-LD are judged

[한국어 안내](page-signals.ko.md)

The CLI, MCP server, web checklist and Chrome extension share the same judgement modules. Results interpret the responses read during the audit; they do not confirm actual index status.

## robots.txt

Rules apply to the final URL's **path and query** (without the fragment). The report keeps the fetch result, inspected path, bot, selected group and matching rule.

| Fetch result | Bot decision |
| --- | --- |
| 2xx | Allowed or blocked by the rules read (longest rule wins; Allow on a tie) |
| 4xx other than 429 | Allowed. Google and Naver documentation of "no restriction rules" is cited; other bots cite RFC 9309 |
| 429, 5xx, timeout, network error | **Unverified**. Documented engine handling is shown for reference. Cached copies and actual bot access are not observed |

Unverified results appear in JSON as `"decision": "unknown"` and `"allowed": null`. In the web API, `crawlerMatrix` holds only judged bots (boolean `allowed`) and unverified bots are listed in `crawlerUnverified`. CLI reports keep AI crawlers in `robots.crawlers` and search and sharing-preview crawlers in `robots.otherCrawlers`; when unverified, both show `decision: "unknown"` and `allowed: null`. The web checklist and extension offer no toggle for unverified bots, and the AI prompt does not ask for robots.txt changes.

Kimi identifies three crawlers. Blocking `Kimi-SearchBot` excludes the site from Kimi search results (WARN). A rule blocking `Kimi-User` also produces a WARN, although Kimi says robots.txt may not apply directly to user-initiated requests. Blocking the training crawler `KimiBot` is informational and does not count as a finding. [Kimi crawler policy](https://www.kimi.ai/policies/kimi-crawlers)

DeepSeek documents its search engine but does not specify a crawler name or how it handles robots.txt. The audit cannot determine DeepSeek access from the file. [DeepSeek Search API](https://api-docs.deepseek.com/guides/search/)

## Indexing directives

`noindex`, `none` and an `unavailable_after` date that has passed (unparseable values are not judged), from robots meta and `X-Robots-Tag`, are shown above the score or summary with their **target bot, source and value**.

| State | Meaning |
| --- | --- |
| Indexing blocked | A page meant for search has an exclusion (all robots or a specific bot) |
| Confirm | An exclusion was found without a declared indexing goal |
| Intended exclusion | Marked as excluded, and the directive applies to all robots |
| Intent mismatch | Marked as excluded, but no directive or only a bot-specific one exists |
| Scope unverified | The web audit only sees merged `X-Robots-Tag` values and cannot tell a bot-specific directive from a general one |
| Unverified | HTTP headers were not seen (local files, the extension's current tab) or the response was not 2xx |

Declare intent with `intentionallyExcluded` in a config, `--expect-excluded` for URL audits and `seo-check`, `expectExcluded` in MCP, or the checkbox in the web checklist and extension. The web audit can only read repeated `X-Robots-Tag` headers joined by commas, so it shows the raw value too. A `noindex` that follows a bot prefix without its own prefix is never narrowed to that bot. The CLI reads header lines separately. Beyond 50 sources, the first one for each search bot is kept and the omitted count is shown; the verdict still uses every directive.

## Images and main content

`images` records the number of images (`total`), images with no `alt` attribute (`missingAlt`), images marked decorative by an empty alt or role (`emptyAlt`), and up to five sources without alt. One-pixel tracking images and images inside `noscript` or `template` are not counted. The counts are INFO and do not affect the score.

Main content made mostly of images is a WARN (`image-content`). The main content is `main` when present. Otherwise it is the page without `nav`, `aside`, footers, headers and link lists that come before the content starts, including menus built with `div`. Content starts at the first image or text after a `nav` or a menu with at least six links, or at a heading that is not a link. Images before a `div` menu are not content images, unless they sit between a menu and a bottom list with fewer than six links. A single input field before the first image is treated as site search. A header with 40 or more characters of non-link text counts as content. Inside `main`, a link list is left out only when no menu or image comes before it. A `header` or `footer` inside `main` counts as content. A link list is a group with at least three links, 80% or more of its text in links, 25 characters or fewer per link on average, and no images or input fields. Logos linking to the home page and icons up to 32 pixels are not content images. The warning appears when either is true:

- Text plus alt is under 40 characters and one of these is true: there is exactly one non-decorative image, at least two images without alt follow each other with no text between them, or there are at least three images and all are decorative
- At least three images without alt follow each other with no text between them, and text plus alt is under 200 characters and under 10 characters per image in that run

The first condition does not apply to short notices, where text outside links and headings is at least 12 characters, or all text is at least 12 characters and includes a link, and no images without alt follow each other. These pages are not warned about: pages with two or more input fields (one is enough when there is a single content image) or a password field, and pages with 200 or more characters of non-link text in a `section` or `article` outside `main`. When the warning appears, it replaces the CLI "Server-rendered HTML body" warning. Truncated pages are not judged (`imageOnly: null`). CSS background images, text drawn inside images, `div` footers without a role or the name `footer`, `div` menus containing icons without a declared size, and menus with six or more links placed after the content are not recognized. On pages without `main`, cookie notices also count as content text. The warning can be missed on those pages and on a single poster with a short sentence next to it. Unlike `renderingEvidence.bodyChars`, `images.textChars` leaves out `div` menu text.

## JSON-LD

Beyond 200 blocks, details are kept for syntax errors, then failures, then warnings, and the omitted count is shown.

Each block reports syntax, identified `@type` values (including `@graph`) and required or recommended property results for supported checks: syntax error / no type (`{}`) / required property missing / recommendation or format finding / checked properties present / type identified, detailed check unsupported. A pass covers **only the properties checked**, not rich result eligibility.

| Check | Required (source) | Recommended or guidance |
| --- | --- | --- |
| Event | name, startDate, location, location.address (Google) | location.name, eventStatus, image, date format |
| BreadcrumbList | itemListElement (two or more), position, item except the last (Google), name (Naver) | Generic names |
| WebSite (site name) | name, url (Google) | — |
| Organization/Person sameAs (associated channels) | name, url (Naver) | — |

## Comparing site finding counts

`compare` calculates FAIL and WARN changes only when the same pages were audited with the same indexing intent and audit rule version (`site.ruleset`), without collection errors or truncation, with readable robots.txt and no 429 or 5xx responses. Otherwise both counts and the reasons are shown with `delta: null`.

Sources and check dates are in [REFERENCES.md](../REFERENCES.md).

# robots.txt·색인 지시·JSON-LD 판정 기준

[English guide](page-signals.en.md)

CLI, MCP 서버, 웹 체크리스트, Chrome 확장은 같은 판정 모듈을 사용합니다. 아래 판정은 점검 시점에 읽은 응답의 해석이며 실제 색인 상태를 확인한 것이 아닙니다.

## robots.txt

최종 URL의 **경로와 쿼리**(프래그먼트 제외)에 규칙을 적용하고, 조회 결과·검사 경로·봇·선택한 그룹·일치 규칙을 보고서에 남깁니다.

| 조회 결과 | 봇 판정 |
| --- | --- |
| 2xx | 읽은 규칙으로 허용·차단(가장 긴 규칙, 같으면 Allow) |
| 429를 제외한 4xx | 허용. Google·네이버 문서의 "제한 규칙 없음" 근거를 표시하고, 그 밖의 봇은 RFC 9309를 근거로 표시 |
| 429, 5xx, 타임아웃, 네트워크 오류 | **미확인**. 문서가 있는 엔진의 처리 방식을 참고로 표시. 이전 캐시와 실제 봇 접근은 미관측 |

미확인 상태는 JSON에서 `"decision": "unknown"`, `"allowed": null`입니다. 웹 API의 `crawlerMatrix`에는 판정한 봇(`allowed`가 boolean)만 담고, 미확인 봇은 `crawlerUnverified`에 따로 담습니다. CLI 보고서는 AI 크롤러를 `robots.crawlers`, 검색·공유 미리보기 크롤러를 `robots.otherCrawlers`에 담으며, 미확인이면 둘 다 `decision: "unknown"`, `allowed: null`입니다. 웹과 확장은 미확인 봇에 토글을 제공하지 않으며 AI 프롬프트도 robots.txt 변경을 지시하지 않습니다.

Kimi는 세 크롤러를 구분합니다. `Kimi-SearchBot`을 차단하면 Kimi 검색 결과에서 제외되므로 WARN입니다. `Kimi-User` 차단 규칙도 WARN이지만, Kimi는 사용자 요청에는 robots.txt가 직접 적용되지 않을 수 있다고 설명합니다. 학습용 `KimiBot` 차단은 INFO이며 지적 건수에서 제외합니다. [Kimi 크롤러 정책](https://www.kimi.ai/policies/kimi-crawlers)

DeepSeek은 자체 검색 엔진을 문서화했지만 크롤러 이름과 robots.txt 처리 방식은 명시하지 않았습니다. 따라서 robots.txt로 DeepSeek의 접근 여부를 판정할 수 없습니다. [DeepSeek 검색 API](https://api-docs.deepseek.com/guides/search/)

## 색인 지시

robots 메타와 `X-Robots-Tag`의 `noindex`·`none`, 날짜가 지난 `unavailable_after`(해석할 수 없는 값은 판정하지 않음)를 **대상 봇·출처·지시값**과 함께 점수나 요약보다 위에 표시합니다.

| 상태 | 의미 |
| --- | --- |
| 색인 차단 | 색인 대상 페이지에 제외 지시가 있음(모든 로봇 또는 특정 봇) |
| 확인 필요 | 색인 목표를 지정하지 않은 점검에서 제외 지시 발견 |
| 의도한 제외 | 제외 의도로 지정했고 모든 로봇에 적용 |
| 의도와 다름 | 제외 의도인데 지시가 없거나 일부 봇에만 적용 |
| 대상 범위 미확인 | 웹 감사에서 합쳐진 `X-Robots-Tag` 값만 읽어 봇 전용인지 공통 지시인지 구분할 수 없음 |
| 미확인 | HTTP 헤더를 보지 못했거나(로컬 파일·확장의 현재 탭) 2xx가 아닌 응답 |

의도는 설정의 `intentionallyExcluded`, URL 점검의 `--expect-excluded`, `seo-check --expect-excluded`, MCP의 `expectExcluded`, 웹·확장의 체크박스로 지정합니다. 웹은 여러 `X-Robots-Tag` 헤더를 쉼표로 합친 값만 읽을 수 있어 원문을 함께 보여 줍니다. 봇 접두어 뒤에 접두어 없이 이어지는 `noindex`는 한 봇 전용으로 좁히지 않습니다. CLI는 헤더 줄을 따로 읽습니다. 근거가 50건을 넘으면 검색 봇별 첫 근거를 남기고 생략한 수를 표시합니다. 판정은 전체 지시로 합니다.

## 이미지와 본문

`images`에 전체 이미지 수(`total`), `alt` 속성이 없는 수(`missingAlt`), 빈 alt나 장식용 역할로 표시한 수(`emptyAlt`), alt 없는 이미지 주소(최대 5개)를 담습니다. 1픽셀 추적 이미지와 `noscript`·`template` 안의 이미지는 세지 않습니다. 이미지 수는 INFO이며 점수에 영향을 주지 않습니다.

본문이 이미지 위주이면 WARN(`image-content`)입니다. 본문은 `main`이 있으면 그 안을, 없으면 전체에서 `nav`·`aside`·바닥글·머리글과 본문이 시작되기 전의 링크 목록(div 메뉴 포함)을 뺀 부분입니다. 본문은 `nav`나 링크 6개 이상인 메뉴가 나온 뒤의 첫 이미지나 글, 또는 링크가 아닌 제목에서 시작된 것으로 봅니다. div 메뉴 앞의 이미지는 본문 이미지로 세지 않으며, 메뉴와 링크 6개 미만의 하단 목록 사이에 있으면 셉니다. 첫 이미지 앞의 입력란 하나는 검색창으로 보고, 링크가 아닌 글이 40자 이상인 머리글은 본문으로 셉니다. `main` 안의 링크 목록은 앞에 메뉴나 이미지가 없을 때만 뺍니다. `main` 안의 `header`와 `footer`는 본문으로 셉니다. 링크 목록은 링크가 3개 이상이고 글자의 80% 이상이 링크이며 링크당 평균 25자 이하이고 이미지와 입력란이 없는 묶음입니다. 로고(첫 화면 링크)와 32픽셀 이하 아이콘은 본문 이미지로 보지 않습니다. 다음 중 하나이면 경고합니다.

- 글자와 alt를 합쳐 40자 미만이고, 다음 중 하나: 장식용이 아닌 이미지가 한 장, 사이에 글이 없이 이어진 alt 없는 이미지가 2장 이상, 모두 장식용인 이미지가 3장 이상
- 사이에 글이 없이 이어진 alt 없는 이미지가 3장 이상이고, 글자와 alt를 합쳐 200자 미만이면서 이어진 이미지 한 장당 10자 미만

첫 조건은 링크와 제목이 아닌 글이 12자 이상이거나 링크가 있고 전체 글자가 12자 이상이면서, alt 없는 이미지가 이어지지 않으면 짧은 안내로 보고 적용하지 않습니다. 입력란이 2개 이상(본문 이미지가 한 장이면 1개 이상)이거나 비밀번호 입력란이 있는 화면, `main` 밖의 `section`·`article`에 링크가 아닌 글이 200자 이상인 화면은 경고하지 않습니다. 경고가 나오면 CLI의 "서버 HTML 본문" 경고는 대신 표시하지 않습니다. 잘린 페이지는 판정하지 않습니다(`imageOnly: null`). CSS 배경 이미지, 이미지 안의 글자, 역할이나 이름(`footer`) 없이 div로 만든 바닥글, 크기를 적지 않은 아이콘이 든 div 메뉴, 본문 뒤에 나오는 링크 6개 이상의 메뉴는 구분하지 못합니다. `main`이 없는 화면의 쿠키 안내문도 본문 글자로 셉니다. 이런 화면과 짧은 문장이 붙은 포스터 한 장은 경고가 빠질 수 있습니다. `renderingEvidence.bodyChars`와 달리 `images.textChars`는 div 메뉴 글자를 뺀 값입니다.

## JSON-LD

블록이 200개를 넘으면 문법 오류, 실패, 주의 순으로 상세 결과를 남기고 생략한 수를 표시합니다.

블록마다 문법, 식별한 `@type`(`@graph` 포함), 지원하는 검사의 필수·권장 속성 결과를 구분합니다: 문법 오류 / 타입 없음(`{}`) / 필수 속성 누락 / 권장·형식 지적 / 검사한 속성 확인 / 타입 확인·상세 검사 미지원. "확인"은 **검사한 속성 범위**만 뜻하며 리치 결과 자격을 뜻하지 않습니다.

| 검사 | 필수(근거) | 권장·지침 |
| --- | --- | --- |
| Event | name, startDate, location, location.address (Google) | location.name, eventStatus, image, 날짜 형식 |
| BreadcrumbList | itemListElement(2개 이상), position, item(마지막 제외) (Google), name (네이버) | 일반어 이름 |
| WebSite(사이트 이름) | name, url (Google) | — |
| Organization/Person의 sameAs(연관채널) | name, url (네이버) | — |

## 사이트 지적 건수의 전후 비교

`compare`의 FAIL·WARN 증감은 같은 페이지를 같은 색인 목표와 점검 규칙 버전(`site.ruleset`)으로 점검하고, 수집 오류·잘림이 없으며 robots.txt를 읽었고 429·5xx 응답이 없을 때만 계산합니다. 그 밖에는 양쪽 건수와 사유를 보여 주고 `delta: null`입니다.

판정 근거와 확인일은 [REFERENCES.md](../REFERENCES.md)에 있습니다.

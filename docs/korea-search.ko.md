# 국내 검색과 AI 브리핑 가시성 측정

[English guide](korea-search.en.md)

| 관측 화면 | 기록할 항목 |
| --- | --- |
| 네이버 웹 검색 | 소유 확인한 사이트의 서치어드바이저에서 클릭수·노출수·표시된 조회 기간·기기 필터를 기록합니다. 웹 검색 지표 범위에서 VIEW·블로그 검색·광고 등은 제외됩니다. 기간을 비교하기 전에 업데이트 기준일을 확인합니다. [네이버 서치어드바이저](https://searchadvisor.naver.com/guide/report-expose-ctr) |
| Daum 웹 검색 | 관리하는 사이트의 무료 웹마스터도구 Beta에서 웹문서 클릭수와 노출수를 기록합니다. 수집과 색인 건수는 각각 별도 열에 기록합니다. [Daum 고객센터](https://cs.daum.net/faq/service/15/category/4118/detail/38325) |
| 네이버 AI 브리핑 | 브리핑 표시 여부를 기록하고 화면에 나온 답변과 출처 URL을 복사합니다. AI탭 대화는 별도 화면으로 기록합니다. [AI 브리핑](https://help.naver.com/service/5626/contents/24119) · [AI탭](https://help.naver.com/service/5626/contents/25122?lang=ko&osType=COMMONOS) |

네이버와 Daum의 공개 검색 화면에서 같은 한국어 검색어를 입력합니다. 화면별로 검색어 원문, 접속 지역, 기기, 세션 또는 로그인 상태, `+09:00` 같은 오프셋이 포함된 관측 시각을 적습니다. 일반 검색 결과에서는 결과 영역과 화면에 보인 일치 URL을 기록합니다. 시점별 비교에는 같은 기기·지역·화면을 사용합니다. CLI의 CSV 입력은 Google Search Console용이며, 네이버 서치어드바이저 수치는 [JSON으로 가져옵니다](#네이버-서치어드바이저-단계별-현황).

한국 시장의 한국어 AI 브리핑 답변에는 `engine: "naver-ai-briefing"`과 `locale: "ko-KR"`을 사용합니다. 실제 접속 지역은 `region`에 넣습니다. 전후 비교를 하려면 각 관측에 `mode`·`locale`·`region`·`run`을 넣습니다([전후 비교 안내](ai-comparison.ko.md)). 브리핑이 표시되지 않거나 로딩에 실패한 시도도 수집 기록에 적습니다. 답변은 표시됐지만 출처 링크가 없을 때는 `sources: []`를 사용합니다. 전체 시도 중 브리핑이 표시된 비율과 관측한 브리핑 중 소유 URL을 인용한 답변 비율을 각각 기록합니다. 플랫폼 프로필에서 제공하는 인용수는 집계 기간과 함께 별도 열에 기록합니다. [네이버 프로필 인용수](https://help.naver.com/service/30056/contents/25217?lang=ko&osType=COMMONOS)

저장소 루트에서 새 출력 디렉터리를 지정해 합성 예제를 오프라인으로 실행합니다.

```sh
npm run visibility -- examples/korea-search/naver-ai-briefing.config.json --out ./naver-briefing-sample
```

`report.json`에서 답변 두 건에 브랜드가 언급되고 한 건이 소유 URL을 인용한 결과(50%)를 확인할 수 있습니다. 한글 도메인은 정규화되며 이름이 비슷한 네이버 블로그는 설정한 계정 경로에 포함되지 않습니다. 첫 관측일은 한국에서 11월 1일, UTC에서 10월 31일입니다. 지역별 집계 날짜를 정할 때 기록한 오프셋을 사용합니다. 시점별 비교에는 같은 조건으로 모은 답변을 짝지어 사용합니다. [전후 비교 안내](ai-comparison.ko.md)

## 네이버 서치어드바이저 단계별 현황

`naverSearchAdvisor`에는 서치어드바이저 화면에서 확인한 값을 기록한 JSON 파일 경로를 지정합니다. `site`와 `crawl`(수집), `index`(색인), `webSearch`(웹 검색 실적) 중 보유한 단계만 넣습니다.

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

- 모든 기록에 `report`(화면의 보고서 이름)가 필요합니다. `period`(조회 기간), `updatedAt`(업데이트 기준일), `device`, `aggregation`(집계 단위)은 보고서마다 다를 수 있으며, 보고서에는 조회 기간과 업데이트 기준일을 함께 표시합니다.
- 수치를 생략하면 **미기록**, 단계 자체가 없으면 **미수집**, `0`은 실제 0입니다. 색인 지표는 화면의 이름(`name`)을 그대로 적습니다.
- 수집 오류 추이는 같은 보고서·집계 단위(기록했다면 기기 포함)의 길이가 같고 겹치지 않는 완료된 두 기간에서만 증감을 계산합니다. 조회 기간이 같은 기록 두 건은 업데이트 기준일 순서로 보여 주되 증감을 비웁니다. 이름에 `로봇`(robots)이 들어간 오류는 차단 규칙 확인 대상입니다(`"category": "robots" | "other"`로 지정 가능).
- 단계마다 모집단이 달라 전환율을 계산하지 않고, 사이트 합계로 특정 URL의 미색인 원인을 단정하지 않습니다. 웹 검색 지표에는 VIEW·블로그·검색 광고가 포함되지 않으며, AI 브리핑 직접 관측은 `observations`로 따로 집계합니다. [수집 현황](https://searchadvisor.naver.com/guide/report-crawl-refine) · [사이트 진단](https://searchadvisor.naver.com/guide/report-diagnosis) · [노출·클릭](https://searchadvisor.naver.com/guide/report-expose-ctr)

```sh
npm run visibility -- examples/korea-search/advisor-blocked.config.json --out ./naver-blocked
npm run visibility -- examples/korea-search/advisor-low-exposure.config.json --out ./naver-low-exposure
npm run visibility -- examples/korea-search/advisor-crawl-only.config.json --out ./naver-crawl-only
```

차례로 로봇 비허용 오류 증가(차단 규칙 확인), 수집·색인 값이 있고 웹 노출이 적은 사이트(기간·페이지 실적 검토), 수집 자료만 있는 사이트(색인·실적 미수집)를 보여 주는 합성 예제입니다.

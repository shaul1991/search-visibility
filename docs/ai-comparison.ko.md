# 변경 전후 AI 출처 인용 비교

[English guide](ai-comparison.en.md)

1. 사이트를 바꾸기 전에 질문 원문과 수집 계획을 저장합니다. 전후에 같은 엔진, 제품 화면, 검색 모드, 확인 가능한 모델, 접속 지역, 언어, 반복 횟수를 사용합니다. 매 시도는 새 대화에서 시작하고 가능한 범위에서 계정과 개인화 설정을 맞춥니다. 수집 기간과 시간대를 기록합니다. 질문 문구가 같아도 접속 지역에 따라 결과가 달라질 수 있습니다. [ChatGPT 검색 공식 문서](https://help.openai.com/en/articles/9237897-searching-the-web-with-chatgpt)
2. 변경 후 다시 수집합니다. 집계할 때 전후에 같은 `brand`, `aliases`, `domains`, `ownedUrlPrefixes`를 사용합니다. 실제로 받은 답변과 화면에 표시된 출처를 기록합니다. 답변에 출처가 없으면 `sources: []`를 넣습니다. 실패한 시도는 따로 기록하고, 양쪽에서 답변을 확보한 동일 질문·반복 회차끼리 비교합니다. 누락한 회차도 결과에 함께 적습니다.
3. 각 관측에 비교 조건을 기록합니다. `engine`(엔진·제품 화면), `query`(질문 원문), `mode`(검색 모드), `locale`(언어·로캘), `region`(실제 접속 지역), `run`(반복 회차, 1 이상의 정수)이 필요하고, `model`은 확인한 경우에 넣습니다. 답변을 얻지 못한 시도는 `status: "failed"`(수집 실패) 또는 `"no-answer"`(AI 답변이 표시되지 않음)로 남기고 `answer`·`sources`는 생략합니다. 답변을 받았지만 인용이 없으면 `sources: []`입니다. 비율과 함께 답변 수를 보고합니다. 관측 표본의 차이만으로 변화 원인을 확정하기는 어렵습니다.

```json
{"engine": "google-ai-mode", "query": "주말 행사 일정", "mode": "web", "locale": "ko-KR", "region": "KR", "run": 1,
 "observedAt": "2026-11-25T10:00:00+09:00", "answer": "…", "sources": []}
```

## 비교 결과 읽기

`compare`는 두 기간의 원래 수치를 항상 보여 줍니다. Search Console과 AI 엔진별 결과에는 **비교 가능 / 조건 다름 / 조건 미확인**과 사유를 붙이고, 사이트 FAIL·WARN에는 `comparable`과 보류 사유를 붙입니다.

- AI 답변: 위 조건이 모두 같은 답변끼리 짝짓습니다. `paired`에는 공통 쌍의 언급률·인용률과 %p 차이, 공통 쌍 수, 한쪽에만 있는 수, 조건 미확인 수, 수집 실패 수가 담깁니다. 같은 조건·회차가 중복되면 임의로 짝짓지 않습니다. 양쪽에 모델이 모두 기록되고 모델이 서로 다르면 모델별로 짝짓습니다. 한쪽에 답변이 없거나 수집에 실패하면 조건 미확인입니다. `mentionRate`/`citationRate`(전체 표본)의 증감은 양쪽 답변이 모두 짝지어졌을 때만 값이 있습니다.
- `brand`, `aliases`, `domains`, `ownedUrlPrefixes`가 다르면 증감을 비웁니다(조건 다름). 이 설정이나 수집 조건이 없는 이전 보고서는 조건 미확인이며 `delta: null`입니다.
- 한글로 끝나는 이름의 언급 집계 규칙(`definition.mentionRule`)이 다른 버전으로 만든 보고서와는 그 브랜드의 비율과 SoV 증감을 비웁니다. 두 관측 파일을 같은 버전으로 다시 집계하면 비교할 수 있습니다.
- 경쟁사 비율과 SoV 증감은 모든 답변이 짝지어졌을 때 표시합니다.
- Search Console 증감 조건은 [Search Console 가이드](search-console.ko.md)를 참고하세요.

## 합성 예제 실행

Node.js 18 이상에서 저장소 루트로 이동한 뒤, 새 출력 디렉터리 두 곳을 지정합니다.

```sh
npm run visibility -- examples/ai-comparison/before.config.json --out ./ai-before
npm run visibility -- examples/ai-comparison/after.config.json --out ./ai-after
npm run visibility -- compare ./ai-before/report.json ./ai-after/report.json --out ./ai-diff --lang ko
```

`ai-diff/index.html` 또는 `ai-diff/report.json`에서 변경 전, 변경 후, 후−전 증감을 확인하세요. JSON 비율은 소수로 기록합니다(`0.5` 증가는 +50%p). 측정값이나 조건이 없으면 증감은 null입니다. 사이트 증감은 같은 대상을 양쪽에서 모두 점검했을 때 표시합니다. 이 예제는 두 질문이 모두 짝지어져 `status: "comparable"`, 공통 관측 쌍 2개입니다.

각 `index.html`은 요약을 보여줍니다. 각 `report.json`의 `ai.records`에서 짝을 맞춘 답변을 확인할 수 있습니다. 두 실행 모두 답변 두 건에 브랜드가 언급됩니다. 소유 출처의 인용은 1/2에서 2/2로 50%p 늘어납니다. 한국어 질문에서 소유 출처 인용이 새로 생겼고 영어 질문에서는 두 시점 모두 소유 출처를 인용했습니다. 입력에는 UTF-8 질문, 보고서에서 ASCII로 정규화되는 유니코드 호스트명, 서울과 뉴욕의 UTC 오프셋을 명시한 시각이 들어 있습니다.

Google Search Console의 웹 검색 실적에는 AI 개요와 AI 모드 유입도 포함됩니다. 해당 트래픽 지표와 이 예제의 답변별 인용률은 각각 기록합니다. [Google 검색 센터 공식 문서](https://developers.google.com/search/docs/appearance/ai-features)

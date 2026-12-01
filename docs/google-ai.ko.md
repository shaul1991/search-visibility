# Google AI 개요·AI 모드 가시성 측정

[English guide](google-ai.en.md)

Search Console에서 속성을 선택한 뒤 **생성형 AI 실적 보고서(검색)**를 엽니다. Google은 2026년 8월 31일 기준 전 세계 출시를 공지했습니다. 보고서가 보이지 않으면 노출수가 충분한지, 속성의 검색 생성형 AI 설정에서 포함을 허용하는지 확인합니다. [Google 출시 공지](https://developers.google.com/search/blog/2026/06/gen-ai-performance-reports) · [보고서 도움말](https://support.google.com/webmasters/answer/16984139?hl=ko)

| 근거 | 기록할 내용 |
| --- | --- |
| Search Console 생성형 AI 실적(검색) | AI 개요와 AI 모드의 노출수입니다. 속성, 기간, 검색 유형(텍스트 기반 또는 멀티모달), 페이지·국가·기기 필터를 기록합니다. Search Labs 실험은 집계에서 제외됩니다. 선택 범위의 합계는 차트에서 확인합니다. 페이지별 표의 합계는 집계 단위가 달라 속성 전체 합계와 다를 수 있습니다. |
| Search Console 검색 결과 실적의 웹 유형 | 웹 검색 합계에 AI 기능에서 발생한 데이터가 이미 포함됩니다. 클릭수와 노출수가 있는 표는 기존 CSV 가져오기를 사용합니다. 웹 합계에 AI 노출수를 더하면 중복 집계됩니다. |
| Search Visibility 로컬 보고서 | 제품 화면별로 수집한 답변 수와 소유 URL을 인용한 답변 수를 기록합니다. 노출수만 담긴 생성형 AI 내보내기는 `googleAiPerformance`로 가져옵니다([아래](#생성형-ai-실적-가져오기)). |

Search Console 날짜는 태평양 시간(PT) 기준입니다. 내보내기를 비교할 때 같은 필터를 적용하고, 수집이 완료된 기간을 PT로 기록합니다. 보고서의 국가는 검색이 발생한 국가입니다. 로컬 관측의 `locale`은 질문에 사용한 언어와 로캘, `region`은 실제 검색 지역입니다. 기기와 로그인 상태는 따로 기록합니다. 전후 비교를 하려면 각 관측에 `mode`·`locale`·`region`·`run`을 넣습니다([전후 비교 안내](ai-comparison.ko.md)). AI 답변이 표시되지 않은 시도는 수집 기록에 남깁니다. 답변이 표시됐지만 출처 링크가 없으면 `sources: []`를 사용합니다. [변경 전후 비교](ai-comparison.ko.md)

저장소 루트에서 합성 예제를 실행합니다.

```sh
npm run visibility -- examples/google-ai/config.json --out ./google-ai-sample
```

답변 두 건 중 한 건에서 소유 출처를 인용합니다. 한국어 AI 개요는 `bücher.example`의 퓨니코드 주소를 인용하고, 캐나다 프랑스어 AI 모드 답변은 다른 도메인을 인용합니다. 두 관측은 서울 11월 14일 00:30과 태평양 시간 11월 13일 07:30으로 같은 시각입니다. 이 시각을 Search Console 날짜에 맞출 때는 11월 13일을 사용합니다. 화면별로 합성 답변이 한 건씩이므로 입력과 출력 형식 확인에 사용합니다. [개별 설치 스킬](../README.ko.md#개별-설치한-스킬에서-cli-실행)에서도 같은 설정 파일을 실행할 수 있습니다.

## 생성형 AI 실적 가져오기

`googleAiPerformance`에는 CSV 경로나 `{ "file": …, 조회 조건, "totalImpressions": … }` 객체를 지정합니다. CSV에는 페이지·국가·기기·날짜 중 한 차원 열과 노출수 열(`Impressions`/`노출수`)이 필요합니다. 클릭수 열이 있는 파일은 일반 검색 실적으로 보고 거부하므로 `searchConsole`에 지정하세요. 내보내기 열 이름은 공식 문서에 없으므로 다르면 헤더를 위 이름으로 바꿉니다.

- `totalImpressions`에는 화면 **차트의 속성 전체 합계**를 옮겨 적습니다. 표의 행 합계와 따로 보존합니다. 페이지 표는 페이지 단위로 집계해 속성 합계와 다를 수 있습니다.
- `googleAiPerformance.searchType`에는 보고서가 속한 Search Console 검색 유형인 `web`을 적고, 텍스트 기반·멀티모달 선택은 `filters`에 기록합니다(선택을 걸었다면 웹 합계와 범위가 다르게 표시됩니다).
- 클릭수와 CTR은 **미제공**으로 표시합니다. 빈 칸이나 `-`는 미제공, `0`은 실제 0입니다. Search Console 내보내기는 화면의 `~`, `-`를 0으로 저장할 수 있습니다. [내보내기 설명](https://support.google.com/webmasters/answer/16984139?hl=ko)
- 웹 검색 총노출에는 AI 기능 노출이 이미 포함되므로 두 값을 더하지 않습니다. 두 입력의 속성·완료된 기간·시간대·필터·`searchType`이 모두 기록돼 같을 때만 같은 범위로 안내하며, `searchType`이 `web`이 아닌 CSV에는 포함 관계를 적용하지 않습니다.

```sh
npm run visibility -- examples/google-ai/performance.config.json --out ./google-ai-performance
```

합성 예제는 같은 속성·기간의 웹 검색 총노출 **1,250**과 생성형 AI 속성 합계 **200**(페이지 표 행 합계 230)을 나란히 보여 줍니다.

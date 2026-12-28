// 이미지 위주 본문 판정을 재는 가상 화면. warn은 "이미지 위주 본문" 경고가 있어야 하는지를 뜻한다.
const labels = ["회사 소개", "제품 안내", "고객 지원", "공지 사항", "채용 정보", "오시는 길", "자주 묻는 질문", "이용 약관", "개인정보 처리방침", "제휴 문의"];
const links = (n, wrap = (link) => link) => Array.from({ length: n }, (_, i) => wrap(`<a href="/m/${i}">${labels[i % labels.length]} ${i}</a>`)).join("");
const items = (n, build) => Array.from({ length: n }, (_, i) => build(i)).join("");
const sentence = "주말 산책로는 오전 일곱 시부터 열리며 입구에서 지도를 받을 수 있습니다. ";
const footer = `<footer><p>상호 예시상점 · 대표 홍길동 · 고객센터 평일 10시부터 17시까지 운영합니다.</p>${links(8)}</footer>`;
const navMenu = `<nav><ul>${links(90, (link) => `<li>${link}</li>`)}</ul></nav>`;
const divMenu = `<div class="gnb"><div>${links(90, (link) => `<div>${link}</div>`)}</div></div>`;
const slices = (n, attrs = "") => items(n, (i) => `<img src="/detail-${i}.jpg"${attrs}>`);

export const document = (body) => `<!doctype html><html lang="ko"><head><title>가상 화면 점검용 페이지</title></head><body>${body}</body></html>`;

const screen = (name, warn, body) => ({ name, warn, html: document(body) });
export const NAV_IMAGE_PAGE = screen("nav 메뉴와 이미지뿐인 본문", true, `${navMenu}<h1>여름 신상품 안내</h1>${slices(3)}${footer}`);
export const DIV_IMAGE_PAGE = screen("div 메뉴와 이미지뿐인 본문", true, `${divMenu}<h1>여름 신상품 안내</h1>${slices(3)}${footer}`);

export const SCREENS = [
  NAV_IMAGE_PAGE,
  DIV_IMAGE_PAGE,
  screen("main 안의 이미지 한 장", true, `${divMenu}<main><h1>개관 안내</h1><img src="/poster.png"></main>${footer}`),
  screen("div 하단과 로고가 있는 이미지 본문", true, `<div id="header"><a href="/"><img src="/logo.png" alt="예시상점"></a>${links(12)}</div>${slices(2)}<div class="footer">상호 예시상점 · 사업자 번호 000-00-00000 · 서울시 예시구 예시로 1 · 고객센터 평일 10시부터 17시</div>`),
  screen("조각 이미지에 모두 빈 alt", true, `${navMenu}<div>${slices(6, ' alt=""')}</div>${footer}`),
  screen("alt 없는 이미지 갤러리", true, `${navMenu}<main><h1>사진 모음</h1><p>계절별로 모은 사진입니다.</p>${slices(24)}</main>${footer}`),
  screen("닫지 않은 li 메뉴와 이미지 본문", true, `<div><ul>${links(30, (link) => `<li>${link}`)}</ul></div>${slices(2)}${footer}`),

  screen("언어별 첫 화면으로 가는 로고 뒤의 div 메뉴", true, `<div><a href="/ko/"><img src="/logo.png" alt="예시상점"></a></div>${divMenu}${slices(3)}${footer}`),
  screen("메뉴 단추와 홍보 띠 뒤의 div 메뉴", true, `<div><img src="/promo.png" alt="회원 가입 할인"><button><img src="/m.svg" alt="메뉴"></button><input name="q"></div>${divMenu}${slices(3)}${footer}`),
  screen("main이 메뉴까지 감싼 이미지 본문", true, `<main>${divMenu}${slices(3)}</main>${footer}`),
  screen("이름과 가격 아래의 상세 조각 이미지", true, `${divMenu}<main><h1>모달 와이드 팬츠 블랙</h1><p>판매가 39,000원 배송비 3,000원 적립 1%</p>${slices(8)}<input type="number" name="qty"></main>${footer}`),

  screen("작은 회원 메뉴와 로고 뒤의 div 메뉴", true, `<div>${links(4)}</div><a href="/ko/"><img src="/logo.png"></a>${divMenu}${slices(3)}${footer}`),
  screen("작은 회원 메뉴와 전화번호 뒤의 div 메뉴", true, `<div>${links(4)}</div><p>고객센터 1500-0000</p>${divMenu}${slices(3)}${footer}`),
  screen("이름이 다른 div 바닥글과 이미지뿐인 main", true, `${navMenu}<main><h1>행사 안내</h1>${slices(3)}</main><div class="footer_wrap">${sentence.repeat(6)}</div>`),
  screen("쿠키 안내와 이미지뿐인 main", true, `<div class="cookie"><p>${sentence.repeat(6)}</p></div>${navMenu}<main><h1>행사 안내</h1>${slices(3)}</main>${footer}`),
  screen("등록일이 붙은 포스터 두 장", true, `${navMenu}<main><h1>행사 안내</h1><p>등록일 2026-12-01 조회 123</p>${slices(2)}</main>${footer}`),
  screen("검색창 아래의 포스터", true, `${navMenu}<div><input name="q"></div><div><img src="/poster.png"></div>${footer}`),
  screen("댓글 글상자가 있는 상세 이미지", true, `${navMenu}<main>${slices(3)}<textarea></textarea></main>${footer}`),

  screen("작은 div 메뉴와 작은 하단 링크 사이의 이미지", true, `<div>${links(5)}</div>${slices(3)}<div class="btm">${links(3)}</div>`),
  screen("작은 div 메뉴와 작은 하단 링크 사이의 포스터", true, `<div>${links(5)}</div><img src="/poster.png"><div class="btm">${links(3)}</div>`),
  screen("메뉴 없이 하단 링크만 있는 이미지 본문", true, `${slices(3)}<div>${links(3)}</div>`),
  screen("따옴표 없는 로고 링크 뒤의 이미지 본문", true, `<div><a href=/><img src=/logo.png></a></div>${navMenu}${slices(2)}${footer}`),

  screen("글이 충분한 화면", false, `${divMenu}<main><h1>산책로 안내</h1><img src="/map.png"><p>${sentence.repeat(20)}</p></main>${footer}`),
  screen("main 없이 글이 충분한 화면", false, `${divMenu}<div><h1>산책로 안내</h1><img src="/map.png"><p>${sentence.repeat(8)}</p></div>${footer}`),
  screen("작은 article 카드 옆의 긴 글", false, `${navMenu}<div><p>${sentence.repeat(8)}</p></div><article><img src="/card.png"></article>${footer}`),
  screen("alt가 있는 갤러리", false, `${navMenu}<main><h1>사진 모음</h1>${items(16, (i) => `<img src="/g-${i}.jpg" alt="제주 바다 풍경 ${i}">`)}</main>${footer}`),
  screen("설명 글이 있는 갤러리", false, `${navMenu}<main><h1>사진 모음</h1>${items(16, (i) => `<figure><img src="/g-${i}.jpg"><figcaption>제주 바다에서 본 아침 풍경 ${i}</figcaption></figure>`)}</main>${footer}`),
  screen("상품 목록", false, `${divMenu}<div class="grid">${items(24, (i) => `<div><a href="/p/${i}"><img src="/p-${i}.jpg" alt=""></a><a href="/p/${i}">린넨 셔츠 ${i}</a><span>39,000원</span></div>`)}</div>${footer}`),
  screen("alt 없는 적은 수의 상품 목록", false, `${divMenu}<div class="grid">${items(4, (i) => `<div><a href="/p/${i}"><img src="/p-${i}.jpg"></a><a href="/p/${i}">린넨 오버핏 셔츠 ${i}</a><span>39,000원 무료배송</span></div>`)}</div>${footer}`),
  screen("링크 하나에 사진과 이름이 든 상품 목록", false, `${divMenu}<ul>${items(8, (i) => `<li><a href="/p/${i}"><img src="/p-${i}.jpg"><b>면 티셔츠 ${i}</b><i>19,000원</i></a></li>`)}</ul>${footer}`),
  screen("짧은 점검 안내", false, `${divMenu}<main><img src="/notice.png"><h1>서비스 점검 안내</h1><p>12월 30일 새벽 2시부터 4시까지 이용할 수 없습니다. 불편을 드려 죄송합니다.</p></main>${footer}`),
  screen("장식 그림이 있는 아주 짧은 안내", false, `${navMenu}<main><img src="/done.png" alt=""><p>신청이 완료되었습니다.</p></main>${footer}`),
  screen("그림이 있는 3단계 안내", false, `${navMenu}<main><h1>이용 방법</h1>${items(3, (i) => `<div><img src="/step-${i}.png"><p>${i + 1}단계에서 필요한 정보를 입력하고 다음을 누르세요.</p></div>`)}</main>${footer}`),
  screen("로그인 화면", false, `${divMenu}<div><img src="/welcome.png"><form><input name="id"><input type="password" name="pw"><button>로그인</button></form></div>${footer}`),
  screen("대표 그림이 있는 링크 모음", false, `${divMenu}<div><h1>지역별 매장</h1><img src="/stores.png">${links(40)}</div>${footer}`),
  screen("제목 아래 링크 모음 뒤의 지도 그림", false, `${divMenu}<div><h2>지역별 매장</h2><div>${links(40)}</div><img src="/map.png"></div>${footer}`),
  screen("header에 소개 글이 있는 한 화면 소개", false, `<header><h1>작은 책방</h1><p>골목 끝에서 새 책과 헌책을 함께 파는 책방입니다. 매달 낭독 모임도 엽니다.</p></header><img src="/shop.png">${footer}`),
  screen("main 밖에 긴 글이 있는 화면", false, `${navMenu}<main><img src="/hero.png"></main><section><p>${sentence.repeat(8)}</p></section>${footer}`),
  screen("alt가 있는 그림과 아주 짧은 안내", false, `${navMenu}<main><img src="/done.png" alt="완료"><p>신청이 완료되었습니다.</p></main>${footer}`),
  screen("검색 첫 화면", false, `<div><img src="/brand.png" alt="예시 검색"><input name="q"><button>검색</button></div>${footer}`),
  screen("글상자 하나인 문의 화면", false, `${navMenu}<main><img src="/ask.png"><h1>문의</h1><textarea></textarea></main>${footer}`),
  screen("상품마다 사진이 두 장인 목록", false, `${divMenu}<div>${items(8, (i) => `<div><img src="/p-${i}.jpg"><img src="/h-${i}.jpg"><p>린넨 셔츠</p><p>39,000원</p></div>`)}</div>${footer}`),
  screen("이름이 짧은 상품 목록", false, `${divMenu}<div>${items(12, (i) => `<div><img src="/p-${i}.jpg"><p>셔츠</p><p>9,900</p></div>`)}</div>${footer}`),
  screen("구성원 사진과 이름", false, `${navMenu}<main><h1>구성원</h1>${items(4, (i) => `<div><img src="/t-${i}.jpg"><p>홍길동 대표</p></div>`)}</main>${footer}`),
  screen("제목 태그 없는 글 목록 뒤의 배너", false, `${divMenu}<div class="tit">공지사항</div><ul>${items(15, (i) => `<li><a href="/n/${i}">배송 일정 변경 안내 ${i}</a></li>`)}</ul><img src="/banner.png">${footer}`),
  screen("프로필 그림과 링크 모음", false, `<main><img src="/me.png" alt="프로필"><p>@예시상점</p>${links(8)}</main>`),
  screen("메뉴 없는 화면의 그림과 글 목록", false, `<img src="/festival.png" alt="축제"><ul>${links(15, (link) => `<li>${link}</li>`)}</ul>`),
  screen("main 안의 글 목록과 배너", false, `${navMenu}<main><ul>${links(15, (link) => `<li>${link}</li>`)}</ul><img src="/banner.png"></main>${footer}`),
  screen("alt가 짧은 작은 갤러리", false, `${navMenu}<main><h1>사진 모음</h1>${items(4, (i) => `<img src="/g-${i}.jpg" alt="제주 바다 ${i}">`)}</main>${footer}`),
  screen("링크 안에 짧은 설명이 있는 갤러리", false, `${navMenu}<main>${items(4, (i) => `<a href="/g/${i}"><img src="/g-${i}.jpg"><span>제주 바다</span></a>`)}</main>${footer}`),
  screen("상품 세 개인 목록", false, `${navMenu}<main>${items(3, (i) => `<a href="/p/${i}"><img src="/p-${i}.jpg"><b>면 셔츠</b> 9,900원</a>`)}</main>${footer}`),
  screen("제목과 링크만 있는 완료 안내", false, `${navMenu}<main><img src="/ok.png"><h1>주문이 완료되었습니다</h1><a href="/">홈으로</a></main>${footer}`),
  screen("이미지 없는 짧은 화면", false, `${navMenu}<main><h1>준비 중</h1></main>${footer}`),
  screen("추적용 1픽셀만 있는 짧은 화면", false, `${navMenu}<main><h1>준비 중</h1></main><img src="/pixel.gif" width="1" height="1">${footer}`),
  screen("로고만 있는 짧은 화면", false, `<div><a href="https://demo.example/"><img src="/logo.png"></a></div>${navMenu}<main><h1>준비 중</h1></main>${footer}`),
];

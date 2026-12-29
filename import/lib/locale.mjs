// locale.mjs의 브라우저용 대체. 브라우저에는 AsyncLocalStorage가 없으며 한 번에 보고서 하나를 만든다.
// 웹 가져오기 화면과 확장은 이 파일을 locale.mjs라는 이름으로 읽는다.
let current;

export function validateLocale(locale) {
  if (locale !== "en" && locale !== "ko") {
    throw new Error("Language must be en or ko. / 언어는 en 또는 ko여야 합니다.");
  }
  return locale;
}

export function withLocale(locale, callback) {
  const previous = current;
  current = validateLocale(locale);
  let result;
  try {
    result = callback();
  } catch (error) {
    current = previous;
    throw error;
  }
  if (typeof result?.then === "function") return result.finally(() => { current = previous; });
  current = previous;
  return result;
}

export function currentLocale() {
  return current ?? "ko";
}

export function t(korean, english) {
  return currentLocale() === "en" ? english : korean;
}

// HTML 보고서가 공유하는 이스케이프와 표시 형식.
import { currentLocale, t } from "./locale.mjs";

const escapeChars = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const formats = Object.fromEntries(["ko", "en"].map((locale) => {
  const tag = locale === "ko" ? "ko-KR" : "en-US";
  return [locale, {
    percent: new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 1 }),
    number: new Intl.NumberFormat(tag),
  }];
}));

export function number(value) {
  return formats[currentLocale()].number.format(value);
}

export function rateText(rate) {
  return Number.isFinite(rate) ? formats[currentLocale()].percent.format(rate) : t("측정 안 됨", "Not measured");
}

export function html(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => escapeChars[char]);
}

export function sourceLink(source) {
  try {
    const url = new URL(source);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) {
      return `<a href="${html(url.href)}" rel="noreferrer">${html(source)}</a>`;
    }
  } catch {
    // A saved report can also contain a source that is no longer a usable URL.
  }
  return html(source);
}

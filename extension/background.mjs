import { extractUrlFromSelection } from "./evaluator.mjs";

const MENU_ID = "sv-audit-selected-url";

function registerContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Audit URL with Search Visibility",
      contexts: ["selection", "link"],
    });
  });
}

chrome.runtime.onInstalled.addListener(registerContextMenu);
chrome.runtime.onStartup?.addListener(registerContextMenu);

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId !== MENU_ID) return;
  const target = info.linkUrl || extractUrlFromSelection(info.selectionText);
  if (!target) return;
  const uiLang = (chrome.i18n?.getUILanguage?.() || "en").toLowerCase().split("-")[0];
  const lang = ["en", "ko", "ja", "es", "zh"].includes(uiLang) ? uiLang : "en";
  const url = `https://search-visibility.js.org/?url=${encodeURIComponent(target)}&lang=${lang}`;
  chrome.tabs.create({ url });
});

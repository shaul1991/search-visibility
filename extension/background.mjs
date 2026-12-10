import { extractUrlFromSelection, isPublicHttpUrl } from "./evaluator.mjs";
import { normalizeSnapshotKey } from "./popup-export.mjs";

const MENU_ID = "sv-audit-selected-url";
export const PINNED_HOSTS_KEY = "sv_pinned_hosts";
export const HOST_BADGES_KEY = "sv_host_badges";

export function isLocalDevUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return !isPublicHttpUrl(rawUrl);
  } catch {
    return false;
  }
}

export function badgeForCounts(counts) {
  if (!counts) return { text: "", color: "#1b3a2d" };
  if ((counts.FAIL || 0) > 0) return { text: String(counts.FAIL > 99 ? "99+" : counts.FAIL), color: "#dc2626" };
  if ((counts.WARN || 0) > 0) return { text: String(counts.WARN > 99 ? "99+" : counts.WARN), color: "#d97706" };
  return { text: "✓", color: "#16a34a" };
}

export async function applyTabBadge(tabId, rawUrl, counts) {
  if (!tabId || !chrome.action?.setBadgeText) return;
  try {
    if (!counts) {
      await chrome.action.setBadgeText({ tabId, text: "" });
      return;
    }
    const { text, color } = badgeForCounts(counts);
    await chrome.action.setBadgeText({ tabId, text });
    if (text && chrome.action.setBadgeBackgroundColor) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color });
    }
  } catch {}
}

async function syncStoredBadgeForTab(tabId, rawUrl) {
  if (!tabId || !rawUrl || !/^https?:\/\//i.test(rawUrl)) {
    await applyTabBadge(tabId, rawUrl, null);
    return;
  }
  let host = "";
  try {
    host = new URL(rawUrl).host;
  } catch {
    return;
  }
  try {
    const data = await chrome.storage.local.get([PINNED_HOSTS_KEY, HOST_BADGES_KEY]);
    const pinned = Array.isArray(data[PINNED_HOSTS_KEY]) ? data[PINNED_HOSTS_KEY] : [];
    const monitored = isLocalDevUrl(rawUrl) || pinned.includes(host);
    if (!monitored) {
      await applyTabBadge(tabId, rawUrl, null);
      return;
    }
    const badges = data[HOST_BADGES_KEY] && typeof data[HOST_BADGES_KEY] === "object" ? data[HOST_BADGES_KEY] : {};
    const entry = badges[normalizeSnapshotKey(rawUrl)];
    await applyTabBadge(tabId, rawUrl, entry?.counts || null);
  } catch {}
}

function registerContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Audit URL with Search Visibility",
      contexts: ["selection", "link"],
    });
  });
}

if (typeof chrome !== "undefined" && chrome.runtime) {
  chrome.runtime.onInstalled?.addListener(registerContextMenu);
  chrome.runtime.onStartup?.addListener(registerContextMenu);

  chrome.contextMenus?.onClicked?.addListener((info) => {
    if (info.menuItemId !== MENU_ID) return;
    const target = info.linkUrl || extractUrlFromSelection(info.selectionText);
    if (!target) return;
    const uiLang = (chrome.i18n?.getUILanguage?.() || "en").toLowerCase().split("-")[0];
    const lang = ["en", "ko", "ja", "es", "zh"].includes(uiLang) ? uiLang : "en";
    const url = `https://search-visibility.js.org/?url=${encodeURIComponent(target)}&lang=${lang}`;
    chrome.tabs.create({ url });
  });

  chrome.tabs?.onUpdated?.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === "complete" && tab?.url) {
      syncStoredBadgeForTab(tabId, tab.url);
    }
  });

  chrome.tabs?.onActivated?.addListener(async ({ tabId }) => {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab?.url) syncStoredBadgeForTab(tabId, tab.url);
    } catch {}
  });
}

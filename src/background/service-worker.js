const META_KEY = "da11yMeta";
const GLOBAL_STATE_KEY = "da11yGlobalState";
const SITE_STATES_KEY = "da11ySiteStates";

const defaultReaderState = {
  textScale: 100,
  lineHeight: 1.5,
  letterSpacing: 0,
  wordSpacing: 0,
  contrast: false,
  darkMode: false,
  grayscale: false,
  reducedMotion: false,
  hideImages: false,
  highlightLinks: false,
  focusEnhanced: false,
  dyslexiaFont: false,
  alignLeft: false,
  readingMode: false,
  brightness: 100,
  readingGuide: false,
  readingMask: false,
  bigCursor: false
};

const defaultMeta = {
  profileScope: "global",
  autoInjectPanel: false,
  auditAutoHighlight: true
};

async function ensureDefaults() {
  const data = await chrome.storage.sync.get([META_KEY, GLOBAL_STATE_KEY, SITE_STATES_KEY]);
  const next = {};

  if (!data[META_KEY]) {
    next[META_KEY] = defaultMeta;
  }

  if (!data[GLOBAL_STATE_KEY]) {
    next[GLOBAL_STATE_KEY] = defaultReaderState;
  }

  if (!data[SITE_STATES_KEY]) {
    next[SITE_STATES_KEY] = {};
  }

  if (Object.keys(next).length > 0) {
    await chrome.storage.sync.set(next);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  ensureDefaults();
});

chrome.runtime.onStartup.addListener(() => {
  ensureDefaults();
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-reader-panel") {
    return;
  }

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];

  if (!tab || !tab.id) {
    return;
  }

  chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_PANEL" });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== "object") {
    return;
  }

  if (message.type === "GET_DEFAULTS") {
    sendResponse({ defaultMeta, defaultReaderState });
  }

  if (message.type === "PING") {
    sendResponse({ ok: true, tabId: sender?.tab?.id || null });
  }
});

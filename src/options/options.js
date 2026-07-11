const META_KEY = "da11yMeta";
const GLOBAL_STATE_KEY = "da11yGlobalState";

const defaultMeta = {
  profileScope: "global",
  autoInjectPanel: true,
  auditAutoHighlight: true
};

const defaultState = {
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

function status(message) {
  document.getElementById("status").textContent = message;
}

function getToggleKeys() {
  return Array.from(document.querySelectorAll("[data-toggle]")).map((el) => el.getAttribute("data-toggle"));
}

function readForm() {
  const profileScope = document.querySelector("input[name='scope']:checked")?.value || "global";
  const meta = {
    profileScope,
    autoInjectPanel: document.getElementById("autoInjectPanel").checked,
    auditAutoHighlight: document.getElementById("auditAutoHighlight").checked
  };

  const reader = {
    textScale: Number(document.getElementById("textScale").value),
    lineHeight: Number(document.getElementById("lineHeight").value),
    letterSpacing: Number(document.getElementById("letterSpacing").value),
    wordSpacing: Number(document.getElementById("wordSpacing").value),
    brightness: Number(document.getElementById("brightness").value)
  };

  getToggleKeys().forEach((key) => {
    const el = document.querySelector(`[data-toggle='${key}']`);
    reader[key] = !!el.checked;
  });

  return { meta, reader };
}

function writeForm(meta, reader) {
  document.querySelectorAll("input[name='scope']").forEach((el) => {
    el.checked = el.value === meta.profileScope;
  });

  document.getElementById("autoInjectPanel").checked = !!meta.autoInjectPanel;
  document.getElementById("auditAutoHighlight").checked = !!meta.auditAutoHighlight;

  document.getElementById("textScale").value = String(reader.textScale);
  document.getElementById("lineHeight").value = String(reader.lineHeight);
  document.getElementById("letterSpacing").value = String(reader.letterSpacing);
  document.getElementById("wordSpacing").value = String(reader.wordSpacing);
  document.getElementById("brightness").value = String(reader.brightness);

  getToggleKeys().forEach((key) => {
    const el = document.querySelector(`[data-toggle='${key}']`);
    el.checked = !!reader[key];
  });
}

async function loadSettings() {
  const data = await chrome.storage.sync.get([META_KEY, GLOBAL_STATE_KEY]);
  const meta = { ...defaultMeta, ...(data[META_KEY] || {}) };
  const reader = { ...defaultState, ...(data[GLOBAL_STATE_KEY] || {}) };
  writeForm(meta, reader);
}

async function saveSettings() {
  const { meta, reader } = readForm();
  await chrome.storage.sync.set({
    [META_KEY]: meta,
    [GLOBAL_STATE_KEY]: reader
  });
  status("Settings saved.");
}

async function resetDefaults() {
  await chrome.storage.sync.set({
    [META_KEY]: defaultMeta,
    [GLOBAL_STATE_KEY]: defaultState
  });
  writeForm(defaultMeta, defaultState);
  status("Defaults restored.");
}

document.getElementById("save").addEventListener("click", saveSettings);
document.getElementById("reset").addEventListener("click", resetDefaults);

loadSettings();

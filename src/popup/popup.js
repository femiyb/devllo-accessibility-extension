const DISABLED_HOSTS_KEY = "da11yDisabledHosts";

function setStatus(message) {
  const status = document.getElementById("status");
  if (status) {
    status.textContent = message;
    setTimeout(() => {
      status.textContent = "";
    }, 3000);
  }
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

async function sendToTab(type) {
  const tab = await getActiveTab();
  if (!tab || !tab.id) {
    throw new Error("No active tab available.");
  }
  return chrome.tabs.sendMessage(tab.id, { type });
}

function hostnameFromUrl(url) {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

function setActionButtonsEnabled(buttons, enabled) {
  buttons.forEach((btn) => {
    btn.disabled = !enabled;
  });
}

// Lets the user turn the extension on/off for the current page's hostname,
// persisted in da11yDisabledHosts and applied live via the content script.
async function initSiteToggle(tab, actionButtons) {
  const row = document.getElementById("siteToggleRow");
  const checkbox = document.getElementById("siteEnabled");
  const label = document.getElementById("siteLabel");
  const host = tab?.url ? hostnameFromUrl(tab.url) : null;

  if (!host) {
    // Nothing to toggle on pages the content script never runs on
    // (chrome://, extension pages, etc).
    row.hidden = true;
    return;
  }

  const data = await chrome.storage.sync.get([DISABLED_HOSTS_KEY]);
  let enabled = !(data[DISABLED_HOSTS_KEY] || []).includes(host);

  const render = () => {
    checkbox.checked = enabled;
    label.textContent = `${enabled ? "Enabled" : "Disabled"} on ${host}`;
    setActionButtonsEnabled(actionButtons, enabled);
  };

  render();

  checkbox.addEventListener("change", async () => {
    enabled = checkbox.checked;
    checkbox.disabled = true;

    try {
      const current = await chrome.storage.sync.get([DISABLED_HOSTS_KEY]);
      const disabledHosts = new Set(current[DISABLED_HOSTS_KEY] || []);

      if (enabled) {
        disabledHosts.delete(host);
      } else {
        disabledHosts.add(host);
      }

      await chrome.storage.sync.set({ [DISABLED_HOSTS_KEY]: Array.from(disabledHosts) });

      // Apply live so the user doesn't need to reload the page. If the
      // content script isn't present on this tab, the setting still takes
      // effect on the next navigation/load.
      await chrome.tabs.sendMessage(tab.id, { type: "SET_PAGE_ENABLED", enabled }).catch(() => {});
    } finally {
      render();
      checkbox.disabled = false;
    }
  });
}

async function initButtons() {
  const openButton = document.getElementById("openReader");
  const auditButton = document.getElementById("runAudit");
  const tab = await getActiveTab();

  await initSiteToggle(tab, [openButton, auditButton]);

  openButton.addEventListener("click", async () => {
    try {
      await sendToTab("OPEN_PANEL");
      setStatus("Panel opened.");
      setTimeout(() => window.close(), 500);
    } catch {
      setStatus("Could not open panel.");
    }
  });

  auditButton.addEventListener("click", async () => {
    try {
      auditButton.disabled = true;
      auditButton.textContent = "Running...";
      const response = await sendToTab("RUN_AUDIT");
      const summary = response?.summary;
      if (summary) {
        setStatus(`${summary.error}E ${summary.warn}W ${summary.info}I`);
      }
      setTimeout(() => window.close(), 1500);
    } catch {
      setStatus("Could not run audit.");
      auditButton.disabled = false;
      auditButton.textContent = "Run Audit";
    }
  });
}

(async () => {
  await initButtons();
})();

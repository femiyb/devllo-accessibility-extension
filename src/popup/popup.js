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

async function initButtons() {
  const openButton = document.getElementById("openReader");
  const auditButton = document.getElementById("runAudit");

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

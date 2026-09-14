(() => {
  if (window.top !== window) {
    return;
  }

  const META_KEY = "da11yMeta";
  const GLOBAL_STATE_KEY = "da11yGlobalState";
  const SITE_STATES_KEY = "da11ySiteStates";
  const DISABLED_HOSTS_KEY = "da11yDisabledHosts";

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

  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let hasMoved = false;
  let transformX = 0;
  let transformY = 0;

  const TRIGGER_POS_KEY = "da11yTriggerPos";
  const defaultMeta = {
    profileScope: "global",
    autoInjectPanel: false,
    auditAutoHighlight: true
  };

  const state = {
    meta: { ...defaultMeta },
    values: { ...defaultState },
    host: location.hostname,
    issues: [],
    activeTab: "reader",
    enabled: true
  };

  let trigger;
  let panel;
  let readingGuide;
  let readingMask;
  let activeHighlights = [];
  let lastAxeResult = null;

  function qs(selector, root = document) {
    return root.querySelector(selector);
  }

  function loadTriggerPosition() {
    try {
      const stored = localStorage.getItem(TRIGGER_POS_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  }

  function saveTriggerPosition(pos) {
    try {
      localStorage.setItem(TRIGGER_POS_KEY, JSON.stringify(pos));
    } catch {
      // Silently ignore storage errors.
    }
  }

  function applyTriggerPosition(pos) {
    if (!trigger) return;
    if (!pos) return; // Use CSS default position if no saved position
    
    trigger.style.right = pos.right ? `${pos.right}px` : "auto";
    trigger.style.left = pos.left ? `${pos.left}px` : "auto";
    trigger.style.bottom = pos.bottom ? `${pos.bottom}px` : "auto";
    trigger.style.top = pos.top ? `${pos.top}px` : "auto";
  }

  function initTriggerDrag() {
    if (!trigger) return;

    trigger.addEventListener("mousedown", (e) => {
      isDragging = true;
      hasMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      transformX = 0;
      transformY = 0;
      
      document.addEventListener("mousemove", onTriggerMouseMove);
      document.addEventListener("mouseup", onTriggerMouseUp);
    });
  }

  function onTriggerMouseMove(e) {
    if (!isDragging || !trigger) return;

    const deltaX = Math.abs(e.clientX - dragStartX);
    const deltaY = Math.abs(e.clientY - dragStartY);
    
    // Only treat as drag if moved more than 5 pixels
    if (deltaX > 5 || deltaY > 5) {
      hasMoved = true;
      trigger.classList.add("da11y-ext-trigger-dragging");
    }

    if (!hasMoved) return;

    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;

    transformX = dx;
    transformY = dy;

    trigger.style.transform = `translate(${transformX}px, ${transformY}px)`;
  }

  function onTriggerMouseUp(e) {
    if (!isDragging || !trigger) return;

    isDragging = false;
    trigger.classList.remove("da11y-ext-trigger-dragging");
    document.removeEventListener("mousemove", onTriggerMouseMove);
    document.removeEventListener("mouseup", onTriggerMouseUp);

    if (hasMoved) {
      // Calculate final position and convert to left/top
      const rect = trigger.getBoundingClientRect();
      const pos = {
        left: rect.left,
        top: rect.top
      };
      
      // Reset transform and apply actual position
      trigger.style.transform = "";
      trigger.style.right = "auto";
      trigger.style.bottom = "auto";
      trigger.style.left = `${pos.left}px`;
      trigger.style.top = `${pos.top}px`;
      
      saveTriggerPosition(pos);
      e.preventDefault();
      e.stopPropagation();
    }
  }
  function make(tag, attrs = {}, text = "") {
    const el = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (key === "class") {
        el.className = value;
      } else if (key === "html") {
        el.innerHTML = value;
      } else {
        el.setAttribute(key, value);
      }
    });
    if (text) {
      el.textContent = text;
    }
    return el;
  }

  function deepMerge(base, patch) {
    return { ...base, ...(patch || {}) };
  }

  async function loadStorage() {
    const {
      [META_KEY]: storedMeta,
      [GLOBAL_STATE_KEY]: globalState,
      [SITE_STATES_KEY]: siteStates,
      [DISABLED_HOSTS_KEY]: disabledHosts
    } = await chrome.storage.sync.get([META_KEY, GLOBAL_STATE_KEY, SITE_STATES_KEY, DISABLED_HOSTS_KEY]);

    state.meta = deepMerge(defaultMeta, storedMeta);
    state.enabled = !(disabledHosts || []).includes(state.host);

    const mergedGlobal = deepMerge(defaultState, globalState);

    if (state.meta.profileScope === "site") {
      const bySite = siteStates || {};
      const siteState = bySite[state.host] || {};
      state.values = deepMerge(mergedGlobal, siteState);
    } else {
      state.values = mergedGlobal;
    }
  }

  // chrome.storage.sync caps a single item at 8KB and the whole area at 100KB,
  // so da11ySiteStates can't grow forever. Keep only the most recently used
  // hosts, evicting the oldest ones once the cap is hit.
  const MAX_SITE_ENTRIES = 40;

  function touchSiteEntry(sites, host, value) {
    const next = { ...sites };
    delete next[host]; // re-insert so it becomes the most recently used key
    next[host] = value;

    const hosts = Object.keys(next);
    while (hosts.length > MAX_SITE_ENTRIES) {
      const oldest = hosts.shift();
      delete next[oldest];
    }

    return next;
  }

  async function saveState(nextState) {
    const merged = deepMerge(defaultState, nextState);
    state.values = merged;

    try {
      if (state.meta.profileScope === "site") {
        const data = await chrome.storage.sync.get([SITE_STATES_KEY]);
        const nextSites = touchSiteEntry(data[SITE_STATES_KEY] || {}, state.host, merged);
        await chrome.storage.sync.set({ [SITE_STATES_KEY]: nextSites });
        return;
      }

      await chrome.storage.sync.set({ [GLOBAL_STATE_KEY]: merged });
    } catch (error) {
      // Storage can reject (quota exceeded, offline sync, etc). The in-memory
      // state above still reflects the change; surface the failure instead of
      // swallowing it so the user isn't left thinking it was saved.
      console.warn("Devllo Accessibility Assistant: failed to persist settings.", error);
    }
  }

  function applyClasses() {
    const root = document.documentElement;

    // Check if any features are actually enabled
    const hasEnabledFeatures =
      state.values.contrast ||
      state.values.darkMode ||
      state.values.grayscale ||
      state.values.reducedMotion ||
      state.values.hideImages ||
      state.values.highlightLinks ||
      state.values.focusEnhanced ||
      state.values.dyslexiaFont ||
      state.values.alignLeft ||
      state.values.readingMode ||
      state.values.bigCursor ||
      state.values.textScale !== 100 ||
      state.values.lineHeight !== 1.5 ||
      state.values.letterSpacing !== 0 ||
      state.values.wordSpacing !== 0 ||
      state.values.brightness !== 100 ||
      state.values.readingGuide ||
      state.values.readingMask;

    // Only add active class if features are enabled
    if (hasEnabledFeatures) {
      root.classList.add("da11y-ext-active");
    } else {
      root.classList.remove("da11y-ext-active");
    }

    root.classList.toggle("da11y-ext-contrast", !!state.values.contrast);
    root.classList.toggle("da11y-ext-dark", !!state.values.darkMode);
    root.classList.toggle("da11y-ext-grayscale", !!state.values.grayscale);
    root.classList.toggle("da11y-ext-reduce-motion", !!state.values.reducedMotion);
    root.classList.toggle("da11y-ext-hide-images", !!state.values.hideImages);
    root.classList.toggle("da11y-ext-highlight-links", !!state.values.highlightLinks);
    root.classList.toggle("da11y-ext-focus-enhanced", !!state.values.focusEnhanced);
    root.classList.toggle("da11y-ext-dyslexia", !!state.values.dyslexiaFont);
    root.classList.toggle("da11y-ext-align-left", !!state.values.alignLeft);
    root.classList.toggle("da11y-ext-reading-mode", !!state.values.readingMode);
    root.classList.toggle("da11y-ext-big-cursor", !!state.values.bigCursor);
    root.classList.toggle("da11y-ext-brightness", state.values.brightness !== 100);

    root.style.setProperty("--da11y-text-multiplier", String(state.values.textScale / 100));
    root.style.setProperty("--da11y-line-height", String(state.values.lineHeight));
    root.style.setProperty("--da11y-letter-spacing", `${state.values.letterSpacing}px`);
    root.style.setProperty("--da11y-word-spacing", `${state.values.wordSpacing}px`);
    root.style.setProperty("--da11y-brightness", String(state.values.brightness / 100));

    syncGuideAndMask();
  }

  function syncGuideAndMask() {
    if (!readingGuide) {
      readingGuide = make("div", { class: "da11y-ext-reading-guide", hidden: "hidden" });
      document.body.appendChild(readingGuide);
      document.addEventListener("mousemove", (event) => {
        if (!state.values.readingGuide) {
          return;
        }
        readingGuide.style.top = `${event.clientY}px`;
      });
    }

    if (!readingMask) {
      readingMask = make("div", { class: "da11y-ext-reading-mask", hidden: "hidden" });
      document.body.appendChild(readingMask);
    }

    readingGuide.hidden = !state.values.readingGuide;
    readingMask.hidden = !state.values.readingMask;
  }

  function buildUI() {
    if (trigger || panel) {
      return;
    }

    trigger = make("button", { class: "da11y-ext-trigger", type: "button", "aria-expanded": "false", title: "Drag to move • Click to open" });
    trigger.innerHTML = `
      <svg width="24" height="24" viewBox="0 0 16 16" fill="currentColor">
        <path d="M8 3C8.82843 3 9.5 2.32843 9.5 1.5C9.5 0.671573 8.82843 0 8 0C7.17157 0 6.5 0.671573 6.5 1.5C6.5 2.32843 7.17157 3 8 3Z" fill="currentColor"></path>
        <path d="M4.67148 6C5.89632 6 6.83343 7.09104 6.64857 8.30185L6.43 9.73346C6.3381 10.2159 6.1906 10.6874 6 11.1401L4.33 15.2L5.92164 15.888L7.594 11.9162C7.72668 11.6011 8.27332 11.6011 8.406 11.9162L10.0784 15.888L11.67 15.2L10 11.1401C9.8094 10.6874 9.6619 10.2159 9.57 9.73346L9.2835 8.42904C9.00946 7.18131 9.95947 6 11.2369 6H14V4.5H2V6H4.67148Z" fill="currentColor"></path>
      </svg>
      <span class="da11y-ext-trigger-label">Accessibility</span>
    `;
    trigger.addEventListener("click", (e) => {
      if (!hasMoved) {
        togglePanel();
      }
    });

  const pos = loadTriggerPosition();
  applyTriggerPosition(pos);
  initTriggerDrag();
    panel = make("section", { class: "da11y-ext-panel", hidden: "hidden", "aria-label": "Devllo Accessibility Assistant" });

    const head = make("div", { class: "da11y-ext-panel-head" });
    const title = make("h2", { class: "da11y-ext-panel-title" }, "Devllo Accessibility Assistant");
    const close = make("button", { class: "da11y-ext-panel-close", type: "button" }, "✕");
    head.append(title, close);
    close.addEventListener("click", () => setPanelOpen(false));

    const tabs = make("div", { class: "da11y-ext-tabs" });
    const readerTab = make("button", { class: "da11y-ext-tab da11y-ext-tab-active", "data-tab": "reader" }, "Reader");
    const auditTab = make("button", { class: "da11y-ext-tab", "data-tab": "audit" }, "Audit");
    tabs.append(readerTab, auditTab);

    readerTab.addEventListener("click", () => switchTab("reader"));
    auditTab.addEventListener("click", () => switchTab("audit"));

    const readerContent = make("div", { class: "da11y-ext-tab-content da11y-ext-tab-content-active", "data-content": "reader" });
    const auditContent = make("div", { class: "da11y-ext-tab-content", "data-content": "audit" });

    buildReaderTab(readerContent);
    buildAuditTab(auditContent);

    panel.append(head, tabs, readerContent, auditContent);
    document.body.append(trigger, panel);
  }

  function buildReaderTab(container) {
    const grid = make("div", { class: "da11y-ext-grid" });

    grid.append(
      createRangeControl("Text size", "textScale", 80, 170, 1, "%"),
      createRangeControl("Line spacing", "lineHeight", 1.2, 2.4, 0.05, ""),
      createRangeControl("Letter spacing", "letterSpacing", 0, 6, 0.5, "px"),
      createRangeControl("Word spacing", "wordSpacing", 0, 12, 1, "px"),
      createRangeControl("Brightness", "brightness", 60, 130, 1, "%")
    );

    [
      ["High contrast", "contrast"],
      ["Dark mode", "darkMode"],
      ["Grayscale", "grayscale"],
      ["Reduced motion", "reducedMotion"],
      ["Hide images", "hideImages"],
      ["Highlight links", "highlightLinks"],
      ["Focus outline", "focusEnhanced"],
      ["Dyslexia font", "dyslexiaFont"],
      ["Align text left", "alignLeft"],
      ["Reading mode", "readingMode"],
      ["Reading guide", "readingGuide"],
      ["Reading mask", "readingMask"],
      ["Big cursor", "bigCursor"]
    ].forEach(([label, key]) => {
      grid.append(createToggle(label, key));
    });

    const actions = make("div", { class: "da11y-ext-actions" });
    const resetBtn = make("button", { class: "da11y-ext-action", type: "button" }, "Reset Reader");
    resetBtn.addEventListener("click", async () => {
      await saveState(defaultState);
      hydratePanelValues();
      applyClasses();
      clearHighlights();
    });
    actions.append(resetBtn);

    container.append(grid, actions);
  }

  function buildAuditTab(container) {
    const auditWrap = make("div", { class: "da11y-ext-audit" });
    const auditTitle = make("strong", {}, "Page Audit");
    const runBtn = make("button", { class: "da11y-ext-action", type: "button" }, "Run Audit");
    const auditSummary = make("div", { class: "da11y-ext-audit-summary", "data-audit-summary": "true" });
    const auditList = make("ul", { class: "da11y-ext-audit-list", "data-audit-list": "true" });

    runBtn.addEventListener("click", async () => {
      runBtn.disabled = true;
      runBtn.textContent = "Running...";
      await runAudit(true);
      runBtn.disabled = false;
      runBtn.textContent = "Run Audit";
    });

    const auditHint = make("p", { class: "da11y-ext-hint" }, "Axe-powered WCAG audit. Informational, not a compliance guarantee.");

    auditWrap.append(auditTitle, runBtn, auditSummary, auditHint, auditList);
    container.append(auditWrap);
  }

  function switchTab(tabName) {
    state.activeTab = tabName;

    document.querySelectorAll(".da11y-ext-tab").forEach((tab) => {
      tab.classList.toggle("da11y-ext-tab-active", tab.getAttribute("data-tab") === tabName);
    });

    document.querySelectorAll(".da11y-ext-tab-content").forEach((content) => {
      content.classList.toggle("da11y-ext-tab-content-active", content.getAttribute("data-content") === tabName);
    });
  }

  function createRangeControl(labelText, key, min, max, step, suffix) {
    const row = make("div", { class: "da11y-ext-row" });
    const label = make("label", {}, labelText);
    const value = make("span", { "data-value": key }, "");
    const input = make("input", {
      type: "range",
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(state.values[key]),
      "data-range": key
    });

    row.append(label, value, input);

    input.addEventListener("input", async (event) => {
      const raw = Number(event.target.value);
      state.values[key] = raw;
      value.textContent = `${raw}${suffix}`;
      applyClasses();
      await saveState(state.values);
    });

    value.textContent = `${state.values[key]}${suffix}`;
    return row;
  }

  function createToggle(labelText, key) {
    const row = make("label", { class: "da11y-ext-toggle" });
    const text = make("span", {}, labelText);
    const input = make("input", { type: "checkbox", "data-toggle": key });
    input.checked = !!state.values[key];

    input.addEventListener("change", async (event) => {
      state.values[key] = !!event.target.checked;
      applyClasses();
      await saveState(state.values);
    });

    row.append(text, input);
    return row;
  }

  function hydratePanelValues() {
    if (!panel) {
      return;
    }

    panel.querySelectorAll("[data-range]").forEach((el) => {
      const key = el.getAttribute("data-range");
      el.value = String(state.values[key]);
      const output = qs(`[data-value='${key}']`, panel);
      const suffix = key === "lineHeight" ? "" : key.includes("Spacing") ? "px" : key === "brightness" || key === "textScale" ? "%" : "";
      if (output) {
        output.textContent = `${state.values[key]}${suffix}`;
      }
    });

    panel.querySelectorAll("[data-toggle]").forEach((el) => {
      const key = el.getAttribute("data-toggle");
      el.checked = !!state.values[key];
    });
  }

  function setPanelOpen(open) {
    panel.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
    
    if (open) {
      positionPanelNearTrigger();
    }
  }
  
  function positionPanelNearTrigger() {
    if (!panel || !trigger) return;
    
    const triggerRect = trigger.getBoundingClientRect();
    const panelWidth = 400;
    const panelHeight = 600;
    const margin = 16;
    
    // Try to position panel to the left of the trigger first
    let left = triggerRect.left - panelWidth - margin;
    let top = triggerRect.top;
    
    // If not enough space on the left, position to the right
    if (left < margin) {
      left = triggerRect.right + margin;
    }
    
    // Ensure panel doesn't go off the right side
    if (left + panelWidth > window.innerWidth - margin) {
      left = window.innerWidth - panelWidth - margin;
    }
    
    // Ensure panel doesn't go off the bottom
    if (top + panelHeight > window.innerHeight - margin) {
      top = window.innerHeight - panelHeight - margin;
    }
    
    // Ensure panel doesn't go off the top
    if (top < margin) {
      top = margin;
    }
    
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
  }

  function togglePanel() {
    setPanelOpen(panel.hidden);
  }

  function cssPath(element) {
    if (!element || !(element instanceof Element)) {
      return "";
    }

    const parts = [];
    let node = element;

    while (node && node.nodeType === Node.ELEMENT_NODE && parts.length < 5) {
      let part = node.nodeName.toLowerCase();
      if (node.id) {
        part += `#${node.id}`;
        parts.unshift(part);
        break;
      }
      const className = (node.className || "").toString().trim().split(/\s+/).slice(0, 1)[0];
      if (className) {
        part += `.${className}`;
      }
      parts.unshift(part);
      node = node.parentElement;
    }

    return parts.join(" > ");
  }

  function addIssue(issues, issue) {
    issues.push({
      id: issue.id,
      title: issue.title,
      severity: issue.severity,
      message: issue.message,
      elements: issue.elements || []
    });
  }

  async function ensureAxeLoaded() {
    if (window.axe && typeof window.axe.run === "function") {
      return true;
    }

    const existing = document.getElementById("da11y-axe-runtime");
    if (existing) {
      return new Promise((resolve) => {
        existing.addEventListener("load", () => resolve(true), { once: true });
        existing.addEventListener("error", () => resolve(false), { once: true });
      });
    }

    return new Promise((resolve) => {
      const script = document.createElement("script");
      script.id = "da11y-axe-runtime";
      script.src = chrome.runtime.getURL("src/vendor/axe.min.js");
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.documentElement.appendChild(script);
    });
  }

  async function runAxeAudit() {
    const loaded = await ensureAxeLoaded();
    if (!loaded || !window.axe || typeof window.axe.run !== "function") {
      return null;
    }

    try {
      const results = await window.axe.run(document, {
        resultTypes: ["violations", "incomplete"],
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "best-practice"]
        }
      });
      lastAxeResult = results;
      return results;
    } catch {
      return null;
    }
  }

  function mapAxeImpact(impact) {
    if (impact === "critical" || impact === "serious") {
      return "error";
    }
    if (impact === "moderate") {
      return "warn";
    }
    return "info";
  }

  function findNodesFromSelectors(selectors) {
    const nodes = [];
    selectors.forEach((selector) => {
      try {
        const found = document.querySelector(selector);
        if (found) {
          nodes.push(found);
        }
      } catch {
        // Ignore unsupported selector errors.
      }
    });
    return nodes;
  }

  function mapAxeToIssues(axeResults) {
    if (!axeResults || !Array.isArray(axeResults.violations)) {
      return [];
    }

    const issues = [];

    axeResults.violations.forEach((violation) => {
      const selectors = [];
      (violation.nodes || []).forEach((node) => {
        (node.target || []).forEach((target) => selectors.push(target));
      });

      addIssue(issues, {
        id: `axe-${violation.id}`,
        title: violation.help || violation.id,
        severity: mapAxeImpact(violation.impact),
        message: violation.description || violation.help,
        elements: findNodesFromSelectors(selectors)
      });
    });

    return issues;
  }

  function checkPage() {
    const issues = [];

    const htmlLang = document.documentElement.getAttribute("lang");
    if (!htmlLang) {
      addIssue(issues, {
        id: "lang-missing",
        title: "Language missing",
        severity: "error",
        message: "The html element has no lang attribute.",
        elements: [document.documentElement]
      });
    }

    if (!document.title || !document.title.trim()) {
      addIssue(issues, {
        id: "title-missing",
        title: "Missing page title",
        severity: "error",
        message: "This page has no title.",
        elements: [document.head]
      });
    }

    const viewport = qs("meta[name='viewport']");
    if (!viewport) {
      addIssue(issues, {
        id: "viewport-missing",
        title: "Missing viewport meta",
        severity: "warn",
        message: "No viewport meta tag was detected.",
        elements: [document.head]
      });
    }

    const skip = document.querySelector("a[href^='#main'], a[href^='#content'], a[href^='#primary'], a[href^='#skip']");
    if (!skip) {
      addIssue(issues, {
        id: "skip-link",
        title: "Skip link not found",
        severity: "warn",
        message: "A skip navigation link was not detected.",
        elements: [document.body]
      });
    }

    const headings = Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6"));
    const h1s = headings.filter((el) => el.tagName.toLowerCase() === "h1");
    if (h1s.length === 0) {
      addIssue(issues, {
        id: "h1-missing",
        title: "No H1 heading",
        severity: "warn",
        message: "No H1 heading detected.",
        elements: [document.body]
      });
    }

    if (h1s.length > 1) {
      addIssue(issues, {
        id: "h1-multiple",
        title: "Multiple H1 headings",
        severity: "warn",
        message: `Found ${h1s.length} H1 headings.`,
        elements: h1s
      });
    }

    let previousLevel = null;
    const jumped = [];
    headings.forEach((el) => {
      const level = Number(el.tagName[1]);
      if (previousLevel !== null && level > previousLevel + 1) {
        jumped.push(el);
      }
      previousLevel = level;
    });
    if (jumped.length > 0) {
      addIssue(issues, {
        id: "heading-skip",
        title: "Heading level skips",
        severity: "info",
        message: "Heading order may skip levels.",
        elements: jumped
      });
    }

    const images = Array.from(document.images);
    const missingAlt = images.filter((img) => !img.hasAttribute("alt"));
    if (missingAlt.length > 0) {
      addIssue(issues, {
        id: "img-alt-missing",
        title: "Images missing alt",
        severity: "error",
        message: `${missingAlt.length} image(s) have no alt attribute.`,
        elements: missingAlt
      });
    }

    const controls = Array.from(document.querySelectorAll("input, select, textarea"))
      .filter((el) => !(el.tagName.toLowerCase() === "input" && (el.getAttribute("type") || "").toLowerCase() === "hidden"));
    const unlabeled = controls.filter((el) => {
      const id = el.id;
      const hasFor = id && !!document.querySelector(`label[for='${CSS.escape(id)}']`);
      const hasAria = el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby");
      return !hasFor && !hasAria;
    });
    if (unlabeled.length > 0) {
      addIssue(issues, {
        id: "form-unlabeled",
        title: "Unlabeled form controls",
        severity: "error",
        message: `${unlabeled.length} control(s) appear unlabeled.`,
        elements: unlabeled
      });
    }

    const emptyButtons = Array.from(document.querySelectorAll("button")).filter((btn) => {
      const text = btn.textContent.replace(/\s+/g, "").trim();
      const aria = btn.getAttribute("aria-label") || btn.getAttribute("aria-labelledby");
      return !text && !aria;
    });
    if (emptyButtons.length > 0) {
      addIssue(issues, {
        id: "button-empty",
        title: "Empty buttons",
        severity: "error",
        message: `${emptyButtons.length} button(s) have no accessible name.`,
        elements: emptyButtons
      });
    }

    const genericPhrases = ["click here", "read more", "learn more", "more", "here"];
    const genericLinks = Array.from(document.querySelectorAll("a[href]")).filter((a) => {
      const text = a.textContent.replace(/\s+/g, " ").trim().toLowerCase();
      return text && genericPhrases.includes(text);
    });
    if (genericLinks.length > 0) {
      addIssue(issues, {
        id: "link-generic",
        title: "Generic link text",
        severity: "warn",
        message: `${genericLinks.length} link(s) use generic text.`,
        elements: genericLinks
      });
    }

    const tablesNoTh = Array.from(document.querySelectorAll("table")).filter((table) => table.querySelectorAll("th").length === 0);
    if (tablesNoTh.length > 0) {
      addIssue(issues, {
        id: "table-headers",
        title: "Tables without headers",
        severity: "warn",
        message: `${tablesNoTh.length} table(s) do not include th elements.`,
        elements: tablesNoTh
      });
    }

    const autoplay = Array.from(document.querySelectorAll("video[autoplay], audio[autoplay]"));
    if (autoplay.length > 0) {
      addIssue(issues, {
        id: "media-autoplay",
        title: "Autoplay media",
        severity: "warn",
        message: `${autoplay.length} autoplay media element(s) found.`,
        elements: autoplay
      });
    }

    const positiveTabindex = Array.from(document.querySelectorAll("[tabindex]")).filter((el) => Number(el.getAttribute("tabindex")) > 0);
    if (positiveTabindex.length > 0) {
      addIssue(issues, {
        id: "tabindex-positive",
        title: "Positive tabindex",
        severity: "warn",
        message: `${positiveTabindex.length} element(s) use tabindex greater than 0.`,
        elements: positiveTabindex
      });
    }

    const mainLandmarks = document.querySelectorAll("main, [role='main']");
    if (mainLandmarks.length === 0) {
      addIssue(issues, {
        id: "landmark-main",
        title: "Main landmark missing",
        severity: "info",
        message: "No main landmark detected.",
        elements: [document.body]
      });
    }

    const seen = new Set();
    const duplicateIds = [];
    Array.from(document.querySelectorAll("[id]")).forEach((el) => {
      if (seen.has(el.id)) {
        duplicateIds.push(el);
      } else {
        seen.add(el.id);
      }
    });
    if (duplicateIds.length > 0) {
      addIssue(issues, {
        id: "duplicate-id",
        title: "Duplicate IDs",
        severity: "error",
        message: `${duplicateIds.length} duplicate id occurrence(s) found.`,
        elements: duplicateIds
      });
    }

    return issues;
  }

  function clearHighlights() {
    activeHighlights.forEach((el) => el.classList.remove("da11y-ext-highlight"));
    activeHighlights = [];
  }

  function highlightIssue(issue) {
    clearHighlights();
    issue.elements.slice(0, 20).forEach((el) => {
      if (el && el.classList) {
        el.classList.add("da11y-ext-highlight");
        activeHighlights.push(el);
      }
    });

    if (issue.elements[0] && issue.elements[0].scrollIntoView) {
      issue.elements[0].scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function renderAudit(issues) {
    const list = qs("[data-audit-list='true']", panel);
    if (!list) {
      return;
    }

    list.innerHTML = "";

    if (!issues.length) {
      const clean = make("li", { class: "da11y-ext-audit-item da11y-ext-sev-info" }, "No issues detected by the current heuristic rules.");
      list.append(clean);
      return;
    }

    issues.forEach((issue) => {
      const li = make("li", { class: `da11y-ext-audit-item da11y-ext-sev-${issue.severity}` });
      const title = make("strong", {}, `${issue.title} (${issue.elements.length})`);
      const detail = make("span", {}, issue.message);
      const example = make("small", {}, issue.elements[0] ? cssPath(issue.elements[0]) : "");
      li.append(title, detail, example);
      li.addEventListener("click", () => highlightIssue(issue));
      list.append(li);
    });
  }

  async function runAudit(shouldHighlight) {
    const axeResults = await runAxeAudit();
    const axeIssues = mapAxeToIssues(axeResults);
    const fallbackIssues = checkPage();

    // Use axe findings as primary source and append heuristic-only checks not already covered.
    const seen = new Set(axeIssues.map((i) => i.id));
    const merged = [...axeIssues];
    fallbackIssues.forEach((issue) => {
      if (!seen.has(issue.id)) {
        merged.push(issue);
      }
    });

    state.issues = merged;
    renderAudit(state.issues);

    if (shouldHighlight && state.meta.auditAutoHighlight && state.issues[0]) {
      highlightIssue(state.issues[0]);
    }

    const summary = state.issues.reduce(
      (acc, issue) => {
        acc.total += 1;
        acc[issue.severity] += 1;
        return acc;
      },
      { total: 0, error: 0, warn: 0, info: 0 }
    );

    return summary;
  }

  // Builds/shows the reader UI and applies reader classes for this page.
  function activateExtension() {
    buildUI();
    hydratePanelValues();
    applyClasses();

    if (state.meta.autoInjectPanel) {
      setPanelOpen(true);
    }
  }

  // Tears down anything activateExtension() put on the page, so a page the
  // user turns the extension off on is left exactly as the site shipped it.
  function deactivateExtension() {
    clearHighlights();

    if (panel) {
      panel.remove();
      panel = null;
    }
    if (trigger) {
      trigger.remove();
      trigger = null;
    }
    if (readingGuide) {
      readingGuide.remove();
      readingGuide = null;
    }
    if (readingMask) {
      readingMask.remove();
      readingMask = null;
    }

    const root = document.documentElement;
    [
      "da11y-ext-active",
      "da11y-ext-brightness",
      "da11y-ext-contrast",
      "da11y-ext-dark",
      "da11y-ext-grayscale",
      "da11y-ext-reduce-motion",
      "da11y-ext-hide-images",
      "da11y-ext-highlight-links",
      "da11y-ext-focus-enhanced",
      "da11y-ext-dyslexia",
      "da11y-ext-align-left",
      "da11y-ext-reading-mode",
      "da11y-ext-big-cursor"
    ].forEach((cls) => root.classList.remove(cls));

    ["--da11y-text-multiplier", "--da11y-line-height", "--da11y-letter-spacing", "--da11y-word-spacing", "--da11y-brightness"].forEach(
      (prop) => root.style.removeProperty(prop)
    );
  }

  async function setPageEnabled(enabled) {
    state.enabled = enabled;

    const data = await chrome.storage.sync.get([DISABLED_HOSTS_KEY]);
    const disabledHosts = new Set(data[DISABLED_HOSTS_KEY] || []);

    if (enabled) {
      disabledHosts.delete(state.host);
    } else {
      disabledHosts.add(state.host);
    }

    await chrome.storage.sync.set({ [DISABLED_HOSTS_KEY]: Array.from(disabledHosts) });

    if (enabled) {
      activateExtension();
    } else {
      deactivateExtension();
    }
  }

  async function handleMessage(message, sendResponse) {
    if (!message || typeof message !== "object") {
      return;
    }

    if (message.type === "SET_PAGE_ENABLED") {
      await setPageEnabled(!!message.enabled);
      sendResponse?.({ ok: true, enabled: state.enabled });
      return;
    }

    if (message.type === "GET_PAGE_ENABLED") {
      sendResponse?.({ ok: true, enabled: state.enabled });
      return;
    }

    if (!state.enabled) {
      sendResponse?.({ ok: false, reason: "disabled" });
      return;
    }

    if (message.type === "TOGGLE_PANEL") {
      togglePanel();
      sendResponse?.({ ok: true, open: !panel.hidden });
      return;
    }

    if (message.type === "OPEN_PANEL") {
      setPanelOpen(true);
      sendResponse?.({ ok: true });
      return;
    }

    if (message.type === "RUN_AUDIT") {
      const summary = await runAudit(true);
      sendResponse?.({ ok: true, summary });
      return;
    }

    if (message.type === "RESET_READER") {
      await saveState(defaultState);
      hydratePanelValues();
      applyClasses();
      sendResponse?.({ ok: true });
      return;
    }
  }

  function subscribeRuntimeMessages() {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      handleMessage(message, sendResponse);
      return true;
    });
  }

  async function boot() {
    await loadStorage();

    if (state.enabled) {
      activateExtension();
    }

    subscribeRuntimeMessages();

    document.addEventListener("keydown", (event) => {
      if (!state.enabled) return;

      // Matches the Alt+Shift+A shortcut declared in manifest.json's
      // toggle-reader-panel command, so this fallback listener doesn't
      // fire on plain Alt+A combos the host page may already use.
      if (event.altKey && event.shiftKey && (event.key === "a" || event.key === "A")) {
        event.preventDefault();
        event.stopPropagation();
        togglePanel();
      }
    });
  }

  boot();
})();

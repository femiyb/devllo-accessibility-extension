Devllo Accessibility Assistant (Chrome + Firefox)

What this includes
- Reader mode controls for any website.
- Axe-powered WCAG audit panel with issue highlighting.
- Two profile scopes:
  - Global profile for all websites.
  - Per-site profile by hostname.

How to run
Chrome
1. Open chrome://extensions
2. Enable Developer mode.
3. Click Load unpacked.
4. Select this folder:
  /Users/femi/Local Sites/plugins/app/public/wp-content/plugins/devllo-accessibility-extension

Firefox (Developer Edition or Nightly recommended for MV3)
1. Open about:debugging#/runtime/this-firefox
2. Click Load Temporary Add-on.
3. Select manifest.json from this folder.

Main files
- manifest.json
- src/background/service-worker.js
- src/content/content.js
- src/content/content.css
- src/vendor/axe.min.js
- src/popup/popup.html
- src/popup/popup.js
- src/options/options.html
- src/options/options.js

Notes
- Audit results are informational and do not guarantee legal compliance.
- The keyboard command can be customized in Chrome extension shortcuts.

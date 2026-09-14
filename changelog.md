# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.1.0] - 2026-09-15

### Added
- Popup toggle to enable/disable the extension on the current page's hostname, applied live without a page reload. Disabling a page removes the trigger/panel and every reader class/style the extension had applied, restoring the page as the site shipped it.

### Fixed
- Options page numeric fields (text size, line height, letter/word spacing, brightness) no longer save invalid values on empty/non-numeric input; they now fall back to the existing default and clamp to their declared min/max instead of silently writing `0` (which previously could zero out all page text via the text-scale multiplier).
- The "Auto-inject panel trigger on every page" option now actually takes effect. It was previously always forced off after being read from storage, making the checkbox in Options a no-op; it now works correctly and defaults to off.
- The Alt+Shift+A panel shortcut no longer also fires on plain Alt+A. The in-page listener now matches the full combo declared in the extension's keyboard command and consumes the event, so it no longer collides with a host page's own Alt+A handling.
- Per-site reader profiles no longer grow without bound in `chrome.storage.sync`. Site entries are now capped (least-recently-used eviction) to stay under the storage quota, and a failed save is now logged instead of silently dropped.
- Enabling any reader feature no longer applies an unrelated `filter: brightness(1)` to the page body. Applying a CSS filter makes an element a new containing block for `position: fixed`/`sticky` descendants, which was breaking viewport-anchored modals, sticky headers, and cookie banners on many sites as soon as a single reader setting was turned on. The brightness filter is now applied only when brightness is actually adjusted.
- "Dyslexia font" and "Align text left" no longer override every element on the page (`*`). They're now scoped to actual text content (paragraphs, headings, links, labels, form controls, etc.), so icon fonts keep rendering correctly and RTL-language text is no longer forced into left alignment (uses the logical `text-align: start` instead of `left`).
- "Hide images" no longer hides functional inline `<svg>` icons (nav, close, search buttons, etc.) alongside actual images; it now targets `img`, `picture`, and `figure` only.

## [1.0.0] - 2026-09-15
### Added
- Initial release: reader mode controls (text size, spacing, contrast, dark mode, grayscale, dyslexia font, reading guide/mask, big cursor, and more).
- Axe-powered WCAG audit panel with issue highlighting, plus a set of heuristic fallback checks.
- Global and per-site (by hostname) profile scopes.
- Toolbar popup, options page, and `Alt+Shift+A` keyboard shortcut.

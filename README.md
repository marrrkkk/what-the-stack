# Signal / Stack

A Chrome Manifest V3 extension for user-triggered, local collection and matching of bounded browser-visible technology clues. Results are limited to a small cited baseline and are not a complete or authoritative inventory.

## Build and load locally

1. Install Node.js 22.6 or newer.
2. Run `npm install` and `npm run check`.
3. Run `npm run build`; the unpacked extension is emitted to `dist/`.
4. In Chrome, open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `dist/`.
5. Open a normal website, open the extension, and choose **Scan this tab**. The popup reports observed/inferred match counts, evidence, uncertainty, versions when supported, and snapshot limitations. Restricted browser pages should show a clear unsupported-page state.

To automate the Chrome smoke flow with an installed Chrome browser, run `npm run smoke:chrome`. It uses a temporary browser profile and loopback-only fixtures; set `CHROME_PATH` if Chrome is not in a standard install location.

## Boundaries

- The extension requests only `activeTab` and `scripting`; it does not scan until the user presses the popup button.
- The active tab is the only scan target. No page URL, content, signal, or result is transmitted off-device or persisted.
- The collector reads only allowlisted metadata, document markers, and script/stylesheet references. The small declarative baseline runs locally; full evidence presentation and catalog updates are later phases.

See [`docs/README.md`](docs/README.md) for product constraints, architecture, privacy rules, and the six implementation plans.
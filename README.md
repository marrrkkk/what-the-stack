# Signal / Stack

A Chrome Manifest V3 extension for user-triggered, local collection and matching of bounded browser-visible technology clues. Results are limited to a small cited baseline and are not a complete or authoritative inventory.

## Build and load locally

1. Install Node.js 22 or newer.
2. Run `npm install` and `npm run check`.
3. Run `npm run build`; the unpacked extension is emitted to `dist/`.
4. In Chrome, open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `dist/`.
5. Open a normal website, open the extension, and choose **Scan this tab**. The popup reports observed/inferred match counts, evidence, uncertainty, versions when supported, and snapshot limitations. Restricted browser pages should show a clear unsupported-page state.

To automate the Chrome smoke flow with an installed Chrome browser, run `npm run smoke:chrome`. It uses a temporary browser profile and loopback-only fixtures; set `CHROME_PATH` if Chrome is not in a standard install location.

## Boundaries

- The extension scans only after the user presses the popup button. It requests `activeTab`, `scripting`, `storage`, `alarms`, and narrowly scoped access for the fixed GitHub Pages catalog path.
- Page URLs, content, signals, evidence, and results are not uploaded or persisted. A signed catalog update is independent of page scans and contacts GitHub Pages at most once per 24 hours; ordinary network metadata may be visible to GitHub.
- The collector reads only allowlisted metadata, document markers, and script/stylesheet references. Matching and evidence presentation run locally; catalog updates are validated declarative data and preserve the packaged/last-known-good catalog on failure.

Remote catalog publishing is not yet verified end-to-end. The GitHub Actions workflow requires the `catalog-publisher` environment secret and Pages deployment configuration; the extension uses its packaged catalog until the signed catalog is published and the pinned public key is configured.

See [`docs/README.md`](docs/README.md) for product constraints, architecture, privacy rules, and the six implementation plans.
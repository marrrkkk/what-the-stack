# System design

## Goals and boundaries

The extension profiles only the active page after an explicit user action. Page-visible signals are collected with narrowly scoped access, matched locally against packaged executable logic and a validated catalog, and rendered with evidence and uncertainty. Any catalog refresh is a separate data-only request; page-derived data is not sent to it.

The implementation follows Chrome's [Manifest V3](../research/chrome-platform-constraints.md) service-worker, scripting, permission, and storage constraints. Phases 1–3 now implement the popup-to-worker scan path, bounded collector, packaged catalog validation, and local matcher; the results experience, catalog updates, and release operations remain planned work.

## Component flow

```mermaid
flowchart LR
  User -->|explicit scan| Popup
  Popup -->|scan request| Worker[Extension service worker]
  Worker -->|activeTab + scripting| Collector[Isolated-world collector]
  Collector -->|bounded signal snapshot| Worker
  Worker --> Matcher[Packaged local matcher]
  Catalog[Validated local catalog] --> Matcher
  Matcher -->|detections + evidence| Popup
  CatalogHost[Fixed catalog host] -->|data only, optional refresh| Worker
  Worker -->|validate then replace| Catalog
```

## Component responsibilities

| Component | Responsibility | Must not |
| --- | --- | --- |
| Popup | Explain scan scope, initiate a scan, show progress, results, errors, and evidence. | Inject scripts itself, upload evidence, or represent uncertain/inferred results as facts. |
| Extension service worker | Coordinate messages, verify the active tab, inject the packaged collector, validate the packaged baseline at startup, and return local matches. Catalog persistence and refresh are later-phase work. | Assume it remains alive, hold durable state only in globals, inspect page DOM, or execute downloaded code. |
| Collector | Read an explicitly bounded set of DOM/resource-reference signals in the isolated content-script world and return a small structured snapshot. | Crawl links or frames, probe endpoints, collect unrelated page text/forms, access page globals through a main-world script, or perform network requests. |
| Local matcher | Evaluate normalized signals against packaged matching logic and the validated catalog; attach provenance and uncertainty. | Interpret catalog content as code, infer unsupported versions, or treat weak signals as proof. |
| Catalog storage (future) | Keep a validated updated catalog and retain the last-known-good state if refresh fails. It is not present in the current phases. | Replace a usable catalog with partially validated data. |
| Catalog host (future, optional) | Serve a versioned declarative data document. It is not contacted by the current build. | Receive the tab URL, page signals, evidence, detections, or executable code from the extension. |

## Scan sequence

1. The user invokes the extension and chooses or triggers a scan. The popup asks the worker to analyze the current tab.
2. The worker confirms the target tab is eligible and uses `activeTab` with `scripting` to execute the packaged collector. Unsupported or restricted pages produce an explicit error state.
3. The collector reads only the approved signal types, applies hard count/length limits, removes unnecessary URL components, and returns a versioned signal envelope. Treat the page DOM as untrusted input.
4. The worker passes the validated snapshot to the packaged local matcher; the catalog uses only fixed operators and is validated when the service worker loads. Matching work and outputs are bounded.
5. The popup receives a compact result model with direct/inferred counts and snapshot/matching completeness. The result model already contains evidence; detailed evidence presentation is the next UI phase.
6. Results are not uploaded or persisted by default. A catalog update, if offered, runs independently and must not delay the active scan.

## Catalog update sequence

The extension may request a catalog from a fixed, documented HTTPS origin using only the access required for that origin. It validates response size, schema, version compatibility, rule limits, and allowed operators before changing storage. Only a fully validated candidate replaces the current catalog. Any network, parsing, compatibility, or validation failure leaves the last-known-good catalog intact. The implementation must account for the Manifest V3 restriction against remotely hosted executable code described in [Chrome platform constraints](../research/chrome-platform-constraints.md).

## Failure handling

- No tab, restricted browser page, missing temporary access, injection rejection, and collector timeout are distinct user-visible scan errors; do not silently return an empty technology list.
- Missing or corrupt local catalog must not crash the popup. Use a packaged minimal catalog or report an actionable unavailable state, as decided during implementation.
- A catalog fetch failure is non-fatal to local matching when a valid local catalog exists.
- Ignore malformed or oversized signals and catalog fields safely; do not pass through arbitrary strings to HTML rendering.

## Assumptions and decisions still open

- **Assumption:** the first release is Chrome-only, uses a popup, and scans one active top-level document per user request.
- **Implemented in phases 2–3:** fixed signal and match-result schemas, collector and response timeouts, supported rule operators, and packaged-catalog provenance.
- **Decision required before release:** catalog hosting/update cadence and publisher integrity/rollback controls. Result history remains out of scope unless privacy requirements change.
- **Recommendation:** do not add remote analysis, telemetry, scheduled scanning, or main-world script injection to satisfy initial coverage goals.
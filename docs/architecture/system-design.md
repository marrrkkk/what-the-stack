# System design

## Goals and boundaries

The extension profiles only the active page after an explicit user action. Page-visible signals are collected with narrowly scoped access, matched locally against packaged executable logic and a validated catalog, and rendered with evidence and uncertainty. Any catalog refresh is a separate data-only request; page-derived data is not sent to it.

The implementation follows Chrome's [Manifest V3](../research/chrome-platform-constraints.md) service-worker, scripting, permission, and storage constraints. Phases 1–4 implement the popup-to-worker scan path, bounded collector, packaged catalog validation, local matcher, and results experience. Phase 5 now has local signed-update code and a publishing workflow; live publication and browser end-to-end validation remain pending.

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
| Extension service worker | Coordinate messages, verify the active tab, inject the packaged collector, load the verified local catalog, return local matches, and schedule throttled catalog refreshes. | Assume it remains alive, hold durable state only in globals, inspect page DOM, or execute downloaded code. |
| Collector | Read an explicitly bounded set of DOM/resource-reference signals in the isolated content-script world and return a small structured snapshot. | Crawl links or frames, probe endpoints, collect unrelated page text/forms, access page globals through a main-world script, or perform network requests. |
| Local matcher | Evaluate normalized signals against packaged matching logic and the validated catalog; attach provenance and uncertainty. | Interpret catalog content as code, infer unsupported versions, or treat weak signals as proof. |
| Catalog storage | Keep the signed, validated catalog and the last-attempt timestamp; verify cached signature/schema before use and fall back to the packaged baseline on corruption. | Persist page evidence or activate a partial/invalid update. |
| Catalog host | GitHub Pages serves the static versioned catalog and detached signature at the fixed endpoints in the [catalog contract](catalog-update-contract.md). | Receive the tab URL, page signals, evidence, detections, or executable code from the extension. |

## Scan sequence

1. The user invokes the extension and chooses or triggers a scan. The popup asks the worker to analyze the current tab.
2. The worker confirms the target tab is eligible and uses `activeTab` with `scripting` to execute the packaged collector. Unsupported or restricted pages produce an explicit error state.
3. The collector reads only the approved signal types, applies hard count/length limits, removes unnecessary URL components, and returns a versioned signal envelope. Treat the page DOM as untrusted input.
4. The worker loads a signed catalog from local storage only after re-verifying its schema and pinned-key signature; otherwise it uses the packaged baseline. The matcher uses only fixed operators and bounded work/outputs.
5. The popup receives a compact result model with direct/inferred counts and snapshot/matching completeness. The result model already contains evidence; detailed evidence presentation is the next UI phase.
6. Results are not uploaded or persisted by default. A catalog update, if offered, runs independently and must not delay the active scan.

## Catalog update sequence

Install/startup only create or restore the refresh alarm; the worker checks the fixed GitHub Pages endpoints when that alarm fires, with a persisted 24-hour cooldown. It fetches no page-derived data, enforces the size/content-type/timeout policy, validates the catalog and detached ECDSA P-256 signature, rejects non-increasing versions, and stores the candidate only after all checks pass. Any network, parsing, compatibility, signature, or storage failure leaves the last-known-good catalog intact. See the [catalog contract](catalog-update-contract.md) for precise limits and the Manifest V3 remote-code boundary.

## Failure handling

- No tab, restricted browser page, missing temporary access, injection rejection, and collector timeout are distinct user-visible scan errors; do not silently return an empty technology list.
- Missing/corrupt/invalidly signed local catalog falls back to the packaged baseline; it must not crash the popup.
- A catalog fetch failure is non-fatal to local matching; a persisted signed catalog is revalidated and otherwise the packaged baseline is used.
- Ignore malformed or oversized signals and catalog fields safely; do not pass through arbitrary strings to HTML rendering.

## Assumptions and decisions still open

- **Assumption:** the first release is Chrome-only, uses a popup, and scans one active top-level document per user request.
- **Implemented in phases 2–3:** fixed signal and match-result schemas, collector and response timeouts, supported rule operators, and packaged-catalog provenance.
- **Implemented for Phase 5:** fixed GitHub Pages origin, ECDSA P-256 signature verification, 24-hour refresh throttle, and monotonic catalog versions. Deployment and Chrome network verification are pending; result history remains out of scope.
- **Recommendation:** do not add remote analysis, telemetry, scheduled scanning, or main-world script injection to satisfy initial coverage goals.
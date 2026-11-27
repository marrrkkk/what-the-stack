# Phase 1: Foundation and extension shell

## Outcome

A developer can load a minimal Manifest V3 extension in Chrome, open its popup, and request a user-triggered scan of the active tab through a service-worker/content-script message flow. The collector may return an explicit placeholder response; this phase does not identify technologies.

## Prerequisites

- Read [MVP requirements](../../product/mvp-requirements.md), [results and evidence UX](../../product/results-and-evidence-ux.md), [Chrome platform constraints](../../research/chrome-platform-constraints.md), [system design](../../architecture/system-design.md), and [permissions and data handling](../../privacy/permissions-and-data-handling.md).
- Confirm the repository is still an implementation shell and select a minimal build/test toolchain. TypeScript without a UI framework is the current recommendation, not an already existing convention.

## Scope and non-goals

**In scope:** MV3 manifest, minimal build setup, popup shell, event-driven service worker, packaged collector entry point, current-tab scan request/response, clear unsupported-page and injection-error states, and a smoke test.

**Out of scope:** signal collection beyond a placeholder, fingerprint matching, results design beyond a basic shell, catalog updates, automatic scanning, broad host permissions, telemetry, and any remote analysis.

## Expected future deliverables

Adapt paths to the chosen build structure; one reasonable layout is:

- `manifest.json` — MV3 action, packaged service worker, `activeTab` and `scripting` permissions, and no broad `host_permissions`.
- `src/background/service-worker.ts` — synchronously registered listeners and scan coordination.
- `src/content/collector.ts` — packaged entry point returning a placeholder response until Phase 2.
- `src/popup/` — minimal accessible popup and message client.
- Build/test configuration and a short local load/unpacked-extension guide.

## Ordered work

1. Establish the smallest build that emits a loadable MV3 package; keep all executable assets packaged.
2. Add the manifest with only the permissions needed for action-triggered `activeTab` access and `scripting`.
3. Implement a popup-to-worker request with an explicit request ID and typed success/error response; handle missing tab IDs and rejected injections.
4. Have the worker inject only the packaged collector into the active top-level tab after the user action. Keep the collector response a serializable placeholder.
5. Add explicit popup states for idle, scanning, unsupported/restricted page, injection failure, and placeholder response.
6. Document how to load and smoke-test the unpacked extension without committing secrets or generated artifacts unintentionally.

## Acceptance checks

- Chrome loads the built package as Manifest V3 without missing-file or permission errors.
- Opening the extension does not scan until the user requests it; only the active tab is targeted.
- The manifest contains no `<all_urls>`, broad host access, history, cookies, or web-request permission.
- Unsupported pages and injection/message failures produce a visible state instead of appearing as an empty successful scan.
- Service-worker event listeners are registered at startup; correctness does not rely on the worker remaining alive.
- No page URL, page content, or scan evidence is sent to any external service.

## Tests and AI-checkable validation

- Add manifest/build smoke validation and unit tests for message schema, request correlation, and error mapping.
- In a controlled Chrome smoke test, open a normal local test page, request a scan, and verify one placeholder response; verify a restricted page shows an error.
- Inspect the manifest and emitted package to confirm the permission set and packaged executable files.
- Confirm tests do not require a live third-party site or network access.

## Completion handoff

Report the selected build toolchain, manifest permissions, emitted package path, smoke-test result, and any unsupported Chrome pages observed. Do not start Phase 2 until the message/collector boundary is stable and documented.
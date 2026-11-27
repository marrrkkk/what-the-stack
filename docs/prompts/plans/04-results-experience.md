# Phase 4: Results experience

## Outcome

Developers can use the popup to initiate a scan and interpret categorized local results, evidence, uncertainty, versions, and failure states without confusing direct observation with inference.

## Prerequisites

- Complete [Phase 1: Foundation and extension shell](01-foundation-and-extension-shell.md), [Phase 2: Page-signal collection](02-page-signal-collection.md), and [Phase 3: Local matching and evidence](03-local-matching-and-evidence.md).
- Read [results and evidence UX](../../product/results-and-evidence-ux.md), [MVP requirements](../../product/mvp-requirements.md), [system design](../../architecture/system-design.md), [permissions and data handling](../../privacy/permissions-and-data-handling.md), and [testing and benchmarks](../../quality/testing-and-benchmarks.md).

## Scope and non-goals

**In scope:** accessible popup states, categorized result list, concise evidence disclosure, confidence/uncertainty labels, direct/inferred distinction, supported version display, and explanatory empty/error states.

**Out of scope:** changing collector signals or matcher semantics, catalog hosting/refresh controls, result history/sync, analytics, site-wide scans, and claims that missing results prove absence.

## Expected future deliverables

- `src/popup/` — scan action, loading/results/empty/error states, and evidence presentation.
- `src/popup/components/` — reusable category, detection, evidence, and confidence presentation as justified by the chosen UI stack.
- UI tests and accessibility checks using the Phase 3 result contract.

## Ordered work

1. Map each Phase 1–3 scan/result state to explicit UI states before adding visual polish.
2. Make scan initiation deliberate and explain that the active page is inspected locally on request.
3. Present technology/category, supported version, confidence/uncertainty, and concise evidence in a scannable hierarchy.
4. Style inferred results distinctly and show their source relationship; never style confidence as a calibrated probability unless calibration has been completed.
5. Add no-match, unsupported-page, permission/injection error, timeout, and unavailable-catalog states with accurate language and safe next actions.
6. Check keyboard navigation, focus, contrast, readable labels, and narrow popup dimensions; avoid rendering page-derived strings as HTML.

## Acceptance checks

- The user can distinguish idle, scanning, results, no matches, and each relevant failure state.
- Direct and inferred detections are visually and textually distinguishable; evidence is available without showing full page content.
- The UI does not claim that a missing result means a technology is absent or that a visible clue proves backend implementation.
- Versions appear only when supplied by the matcher; confidence language matches the documented model.
- Keyboard and assistive-technology users can operate scan and inspect evidence; page-derived values are escaped/rendered as text.
- No catalog networking, page-evidence upload, or unrequested persistence is introduced by the UI.

## Tests and AI-checkable validation

- Component-test each state and each direct/inferred/confidence/version combination.
- Verify keyboard/focus behavior and run the project's accessibility checks where available.
- Test long names/evidence, empty categories, large result counts, and hostile-looking text from fixtures.
- Inspect network assertions to confirm popup rendering adds no data transmission.

## Completion handoff

Record UI-state behavior and accessibility checks. Hand Phase 5 a stable place to surface catalog status only if needed; do not add catalog fetching or change the matcher contract.
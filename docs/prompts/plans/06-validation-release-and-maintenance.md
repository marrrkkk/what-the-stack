# Phase 6: Validation, release, and maintenance

## Outcome

The extension is validated against documented quality/privacy criteria, packaged with accurate permissions and disclosures, and has an operational plan for catalog and product maintenance. No unmeasured performance or accuracy claim is made.

## Prerequisites

- Complete [Phase 1](01-foundation-and-extension-shell.md), [Phase 2](02-page-signal-collection.md), [Phase 3](03-local-matching-and-evidence.md), [Phase 4](04-results-experience.md), and [Phase 5](05-data-only-catalog-updates.md) in order; ensure all scan, matcher, UI, and catalog-update contracts are stable.
- Read [testing and benchmarks](../../quality/testing-and-benchmarks.md), [packaging and maintenance](../../release/packaging-and-maintenance.md), [permissions and data handling](../../privacy/permissions-and-data-handling.md), [MVP requirements](../../product/mvp-requirements.md), and the [competitive landscape limitations](../../research/competitive-landscape.md#research-limitations-and-follow-up).
- Recheck official [Chrome Web Store publishing](https://developer.chrome.com/docs/webstore/publish), [privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy), and [program policies](https://developer.chrome.com/docs/webstore/program-policies/policies) on the actual submission date.

## Scope and non-goals

**In scope:** complete regression and benchmark run, privacy/permission audit, package inspection, Chrome compatibility smoke tests, store listing/privacy alignment, catalog release/rollback procedures, and maintenance handoff.

**Out of scope:** adding new detection sources to meet a marketing target, scanning live sites as ground truth, claiming universal accuracy or speed, bulk crawling, vulnerability testing, or weakening tests to meet release criteria.

## Expected future deliverables

- A versioned labeled fixture corpus and reproducible benchmark report with scope and limitations.
- Release checklist/test evidence, package/manifest audit, and supported-Chrome-version record.
- Chrome Web Store listing, permission rationale, privacy policy/data disclosures, and submission notes.
- Catalog provenance/review records, compatibility notes, rollback instructions, and maintenance owner/process.

## Ordered work

1. Run all unit, fixture, integration, UI/accessibility, update, worker-restart, privacy, and performance tests; resolve regressions rather than bypassing them.
2. Record precision/false-positive counts, fixture-scoped coverage, evidence completeness, version correctness, and collection/matcher/UI latency with corpus and run conditions.
3. Audit the manifest, emitted package, storage/logging, network requests, catalog host access, and absence of remotely hosted executable code.
4. Manually smoke-test supported Chrome versions, ordinary pages, restricted pages, no-match pages, catalog offline/invalid states, and recovery from last-known-good data.
5. Reconcile actual extension behavior with listing text, permissions, privacy policy, and store privacy fields; disclose catalog traffic and avoid unsupported claims.
6. Define versioning, catalog review/provenance, rollout/rollback, issue intake, and maintenance ownership before public distribution.
7. Publish a release decision with known limitations and deferred decisions; submit only after all blocking checks pass.

## Acceptance checks

- All documented automated tests pass, and the benchmark report identifies fixture scope, methodology, sample counts, known limitations, and no universal accuracy claim.
- Package inspection confirms only approved permissions and packaged executable logic; optional catalog network access is narrowly scoped.
- Privacy tests prove scan evidence never leaves the device and catalog updates do not include page-derived values.
- Chrome Web Store listing, privacy policy, permissions, and actual behavior are consistent and current on submission.
- Last-known-good behavior, supported-browser behavior, catalog rollback, and maintenance responsibilities are documented and smoke-tested.
- Release is blocked on any unexplained privacy regression, unresolved false-positive regression, or failed core flow; tests are not weakened or skipped to force approval.

## Tests and AI-checkable validation

- Run the repository's full supported test/build/check commands and preserve raw outcomes in the release record.
- Re-run link/Markdown checks on documentation references used for release procedures.
- Review package contents and permission declarations against the privacy inventory.
- Perform a controlled manual Chrome smoke test; do not use live third-party pages as correctness ground truth.

## Completion handoff

Provide release version, build/test evidence, benchmark scope, permission/data-flow review, store-disclosure review, known issues, rollback steps, and named maintenance ownership. Any unmet acceptance item must be explicitly listed and blocks declaring the release ready.
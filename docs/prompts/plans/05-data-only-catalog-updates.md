# Phase 5: Data-only catalog updates

## Outcome

The extension can optionally retrieve a versioned declarative catalog from a fixed host, validate it before use, and continue scanning with the last-known-good local catalog after any failed update.

## Prerequisites

- Complete [Phase 1: Foundation and extension shell](01-foundation-and-extension-shell.md), [Phase 2: Page-signal collection](02-page-signal-collection.md), [Phase 3: Local matching and evidence](03-local-matching-and-evidence.md), and [Phase 4: Results experience](04-results-experience.md).
- Read [catalog update contract](../../architecture/catalog-update-contract.md), [system design](../../architecture/system-design.md), [Chrome platform constraints](../../research/chrome-platform-constraints.md), [permissions and data handling](../../privacy/permissions-and-data-handling.md), and [testing and benchmarks](../../quality/testing-and-benchmarks.md).

## Scope and non-goals

**In scope:** fixed-origin catalog retrieval, narrowly scoped network permission, version/schema/size validation, safe storage replacement, last-known-good fallback, and user-visible update status only where meaningful.

**Out of scope:** remote executable code, remote matching, sending page URLs/signals/evidence/results, arbitrary catalog-selected hosts, automatic permission expansion, telemetry, and making scans depend on network availability.

## Expected future deliverables

- `src/catalog/validator.ts` — strict schema, content, operator, compatibility, and size checks.
- `src/background/catalog-updater.ts` — fixed-origin fetch, timeout/response bounds, and update orchestration.
- `src/catalog/storage.ts` — validated current/last-known-good catalog persistence and atomic activation.
- Catalog fixtures for valid, incompatible, malformed, oversized, and executable-like payloads; deterministic update tests.

## Ordered work

1. Confirm the catalog host, transport, permission declaration, response bounds, catalog compatibility policy, revision/downgrade policy, and integrity strategy before enabling network access.
2. Implement retrieval of data from the fixed HTTPS origin only; reject unexpected content types and never evaluate response text.
3. Validate complete catalog candidates against the Phase 3 schema and all count/string/operator/relationship limits before activation.
4. Store and activate only a completely validated catalog; retain and continue using the last-known-good value on fetch, parse, validation, compatibility, or storage failure.
5. Keep update execution independent of user scans and prove a refresh cannot block or replace the active matcher mid-scan.
6. Provide concise, accurate update status only if users need it; disclose that an optional host receives ordinary network request metadata.

## Acceptance checks

- The network destination is fixed and only the catalog origin has the required permission; no page-derived URL is used to form requests.
- Remote content is JSON-like declarative data only and cannot introduce code, operators, permissions, or arbitrary hosts.
- Invalid, oversized, incompatible, stale/downgrade, and unavailable responses leave the last-known-good catalog usable.
- Matching works offline with a valid catalog and is not delayed by a pending or failed update.
- Update requests contain no active-tab URL, page signal, evidence, or detection payload.
- The privacy inventory and user/store disclosures accurately describe catalog network traffic and request metadata.

## Tests and AI-checkable validation

- Test valid updates and every validation rejection case, including executable-like strings/fields and unknown operators.
- Simulate timeout, network failure, storage failure, and out-of-order revisions; assert the last-known-good catalog remains active.
- Assert page evidence is absent from request URL, headers controlled by the extension, and body.
- Test with network disabled and verify normal scans still use the packaged/cached catalog.
- Inspect the emitted package for remote script loading/evaluation and catalog-host permission scope.

## Completion handoff

Document the live catalog schema/version, host and permission, validation limits, integrity/rollback model, failure behavior, and disclosure changes. Hand Phase 6 a release candidate with reproducible update tests and no unresolved privacy/data-flow mismatch.
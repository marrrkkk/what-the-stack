# Phase 5: Data-only catalog updates

## Outcome

The extension can optionally retrieve a versioned declarative catalog from a fixed host, validate it before use, and continue scanning with the last-known-good local catalog after any failed update.

## Prerequisites

- Complete [Phase 1: Foundation and extension shell](01-foundation-and-extension-shell.md), [Phase 2: Page-signal collection](02-page-signal-collection.md), [Phase 3: Local matching and evidence](03-local-matching-and-evidence.md), and [Phase 4: Results experience](04-results-experience.md).
- Read [catalog update contract](../../architecture/catalog-update-contract.md), [system design](../../architecture/system-design.md), [Chrome platform constraints](../../research/chrome-platform-constraints.md), [permissions and data handling](../../privacy/permissions-and-data-handling.md), and [testing and benchmarks](../../quality/testing-and-benchmarks.md).
- The selected host is the repository's GitHub Pages site. Before activation, Pages must be configured for GitHub Actions, the `catalog-publisher` environment must hold `CATALOG_SIGNING_PRIVATE_KEY`, and the matching public key must be pinned in the extension.

## Scope and non-goals

**In scope:** fixed-origin signed catalog retrieval, narrowly scoped network permission, version/schema/size/signature validation, safe storage replacement, a persisted 24-hour refresh throttle, last-known-good fallback, and accurate network disclosure.

**Out of scope:** remote executable code, remote matching, sending page URLs/signals/evidence/results, arbitrary catalog-selected hosts, automatic permission expansion, telemetry, and making scans depend on network availability.

## Implemented deliverables and deployment gate

- `src/catalog/schema.ts` and `src/catalog/updates.ts` — strict catalog validation, signature verification, version policy, storage, and packaged fallback.
- `src/background/catalog-updater.ts` — fixed endpoints, bounded requests, timeout, persisted cooldown, and update orchestration.
- `scripts/publish-catalog.mjs` and `.github/workflows/publish-catalog.yml` — validated static artifact, detached signature, and GitHub Pages deployment.
- `tests/catalog-updater.test.mjs` — cryptographic, malformed/tampered, oversize, timeout, downgrade, throttle, storage, fallback, and publisher-artifact coverage.
- **Deployment gate not yet verified:** Pages is configured for GitHub Actions, the `catalog-publisher` environment is restricted to `main`, its private-key secret is set, and the matching public key is pinned in source. Commit `e9582bb` is on `main`, but workflow run [45952672741](https://github.com/marrrkkk/what-the-stack/actions/runs/45952672741) failed during documentation validation because the checker attempted to open the intentionally untracked `.junie` plan; no Pages artifact was deployed. Fix the checker, rerun the workflow, verify the signed endpoints, and complete a real Chrome refresh before handoff. Until then, the extension must continue using the packaged baseline and Phase 6 must remain not started.

## Ordered work

1. Use the fixed GitHub Pages endpoints and ECDSA P-256/SHA-256 signing contract; configure the minimal host permission and publisher secret without exposing the private key.
2. Fetch the two fixed JSON documents with an 8-second total timeout, redirects disabled, no credentials/referrer, and strict content type and byte limits.
3. Validate complete catalog candidates against the Phase 3 schema, then verify the exact payload bytes and pinned signature; reject unknown schema, equal revisions, and downgrades.
4. Persist the verified payload/signature only after success; reverify cached data and retain the packaged or last-known-good catalog on any failure.
5. Schedule catalog refreshes on an extension alarm, not during a scan; enforce a persisted 24-hour cooldown across service-worker restarts.
6. Publish only through the reviewed GitHub Actions workflow and disclose that GitHub may observe ordinary connection metadata; never send page data.

## Acceptance checks

- The network destination is fixed and only the catalog host pattern is permitted; no page-derived URL is used to form requests.
- Detached signature verification succeeds for valid signed bytes and fails for tampered bytes, wrong key/version, malformed envelopes, and untrusted rules.
- Remote content is JSON-like declarative data only and cannot introduce code, operators, permissions, or arbitrary hosts.
- Invalid, oversized, incompatible, stale/downgrade, and unavailable responses leave the last-known-good catalog usable.
- Matching works offline with a valid catalog and is not delayed by a pending or failed update.
- Update requests contain no active-tab URL, page signal, evidence, or detection payload.
- The privacy inventory and user/store disclosures accurately describe catalog network traffic and request metadata.

## Tests and AI-checkable validation

- Test valid updates and every validation rejection case, including executable-like strings/fields and unknown operators.
- Simulate timeout, network failure, storage failure, invalid signatures, and out-of-order revisions; assert the last-known-good catalog remains active.
- Verify repeated install/startup/alarm events cannot cause more than one refresh attempt in a 24-hour interval.
- Assert page evidence is absent from request URL, headers controlled by the extension, and body.
- Test with network disabled and verify normal scans still use the packaged/cached catalog.
- Inspect the emitted package for remote script loading/evaluation and catalog-host permission scope.

## Completion handoff

Document the live catalog schema/version, host and permission, validation limits, pinned-key/signing operation, monotonic rollback recovery, failure behavior, and disclosure changes. Record the successful Pages and Chrome smoke evidence before handing Phase 6 a release candidate; otherwise leave Phase 5 in progress/blocked and Phase 6 not started.
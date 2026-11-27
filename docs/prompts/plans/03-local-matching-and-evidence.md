# Phase 3: Local matching and evidence

## Outcome

The extension evaluates Phase 2's bounded signal envelope locally against a small packaged declarative catalog and returns stable direct/inferred detections with traceable evidence and conservative uncertainty.

## Prerequisites

- Complete [Phase 1: Foundation and extension shell](01-foundation-and-extension-shell.md) and [Phase 2: Page-signal collection](02-page-signal-collection.md).
- Read [MVP requirements](../../product/mvp-requirements.md), [signal collection and fingerprints](../../architecture/signal-collection-and-fingerprints.md), [system design](../../architecture/system-design.md), [catalog update contract](../../architecture/catalog-update-contract.md), and [testing and benchmarks](../../quality/testing-and-benchmarks.md).

## Scope and non-goals

**In scope:** schema-validated packaged baseline catalog, local matcher, direct and inferred result contracts, evidence provenance, optional supported-version matching, deterministic fixture tests, and matcher work bounds.

**Out of scope:** popup results styling, remote catalog retrieval, server-side analysis, uncited bulk fingerprint import, hidden probing, arbitrary regex/selector execution, and unsupported numeric probability claims.

## Expected future deliverables

- `src/matcher/` — packaged deterministic matching and relation logic.
- `src/catalog/schema.ts` and `src/catalog/baseline.json` — validated catalog contract and small reviewed baseline.
- `src/results/schema.ts` — result, evidence, direct/inferred, uncertainty, and version types.
- `tests/fixtures/matcher/` — labeled positive, negative, ambiguous, conflicting, inferred, and version cases.

## Ordered work

1. Define the catalog and result schemas using the Phase 2 signal kinds; support only fixed operators implemented by packaged code.
2. Author a deliberately small set of fingerprints with provenance/license notes and fixtures; do not copy a third-party catalog wholesale.
3. Implement deterministic matching with de-duplication, explicit per-rule evidence semantics, conservative conflict handling, and bounded rule/input/relationship processing.
4. Emit one evidence item per supporting match; distinguish directly observed results from relationship-derived inferences.
5. Emit a version only when a specific version rule matches; omit it otherwise. Do not expose an uncalibrated numeric probability.
6. Connect the result contract to the existing scan message flow without designing the finished popup experience.

## Acceptance checks

- Packaged catalog data is schema-validated at load and cannot add executable logic or unknown operators.
- Every reported result has evidence and a direct/inferred label; inferred results trace back to direct observations.
- Ambiguous and conflicting fixtures are uncertain or suppressed rather than reported confidently.
- Unsupported versions are omitted; supported version patterns produce only their labeled expected versions.
- Matching is deterministic, bounded, and requires no network request.
- A missing or malformed packaged catalog fails safely with an explicit unavailable state.

## Tests and AI-checkable validation

- Unit-test each supported operator, duplicate handling, relation cycles/depth, conflicting evidence, version matching, and catalog rejection.
- Run labeled positive and negative fixtures; track false positives separately from intended matches.
- Assert each expected detection's evidence provenance and direct/inferred label, not only its name.
- Add a test proving the matcher can complete with network access disabled.

## Completion handoff

Publish the stable matcher/result contract, reviewed baseline provenance, fixture expectations, and known false-positive risks. Hand Phase 4 a UI-ready result model and Phase 5 a validated catalog-loading boundary; do not implement catalog networking here.
# Testing and benchmarks

## Quality goals

Test that the extension is explainable, conservative, stable, local, and responsive on a known fixture set. A result is only as representative as its fixtures; report metrics with corpus scope and never convert them into a universal accuracy claim.

## Test layers

1. **Schema and unit tests:** signal normalization, allowed fingerprint operators, version parsing, relation handling, deduplication, confidence decisions, and catalog validation.
2. **Labeled fixtures:** deterministic HTML/signal fixtures for positive, negative, ambiguous, conflicting, inferred, and version-specific cases. Store expected evidence and result status, not just technology names.
3. **Component tests:** popup states and message boundaries; service-worker coordination; restricted-page/injection failures; update lifecycle, signature verification, persisted 24-hour throttling, and last-known-good behavior.
4. **Extension integration tests:** user-triggered scan on controlled local pages, active-tab behavior, manifest permissions, and behavior after worker restart.
5. **Privacy regression tests:** prove scan evidence is not sent; catalog requests contain no page URL/signals/results; no unapproved telemetry or persistence is introduced.
6. **Release checks:** package inspection, manifest validation, Chrome Web Store privacy/listing consistency, and a manual smoke test in supported Chrome versions.

Do not make tests depend on live third-party sites, their current deployments, or external network availability. Use locally controlled fixtures and deterministic network stubs for catalog lifecycle tests.

## Labeled fixture design

- Record fixture provenance, license/permission, captured signal set, expected technology, expected evidence, direct/inferred label, confidence band, and known ambiguities.
- Include pages with no supported signals, shared libraries, stale/static asset references, misleading markers, conflicting clues, and technologies absent from the catalog.
- Keep fixture HTML minimal and avoid real personal data, credentials, and production page dumps.
- Review labels independently where practical; document uncertain ground truth instead of forcing a label.
- Version the fixture corpus and report which version produced each benchmark result.

## Evaluation measures

Report at least:

- Precision and false-positive counts on labeled positive/negative fixture cases, including per-category breakdowns where sample sizes permit.
- Recall/coverage on the explicitly labeled in-scope fixture subset, clearly noting that this is not coverage of all websites or technologies.
- Evidence completeness: proportion of reported results with the expected supporting signal and correct direct/inferred provenance.
- Version correctness: exact supported versions, omitted unsupported versions, and incorrect version claims.
- Stability: repeat runs on identical fixtures produce identical normalized outcomes.
- Latency separated into collection, matching, and end-to-end UI response; report fixture size, run conditions, warm/cold state, and distribution (for example median and tail percentile).

Set numeric pass thresholds only after a baseline is measured and stakeholders approve the trade-offs. Do not report a latency or accuracy promise before measuring it, and do not compare competitors without the same documented harness and ground truth.

## Key acceptance scenarios

- A distinctive local fixture yields the expected technology, evidence, version (only if supported), and confidence.
- An ambiguous or conflicting fixture yields an uncertain result or no result rather than an unsupported confident match.
- Inferred results are traceable to direct evidence and remain visibly marked as inferred.
- A missing or corrupt catalog, invalid update, unavailable network, and restarted service worker do not destroy the last valid catalog or silently fail a scan.
- Unsupported pages and failed injection show a clear, distinct UI state.
- Repeated scans are deterministic and respect collection/catalog work bounds.
- Automated network assertions find no page URL or evidence in scan or catalog-update requests.
- Catalog-update tests cover the pinned key format, detached signature/tamper cases, downgrade rejection, size/time bounds, publisher output, and absence of signing secrets from the deployment job.

## Benchmark governance

Keep baselines and threshold changes reviewed. When a rule changes, add or update a fixture that explains the reason and test both its intended match and plausible false positives. Publish methodology, fixture composition, sample count, and known limitations with any reported result.
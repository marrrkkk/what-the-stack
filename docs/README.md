# Technology profiler documentation

This documentation pack describes the implemented Chrome technology-profiler and the remaining work through release. It prioritizes explainable detections, fewer false positives, fast local analysis, and broad but maintainable coverage. See the [work tracker](WORK_TRACKER.md) for verified phase status and deployment blockers.

## Start here

- [Master prompt](prompts/MASTER_PROMPT.md) — agent-facing invariants, phase-selection rules, and links to the full reference set.
- [Work tracker](WORK_TRACKER.md) — implementation phase statuses, blockers, and completion handoffs.
- [MVP requirements](product/mvp-requirements.md) — product scope, priorities, evidence rules, and non-goals.
- [Implementation phases](#implementation-phases) — six ordered plans from the extension shell to release and maintenance.

## Research

- [Competitive landscape](research/competitive-landscape.md) — dated public-listing comparison, limitations, and fingerprint-format research caveats.
- [Chrome platform constraints](research/chrome-platform-constraints.md) — Manifest V3, service workers, access, permissions, storage, and remote-code constraints.

## Product

- [MVP requirements](product/mvp-requirements.md) — audience, goals, functional requirements, success measures, and exclusions.
- [Results and evidence UX](product/results-and-evidence-ux.md) — result presentation, uncertainty, failure states, and evidence privacy.

## Architecture

- [System design](architecture/system-design.md) — component boundaries and local scan/update flows.
- [Signal collection and fingerprints](architecture/signal-collection-and-fingerprints.md) — bounded observations, rule constraints, evidence, and confidence.
- [Catalog update contract](architecture/catalog-update-contract.md) — data-only retrieval, validation, and last-known-good behavior.

## Privacy, quality, and release

- [Permissions and data handling](privacy/permissions-and-data-handling.md) — permission rationale, data inventory, trust boundaries, and disclosures.
- [Testing and benchmarks](quality/testing-and-benchmarks.md) — labeled fixtures, quality measures, privacy regressions, and performance measurement.
- [Packaging and maintenance](release/packaging-and-maintenance.md) — release readiness, catalog operations, and ongoing maintenance.

## Implementation phases

Execute one phase at a time and in order. Each plan defines its outcome, prerequisites, scope, deliverables, acceptance checks, relevant tests, and handoff.

1. [Foundation and extension shell](prompts/plans/01-foundation-and-extension-shell.md)
2. [Bounded page-signal collection](prompts/plans/02-page-signal-collection.md)
3. [Local matching and evidence](prompts/plans/03-local-matching-and-evidence.md)
4. [Results experience](prompts/plans/04-results-experience.md)
5. [Data-only catalog updates](prompts/plans/05-data-only-catalog-updates.md)
6. [Validation, release, and maintenance](prompts/plans/06-validation-release-and-maintenance.md)

## Governing constraints

- User-triggered scan of the active tab; least-privilege permissions.
- Local signal collection and matching; never upload page-derived evidence.
- Any remote catalog is constrained declarative data, never executable code, and must preserve a validated last-known-good catalog.
- Results distinguish observed from inferred evidence, treat uncertainty conservatively, and do not claim that browser-visible clues prove a server-side stack.
- No bulk crawling, vulnerability assessment, hidden endpoint probing, unmeasured accuracy/performance promises, or unsupported technology claims.
# Phase 2: Bounded page-signal collection

## Outcome

The Phase 1 scan returns a deterministic, bounded, privacy-reviewed snapshot of approved browser-visible signals from the active top-level page. The extension still makes no technology claims in this phase.

## Prerequisites

- Complete [Phase 1: Foundation and extension shell](01-foundation-and-extension-shell.md).
- Read [signal collection and fingerprints](../../architecture/signal-collection-and-fingerprints.md), [system design](../../architecture/system-design.md), [permissions and data handling](../../privacy/permissions-and-data-handling.md), and [testing and benchmarks](../../quality/testing-and-benchmarks.md).

## Scope and non-goals

**In scope:** collector signal types, normalization, hard count/length limits, request/response schema, scan-time collection, and deterministic collector tests.

**Out of scope:** technology fingerprints, matching/confidence, version detection, main-world access, header capture, frame/link crawling, network requests, catalog fetching, and durable page-signal storage.

## Expected future deliverables

- `src/content/collector.ts` — reads approved DOM/resource-reference observations in the isolated world.
- `src/signals/schema.ts` — versioned signal envelope and source-kind types.
- `src/signals/normalize.ts` — bounded normalization and redaction.
- Local HTML/signal fixtures and collector unit/integration tests.

## Ordered work

1. Convert the approved signal allowlist into a typed schema with explicit provenance and documented per-field bounds.
2. Implement only the initial signal families selected by the architecture (for example selected metadata, document markers, and script/stylesheet references); reject or omit everything else.
3. Strip resource query strings/fragments and suppress opaque or user-specific path material; never collect input values, arbitrary page text, full HTML, response bodies, or headers.
4. Enforce item-count, string-length, total-envelope, and execution-time limits before returning the snapshot.
5. Preserve isolated-world execution and the Phase 1 request correlation/error handling; handle navigations and collector timeout safely.
6. Add fixtures for missing signals, malformed DOM values, duplicate resource references, oversized pages, and repeated scans.

## Acceptance checks

- Collection occurs only following a user-initiated active-tab scan and only for the top-level active document.
- The returned payload conforms to a versioned schema and all bounds are enforced before crossing the message boundary.
- Query strings, fragments, form values, unrelated visible text, cookies, and complete page markup do not appear in the signal payload.
- Identical fixture input yields the same normalized signal set.
- The collector sends no network request and does not access the page's main-world JavaScript scope.
- Empty, malformed, or oversized observations fail safely and do not masquerade as confirmed “no technologies.”

## Tests and AI-checkable validation

- Unit-test normalization, redaction, de-duplication, schema rejection, and every explicit size/count boundary.
- Use controlled pages to verify the allowed DOM/resource observations are available and no prohibited data is included.
- Add a privacy assertion that no collector result is persisted or placed in an external request.
- Verify repeated fixture scans produce byte-equivalent normalized snapshots (excluding intentionally variable request metadata).

## Completion handoff

Document final signal kinds, limits, and known blind spots. Hand Phase 3 the stable signal schema and fixture corpus; do not add fingerprints or technology labels in this phase.
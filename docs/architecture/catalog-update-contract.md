# Data-only catalog update contract

## Goal and invariant

Refresh technology fingerprints without shipping new executable logic and without transmitting page evidence. The installed extension owns the matcher and validation code; the catalog is inert data that can select only behavior already implemented by an explicit allowlist of operators.

Chrome's [Manifest V3 guidance](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3) and [remotely hosted code guidance](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code) prohibit remotely hosted executable code. This contract therefore forbids JavaScript, WebAssembly, executable expressions, dynamic imports, and data fields interpreted as code.

## Versioned document fields

The packaged baseline and validator now define the V1 data schema at [`src/catalog/schema.ts`](../../src/catalog/schema.ts). It contains `schemaVersion`, `catalogVersion`, `publishedAt` (`YYYY-MM-DD`), and a bounded `technologies` array; future remote catalogs must validate against this schema unless a deliberate versioned migration changes it. The document contains:

- `schemaVersion`: version of the catalog schema understood by packaged code.
- `catalogVersion`: monotonically identified catalog revision or equivalent immutable revision identifier.
- `publishedAt`: informational publication timestamp in a documented format.
- `technologies`: bounded array of technology records.
- Each technology record: stable ID, display name, category, bounded declarative rules, optional version rules, and optional typed relationship metadata.
- Each rule: known signal kind, allowlisted operator, bounded pattern/value, and a qualitative evidence-strength label with documented semantics.

No field may contain executable code, arbitrary functions, dynamic script URLs, an unbounded query, or a request template that accesses the page. The current schema rejects unknown fields; future compatibility changes must be versioned and tested rather than silently accepting extra behavior.

## Retrieval requirements

- Use one fixed, documented HTTPS catalog endpoint (or a finite, reviewed set of endpoints); do not derive it from a page URL or catalog content.
- Request only what is needed to retrieve the catalog. If Chrome requires host access for the network call, scope it to the catalog origin and explain it; never grant broad page-site access for updates.
- Send no active-tab URL, page signals, evidence, detections, cookies, or technology-specific query parameters.
- Set explicit response-size and timeout bounds in implementation. Reject unexpected content types and malformed responses; never evaluate response text.
- A fetch failure must not block scans or discard a valid cached catalog.

The catalog host necessarily receives an ordinary network request and may see routine connection metadata. The release privacy disclosure must accurately describe this update request and any server-side logs; do not describe the extension as making no network connections if catalog refresh is enabled.

## Validation before activation

Validate the complete candidate before making it active:

1. Enforce transport, content-type, and total-byte limits.
2. Parse as JSON data and validate the schema and supported schema version.
3. Enforce bounds on record counts, IDs, strings, rule counts, pattern lengths, and relationship depth.
4. Reject unsupported signal kinds/operators, duplicate IDs, malformed version rules, invalid relationships, and unexpected executable-like fields.
5. Check catalog revision/downgrade policy and integrity policy selected by implementation.
6. Write the new catalog as a single validated value (or use an equivalent safe commit) only after all checks pass.

Do not let a remote catalog define new matcher behavior, increase permissions, choose arbitrary hosts, or disable privacy constraints.

## Last-known-good behavior

Keep the last fully validated catalog available until a replacement has passed every check. On network, parsing, schema, compatibility, or storage failure, retain it and continue local matching. If no valid catalog exists, use a small packaged baseline or display a clear unavailable state; decide which before implementation. Preserve enough local version metadata to explain which catalog revision produced a result, without recording page-derived signals.

## Security and operations

The catalog publisher must review changes, preserve source/license provenance for fingerprints, and provide a rollback process. HTTPS protects transport but does not by itself establish the trustworthiness of a publisher or prevent a bad authorized update; define signing or equivalent integrity controls if the risk assessment requires them. Never treat a checksum hosted beside the same mutable payload as independent authenticity proof.

## Required tests

- Accept a valid compatible catalog and confirm the active revision changes only after full validation.
- Reject malformed JSON, unknown schema versions, duplicate IDs, unsupported operators, unbounded fields, oversized responses, invalid relationships, and executable-like payloads.
- Simulate timeout, unavailable host, and storage failure; confirm the last-known-good catalog remains usable.
- Confirm matching during a pending refresh still uses a valid local catalog.
- Assert update requests contain no active page URL, page signal, evidence, or detection payload.
- Verify rollback/downgrade behavior matches the documented revision policy.
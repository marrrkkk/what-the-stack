# Data-only catalog update contract

## Goal and invariant

Refresh technology fingerprints without shipping new executable logic and without transmitting page evidence. The installed extension owns the matcher and validation code; the catalog is inert data that can select only behavior already implemented by an explicit allowlist of operators.

Chrome's [Manifest V3 guidance](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3) and [remotely hosted code guidance](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code) prohibit remotely hosted executable code. This contract therefore forbids JavaScript, WebAssembly, executable expressions, dynamic imports, and data fields interpreted as code.

## Versioned document fields

The packaged baseline and validator define the V1 data schema at [`src/catalog/schema.ts`](../../src/catalog/schema.ts). It contains `schemaVersion`, `catalogVersion`, `publishedAt` (`YYYY-MM-DD`), and a bounded `technologies` array; remote catalogs validate against this schema unless a deliberate versioned migration changes it. The document contains:

- `schemaVersion`: version of the catalog schema understood by packaged code.
- `catalogVersion`: monotonically identified catalog revision or equivalent immutable revision identifier.
- `publishedAt`: informational publication timestamp in a documented format.
- `technologies`: bounded array of technology records.
- Each technology record: stable ID, display name, category, bounded declarative rules, optional version rules, and optional typed relationship metadata.
- Each rule: known signal kind, allowlisted operator, bounded pattern/value, and a qualitative evidence-strength label with documented semantics.

No field may contain executable code, arbitrary functions, dynamic script URLs, an unbounded query, or a request template that accesses the page. The current schema rejects unknown fields; future compatibility changes must be versioned and tested rather than silently accepting extra behavior.

## Selected hosting and retrieval policy

- **Project choice:** the signed catalog is published as a static artifact from this public repository's GitHub Pages site using a custom GitHub Actions workflow. GitHub's official [custom workflow guidance](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) describes the build artifact and `pages: write` / `id-token: write` deployment permissions. Configure repository Pages to use GitHub Actions before expecting a live catalog.
- The only endpoints are `https://marrrkkk.github.io/what-the-stack/catalog/catalog.json` and `https://marrrkkk.github.io/what-the-stack/catalog/catalog.sig.json`; do not derive them from a page URL or catalog content. Manifest host access is scoped to `https://marrrkkk.github.io/what-the-stack/*`.
- Fetch both resources with `GET`, `credentials: omit`, `referrerPolicy: no-referrer`, `redirect: error`, and `cache: no-store`; accept only `application/json`, reject redirects, and apply an 8-second total timeout. Bound the catalog to 256 KiB and its detached signature document to 2 KiB.
- Send no active-tab URL, page signals, evidence, detections, cookies, or technology-specific query parameters.
- A persisted last-attempt timestamp limits update attempts to at most one per 24 hours across worker restarts. Install/startup only create or restore the alarm; network work runs only on its alarm and is independent of page scans. Failed refreshes are non-fatal.
- A fetch failure must not block scans or discard a valid cached catalog.

GitHub Pages necessarily receives an ordinary network request and may observe routine connection metadata. The release privacy disclosure must accurately describe this request and applicable server-side logging; do not describe the extension as making no network connections while refresh is enabled.

## Authenticity and revision policy

- The publisher signs the exact UTF-8 bytes of `catalog.json` with ECDSA P-256 / SHA-256. The detached `catalog.sig.json` has exactly `algorithm` (`ECDSA-P256-SHA256`), `catalogVersion`, and a Base64-encoded 64-byte IEEE P1363 signature.
- The extension pins the P-256 public key as Base64 SPKI in [`src/catalog/updates.ts`](../../src/catalog/updates.ts). The corresponding PKCS#8 private key is supplied only as the GitHub Actions `catalog-publisher` environment secret `CATALOG_SIGNING_PRIVATE_KEY`; it must never be committed, logged, or exposed to the deployment job. Rotate it with `node scripts/rotate-catalog-key.mjs --confirm-rotate`, then update the pinned key and release the extension before the replacement key signs a catalog.
- `catalogVersion` is a bounded numeric `major.minor.patch` value. Only a strictly newer revision is activated; equal revisions are ignored and lower revisions are rejected. A signature authenticates the publisher's bytes, not the truth or provenance of fingerprint claims.
- Publisher/key rotation requires a reviewed extension update that pins the replacement public key. HTTPS alone or a checksum served beside the catalog is not treated as publisher authentication.

## Validation before activation

Validate the complete candidate before making it active:

1. Enforce transport, content-type, and total-byte limits.
2. Parse as JSON data and validate the schema and supported schema version.
3. Enforce bounds on record counts, IDs, strings, rule counts, pattern lengths, and relationship depth.
4. Reject unsupported signal kinds/operators, duplicate IDs, malformed version rules, invalid relationships, and unexpected executable-like fields.
5. Verify the detached ECDSA P-256 signature over the exact payload bytes and reject equal/lower revisions.
6. Write the new catalog as a single validated value (or use an equivalent safe commit) only after all checks pass.

Do not let a remote catalog define new matcher behavior, increase permissions, choose arbitrary hosts, or disable privacy constraints.

## Last-known-good behavior

Keep the last fully validated catalog available until a replacement has passed every check and is stored successfully. On network, parsing, schema, signature, compatibility, or storage failure, retain it and continue local matching. The extension verifies cached bytes and signature on read and falls back to the packaged baseline if the cache is malformed or fails verification. Persist only the signed catalog and refresh-attempt timestamp; never persist page-derived signals or results.

## Security and operations

The catalog publisher must review changes, preserve source/license provenance for fingerprints, and provide a rollback process. The workflow validates catalog schema before signing, and the extension independently validates and verifies it before activation. Rollback by publishing an older signed catalog is deliberately rejected; recovery from a bad catalog requires publishing a corrected, higher version. Protect the private signing secret and review workflow changes carefully because authorized signing can publish harmful but schema-valid rules.

## Required tests

- Accept a valid compatible catalog and confirm the active revision changes only after full validation.
- Reject malformed JSON, unknown schema versions, duplicate IDs, unsupported operators, unbounded fields, oversized responses, invalid relationships, and executable-like payloads.
- Simulate timeout, unavailable host, and storage failure; confirm the last-known-good catalog remains usable.
- Confirm matching during a pending refresh still uses a valid local catalog.
- Assert update requests contain no active page URL, page signal, evidence, or detection payload.
- Verify rollback/downgrade behavior matches the documented revision policy.
# Signal collection and fingerprints

## Purpose

Define the boundary between page observations and technology claims. The collector gathers a small snapshot from one user-selected active page; a constrained local fingerprint engine turns those observations into direct or inferred results with provenance. This document specifies design constraints, not a catalog copied from another project.

## Collection contract

The collector runs only after a user-triggered `activeTab` grant, using packaged code in the isolated content-script world. Begin with a documented allowlist of DOM-visible signal families, such as selected metadata, known document markers, and references to loaded script or stylesheet resources. Add signal types only when their evidence value, privacy impact, availability, and test coverage are understood.

For every collected value:

- Define an explicit maximum number of items and maximum value length; enforce limits before returning data.
- Keep only the fields needed by known matcher operators. Do not retain full HTML or response bodies.
- Strip query strings and fragments from resource references, and avoid surfacing user-specific path segments or opaque identifiers as evidence.
- Never collect input values, passwords, form contents, cookies, browsing history, or unrelated visible text.
- Treat page strings as untrusted data and render evidence as text, never as HTML.
- Keep page signals in memory for the scan; do not send them to the catalog host or analytics.

The first version should not request web-request interception merely to collect headers. Header-based fingerprints are out of scope unless a later, separately reviewed design demonstrates they can be obtained with acceptable permission impact. The collector should not inject into the page's main JavaScript world; page-owned globals are not assumed accessible from an isolated content script.

### Phase 2 implementation contract

The initial implementation uses a versioned snapshot with `schemaVersion: 1`, a deterministic sorted `signals` array, and `completeness` set to `complete`, `limited`, or `unavailable`. `limited` means at least one observation was omitted or redacted; `unavailable` is not an empty successful scan. The popup may show a signal count but must not present these observations as technology detections.

| Signal kind | Allowlisted observations | Privacy handling |
| --- | --- | --- |
| `meta` | `meta[name="generator"]` content only. | Normalize whitespace and safe characters; reject markup, URL-like values, and oversized text. |
| `document-marker` | Presence of selected attributes (`data-reactroot`, `data-v-app`, `ng-version`) on a bounded DOM walk, `data-sveltekit-preload-data` on the body, and fixed IDs (`__next`, `__nuxt`, `__gatsby`). | Read no arbitrary attribute values, framework globals, or page text. |
| `script-resource` | `src` references on script elements. | Keep an HTTP(S) hostname and allowlisted static path tokens/safe asset filenames; drop queries/fragments and opaque or user-specific path pieces. |
| `stylesheet-resource` | `href` references on stylesheet links. | Apply the same resource normalization and redaction as script references. |

Current implementation safety ceilings are 128 signals, 48-character keys and path segments, 160-character values, a 12 KiB serialized snapshot, 512 DOM elements, 128 metadata elements with 32-character names, 256 script elements, 256 link elements with 128-character `rel` attributes, 2,048 characters each for a raw resource reference and its base URI, 12 retained path segments, and a 50 ms collection deadline. The worker allows up to 2 seconds for the collector response. These are conservative implementation bounds, not measured performance or quality promises; validate and revise them against the fixture corpus before release. If a ceiling or privacy filter omits a clue, the snapshot is marked `limited`.

The snapshot exists only in memory for the scan. The collector does not read form controls, cookies, headers, full markup, response bodies, visible text, page globals, or arbitrary DOM attributes, and it makes no network requests. Resource clues are incomplete and may be spoofed; they do not prove that a library executes or that a backend uses a particular technology.

Primary documentation consulted for V1 marker locations (checked 2026-11-27; publisher-authored and descriptive, not independent validation of a detector): [WordPress `wp_generator`](https://developer.wordpress.org/reference/functions/wp_generator/), [Next.js `assetPrefix`](https://nextjs.org/docs/app/api-reference/config/next-config-js/assetPrefix), [Nuxt `rootId`](https://nuxt.com/docs/3.x/api/nuxt-config), [Vue mount changes](https://v3-migration.vuejs.org/breaking-changes/mount-changes), [SvelteKit link options](https://svelte.dev/docs/kit/link-options), and [Next.js Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components). These sources document framework output/configuration contexts; they do not establish that a matching marker is unique, current, or proof of backend implementation.

### Phase 3 catalog and matcher contract

The packaged baseline at [`src/catalog/baseline.json`](../../src/catalog/baseline.json) is a small, project-authored set of declarative rules derived from the cited publisher documentation; no third-party fingerprint catalog or rule set was imported. Each record retains its source URL, checked date, and bounded claim. This is provenance documentation, not a legal conclusion about source-document or trademark rights; verify applicable terms before redistribution. Catalog rules use only packaged `exists`, `equals`, `contains`, and `prefix` operators. No catalog field is compiled as a selector, regular expression, expression, or code.

The initial records cover WordPress generator metadata, selected Next.js static asset paths, Nuxt's configured root ID, Vue's app marker, and SvelteKit's parent preload marker. React is inferred only from a matched Next.js rule. These are moderate evidence hints, not uniqueness guarantees. WordPress versions are emitted only when the generator value matches the fixed supported version parser; unsupported or conflicting versions are omitted.

Known V1 false-positive risks include copied or stale framework markers, manually authored generator metadata, and resource paths that resemble framework build output without proving those scripts execute. False negatives can result from custom asset prefixes/root IDs, removed metadata, unsupported bundles, and privacy filters that omit dynamic path components. The synthetic fixture pack verifies implementation behavior only; it is not an accuracy or coverage benchmark.

Matching examines at most 128 signals against at most 256 rules (32,768 rule/signal comparisons), plus at most 64 version rules against those signals. Relationship traversal is limited to four hops and 512 expansions. Each detection retains at most 32 evidence items; the result caps at 64 detections, 256 total evidence items, and 256 KiB serialized. If evidence or inference is truncated, `matchingCompleteness` is `limited`, and per-detection evidence truncation is marked uncertain. These are deterministic safety bounds, not measured latency or accuracy targets.

The result contract distinguishes direct rule evidence from inferred relationships, uses qualitative `strong`/`moderate`/`weak` evidence strength rather than numeric probability, marks weak/shared/conflicting evidence uncertain, and omits unsupported versions. The packaged catalog is validated when the service worker loads; an invalid baseline returns an explicit unavailable result. The matcher itself performs no network or persistent-storage work.

## Signal and evidence model

A signal is a normalized, bounded observation with a source kind, a value or derived token, and enough provenance to explain how it was observed. It is not itself a technology conclusion. The current schema fixes the V1 source kinds and allowed keys in [`src/signals/schema.ts`](../../src/signals/schema.ts); later additions require a privacy review and fixture coverage.

An evidence item should record:

- The signal source kind and a safe, concise indicator of the matched token.
- The fingerprint rule that matched and the relation to the resulting technology.
- Whether the result is directly observed or inferred.
- Any ambiguity or conflict that lowers confidence.

Do not expose full page values simply to make a result look explainable. Evidence descriptions should be useful without disclosing unrelated or sensitive content.

## Declarative fingerprint constraints

Rules are data interpreted by packaged code. Each rule should have a stable technology identifier, display name, category, supported signal kinds, an allowlisted operator, bounded match values, and optional version/relationship metadata. The matcher must reject unknown operators, malformed values, excessive rule counts, and oversized inputs.

- Keep the initial operator set small and deterministic (for example, exact, bounded substring, or prefix matching over normalized tokens). Add regular expressions or complex selectors only after a safe subset, cost bounds, and adversarial tests are specified.
- Do not allow catalog fields to name scripts, modules, functions, URLs to execute, arbitrary code, or unbounded DOM queries.
- Put version matchers behind explicit evidence requirements. No version match means no displayed version.
- Represent `implies`-style relations as inference edges, not direct observations. Define cycle, depth, and deduplication behavior before enabling relationships.
- Treat `requires`/`excludes`-style constraints as declarative rule logic; do not let an inferred result manufacture its own evidence.
- Preserve source attribution and license/provenance metadata for authored rules. Public fingerprint catalogs are references for study, not a default data source; see the [competitive research notes](../research/competitive-landscape.md#fingerprint-format-reference).

## Matching and confidence

Use a documented per-rule evidence-strength policy rather than an unexplained numeric score. Strong, distinctive signals may support a higher confidence band; common filenames, generic DOM markers, and ambiguous references should be lower-confidence or require corroboration. Conflicting signals should reduce certainty or suppress the result.

Confidence bands are product labels, not probabilities, until they are calibrated against labeled fixtures. Keep them separate from direct/inferred status: a result can be inferred and still have a strong relationship basis, but it is never directly observed unless its own signal was collected.

## Performance and robustness

Bound collection count, string lengths, catalog size, rules per technology, relationship depth, and per-scan work. The exact numeric limits are implementation decisions to set from fixture measurements; do not imply performance targets before establishing baselines. Ensure repeated scans of the same fixture produce stable outcomes.

## Non-goals

No bulk crawling, hidden endpoint discovery, vulnerability checks, remote matching, page-evidence upload, arbitrary remote selectors/code, or claims that a visible marker proves a technology is active or server-side.
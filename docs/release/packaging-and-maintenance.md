# Packaging, release, and maintenance

## Release principles

Ship only packaged executable code and validated, data-only catalogs. Request the minimum permissions that implement the user-triggered scan. Describe local analysis, optional catalog traffic, limitations, and data practices accurately. Do not advertise unmeasured accuracy, speed, completeness, or security claims.

Chrome's [Manifest V3 guidance](../research/chrome-platform-constraints.md) governs executable code and service-worker assumptions. Chrome's [Web Store publishing documentation](https://developer.chrome.com/docs/webstore/publish), [privacy fields guidance](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy), and [program policies](https://developer.chrome.com/docs/webstore/program-policies/policies) are authoritative references for preparing a store submission; recheck them at release time.

## Pre-release checklist

- Confirm the built package contains every executable script and no remotely loaded/evaluated code.
- Validate the manifest and verify permissions are limited to the approved set, including any narrowly scoped catalog host permission.
- Run unit, fixture, integration, privacy, restart, and performance tests from [testing and benchmarks](../quality/testing-and-benchmarks.md); record results and known limitations.
- Inspect the package for accidental development files, source maps with secrets, credentials, debug logging, and unneeded data.
- Manually test scan success, no matches, restricted pages, unavailable catalog, invalid catalog, and recovery with the last-known-good catalog.
- Confirm Chrome Web Store listing, screenshots, permission rationale, privacy policy, and data-use declarations reflect actual behavior.
- Version the extension and catalog independently; document compatibility and rollback procedure.

## Catalog maintenance

- Require reviewed changes with rule provenance, license status, supporting fixture(s), and expected direct/inferred semantics.
- Validate every release against catalog schema, size/rule bounds, supported operators, and adversarial inputs.
- Stage updates, monitor validation failures and coverage regressions without collecting page evidence, and retain a rollback path.
- Keep catalog updates data-only and compatible with the currently packaged matcher. A schema/operator change requires an extension release before catalog use.
- Document freshness and stale-catalog behavior; do not imply a refresh guarantees complete or current detections.

## Ongoing maintenance

- Recheck Chrome APIs, permissions guidance, Web Store policies, and supported browser versions before releases.
- Run fixture and privacy regressions for every matcher, collector, permission, or update change.
- Triage false positives and false negatives with reproducible evidence; do not add a fingerprint based on a single unverified observation.
- Communicate behavior changes and any new data flow before shipping. Update privacy disclosures when storage, host permissions, networking, or telemetry changes.
- Maintain a documented vulnerability-reporting and release-response process appropriate to the eventual project; do not represent the profiler itself as a security scanner.

## Release decisions still open

Supported Chrome version, release cadence, catalog host and publisher, catalog signing/integrity mechanism, staged rollout/rollback procedure, privacy-policy owner, and operational incident response are implementation/release decisions. Define them before public distribution; do not treat the values in any example or benchmark as chosen targets.
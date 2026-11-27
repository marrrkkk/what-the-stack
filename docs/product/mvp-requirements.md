# MVP requirements

## Product definition

Build a Chrome extension for web developers to inspect technologies evidenced by the site currently open in their active tab. The extension runs a user-requested scan, performs matching locally, and presents categorized results with concise evidence and uncertainty. A data-only catalog may be refreshed separately; page evidence is never sent to that service.

## User problem and intended outcome

Developers need a quick starting point for understanding a site's visible technology choices without treating a detector's guess as an authoritative inventory. After invoking a scan, the user should be able to see what was detected, what observation supports it, whether it is direct or inferred, and where evidence is weak or conflicting.

## Priorities

1. **Explainable detections:** every reported result links to one or more concise evidence items.
2. **Fewer false positives:** uncertain evidence is labeled or suppressed; do not optimize coverage at the expense of unsupported certainty.
3. **Fast local analysis:** bound collection and matching work and measure it with repeatable fixtures before setting any performance targets.
4. **Broad but maintainable coverage:** expand technology/category coverage through reviewed declarative rules and regression tests, without a promise of completeness.

## Functional requirements

- The user initiates a scan of the active tab; no automatic site-wide or background scanning.
- Collect only a documented, bounded set of browser-visible signals necessary for the packaged matcher.
- Run page-signal matching locally. Do not transmit the page URL, page content, collected signals, evidence, or detections.
- Group detections by useful technology categories and show confidence/uncertainty and supporting evidence.
- Label inferred relationships separately from direct observations. Do not derive a displayed version unless the evidence supports that version.
- Use a constrained, versioned data-only catalog if remote catalog refresh is shipped; validate before adoption and retain the last known-good catalog on invalid data or network failure.
- Provide a clear explanation when a scan cannot run, including restricted browser pages and injection errors.

## Non-goals and prohibited scope

- No bulk crawling, automatic monitoring, browsing-history inventory, or scheduled page scans.
- No uploading page-derived evidence or remote page analysis.
- No vulnerability assessment, exploit testing, hidden endpoint probing, or requests intended to discover non-public resources.
- No assertion that browser-visible evidence proves backend implementation, deployment topology, or complete technology inventory.
- No unmeasured claims of being the fastest, most accurate, complete, or bug-free profiler.

## Evidence and uncertainty rules

- Say **observed** only for a signal the extension directly collected from the active page or browser-visible response context.
- Say **inferred** when a rule or relationship derives one technology from another; visibly distinguish it from directly observed results.
- Treat a signal as evidence for a rule, not as proof of the complete implementation. Common names, shared libraries, copied assets, and stale references can be ambiguous.
- Omit weak matches or mark them uncertain. Resolve conflicts conservatively rather than elevating a result because it is popular or expected.
- Show a version only when a matching version pattern supports it; otherwise omit it.

## Success measures (to be defined and validated later)

Use labeled, deterministic fixtures to measure false-positive behavior, coverage on the fixture set, evidence completeness, and local scan latency. Define acceptance thresholds only after establishing a baseline and documenting the fixture composition. These metrics describe the test set and must not be presented as universal real-world accuracy.

## Assumptions and future decisions

- **Assumption:** the first usable version is Chrome-only and the audience is web developers.
- **Selected for Phase 5:** the public project repository's GitHub Pages site is the fixed catalog origin; updates use a pinned ECDSA P-256 public key and a private key held only in the GitHub Actions `catalog-publisher` environment secret. End-to-end publication still needs a successful Pages deployment and Chrome check.
- **Decision for release:** fingerprint review/license provenance, result-retention policy, minimum Chrome version, and operational incident/rollback ownership.
- **Future verification:** privacy disclosures, Chrome Web Store requirements, and measured fixture/latency thresholds before release.
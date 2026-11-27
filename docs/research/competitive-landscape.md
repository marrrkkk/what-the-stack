# Competitive landscape: current-site technology profilers

**Research checked:** 2026-11-27. Product listings are changeable; this is a dated snapshot of publisher-provided descriptions, not an independent feature or accuracy audit.

## Comparison

| Product | What its public Chrome listing says | Evidence limits |
| --- | --- | --- |
| [Wappalyzer – Technology profiler](https://chromewebstore.google.com/detail/wappalyzer-technology-pro/gppongmhjkpfnbhagpmjfkannfbllamg) | Identifies technologies used by a website, including CMSs, frameworks, ecommerce platforms, JavaScript libraries, and categories such as analytics, marketing, payments, CRM, and CDN. The listing says it covers more than a thousand technologies and describes CSV export and light/dark themes. | The breadth and feature descriptions are publisher claims, not independently measured recall, precision, coverage of current versions, or scan latency. A listing cannot establish which underlying signals produce each result. |
| [WhatRuns](https://chromewebstore.google.com/detail/whatruns/cmkdbmfndkfgebldhnkbfhlneefdaaip) | Describes one-click detection across frameworks, web technologies, CMSs and plugins, themes, fonts, developer tools, and ad networks; it also describes following sites for technology-change notifications. | The listing's comparative claims about lower browser weight, better accuracy, and recognition of newer technologies are unverified publisher claims. They are not a benchmark and should not be repeated as established facts. |
| [BuiltWith Technology Profiler](https://chromewebstore.google.com/detail/builtwith-technology-prof/dapjbgnjinbpoindlpdmhochffioedbn) | Describes one-click profiling of the site being visited and returning technologies it can find. The listing snapshot returned during research showed version 3.6 and an update date of May 11, 2022. | Listing metadata can become stale and does not establish current service behavior or the completeness of results. The short product description does not quantify coverage or specify which observations support individual results. |

The statements above are descriptions from each linked Chrome Web Store listing as checked on the date at the top of this document. Wappalyzer's numeric coverage claim and any product comparison are attributed to its publisher; no product was installed or tested for this research.

## Fingerprint-format reference

The public [Wappalyzer-compatible WebAppAnalyzer repository](https://github.com/enthec/webappanalyzer) describes declarative technology fingerprints with signal families including headers, cookies, DOM, JavaScript properties, metadata, script/resource references, and HTML patterns. It documents relationships such as `implies`, `requires`, and `excludes`, plus pattern metadata for confidence and version extraction. See the [repository](https://github.com/enthec/webappanalyzer) and its [contribution guidance](https://github.com/enthec/webappanalyzer/blob/main/CONTRIBUTING.md), checked 2026-11-27. The contributor guidance identifies the project as GPLv3-licensed; that is a warning to perform license review, not a conclusion that any catalog reuse is permitted.

Treat the format as a design reference only: do not copy its catalog or assume every signal or rule is observable or appropriate for this extension. Some documented signal families (for example cookies, headers, DNS, or probes) would require a different collection boundary or conflict with this MVP's least-privilege/non-probing constraints. Pin and inspect a specific revision, its schema, provenance, and license before considering any implementation input. This document does not promise schema compatibility or assert that every current catalog entry uses every signal type.

## Product implications (recommendations)

- Broad coverage is an established competitive baseline, not a differentiator by itself. Grow coverage through reviewed, maintainable rules rather than promising to recognize everything.
- Make each result inspectable: show concise supporting evidence, distinguish observed from inferred results, and avoid presenting an inference as proof.
- Prefer precision-oriented rules: omit weak matches or label them uncertain, and show a version only when a rule supports it.
- Keep the scan local and user-triggered. Improve speed by bounding collected inputs and measuring local scan work; do not claim a performance advantage until benchmarked.
- Evaluate competing products only with a documented, repeatable fixture set and a dated methodology. Do not compare against live sites as ground truth.

## Research limitations and follow-up

- Chrome Web Store text is publisher-authored and can change. Recheck listings before release and record the date and exact claim being used.
- This is a product-description comparison, not hands-on testing, a feature-completeness audit, or a market-size estimate.
- Before implementation adopts a public fingerprint format, inspect the chosen repository revision, terms, provenance, and license; derive original rules where reuse rights or evidence are unclear.
- Browser-visible indicators support cautious observations about delivered or rendered content. They do not prove which software runs on a server or establish the complete stack.
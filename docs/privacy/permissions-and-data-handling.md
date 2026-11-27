# Permissions and data handling

## Privacy commitment

The extension scans one active tab only after the user initiates it. Page evidence and matching stay on the device. The extension does not upload the site URL, page content, collected signals, evidence, or detections. Its optional signed catalog refresh contacts the project's GitHub Pages site no more than once per 24 hours and transmits no page-derived information; GitHub may observe ordinary connection metadata. Live publication remains unverified until Pages is enabled and a deployment succeeds.

## Permission design

| Capability | Intended permission | Use | Boundary |
| --- | --- | --- | --- |
| User-triggered page scan | `activeTab` | Temporary access to the active tab after an explicit extension action. | No standing access to all sites; restricted browser pages remain unsupported. |
| Packaged script injection | `scripting` | Execute the packaged collector for the scan the user requested. | No main-world injection or automatic scripts across page visits. |
| Signed catalog and refresh cadence | `storage` | Persist the signed catalog and last-attempt time so it can be verified and throttled across service-worker restarts. | Do not store raw page evidence or page history. |
| Periodic catalog refresh | `alarms` | Schedule independent update checks; a stored 24-hour cooldown caps attempts across install/startup/alarm triggers. | Never use alarms for page scans or monitoring. |
| Catalog refresh network | `https://marrrkkk.github.io/what-the-stack/*` host permission | Fetch only the fixed catalog and signature JSON documents. | Never use catalog permission as page access; never request broad host patterns. |

Re-evaluate every permission before release and remove anything not used. Do not request `history`, `cookies`, broad host access, or `webRequest` for the MVP. These are product decisions aligned with Chrome's [permission guidance](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions), not a claim that Chrome mandates this exact manifest.

## Data inventory

| Data | Purpose | Location/retention | Sent off-device? |
| --- | --- | --- | --- |
| Bounded page signals | Match technologies for the requested scan. | In memory for the active scan; discard afterward. | No. |
| Evidence and results | Explain the current scan. | Popup/runtime memory; no history by default. | No. |
| Signed catalog and refresh timestamp | Run local matching and throttle update requests. | `chrome.storage.local`; only a verified newer catalog can replace the prior one. | Catalog requests go to GitHub Pages; no page-derived data is included. |
| User preferences | User-selected display behavior, if added. | Minimal extension storage. | No. |
| Catalog request network metadata | Deliver an optional catalog update. | GitHub Pages may observe ordinary request/connection metadata according to its operations. | Yes, to GitHub as part of the request; never page-derived evidence. |

If product behavior or retention changes, revise this inventory, user disclosures, and the Chrome Web Store privacy fields before release.

## Data-handling rules

- Do not collect form values, credentials, cookies, unrelated text, browsing history, or full page/response bodies.
- Keep resource indicators bounded and strip query strings and fragments; do not display opaque identifiers or user-specific path values.
- Do not include page URLs in logs, crash reports, catalog requests, or diagnostics. Avoid logging raw signals or evidence.
- Render page-derived values as text, not HTML. Treat both page input and remote catalog data as untrusted.
- Do not add analytics, telemetry, sync, or cloud enrichment without a new product and privacy review.
- On catalog failure, keep the last-known-good local catalog; do not send page evidence to troubleshoot the failure.

## Threat and trust boundaries

The active page is untrusted. It may contain deceptive markers or malicious strings; the collector treats it as data and bounds all inputs. The catalog is untrusted until the schema and pinned-key signature are verified and cannot supply executable logic. The extension service worker is ephemeral, so its transient page data should not be treated as durable storage. GitHub Pages receives update traffic and should be named in disclosures, including the possibility of ordinary request metadata/logging.

## User and store disclosures

Explain before or alongside scan controls that the extension inspects the active page on request and performs detection locally. Disclose that the signed catalog refresh contacts GitHub Pages at most daily and includes no page URL or evidence, while normal connection metadata may be visible to GitHub. Align the Chrome Web Store privacy declaration, listing, permission descriptions, and privacy policy with actual behavior; official references include [Chrome Web Store privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) and [program policies](https://developer.chrome.com/docs/webstore/program-policies/policies).

## Verification

Privacy checks should inspect manifests and network behavior, assert that scan messages and update requests contain no page evidence, and review logs/storage for inadvertent URL or signal retention. Re-run these checks whenever permissions, telemetry, catalog hosting, persistence, or result sharing changes.
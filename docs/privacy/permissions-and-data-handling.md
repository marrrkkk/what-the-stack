# Permissions and data handling

## Privacy commitment

The MVP scans one active tab only after the user initiates it. Page evidence and matching stay on the device. The extension does not upload the site URL, page content, collected signals, evidence, or detections. If catalog refresh is implemented, its request retrieves data independently of the page and transmits no page-derived information.

## Permission design

| Capability | Intended permission | Use | Boundary |
| --- | --- | --- | --- |
| User-triggered page scan | `activeTab` | Temporary access to the active tab after an explicit extension action. | No standing access to all sites; restricted browser pages remain unsupported. |
| Packaged script injection | `scripting` | Execute the packaged collector for the scan the user requested. | No main-world injection or automatic scripts across page visits. |
| Local catalog/settings persistence | `storage` | Persist the validated catalog and minimal preferences. | Do not store raw page evidence or page history by default. |
| Optional catalog refresh | Host permission scoped to the fixed catalog origin, only if required by the chosen fetch implementation. | Fetch versioned catalog data. | Never use catalog permission as page access; never request broad host patterns. |

Re-evaluate every permission before release and remove anything not used. Do not request `history`, `cookies`, broad host access, or `webRequest` for the MVP. These are product decisions aligned with Chrome's [permission guidance](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions), not a claim that Chrome mandates this exact manifest.

## Data inventory

| Data | Purpose | Location/retention | Sent off-device? |
| --- | --- | --- | --- |
| Bounded page signals | Match technologies for the requested scan. | In memory for the active scan; discard afterward. | No. |
| Evidence and results | Explain the current scan. | Popup/runtime memory; no history by default. | No. |
| Catalog and revision metadata | Run local matching and retain a working catalog. | Extension storage; replaced only by a validated update. | Catalog revision may be requested; page data is not included. |
| User preferences | User-selected display behavior, if added. | Minimal extension storage. | No. |
| Catalog request network metadata | Deliver an optional catalog update. | Ordinary network infrastructure may observe request/connection metadata according to its operations. | Yes, to the catalog host as part of the network request; never page-derived evidence. |

If product behavior or retention changes, revise this inventory, user disclosures, and the Chrome Web Store privacy fields before release.

## Data-handling rules

- Do not collect form values, credentials, cookies, unrelated text, browsing history, or full page/response bodies.
- Keep resource indicators bounded and strip query strings and fragments; do not display opaque identifiers or user-specific path values.
- Do not include page URLs in logs, crash reports, catalog requests, or diagnostics. Avoid logging raw signals or evidence.
- Render page-derived values as text, not HTML. Treat both page input and remote catalog data as untrusted.
- Do not add analytics, telemetry, sync, or cloud enrichment without a new product and privacy review.
- On catalog failure, keep the last-known-good local catalog; do not send page evidence to troubleshoot the failure.

## Threat and trust boundaries

The active page is untrusted. It may contain deceptive markers or malicious strings; the collector treats it as data and bounds all inputs. The catalog is also untrusted until validated and cannot supply executable logic. The extension service worker is ephemeral, so its transient page data should not be treated as durable storage. The optional catalog host is a third party that receives update traffic and must be accurately named in disclosures if it handles user data or request logs.

## User and store disclosures

Explain before or alongside scan controls that the extension inspects the active page on request and performs detection locally. If remote catalog updates are enabled, explain what contacts the catalog host, what information is and is not included, and any relevant retention or logging practices. Align the Chrome Web Store privacy declaration, listing, permission descriptions, and privacy policy with actual behavior; official references include [Chrome Web Store privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) and [program policies](https://developer.chrome.com/docs/webstore/program-policies/policies).

## Verification

Privacy checks should inspect manifests and network behavior, assert that scan messages and update requests contain no page evidence, and review logs/storage for inadvertent URL or signal retention. Re-run these checks whenever permissions, telemetry, catalog hosting, persistence, or result sharing changes.
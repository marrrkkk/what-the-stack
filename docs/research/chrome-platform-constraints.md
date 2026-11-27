# Chrome platform constraints for the planned extension

**Sources checked:** 2026-11-27. Chrome extension behavior and policy can change; confirm the linked official documentation again before implementation and release.

This document separates **platform facts** in the linked Chrome documentation from **product recommendations** for this profiler.

## Manifest V3 and executable code

**Platform fact.** Manifest V3 replaces persistent extension background pages with event-driven extension service workers and does not allow remotely hosted executable code. Chrome's guidance requires executable extension logic to be included in the reviewed extension package. See [Manifest V3 overview](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3), [service worker basics](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/basics), and [remotely hosted code guidance](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code).

**Product decision.** Package the matcher and all executable code with the extension. A catalog update may contain validated declarative data only; it must not deliver JavaScript, WebAssembly, or other executable behavior. Limit catalog rules to a fixed, documented schema interpreted by packaged code.

**Implementation consequence.** Treat a service worker as restartable and event-driven. Register event listeners synchronously at startup and persist any state that must survive worker shutdown using extension storage; do not depend on globals as durable state. The worker has no page DOM, so page inspection belongs in a content-script execution context.

## User-triggered page access and injection

**Platform fact.** Chrome's [`activeTab` permission](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) grants temporary access to the active tab after a user gesture such as invoking the extension action. Access is revoked when the user navigates away or closes the tab; restricted pages such as `chrome://` pages are not accessible. Chrome's [`scripting` API](https://developer.chrome.com/docs/extensions/reference/api/scripting) requires the `scripting` permission and access to the target page through host permission or `activeTab`.

**Product decision.** Begin collection only after the user explicitly asks to scan the current tab. Prefer `activeTab` plus `scripting` for this flow rather than standing access to all sites. Do not request the `tabs` permission or broad host permissions unless a separately reviewed feature proves they are necessary.

**Implementation consequence.** Handle injection failure and unsupported pages as an ordinary user-visible outcome. Request no automatic scanning of tabs, background monitoring, or access to unrelated pages.

## Permission minimization

**Platform fact.** Chrome's [permission guidance](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions) explains permission declarations and user warnings; permissions should match the capabilities the extension actually needs.

**Product decision.** Keep page access user-triggered and scope any network permission to the catalog host only if a data-update feature is implemented. Explain every permission in user-facing documentation. Avoid permissions for history, cookies, broad site access, and web-request interception because the MVP does not require them.

## Storage and network boundaries

**Platform fact.** The [Chrome Storage API](https://developer.chrome.com/docs/extensions/reference/api/storage) provides asynchronous storage for extension contexts, including extension service workers. Storage areas differ in persistence and exposure; use the API documentation to choose and configure the appropriate area for each data type.

**Product decision.** Store only the validated current catalog and any minimal user settings/results the product needs. Keep page signals and page-derived evidence in memory for the scan; do not upload them. A catalog request must be independent of the scanned page and must not include its URL, DOM, resources, or detections.

## Sources and verification caveats

- [Manifest V3 overview](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
- [Extension service worker basics](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/basics)
- [The `activeTab` permission](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)
- [`chrome.scripting` API](https://developer.chrome.com/docs/extensions/reference/api/scripting)
- [Declare permissions](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions)
- [Chrome Storage API](https://developer.chrome.com/docs/extensions/reference/api/storage)
- [Remotely hosted code guidance](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code)

The recommendations here are product choices, not requirements imposed by Chrome. Validate exact permission behavior, quotas, storage exposure, and Chrome Web Store policy at implementation time; this reference intentionally avoids fixed quota or timing promises.
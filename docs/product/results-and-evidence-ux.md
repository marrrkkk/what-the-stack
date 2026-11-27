# Results and evidence experience

## UX outcome

Help a developer interpret a local technology profile without implying certainty the available browser evidence cannot support. Users should be able to distinguish what was directly observed from what was inferred and understand why each result appears.

## Result presentation

Each result should include:

- Technology name and category.
- Evidence status: **observed** (a direct rule matched a collected signal), **inferred** (a catalog relationship led to the result), or **uncertain**.
- A qualitative **evidence strength** label (`strong`, `moderate`, or `weak`) from the authored rule, plus a **supported** or **uncertain** outcome from deterministic evidence/relationship checks. Do not call this calibrated confidence or expose a numeric probability; calibration requires future labeled-fixture evaluation.
- Optional version only when a version-specific rule matched.
- One or more short evidence descriptions identifying the signal source (for example, a script/resource reference or a document marker) without dumping full page content.
- For inferred results, the relationship path or originating direct result, clearly marked as inference.

The product may group and sort results for legibility, but ordering must not imply a more precise ranking than the evidence-strength model supports. Avoid presenting a single unqualified “stack detected” label.

## Uncertainty and conflict behavior

- A weak or shared signal should result in an uncertain label or no result, not a confident identification.
- Conflicting signals should be disclosed or resolved with a conservative rule; do not silently select whichever technology has more catalog entries.
- A detected library or asset does not prove that it is actively used, controls the page, or is present server-side.
- Inferred results must never be visually indistinguishable from directly observed matches.
- A missing result means only that the available rules did not match the collected signals; it does not prove the technology is absent.
- Show the signal source and indicator with each result; deduplicate repeated rule explanations for the same observed signal when this improves readability.

## Interaction states

- **Before scan:** explain that inspection is user-triggered and local; disclose the independent signed-catalog request and its cadence without implying page data is included.
- **Scanning:** communicate progress without blocking the browser or implying a fixed completion time.
- **Results:** group matches by category and make evidence/uncertainty available alongside each item.
- **No matches:** state that no supported signals matched; avoid claims that the site uses no technologies.
- **Unsupported/restricted page or injection failure:** explain that the current tab could not be inspected and provide a safe next action (for example, try a normal web page).
- **Catalog unavailable:** continue using the last valid catalog and disclose staleness only if the product can establish it reliably. Current update failures remain non-blocking and do not expose raw network errors in the popup.

## Privacy and evidence display

Keep evidence concise and local. Do not display or persist large raw HTML, full response bodies, credentials, form values, or unrelated page text. Avoid storing evidence beyond the scan unless a later, explicit product requirement establishes a user benefit, retention rule, and privacy review. Catalog refresh must not contain page-specific identifiers or evidence.

## Recommendations versus facts

These are product recommendations, not Chrome platform requirements. The design is based on the MVP's explainability and conservative-evidence priorities. Validate terminology, accessibility, and whether confidence bands improve comprehension with developer feedback before release.
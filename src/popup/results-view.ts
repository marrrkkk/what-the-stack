import type { Detection, MatchEvidence, MatchResult, UncertaintyReason } from "../results/schema";

const categoryOrder = ["cms", "framework", "library", "analytics", "ecommerce", "cdn"] as const;
const categoryNames: Record<(typeof categoryOrder)[number], string> = {
  cms: "Content management",
  framework: "Frameworks",
  library: "Libraries",
  analytics: "Analytics",
  ecommerce: "E-commerce",
  cdn: "Content delivery"
};

const evidenceNames: Record<MatchEvidence["signalKind"], string> = {
  meta: "Metadata",
  "document-marker": "Document marker",
  "script-resource": "Script resource",
  "stylesheet-resource": "Stylesheet"
};

const uncertaintyText: Record<UncertaintyReason, string> = {
  "weak-evidence": "The supporting signal is weak or generic.",
  "ambiguous-signal": "This signal also matches other technologies.",
  "conflicting-evidence": "This result conflicts with another catalog match.",
  "required-technology-not-observed": "A required related technology was not observed.",
  "conflicting-versions": "Conflicting version clues were found, so no version is shown.",
  "evidence-truncated": "Some supporting evidence was omitted by a safety limit."
};

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function evidenceIdentity(evidence: MatchEvidence): string {
  return `${evidence.observation}\0${evidence.signalKind}\0${evidence.signalKey}\0${evidence.indicator}\0${evidence.viaTechnologyIds?.join("/") ?? ""}`;
}

function uniqueEvidence(evidence: MatchEvidence[]): MatchEvidence[] {
  const found = new Set<string>();
  return evidence.filter((entry) => {
    const key = evidenceIdentity(entry);
    if (found.has(key)) return false;
    found.add(key);
    return true;
  });
}

function categoryName(category: Detection["category"]): string {
  return categoryNames[category];
}

function evidenceStrengthName(strength: Detection["evidenceStrength"]): string {
  switch (strength) {
    case "strong":
      return "Strong signal";
    case "moderate":
      return "Moderate signal";
    case "weak":
      return "Weak signal";
  }
}

function relationNames(detection: Detection, namesById: Map<string, string>): string {
  const path = detection.evidence.find((evidence) => evidence.viaTechnologyIds?.length)?.viaTechnologyIds;
  if (!path) return "";
  return path.map((id) => namesById.get(id) ?? id).join(" → ");
}

function renderEvidence(detection: Detection, namesById: Map<string, string>): HTMLElement {
  const groupedEvidence = uniqueEvidence(detection.evidence);
  const details = node("details", "evidence-disclosure");
  const summary = node("summary", "evidence-disclosure__summary", `Evidence · ${groupedEvidence.length}`);
  details.append(summary);

  const list = node("ul", "evidence-list");
  for (const evidence of groupedEvidence) {
    const item = node("li", "evidence-item");
    const source = node("span", "evidence-item__source", `${evidenceNames[evidence.signalKind]} · ${evidence.signalKey}`);
    const indicator = node("code", "evidence-item__indicator", evidence.indicator);
    item.append(source, indicator);

    if (evidence.observation === "inferred" && evidence.viaTechnologyIds?.length) {
      const path = evidence.viaTechnologyIds.map((id) => namesById.get(id) ?? id).join(" → ");
      item.append(node("span", "evidence-item__path", `Inferred via ${path}`));
    }
    list.append(item);
  }
  details.append(list);
  return details;
}

function renderDetection(detection: Detection, namesById: Map<string, string>): HTMLElement {
  const item = node("li", `detection detection--${detection.kind}`);
  const article = node("article", "detection__content");
  const heading = node("div", "detection__heading");
  const title = node("h4", "detection__name", detection.displayName);
  if (detection.version) title.append(node("span", "detection__version", ` ${detection.version}`));
  heading.append(title);

  const evidenceStatus = detection.certainty === "uncertain"
    ? "Uncertain"
    : "Supported";
  heading.append(node("span", `detection__status detection__status--${detection.certainty}`, evidenceStatus));
  article.append(heading);

  const metadata = node("div", "detection__metadata");
  metadata.append(node("span", `match-type match-type--${detection.kind}`, detection.kind === "inferred" ? "Inferred" : "Observed"));
  metadata.append(node("span", "evidence-strength", evidenceStrengthName(detection.evidenceStrength)));
  if (detection.kind === "inferred") {
    const path = relationNames(detection, namesById);
    if (path) metadata.append(node("span", "detection__relation", `From ${path}`));
  }
  article.append(metadata);

  if (detection.uncertaintyReasons.length > 0) {
    const uncertainty = node("ul", "uncertainty-list");
    for (const reason of detection.uncertaintyReasons) {
      uncertainty.append(node("li", "uncertainty-list__item", uncertaintyText[reason]));
    }
    if (detection.conflictsWith.length > 0) {
      const conflicts = detection.conflictsWith.map((id) => namesById.get(id) ?? id).join(", ");
      uncertainty.append(node("li", "uncertainty-list__item", `Conflicts with ${conflicts}.`));
    }
    article.append(uncertainty);
  }

  article.append(renderEvidence(detection, namesById));
  item.append(article);
  return item;
}

function renderUnavailable(result: Extract<MatchResult, { status: "unavailable" }>, root: HTMLElement): void {
  const messages = {
    "catalog-unavailable": "The packaged technology catalog could not be validated. Try again after reloading the extension.",
    "snapshot-unavailable": "The page could not provide a safe signal snapshot. Reload the page and try again.",
    "invalid-snapshot": "The page signal snapshot did not pass validation. Reload the page and try again."
  } satisfies Record<Extract<MatchResult, { status: "unavailable" }> ["reason"], string>;
  const state = node("section", "results-empty results-empty--error");
  state.setAttribute("role", "status");
  state.append(node("h3", "results-empty__title", "Local results unavailable"));
  state.append(node("p", "results-empty__copy", messages[result.reason]));
  root.append(state);
}

export function renderMatchResult(result: MatchResult, root: HTMLElement): void {
  root.replaceChildren();
  root.dataset.state = result.status;

  if (result.status === "unavailable") {
    renderUnavailable(result, root);
    return;
  }

  const directCount = result.detections.filter((detection) => detection.kind === "direct").length;
  const inferredCount = result.detections.length - directCount;
  const summary = result.detections.length === 0
    ? "No supported technologies matched the local rules."
    : `${result.detections.length} matches · ${directCount} observed · ${inferredCount} inferred`;
  const summaryRegion = node("p", "results-summary", summary);
  summaryRegion.setAttribute("role", "status");
  summaryRegion.setAttribute("aria-live", "polite");
  summaryRegion.setAttribute("aria-atomic", "true");
  root.append(summaryRegion);

  if (result.snapshotCompleteness === "limited" || result.matchingCompleteness === "limited") {
    const limitations = node("aside", "results-limitation");
    limitations.setAttribute("role", "note");
    if (result.snapshotCompleteness === "limited") {
      limitations.append(node("p", "results-limitation__item", "Partial page snapshot: some observations were redacted or skipped."));
    }
    if (result.matchingCompleteness === "limited") {
      limitations.append(node("p", "results-limitation__item", "Partial matching: some evidence or inferences were omitted by safety limits."));
    }
    root.append(limitations);
  }

  if (result.detections.length === 0) {
    const empty = node("section", "results-empty");
    empty.append(node("h3", "results-empty__title", "No catalog matches"));
    empty.append(node("p", "results-empty__copy", "This means the available rules did not match the collected clues; it does not mean the site uses no technologies."));
    root.append(empty);
    return;
  }

  const namesById = new Map(result.detections.map((detection) => [detection.technologyId, detection.displayName]));
  const groups = new Map<string, Detection[]>();
  for (const detection of result.detections) {
    groups.set(detection.category, [...(groups.get(detection.category) ?? []), detection]);
  }

  for (const category of categoryOrder) {
    const detections = groups.get(category);
    if (!detections?.length) continue;
    const section = node("section", "category-group");
    const heading = node("h3", "category-group__title", categoryName(category));
    heading.id = `category-${category}`;
    section.setAttribute("aria-labelledby", `category-${category}`);
    section.append(heading);
    const list = node("ul", "detection-list");
    detections
      .sort((left, right) => left.displayName.localeCompare(right.displayName))
      .forEach((detection) => list.append(renderDetection(detection, namesById)));
    section.append(list);
    root.append(section);
  }
}
import {
  CATALOG_LIMITS,
  validateCatalog,
  type Catalog,
  type CatalogValidation,
  type CatalogTechnology,
  type EvidenceStrength,
  type FingerprintRule
} from "../catalog/schema";
import {
  isSignalSnapshot,
  type PageSignal,
  type SignalSnapshot,
  type SnapshotCompleteness
} from "../signals/schema";
import {
  RESULT_LIMITS,
  unavailableMatchResult,
  type Detection,
  type MatchEvidence,
  type MatchResult,
  type UncertaintyReason
} from "../results/schema";

const strengthRank: Record<EvidenceStrength, number> = { weak: 1, moderate: 2, strong: 3 };
export const MATCHER_LIMITS = { maxRelationshipExpansions: 512 } as const;

function identity(signal: PageSignal): string {
  return `${signal.kind}\0${signal.key}\0${signal.value}`;
}

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareEvidence(left: MatchEvidence, right: MatchEvidence): number {
  return compareStrings(
    `${left.ruleId}\0${left.signalKind}\0${left.signalKey}\0${left.indicator}\0${left.viaTechnologyIds?.join("/") ?? ""}`,
    `${right.ruleId}\0${right.signalKind}\0${right.signalKey}\0${right.indicator}\0${right.viaTechnologyIds?.join("/") ?? ""}`
  );
}

function strongestStrength(strengths: EvidenceStrength[]): EvidenceStrength {
  return strengths.reduce((strongest, strength) =>
    strengthRank[strength] > strengthRank[strongest] ? strength : strongest, "weak");
}

function matchesRule(rule: FingerprintRule, signal: PageSignal): boolean {
  if (rule.signalKind !== signal.kind || rule.signalKey !== signal.key) return false;
  if (rule.operator === "exists") return true;

  const observed = signal.value.toLowerCase();
  const expected = rule.pattern!.toLowerCase();
  switch (rule.operator) {
    case "equals":
      return observed === expected;
    case "contains":
      return observed.includes(expected);
    case "prefix":
      return observed.startsWith(expected);
  }
}

function extractVersion(remainder: string): string | undefined {
  const match = /^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})(?:\.(0|[1-9]\d{0,2}))?(?:-([0-9A-Za-z.-]+))?(?=$|[^0-9.])/.exec(remainder.trim());
  if (!match) return undefined;
  const core = match[3] === undefined ? `${match[1]}.${match[2]}` : `${match[1]}.${match[2]}.${match[3]}`;
  return match[4] ? `${core}-${match[4]}` : core;
}

function directEvidence(rule: FingerprintRule, signal: PageSignal): MatchEvidence {
  return {
    ruleId: rule.id,
    signalKind: signal.kind,
    signalKey: signal.key,
    indicator: signal.value,
    observation: "direct",
    strength: rule.strength
  };
}

function addUncertainty(detection: Detection, reason: UncertaintyReason): void {
  if (!detection.uncertaintyReasons.includes(reason)) {
    detection.uncertaintyReasons.push(reason);
    detection.uncertaintyReasons.sort(compareStrings);
  }
  detection.certainty = "uncertain";
}

function mergeEvidence(target: Detection, incoming: MatchEvidence[]): boolean {
  const keys = new Set(target.evidence.map((entry) => JSON.stringify(entry)));
  let truncated = false;
  for (const entry of incoming) {
    const key = JSON.stringify(entry);
    if (keys.has(key)) continue;
    if (target.evidence.length < RESULT_LIMITS.maxEvidencePerDetection) {
      target.evidence.push(entry);
      keys.add(key);
    } else {
      truncated = true;
    }
  }
  target.evidence.sort(compareEvidence);
  return truncated;
}

function inferFromTechnology(
  source: CatalogTechnology,
  sourceDetection: Detection,
  path: string[],
  catalog: Catalog,
  detections: Map<string, Detection>,
  relationshipBudget: { expansions: number; limited: boolean }
): void {
  if (path.length > RESULT_LIMITS.maxRelationshipPath) return;

  for (const relationship of source.relationships) {
    if (relationship.kind !== "implies" || path.includes(relationship.targetId)) continue;
    if (relationshipBudget.expansions >= MATCHER_LIMITS.maxRelationshipExpansions) {
      relationshipBudget.limited = true;
      return;
    }
    relationshipBudget.expansions += 1;
    const targetTechnology = catalog.technologies.find((technology) => technology.id === relationship.targetId);
    if (!targetTechnology) continue;

    const viaTechnologyIds = [...path];
    const inferredEvidence = sourceDetection.evidence.map((evidence): MatchEvidence => ({
        ruleId: evidence.ruleId,
        signalKind: evidence.signalKind,
        signalKey: evidence.signalKey,
        indicator: evidence.indicator,
        observation: "inferred",
        strength: evidence.strength === "strong" ? "moderate" : evidence.strength,
        viaTechnologyIds
      }));
    if (inferredEvidence.length === 0) continue;

    let target = detections.get(targetTechnology.id);
    if (!target) {
      target = {
        technologyId: targetTechnology.id,
        displayName: targetTechnology.displayName,
        category: targetTechnology.category,
        kind: "inferred",
        evidenceStrength: strongestStrength(inferredEvidence.map((evidence) => evidence.strength)),
        certainty: sourceDetection.certainty,
        uncertaintyReasons: [...sourceDetection.uncertaintyReasons],
        conflictsWith: [],
        evidence: []
      };
      detections.set(targetTechnology.id, target);
    }
    if (target.kind === "direct") continue;

    target.evidenceStrength = strongestStrength([target.evidenceStrength, ...inferredEvidence.map((evidence) => evidence.strength)]);
    for (const reason of sourceDetection.uncertaintyReasons) addUncertainty(target, reason);
    if (mergeEvidence(target, inferredEvidence)) {
      addUncertainty(target, "evidence-truncated");
      relationshipBudget.limited = true;
    }
    inferFromTechnology(targetTechnology, target, [...path, targetTechnology.id], catalog, detections, relationshipBudget);
  }
}

function applyRelationships(catalog: Catalog, detections: Map<string, Detection>): void {
  for (const technology of catalog.technologies) {
    const detection = detections.get(technology.id);
    if (!detection) continue;

    for (const relationship of technology.relationships) {
      if (relationship.kind === "requires" && !detections.has(relationship.targetId)) {
        addUncertainty(detection, "required-technology-not-observed");
      }
      if (relationship.kind === "excludes" && detections.has(relationship.targetId)) {
        const conflict = detections.get(relationship.targetId)!;
        addUncertainty(detection, "conflicting-evidence");
        addUncertainty(conflict, "conflicting-evidence");
        if (!detection.conflictsWith.includes(conflict.technologyId)) detection.conflictsWith.push(conflict.technologyId);
        if (!conflict.conflictsWith.includes(detection.technologyId)) conflict.conflictsWith.push(detection.technologyId);
      }
    }
  }
}

export function matchSignals(snapshotValue: unknown, catalogValue: unknown): MatchResult {
  return matchValidatedSignals(snapshotValue, validateCatalog(catalogValue));
}

export function matchValidatedSignals(snapshotValue: unknown, validation: CatalogValidation): MatchResult {
  if (!isSignalSnapshot(snapshotValue)) return unavailableMatchResult("invalid-snapshot", "unavailable");
  const snapshot: SignalSnapshot = snapshotValue;
  if (snapshot.completeness === "unavailable") return unavailableMatchResult("snapshot-unavailable", "unavailable");

  if (!validation.valid) return unavailableMatchResult("catalog-unavailable", snapshot.completeness);
  const catalog = validation.catalog;

  const detections = new Map<string, Detection>();
  const technologiesBySignal = new Map<string, Set<string>>();
  let matchingLimited = false;

  for (const technology of catalog.technologies) {
    const evidence: MatchEvidence[] = [];
    let evidenceTruncated = false;
    let evidenceStrength: EvidenceStrength = "weak";
    const directRulesBySignal = new Map<string, EvidenceStrength>();

    const addEvidence = (entry: MatchEvidence): void => {
      if (evidence.length < RESULT_LIMITS.maxEvidencePerDetection) evidence.push(entry);
      else evidenceTruncated = true;
    };

    for (const rule of technology.rules) {
      for (const signal of snapshot.signals) {
        if (!matchesRule(rule, signal)) continue;
        addEvidence(directEvidence(rule, signal));
        evidenceStrength = strongestStrength([evidenceStrength, rule.strength]);
        const signalId = identity(signal);
        const previousStrength = directRulesBySignal.get(signalId);
        directRulesBySignal.set(signalId, previousStrength
          ? strongestStrength([previousStrength, rule.strength])
          : rule.strength);
        technologiesBySignal.set(signalId, new Set([...(technologiesBySignal.get(signalId) ?? []), technology.id]));
      }
    }
    if (evidence.length === 0) continue;

    const reasons: UncertaintyReason[] = [];
    if (evidenceStrength === "weak") reasons.push("weak-evidence");

    const versionCandidates = new Set<string>();
    for (const versionRule of technology.versionRules) {
      for (const signal of snapshot.signals) {
        if (signal.kind !== versionRule.signalKind || signal.key !== versionRule.signalKey) continue;
        if (!signal.value.toLowerCase().startsWith(versionRule.prefix.toLowerCase())) continue;
        const version = extractVersion(signal.value.slice(versionRule.prefix.length));
        if (!version) continue;
        versionCandidates.add(version);
        const sourceStrength = directRulesBySignal.get(identity(signal)) ?? evidenceStrength;
        addEvidence({
          ruleId: versionRule.id,
          signalKind: signal.kind,
          signalKey: signal.key,
          indicator: signal.value,
          observation: "direct",
          strength: sourceStrength
        });
      }
    }
    if (versionCandidates.size > 1) reasons.push("conflicting-versions");
    if (evidenceTruncated) {
      reasons.push("evidence-truncated");
      matchingLimited = true;
    }

    evidence.sort(compareEvidence);
    detections.set(technology.id, {
      technologyId: technology.id,
      displayName: technology.displayName,
      category: technology.category,
      kind: "direct",
      evidenceStrength,
      certainty: reasons.length === 0 ? "supported" : "uncertain",
      ...(versionCandidates.size === 1 ? { version: [...versionCandidates][0] } : {}),
      uncertaintyReasons: reasons,
      conflictsWith: [],
      evidence
    });
  }

  for (const technologyIds of technologiesBySignal.values()) {
    if (technologyIds.size < 2) continue;
    for (const technologyId of technologyIds) {
      const detection = detections.get(technologyId);
      if (detection) addUncertainty(detection, "ambiguous-signal");
    }
  }

  const relationshipBudget = { expansions: 0, limited: false };
  for (const technology of catalog.technologies) {
    const directDetection = detections.get(technology.id);
    if (directDetection) inferFromTechnology(technology, directDetection, [technology.id], catalog, detections, relationshipBudget);
  }
  matchingLimited ||= relationshipBudget.limited;
  applyRelationships(catalog, detections);

  const orderedDetections = [...detections.values()]
      .map((detection) => {
        detection.evidence.sort(compareEvidence);
        detection.conflictsWith.sort(compareStrings);
        detection.uncertaintyReasons.sort(compareStrings);
        detection.certainty = detection.uncertaintyReasons.length === 0 ? "supported" : "uncertain";
        return detection;
      })
      .sort((left, right) => compareStrings(left.technologyId, right.technologyId));
  let evidenceRemaining = RESULT_LIMITS.maxTotalEvidence;
  const boundedDetections: Detection[] = [];
  for (const detection of orderedDetections) {
    const retainedCount = Math.min(detection.evidence.length, RESULT_LIMITS.maxEvidencePerDetection, evidenceRemaining);
    if (retainedCount === 0) {
      matchingLimited = true;
      continue;
    }
    if (retainedCount < detection.evidence.length) {
      detection.evidence = detection.evidence.slice(0, retainedCount);
      addUncertainty(detection, "evidence-truncated");
      matchingLimited = true;
    }
    evidenceRemaining -= retainedCount;
    boundedDetections.push(detection);
  }

  const result: MatchResult = {
    status: "available",
    catalogVersion: catalog.catalogVersion,
    snapshotCompleteness: snapshot.completeness,
    matchingCompleteness: matchingLimited ? "limited" : "complete",
    detections: boundedDetections
  };
  return result;
}
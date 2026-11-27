import {
  EVIDENCE_STRENGTHS,
  TECHNOLOGY_CATEGORIES,
  type EvidenceStrength,
  type TechnologyCategory
} from "../catalog/schema";
import {
  SIGNAL_KINDS,
  isKnownSignalKey,
  type SignalKind,
  type SnapshotCompleteness
} from "../signals/schema";

export const UNCERTAINTY_REASONS = [
  "weak-evidence",
  "ambiguous-signal",
  "conflicting-evidence",
  "required-technology-not-observed",
  "conflicting-versions",
  "evidence-truncated"
] as const;
export type UncertaintyReason = typeof UNCERTAINTY_REASONS[number];

export const RESULT_LIMITS = {
  maxDetections: 64,
  maxEvidencePerDetection: 32,
  maxTotalEvidence: 256,
  maxSerializedBytes: 256 * 1024,
  maxRelationshipPath: 4
} as const;

export interface MatchEvidence {
  ruleId: string;
  signalKind: SignalKind;
  signalKey: string;
  indicator: string;
  observation: "direct" | "inferred";
  strength: EvidenceStrength;
  viaTechnologyIds?: string[];
}

export interface Detection {
  technologyId: string;
  displayName: string;
  category: TechnologyCategory;
  kind: "direct" | "inferred";
  evidenceStrength: EvidenceStrength;
  certainty: "supported" | "uncertain";
  version?: string;
  uncertaintyReasons: UncertaintyReason[];
  conflictsWith: string[];
  evidence: MatchEvidence[];
}

export type MatchUnavailableReason = "invalid-snapshot" | "snapshot-unavailable" | "catalog-unavailable";

export type MatchResult =
  | {
      status: "available";
      catalogVersion: string;
      snapshotCompleteness: "complete" | "limited";
      matchingCompleteness: "complete" | "limited";
      detections: Detection[];
    }
  | {
      status: "unavailable";
      reason: MatchUnavailableReason;
      snapshotCompleteness: SnapshotCompleteness;
      detections: [];
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z][a-z0-9-]{0,63}$/.test(value);
}

function isIndicator(value: unknown): value is string {
  return typeof value === "string"
    && value.length > 0
    && value.length <= 160
    && value.trim() === value
    && /^[A-Za-z0-9._:/+() -]+$/.test(value);
}

function isEvidence(value: unknown, detectionKind: "direct" | "inferred"): value is MatchEvidence {
  if (!isRecord(value)) return false;
  const hasPath = Object.hasOwn(value, "viaTechnologyIds");
  const keys = hasPath
    ? ["ruleId", "signalKind", "signalKey", "indicator", "observation", "strength", "viaTechnologyIds"]
    : ["ruleId", "signalKind", "signalKey", "indicator", "observation", "strength"];
  if (!hasOnlyKeys(value, keys)) return false;
  if (!isId(value.ruleId)) return false;
  if (typeof value.signalKind !== "string" || !SIGNAL_KINDS.includes(value.signalKind as SignalKind)) return false;
  if (typeof value.signalKey !== "string" || !isKnownSignalKey(value.signalKind as SignalKind, value.signalKey)) return false;
  if (!isIndicator(value.indicator)) return false;
  if (!EVIDENCE_STRENGTHS.includes(value.strength as EvidenceStrength)) return false;
  if (detectionKind === "direct") return value.observation === "direct" && !hasPath;
  return value.observation === "inferred"
    && Array.isArray(value.viaTechnologyIds)
    && value.viaTechnologyIds.length > 0
    && value.viaTechnologyIds.length <= 4
    && value.viaTechnologyIds.every(isId)
    && new Set(value.viaTechnologyIds).size === value.viaTechnologyIds.length;
}

function isDetection(value: unknown): value is Detection {
  if (!isRecord(value)) return false;
  const hasVersion = Object.hasOwn(value, "version");
  const keys = hasVersion
    ? ["technologyId", "displayName", "category", "kind", "evidenceStrength", "certainty", "version", "uncertaintyReasons", "conflictsWith", "evidence"]
    : ["technologyId", "displayName", "category", "kind", "evidenceStrength", "certainty", "uncertaintyReasons", "conflictsWith", "evidence"];
  if (!hasOnlyKeys(value, keys)) return false;
  if (!isId(value.technologyId) || !isIndicator(value.displayName) || value.displayName.length > 64) return false;
  if (typeof value.category !== "string" || !TECHNOLOGY_CATEGORIES.includes(value.category as TechnologyCategory)) return false;
  if (value.kind !== "direct" && value.kind !== "inferred") return false;
  if (!EVIDENCE_STRENGTHS.includes(value.evidenceStrength as EvidenceStrength)) return false;
  if (!Array.isArray(value.uncertaintyReasons)
    || value.uncertaintyReasons.some((reason) => !UNCERTAINTY_REASONS.includes(reason as UncertaintyReason))) return false;
  if (new Set(value.uncertaintyReasons).size !== value.uncertaintyReasons.length) return false;
  if (!Array.isArray(value.conflictsWith) || value.conflictsWith.length > 16 || !value.conflictsWith.every(isId)) return false;
  if (new Set(value.conflictsWith).size !== value.conflictsWith.length) return false;
  if (!Array.isArray(value.evidence) || value.evidence.length === 0 || value.evidence.length > RESULT_LIMITS.maxEvidencePerDetection) return false;
  if (!value.evidence.every((evidence) => isEvidence(evidence, value.kind as "direct" | "inferred"))) return false;
  if ((value.uncertaintyReasons.length === 0) !== (value.certainty === "supported")) return false;
  if (value.certainty !== "supported" && value.certainty !== "uncertain") return false;
  if (hasVersion && (typeof value.version !== "string" || !/^(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2}))?(?:-[0-9A-Za-z.-]+)?$/.test(value.version))) return false;
  return true;
}

export function isMatchResult(value: unknown): value is MatchResult {
  if (!isRecord(value)) return false;
  if (value.status === "available") {
    if (!hasOnlyKeys(value, ["status", "catalogVersion", "snapshotCompleteness", "matchingCompleteness", "detections"])) return false;
    if (typeof value.catalogVersion !== "string" || !/^\d+\.\d+\.\d+$/.test(value.catalogVersion)) return false;
    if (value.snapshotCompleteness !== "complete" && value.snapshotCompleteness !== "limited") return false;
    if (value.matchingCompleteness !== "complete" && value.matchingCompleteness !== "limited") return false;
    if (!Array.isArray(value.detections) || value.detections.length > RESULT_LIMITS.maxDetections || !value.detections.every(isDetection)) return false;
    const evidenceCount = value.detections.reduce((count, detection) => count + detection.evidence.length, 0);
    if (evidenceCount > RESULT_LIMITS.maxTotalEvidence) return false;
    const ids = value.detections.map((detection) => detection.technologyId);
    return new Set(ids).size === ids.length
      && new TextEncoder().encode(JSON.stringify(value)).byteLength <= RESULT_LIMITS.maxSerializedBytes;
  }

  if (value.status !== "unavailable"
    || !hasOnlyKeys(value, ["status", "reason", "snapshotCompleteness", "detections"])) return false;
  return ["invalid-snapshot", "snapshot-unavailable", "catalog-unavailable"].includes(String(value.reason))
    && ["complete", "limited", "unavailable"].includes(String(value.snapshotCompleteness))
    && Array.isArray(value.detections)
    && value.detections.length === 0;
}

export function unavailableMatchResult(reason: MatchUnavailableReason, snapshotCompleteness: SnapshotCompleteness): MatchResult {
  return { status: "unavailable", reason, snapshotCompleteness, detections: [] };
}
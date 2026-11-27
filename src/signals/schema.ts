export const SIGNAL_LIMITS = {
  maxSignals: 128,
  maxKeyLength: 48,
  maxValueLength: 160,
  maxSnapshotBytes: 12 * 1024,
  maxMetadataElements: 128,
  maxMetadataNameLength: 32,
  maxResourceElementsPerKind: 256,
  maxRelationLength: 128,
  maxMarkerElements: 512,
  maxCollectionDurationMs: 50,
  maxResourceInputLength: 2048,
  maxPathSegmentLength: 48,
  maxPathSegments: 12
} as const;

export const SIGNAL_KINDS = [
  "meta",
  "document-marker",
  "script-resource",
  "stylesheet-resource"
] as const;

export type SignalKind = typeof SIGNAL_KINDS[number];
export type SnapshotCompleteness = "complete" | "limited" | "unavailable";

export interface PageSignal {
  kind: SignalKind;
  key: string;
  value: string;
}

export interface SignalSnapshot {
  schemaVersion: 1;
  completeness: SnapshotCompleteness;
  signals: PageSignal[];
}

const allowedKeys: Record<SignalKind, readonly string[]> = {
  meta: ["name:generator"],
  "document-marker": [
    "attribute:data-reactroot",
    "attribute:ng-version",
    "attribute:data-v-app",
    "body:data-sveltekit-preload-data",
    "root-id"
  ],
  "script-resource": ["src"],
  "stylesheet-resource": ["href"]
};

export function isKnownSignalKey(kind: SignalKind, key: string): boolean {
  return allowedKeys[kind].includes(key);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

export function isPageSignal(value: unknown): value is PageSignal {
  if (!isRecord(value) || !hasOnlyKeys(value, ["kind", "key", "value"])) return false;
  if (typeof value.kind !== "string" || !SIGNAL_KINDS.includes(value.kind as SignalKind)) return false;
  if (typeof value.key !== "string" || typeof value.value !== "string") return false;

  const kind = value.kind as SignalKind;
  if (!isKnownSignalKey(kind, value.key)) return false;
  if (value.key.length > SIGNAL_LIMITS.maxKeyLength || value.value.length > SIGNAL_LIMITS.maxValueLength) return false;
  if (value.key.trim() !== value.key || value.value.trim() !== value.value || value.value.length === 0) return false;
  if (!/^[A-Za-z0-9:_-]+$/.test(value.key)) return false;
  if (!/^[A-Za-z0-9._:/+() -]+$/.test(value.value)) return false;

  if (kind === "document-marker" && value.key !== "attribute:ng-version") {
    return value.key === "root-id"
      ? ["__next", "__nuxt", "__gatsby"].includes(value.value)
      : value.value === "present";
  }
  return true;
}

export function isSignalSnapshot(value: unknown): value is SignalSnapshot {
  if (!isRecord(value) || !hasOnlyKeys(value, ["schemaVersion", "completeness", "signals"])) return false;
  if (value.schemaVersion !== 1) return false;
  if (value.completeness !== "complete" && value.completeness !== "limited" && value.completeness !== "unavailable") return false;
  if (!Array.isArray(value.signals) || value.signals.length > SIGNAL_LIMITS.maxSignals) return false;
  if (value.completeness === "unavailable" && value.signals.length > 0) return false;

  const seen = new Set<string>();
  for (const signal of value.signals) {
    if (!isPageSignal(signal)) return false;
    const identity = `${signal.kind}\0${signal.key}\0${signal.value}`;
    if (seen.has(identity)) return false;
    seen.add(identity);
  }

  return new TextEncoder().encode(JSON.stringify(value)).byteLength <= SIGNAL_LIMITS.maxSnapshotBytes;
}

export function unavailableSnapshot(): SignalSnapshot {
  return { schemaVersion: 1, completeness: "unavailable", signals: [] };
}
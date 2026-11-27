import {
  SIGNAL_KINDS,
  isKnownSignalKey,
  type SignalKind
} from "../signals/schema";

export const CATALOG_LIMITS = {
  maxTechnologies: 64,
  maxRulesPerTechnology: 16,
  maxTotalRules: 256,
  maxVersionRulesPerTechnology: 8,
  maxTotalVersionRules: 64,
  maxRelationshipsPerTechnology: 8,
  maxTotalRelationships: 128,
  maxSourcesPerTechnology: 4,
  maxTotalSources: 256,
  maxNameLength: 64,
  maxPatternLength: 96,
  maxSourceUrlLength: 256,
  maxClaimLength: 160,
  maxRelationshipDepth: 4
} as const;

export const EVIDENCE_STRENGTHS = ["strong", "moderate", "weak"] as const;
export type EvidenceStrength = typeof EVIDENCE_STRENGTHS[number];

export const TECHNOLOGY_CATEGORIES = ["cms", "framework", "library", "analytics", "ecommerce", "cdn"] as const;
export type TechnologyCategory = typeof TECHNOLOGY_CATEGORIES[number];

export const RULE_OPERATORS = ["exists", "equals", "contains", "prefix"] as const;
export type RuleOperator = typeof RULE_OPERATORS[number];

export const RELATIONSHIP_KINDS = ["implies", "requires", "excludes"] as const;
export type RelationshipKind = typeof RELATIONSHIP_KINDS[number];

export interface FingerprintRule {
  id: string;
  signalKind: SignalKind;
  signalKey: string;
  operator: RuleOperator;
  strength: EvidenceStrength;
  pattern?: string;
}

export interface VersionRule {
  id: string;
  signalKind: "meta";
  signalKey: "name:generator";
  prefix: string;
}

export interface TechnologyRelationship {
  kind: RelationshipKind;
  targetId: string;
}

export interface CatalogSource {
  url: string;
  checkedAt: string;
  claim: string;
}

export interface CatalogTechnology {
  id: string;
  displayName: string;
  category: TechnologyCategory;
  rules: FingerprintRule[];
  versionRules: VersionRule[];
  relationships: TechnologyRelationship[];
  sources: CatalogSource[];
}

export interface Catalog {
  schemaVersion: 1;
  catalogVersion: string;
  publishedAt: string;
  technologies: CatalogTechnology[];
}

export type CatalogValidation =
  | { valid: true; catalog: Catalog }
  | { valid: false; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && Object.keys(value).every((key) => keys.includes(key));
}

function isStableId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z][a-z0-9-]{0,63}$/.test(value);
}

function isSafeText(value: unknown, maximum: number): value is string {
  return typeof value === "string"
    && value.length > 0
    && value.length <= maximum
    && value.trim() === value
    && !/[<>\u0000-\u001f]/.test(value);
}

function isPattern(value: unknown): value is string {
  return typeof value === "string"
    && value.length > 0
    && value.length <= CATALOG_LIMITS.maxPatternLength
    && !value.startsWith(" ")
    && !/[<>\u0000-\u001f]/.test(value)
    && /^[A-Za-z0-9._:/+() -]+$/.test(value);
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function isCatalogSource(value: unknown): value is CatalogSource {
  if (!isRecord(value) || !hasExactKeys(value, ["url", "checkedAt", "claim"])) return false;
  if (typeof value.url !== "string" || value.url.length > CATALOG_LIMITS.maxSourceUrlLength) return false;
  if (!isDate(value.checkedAt) || !isSafeText(value.claim, CATALOG_LIMITS.maxClaimLength)) return false;
  try {
    const url = new URL(value.url);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isFingerprintRule(value: unknown): value is FingerprintRule {
  if (!isRecord(value)) return false;
  const hasPattern = Object.hasOwn(value, "pattern");
  const expectedKeys = hasPattern
    ? ["id", "signalKind", "signalKey", "operator", "strength", "pattern"]
    : ["id", "signalKind", "signalKey", "operator", "strength"];
  if (!hasExactKeys(value, expectedKeys)) return false;
  if (!isStableId(value.id)) return false;
  if (typeof value.signalKind !== "string" || !SIGNAL_KINDS.includes(value.signalKind as SignalKind)) return false;
  if (typeof value.signalKey !== "string" || !isKnownSignalKey(value.signalKind as SignalKind, value.signalKey)) return false;
  if (typeof value.operator !== "string" || !RULE_OPERATORS.includes(value.operator as RuleOperator)) return false;
  if (typeof value.strength !== "string" || !EVIDENCE_STRENGTHS.includes(value.strength as EvidenceStrength)) return false;
  return value.operator === "exists" ? !hasPattern : isPattern(value.pattern);
}

function isVersionRule(value: unknown): value is VersionRule {
  if (!isRecord(value) || !hasExactKeys(value, ["id", "signalKind", "signalKey", "prefix"])) return false;
  return isStableId(value.id)
    && value.signalKind === "meta"
    && value.signalKey === "name:generator"
    && isPattern(value.prefix)
    && value.prefix.length <= 48;
}

function isRelationship(value: unknown): value is TechnologyRelationship {
  return isRecord(value)
    && hasExactKeys(value, ["kind", "targetId"])
    && typeof value.kind === "string"
    && RELATIONSHIP_KINDS.includes(value.kind as RelationshipKind)
    && isStableId(value.targetId);
}

function isTechnology(value: unknown): value is CatalogTechnology {
  if (!isRecord(value) || !hasExactKeys(value, ["id", "displayName", "category", "rules", "versionRules", "relationships", "sources"])) return false;
  return isStableId(value.id)
    && isSafeText(value.displayName, CATALOG_LIMITS.maxNameLength)
    && typeof value.category === "string"
    && TECHNOLOGY_CATEGORIES.includes(value.category as TechnologyCategory)
    && Array.isArray(value.rules)
    && value.rules.length <= CATALOG_LIMITS.maxRulesPerTechnology
    && value.rules.every(isFingerprintRule)
    && Array.isArray(value.versionRules)
    && value.versionRules.length <= CATALOG_LIMITS.maxVersionRulesPerTechnology
    && value.versionRules.every(isVersionRule)
    && Array.isArray(value.relationships)
    && value.relationships.length <= CATALOG_LIMITS.maxRelationshipsPerTechnology
    && value.relationships.every(isRelationship)
    && Array.isArray(value.sources)
    && value.sources.length > 0
    && value.sources.length <= CATALOG_LIMITS.maxSourcesPerTechnology
    && value.sources.every(isCatalogSource);
}

function hasBoundedAcyclicDepth(graph: Map<string, string[]>): boolean {
  const visiting = new Set<string>();
  const memo = new Map<string, number>();

  function depthOf(id: string): number | undefined {
    if (visiting.has(id)) return undefined;
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    visiting.add(id);
    let depth = 0;
    for (const target of graph.get(id) ?? []) {
      const childDepth = depthOf(target);
      if (childDepth === undefined) return undefined;
      depth = Math.max(depth, childDepth + 1);
    }
    visiting.delete(id);
    memo.set(id, depth);
    return depth;
  }

  for (const id of graph.keys()) {
    const depth = depthOf(id);
    if (depth === undefined || depth > CATALOG_LIMITS.maxRelationshipDepth) return false;
  }
  return true;
}

export function validateCatalog(value: unknown): CatalogValidation {
  if (!isRecord(value) || !hasExactKeys(value, ["schemaVersion", "catalogVersion", "publishedAt", "technologies"])) {
    return { valid: false, reason: "invalid-catalog-shape" };
  }
  if (value.schemaVersion !== 1 || typeof value.catalogVersion !== "string"
    || !/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(value.catalogVersion)) {
    return { valid: false, reason: "unsupported-catalog-version" };
  }
  if (!isDate(value.publishedAt)) return { valid: false, reason: "invalid-publication-date" };
  if (!Array.isArray(value.technologies) || value.technologies.length === 0 || value.technologies.length > CATALOG_LIMITS.maxTechnologies) {
    return { valid: false, reason: "invalid-technology-count" };
  }
  if (!value.technologies.every(isTechnology)) return { valid: false, reason: "invalid-technology-record" };

  const catalog = value as unknown as Catalog;
  const technologyIds = new Set(catalog.technologies.map((technology) => technology.id));
  if (technologyIds.size !== catalog.technologies.length) return { valid: false, reason: "duplicate-technology-id" };

  const ruleIds = new Set<string>();
  const incomingImplied = new Set<string>();
  let totalRules = 0;
  let totalVersionRules = 0;
  let totalRelationships = 0;
  let totalSources = 0;
  const impliesGraph = new Map<string, string[]>();
  const requiresGraph = new Map<string, string[]>();

  for (const technology of catalog.technologies) {
    totalRules += technology.rules.length;
    totalVersionRules += technology.versionRules.length;
    totalRelationships += technology.relationships.length;
    totalSources += technology.sources.length;
    if (technology.rules.length === 0 && technology.versionRules.length > 0) {
      return { valid: false, reason: "version-rule-without-direct-rule" };
    }

    const ruleSignatures = new Set<string>();
    for (const rule of technology.rules) {
      const signature = `${rule.signalKind}\0${rule.signalKey}\0${rule.operator}\0${rule.pattern ?? ""}`;
      if (ruleSignatures.has(signature)) return { valid: false, reason: "duplicate-rule-signature" };
      ruleSignatures.add(signature);
    }
    for (const rule of technology.versionRules) {
      const signature = `${rule.signalKind}\0${rule.signalKey}\0${rule.prefix}`;
      if (ruleSignatures.has(signature)) return { valid: false, reason: "duplicate-rule-signature" };
      ruleSignatures.add(signature);
    }
    for (const rule of [...technology.rules, ...technology.versionRules]) {
      if (ruleIds.has(rule.id)) return { valid: false, reason: "duplicate-rule-id" };
      ruleIds.add(rule.id);
    }

    const relationKeys = new Set<string>();
    for (const relationship of technology.relationships) {
      if (!technologyIds.has(relationship.targetId) || relationship.targetId === technology.id) {
        return { valid: false, reason: "invalid-relationship-target" };
      }
      const relationKey = `${relationship.kind}:${relationship.targetId}`;
      if (relationKeys.has(relationKey)) return { valid: false, reason: "duplicate-relationship" };
      relationKeys.add(relationKey);
      if (relationship.kind === "implies") {
        incomingImplied.add(relationship.targetId);
        impliesGraph.set(technology.id, [...(impliesGraph.get(technology.id) ?? []), relationship.targetId]);
      }
      if (relationship.kind === "requires") {
        requiresGraph.set(technology.id, [...(requiresGraph.get(technology.id) ?? []), relationship.targetId]);
      }
    }
  }

  if (totalRules > CATALOG_LIMITS.maxTotalRules
    || totalVersionRules > CATALOG_LIMITS.maxTotalVersionRules
    || totalRelationships > CATALOG_LIMITS.maxTotalRelationships
    || totalSources > CATALOG_LIMITS.maxTotalSources) {
    return { valid: false, reason: "catalog-record-limit-exceeded" };
  }
  if (catalog.technologies.some((technology) => technology.rules.length === 0 && !incomingImplied.has(technology.id))) {
    return { valid: false, reason: "technology-without-detection-path" };
  }
  if (!hasBoundedAcyclicDepth(impliesGraph) || !hasBoundedAcyclicDepth(requiresGraph)) {
    return { valid: false, reason: "cyclic-or-deep-relationships" };
  }

  return { valid: true, catalog };
}
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/matcher/matcher.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;
const schemaBuild = await build({
  entryPoints: ["src/results/schema.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false
});
const schemaUrl = `data:text/javascript;base64,${Buffer.from(schemaBuild.outputFiles[0].text).toString("base64")}`;
const [matcher, resultSchema] = await Promise.all([import(moduleUrl), import(schemaUrl)]);
const baseline = JSON.parse(readFileSync("src/catalog/baseline.json", "utf8"));

function fixture(name) {
  return JSON.parse(readFileSync(`tests/fixtures/matcher/${name}.json`, "utf8"));
}

function testSource() {
  return { url: "https://example.test/test-only", checkedAt: "2026-11-27", claim: "Synthetic matcher test rule." };
}

function technology(id, rule, relationships = [], category = "framework") {
  return {
    id,
    displayName: `Test ${id}`,
    category,
    rules: rule ? [{ id: `${id}-rule`, ...rule }] : [],
    versionRules: [],
    relationships,
    sources: [testSource()]
  };
}

function catalog(technologies) {
  return { schemaVersion: 1, catalogVersion: "1.0.0", publishedAt: "2026-11-27", technologies };
}

function signal(kind, key, value) {
  return { kind, key, value };
}

test("labeled positive/negative fixtures produce stable direct and inferred results", () => {
  for (const name of ["wordpress-version", "nextjs-inferred-react", "no-match", "unsupported-version", "conflicting-versions"]) {
    const data = fixture(name);
    const first = matcher.matchSignals(data.snapshot, baseline);
    const second = matcher.matchSignals(data.snapshot, baseline);
    assert.deepEqual(first, second, `${name} should be deterministic`);
    assert.equal(first.status, "available");
    assert.deepEqual(first.detections.map((detection) => ({
      technologyId: detection.technologyId,
      kind: detection.kind,
      certainty: detection.certainty,
      ...(detection.version ? { version: detection.version } : {}),
      ...(detection.uncertaintyReasons.length ? { uncertaintyReasons: detection.uncertaintyReasons } : {}),
      ...(detection.kind === "inferred" ? { via: detection.evidence[0].viaTechnologyIds } : {})
    })), data.expected);
    const sortEvidence = (evidence) => `${evidence.technologyId}\0${evidence.ruleId}\0${evidence.signalKind}\0${evidence.signalKey}\0${evidence.indicator}\0${evidence.observation}\0${evidence.viaTechnologyIds?.join("/") ?? ""}`;
    const actualEvidence = first.detections.flatMap((detection) => detection.evidence.map((evidence) => ({
      technologyId: detection.technologyId,
      ruleId: evidence.ruleId,
      observation: evidence.observation,
      signalKind: evidence.signalKind,
      signalKey: evidence.signalKey,
      indicator: evidence.indicator,
      ...(evidence.viaTechnologyIds ? { viaTechnologyIds: evidence.viaTechnologyIds } : {})
    }))).sort((left, right) => sortEvidence(left).localeCompare(sortEvidence(right)));
    const expectedEvidence = [...data.expectedEvidence].sort((left, right) => sortEvidence(left).localeCompare(sortEvidence(right)));
    assert.deepEqual(actualEvidence, expectedEvidence, `${name} evidence should match its labels`);
    assert.equal(resultSchema.isMatchResult(first), true);
  }
});

test("direct evidence names the exact rule and signal; inference retains its full path", () => {
  const input = fixture("nextjs-inferred-react");
  const result = matcher.matchSignals(input.snapshot, baseline);
  const next = result.detections.find((detection) => detection.technologyId === "nextjs");
  const react = result.detections.find((detection) => detection.technologyId === "react");

  assert.equal(next.evidence[0].observation, "direct");
  assert.equal(next.evidence[0].ruleId, "nextjs-static-assets");
  assert.equal(next.evidence[0].indicator, input.snapshot.signals[0].value);
  assert.equal(react.evidence[0].observation, "inferred");
  assert.deepEqual(react.evidence[0].viaTechnologyIds, ["nextjs"]);
});

test("weak and shared-signal evidence is explicitly uncertain", () => {
  const overlapping = catalog([
    technology("alpha", { signalKind: "document-marker", signalKey: "attribute:data-v-app", operator: "exists", strength: "weak" }),
    technology("beta", { signalKind: "document-marker", signalKey: "attribute:data-v-app", operator: "exists", strength: "moderate" })
  ]);
  const result = matcher.matchSignals({
    schemaVersion: 1,
    completeness: "complete",
    signals: [signal("document-marker", "attribute:data-v-app", "present")]
  }, overlapping);

  assert.deepEqual(result.detections.map((detection) => detection.certainty), ["uncertain", "uncertain"]);
  assert.ok(result.detections[0].uncertaintyReasons.includes("ambiguous-signal"));
  assert.ok(result.detections[0].uncertaintyReasons.includes("weak-evidence"));
});

test("excludes conflicts and missing requirements are surfaced rather than hidden", () => {
  const rules = catalog([
    technology("alpha", { signalKind: "document-marker", signalKey: "root-id", operator: "equals", pattern: "__nuxt", strength: "moderate" }, [
      { kind: "excludes", targetId: "beta" },
      { kind: "requires", targetId: "gamma" }
    ]),
    technology("beta", { signalKind: "meta", signalKey: "name:generator", operator: "prefix", pattern: "wordpress ", strength: "moderate" }, [], "cms"),
    technology("gamma", { signalKind: "script-resource", signalKey: "src", operator: "contains", pattern: "/_next/static/", strength: "moderate" })
  ]);
  const result = matcher.matchSignals({
    schemaVersion: 1,
    completeness: "complete",
    signals: [
      signal("document-marker", "root-id", "__nuxt"),
      signal("meta", "name:generator", "WordPress 6.7.1")
    ]
  }, rules);
  const alpha = result.detections.find((detection) => detection.technologyId === "alpha");
  const beta = result.detections.find((detection) => detection.technologyId === "beta");

  assert.equal(alpha.certainty, "uncertain");
  assert.ok(alpha.uncertaintyReasons.includes("required-technology-not-observed"));
  assert.deepEqual(alpha.conflictsWith, ["beta"]);
  assert.deepEqual(beta.conflictsWith, ["alpha"]);
  assert.ok(beta.uncertaintyReasons.includes("conflicting-evidence"));
});

test("implies chains are bounded, deterministic, and preserve inference provenance", () => {
  const chain = Array.from({ length: 5 }, (_, index) => technology(
    `chain-${index}`,
    index === 0 ? { signalKind: "document-marker", signalKey: "root-id", operator: "equals", pattern: "__nuxt", strength: "strong" } : null,
    index < 4 ? [{ kind: "implies", targetId: `chain-${index + 1}` }] : []
  ));
  const result = matcher.matchSignals({
    schemaVersion: 1,
    completeness: "complete",
    signals: [signal("document-marker", "root-id", "__nuxt")]
  }, catalog(chain));
  const last = result.detections.find((detection) => detection.technologyId === "chain-4");

  assert.equal(result.detections.length, 5);
  assert.equal(last.kind, "inferred");
  assert.deepEqual(last.evidence[0].viaTechnologyIds, ["chain-0", "chain-1", "chain-2", "chain-3"]);
  assert.equal(resultSchema.isMatchResult(result), true);
});

test("enforces relationship, per-detection, and aggregate evidence limits visibly", () => {
  const manyDetectors = catalog(Array.from({ length: 16 }, (_, index) => technology(
    `shared-${index}`,
    { signalKind: "meta", signalKey: "name:generator", operator: "prefix", pattern: "cms ", strength: "moderate" },
    [],
    "cms"
  )));
  const repeatedSignals = {
    schemaVersion: 1,
    completeness: "complete",
    signals: Array.from({ length: 40 }, (_, index) => signal("meta", "name:generator", `cms ${index}`))
  };
  const boundedEvidence = matcher.matchSignals(repeatedSignals, manyDetectors);
  const evidenceCount = boundedEvidence.detections.reduce((count, detection) => count + detection.evidence.length, 0);
  assert.equal(boundedEvidence.matchingCompleteness, "limited");
  assert.equal(evidenceCount, resultSchema.RESULT_LIMITS.maxTotalEvidence);
  assert.ok(boundedEvidence.detections.every((detection) => detection.evidence.length > 0));
  assert.ok(boundedEvidence.detections.every((detection) => detection.uncertaintyReasons.includes("evidence-truncated")));
  assert.equal(resultSchema.isMatchResult(boundedEvidence), true);

  const roots = [technology("root", {
    signalKind: "meta",
    signalKey: "name:generator",
    operator: "prefix",
    pattern: "framework ",
    strength: "strong"
  }, Array.from({ length: 8 }, (_, index) => ({ kind: "implies", targetId: `middle-${index}` })) )];
  const middles = Array.from({ length: 8 }, (_, index) => technology(
    `middle-${index}`,
    null,
    Array.from({ length: 8 }, (_unused, targetIndex) => ({ kind: "implies", targetId: `target-${targetIndex}` }))
  ));
  const targets = Array.from({ length: 8 }, (_, index) => technology(
    `target-${index}`,
    null,
    Array.from({ length: 7 }, (_unused, finalIndex) => ({ kind: "implies", targetId: `final-${finalIndex}` }))
  ));
  const finals = Array.from({ length: 7 }, (_, index) => technology(`final-${index}`, null));
  const denseCatalog = catalog([...roots, ...middles, ...targets, ...finals]);
  const relationshipResult = matcher.matchSignals({
    schemaVersion: 1,
    completeness: "complete",
    signals: [signal("meta", "name:generator", "framework 1.0")]
  }, denseCatalog);
  assert.equal(relationshipResult.matchingCompleteness, "limited");
  assert.ok(relationshipResult.detections.every((detection) => detection.evidence.length > 0));
  assert.equal(resultSchema.isMatchResult(relationshipResult), true);
});

test("invalid snapshots/catalogs fail explicitly and incomplete snapshots remain labeled", () => {
  const unavailable = matcher.matchSignals({ schemaVersion: 1, completeness: "unavailable", signals: [] }, baseline);
  assert.deepEqual(unavailable, {
    status: "unavailable",
    reason: "snapshot-unavailable",
    snapshotCompleteness: "unavailable",
    detections: []
  });

  const invalidSnapshot = matcher.matchSignals({ schemaVersion: 2, completeness: "complete", signals: [] }, baseline);
  assert.equal(invalidSnapshot.reason, "invalid-snapshot");

  const repeatedSignal = signal("meta", "name:generator", "WordPress 6.7.1");
  const duplicateSignal = matcher.matchSignals({
    schemaVersion: 1,
    completeness: "complete",
    signals: [repeatedSignal, repeatedSignal]
  }, baseline);
  assert.equal(duplicateSignal.reason, "invalid-snapshot");

  const invalidCatalog = matcher.matchSignals({ schemaVersion: 1, completeness: "complete", signals: [] }, { executable: true });
  assert.equal(invalidCatalog.reason, "catalog-unavailable");

  const limited = matcher.matchSignals({
    schemaVersion: 1,
    completeness: "limited",
    signals: [signal("meta", "name:generator", "WordPress 6.7.1")]
  }, baseline);
  assert.equal(limited.status, "available");
  assert.equal(limited.snapshotCompleteness, "limited");
});

test("matcher performs no network work", () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("network access is disabled in this test"); };
  try {
    const result = matcher.matchSignals(fixture("wordpress-version").snapshot, baseline);
    assert.equal(result.status, "available");
    assert.equal(result.detections[0].technologyId, "wordpress");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
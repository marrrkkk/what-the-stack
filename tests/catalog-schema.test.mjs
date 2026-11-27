import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/catalog/schema.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;
const { validateCatalog, CATALOG_LIMITS } = await import(moduleUrl);
const baseline = JSON.parse(readFileSync("src/catalog/baseline.json", "utf8"));

function technology(id, relationships = []) {
  const template = baseline.technologies.find((entry) => entry.id === "nuxt");
  return {
    ...structuredClone(template),
    id,
    displayName: `Test ${id}`,
    rules: [{ ...template.rules[0], id: `${id}-rule` }],
    relationships
  };
}

test("accepts the small packaged catalog and dated HTTPS provenance", () => {
  const result = validateCatalog(baseline);
  assert.equal(result.valid, true);
  assert.equal(result.catalog.technologies.length, 6);
  assert.ok(result.catalog.technologies.every((item) => item.sources.every((source) => source.checkedAt === "2026-11-27")));
});

test("rejects unknown operators, executable-like fields, selectors, and unknown schema fields", () => {
  const unsupportedOperator = structuredClone(baseline);
  unsupportedOperator.technologies[0].rules[0].operator = "regex";
  assert.equal(validateCatalog(unsupportedOperator).valid, false);

  const selectorField = structuredClone(baseline);
  selectorField.technologies[0].rules[0].selector = "body *";
  assert.equal(validateCatalog(selectorField).valid, false);

  const executableField = structuredClone(baseline);
  executableField.executable = "globalThis.compromised = true";
  assert.equal(validateCatalog(executableField).valid, false);

  const executableOperator = structuredClone(baseline);
  executableOperator.technologies[0].rules[0].operator = "eval";
  assert.equal(validateCatalog(executableOperator).valid, false);
});

test("rejects duplicate IDs/signatures, unsupported signals, and invalid provenance", () => {
  const duplicateTechnology = structuredClone(baseline);
  duplicateTechnology.technologies[1].id = duplicateTechnology.technologies[0].id;
  assert.equal(validateCatalog(duplicateTechnology).valid, false);

  const duplicateRule = structuredClone(baseline);
  duplicateRule.technologies[0].rules.push({ ...duplicateRule.technologies[0].rules[0], id: "second-next-rule" });
  assert.equal(validateCatalog(duplicateRule).valid, false);

  const unknownSignal = structuredClone(baseline);
  unknownSignal.technologies[0].rules[0].signalKey = "page-url";
  assert.equal(validateCatalog(unknownSignal).valid, false);

  const invalidDate = structuredClone(baseline);
  invalidDate.technologies[0].sources[0].checkedAt = "2026-02-31";
  assert.equal(validateCatalog(invalidDate).valid, false);

  const insecureSource = structuredClone(baseline);
  insecureSource.technologies[0].sources[0].url = "http://example.test/rule";
  assert.equal(validateCatalog(insecureSource).valid, false);
});

test("rejects oversized fields and catalogs beyond fixed bounds", () => {
  const tooManyTechnologies = structuredClone(baseline);
  tooManyTechnologies.technologies = Array.from({ length: CATALOG_LIMITS.maxTechnologies + 1 }, (_, index) => technology(`test-${index}`));
  assert.equal(validateCatalog(tooManyTechnologies).valid, false);

  const tooManyRules = structuredClone(baseline);
  tooManyRules.technologies[0].rules = Array.from({ length: CATALOG_LIMITS.maxRulesPerTechnology + 1 }, (_, index) => ({
    ...tooManyRules.technologies[0].rules[0],
    id: `next-rule-${index}`,
    pattern: `path-${index}`
  }));
  assert.equal(validateCatalog(tooManyRules).valid, false);

  const overlongPattern = structuredClone(baseline);
  overlongPattern.technologies[0].rules[0].pattern = "x".repeat(CATALOG_LIMITS.maxPatternLength + 1);
  assert.equal(validateCatalog(overlongPattern).valid, false);

  const invalidVersion = structuredClone(baseline);
  invalidVersion.catalogVersion = "current";
  assert.equal(validateCatalog(invalidVersion).valid, false);

  const ambiguousVersion = structuredClone(baseline);
  ambiguousVersion.catalogVersion = "00.1.0";
  assert.equal(validateCatalog(ambiguousVersion).valid, false);

  const invalidPublishedAt = structuredClone(baseline);
  invalidPublishedAt.publishedAt = "yesterday";
  assert.equal(validateCatalog(invalidPublishedAt).valid, false);
});

test("validates implied and required relationship graphs for targets, cycles, and depth", () => {
  const exactDepth = {
    schemaVersion: 1,
    catalogVersion: "1.0.0",
    publishedAt: "2026-11-27",
    technologies: Array.from({ length: CATALOG_LIMITS.maxRelationshipDepth + 1 }, (_, index) =>
      technology(`chain-${index}`, index < CATALOG_LIMITS.maxRelationshipDepth
        ? [{ kind: "implies", targetId: `chain-${index + 1}` }]
        : []))
  };
  assert.equal(validateCatalog(exactDepth).valid, true);

  const tooDeep = structuredClone(exactDepth);
  tooDeep.technologies.push(technology("chain-extra"));
  tooDeep.technologies[CATALOG_LIMITS.maxRelationshipDepth].relationships = [{ kind: "implies", targetId: "chain-extra" }];
  assert.equal(validateCatalog(tooDeep).valid, false);

  const cycle = structuredClone(exactDepth);
  cycle.technologies.at(-1).relationships = [{ kind: "implies", targetId: "chain-0" }];
  assert.equal(validateCatalog(cycle).valid, false);

  const unknownTarget = structuredClone(exactDepth);
  unknownTarget.technologies[0].relationships[0].targetId = "missing-tech";
  assert.equal(validateCatalog(unknownTarget).valid, false);
});
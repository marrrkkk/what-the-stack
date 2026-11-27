import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/popup/results-view.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;
const { renderMatchResult } = await import(moduleUrl);

class TestElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.className = "";
    this.attributes = new Map();
    this.dataset = {};
    this.children = [];
    this._text = "";
  }

  set textContent(value) {
    this._text = String(value);
    this.children = [];
  }

  get textContent() {
    return this._text + this.children.map((child) => child.textContent).join("");
  }

  append(...children) {
    this.children.push(...children);
  }

  replaceChildren(...children) {
    this._text = "";
    this.children = [...children];
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
}

function findAll(root, predicate) {
  return [
    ...(predicate(root) ? [root] : []),
    ...root.children.flatMap((child) => findAll(child, predicate))
  ];
}

function makeDocument() {
  return { createElement: (tagName) => new TestElement(tagName) };
}

function availableResult(overrides = {}) {
  return {
    status: "available",
    catalogVersion: "0.1.0",
    snapshotCompleteness: "complete",
    matchingCompleteness: "complete",
    detections: [
      {
        technologyId: "wordpress",
        displayName: "WordPress",
        category: "cms",
        kind: "direct",
        evidenceStrength: "moderate",
        certainty: "supported",
        version: "6.7.1",
        uncertaintyReasons: [],
        conflictsWith: [],
        evidence: [
          {
            ruleId: "wordpress-generator-meta",
            signalKind: "meta",
            signalKey: "name:generator",
            indicator: "WordPress 6.7.1",
            observation: "direct",
            strength: "moderate"
          },
          {
            ruleId: "wordpress-generator-version",
            signalKind: "meta",
            signalKey: "name:generator",
            indicator: "WordPress 6.7.1",
            observation: "direct",
            strength: "moderate"
          }
        ]
      },
      {
        technologyId: "nextjs",
        displayName: "Next.js",
        category: "framework",
        kind: "direct",
        evidenceStrength: "moderate",
        certainty: "supported",
        uncertaintyReasons: [],
        conflictsWith: [],
        evidence: [{
          ruleId: "nextjs-static-assets",
          signalKind: "script-resource",
          signalKey: "src",
          indicator: "cdn.example.test/_next/static/chunks/app.js",
          observation: "direct",
          strength: "moderate"
        }]
      },
      {
        technologyId: "react",
        displayName: "React",
        category: "library",
        kind: "inferred",
        evidenceStrength: "moderate",
        certainty: "supported",
        uncertaintyReasons: [],
        conflictsWith: [],
        evidence: [{
          ruleId: "nextjs-static-assets",
          signalKind: "script-resource",
          signalKey: "src",
          indicator: "cdn.example.test/_next/static/chunks/app.js",
          observation: "inferred",
          strength: "moderate",
          viaTechnologyIds: ["nextjs"]
        }]
      },
      {
        technologyId: "vue",
        displayName: "Vue",
        category: "framework",
        kind: "direct",
        evidenceStrength: "weak",
        certainty: "uncertain",
        uncertaintyReasons: ["weak-evidence", "ambiguous-signal"],
        conflictsWith: ["other-framework"],
        evidence: [{
          ruleId: "vue-app-marker",
          signalKind: "document-marker",
          signalKey: "attribute:data-v-app",
          indicator: "present",
          observation: "direct",
          strength: "weak"
        }]
      }
    ],
    ...overrides
  };
}

test("groups categorized results and distinguishes direct, inferred, versioned, and uncertain matches", () => {
  const originalDocument = globalThis.document;
  globalThis.document = makeDocument();
  try {
    const root = new TestElement("div");
    renderMatchResult(availableResult(), root);

    assert.equal(root.dataset.state, "available");
    assert.match(root.textContent, /4 matches · 3 observed · 1 inferred/);
    assert.match(root.textContent, /WordPress 6\.7\.1/);
    assert.match(root.textContent, /Supported/);
    assert.match(root.textContent, /Inferred via Next\.js/);
    assert.match(root.textContent, /From Next\.js/);
    assert.match(root.textContent, /Uncertain/);
    assert.match(root.textContent, /This signal also matches other technologies/);
    assert.match(root.textContent, /Conflicts with other-framework/);

    const details = findAll(root, (element) => element.tagName === "details");
    assert.equal(details.length, 4);
    assert.ok(details.every((element) => element.children[0].tagName === "summary"));
    const summary = findAll(root, (element) => element.className === "results-summary")[0];
    assert.equal(summary.attributes.get("role"), "status");
    assert.equal(summary.attributes.get("aria-live"), "polite");
    assert.ok(findAll(root, (element) => element.tagName === "h3").length >= 3);
    assert.equal(findAll(root, (element) => element.attributes.get("aria-labelledby") === undefined).filter((element) => element.className === "category-group").length, 0);
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test("explains no-match and unavailable states without claiming absence", () => {
  const originalDocument = globalThis.document;
  globalThis.document = makeDocument();
  try {
    const noMatches = new TestElement("div");
    renderMatchResult(availableResult({ detections: [] }), noMatches);
    assert.match(noMatches.textContent, /No supported technologies matched/);
    assert.match(noMatches.textContent, /does not mean the site uses no technologies/);

    const unavailable = new TestElement("div");
    renderMatchResult({
      status: "unavailable",
      reason: "catalog-unavailable",
      snapshotCompleteness: "complete",
      detections: []
    }, unavailable);
    assert.match(unavailable.textContent, /could not be validated/);
    assert.match(unavailable.textContent, /reloading the extension/);
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test("announces partial snapshots and matching limits", () => {
  const originalDocument = globalThis.document;
  globalThis.document = makeDocument();
  try {
    const root = new TestElement("div");
    renderMatchResult(availableResult({ snapshotCompleteness: "limited", matchingCompleteness: "limited" }), root);
    assert.match(root.textContent, /Partial page snapshot/);
    assert.match(root.textContent, /Partial matching/);
    assert.equal(findAll(root, (element) => element.className === "results-limitation").length, 1);
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test("renders long names and evidence across the bounded result count without truncating categories", () => {
  const originalDocument = globalThis.document;
  globalThis.document = makeDocument();
  try {
    const longIndicator = `cdn.example.test/assets/${"g".repeat(136)}`;
    const result = availableResult({
      detections: Array.from({ length: 64 }, (_, index) => ({
        technologyId: `library-${index}`,
        displayName: `Library ${index} ${"Evidence".repeat(5)}`,
        category: "library",
        kind: "direct",
        evidenceStrength: "moderate",
        certainty: "supported",
        uncertaintyReasons: [],
        conflictsWith: [],
        evidence: [{
          ruleId: `library-${index}-rule`,
          signalKind: "script-resource",
          signalKey: "src",
          indicator: longIndicator,
          observation: "direct",
          strength: "moderate"
        }]
      }))
    });
    const root = new TestElement("div");
    renderMatchResult(result, root);

    assert.match(root.textContent, /64 matches · 64 observed · 0 inferred/);
    assert.equal(findAll(root, (element) => element.className.startsWith("detection ")).length, 64);
    assert.equal(findAll(root, (element) => element.className === "category-group").length, 1);
    assert.equal(findAll(root, (element) => element.tagName === "details").length, 64);
    assert.ok(root.textContent.includes(longIndicator));
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test("treats hostile-looking page text as text nodes rather than markup", () => {
  const originalDocument = globalThis.document;
  globalThis.document = makeDocument();
  try {
    const hostile = "<img src=x onerror=alert(1)>";
    const result = availableResult({
      detections: [{
        ...availableResult().detections[0],
        displayName: hostile,
        evidence: [{
          ...availableResult().detections[0].evidence[0],
          indicator: "</code><script>do-not-run</script>"
        }]
      }]
    });
    const root = new TestElement("div");
    renderMatchResult(result, root);

    assert.match(root.textContent, /<img src=x onerror=alert\(1\)>/);
    assert.match(root.textContent, /<\/code><script>do-not-run<\/script>/);
    assert.equal(findAll(root, (element) => ["img", "script"].includes(element.tagName)).length, 0);
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});
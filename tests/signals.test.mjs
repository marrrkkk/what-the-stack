import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/signals/normalize.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;
const schemaBuild = await build({
  entryPoints: ["src/signals/schema.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false
});
const schemaUrl = `data:text/javascript;base64,${Buffer.from(schemaBuild.outputFiles[0].text).toString("base64")}`;
const [normalization, schema] = await Promise.all([import(moduleUrl), import(schemaUrl)]);
const signals = { ...normalization, ...schema };

function element(attributes = {}) {
  return {
    id: attributes.id ?? "",
    hasAttribute: (name) => Object.hasOwn(attributes, name),
    getAttribute: (name) => attributes[name] ?? null
  };
}

function fakeDocument({ rootAttributes = {}, bodyAttributes = {}, ids = [], extraElements = [], meta = [], script = [], link = [], baseURI = "https://site.example/" } = {}) {
  const lists = { meta, script, link };
  const root = element(rootAttributes);
  const markerElements = [root, ...ids.map((id) => element({ id })), ...extraElements];
  return {
    baseURI,
    documentElement: root,
    body: element(bodyAttributes),
    getElementById: (id) => ids.includes(id) ? {} : null,
    getElementsByTagName: (name) => {
      const entries = name === "*" ? markerElements : lists[name] ?? [];
      return { length: entries.length, item: (index) => entries[index] ?? null };
    }
  };
}

test("normalizes allowlisted signals, redacts URLs, ignores form values and deduplicates", () => {
  const page = fakeDocument({
    rootAttributes: { "ng-version": "17.2.0", "data-reactroot": "", "data-v-app": "" },
    bodyAttributes: { "data-sveltekit-preload-data": "hover" },
    ids: ["__next"],
    meta: [element({ name: "generator", content: " WordPress   6.7.1 " })],
    script: [
      element({ src: "https://cdn.example.test/assets/react.production.min.js?session=private#section" }),
      element({ src: "https://cdn.example.test/assets/react.production.min.js?session=private#section" })
    ],
    link: [element({ rel: "preload stylesheet", href: "/static/site.css?token=secret#theme" })]
  });

  const snapshot = signals.collectSignals(page);
  assert.equal(snapshot.schemaVersion, 1);
  assert.equal(snapshot.completeness, "limited");
  assert.deepEqual(snapshot.signals, [
    { kind: "document-marker", key: "attribute:data-reactroot", value: "present" },
    { kind: "document-marker", key: "attribute:data-v-app", value: "present" },
    { kind: "document-marker", key: "attribute:ng-version", value: "17.2.0" },
    { kind: "document-marker", key: "body:data-sveltekit-preload-data", value: "present" },
    { kind: "document-marker", key: "root-id", value: "__next" },
    { kind: "meta", key: "name:generator", value: "WordPress 6.7.1" },
    { kind: "script-resource", key: "src", value: "cdn.example.test/assets/react.production.min.js" },
    { kind: "stylesheet-resource", key: "href", value: "site.example/static/site.css" }
  ]);

  const serialized = JSON.stringify(snapshot);
  for (const prohibited of ["session=private", "token=secret", "#section", "form-value", "visible page copy"]) {
    assert.equal(serialized.includes(prohibited), false);
  }
  assert.equal(signals.isSignalSnapshot(snapshot), true);
});

test("produces a stable snapshot and safely drops opaque or unsupported references", () => {
  const page = fakeDocument({
    script: [
      element({ src: "/users/user-abc1234/private/app.js" }),
      element({ src: "data:text/javascript,alert(1)" })
    ]
  });
  const first = signals.collectSignals(page);
  const second = signals.collectSignals(page);
  assert.deepEqual(first, second);
  assert.equal(first.completeness, "limited");
  assert.deepEqual(first.signals, [{ kind: "script-resource", key: "src", value: "site.example/app.js" }]);
});

test("marks unavailable documents and over-budget scans instead of implying an empty inventory", () => {
  assert.deepEqual(signals.collectSignals({ documentElement: null }), {
    schemaVersion: 1,
    completeness: "unavailable",
    signals: []
  });

  let tick = 0;
  const timedOut = signals.collectSignals(fakeDocument({ script: [element({ src: "/assets/app.js" })] }), () => {
    tick += signals.SIGNAL_LIMITS.maxCollectionDurationMs;
    return tick;
  });
  assert.equal(timedOut.completeness, "limited");
});

test("enforces collection count and schema size boundaries", () => {
  const scripts = Array.from({ length: signals.SIGNAL_LIMITS.maxSignals + 2 }, (_, index) =>
    element({ src: `/assets/bundle${index}.js` }));
  const collected = signals.collectSignals(fakeDocument({ script: scripts }));
  assert.equal(collected.completeness, "limited");
  assert.ok(collected.signals.length <= signals.SIGNAL_LIMITS.maxSignals);

  const exactCount = Array.from({ length: signals.SIGNAL_LIMITS.maxSignals }, (_, index) => ({
    kind: "script-resource",
    key: "src",
    value: `host.example.test/assets/bundle${index}.js`
  }));
  assert.equal(signals.isSignalSnapshot({ schemaVersion: 1, completeness: "complete", signals: exactCount }), true);
  assert.equal(signals.isSignalSnapshot({ schemaVersion: 1, completeness: "limited", signals: [...exactCount, exactCount[0]] }), false);

  const maxValue = "a".repeat(signals.SIGNAL_LIMITS.maxValueLength);
  assert.equal(signals.isPageSignal({ kind: "meta", key: "name:generator", value: maxValue }), true);
  assert.equal(signals.isPageSignal({ kind: "meta", key: "name:generator", value: `${maxValue}a` }), false);
  assert.equal(signals.isPageSignal({ kind: "script-resource", key: "src", value: `host.example.test/${"a".repeat(signals.SIGNAL_LIMITS.maxValueLength)}` }), false);

  const largeValues = Array.from({ length: signals.SIGNAL_LIMITS.maxSignals }, (_, index) => ({
    kind: "script-resource",
    key: "src",
    value: `host.example.test/assets/${"a".repeat(105)}${index}.js`
  }));
  assert.equal(signals.isSignalSnapshot({ schemaVersion: 1, completeness: "limited", signals: largeValues }), false);

  const filename = (index) => `${`g${index}`.padEnd(signals.SIGNAL_LIMITS.maxPathSegmentLength - 3, "g")}.js`;
  const nearByteLimit = signals.collectSignals(fakeDocument({
    script: Array.from({ length: signals.SIGNAL_LIMITS.maxSignals }, (_, index) =>
      element({ src: `/assets/${filename(index)}` })),
    baseURI: "https://long-site-name.example.test/"
  }));
  assert.equal(nearByteLimit.completeness, "limited");
  assert.ok(new TextEncoder().encode(JSON.stringify(nearByteLimit)).byteLength <= signals.SIGNAL_LIMITS.maxSnapshotBytes);
  assert.ok(nearByteLimit.signals.length < signals.SIGNAL_LIMITS.maxSignals);
});

test("caps traversed metadata and resource elements", () => {
  const metadataElement = element({ name: "description", content: "not collected" });
  const exactMetadata = signals.collectSignals(fakeDocument({
    meta: Array.from({ length: signals.SIGNAL_LIMITS.maxMetadataElements }, () => metadataElement)
  }));
  const excessiveMetadata = signals.collectSignals(fakeDocument({
    meta: Array.from({ length: signals.SIGNAL_LIMITS.maxMetadataElements + 1 }, () => metadataElement)
  }));
  assert.equal(exactMetadata.completeness, "complete");
  assert.equal(excessiveMetadata.completeness, "limited");

  const scriptWithoutSource = element();
  const exactResources = signals.collectSignals(fakeDocument({
    script: Array.from({ length: signals.SIGNAL_LIMITS.maxResourceElementsPerKind }, () => scriptWithoutSource)
  }));
  const excessiveResources = signals.collectSignals(fakeDocument({
    script: Array.from({ length: signals.SIGNAL_LIMITS.maxResourceElementsPerKind + 1 }, () => scriptWithoutSource)
  }));
  assert.equal(exactResources.completeness, "complete");
  assert.equal(excessiveResources.completeness, "limited");
});

test("caps the DOM walk used for fixed framework marker detection", () => {
  const exact = signals.collectSignals(fakeDocument({
    extraElements: Array.from({ length: signals.SIGNAL_LIMITS.maxMarkerElements - 1 }, () => element())
  }));
  const excessive = signals.collectSignals(fakeDocument({
    extraElements: Array.from({ length: signals.SIGNAL_LIMITS.maxMarkerElements }, () => element())
  }));
  assert.equal(exact.completeness, "complete");
  assert.equal(excessive.completeness, "limited");
});

test("bounds retained static path segments and marks omitted path clues", () => {
  const reference = `/assets/${Array.from({ length: signals.SIGNAL_LIMITS.maxPathSegments + 1 }, () => "static").join("/")}/app.js`;
  const normalized = signals.normalizeResourceReference(reference, "https://site.example/");
  assert.equal(normalized.limited, true);
  assert.equal(normalized.value.split("/").length - 1, signals.SIGNAL_LIMITS.maxPathSegments);

  const maxSegment = `${"g".repeat(signals.SIGNAL_LIMITS.maxPathSegmentLength - 3)}.js`;
  assert.equal(signals.normalizeResourceReference(`/assets/${maxSegment}`, "https://site.example/").limited, false);
  assert.equal(signals.normalizeResourceReference(`/assets/${maxSegment}g`, "https://site.example/").limited, true);
});

test("rejects unsafe generator metadata and oversized resource references", () => {
  assert.deepEqual(signals.normalizeGeneratorValue("https://user.example/private"), { limited: true });
  assert.deepEqual(signals.normalizeGeneratorValue("<b>private</b>"), { limited: true });
  assert.equal(signals.normalizeResourceReference(`https://host.example/${"a".repeat(2049)}`, "https://site.example/").limited, true);
  assert.equal(signals.normalizeResourceReference("/assets/app.js", `https://${"a".repeat(2049)}.test/`).limited, true);
  assert.equal(signals.isSignalSnapshot({ schemaVersion: 1, completeness: "unavailable", signals: [{ kind: "meta", key: "name:generator", value: "CMS" }] }), false);
});

test("bounds metadata names and stylesheet relationship attributes before normalization", () => {
  const oversizedMetaName = element({ name: "x".repeat(signals.SIGNAL_LIMITS.maxMetadataNameLength + 1), content: "ignored" });
  const oversizedRel = element({ rel: "x".repeat(signals.SIGNAL_LIMITS.maxRelationLength + 1), href: "/assets/site.css" });
  const snapshot = signals.collectSignals(fakeDocument({ meta: [oversizedMetaName], link: [oversizedRel] }));
  assert.equal(snapshot.completeness, "limited");
  assert.deepEqual(snapshot.signals, []);
});
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/shared/protocol.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false
});
const protocolUrl = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;
const protocol = await import(protocolUrl);

test("accepts only a bounded scan request without page data", () => {
  assert.equal(protocol.isScanRequest({ type: "scan.request", requestId: "request_1", tabId: 3 }), true);
  assert.equal(protocol.isScanRequest({ type: "scan.request", requestId: "bad id", tabId: 3 }), false);
  assert.equal(protocol.isScanRequest({ type: "scan.request", requestId: "request_1", tabId: 3, url: "https://example.test" }), false);
  assert.equal(protocol.isScanRequest({ type: "scan.request", requestId: "request_1", tabId: -1 }), false);
});

test("correlates scan responses and rejects malformed or stale responses", () => {
  const success = {
    type: "scan.response",
    requestId: "request_1",
    ok: true,
    result: {
      status: "available",
      catalogVersion: "0.1.0",
      snapshotCompleteness: "complete",
      matchingCompleteness: "complete",
      detections: []
    }
  };
  assert.equal(protocol.isScanResponse(success, "request_1"), true);
  assert.equal(protocol.isScanResponse(success, "request_2"), false);
  assert.equal(protocol.isScanResponse({ ...success, result: { ...success.result, catalogVersion: "invalid" } }, "request_1"), false);
  assert.equal(protocol.isScanResponse({ type: "scan.response", requestId: "request_1", ok: false, error: "made-up" }, "request_1"), false);
});

test("maps restricted-page, timeout, and collector errors without exposing raw errors", () => {
  assert.equal(protocol.mapInjectionError(new Error("Cannot access a chrome:// URL")), "unsupported-page");
  assert.equal(protocol.mapInjectionError(new Error("Could not establish connection. Receiving end does not exist.")), "collector-unavailable");
  assert.equal(protocol.mapInjectionError(new Error("Collector timed out")), "collector-timeout");
  assert.equal(protocol.mapInjectionError(new Error("unexpected internal detail")), "injection-failed");
  assert.match(protocol.scanErrorMessage("injection-failed"), /Reload it and try again/);
});

test("recognizes restricted browser URLs without treating ordinary pages as restricted", () => {
  assert.equal(protocol.isUnsupportedPageUrl("chrome://settings"), true);
  assert.equal(protocol.isUnsupportedPageUrl("chrome-extension://abc/page.html"), true);
  assert.equal(protocol.isUnsupportedPageUrl("chrome-untrusted://new-tab-page/"), true);
  assert.equal(protocol.isUnsupportedPageUrl("file:///tmp/site.html"), true);
  assert.equal(protocol.isUnsupportedPageUrl("https://example.test"), false);
  assert.equal(protocol.isUnsupportedPageUrl(undefined), false);
});

test("validates collector responses against the active request", () => {
  const response = {
    type: "collector.collect.response",
    requestId: "request_1",
    snapshot: { schemaVersion: 1, completeness: "complete", signals: [] }
  };
  assert.equal(protocol.isCollectorResponse(response, "request_1"), true);
  assert.equal(protocol.isCollectorResponse(response, "request_2"), false);
  assert.equal(protocol.isCollectorResponse({ ...response, snapshot: { schemaVersion: 2, completeness: "complete", signals: [] } }, "request_1"), false);
});

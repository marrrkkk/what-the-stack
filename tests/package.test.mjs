import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

test("build emits a loadable MV3 shell with only the planned permissions", () => {
  const manifest = JSON.parse(readFileSync("dist/manifest.json", "utf8"));

  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["activeTab", "scripting", "storage", "alarms"]);
  assert.deepEqual(manifest.host_permissions, ["https://marrrkkk.github.io/what-the-stack/*"]);
  assert.equal(manifest.optional_permissions, undefined);
  assert.deepEqual(manifest.background, { service_worker: "service-worker.js", type: "module" });
  assert.equal(manifest.action.default_popup, "popup.html");

  for (const file of ["service-worker.js", "collector.js", "popup.js", "popup.html", "popup.css"]) {
    assert.equal(existsSync(`dist/${file}`), true, `missing dist/${file}`);
  }
});

test("packaged popup uses external scripts and has no inline executable code", () => {
  const html = readFileSync("dist/popup.html", "utf8");
  assert.match(html, /<script src="popup\.js"><\/script>/);
  assert.doesNotMatch(html, /<script>(?!\s*<\/script>)[\s\S]*?<\/script>/i);
});

test("packaged collector has no network or persistent-storage APIs", () => {
  const collector = readFileSync("dist/collector.js", "utf8");
  assert.doesNotMatch(collector, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/);
  assert.doesNotMatch(collector, /chrome\.storage/);
});

test("catalog publisher workflow limits its signing secret to the main-branch build job", () => {
  const workflow = readFileSync(".github/workflows/publish-catalog.yml", "utf8");
  const deployJob = workflow.split("  deploy-pages:")[1];

  assert.match(workflow, /if: github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /environment: catalog-publisher/);
  assert.match(workflow, /CATALOG_SIGNING_PRIVATE_KEY: \$\{\{ secrets\.CATALOG_SIGNING_PRIVATE_KEY \}\}/);
  assert.match(workflow, /pages: write/);
  assert.match(workflow, /id-token: write/);
  assert.ok(deployJob);
  assert.doesNotMatch(deployJob, /CATALOG_SIGNING_PRIVATE_KEY|secrets\./);
});

test("popup exposes keyboard/status semantics, local assets, and readable contrast", () => {
  const html = readFileSync("dist/popup.html", "utf8");
  const css = readFileSync("dist/popup.css", "utf8");
  const popupScript = readFileSync("dist/popup.js", "utf8");

  assert.match(html, /name="viewport" content="width=device-width, initial-scale=1"/);
  assert.match(html, /id="scan-button"[^>]*aria-label=/);
  assert.match(html, /id="scan-button"[^>]*disabled/);
  assert.match(html, /id="scan-status"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /Preparing the local scan control/);
  assert.match(html, /signed catalog refresh contacts GitHub Pages at most daily and sends no page data/);
  assert.match(html, /id="results-panel"[^>]*aria-labelledby="results-heading"/);
  assert.doesNotMatch(html, /<(?:script|link)[^>]+https?:\/\//i);
  assert.doesNotMatch(css, /@import|https?:\/\//i);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /\.scan-button\s*\{[^}]*min-height:\s*48px/s);
  assert.match(css, /\.evidence-disclosure__summary\s*\{[^}]*min-height:\s*44px/s);
  assert.doesNotMatch(popupScript, /\.innerHTML\s*=/);

  assert.match(css, /color-scheme:\s*light dark/);
  const parseTokens = (value) => Object.fromEntries([...value.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6});/gi)].map((match) => [match[1], match[2]]));
  const darkStart = css.indexOf("@media (prefers-color-scheme: dark)");
  assert.notEqual(darkStart, -1);
  const lightTokens = parseTokens(css.slice(0, darkStart));
  const darkTokens = { ...lightTokens, ...parseTokens(css.slice(darkStart)) };
  const luminance = (hex) => {
    const channels = hex.slice(1).match(/.{2}/g).map((channel) => parseInt(channel, 16) / 255);
    const linear = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  const contrast = (foreground, background) => {
    const values = [luminance(foreground), luminance(background)].sort((left, right) => right - left);
    return (values[0] + 0.05) / (values[1] + 0.05);
  };

  for (const [theme, tokens] of [["light", lightTokens], ["dark", darkTokens]]) {
    for (const [foreground, background] of [
      [tokens.ink, tokens.paper],
      [tokens.ink, tokens.surface],
      [tokens.muted, tokens.paper],
      [tokens.muted, tokens.surface],
      [tokens["signal-dark"], tokens.surface],
      [tokens.inferred, tokens.surface],
      [tokens.inferred, tokens["inferred-surface"]],
      [tokens.caution, tokens.surface],
      [tokens.caution, tokens["caution-surface"]],
      [tokens.error, tokens.paper],
      [tokens.error, tokens["error-surface"]],
      [tokens["action-text"], tokens["action-bg"]],
      [tokens["action-text"], tokens["action-hover"]],
      [tokens["signal-dark"], tokens["mark-surface"]]
    ]) {
      assert.ok(contrast(foreground, background) >= 4.5, `${theme}: ${foreground} on ${background} must meet 4.5:1`);
    }
    assert.ok(contrast(tokens.line, tokens.paper) >= 3, `${theme}: dividers must remain visible`);
    assert.ok(contrast(tokens.amber, tokens.paper) >= 3, `${theme}: focus indicator must remain visible`);
  }
});
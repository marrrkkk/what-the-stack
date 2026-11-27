import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const extensionPath = join(projectRoot, "dist");
const fixture = readFileSync(join(projectRoot, "tests", "fixtures", "signal-page.html"));

function findChrome() {
  const candidates = process.env.CHROME_PATH
    ? [process.env.CHROME_PATH]
    : process.platform === "win32"
      ? [
          join(process.env.PROGRAMFILES ?? "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
          join(process.env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
          join(process.env.LOCALAPPDATA ?? "", "Google", "Chrome", "Application", "chrome.exe")
        ]
      : process.platform === "darwin"
        ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
        : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];

  const chromePath = candidates.find((candidate) => candidate && existsSync(candidate));
  if (!chromePath) throw new Error("Chrome was not found. Set CHROME_PATH to a Chrome executable.");
  return chromePath;
}

function createCdpClient(processHandle) {
  const incoming = processHandle.stdio[4];
  const outgoing = processHandle.stdio[3];
  if (!incoming || !outgoing) throw new Error("Chrome did not create its remote-debugging pipes.");

  incoming.setEncoding("utf8");
  let buffer = "";
  let nextId = 0;
  const pending = new Map();

  incoming.on("data", (chunk) => {
    buffer += chunk;
    let boundary;
    while ((boundary = buffer.indexOf("\0")) !== -1) {
      const frame = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 1);
      if (!frame) continue;

      let message;
      try {
        message = JSON.parse(frame);
      } catch {
        continue;
      }

      if (message.id === undefined) continue;
      const request = pending.get(message.id);
      if (!request) continue;
      pending.delete(message.id);
      clearTimeout(request.timer);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result ?? {});
    }
  });

  processHandle.once("exit", () => {
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(new Error("Chrome exited before responding to the smoke test."));
    }
    pending.clear();
  });

  return (method, params = {}, sessionId) => new Promise((resolvePromise, rejectPromise) => {
    const id = ++nextId;
    const timer = setTimeout(() => {
      pending.delete(id);
      rejectPromise(new Error(`Chrome did not respond to ${method}.`));
    }, 10000);
    pending.set(id, { resolve: resolvePromise, reject: rejectPromise, timer });
    outgoing.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
}

const delay = (milliseconds) => new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));

async function main() {
  if (!existsSync(join(extensionPath, "manifest.json"))) {
    throw new Error("Built extension was not found. Run npm run build first.");
  }
  const chromePath = findChrome();

  const server = createServer((_request, response) => {
    const requestPath = new URL(_request.url ?? "/", "http://127.0.0.1").pathname;
    if (requestPath.endsWith(".js")) {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
      response.end("// local fixture asset");
    } else if (requestPath.endsWith(".css")) {
      response.writeHead(200, { "content-type": "text/css; charset=utf-8", "cache-control": "no-store" });
      response.end("/* local fixture stylesheet */");
    } else {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      response.end(fixture);
    }
  });
  await new Promise((resolvePromise, rejectPromise) => {
    server.once("error", rejectPromise);
    server.listen(0, "127.0.0.1", resolvePromise);
  });

  const profilePath = await mkdtemp(join(tmpdir(), "signal-stack-chrome-"));
  const child = spawn(chromePath, [
    `--user-data-dir=${profilePath}`,
    "--remote-debugging-pipe",
    "--enable-unsafe-extension-debugging",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-sync",
    "about:blank"
  ], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"], windowsHide: true });
  let chromeLog = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { chromeLog = `${chromeLog}${chunk}`.slice(-4000); });
  const exited = new Promise((resolvePromise) => child.once("exit", resolvePromise));
  let send;
  let stage = "Chrome startup";

  try {
    send = createCdpClient(child);
    const loaded = await send("Extensions.loadUnpacked", { path: extensionPath });
    const extensionId = loaded.id;
    if (typeof extensionId !== "string" || !/^[a-p]{32}$/.test(extensionId)) {
      throw new Error("Chrome did not return a valid extension ID.");
    }
    console.log(`Chrome registered the unpacked extension (${extensionId}).`);

    stage = "create and activate local fixture tab";
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("The local fixture server did not start.");
    const fixtureUrl = `http://127.0.0.1:${address.port}/`;
    const fixturePage = await send("Target.createTarget", { url: fixtureUrl });
    await send("Target.activateTarget", { targetId: fixturePage.targetId });
    let fixtureTab;
    let tabTargets = [];
    for (let attempt = 0; attempt < 30 && !fixtureTab; attempt += 1) {
      const tabs = await send("Target.getTargets", { filter: [{ type: "tab", exclude: false }] });
      tabTargets = tabs.targetInfos?.filter((target) => target.type === "tab") ?? [];
      fixtureTab = tabTargets.find((target) => target.url === fixtureUrl);
      if (!fixtureTab) await delay(100);
    }
    if (!fixtureTab) {
      throw new Error(`Chrome did not expose the fixture URL as a tab target: ${JSON.stringify(tabTargets.map(({ targetId, url }) => ({ targetId, url })))}`);
    }
    console.log(`Chrome fixture tab target: ${fixtureTab.targetId}`);
    await send("Extensions.triggerAction", { id: extensionId, targetId: fixtureTab.targetId });

    stage = "open scan popup";
    let popupTarget;
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    for (let attempt = 0; attempt < 30 && !popupTarget; attempt += 1) {
      const targets = await send("Target.getTargets");
      popupTarget = targets.targetInfos?.find((target) => target.url === popupUrl);
      if (!popupTarget) await delay(100);
    }
    if (!popupTarget) throw new Error("Chrome registered the extension but did not open its action popup.");

    stage = "wait for scan control";
    const attached = await send("Target.attachToTarget", { targetId: popupTarget.targetId, flatten: true });
    let buttonReady = false;
    for (let attempt = 0; attempt < 30 && !buttonReady; attempt += 1) {
      const probe = await send("Runtime.evaluate", {
        expression: "(() => { const button = document.querySelector('#scan-button'); const status = document.querySelector('#scan-status'); return Boolean(button && !button.disabled && status?.textContent?.startsWith('Ready to scan')); })()",
        returnByValue: true
      }, attached.sessionId);
      buttonReady = probe.result?.value === true;
      if (!buttonReady) await delay(100);
    }
    if (!buttonReady) throw new Error("The extension popup did not render its scan control.");

    stage = "click scan control";
    const click = await send("Runtime.evaluate", {
      expression: "(() => { const button = document.querySelector('#scan-button'); if (!button) return 'missing'; button.click(); return 'clicked'; })()",
      returnByValue: true
    }, attached.sessionId);
    if (click.result?.value !== "clicked") throw new Error("The popup scan control did not load.");

    stage = "wait for scan result";
    let resultText = "";
    let scanMetrics;
    for (let attempt = 0; attempt < 40 && !resultText.includes("5 matches · 4 observed · 1 inferred"); attempt += 1) {
      await delay(100);
      const result = await send("Runtime.evaluate", {
        expression: "(() => { const root = document.querySelector('#results-content'); return JSON.stringify({ results: root?.textContent ?? '', status: document.querySelector('#scan-status')?.textContent ?? '', detections: root?.querySelectorAll('.detection').length ?? 0, direct: root?.querySelectorAll('.detection--direct').length ?? 0, inferred: root?.querySelectorAll('.detection--inferred').length ?? 0, version: root?.querySelector('.detection__version')?.textContent?.trim() ?? '', evidence: root?.querySelectorAll('.evidence-disclosure').length ?? 0, firstDisclosureOpen: root?.querySelector('.evidence-disclosure')?.open ?? false }); })()",
        returnByValue: true
      }, attached.sessionId);
      scanMetrics = JSON.parse(result.result?.value ?? "{}");
      resultText = `${scanMetrics.results ?? ""} ${scanMetrics.status ?? ""}`.trim();
    }
    if (!resultText.includes("5 matches · 4 observed · 1 inferred")) {
      throw new Error(`The active-tab scan did not complete successfully. Popup reported: ${resultText || "no result"}`);
    }
    if (!resultText.includes("Partial page snapshot: some observations were redacted or skipped")) {
      throw new Error("The popup did not disclose that fixture query and fragment clues were redacted.");
    }
    if (scanMetrics.detections !== 5 || scanMetrics.direct !== 4 || scanMetrics.inferred !== 1) {
      throw new Error("The popup did not separate the expected direct and inferred results.");
    }
    if (scanMetrics.version !== "6.7.1" || scanMetrics.evidence !== 5 || scanMetrics.firstDisclosureOpen) {
      throw new Error("The popup did not render the supported version and collapsed evidence disclosures.");
    }
    if (!resultText.includes("From Next.js") || resultText.includes("do-not-collect") || resultText.includes("form-secret") || resultText.includes("secret-token")) {
      throw new Error("The popup exposed a value that the collector should omit.");
    }

    await send("Runtime.evaluate", {
      expression: "document.querySelector('.evidence-disclosure__summary').focus()",
      returnByValue: true
    }, attached.sessionId);
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32 }, attached.sessionId);
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 }, attached.sessionId);
    const keyboardDisclosure = await send("Runtime.evaluate", {
      expression: "document.querySelector('.evidence-disclosure').open",
      returnByValue: true
    }, attached.sessionId);
    if (keyboardDisclosure.result?.value !== true) throw new Error("The evidence disclosure did not open with the keyboard.");

    await send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "dark" }]
    }, attached.sessionId);
    const darkMode = await send("Runtime.evaluate", {
      expression: "JSON.stringify({ dark: matchMedia('(prefers-color-scheme: dark)').matches, background: getComputedStyle(document.body).backgroundColor, viewportWidth: window.innerWidth, bodyClientWidth: document.body.clientWidth, bodyScrollWidth: document.body.scrollWidth, noHorizontalOverflow: document.body.scrollWidth <= document.body.clientWidth })",
      returnByValue: true
    }, attached.sessionId);
    const darkMetrics = JSON.parse(darkMode.result?.value ?? "{}");
    if (!darkMetrics.dark || darkMetrics.background !== "rgb(20, 33, 37)" || !darkMetrics.noHorizontalOverflow) {
      throw new Error(`The popup dark theme or compact layout did not pass its browser check: ${JSON.stringify(darkMetrics)}`);
    }
    await send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "light" }]
    }, attached.sessionId);
    console.log("Chrome rendered five matches, supported versions, keyboard evidence, and the dark theme without horizontal overflow.");

    stage = "close scan popup and open restricted page";
    await send("Target.closeTarget", { targetId: popupTarget.targetId });
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const targets = await send("Target.getTargets");
      if (!targets.targetInfos?.some((target) => target.url === popupUrl)) break;
      await delay(100);
    }
    const restrictedPage = await send("Target.createTarget", { url: "chrome://settings/" });
    await send("Target.activateTarget", { targetId: restrictedPage.targetId });
    const restrictedTabs = await send("Target.getTargets", { filter: [{ type: "tab", exclude: false }] });
    const restrictedTab = restrictedTabs.targetInfos?.find((target) => target.type === "tab" && target.embedderData?.tabActive === true)
      ?? restrictedTabs.targetInfos?.filter((target) => target.type === "tab").at(-1);
    if (!restrictedTab) throw new Error("Chrome did not expose a tab target for the restricted-page check.");
    await send("Extensions.triggerAction", { id: extensionId, targetId: restrictedTab.targetId });

    stage = "open restricted-page popup";
    let restrictedPopup;
    for (let attempt = 0; attempt < 30 && !restrictedPopup; attempt += 1) {
      const targets = await send("Target.getTargets");
      restrictedPopup = targets.targetInfos?.find((target) => target.url === popupUrl);
      if (!restrictedPopup) await delay(100);
    }
    if (!restrictedPopup) throw new Error("The action popup did not open on the restricted browser page.");

    stage = "wait for restricted-page scan control";
    const restrictedSession = await send("Target.attachToTarget", { targetId: restrictedPopup.targetId, flatten: true });
    let restrictedButtonReady = false;
    for (let attempt = 0; attempt < 30 && !restrictedButtonReady; attempt += 1) {
      const probe = await send("Runtime.evaluate", {
        expression: "(() => { const button = document.querySelector('#scan-button'); const status = document.querySelector('#scan-status'); return Boolean(button && !button.disabled && status?.textContent?.startsWith('Ready to scan')); })()",
        returnByValue: true
      }, restrictedSession.sessionId);
      restrictedButtonReady = probe.result?.value === true;
      if (!restrictedButtonReady) await delay(100);
    }
    if (!restrictedButtonReady) throw new Error("The restricted-page popup did not render its scan control.");

    stage = "click restricted-page scan control";
    await send("Runtime.evaluate", {
      expression: "document.querySelector('#scan-button').click()",
      returnByValue: true
    }, restrictedSession.sessionId);
    stage = "wait for restricted-page error";
    let restrictedError = "";
    for (let attempt = 0; attempt < 40 && !restrictedError; attempt += 1) {
      await delay(100);
      const result = await send("Runtime.evaluate", {
        expression: "document.querySelector('#scan-status')?.textContent ?? ''",
        returnByValue: true
      }, restrictedSession.sessionId);
      if (result.result?.value?.includes("does not allow inspection")) restrictedError = result.result.value;
    }
    if (!restrictedError) throw new Error("The restricted browser page did not produce its explanatory error state.");
    console.log("Chrome displayed the unsupported-page state for chrome://settings/.");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`${stage}: ${detail}${chromeLog ? `\nChrome log: ${chromeLog}` : ""}`);
  } finally {
    try { await send?.("Browser.close"); } catch { /* The browser may already have exited. */ }
    await Promise.race([exited, delay(2500)]);
    if (child.exitCode === null) child.kill();
    await new Promise((resolvePromise) => server.close(resolvePromise));
    await rm(profilePath, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
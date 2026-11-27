import assert from "node:assert/strict";
import { sign, generateKeyPairSync } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { build } from "esbuild";

async function loadEntry(entryPoint) {
  const { outputFiles } = await build({
    entryPoints: [entryPoint],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false
  });
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;
  return import(moduleUrl);
}

const updates = await loadEntry("src/catalog/updates.ts");
const updater = await loadEntry("src/background/catalog-updater.ts");
const baseline = JSON.parse(readFileSync("src/catalog/baseline.json", "utf8"));
const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "der" }
});
const publicKeyBase64 = publicKey.toString("base64");

function makeSignedCatalog(version, mutate = () => undefined) {
  const catalog = structuredClone(baseline);
  catalog.catalogVersion = version;
  mutate(catalog);
  const payload = Buffer.from(JSON.stringify(catalog));
  const signature = sign("sha256", payload, { key: privateKey, dsaEncoding: "ieee-p1363" });
  return {
    payload,
    signature: {
      algorithm: "ECDSA-P256-SHA256",
      catalogVersion: version,
      signature: signature.toString("base64")
    }
  };
}

function makeStorage(initial = {}) {
  const state = structuredClone(initial);
  return {
    state,
    failWrites: false,
    async get(key) {
      return { [key]: state[key] };
    },
    async set(items) {
      if (this.failWrites) throw new Error("storage unavailable");
      Object.assign(state, structuredClone(items));
    }
  };
}

function response(bytes, contentType = "application/json") {
  return new Response(bytes, { headers: { "content-type": contentType } });
}

function makeFetcher(signed, options = {}) {
  const requests = [];
  const fetcher = async (input, init) => {
    const url = String(input);
    requests.push({ url, init });
    if (options.reject) throw new Error("network unavailable");
    if (options.waitForAbort) {
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      });
    }
    if (url === updater.CATALOG_URL) {
      return options.payloadResponse ?? response(signed.payload, options.payloadContentType);
    }
    if (url === updater.CATALOG_SIGNATURE_URL) {
      return options.signatureResponse ?? response(JSON.stringify(signed.signature));
    }
    throw new Error(`Unexpected catalog URL: ${url}`);
  };
  return { fetcher, requests };
}

test("verifies signed catalog bytes and rejects tampering, malformed rules, and version mismatch", async () => {
  const signed = makeSignedCatalog("0.1.1");
  const valid = await updates.verifyCatalogPayload(signed.payload, signed.signature, publicKeyBase64);
  assert.equal(valid.valid, true);
  assert.equal(valid.catalog.catalogVersion, "0.1.1");

  const tampered = Uint8Array.from(signed.payload);
  tampered[tampered.length - 2] ^= 1;
  assert.equal((await updates.verifyCatalogPayload(tampered, signed.signature, publicKeyBase64)).valid, false);

  const invalidRules = makeSignedCatalog("0.1.1", (catalog) => {
    catalog.technologies[0].rules[0].operator = "eval";
  });
  assert.equal((await updates.verifyCatalogPayload(invalidRules.payload, invalidRules.signature, publicKeyBase64)).valid, false);

  assert.equal((await updates.verifyCatalogPayload(signed.payload, { ...signed.signature, catalogVersion: "0.1.2" }, publicKeyBase64)).valid, false);
  assert.equal((await updates.verifyCatalogPayload(new Uint8Array(updates.MAX_CATALOG_BYTES + 1), signed.signature, publicKeyBase64)).valid, false);
  assert.equal((await updates.verifyCatalogPayload(Buffer.from("\uFEFF{}"), signed.signature, publicKeyBase64)).valid, false);
});

test("the packaged pinned key is a valid verifier and does not trust another signing key", async () => {
  const signed = makeSignedCatalog("0.1.1");
  const result = await updates.verifyCatalogPayload(signed.payload, signed.signature);
  assert.deepEqual(result, { valid: false, reason: "signature-verification-failed" });
});

test("compares bounded numeric catalog versions without accepting ambiguous spellings", () => {
  assert.equal(updates.compareCatalogVersions("1.10.0", "1.9.99"), 1);
  assert.equal(updates.compareCatalogVersions("0.1.0", "0.1.0"), 0);
  assert.equal(updates.compareCatalogVersions("01.1.0", "1.1.0"), undefined);
  assert.equal(updates.compareCatalogVersions("1.1000000000.0", "1.1.0"), undefined);
});

test("refresh uses only the fixed data endpoints and activates a fully verified newer catalog", async () => {
  const signed = makeSignedCatalog("0.1.1");
  const storage = makeStorage();
  const { fetcher, requests } = makeFetcher(signed);

  const result = await updater.refreshCatalog(storage, baseline, fetcher, publicKeyBase64);
  assert.deepEqual(result, { status: "updated", catalogVersion: "0.1.1" });
  assert.deepEqual(requests.map(({ url }) => url).sort(), [updater.CATALOG_SIGNATURE_URL, updater.CATALOG_URL].sort());
  for (const { url, init } of requests) {
    assert.equal(new URL(url).search, "");
    assert.equal(init.method, "GET");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(init.referrerPolicy, "no-referrer");
    assert.deepEqual(Object.fromEntries(new Headers(init.headers)), { accept: "application/json" });
    assert.equal(init.body, undefined);
  }

  const active = await updates.loadActiveCatalog(storage, baseline, publicKeyBase64);
  assert.equal(active.catalogVersion, "0.1.1");
});

test("keeps the last-known-good catalog after downgrade, invalid response, timeout, or storage failure", async () => {
  const latest = makeSignedCatalog("0.1.2");
  const prior = makeSignedCatalog("0.1.1");
  const storage = makeStorage();
  await updates.storeSignedCatalog(storage, prior.payload, prior.signature);

  const downgrade = makeFetcher(makeSignedCatalog("0.1.0"));
  assert.deepEqual(await updater.refreshCatalog(storage, baseline, downgrade.fetcher, publicKeyBase64), {
    status: "rejected",
    reason: "catalog-downgrade"
  });
  assert.equal((await updates.loadActiveCatalog(storage, baseline, publicKeyBase64)).catalogVersion, "0.1.1");

  const invalidContent = makeFetcher(latest, { payloadContentType: "text/html" });
  assert.deepEqual(await updater.refreshCatalog(storage, baseline, invalidContent.fetcher, publicKeyBase64), { status: "unavailable" });
  assert.equal((await updates.loadActiveCatalog(storage, baseline, publicKeyBase64)).catalogVersion, "0.1.1");

  const timeout = makeFetcher(latest, { waitForAbort: true });
  assert.deepEqual(await updater.refreshCatalog(storage, baseline, timeout.fetcher, publicKeyBase64, 10), { status: "unavailable" });
  assert.equal((await updates.loadActiveCatalog(storage, baseline, publicKeyBase64)).catalogVersion, "0.1.1");

  storage.failWrites = true;
  const valid = makeFetcher(latest);
  assert.deepEqual(await updater.refreshCatalog(storage, baseline, valid.fetcher, publicKeyBase64), { status: "unavailable" });
  assert.equal((await updates.loadActiveCatalog(storage, baseline, publicKeyBase64)).catalogVersion, "0.1.1");
});

test("ignores equal revisions and rejects oversized and unavailable responses without changing storage", async () => {
  const storage = makeStorage();
  const same = makeFetcher(makeSignedCatalog("0.1.0"));
  assert.deepEqual(await updater.refreshCatalog(storage, baseline, same.fetcher, publicKeyBase64), {
    status: "unchanged",
    catalogVersion: "0.1.0"
  });
  assert.deepEqual(storage.state, {});

  const oversized = makeFetcher(makeSignedCatalog("0.1.1"), {
    payloadResponse: new Response(new Uint8Array(updates.MAX_CATALOG_BYTES + 1), {
      headers: { "content-type": "application/json" }
    })
  });
  assert.deepEqual(await updater.refreshCatalog(storage, baseline, oversized.fetcher, publicKeyBase64), { status: "unavailable" });

  const unavailable = makeFetcher(makeSignedCatalog("0.1.1"), { reject: true });
  assert.deepEqual(await updater.refreshCatalog(storage, baseline, unavailable.fetcher, publicKeyBase64), { status: "unavailable" });
  assert.deepEqual(storage.state, {});
});

test("throttles refresh attempts to a persisted 24-hour interval", async () => {
  const signed = makeSignedCatalog("0.1.1");
  const storage = makeStorage();
  const first = makeFetcher(signed);
  const start = 1_800_000_000_000;
  assert.deepEqual(await updater.refreshCatalogIfDue(storage, baseline, first.fetcher, publicKeyBase64, start), {
    status: "updated",
    catalogVersion: "0.1.1"
  });
  assert.equal(first.requests.length, 2);

  const early = makeFetcher(signed);
  assert.deepEqual(await updater.refreshCatalogIfDue(
    storage,
    baseline,
    early.fetcher,
    publicKeyBase64,
    start + updater.CATALOG_REFRESH_INTERVAL_MS - 1
  ), { status: "throttled" });
  assert.equal(early.requests.length, 0);

  const due = makeFetcher(signed);
  assert.deepEqual(await updater.refreshCatalogIfDue(
    storage,
    baseline,
    due.fetcher,
    publicKeyBase64,
    start + updater.CATALOG_REFRESH_INTERVAL_MS
  ), { status: "unchanged", catalogVersion: "0.1.1" });
  assert.equal(due.requests.length, 2);
});

test("falls back to the packaged catalog when persisted data is corrupt or storage cannot be read", async () => {
  const corrupt = makeStorage({ signedCatalog: { payloadBase64: "not-base64", signature: {} } });
  assert.equal((await updates.loadActiveCatalog(corrupt, baseline, publicKeyBase64)).catalogVersion, baseline.catalogVersion);

  const failing = { async get() { throw new Error("storage unavailable"); }, async set() {} };
  assert.equal((await updates.loadActiveCatalog(failing, baseline, publicKeyBase64)).catalogVersion, baseline.catalogVersion);
});

test("publisher emits only the validated catalog and its verifiable detached signature", async () => {
  const outputDirectory = await mkdtemp(join(tmpdir(), "signal-stack-catalog-test-"));
  try {
    execFileSync(process.execPath, ["scripts/publish-catalog.mjs", outputDirectory], {
      env: { ...process.env, CATALOG_SIGNING_PRIVATE_KEY: privateKey },
      stdio: "pipe"
    });

    const catalogBytes = readFileSync(join(outputDirectory, "catalog", "catalog.json"));
    const signature = JSON.parse(readFileSync(join(outputDirectory, "catalog", "catalog.sig.json"), "utf8"));
    const verified = await updates.verifyCatalogPayload(catalogBytes, signature, publicKeyBase64);
    assert.equal(verified.valid, true);
    assert.equal(readFileSync(join(outputDirectory, "index.html"), "utf8").includes("<script"), false);
    assert.equal(readFileSync(join(outputDirectory, ".nojekyll"), "utf8"), "");
  } finally {
    await rm(outputDirectory, { recursive: true, force: true });
  }
});
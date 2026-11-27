import { createPrivateKey, sign } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { build } from "esbuild";

const signingKeyPem = process.env.CATALOG_SIGNING_PRIVATE_KEY;
if (!signingKeyPem) throw new Error("CATALOG_SIGNING_PRIVATE_KEY is required to publish a catalog.");

const signingKey = createPrivateKey(signingKeyPem);
if (signingKey.asymmetricKeyType !== "ec" || signingKey.asymmetricKeyDetails?.namedCurve !== "prime256v1") {
  throw new Error("The catalog signing key must use the P-256 curve.");
}
delete process.env.CATALOG_SIGNING_PRIVATE_KEY;

const payload = await readFile("src/catalog/baseline.json");
const catalog = JSON.parse(payload.toString("utf8"));
const { outputFiles } = await build({
  entryPoints: ["src/catalog/schema.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false
});
const schemaUrl = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;
const { validateCatalog } = await import(schemaUrl);
const validation = validateCatalog(catalog);
if (!validation.valid) throw new Error(`Catalog validation failed: ${validation.reason}`);

const signature = sign("sha256", payload, { key: signingKey, dsaEncoding: "ieee-p1363" });
const signatureDocument = Buffer.from(`${JSON.stringify({
  algorithm: "ECDSA-P256-SHA256",
  catalogVersion: validation.catalog.catalogVersion,
  signature: signature.toString("base64")
})}\n`);

const outputDirectory = resolve(process.argv[2] ?? "catalog-site");
const catalogDirectory = join(outputDirectory, "catalog");
await mkdir(catalogDirectory, { recursive: true });
await Promise.all([
  writeFile(join(outputDirectory, ".nojekyll"), ""),
  writeFile(join(outputDirectory, "index.html"), "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>Signal / Stack catalog</title><p>Signed, data-only technology catalog.</p></html>\n"),
  writeFile(join(catalogDirectory, "catalog.json"), payload),
  writeFile(join(catalogDirectory, "catalog.sig.json"), signatureDocument)
]);

console.log(`Prepared signed catalog ${validation.catalog.catalogVersion} for GitHub Pages.`);
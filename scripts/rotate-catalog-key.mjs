import { generateKeyPairSync } from "node:crypto";
import { spawnSync } from "node:child_process";

if (process.argv[2] !== "--confirm-rotate") {
  throw new Error("Pass --confirm-rotate to replace the GitHub catalog signing secret.");
}

const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "der" }
});

const result = spawnSync("gh", [
  "secret",
  "set",
  "CATALOG_SIGNING_PRIVATE_KEY",
  "--repo",
  "marrrkkk/what-the-stack",
  "--env",
  "catalog-publisher"
], { input: privateKey, encoding: "utf8", stdio: ["pipe", "ignore", "pipe"] });

if (result.error || result.status !== 0) {
  throw new Error(result.stderr || "Unable to store the catalog publisher key; no public key was emitted.");
}

process.stdout.write(`${publicKey.toString("base64")}\n`);
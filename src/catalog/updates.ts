import { validateCatalog, type Catalog, type CatalogValidation } from "./schema";

export const CATALOG_STORAGE_KEY = "signedCatalog";
export const MAX_CATALOG_BYTES = 256 * 1024;
export const CATALOG_PUBLIC_KEY_SPKI_BASE64 = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEzt1RsTuf9IsvUfbyoJvJ6bXPoGQQixXhO6jw04gwDmTf+DuSRHLGo/BgZiB1Z4GANaD5j35u+rgEKGaEEwYOQg==";

export interface CatalogSignature {
  algorithm: "ECDSA-P256-SHA256";
  catalogVersion: string;
  signature: string;
}

export interface CatalogStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export type CatalogVerification =
  | { valid: true; catalog: Catalog; signature: CatalogSignature }
  | { valid: false; reason: string };

export function compareCatalogVersions(left: string, right: string): number | undefined {
  const versionPattern = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
  const leftParts = versionPattern.exec(left);
  const rightParts = versionPattern.exec(right);
  if (!leftParts || !rightParts) return undefined;

  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(leftParts[index]) - Number(rightParts[index]);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}

export function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

function decodeBase64(value: string, expectedLength?: number): Uint8Array | undefined {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) return undefined;
  try {
    const binary = atob(value);
    if (expectedLength !== undefined && binary.length !== expectedLength) return undefined;
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return encodeBase64(bytes) === value ? bytes : undefined;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSignature(value: unknown): CatalogSignature | undefined {
  if (!isRecord(value)) return undefined;
  const keys = Object.keys(value);
  if (keys.length !== 3 || !keys.every((key) => ["algorithm", "catalogVersion", "signature"].includes(key))) return undefined;
  if (value.algorithm !== "ECDSA-P256-SHA256"
    || typeof value.catalogVersion !== "string"
    || compareCatalogVersions(value.catalogVersion, value.catalogVersion) !== 0
    || typeof value.signature !== "string"
    || !decodeBase64(value.signature, 64)) {
    return undefined;
  }
  return value as unknown as CatalogSignature;
}

function hasUtf8Bom(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

export async function verifyCatalogPayload(
  payload: Uint8Array,
  signatureValue: unknown,
  publicKeyBase64 = CATALOG_PUBLIC_KEY_SPKI_BASE64
): Promise<CatalogVerification> {
  if (payload.length === 0 || payload.length > MAX_CATALOG_BYTES || hasUtf8Bom(payload)) {
    return { valid: false, reason: "invalid-payload-size-or-encoding" };
  }

  const signature = parseSignature(signatureValue);
  const publicKeyBytes = decodeBase64(publicKeyBase64);
  if (!signature || !publicKeyBytes) return { valid: false, reason: "invalid-signature-envelope" };

  let text: string;
  let rawCatalog: unknown;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(payload);
    rawCatalog = JSON.parse(text);
  } catch {
    return { valid: false, reason: "invalid-catalog-json" };
  }

  const validation: CatalogValidation = validateCatalog(rawCatalog);
  if (!validation.valid) return { valid: false, reason: validation.reason };
  if (signature.catalogVersion !== validation.catalog.catalogVersion) {
    return { valid: false, reason: "signature-version-mismatch" };
  }

  try {
    const key = await crypto.subtle.importKey(
      "spki",
      toArrayBuffer(publicKeyBytes),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    const validSignature = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      toArrayBuffer(decodeBase64(signature.signature, 64)!),
      toArrayBuffer(payload)
    );
    return validSignature
      ? { valid: true, catalog: validation.catalog, signature }
      : { valid: false, reason: "signature-verification-failed" };
  } catch {
    return { valid: false, reason: "signature-verification-failed" };
  }
}

export async function loadActiveCatalog(
  storage: CatalogStorage,
  packagedCatalog: Catalog,
  publicKeyBase64 = CATALOG_PUBLIC_KEY_SPKI_BASE64
): Promise<Catalog> {
  try {
    const stored = (await storage.get(CATALOG_STORAGE_KEY))[CATALOG_STORAGE_KEY];
    if (!isRecord(stored) || Object.keys(stored).length !== 2
      || typeof stored.payloadBase64 !== "string" || typeof stored.signature !== "object") {
      return packagedCatalog;
    }

    const payload = decodeBase64(stored.payloadBase64);
    if (!payload) return packagedCatalog;
    const verified = await verifyCatalogPayload(payload, stored.signature, publicKeyBase64);
    if (!verified.valid) return packagedCatalog;
    return compareCatalogVersions(verified.catalog.catalogVersion, packagedCatalog.catalogVersion)! > 0
      ? verified.catalog
      : packagedCatalog;
  } catch {
    return packagedCatalog;
  }
}

export async function storeSignedCatalog(
  storage: CatalogStorage,
  payload: Uint8Array,
  signature: CatalogSignature
): Promise<void> {
  await storage.set({
    [CATALOG_STORAGE_KEY]: {
      payloadBase64: encodeBase64(payload),
      signature
    }
  });
}
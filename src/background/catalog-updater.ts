import { validateCatalog, type Catalog } from "../catalog/schema";
import {
  compareCatalogVersions,
  loadActiveCatalog,
  storeSignedCatalog,
  verifyCatalogPayload,
  type CatalogSignature,
  type CatalogStorage
} from "../catalog/updates";

export const CATALOG_URL = "https://marrrkkk.github.io/what-the-stack/catalog/catalog.json";
export const CATALOG_SIGNATURE_URL = "https://marrrkkk.github.io/what-the-stack/catalog/catalog.sig.json";
export const CATALOG_FETCH_TIMEOUT_MS = 8000;
export const CATALOG_SIGNATURE_MAX_BYTES = 2048;
export const CATALOG_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const CATALOG_LAST_ATTEMPT_KEY = "catalogLastAttemptAt";

export type CatalogFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export type CatalogRefreshResult =
  | { status: "updated"; catalogVersion: string }
  | { status: "unchanged"; catalogVersion: string }
  | { status: "rejected"; reason: string }
  | { status: "throttled" }
  | { status: "unavailable" };

function parseSignature(bytes: Uint8Array): CatalogSignature | undefined {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const signature: unknown = JSON.parse(text);
    if (typeof signature !== "object" || signature === null || Array.isArray(signature)) return undefined;
    const record = signature as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.length !== 3 || !keys.every((key) => ["algorithm", "catalogVersion", "signature"].includes(key))) return undefined;
    if (record.algorithm !== "ECDSA-P256-SHA256" || typeof record.catalogVersion !== "string" || typeof record.signature !== "string") {
      return undefined;
    }
    return record as unknown as CatalogSignature;
  } catch {
    return undefined;
  }
}

async function readBoundedJsonResponse(response: Response, expectedUrl: string, maximumBytes: number): Promise<Uint8Array | undefined> {
  if (!response.ok || response.redirected || (response.url !== "" && response.url !== expectedUrl)) return undefined;
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") return undefined;

  const contentLength = response.headers.get("content-length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > maximumBytes)) return undefined;

  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.length <= maximumBytes ? bytes : undefined;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalLength += value.length;
      if (totalLength > maximumBytes) {
        await reader.cancel();
        return undefined;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

async function fetchBounded(fetcher: CatalogFetch, url: string, signal: AbortSignal, maximumBytes: number): Promise<Uint8Array | undefined> {
  const response = await fetcher(url, {
    method: "GET",
    mode: "cors",
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
    headers: { Accept: "application/json" },
    signal
  });
  return readBoundedJsonResponse(response, url, maximumBytes);
}

export async function refreshCatalog(
  storage: CatalogStorage,
  packagedCatalogValue: unknown,
  fetcher: CatalogFetch = fetch,
  publicKeyBase64?: string,
  timeoutMs = CATALOG_FETCH_TIMEOUT_MS
): Promise<CatalogRefreshResult> {
  const packagedValidation = validateCatalog(packagedCatalogValue);
  if (!packagedValidation.valid) return { status: "rejected", reason: "invalid-packaged-catalog" };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const [payload, signatureBytes] = await Promise.all([
      fetchBounded(fetcher, CATALOG_URL, controller.signal, 256 * 1024),
      fetchBounded(fetcher, CATALOG_SIGNATURE_URL, controller.signal, CATALOG_SIGNATURE_MAX_BYTES)
    ]);
    if (!payload || !signatureBytes) return { status: "unavailable" };

    const signature = parseSignature(signatureBytes);
    if (!signature) return { status: "rejected", reason: "invalid-signature-envelope" };
    const candidate = await verifyCatalogPayload(payload, signature, publicKeyBase64);
    if (!candidate.valid) return { status: "rejected", reason: candidate.reason };

    const activeCatalog = await loadActiveCatalog(storage, packagedValidation.catalog, publicKeyBase64);
    const versionOrder = compareCatalogVersions(candidate.catalog.catalogVersion, activeCatalog.catalogVersion);
    if (versionOrder === undefined || versionOrder < 0) return { status: "rejected", reason: "catalog-downgrade" };
    if (versionOrder === 0) return { status: "unchanged", catalogVersion: activeCatalog.catalogVersion };

    await storeSignedCatalog(storage, payload, candidate.signature);
    return { status: "updated", catalogVersion: candidate.catalog.catalogVersion };
  } catch {
    return { status: "unavailable" };
  } finally {
    clearTimeout(timeout);
  }
}

export async function refreshCatalogIfDue(
  storage: CatalogStorage,
  packagedCatalogValue: unknown,
  fetcher: CatalogFetch = fetch,
  publicKeyBase64?: string,
  now = Date.now()
): Promise<CatalogRefreshResult> {
  if (!Number.isSafeInteger(now) || now < 1) return { status: "unavailable" };
  try {
    const lastAttempt = (await storage.get(CATALOG_LAST_ATTEMPT_KEY))[CATALOG_LAST_ATTEMPT_KEY];
    if (typeof lastAttempt === "number" && Number.isSafeInteger(lastAttempt) && lastAttempt > 0
      && lastAttempt <= now + CATALOG_REFRESH_INTERVAL_MS && now - lastAttempt < CATALOG_REFRESH_INTERVAL_MS) {
      return { status: "throttled" };
    }
    await storage.set({ [CATALOG_LAST_ATTEMPT_KEY]: now });
  } catch {
    return { status: "unavailable" };
  }
  return refreshCatalog(storage, packagedCatalogValue, fetcher, publicKeyBase64);
}

export async function getActiveCatalog(storage: CatalogStorage, packagedCatalog: Catalog): Promise<Catalog> {
  return loadActiveCatalog(storage, packagedCatalog);
}
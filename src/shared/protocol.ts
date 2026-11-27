import { isMatchResult, type MatchResult } from "../results/schema";
import { isSignalSnapshot, type SignalSnapshot } from "../signals/schema";

export const SCAN_REQUEST = "scan.request" as const;
export const SCAN_RESPONSE = "scan.response" as const;
export const COLLECTOR_REQUEST = "collector.collect.request" as const;
export const COLLECTOR_RESPONSE = "collector.collect.response" as const;

export type ScanFailure =
  | "no-active-tab"
  | "tab-changed"
  | "unsupported-page"
  | "injection-failed"
  | "collector-timeout"
  | "collector-unavailable"
  | "invalid-response";

export interface ScanRequest {
  type: typeof SCAN_REQUEST;
  requestId: string;
  tabId: number;
}

export interface CollectorRequest {
  type: typeof COLLECTOR_REQUEST;
  requestId: string;
}

export type ScanResponse =
  | {
      type: typeof SCAN_RESPONSE;
      requestId: string;
      ok: true;
      result: MatchResult;
    }
  | {
      type: typeof SCAN_RESPONSE;
      requestId: string;
      ok: false;
      error: ScanFailure;
    };

export interface CollectorResponse {
  type: typeof COLLECTOR_RESPONSE;
  requestId: string;
  snapshot: SignalSnapshot;
}

const failureCodes: readonly ScanFailure[] = [
  "no-active-tab",
  "tab-changed",
  "unsupported-page",
  "injection-failed",
  "collector-timeout",
  "collector-unavailable",
  "invalid-response"
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

export function isScanRequest(value: unknown): value is ScanRequest {
  if (!isRecord(value) || !hasOnlyKeys(value, ["type", "requestId", "tabId"])) return false;
  return value.type === SCAN_REQUEST
    && typeof value.requestId === "string"
    && /^[A-Za-z0-9_-]{1,80}$/.test(value.requestId)
    && Number.isInteger(value.tabId)
    && Number(value.tabId) >= 0;
}

export function isCollectorRequest(value: unknown): value is CollectorRequest {
  if (!isRecord(value) || !hasOnlyKeys(value, ["type", "requestId"])) return false;
  return value.type === COLLECTOR_REQUEST
    && typeof value.requestId === "string"
    && /^[A-Za-z0-9_-]{1,80}$/.test(value.requestId);
}

export function isCollectorResponse(value: unknown, requestId: string): value is CollectorResponse {
  if (!isRecord(value) || !hasOnlyKeys(value, ["type", "requestId", "snapshot"])) return false;
  return value.type === COLLECTOR_RESPONSE
    && value.requestId === requestId
    && isSignalSnapshot(value.snapshot);
}

export function isScanResponse(value: unknown, requestId: string): value is ScanResponse {
  if (!isRecord(value) || !hasOnlyKeys(value, ["type", "requestId", "ok", "result", "error"])) return false;
  if (value.type !== SCAN_RESPONSE || value.requestId !== requestId) return false;
  if (value.ok === true) {
    return isMatchResult(value.result)
      && value.error === undefined;
  }
  return value.ok === false
    && typeof value.error === "string"
    && failureCodes.includes(value.error as ScanFailure)
    && value.result === undefined;
}

export function isUnsupportedPageUrl(url: string | undefined): boolean {
  if (!url) return false;
  return /^(?:chrome|chrome-untrusted|chrome-extension|chrome-search|edge|about|devtools|view-source|file|data|blob):/i.test(url);
}

export function mapInjectionError(error: unknown): ScanFailure {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (/cannot access (?:a )?(?:chrome|chrome-untrusted|chrome-extension|chrome-search|edge|about|devtools):/i.test(message)
    || /cannot access contents of url/i.test(message)) {
    return "unsupported-page";
  }
  if (/collector timed out/i.test(message)) return "collector-timeout";
  if (/receiving end does not exist|could not establish connection/i.test(message)) {
    return "collector-unavailable";
  }
  return "injection-failed";
}

export function scanErrorMessage(error: ScanFailure): string {
  switch (error) {
    case "no-active-tab":
      return "No active tab is available to inspect.";
    case "tab-changed":
      return "The active tab changed. Reopen this panel and try again.";
    case "unsupported-page":
      return "Chrome does not allow inspection of this page. Try a regular website.";
    case "injection-failed":
      return "The page could not be inspected. Reload it and try again.";
    case "collector-timeout":
      return "The page snapshot took too long. Reload the page and try again.";
    case "collector-unavailable":
      return "The local scan component did not respond. Reload the page and try again.";
    case "invalid-response":
      return "The scan returned an unexpected response. Try again.";
  }
}
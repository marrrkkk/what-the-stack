import {
  COLLECTOR_REQUEST,
  SCAN_RESPONSE,
  isCollectorResponse,
  isScanRequest,
  isUnsupportedPageUrl,
  mapInjectionError,
  type ScanFailure,
  type ScanRequest,
  type ScanResponse
} from "../shared/protocol";
import packagedCatalog from "../catalog/baseline.json";
import { validateCatalog } from "../catalog/schema";
import { matchValidatedSignals } from "../matcher/matcher";
import { getActiveCatalog, refreshCatalogIfDue } from "./catalog-updater";

const packagedCatalogValidation = validateCatalog(packagedCatalog);
if (!packagedCatalogValidation.valid) throw new Error("The packaged technology catalog is invalid.");
const validatedPackagedCatalog = packagedCatalogValidation.catalog;
const CATALOG_REFRESH_ALARM = "catalog-refresh";
let catalogRefresh: Promise<unknown> | undefined;

function refreshCatalogInBackground(): void {
  if (catalogRefresh) return;
  catalogRefresh = refreshCatalogIfDue(chrome.storage.local, validatedPackagedCatalog)
    .catch(() => undefined)
    .finally(() => {
      catalogRefresh = undefined;
    });
}

async function ensureCatalogRefreshAlarm(): Promise<void> {
  try {
    const alarm = await chrome.alarms.get(CATALOG_REFRESH_ALARM);
    if (!alarm) {
      await chrome.alarms.create(CATALOG_REFRESH_ALARM, { delayInMinutes: 1, periodInMinutes: 1440 });
    }
  } catch {
    return;
  }
}

function failure(requestId: string, error: ScanFailure): ScanResponse {
  return { type: SCAN_RESPONSE, requestId, ok: false, error };
}

async function handleScan(request: ScanRequest): Promise<ScanResponse> {
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (activeTab?.id === undefined) return failure(request.requestId, "no-active-tab");
  if (activeTab.id !== request.tabId) return failure(request.requestId, "tab-changed");
  if (isUnsupportedPageUrl(activeTab.url)) return failure(request.requestId, "unsupported-page");

  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: request.tabId, frameIds: [0] },
      files: ["collector.js"]
    });
    if (!injection?.documentId) return failure(request.requestId, "collector-unavailable");

    let timeout: ReturnType<typeof setTimeout> | undefined;
    let response: unknown;
    try {
      response = await Promise.race([
        chrome.tabs.sendMessage(
          request.tabId,
          { type: COLLECTOR_REQUEST, requestId: request.requestId },
          { documentId: injection.documentId }
        ),
        new Promise<never>((_resolve, reject) => {
          timeout = setTimeout(() => reject(new Error("Collector timed out")), 2000);
        })
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }

    if (!isCollectorResponse(response, request.requestId)) {
      return failure(request.requestId, "invalid-response");
    }

    const activeCatalogValidation = validateCatalog(
      await getActiveCatalog(chrome.storage.local, validatedPackagedCatalog)
    );
    return {
      type: SCAN_RESPONSE,
      requestId: request.requestId,
      ok: true,
      result: matchValidatedSignals(response.snapshot, activeCatalogValidation)
    };
  } catch (error) {
    return failure(request.requestId, mapInjectionError(error));
  }
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!isScanRequest(message)) return false;
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL("popup.html")) return false;

  void handleScan(message).then(sendResponse).catch(() => {
    sendResponse(failure(message.requestId, "injection-failed"));
  });
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  void ensureCatalogRefreshAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  void ensureCatalogRefreshAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CATALOG_REFRESH_ALARM) refreshCatalogInBackground();
});
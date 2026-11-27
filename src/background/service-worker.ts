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

const packagedCatalogValidation = validateCatalog(packagedCatalog);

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

    return {
      type: SCAN_RESPONSE,
      requestId: request.requestId,
      ok: true,
      result: matchValidatedSignals(response.snapshot, packagedCatalogValidation)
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
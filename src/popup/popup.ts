import {
  SCAN_REQUEST,
  isScanResponse,
  scanErrorMessage,
  type ScanFailure,
  type ScanRequest
} from "../shared/protocol";
import { renderMatchResult } from "./results-view";

const scanButton = document.querySelector<HTMLButtonElement>("#scan-button");
const scanLabel = scanButton?.querySelector<HTMLSpanElement>("span");
const scanStatus = document.querySelector<HTMLParagraphElement>("#scan-status");
const resultsPanel = document.querySelector<HTMLElement>("#results-panel");
const resultsContent = document.querySelector<HTMLElement>("#results-content");

if (!scanButton || !scanLabel || !scanStatus || !resultsPanel || !resultsContent) {
  throw new Error("Popup markup is incomplete.");
}

const scanControl = scanButton;
const scanButtonLabel = scanLabel;
const statusRegion = scanStatus;
const resultPanel = resultsPanel;
const resultContent = resultsContent;

function showStatus(message: string, state: "ready" | "error"): void {
  statusRegion.dataset.state = state;
  statusRegion.textContent = message;
}

function showFailure(error: ScanFailure): void {
  resultPanel.hidden = true;
  resultContent.replaceChildren();
  showStatus(scanErrorMessage(error), "error");
}

async function requestScan(): Promise<void> {
  scanControl.disabled = true;
  scanControl.setAttribute("aria-busy", "true");
  scanButtonLabel.textContent = "Scanning…";
  statusRegion.dataset.state = "scanning";
  statusRegion.textContent = "Checking the active tab locally…";
  resultPanel.hidden = true;
  resultContent.replaceChildren();

  try {
    const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (activeTab?.id === undefined) {
      showFailure("no-active-tab");
      return;
    }

    const request: ScanRequest = {
      type: SCAN_REQUEST,
      requestId: crypto.randomUUID(),
      tabId: activeTab.id
    };
    const response: unknown = await chrome.runtime.sendMessage(request);

    if (!isScanResponse(response, request.requestId)) {
      showFailure("invalid-response");
      return;
    }
    if (!response.ok) {
      showFailure(response.error);
      return;
    }

    renderMatchResult(response.result, resultContent);
    resultPanel.hidden = false;
    showStatus(
      response.result.status === "unavailable"
        ? "The scan finished, but local matching was unavailable."
        : "Scan complete. Review each match and its evidence below.",
      response.result.status === "unavailable" ? "error" : "ready"
    );
  } catch {
    showFailure("injection-failed");
  } finally {
    scanControl.disabled = false;
    scanControl.removeAttribute("aria-busy");
    scanButtonLabel.textContent = "Scan this tab";
  }
}

scanControl.addEventListener("click", () => {
  void requestScan();
});
scanControl.disabled = false;
showStatus("Ready to scan the active tab. Page evidence stays local.", "ready");
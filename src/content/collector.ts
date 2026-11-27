import {
  COLLECTOR_RESPONSE,
  isCollectorRequest,
  type CollectorResponse
} from "../shared/protocol";
import { collectSignals } from "../signals/normalize";
import { unavailableSnapshot } from "../signals/schema";

const collectorState = globalThis as typeof globalThis & { __signalStackCollectorInstalled?: boolean };

if (!collectorState.__signalStackCollectorInstalled) {
  collectorState.__signalStackCollectorInstalled = true;

  chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    if (!isCollectorRequest(message)) return false;

    let response: CollectorResponse;
    try {
      response = {
        type: COLLECTOR_RESPONSE,
        requestId: message.requestId,
        snapshot: collectSignals(document)
      };
    } catch {
      response = {
        type: COLLECTOR_RESPONSE,
        requestId: message.requestId,
        snapshot: unavailableSnapshot()
      };
    }
    sendResponse(response);
    return false;
  });
}
type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  timeoutId: number;
};

type BridgeMessage =
  | {
      channel: "modal-openchamber-bridge";
      requestId: string;
      ok: true;
      result: unknown;
    }
  | {
      channel: "modal-openchamber-bridge";
      requestId: string;
      ok: false;
      error: string;
    };

export type OpenChamberHostEvent = {
  channel: "modal-openchamber-event";
  event: "pane-wheel";
  deltaX: number;
  deltaY: number;
  shiftKey: boolean;
};

const BRIDGE_CHANNEL = "modal-openchamber-bridge";
const HOST_EVENT_CHANNEL = "modal-openchamber-event";
const REQUEST_TIMEOUT_MS = 15_000;

let openChamberWebview: ElectrobunWebviewElement | null = null;
let openChamberReady = false;
let requestCounter = 0;
const pendingRequests = new Map<string, PendingRequest>();
const hostEventListeners = new Set<(event: OpenChamberHostEvent) => void>();

function isBridgeMessage(value: unknown): value is BridgeMessage {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<BridgeMessage>;
  return (
    candidate.channel === BRIDGE_CHANNEL &&
    typeof candidate.requestId === "string" &&
    typeof candidate.ok === "boolean"
  );
}

function isHostEventMessage(value: unknown): value is OpenChamberHostEvent {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<OpenChamberHostEvent>;
  return (
    candidate.channel === HOST_EVENT_CHANNEL &&
    candidate.event === "pane-wheel" &&
    typeof candidate.deltaX === "number" &&
    typeof candidate.deltaY === "number" &&
    typeof candidate.shiftKey === "boolean"
  );
}

function escapeForTemplateLiteral(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/`/g, "\\`")
    .replace(/\$\{/g, "\\${");
}

function createRequestId(): string {
  requestCounter += 1;
  return `openchamber-${Date.now()}-${requestCounter}`;
}

function rejectAllPending(message: string): void {
  const requests = Array.from(pendingRequests.values());
  pendingRequests.clear();

  requests.forEach(({ reject, timeoutId }) => {
    window.clearTimeout(timeoutId);
    reject(new Error(message));
  });
}

function handleHostMessage(event: CustomEvent<unknown>): void {
  const detail = event.detail;
  let message: unknown = detail;
  if (typeof detail === "string") {
    try {
      message = JSON.parse(detail);
    } catch {
      return;
    }
  }

  if (!isBridgeMessage(message)) {
    if (isHostEventMessage(message)) {
      hostEventListeners.forEach((listener) => {
        listener(message);
      });
    }
    return;
  }

  const pending = pendingRequests.get(message.requestId);
  if (!pending) {
    return;
  }

  pendingRequests.delete(message.requestId);
  window.clearTimeout(pending.timeoutId);

  if (message.ok) {
    pending.resolve(message.result);
    return;
  }

  pending.reject(new Error(message.error));
}

export function addOpenChamberHostEventListener(
  listener: (event: OpenChamberHostEvent) => void,
): () => void {
  hostEventListeners.add(listener);
  return () => {
    hostEventListeners.delete(listener);
  };
}

export function isOpenChamberWebviewSupported(): boolean {
  return (
    typeof customElements !== "undefined" &&
    Boolean(customElements.get("electrobun-webview"))
  );
}

export function registerOpenChamberWebview(
  webview: ElectrobunWebviewElement,
): void {
  if (openChamberWebview === webview) {
    return;
  }

  if (openChamberWebview) {
    openChamberWebview.off("host-message", handleHostMessage);
  }

  rejectAllPending("OpenChamber webview was replaced.");
  openChamberWebview = webview;
  openChamberReady = false;
  openChamberWebview.on("host-message", handleHostMessage);
}

export function markOpenChamberReady(): void {
  openChamberReady = true;
}

export function clearOpenChamberWebview(): void {
  if (openChamberWebview) {
    openChamberWebview.off("host-message", handleHostMessage);
  }

  openChamberWebview = null;
  openChamberReady = false;
  rejectAllPending("OpenChamber webview is no longer available.");
}

export async function runOpenChamberJs<T = unknown>(
  source: string,
): Promise<T> {
  if (!openChamberWebview) {
    throw new Error("OpenChamber webview is not available.");
  }

  if (!openChamberReady) {
    throw new Error("OpenChamber webview is not ready yet.");
  }

  const requestId = createRequestId();
  const escapedSource = escapeForTemplateLiteral(source);

  const script = `
(() => {
  const requestId = ${JSON.stringify(requestId)};
  const send = (payload) => {
    if (typeof window.__electrobunSendToHost !== "function") {
      throw new Error("Electrobun host bridge is unavailable.");
    }
    window.__electrobunSendToHost(payload);
  };
  const serialize = (value) => {
    if (value === undefined) {
      return null;
    }
    return JSON.parse(JSON.stringify(value));
  };
  const finish = (message) => send(message);
  Promise.resolve()
    .then(() => {
      const runner = new Function(\`
        "use strict";
        return (async () => {
${escapedSource}
        })();
      \`);
      return runner();
    })
    .then((result) => {
      finish({
        channel: ${JSON.stringify(BRIDGE_CHANNEL)},
        requestId,
        ok: true,
        result: serialize(result),
      });
    })
    .catch((error) => {
      finish({
        channel: ${JSON.stringify(BRIDGE_CHANNEL)},
        requestId,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });
})();
`;

  return new Promise<T>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error("OpenChamber JS execution timed out."));
    }, REQUEST_TIMEOUT_MS);

    pendingRequests.set(requestId, {
      resolve: (value) => resolve(value as T),
      reject,
      timeoutId,
    });

    try {
      openChamberWebview.executeJavascript(script);
    } catch (error) {
      window.clearTimeout(timeoutId);
      pendingRequests.delete(requestId);
      reject(error);
    }
  });
}

type ElectrobunInternalBridge = {
  postMessage: (message: string) => void;
};

type SyncControllerLike = {
  forceSync: () => void;
  stop: () => void;
};

type PatchedElectrobunWebviewElement = ElectrobunWebviewElement & {
  webviewId: number | null;
  _sync?: SyncControllerLike | null;
  maskSelectors?: Set<string>;
};

const PATCH_FLAG = "__modalElectrobunCefDpiPatchApplied__";
const LOOP_INTERVAL_MS = 100;

function getBridge(): ElectrobunInternalBridge | null {
  const candidate = (window as typeof window & {
    __electrobunInternalBridge?: ElectrobunInternalBridge;
  }).__electrobunInternalBridge;
  return candidate ?? null;
}

function postElectrobunMessage(id: string, payload: unknown) {
  const bridge = getBridge();
  if (!bridge) {
    return false;
  }

  bridge.postMessage(
    JSON.stringify([
      JSON.stringify({
        type: "message",
        id,
        payload,
      }),
    ]),
  );

  return true;
}

function getMasks(element: PatchedElectrobunWebviewElement) {
  const rect = element.getBoundingClientRect();
  const masks: Array<{ x: number; y: number; width: number; height: number }> = [];
  const selectors = element.maskSelectors ?? new Set<string>();

  selectors.forEach((selector) => {
    try {
      document.querySelectorAll(selector).forEach((node) => {
        const maskRect = node.getBoundingClientRect();
        masks.push({
          x: maskRect.x - rect.x,
          y: maskRect.y - rect.y,
          width: maskRect.width,
          height: maskRect.height,
        });
      });
    } catch {
      // Ignore invalid selectors owned by the host app.
    }
  });

  return masks;
}

function sendScaledResize(element: PatchedElectrobunWebviewElement) {
  if (element.webviewId === null) {
    return;
  }

  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    return;
  }

  const scale = window.devicePixelRatio || 1;
  const shouldScale = element.renderer === "cef" && scale !== 1;
  const frame = shouldScale
    ? {
        x: rect.x * scale,
        y: rect.y * scale,
        width: rect.width * scale,
        height: rect.height * scale,
      }
    : {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      };

  void postElectrobunMessage("webviewTagResize", {
    id: element.webviewId,
    frame,
    masks: JSON.stringify(getMasks(element)),
  });
}

export function syncElectrobunWebviewPreload(
  element: PatchedElectrobunWebviewElement,
  preload: string,
) {
  if (!preload) {
    return false;
  }

  element.preload = preload;

  if (element.webviewId === null) {
    return false;
  }

  return postElectrobunMessage("webviewTagUpdatePreload", {
    id: element.webviewId,
    preload,
  });
}

function patchElectrobunWebviewPrototype() {
  const ctor = customElements.get("electrobun-webview") as
    | { prototype?: Record<string, unknown> }
    | undefined;
  if (!ctor?.prototype) {
    return;
  }

  const proto = ctor.prototype as Record<string, unknown>;
  if (proto[PATCH_FLAG]) {
    return;
  }

  const originalSetupObservers = proto.setupObservers as
    | ((this: PatchedElectrobunWebviewElement) => void)
    | undefined;

  proto.setupObservers = function setupObserversPatched(
    this: PatchedElectrobunWebviewElement,
  ) {
    originalSetupObservers?.call(this);

    this._sync?.stop();

    let lastRect = { x: -1, y: -1, width: -1, height: -1 };
    let resizeObserver: ResizeObserver | null = null;
    let loopTimer: number | null = null;

    const sync = (force = false) => {
      const rect = this.getBoundingClientRect();
      const nextRect = {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      };

      if (!force) {
        const unchanged =
          nextRect.x === lastRect.x &&
          nextRect.y === lastRect.y &&
          nextRect.width === lastRect.width &&
          nextRect.height === lastRect.height;
        if (unchanged) {
          return;
        }
      }

      lastRect = nextRect;
      sendScaledResize(this);
    };

    const tick = () => {
      sync();
      loopTimer = window.setTimeout(tick, LOOP_INTERVAL_MS);
    };

    resizeObserver = new ResizeObserver(() => {
      sync(true);
    });
    resizeObserver.observe(this);
    window.addEventListener("resize", sync, { passive: true });
    tick();

    this._sync = {
      forceSync: () => {
        sync(true);
      },
      stop: () => {
        resizeObserver?.disconnect();
        resizeObserver = null;
        if (loopTimer !== null) {
          window.clearTimeout(loopTimer);
          loopTimer = null;
        }
        window.removeEventListener("resize", sync);
      },
    };
  };

  proto[PATCH_FLAG] = true;
}

if (typeof window !== "undefined" && typeof customElements !== "undefined") {
  void customElements.whenDefined("electrobun-webview").then(() => {
    patchElectrobunWebviewPrototype();
  });
}


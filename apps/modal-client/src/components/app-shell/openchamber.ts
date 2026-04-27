import { runtimeConfig } from "@/lib/runtime-config";

export const OPENCHAMBER_PANE_BACKGROUND = "#f2f7fa";

export function getOpenChamberBaseUrl(): string {
  return runtimeConfig.OPENCHAMBER_URL.trim() || "http://127.0.0.1:39200";
}

export function buildOpenChamberEmbedUrl(baseUrl: string): string {
  const url = new URL(baseUrl);
  url.searchParams.set("ocPanel", "workspace");
  url.searchParams.set("hosted", "1");
  url.searchParams.set("parentOrigin", window.location.origin);
  return url.toString();
}

export function buildOpenChamberPreloadScript(baseUrl: string): string {
  const localOrigin = new URL(baseUrl).origin;

  return `
(() => {
  const HIDE_BUTTON_TEXTS = ["Add action"];
  const HIDE_STYLE_ID = "modal-openchamber-preload-style";
  const HIDE_STYLE = \`
    button:has(.header-open-label) {
      display: none !important;
    }
  \`;

  const installShellFlags = () => {
    try {
      window.__OPENCHAMBER_ELECTRON__ = { runtime: "electron" };
      window.__OPENCHAMBER_LOCAL_ORIGIN__ = ${JSON.stringify(localOrigin)};
    } catch {}
  };

  const normalizeText = (value) => value.replace(/\\s+/g, " ").trim();

  const ensureHideStyle = () => {
    if (!document.head) {
      return;
    }

    let style = document.getElementById(HIDE_STYLE_ID);
    if (style instanceof HTMLStyleElement) {
      return;
    }

    style = document.createElement("style");
    style.id = HIDE_STYLE_ID;
    style.textContent = HIDE_STYLE;
    document.head.appendChild(style);
  };

  const hideAddActionButtons = () => {
    const labels = Array.from(document.querySelectorAll(".header-open-label"));

    labels.forEach((labelNode) => {
      if (!(labelNode instanceof HTMLElement)) {
        return;
      }

      const label = normalizeText(labelNode.innerText || labelNode.textContent || "");
      if (!HIDE_BUTTON_TEXTS.includes(label)) {
        return;
      }

      const button = labelNode.closest("button");
      if (!(button instanceof HTMLElement)) {
        return;
      }

      button.style.display = "none";
      button.dataset.modalHidden = "add-action";
    });
  };

  const installAddActionHider = () => {
    ensureHideStyle();
    hideAddActionButtons();

    window.__MODAL_OC_PRELOAD_OBSERVER__?.disconnect?.();

    const root = document.body || document.documentElement;
    if (!root) {
      return;
    }

    const observer = new MutationObserver(() => {
      ensureHideStyle();
      hideAddActionButtons();
    });

    observer.observe(root, { childList: true, subtree: true });
    window.__MODAL_OC_PRELOAD_OBSERVER__ = observer;
  };

  const patchRuntimeApis = (value) => {
    if (!value || typeof value !== "object") {
      return value;
    }

    const candidate = value;
    if (candidate.runtime && typeof candidate.runtime === "object") {
      candidate.runtime.isDesktop = true;
      if (candidate.runtime.platform === "web") {
        candidate.runtime.platform = "desktop";
      }
    }

    return candidate;
  };

  installShellFlags();

  let runtimeApisValue = patchRuntimeApis(window.__OPENCHAMBER_RUNTIME_APIS__);

  Object.defineProperty(window, "__OPENCHAMBER_RUNTIME_APIS__", {
    configurable: true,
    get() {
      return runtimeApisValue;
    },
    set(value) {
      runtimeApisValue = patchRuntimeApis(value);
      installShellFlags();
    },
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", installAddActionHider, {
      once: true,
    });
  } else {
    installAddActionHider();
  }

  window.requestAnimationFrame(() => {
    installAddActionHider();
  });
})();
`;
}

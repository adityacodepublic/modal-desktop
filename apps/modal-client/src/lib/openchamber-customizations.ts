import { runOpenChamberJs } from "./openchamber-bridge";

const OPENCHAMBER_PANE_BACKGROUND = "#f2f7fa";

const HIDE_SELECTORS = [
  "[data-testid='install-app-button']",
  "[data-testid='download-app-button']",
  "[aria-label='Install OpenChamber']",
];

const TEXT_REPLACEMENTS: Array<{ selector: string; text: string }> = [
  { selector: "[data-testid='app-title']", text: "Modal Workspace" },
];

const LOGO_REPLACEMENTS: Array<{ selector: string; src: string; alt?: string }> = [
  {
    selector: "img[alt='OpenChamber']",
    src: "/icons/icon-192x192.png",
    alt: "Modal Workspace",
  },
];

const STYLE_OVERRIDES = `
  html,
  body,
  #root {
    width: 100% !important;
    min-width: 0 !important;
    max-width: none !important;
    min-height: 100% !important;
    margin: 0 !important;
    padding: 0 !important;
    background: ${OPENCHAMBER_PANE_BACKGROUND} !important;
  }

  body {
    text-align: initial !important;
  }

  [data-testid='install-app-button'],
  [data-testid='download-app-button'] {
    display: none !important;
  }
`;

function buildCustomizationScript(): string {
  const hideSelectors = JSON.stringify(HIDE_SELECTORS);
  const textReplacements = JSON.stringify(TEXT_REPLACEMENTS);
  const logoReplacements = JSON.stringify(LOGO_REPLACEMENTS);
  const styleOverrides = JSON.stringify(STYLE_OVERRIDES);

  return `
const HIDE_SELECTORS = ${hideSelectors};
const TEXT_REPLACEMENTS = ${textReplacements};
const LOGO_REPLACEMENTS = ${logoReplacements};
const STYLE_OVERRIDES = ${styleOverrides};
const HOST_EVENT_CHANNEL = "modal-openchamber-event";

const applyMutations = () => {
  for (const selector of HIDE_SELECTORS) {
    document.querySelectorAll(selector).forEach((node) => {
      if (node instanceof HTMLElement) {
        node.style.display = "none";
      }
    });
  }

  for (const replacement of TEXT_REPLACEMENTS) {
    const node = document.querySelector(replacement.selector);
    if (node instanceof HTMLElement) {
      node.textContent = replacement.text;
    }
  }

  for (const replacement of LOGO_REPLACEMENTS) {
    const node = document.querySelector(replacement.selector);
    if (node instanceof HTMLImageElement) {
      node.src = replacement.src;
      if (replacement.alt) {
        node.alt = replacement.alt;
      }
    }
  }
};

if (document.head && document.body) {
  let style = document.getElementById("modal-openchamber-customizations");
  if (!(style instanceof HTMLStyleElement)) {
    style = document.createElement("style");
    style.id = "modal-openchamber-customizations";
    style.textContent = STYLE_OVERRIDES;
    document.head.appendChild(style);
  }

  applyMutations();

  const win = window;
  win.__modalOpenChamberObserver__?.disconnect();
  win.__modalOpenChamberPaneWheelCleanup__?.();

  const observer = new MutationObserver(() => {
    applyMutations();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  win.__modalOpenChamberObserver__ = observer;

  const handlePaneWheel = (event) => {
    const hasHorizontalIntent =
      Math.abs(event.deltaX) > 0 ||
      (event.shiftKey && Math.abs(event.deltaY) > 0);
    if (!hasHorizontalIntent) {
      return;
    }

    if (typeof win.__electrobunSendToHost === "function") {
      event.preventDefault();
      win.__electrobunSendToHost({
        channel: HOST_EVENT_CHANNEL,
        event: "pane-wheel",
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        shiftKey: event.shiftKey,
      });
    }
  };

  document.addEventListener("wheel", handlePaneWheel, { passive: false });
  win.__modalOpenChamberPaneWheelCleanup__ = () => {
    document.removeEventListener("wheel", handlePaneWheel);
  };
}
`;
}

const CUSTOMIZATION_SCRIPT = buildCustomizationScript();

export async function applyOpenChamberCustomizations(): Promise<void> {
  await runOpenChamberJs<void>(CUSTOMIZATION_SCRIPT);
}

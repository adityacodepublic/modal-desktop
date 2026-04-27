import { runOpenChamberJs } from "./openchamber-bridge";

const OPENCHAMBER_PANE_BACKGROUND = "#f2f7fa";

const HIDE_SELECTORS = [
  "[data-testid='install-app-button']",
  "[data-testid='download-app-button']",
  "[aria-label='Install OpenChamber']",
  "[aria-label='About OpenChamber']",
  "button:has(.header-open-label)",
];

const HIDE_BUTTON_TEXTS = ["Add action"];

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

const SVG_PATH_REPLACEMENTS = [
  {
    originalPath:
      "M14 3V5H4V18.3851L5.76282 17H20V10H22V18C22 18.5523 21.5523 19 21 19H6.45455L2 22.5V4C2 3.44772 2.44772 3 3 3H14ZM19 3V0H21V3H24V5H21V8H19V5H16V3H19Z",
    replacementPath:
      "M13.0001 10.9999L22.0002 10.9997L22.0002 12.9997L13.0001 12.9999L13.0001 21.9998L11.0001 21.9998L11.0001 12.9999L2.00004 13.0001L2 11.0001L11.0001 10.9999L11 2.00025L13 2.00024L13.0001 10.9999Z",
  },
];

const SVG_MARKUP_REPLACEMENTS: Array<{ selector: string; markup: string }> = [
  {
    selector: "svg[aria-label='OpenChamber logo']",
    markup:
      '<img src="/icons/openchamber-app-icon.svg" class="h-44 w-44 select-none opacity-15 -mb-10" style="width:11rem;height:11rem;user-select:none;opacity:0.15;margin-bottom:-2.5rem;" alt="OpenChamber logo" />',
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
  [data-testid='download-app-button'],
  [aria-label='About OpenChamber'],
  button:has(.header-open-label) {
    display: none !important;
  }
`;

function buildCustomizationScript(): string {
  const hideSelectors = JSON.stringify(HIDE_SELECTORS);
  const hideButtonTexts = JSON.stringify(HIDE_BUTTON_TEXTS);
  const textReplacements = JSON.stringify(TEXT_REPLACEMENTS);
  const logoReplacements = JSON.stringify(LOGO_REPLACEMENTS);
  const svgPathReplacements = JSON.stringify(SVG_PATH_REPLACEMENTS);
  const svgMarkupReplacements = JSON.stringify(SVG_MARKUP_REPLACEMENTS);
  const styleOverrides = JSON.stringify(STYLE_OVERRIDES);

  return `
const HIDE_SELECTORS = ${hideSelectors};
const HIDE_BUTTON_TEXTS = ${hideButtonTexts};
const TEXT_REPLACEMENTS = ${textReplacements};
const LOGO_REPLACEMENTS = ${logoReplacements};
const SVG_PATH_REPLACEMENTS = ${svgPathReplacements};
const SVG_MARKUP_REPLACEMENTS = ${svgMarkupReplacements};
const STYLE_OVERRIDES = ${styleOverrides};
const HOST_EVENT_CHANNEL = "modal-openchamber-event";

const hostAssetOrigin =
  new URLSearchParams(window.location.search).get("parentOrigin") ||
  window.location.origin;

const resolveHostAssetUrl = (value) => {
  try {
    return new URL(value, hostAssetOrigin).toString();
  } catch {
    return value;
  }
};

const normalizeText = (value) => value.replace(/\\s+/g, " ").trim();

const hideElement = (node) => {
  if (node instanceof HTMLElement) {
    node.style.display = "none";
  }
};

const hideButtonsByText = () => {
  const buttonLikeSelectors = [
    "button",
    "[role='button']",
    "a",
    "[data-slot='button']",
  ].join(", ");

  document.querySelectorAll(buttonLikeSelectors).forEach((node) => {
    if (!(node instanceof HTMLElement)) {
      return;
    }

    const label = normalizeText(node.innerText || node.textContent || "");
    if (!HIDE_BUTTON_TEXTS.includes(label)) {
      return;
    }

    hideElement(node);
  });
};

const hideHeaderOpenLabelButtons = () => {
  document.querySelectorAll(".header-open-label").forEach((node) => {
    if (!(node instanceof HTMLElement)) {
      return;
    }

    const label = normalizeText(node.innerText || node.textContent || "");
    if (!HIDE_BUTTON_TEXTS.includes(label)) {
      return;
    }

    hideElement(node.closest("button"));
  });
};

const applySvgPathReplacements = () => {
  SVG_PATH_REPLACEMENTS.forEach((replacement) => {
    document.querySelectorAll("svg path").forEach((node) => {
      if (!(node instanceof SVGPathElement)) {
        return;
      }

      if (node.getAttribute("d") !== replacement.originalPath) {
        return;
      }

      node.setAttribute("d", replacement.replacementPath);
    });
  });
};

const applySvgMarkupReplacements = () => {
  SVG_MARKUP_REPLACEMENTS.forEach((replacement) => {
    document.querySelectorAll(replacement.selector).forEach((node) => {
      if (!(node instanceof SVGElement)) {
        return;
      }

      node.outerHTML = replacement.markup.replace(
        "/icons/openchamber-app-icon.svg",
        resolveHostAssetUrl("/icons/openchamber-app-icon.svg"),
      );
    });
  });
};

const applyMutations = () => {
  for (const selector of HIDE_SELECTORS) {
    document.querySelectorAll(selector).forEach((node) => {
      hideElement(node);
    });
  }

  hideButtonsByText();
  hideHeaderOpenLabelButtons();
  applySvgPathReplacements();
  applySvgMarkupReplacements();

  for (const replacement of TEXT_REPLACEMENTS) {
    const node = document.querySelector(replacement.selector);
    if (node instanceof HTMLElement) {
      node.textContent = replacement.text;
    }
  }

  for (const replacement of LOGO_REPLACEMENTS) {
    const node = document.querySelector(replacement.selector);
    if (node instanceof HTMLImageElement) {
      node.src = resolveHostAssetUrl(replacement.src);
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

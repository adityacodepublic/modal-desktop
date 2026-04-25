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
  [data-testid='install-app-button'],
  [data-testid='download-app-button'] {
    display: none !important;
  }
`;

function applyMutations(doc: Document): void {
  for (const selector of HIDE_SELECTORS) {
    doc.querySelectorAll<HTMLElement>(selector).forEach(node => {
      node.style.display = "none";
    });
  }

  for (const replacement of TEXT_REPLACEMENTS) {
    const node = doc.querySelector<HTMLElement>(replacement.selector);
    if (node) {
      node.textContent = replacement.text;
    }
  }

  for (const replacement of LOGO_REPLACEMENTS) {
    const node = doc.querySelector<HTMLImageElement>(replacement.selector);
    if (node) {
      node.src = replacement.src;
      if (replacement.alt) {
        node.alt = replacement.alt;
      }
    }
  }
}

export function applyOpenChamberCustomizations(
  iframe: HTMLIFrameElement | null,
): void {
  if (!iframe) {
    return;
  }

  let doc: Document | null = null;
  try {
    doc = iframe.contentDocument || iframe.contentWindow?.document || null;
  } catch (error) {
    console.warn("[modal-client] openchamber iframe is not same-origin yet", error);
    return;
  }

  if (!doc?.head || !doc.body) {
    return;
  }

  let style = doc.getElementById("modal-openchamber-customizations");
  if (!style) {
    style = doc.createElement("style");
    style.id = "modal-openchamber-customizations";
    style.textContent = STYLE_OVERRIDES;
    doc.head.appendChild(style);
  }

  applyMutations(doc);

  const frameWindow = iframe.contentWindow as (Window & {
    __modalOpenChamberObserver__?: MutationObserver;
  }) | null;

  frameWindow?.__modalOpenChamberObserver__?.disconnect();
  const observer = new MutationObserver(() => {
    applyMutations(doc!);
  });
  observer.observe(doc.body, { childList: true, subtree: true });

  if (frameWindow) {
    frameWindow.__modalOpenChamberObserver__ = observer;
  }
}

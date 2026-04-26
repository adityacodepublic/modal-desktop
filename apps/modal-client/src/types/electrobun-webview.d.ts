type ElectrobunWebviewEventType =
  | "did-navigate"
  | "did-navigate-in-page"
  | "did-commit-navigation"
  | "dom-ready"
  | "host-message"
  | "new-window-open";

type ElectrobunWebviewEventListener = (event: CustomEvent<unknown>) => void;

interface ElectrobunWebviewElement extends HTMLElement {
  src: string | null;
  preload: string | null;
  renderer: "cef" | "native";
  loadURL(url: string): void;
  reload(): void;
  syncDimensions(force?: boolean): void;
  executeJavascript(js: string): void;
  on(
    event: ElectrobunWebviewEventType,
    listener: ElectrobunWebviewEventListener,
  ): void;
  off(
    event: ElectrobunWebviewEventType,
    listener: ElectrobunWebviewEventListener,
  ): void;
}

declare global {
  namespace JSX {
    interface IntrinsicElements {
      "electrobun-webview": React.DetailedHTMLProps<
        React.HTMLAttributes<ElectrobunWebviewElement>,
        ElectrobunWebviewElement
      > & {
        src?: string;
        preload?: string;
        renderer?: "cef" | "native";
      };
    }
  }
}

export {};

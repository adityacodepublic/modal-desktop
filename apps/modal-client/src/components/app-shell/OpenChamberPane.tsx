import type React from "react";
import { OPENCHAMBER_PANE_BACKGROUND } from "./openchamber";

type OpenChamberPaneProps = {
  paneStyle: React.CSSProperties | undefined;
  openChamberSupported: boolean;
  openChamberLoaded: boolean;
  openChamberEmbedUrl: string;
  openChamberPreloadScript: string;
  webviewRef: (node: ElectrobunWebviewElement | null) => void;
};

export function OpenChamberPane({
  paneStyle,
  openChamberSupported,
  openChamberLoaded,
  openChamberEmbedUrl,
  openChamberPreloadScript,
  webviewRef,
}: OpenChamberPaneProps) {
  return (
    <section
      className="relative h-full shrink-0 snap-start overflow-hidden border-r border-black/5"
      style={{
        ...paneStyle,
        backgroundColor: OPENCHAMBER_PANE_BACKGROUND,
      }}
    >
      {openChamberSupported ? (
        <div className="absolute inset-0">
          <electrobun-webview
            ref={webviewRef}
            src={openChamberEmbedUrl}
            preload={openChamberPreloadScript}
            renderer="cef"
            className="block h-full w-full"
            style={{
              display: "block",
              width: "100%",
              height: "100%",
              backgroundColor: OPENCHAMBER_PANE_BACKGROUND,
            }}
          />
        </div>
      ) : (
        <div
          className="flex h-full items-center justify-center px-6 text-center text-sm text-zinc-600"
          style={{ backgroundColor: OPENCHAMBER_PANE_BACKGROUND }}
        >
          OpenChamber embedding is available only in the desktop shell.
        </div>
      )}
      {openChamberSupported && !openChamberLoaded && (
        <div className="pointer-events-none absolute inset-x-5 top-5 rounded-2xl border border-black/5 bg-white/85 px-4 py-3 text-sm text-zinc-600 shadow-sm backdrop-blur-sm">
          OpenChamber pane is starting.
        </div>
      )}
    </section>
  );
}

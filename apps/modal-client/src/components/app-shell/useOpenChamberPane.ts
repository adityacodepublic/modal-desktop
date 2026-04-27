import type { RefObject } from "react";
import { useEffect, useState } from "react";
import { applyOpenChamberCustomizations } from "@/lib/openchamber-customizations";
import { syncElectrobunWebviewPreload } from "@/lib/electrobun-cef-dpi-fix";
import {
  clearOpenChamberWebview,
  isOpenChamberWebviewSupported,
  markOpenChamberReady,
  registerOpenChamberWebview,
} from "@/lib/openchamber-bridge";
import {
  buildOpenChamberEmbedUrl,
  buildOpenChamberPreloadScript,
  getOpenChamberBaseUrl,
} from "./openchamber";

const OPENCHAMBER_URL = getOpenChamberBaseUrl();

type UseOpenChamberPaneArgs = {
  openChamberWebviewRef: RefObject<ElectrobunWebviewElement | null>;
  paneWidth: number;
};

export function useOpenChamberPane({ openChamberWebviewRef, paneWidth }: UseOpenChamberPaneArgs) {
  const [openChamberLoaded, setOpenChamberLoaded] = useState(false);
  const [openChamberSupported, setOpenChamberSupported] = useState(false);
  const openChamberEmbedUrl = buildOpenChamberEmbedUrl(OPENCHAMBER_URL);
  const openChamberPreloadScript = buildOpenChamberPreloadScript(OPENCHAMBER_URL);

  useEffect(() => {
    setOpenChamberSupported(isOpenChamberWebviewSupported());
  }, []);

  useEffect(() => {
    const webview = openChamberWebviewRef.current;
    if (!webview || !openChamberSupported) {
      return;
    }

    window.requestAnimationFrame(() => {
      webview.syncDimensions(true);
    });
  }, [openChamberSupported, openChamberWebviewRef, paneWidth]);

  useEffect(() => {
    const webview = openChamberWebviewRef.current;
    if (!webview || !openChamberSupported) {
      return;
    }

    registerOpenChamberWebview(webview);
    let didReloadForPreload = false;

    const syncAndApplyCustomizations = () => {
      webview.syncDimensions(true);
      void applyOpenChamberCustomizations().catch(() => {});
    };

    const handleReady = () => {
      const syncedPreload = syncElectrobunWebviewPreload(
        webview,
        openChamberPreloadScript,
      );

      if (syncedPreload && !didReloadForPreload) {
        didReloadForPreload = true;
        webview.reload();
        return;
      }

      markOpenChamberReady();
      setOpenChamberLoaded(true);
      syncAndApplyCustomizations();
    };

    const handleResize = () => {
      webview.syncDimensions(true);
    };

    webview.on("dom-ready", handleReady);
    webview.on("did-navigate", syncAndApplyCustomizations);
    webview.on("did-navigate-in-page", syncAndApplyCustomizations);
    window.addEventListener("resize", handleResize);
    window.requestAnimationFrame(() => {
      webview.syncDimensions(true);
    });

    return () => {
      webview.off("dom-ready", handleReady);
      webview.off("did-navigate", syncAndApplyCustomizations);
      webview.off("did-navigate-in-page", syncAndApplyCustomizations);
      window.removeEventListener("resize", handleResize);
      clearOpenChamberWebview();
    };
  }, [openChamberPreloadScript, openChamberSupported, openChamberWebviewRef]);

  return {
    openChamberEmbedUrl,
    openChamberLoaded,
    openChamberPreloadScript,
    openChamberSupported,
  };
}

import cn from "classnames";
import { Minimize2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./lib/electrobun-cef-dpi-fix";
import { LiveAPIProvider } from "./contexts/LiveAPIContext";
import ControlTray from "./components/control-tray/ControlTray";
import { LiveClientOptions } from "./lib/live/types";
import { ChatScreen } from "./components/chat/ChatScreen";
import { MarkdownBoardPanel } from "./components/chat/MarkdownBoardPanel";
import { ToolCallToggleButton } from "./components/chat/ToolCallToggleButton";
import { applyOpenChamberCustomizations } from "./lib/openchamber-customizations";
import {
  addOpenChamberHostEventListener,
  clearOpenChamberWebview,
  isOpenChamberWebviewSupported,
  markOpenChamberReady,
  registerOpenChamberWebview,
} from "./lib/openchamber-bridge";
import { runtimeConfig } from "./lib/runtime-config";

function getOpenChamberBaseUrl(): string {
  return runtimeConfig.OPENCHAMBER_URL.trim() || "http://127.0.0.1:39200";
}

const OPENCHAMBER_URL = getOpenChamberBaseUrl();
const OPENCHAMBER_PANE_BACKGROUND = "#f2f7fa";
const API_KEY = runtimeConfig.GEMINI_API_KEY;

if (!API_KEY) {
  throw new Error(
    "Gemini API key not configured. Run the desktop setup or set VITE_GEMINI_API_KEY in .env"
  );
}

const buildOpenChamberEmbedUrl = (baseUrl: string) => {
  const url = new URL(baseUrl);
  url.searchParams.set("ocPanel", "workspace");
  url.searchParams.set("hosted", "1");
  url.searchParams.set("parentOrigin", window.location.origin);
  return url.toString();
};

const buildOpenChamberPreloadScript = (baseUrl: string) => {
  const localOrigin = new URL(baseUrl).origin;

  return `
(() => {
  const installShellFlags = () => {
    try {
      window.__OPENCHAMBER_ELECTRON__ = { runtime: "electron" };
      window.__OPENCHAMBER_LOCAL_ORIGIN__ = ${JSON.stringify(localOrigin)};
    } catch {}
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
})();
`;
};

const apiOptions: LiveClientOptions = {
  apiKey: API_KEY,
};

type CameraStartSource = "user" | "agent_snapshot" | "board_scan" | null;

type CameraUiState = {
  isOverlayVisible: boolean;
  lastStartSource: CameraStartSource;
  inlinePlaybackVisible: boolean;
  startedBySnapshotTool: boolean;
};

function FloatingCameraPreview({
  stream,
  visible,
  onClose,
}: {
  stream: MediaStream | null;
  visible: boolean;
  onClose: () => void;
}) {
  const overlayVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (overlayVideoRef.current) {
      overlayVideoRef.current.srcObject = stream;
    }
  }, [stream]);

  if (!stream || !visible) {
    return null;
  }

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[90]">
      <div className="absolute inset-0 bg-black/25 backdrop-blur-[2px]" />
      <div className="absolute inset-0 flex items-center justify-center p-4 md:p-6 lg:p-10">
        <div className="pointer-events-auto flex max-h-[calc(100vh-2rem)] w-full max-w-6xl flex-col overflow-hidden rounded-[2rem] border border-white/60 bg-white/92 shadow-[0_24px_80px_rgba(15,23,42,0.24)] backdrop-blur-xl md:max-h-[calc(100vh-3rem)] lg:max-h-[calc(100vh-5rem)]">
          <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3 md:px-5">
            <p className="text-sm font-semibold text-zinc-900 md:text-base">Camera</p>
            <button
              type="button"
              aria-label="Minimize camera overlay"
              onClick={onClose}
              data-agent-component="cameraOverlay_close"
              data-agent-actions="click"
              data-agent-desc-click="Close the expanded camera overlay."
              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
            >
              <Minimize2 className="size-4" />
            </button>
          </div>
          <div className="flex-1 bg-[linear-gradient(135deg,rgba(241,245,249,0.92),rgba(226,232,240,0.72))] p-3 md:p-5">
            <div className="flex h-full max-h-full items-center justify-center overflow-hidden rounded-[1.5rem] border border-zinc-200/70 bg-zinc-950 p-2 md:p-3">
              <video
                ref={overlayVideoRef}
                autoPlay
                playsInline
                muted
                className="aspect-video max-h-full w-full rounded-[1.1rem] bg-black object-cover"
              />
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function App() {
  const openChamberWebviewRef = useRef<ElectrobunWebviewElement | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null) as React.RefObject<HTMLVideoElement>;
  const boardPanelRef = useRef<HTMLElement>(null);
  const boardHintRef = useRef<HTMLDivElement>(null);
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [isSnapshotGlowActive, setIsSnapshotGlowActive] = useState(false);
  const [showToolCalls, setShowToolCalls] = useState(true);
  const [activePaneIndex, setActivePaneIndex] = useState(1);
  const [isInitialPaneReady, setIsInitialPaneReady] = useState(false);
  const [paneWidth, setPaneWidth] = useState(() => window.innerWidth);
  const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight);
  const [openChamberLoaded, setOpenChamberLoaded] = useState(false);
  const [openChamberSupported, setOpenChamberSupported] = useState(false);
  const [cameraUi, setCameraUi] = useState<CameraUiState>({
    isOverlayVisible: false,
    lastStartSource: null,
    inlinePlaybackVisible: false,
    startedBySnapshotTool: false,
  });
  const horizontalPaneRef = useRef<HTMLDivElement>(null);
  const snapshotGlowTimeoutRef = useRef<number | null>(null);
  const paneSnapTimeoutRef = useRef<number | null>(null);
  const didSetInitialPaneRef = useRef(false);
  const openChamberEmbedUrl = buildOpenChamberEmbedUrl(OPENCHAMBER_URL);
  const openChamberPreloadScript = buildOpenChamberPreloadScript(OPENCHAMBER_URL);
  const paneStyle =
    paneWidth > 0 ? { width: `${paneWidth}px`, minWidth: `${paneWidth}px` } : undefined;

  useEffect(() => {
    const container = horizontalPaneRef.current;
    if (!container) {
      return;
    }

    const syncPaneWidth = () => {
      const nextWidth = container.clientWidth || window.innerWidth;
      setPaneWidth(current => (current === nextWidth ? current : nextWidth));
    };

    const syncViewportHeight = () => {
      const nextHeight = window.innerHeight;
      setViewportHeight(current => (current === nextHeight ? current : nextHeight));
    };

    syncPaneWidth();
    syncViewportHeight();

    const observer = new ResizeObserver(() => {
      syncPaneWidth();
      syncViewportHeight();
    });
    observer.observe(container);

    window.addEventListener("resize", syncPaneWidth);
    window.addEventListener("resize", syncViewportHeight);
    window.visualViewport?.addEventListener("resize", syncViewportHeight);

    const syncTimers = [
      window.setTimeout(syncViewportHeight, 0),
      window.setTimeout(syncViewportHeight, 120),
      window.setTimeout(syncViewportHeight, 320),
    ];

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", syncPaneWidth);
      window.removeEventListener("resize", syncViewportHeight);
      window.visualViewport?.removeEventListener("resize", syncViewportHeight);
      syncTimers.forEach(timerId => window.clearTimeout(timerId));
    };
  }, []);

  useLayoutEffect(() => {
    const container = horizontalPaneRef.current;
    if (!container || paneWidth <= 0 || didSetInitialPaneRef.current) {
      return;
    }

    const initialPaneIndex = 1;
    const initialLeft = initialPaneIndex * paneWidth;
    container.scrollLeft = initialLeft;
    setActivePaneIndex(initialPaneIndex);
    didSetInitialPaneRef.current = true;
    setIsInitialPaneReady(true);
  }, [paneWidth]);

  useEffect(() => {
    const container = horizontalPaneRef.current;
    if (!container) {
      return;
    }

    const normalizeWheelDelta = (event: WheelEvent) => {
      if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
        return event.deltaY * 20;
      }

      if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
        return event.deltaY * container.clientWidth;
      }

      return event.deltaY;
    };

    const scrollPaneContainer = (delta: number) => {
      container.scrollLeft += delta * 15;
    };

    const handlePaneWheelIntent = ({
      deltaX,
      deltaY,
      shiftKey,
    }: {
      deltaX: number;
      deltaY: number;
      shiftKey: boolean;
    }) => {
      const hasHorizontalIntent = Math.abs(deltaX) > 0 || (shiftKey && Math.abs(deltaY) > 0);
      if (!hasHorizontalIntent) {
        return;
      }

      const baseDelta = Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : shiftKey ? deltaY : 0;

      if (baseDelta !== 0) {
        scrollPaneContainer(baseDelta);
      }
    };

    const onWheel = (event: WheelEvent) => {
      const hasHorizontalIntent =
        Math.abs(event.deltaX) > 0 || (event.shiftKey && Math.abs(event.deltaY) > 0);
      if (!hasHorizontalIntent) {
        return;
      }

      event.preventDefault();
      handlePaneWheelIntent({
        deltaX: event.deltaX,
        deltaY: normalizeWheelDelta(event),
        shiftKey: event.shiftKey,
      });
    };

    const onScroll = () => {
      const paneWidth = container.clientWidth || window.innerWidth;
      const nextPaneIndex = Math.round(container.scrollLeft / paneWidth);
      setActivePaneIndex(Math.max(0, Math.min(2, nextPaneIndex)));

      if (paneSnapTimeoutRef.current !== null) {
        window.clearTimeout(paneSnapTimeoutRef.current);
      }

      paneSnapTimeoutRef.current = window.setTimeout(() => {
        const paneWidth = container.clientWidth || window.innerWidth;
        const nearestPaneIndex = Math.max(
          0,
          Math.min(2, Math.round(container.scrollLeft / paneWidth))
        );
        const targetLeft = nearestPaneIndex * paneWidth;

        if (Math.abs(container.scrollLeft - targetLeft) > 1) {
          container.scrollTo({
            left: targetLeft,
            behavior: "smooth",
          });
        }

        setActivePaneIndex(nearestPaneIndex);
      }, 120);
    };

    const removeOpenChamberHostListener = addOpenChamberHostEventListener(event => {
      handlePaneWheelIntent(event);
    });

    container.addEventListener("wheel", onWheel, { passive: false });
    container.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    return () => {
      if (paneSnapTimeoutRef.current !== null) {
        window.clearTimeout(paneSnapTimeoutRef.current);
      }
      container.removeEventListener("wheel", onWheel);
      container.removeEventListener("scroll", onScroll);
      removeOpenChamberHostListener();
    };
  }, []);

  useEffect(() => {
    const container = horizontalPaneRef.current;
    const boardPanel = boardPanelRef.current;
    const boardHint = boardHintRef.current;
    if (!container || !boardPanel || !boardHint || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        const shouldShow = entry.intersectionRatio < 0.6;
        boardHint.classList.toggle("md:block", shouldShow);
        boardHint.classList.toggle("md:hidden", !shouldShow);
      },
      {
        root: container,
        threshold: [0, 0.6, 1],
      }
    );

    observer.observe(boardPanel);

    return () => {
      observer.disconnect();
    };
  }, []);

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
  }, [openChamberSupported, paneWidth]);

  useEffect(() => {
    const webview = openChamberWebviewRef.current;
    if (!webview || !openChamberSupported) {
      return;
    }

    registerOpenChamberWebview(webview);

    const handleReady = () => {
      markOpenChamberReady();
      setOpenChamberLoaded(true);
      webview.syncDimensions(true);
      void applyOpenChamberCustomizations().catch(error => {
        console.warn("[modal-client] failed to apply OpenChamber customizations", error);
      });
    };

    const handleNavigate = () => {
      webview.syncDimensions(true);
      void applyOpenChamberCustomizations().catch(error => {
        console.warn("[modal-client] failed to refresh OpenChamber customizations", error);
      });
    };

    const handleResize = () => {
      webview.syncDimensions(true);
    };

    webview.on("dom-ready", handleReady);
    webview.on("did-navigate", handleNavigate);
    webview.on("did-navigate-in-page", handleNavigate);
    window.addEventListener("resize", handleResize);
    window.requestAnimationFrame(() => {
      webview.syncDimensions(true);
    });

    return () => {
      webview.off("dom-ready", handleReady);
      webview.off("did-navigate", handleNavigate);
      webview.off("did-navigate-in-page", handleNavigate);
      window.removeEventListener("resize", handleResize);
      clearOpenChamberWebview();
    };
  }, [openChamberSupported]);

  useEffect(() => {
    return () => {
      if (snapshotGlowTimeoutRef.current !== null) {
        window.clearTimeout(snapshotGlowTimeoutRef.current);
      }
    };
  }, []);

  const triggerSnapshotGlow = () => {
    if (snapshotGlowTimeoutRef.current !== null) {
      window.clearTimeout(snapshotGlowTimeoutRef.current);
    }

    setIsSnapshotGlowActive(false);
    window.requestAnimationFrame(() => {
      setIsSnapshotGlowActive(true);
      snapshotGlowTimeoutRef.current = window.setTimeout(() => {
        setIsSnapshotGlowActive(false);
        snapshotGlowTimeoutRef.current = null;
      }, 1000);
    });
  };

  const handleVideoStreamChange = (stream: MediaStream | null) => {
    setVideoStream(stream);
    setCameraUi(current => ({
      ...current,
      inlinePlaybackVisible: Boolean(stream),
      isOverlayVisible: stream ? current.isOverlayVisible : false,
      startedBySnapshotTool: stream ? current.startedBySnapshotTool : false,
    }));
  };

  const handleCameraStarted = (source: Exclude<CameraStartSource, null>) => {
    setCameraUi({
      isOverlayVisible: true,
      lastStartSource: source,
      inlinePlaybackVisible: true,
      startedBySnapshotTool: source === "agent_snapshot",
    });
  };

  const handleCameraStopped = () => {
    setCameraUi(current => ({
      ...current,
      isOverlayVisible: false,
      inlinePlaybackVisible: false,
      startedBySnapshotTool: false,
    }));
  };

  const toolCallToggleLabel = showToolCalls ? "Hide tool calls" : "Show tool calls";

  return (
    <div className="App">
      <LiveAPIProvider options={apiOptions}>
        <div
          className="relative min-h-0 w-full overflow-hidden"
          style={{
            height: `${viewportHeight}px`,
            backgroundColor: OPENCHAMBER_PANE_BACKGROUND,
          }}
        >
          <div
            aria-hidden="true"
            className={cn("snapshot-glow-overlay", {
              "snapshot-glow-overlay--active": isSnapshotGlowActive,
            })}
          />
          <div
            ref={horizontalPaneRef}
            className={cn(
              "h-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden",
              isInitialPaneReady ? "scroll-smooth opacity-100" : "opacity-0"
            )}
            style={{
              scrollSnapType: isInitialPaneReady ? undefined : "none",
            }}
          >
            <div className="flex h-full">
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
                      ref={node => {
                        openChamberWebviewRef.current = node;
                      }}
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

              <section className="h-full shrink-0 snap-start overflow-y-auto" style={paneStyle}>
                <div className="flex flex-col items-center pb-28">
                  <div className="w-full px-4 pt-4 md:px-8">
                    <div className="flex items-center justify-start">
                      <ToolCallToggleButton
                        pressed={showToolCalls}
                        label={toolCallToggleLabel}
                        onClick={() => setShowToolCalls(current => !current)}
                      />
                    </div>
                  </div>
                  <ChatScreen showToolCalls={showToolCalls} />
                  <video
                    className={cn(
                      "mb-8 mt-3 max-h-[fit-content] max-w-[90%] flex-grow rounded-[32px]",
                      {
                        hidden:
                          !videoRef.current || !videoStream || !cameraUi.inlinePlaybackVisible,
                      }
                    )}
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                  />
                </div>
              </section>

              <section className="h-full shrink-0 snap-start overflow-y-auto" style={paneStyle}>
                <MarkdownBoardPanel panelRef={boardPanelRef} />
              </section>
            </div>
          </div>

          <FloatingCameraPreview
            stream={videoStream}
            visible={cameraUi.isOverlayVisible}
            onClose={() =>
              setCameraUi(current => ({
                ...current,
                isOverlayVisible: false,
              }))
            }
          />

          <div
            ref={boardHintRef}
            className="pointer-events-none fixed right-4 top-4 z-30 hidden rounded-full bg-white/80 px-3 py-1 text-[11px] font-medium text-zinc-600 shadow-sm backdrop-blur-sm md:block"
          >
            Shift + Scroll to open board
          </div>

          {activePaneIndex !== 0 ? (
            <ControlTray
              videoRef={videoRef}
              supportsVideo={true}
              onVideoStreamChange={handleVideoStreamChange}
              onCameraStarted={handleCameraStarted}
              onCameraStopped={handleCameraStopped}
              onSnapshotGlow={triggerSnapshotGlow}
            />
          ) : null}
        </div>
      </LiveAPIProvider>
    </div>
  );
}

export default App;

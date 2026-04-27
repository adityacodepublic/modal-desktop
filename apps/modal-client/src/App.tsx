import cn from "classnames";
import { useRef, useState } from "react";
import "./lib/electrobun-cef-dpi-fix";
import { ChatPane } from "./components/app-shell/ChatPane";
import { FloatingCameraPreview } from "./components/app-shell/FloatingCameraPreview";
import { OpenChamberPane } from "./components/app-shell/OpenChamberPane";
import { OPENCHAMBER_PANE_BACKGROUND } from "./components/app-shell/openchamber";
import { useCameraUi } from "./components/app-shell/useCameraUi";
import { useHorizontalPaneLayout } from "./components/app-shell/useHorizontalPaneLayout";
import { useOpenChamberPane } from "./components/app-shell/useOpenChamberPane";
import { MarkdownBoardPanel } from "./components/chat/MarkdownBoardPanel";
import { LiveAPIProvider } from "./contexts/LiveAPIContext";
import ControlTray from "./components/control-tray/ControlTray";
import { LiveClientOptions } from "./lib/live/types";
import { runtimeConfig } from "./lib/runtime-config";

const API_KEY = runtimeConfig.GEMINI_API_KEY;

if (!API_KEY) {
  throw new Error(
    "Gemini API key not configured. Run the desktop setup or set VITE_GEMINI_API_KEY in .env"
  );
}

const apiOptions: LiveClientOptions = {
  apiKey: API_KEY,
};

function App() {
  const openChamberWebviewRef = useRef<ElectrobunWebviewElement | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const boardPanelRef = useRef<HTMLElement>(null);
  const boardHintRef = useRef<HTMLDivElement>(null);
  const [showToolCalls, setShowToolCalls] = useState(true);

  const {
    activePaneIndex,
    horizontalPaneRef,
    isInitialPaneReady,
    paneStyle,
    paneWidth,
    viewportHeight,
  } = useHorizontalPaneLayout({
    boardHintRef,
    boardPanelRef,
  });
  const {
    cameraUi,
    closeCameraOverlay,
    handleCameraStarted,
    handleCameraStopped,
    handleVideoStreamChange,
    isSnapshotGlowActive,
    triggerSnapshotGlow,
    videoStream,
  } = useCameraUi();
  const {
    openChamberEmbedUrl,
    openChamberLoaded,
    openChamberPreloadScript,
    openChamberSupported,
  } = useOpenChamberPane({
    openChamberWebviewRef,
    paneWidth,
  });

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
              <OpenChamberPane
                paneStyle={paneStyle}
                openChamberSupported={openChamberSupported}
                openChamberLoaded={openChamberLoaded}
                openChamberEmbedUrl={openChamberEmbedUrl}
                openChamberPreloadScript={openChamberPreloadScript}
                webviewRef={(node) => {
                  openChamberWebviewRef.current = node;
                }}
              />

              <ChatPane
                paneStyle={paneStyle}
                showToolCalls={showToolCalls}
                toolCallToggleLabel={toolCallToggleLabel}
                onToggleToolCalls={() => setShowToolCalls((current) => !current)}
                videoRef={videoRef}
                videoStream={videoStream}
                inlinePlaybackVisible={cameraUi.inlinePlaybackVisible}
              />

              <section className="h-full shrink-0 snap-start overflow-y-auto" style={paneStyle}>
                <MarkdownBoardPanel panelRef={boardPanelRef} />
              </section>
            </div>
          </div>

          <FloatingCameraPreview
            stream={videoStream}
            visible={cameraUi.isOverlayVisible}
            onClose={closeCameraOverlay}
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

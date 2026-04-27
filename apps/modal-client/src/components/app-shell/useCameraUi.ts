import { useEffect, useRef, useState } from "react";

export type CameraStartSource = "user" | "agent_snapshot" | "board_scan" | null;

type CameraUiState = {
  isOverlayVisible: boolean;
  lastStartSource: CameraStartSource;
  inlinePlaybackVisible: boolean;
  startedBySnapshotTool: boolean;
};

export function useCameraUi() {
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [isSnapshotGlowActive, setIsSnapshotGlowActive] = useState(false);
  const [cameraUi, setCameraUi] = useState<CameraUiState>({
    isOverlayVisible: false,
    lastStartSource: null,
    inlinePlaybackVisible: false,
    startedBySnapshotTool: false,
  });
  const snapshotGlowTimeoutRef = useRef<number | null>(null);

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
    setCameraUi((current) => ({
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
    setCameraUi((current) => ({
      ...current,
      isOverlayVisible: false,
      inlinePlaybackVisible: false,
      startedBySnapshotTool: false,
    }));
  };

  const closeCameraOverlay = () => {
    setCameraUi((current) => ({
      ...current,
      isOverlayVisible: false,
    }));
  };

  return {
    cameraUi,
    closeCameraOverlay,
    handleCameraStarted,
    handleCameraStopped,
    handleVideoStreamChange,
    isSnapshotGlowActive,
    triggerSnapshotGlow,
    videoStream,
  };
}

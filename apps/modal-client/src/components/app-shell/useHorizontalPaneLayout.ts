import type { RefObject } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { addOpenChamberHostEventListener } from "@/lib/openchamber-bridge";

type UseHorizontalPaneLayoutArgs = {
  boardPanelRef: RefObject<HTMLElement | null>;
  boardHintRef: RefObject<HTMLDivElement | null>;
};

export function useHorizontalPaneLayout({
  boardPanelRef,
  boardHintRef,
}: UseHorizontalPaneLayoutArgs) {
  const horizontalPaneRef = useRef<HTMLDivElement>(null);
  const paneSnapTimeoutRef = useRef<number | null>(null);
  const didSetInitialPaneRef = useRef(false);
  const [activePaneIndex, setActivePaneIndex] = useState(1);
  const [isInitialPaneReady, setIsInitialPaneReady] = useState(false);
  const [paneWidth, setPaneWidth] = useState(() => window.innerWidth);
  const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight);
  const paneStyle =
    paneWidth > 0 ? { width: `${paneWidth}px`, minWidth: `${paneWidth}px` } : undefined;

  useEffect(() => {
    const container = horizontalPaneRef.current;
    if (!container) {
      return;
    }

    const syncPaneWidth = () => {
      const nextWidth = container.clientWidth || window.innerWidth;
      setPaneWidth((current) => (current === nextWidth ? current : nextWidth));
    };

    const syncViewportHeight = () => {
      const nextHeight = window.innerHeight;
      setViewportHeight((current) => (current === nextHeight ? current : nextHeight));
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
      syncTimers.forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  useLayoutEffect(() => {
    const container = horizontalPaneRef.current;
    if (!container || paneWidth <= 0 || didSetInitialPaneRef.current) {
      return;
    }

    const initialPaneIndex = 1;
    container.scrollLeft = initialPaneIndex * paneWidth;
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
      const currentPaneWidth = container.clientWidth || window.innerWidth;
      const nextPaneIndex = Math.round(container.scrollLeft / currentPaneWidth);
      setActivePaneIndex(Math.max(0, Math.min(2, nextPaneIndex)));

      if (paneSnapTimeoutRef.current !== null) {
        window.clearTimeout(paneSnapTimeoutRef.current);
      }

      paneSnapTimeoutRef.current = window.setTimeout(() => {
        const snapPaneWidth = container.clientWidth || window.innerWidth;
        const nearestPaneIndex = Math.max(
          0,
          Math.min(2, Math.round(container.scrollLeft / snapPaneWidth))
        );
        const targetLeft = nearestPaneIndex * snapPaneWidth;

        if (Math.abs(container.scrollLeft - targetLeft) > 1) {
          container.scrollTo({
            left: targetLeft,
            behavior: "smooth",
          });
        }

        setActivePaneIndex(nearestPaneIndex);
      }, 120);
    };

    const removeOpenChamberHostListener = addOpenChamberHostEventListener((event) => {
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
  }, [boardHintRef, boardPanelRef]);

  return {
    activePaneIndex,
    horizontalPaneRef,
    isInitialPaneReady,
    paneStyle,
    paneWidth,
    viewportHeight,
  };
}

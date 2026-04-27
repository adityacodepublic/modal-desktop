import cn from "classnames";
import type React from "react";
import { ChatScreen } from "@/components/chat/ChatScreen";
import { ToolCallToggleButton } from "@/components/chat/ToolCallToggleButton";

type ChatPaneProps = {
  paneStyle: React.CSSProperties | undefined;
  showToolCalls: boolean;
  toolCallToggleLabel: string;
  onToggleToolCalls: () => void;
  videoRef: React.RefObject<HTMLVideoElement>;
  videoStream: MediaStream | null;
  inlinePlaybackVisible: boolean;
};

export function ChatPane({
  paneStyle,
  showToolCalls,
  toolCallToggleLabel,
  onToggleToolCalls,
  videoRef,
  videoStream,
  inlinePlaybackVisible,
}: ChatPaneProps) {
  return (
    <section className="h-full shrink-0 snap-start overflow-y-auto" style={paneStyle}>
      <div className="flex flex-col items-center pb-28">
        <div className="w-full px-4 pt-4 md:px-8">
          <div className="flex items-center justify-start">
            <ToolCallToggleButton
              pressed={showToolCalls}
              label={toolCallToggleLabel}
              onClick={onToggleToolCalls}
            />
          </div>
        </div>
        <ChatScreen showToolCalls={showToolCalls} />
        <video
          className={cn("mb-8 mt-3 max-h-[fit-content] max-w-[90%] flex-grow rounded-[32px]", {
            hidden: !videoRef.current || !videoStream || !inlinePlaybackVisible,
          })}
          ref={videoRef}
          autoPlay
          playsInline
          muted
        />
      </div>
    </section>
  );
}

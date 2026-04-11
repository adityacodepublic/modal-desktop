import Electrobun, { BrowserWindow } from "electrobun/bun";
import { MODAL_CLIENT_DEV_URL } from "../shared/env";
import { startSessionService, stopSessionService } from "./service-manager";

const WINDOW_TITLE = "Modal Desktop";

async function resolveMainViewUrl(): Promise<string> {
  try {
    const response = await fetch(MODAL_CLIENT_DEV_URL, { method: "HEAD" });
    if (response.ok) {
      console.log(`[desktop-shell] using dev server: ${MODAL_CLIENT_DEV_URL}`);
      return MODAL_CLIENT_DEV_URL;
    }
  } catch {}

  console.log("[desktop-shell] using bundled view: views://mainview/index.html");
  return "views://mainview/index.html";
}

async function main(): Promise<void> {
  await startSessionService();

  const url = await resolveMainViewUrl();

  const win = new BrowserWindow({
    title: WINDOW_TITLE,
    url,
    renderer: "cef",
    frame: {
      width: 1440,
      height: 900,
      x: 120,
      y: 80,
    },
    titleBarStyle: "default",
  });

  win.on("close", () => {
    console.log("[desktop-shell] main window closed");
  });
}

Electrobun.events.on("before-quit", () => {
  stopSessionService();
});

main().catch(error => {
  console.error("[desktop-shell] fatal error", error);
  stopSessionService();
  process.exit(1);
});

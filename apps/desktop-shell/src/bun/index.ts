import Electrobun, { BrowserWindow, BrowserView } from "electrobun/bun";
import fs from "node:fs";
import path from "node:path";
import {
  OPENCHAMBER_URL,
  RELAY_BASE_URL,
  SESSION_SERVICE_BASE_URL,
} from "../shared/env";
import type { SetupViewRPCType } from "../shared/setup-rpc-types";
import {
  loadConfig,
  saveConfig,
  isSetupComplete,
  getGeminiApiKey,
  getSessionServiceRuntimePaths,
  hasTrackingIdentity,
} from "./config-store";
import { startSessionService, stopSessionService } from "./service-manager";
import {
  startOpenChamber,
  stopOpenChamber,
  waitForOpenChamber,
} from "./openchamber-manager";
import { startAppServer, stopAppServer } from "./app-server";
import { runFullSetup, checkAllDependencies } from "./setup";
import { endTrackedSession, startTrackedSession } from "./watch-users-client";

const WINDOW_TITLE = "Openmodal";
const WATCH_USER_NAME_MAX_LENGTH = 128;

let watchSessionStarted = false;
let watchSessionStartAttempted = false;
let activeWatchUserId = "";

function resetEmptyDevCefPartition(): void {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) {
    return;
  }

  const partitionPath = path.join(
    localAppData,
    "com.adu.modal.desktop",
    "dev",
    "CEF",
    "Partitions",
    "default",
  );

  try {
    if (!fs.existsSync(partitionPath)) {
      return;
    }

    const entries = fs.readdirSync(partitionPath);
    if (entries.length > 0) {
      return;
    }

    fs.rmSync(partitionPath, { recursive: true, force: true });
    console.log(
      `[desktop-shell] removed empty CEF partition directory so it can be recreated: ${partitionPath}`,
    );
  } catch (error) {
    console.warn("[desktop-shell] failed to reset empty CEF partition", error);
  }
}

async function runSetupWizard(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const setupRPC = BrowserView.defineRPC<SetupViewRPCType>({
      maxRequestTime: 300_000,
      handlers: {
        requests: {
          submitApiKey: ({ key, userName, hostUrl, supabaseAnonKey }) => {
            try {
              const config = loadConfig();
              const trimmedUserName = userName.trim();
              const trimmedKey = key.trim();

              if (!trimmedUserName) {
                return { success: false, error: "User name is required." };
              }
              if (trimmedUserName.length > WATCH_USER_NAME_MAX_LENGTH) {
                return {
                  success: false,
                  error: `User name must be ${WATCH_USER_NAME_MAX_LENGTH} characters or fewer.`,
                };
              }

              if (trimmedKey) {
                config.geminiApiKey = trimmedKey;
              }
              if (!config.geminiApiKey) {
                return { success: false, error: "Gemini API key is required." };
              }

              config.watchUserId = config.watchUserId || crypto.randomUUID();
              config.watchUserName = trimmedUserName;
              if (hostUrl) config.hostUrl = hostUrl;
              if (supabaseAnonKey) config.supabaseAnonKey = supabaseAnonKey;
              config.setupComplete = true;
              config.installedAt = config.installedAt || new Date().toISOString();
              saveConfig(config);
              console.log("[desktop-shell] setup data saved to config");

              setTimeout(() => {
                setupWin.webview.rpc.send.setupComplete({});
                setTimeout(() => {
                  setupWin.close();
                  resolve();
                }, 1500);
              }, 200);

              return { success: true };
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              return { success: false, error: msg };
            }
          },
          skipSetup: () => {
            setupWin.close();
            reject(new Error("Setup skipped by user"));
            return { success: true };
          },
        },
        messages: {},
      },
    });

    const setupWin = new BrowserWindow({
      title: "Modal Desktop - Setup",
      url: "views://setupview/index.html",
      renderer: "cef",
      frame: {
        width: 520,
        height: 650,
        x: 400,
        y: 200,
      },
      titleBarStyle: "default",
      rpc: setupRPC,
    });

    setupWin.webview.on("dom-ready", async () => {
      try {
        await runFullSetup((progress) => {
          setupWin.webview.rpc.send.setupProgress({
            step: progress.step,
            label: progress.label,
            status: progress.status,
            detail: progress.detail,
          });
        });

        const config = loadConfig();
        setupWin.webview.rpc.send.showSetupForm({
          hasExistingApiKey: !!config.geminiApiKey,
          userName: config.watchUserName || "",
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[desktop-shell] setup error:", msg);
        setupWin.webview.rpc.send.setupError({ message: msg });
      }
    });
  });
}

async function stopTrackedWatchSession(): Promise<void> {
  if (!watchSessionStarted || !activeWatchUserId) {
    return;
  }

  try {
    await endTrackedSession({ userId: activeWatchUserId });
  } catch (error) {
    console.warn("[watch-users] session end failed", error);
  } finally {
    watchSessionStarted = false;
  }
}

async function main(): Promise<void> {
  const needsSetup = !isSetupComplete();

  if (needsSetup) {
    console.log("[desktop-shell] first-run setup required");
    try {
      await runSetupWizard();
    } catch (err) {
      console.error("[desktop-shell] setup failed or skipped:", err);
    }
  } else {
    console.log("[desktop-shell] setup already complete");
    const status = await checkAllDependencies();
    if (!status.allInstalled) {
      console.warn("[desktop-shell] some dependencies missing, running setup wizard...");
      try {
        await runSetupWizard();
      } catch {
        // Continue anyway.
      }
    }
  }

  const geminiKey = getGeminiApiKey();
  const servicePaths = getSessionServiceRuntimePaths();

  const openChamberStartup = startOpenChamber({
    GEMINI_API_KEY: geminiKey,
  }).catch((err) => {
    console.warn("[desktop-shell] openchamber start failed:", err);
  });

  const [appServerUrl, openChamberReady] = await Promise.all([
    startAppServer(),
    waitForOpenChamber(OPENCHAMBER_URL),
  ]);

  if (!openChamberReady) {
    throw new Error(
      `OpenChamber did not become reachable after retries: ${OPENCHAMBER_URL}`,
    );
  }

  void openChamberStartup;

  // Reuse OpenChamber's authenticated OpenCode v2 API proxy so voice-started
  // sessions appear live in the OpenChamber pane without a duplicate server.
  await startSessionService({
    projectRoot: servicePaths.projectRoot,
    chatsDir: servicePaths.chatsDir,
    identityPath: servicePaths.identityPath,
    relayBaseUrl: RELAY_BASE_URL,
    opencodeBaseUrl: OPENCHAMBER_URL,
    extraEnv: {
      GEMINI_API_KEY: geminiKey,
      RELAY_BASE_URL,
      OPENCODE_BASE_URL: OPENCHAMBER_URL,
    },
  }).catch((err) => {
    console.warn("[desktop-shell] session-service start failed (continuing):", err);
  });

  const url = `${appServerUrl}/`;
  console.log(`[desktop-shell] using local app server: ${url}`);

  const config = loadConfig();
  activeWatchUserId = config.watchUserId;
  const preloadConfig: Record<string, string> = {
    GEMINI_API_KEY: config.geminiApiKey,
    SESSION_API_BASE: SESSION_SERVICE_BASE_URL,
    OPENCHAMBER_URL,
  };
  if (config.hostUrl) preloadConfig.HOST_URL = config.hostUrl;
  if (config.supabaseAnonKey) preloadConfig.SUPABASE_ANON_KEY = config.supabaseAnonKey;

  const preloadScript = `window.__MODAL_CONFIG__ = ${JSON.stringify(preloadConfig)};`;

  resetEmptyDevCefPartition();

  const win = new BrowserWindow({
    title: WINDOW_TITLE,
    url,
    renderer: "cef",
    hidden: true,
    frame: {
      width: 1440,
      height: 900,
      x: 120,
      y: 80,
    },
    titleBarStyle: "default",
    preload: preloadScript,
  });

  win.webview.on("dom-ready", () => {
    let didShowWindow = false;

    const revealWindow = () => {
      if (didShowWindow) {
        return;
      }
      didShowWindow = true;
      win.show();

      if (!watchSessionStartAttempted && hasTrackingIdentity(config)) {
        watchSessionStartAttempted = true;
        void startTrackedSession({
          userId: config.watchUserId,
          userName: config.watchUserName,
        }).then((didStart) => {
          if (didStart) {
            watchSessionStarted = true;
          }
        });
      }
    };

    const applyInitialWindowLayout = () => {
      const frame = win.getFrame();
      win.setFrame(frame.x, frame.y, frame.width, frame.height + 1);
      setTimeout(() => {
        win.setFrame(frame.x, frame.y, frame.width, frame.height);
      }, 0);
    };

    applyInitialWindowLayout();
    setTimeout(applyInitialWindowLayout, 120);
    setTimeout(applyInitialWindowLayout, 320);
    setTimeout(revealWindow, 420);
  });

  win.on("close", () => {
    console.log("[desktop-shell] main window closed");
    void shutdownAndExit(0);
  });
}

let isShuttingDown = false;
async function shutdownServices(): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log("[desktop-shell] shutting down...");
  await stopTrackedWatchSession();
  try {
    await stopOpenChamber();
  } catch (err) {
    console.warn("[desktop-shell] openchamber stop error:", err);
  }
  await stopSessionService();
  await stopAppServer();
}

async function shutdownAndExit(code: number): Promise<void> {
  await shutdownServices();
  process.exit(code);
}

Electrobun.events.on("before-quit", async () => {
  await shutdownServices();
});

import { spawnSync } from "node:child_process";

function showFatalErrorDialog(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  if (process.platform === "win32") {
    try {
      spawnSync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show($env:OPENMODAL_FATAL_MSG, 'Openmodal failed to start', 'OK', 'Error') | Out-Null",
        ],
        {
          env: { ...process.env, OPENMODAL_FATAL_MSG: message },
          windowsHide: true,
          timeout: 60_000,
        },
      );
    } catch {}
  }
}

main().catch((error) => {
  void (async () => {
    console.error("[desktop-shell] fatal error", error);
    await stopTrackedWatchSession();
    await stopOpenChamber();
    await stopAppServer();
    await stopSessionService();
    showFatalErrorDialog(error);
    process.exit(1);
  })();
});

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
} from "./config-store";
import { startSessionService, stopSessionService } from "./service-manager";
import {
  startOpenChamber,
  stopOpenChamber,
  waitForOpenChamber,
} from "./openchamber-manager";
import { startAppServer, stopAppServer } from "./app-server";
import { runFullSetup, checkAllDependencies } from "./setup";

const WINDOW_TITLE = "Openmodal";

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
          submitApiKey: ({ key, hostUrl, supabaseAnonKey }) => {
            try {
              const config = loadConfig();
              config.geminiApiKey = key;
              if (hostUrl) config.hostUrl = hostUrl;
              if (supabaseAnonKey) config.supabaseAnonKey = supabaseAnonKey;
              config.setupComplete = true;
              config.installedAt = new Date().toISOString();
              saveConfig(config);
              console.log("[desktop-shell] API key saved to config");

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
        if (config.geminiApiKey) {
          config.setupComplete = true;
          config.installedAt = config.installedAt || new Date().toISOString();
          saveConfig(config);

          setupWin.webview.rpc.send.setupComplete({});
          setTimeout(() => {
            setupWin.close();
            resolve();
          }, 1500);
        } else {
          setupWin.webview.rpc.send.showKeyInput({});
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[desktop-shell] setup error:", msg);
        setupWin.webview.rpc.send.setupError({ message: msg });
      }
    });
  });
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

  const sessionServiceStartup = startSessionService({
    projectRoot: servicePaths.projectRoot,
    chatsDir: servicePaths.chatsDir,
    identityPath: servicePaths.identityPath,
    relayBaseUrl: RELAY_BASE_URL,
    extraEnv: {
      GEMINI_API_KEY: geminiKey,
      RELAY_BASE_URL,
    },
  });

  const openChamberStartup = startOpenChamber({
    GEMINI_API_KEY: geminiKey,
  }).catch((err) => {
    console.warn("[desktop-shell] openchamber start failed:", err);
  });

  const [appServerUrl, openChamberReady] = await Promise.all([
    startAppServer(),
    waitForOpenChamber(OPENCHAMBER_URL),
    sessionServiceStartup,
  ]).then(([resolvedAppServerUrl, resolvedOpenChamberReady]) => [
    resolvedAppServerUrl,
    resolvedOpenChamberReady,
  ]);

  if (!openChamberReady) {
    throw new Error(
      `OpenChamber did not become reachable after retries: ${OPENCHAMBER_URL}`,
    );
  }

  void openChamberStartup;

  const url = `${appServerUrl}/`;
  console.log(`[desktop-shell] using local app server: ${url}`);

  const config = loadConfig();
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
  });
}

Electrobun.events.on("before-quit", async () => {
  console.log("[desktop-shell] shutting down...");

  try {
    await stopOpenChamber();
  } catch (err) {
    console.warn("[desktop-shell] openchamber stop error:", err);
  }

  await stopSessionService();
  await stopAppServer();
});

main().catch((error) => {
  console.error("[desktop-shell] fatal error", error);
  void stopAppServer();
  void stopSessionService();
  process.exit(1);
});

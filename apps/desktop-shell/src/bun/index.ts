import Electrobun, { BrowserWindow, BrowserView } from "electrobun/bun";
import {
  MODAL_CLIENT_DEV_URL,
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
import { runFullSetup, checkAllDependencies } from "./setup";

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

/**
 * Show the setup wizard window and wait for the user to complete setup.
 * Returns a promise that resolves when setup is complete.
 */
async function runSetupWizard(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    // Define RPC handlers for the setup view
    const setupRPC = BrowserView.defineRPC<SetupViewRPCType>({
      maxRequestTime: 300_000, // Long timeout for install steps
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

              // Send completion signal to the UI
              setTimeout(() => {
                setupWin.webview.rpc.send.setupComplete({});
                // Close the setup window after a short delay for the animation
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

    // Create the setup window
    const setupWin = new BrowserWindow({
      title: "Modal Desktop — Setup",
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

    // Wait for the webview to be ready, then start the setup process
    setupWin.webview.on("dom-ready", async () => {
      try {
        // Run dependency checks and installations
        await runFullSetup((progress) => {
          setupWin.webview.rpc.send.setupProgress({
            step: progress.step,
            label: progress.label,
            status: progress.status,
            detail: progress.detail,
          });
        });

        // Check if API key is already configured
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
          // Show the API key input
          setupWin.webview.rpc.send.showKeyInput({});
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[desktop-shell] setup error:", msg);
        setupWin.webview.rpc.send.setupError({ message: msg });
      }
    });

    setupWin.on("close", () => {
      // If the window is closed without completing setup, reject
      // (resolve would have been called already if setup completed)
    });
  });
}

async function main(): Promise<void> {
  // Check if first-run setup is needed
  const needsSetup = !isSetupComplete();

  if (needsSetup) {
    console.log("[desktop-shell] first-run setup required");
    try {
      await runSetupWizard();
    } catch (err) {
      console.error("[desktop-shell] setup failed or skipped:", err);
      // Still try to continue even if setup was skipped
    }
  } else {
    console.log("[desktop-shell] setup already complete");
    // Verify deps are still installed (quick check, no UI)
    const status = await checkAllDependencies();
    if (!status.allInstalled) {
      console.warn("[desktop-shell] some dependencies missing, running setup wizard...");
      try {
        await runSetupWizard();
      } catch {
        // Continue anyway
      }
    }
  }

  // Load the Gemini API key for child processes
  const geminiKey = getGeminiApiKey();
  const servicePaths = getSessionServiceRuntimePaths();

  // Start session service with runtime paths under the user's config directory.
  await startSessionService({
    projectRoot: servicePaths.projectRoot,
    chatsDir: servicePaths.chatsDir,
    identityPath: servicePaths.identityPath,
    relayBaseUrl: RELAY_BASE_URL,
    extraEnv: {
      GEMINI_API_KEY: geminiKey,
      RELAY_BASE_URL,
    },
  });

  // Run openchamber (one-shot)
  try {
    await startOpenChamber({ GEMINI_API_KEY: geminiKey });
  } catch (err) {
    console.warn("[desktop-shell] openchamber start failed:", err);
    // Non-fatal — continue to open the main window
  }

  const openChamberReady = await waitForOpenChamber(OPENCHAMBER_URL);
  if (!openChamberReady) {
    console.warn(
      `[desktop-shell] openchamber was still unreachable after retries: ${OPENCHAMBER_URL}`,
    );
  }

  // Open the main application window
  const url = await resolveMainViewUrl();

  // Build a preload script that injects runtime config into the browser
  // This makes the Gemini key and other settings available to modal-client
  // without needing them baked in at Vite build time
  const config = loadConfig();
  const preloadConfig: Record<string, string> = {
    GEMINI_API_KEY: config.geminiApiKey,
    SESSION_API_BASE: SESSION_SERVICE_BASE_URL,
    OPENCHAMBER_URL,
  };
  // Only inject optional keys if the user configured them
  if (config.hostUrl) preloadConfig.HOST_URL = config.hostUrl;
  if (config.supabaseAnonKey) preloadConfig.SUPABASE_ANON_KEY = config.supabaseAnonKey;

  const preloadScript = `window.__MODAL_CONFIG__ = ${JSON.stringify(preloadConfig)};`;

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
    preload: preloadScript,
  });

  win.on("close", () => {
    console.log("[desktop-shell] main window closed");
  });
}

// ─── Shutdown Lifecycle ───
Electrobun.events.on("before-quit", async () => {
  console.log("[desktop-shell] shutting down...");

  // Stop openchamber first (one-shot command)
  try {
    await stopOpenChamber();
  } catch (err) {
    console.warn("[desktop-shell] openchamber stop error:", err);
  }

  // Stop the session service
  await stopSessionService();
});

// ─── Entry Point ───
main().catch(error => {
  console.error("[desktop-shell] fatal error", error);
  void stopSessionService();
  process.exit(1);
});

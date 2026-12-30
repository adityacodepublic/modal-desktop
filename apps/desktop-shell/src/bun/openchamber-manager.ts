import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const OPENCHAMBER_PORT = "39200";
const OPENCHAMBER_RETRY_ATTEMPTS = 5;
const OPENCHAMBER_RETRY_DELAY_MS = 10_000;

let openChamberProcess: ChildProcess | null = null;

function resolveGlobalOpenChamberServer(): string | null {
  const bunInstall = process.env.BUN_INSTALL?.trim() || path.join(os.homedir(), ".bun");
  const candidate = path.join(
    bunInstall,
    "install",
    "global",
    "node_modules",
    "@openchamber",
    "web",
    "build",
    "server",
    "index.js",
  );
  return fs.existsSync(candidate) ? candidate : null;
}

function resolveBunBinary(): string {
  const bunInstall = process.env.BUN_INSTALL?.trim() || path.join(os.homedir(), ".bun");
  const exe = process.platform === "win32" ? "bun.exe" : "bun";
  const candidate = path.join(bunInstall, "bin", exe);
  return fs.existsSync(candidate) ? candidate : "bun";
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function isOpenChamberReachable(url: string): Promise<boolean> {
  try {
    const headResponse = await fetch(url, { method: "HEAD" });
    if (headResponse.ok) {
      return true;
    }
  } catch {}

  try {
    const getResponse = await fetch(url, { method: "GET" });
    return getResponse.ok;
  } catch {
    return false;
  }
}

/**
 * Start OpenChamber on port 39200.
 * Prefers running @openchamber/web's server directly under Bun so older system
 * Node versions (missing module.registerHooks) don't crash startup.
 */
export async function startOpenChamber(env?: Record<string, string>): Promise<void> {
  const serverEntry = resolveGlobalOpenChamberServer();

  if (serverEntry) {
    const bunBin = resolveBunBinary();
    console.log(`[desktop-shell] running: ${bunBin} ${serverEntry} --port ${OPENCHAMBER_PORT}`);
    const proc = spawn(bunBin, [serverEntry, "--port", OPENCHAMBER_PORT], {
      stdio: "inherit",
      env: { ...process.env, ...env },
      windowsHide: true,
    });
    openChamberProcess = proc;

    proc.on("error", err => {
      console.error("[desktop-shell] openchamber start error:", err.message);
    });

    proc.on("close", code => {
      if (openChamberProcess === proc) {
        openChamberProcess = null;
      }
      if (code !== 0) {
        console.warn(`[desktop-shell] openchamber exited with code ${code}`);
      }
    });
    return;
  }

  console.log(`[desktop-shell] running: openchamber -p ${OPENCHAMBER_PORT}`);
  return new Promise((resolve, reject) => {
    const proc = spawn("openchamber", ["-p", OPENCHAMBER_PORT], {
      stdio: "inherit",
      shell: true,
      env: { ...process.env, ...env },
      timeout: 60_000,
    });

    proc.on("error", err => {
      console.error("[desktop-shell] openchamber start error:", err.message);
      reject(err);
    });

    proc.on("close", code => {
      if (code === 0) {
        console.log("[desktop-shell] openchamber started successfully");
        resolve();
      } else {
        console.warn(`[desktop-shell] openchamber exited with code ${code}`);
        // Don't reject — openchamber might still work even with non-zero exit
        resolve();
      }
    });
  });
}

export async function waitForOpenChamber(
  url: string,
  attempts: number = OPENCHAMBER_RETRY_ATTEMPTS,
  delayMs: number = OPENCHAMBER_RETRY_DELAY_MS,
): Promise<boolean> {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (await isOpenChamberReachable(url)) {
      console.log(`[desktop-shell] openchamber reachable at ${url}`);
      return true;
    }

    console.warn(
      `[desktop-shell] openchamber not reachable at ${url} (attempt ${attempt}/${attempts})`,
    );

    if (attempt < attempts) {
      await sleep(delayMs);
    }
  }

  return false;
}

/**
 * Stop the OpenChamber server (kills the managed Bun child process if running,
 * and falls back to `openchamber stop` for CLI-launched instances).
 */
export async function stopOpenChamber(): Promise<void> {
  if (openChamberProcess && !openChamberProcess.killed) {
    const proc = openChamberProcess;
    openChamberProcess = null;
    try {
      if (process.platform === "win32" && proc.pid) {
        spawnSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], {
          stdio: "ignore",
          windowsHide: true,
        });
      } else {
        proc.kill();
      }
      console.log("[desktop-shell] stopped managed openchamber process");
      return;
    } catch (err) {
      console.warn("[desktop-shell] failed to kill managed openchamber process:", err);
    }
  }

  console.log("[desktop-shell] running: openchamber stop");
  return new Promise(resolve => {
    const proc = spawn("openchamber", ["stop"], {
      stdio: "inherit",
      shell: true,
      timeout: 30_000,
    });

    proc.on("error", err => {
      console.error("[desktop-shell] openchamber stop error:", err.message);
      resolve(); // Don't block shutdown
    });

    proc.on("close", code => {
      if (code === 0) {
        console.log("[desktop-shell] openchamber stopped successfully");
      } else {
        console.warn(`[desktop-shell] openchamber stop exited with code ${code}`);
      }
      resolve(); // Always resolve — don't block shutdown
    });
  });
}

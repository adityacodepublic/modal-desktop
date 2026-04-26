import { spawn } from "node:child_process";

const OPENCHAMBER_RETRY_ATTEMPTS = 5;
const OPENCHAMBER_RETRY_DELAY_MS = 10_000;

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
 * Run `openchamber -p 39200` as a one-shot command.
 * This starts the OpenChamber service/environment.
 */
export async function startOpenChamber(env?: Record<string, string>): Promise<void> {
  console.log("[desktop-shell] running: openchamber -p 39200");
  return new Promise((resolve, reject) => {
    const proc = spawn("openchamber", ["-p", "39200"], {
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
 * Run `openchamber stop` as a one-shot command.
 * This stops the OpenChamber service/environment.
 */
export async function stopOpenChamber(): Promise<void> {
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

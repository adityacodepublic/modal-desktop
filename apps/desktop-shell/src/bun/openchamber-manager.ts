import { spawn } from "node:child_process";

/**
 * Run `openchamber` as a one-shot command.
 * This starts the OpenChamber service/environment.
 */
export async function startOpenChamber(env?: Record<string, string>): Promise<void> {
  console.log("[desktop-shell] running: openchamber");
  return new Promise((resolve, reject) => {
    const proc = spawn("openchamber", [], {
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

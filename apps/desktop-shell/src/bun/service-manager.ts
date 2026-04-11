import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  SERVICE_READY_POLL_MS,
  SERVICE_READY_TIMEOUT_MS,
  SESSION_SERVICE_BASE_URL,
  SESSION_SERVICE_PORT,
} from "../shared/env";

let serviceProcess: ChildProcess | null = null;

function findWorkspaceRoot(): string {
  const markerSegments = ["apps", "session-service", "main.ts"];
  let cursor = resolve(process.cwd());

  while (true) {
    if (existsSync(join(cursor, ...markerSegments))) {
      return cursor;
    }

    const parent = dirname(cursor);
    if (parent === cursor) {
      break;
    }
    cursor = parent;
  }

  throw new Error("Could not resolve workspace root containing apps/session-service/main.ts");
}

async function waitForServiceReady(): Promise<void> {
  const startedAt = Date.now();

  while (Date.now() - startedAt < SERVICE_READY_TIMEOUT_MS) {
    try {
      const response = await fetch(`${SESSION_SERVICE_BASE_URL}/sessions`);
      if (response.ok) {
        return;
      }
    } catch {}

    await Bun.sleep(SERVICE_READY_POLL_MS);
  }

  throw new Error(`session-service did not become ready in ${SERVICE_READY_TIMEOUT_MS}ms`);
}

export async function startSessionService(): Promise<void> {
  if (serviceProcess && !serviceProcess.killed) {
    return;
  }

  const workspaceRoot = findWorkspaceRoot();
  const sessionServiceDir = join(workspaceRoot, "apps", "session-service");
  serviceProcess = spawn("bun", ["run", "main.ts"], {
    cwd: sessionServiceDir,
    env: {
      ...process.env,
      SESSION_SERVICE_PORT: String(SESSION_SERVICE_PORT),
    },
    stdio: "inherit",
  });

  serviceProcess.on("exit", code => {
    console.log(`[desktop-shell] session-service exited with code ${code ?? "null"}`);
    serviceProcess = null;
  });

  await waitForServiceReady();
  console.log(`[desktop-shell] session-service ready at ${SESSION_SERVICE_BASE_URL}`);
}

export function stopSessionService(): void {
  if (!serviceProcess || serviceProcess.killed) {
    return;
  }

  serviceProcess.kill("SIGTERM");
}

import {
  startSessionServiceServer,
  type StartedSessionService,
} from "../../../session-service/index.ts";
import { type SessionServiceRuntimeOptions } from "../../../session-service/config.ts";
import { SERVICE_READY_POLL_MS, SERVICE_READY_TIMEOUT_MS, SESSION_SERVICE_BASE_URL } from "../shared/env";

let serviceRuntime: StartedSessionService | null = null;
let startupPromise: Promise<void> | null = null;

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

/**
 * Start the bundled session-service in-process.
 */
export async function startSessionService(
  options: SessionServiceRuntimeOptions & { extraEnv?: Record<string, string> }
): Promise<void> {
  if (serviceRuntime) {
    return;
  }
  if (startupPromise) {
    await startupPromise;
    return;
  }

  startupPromise = (async () => {
    if (options.extraEnv) {
      Object.assign(process.env, options.extraEnv);
    }

    try {
      serviceRuntime = await startSessionServiceServer(options);
      await waitForServiceReady();
      console.log(`[desktop-shell] session-service ready at ${SESSION_SERVICE_BASE_URL}`);
    } catch (error) {
      if (serviceRuntime) {
        await serviceRuntime.stop();
        serviceRuntime = null;
      }
      throw error;
    }
  })();

  try {
    await startupPromise;
  } finally {
    startupPromise = null;
  }
}

export async function stopSessionService(): Promise<void> {
  if (!serviceRuntime) {
    return;
  }

  const runtime = serviceRuntime;
  serviceRuntime = null;
  await runtime.stop();
}

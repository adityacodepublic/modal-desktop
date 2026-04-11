import { createOpencodeClient } from "@opencode-ai/sdk";
import { OPENCODE_BASE_URL, OPENCODE_HOST, OPENCODE_PORT, PROJECT_ROOT } from "./config.ts";

async function sleep(ms: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, ms));
}

async function isHealthy(baseUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/global/health`);
    return response.ok;
  } catch {
    return false;
  }
}

function startOpencodeProcess(): void {
  const args = ["opencode", "serve", "--hostname", OPENCODE_HOST, "--port", String(OPENCODE_PORT)];
  const child = Bun.spawn(args, {
    cwd: PROJECT_ROOT,
    stdout: "inherit",
    stderr: "inherit",
  });

  void child.exited.then(code => {
    if (code !== 0) {
      console.warn(`[api-v3] OpenCode server process exited with code ${code}`);
    }
  });
}

export async function ensureOpencodeServer(): Promise<void> {
  if (await isHealthy(OPENCODE_BASE_URL)) {
    console.log("[api-v3] Connected to existing OpenCode server");
    return;
  }

  console.log(`[api-v3] Starting OpenCode server on ${OPENCODE_HOST}:${OPENCODE_PORT}...`);
  try {
    startOpencodeProcess();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to launch opencode serve: ${message}`);
  }

  for (let attempt = 0; attempt < 180; attempt += 1) {
    await sleep(250);
    if (await isHealthy(OPENCODE_BASE_URL)) {
      console.log("[api-v3] OpenCode server is ready");
      return;
    }
  }

  throw new Error(`Failed to connect to OpenCode server on ${OPENCODE_HOST}:${OPENCODE_PORT}`);
}

export function createClient() {
  return createOpencodeClient({ baseUrl: OPENCODE_BASE_URL });
}

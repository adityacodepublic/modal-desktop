import { createOpencodeClient } from "@opencode-ai/sdk";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type SessionServiceRuntimeConfig } from "./config.ts";

async function sleep(ms: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, ms));
}

async function isHealthy(baseUrl: string): Promise<boolean> {
  try {
    const infoRes = await fetch(`${baseUrl}/api/info`);
    if (infoRes.ok) {
      return true;
    }
  } catch {}
  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    if (healthRes.ok) {
      return true;
    }
  } catch {}
  try {
    const response = await fetch(`${baseUrl}/global/health`);
    return response.ok;
  } catch {
    return false;
  }
}

function resolveOpencodeBinary(): string {
  const override = process.env.OPENCODE_BIN;
  if (override) {
    return override;
  }

  if (process.platform === "win32") {
    const bunBinDir = join(homedir(), ".bun", "bin");
    const windowsCandidates = ["opencode.exe", "opencode.cmd"].map(file =>
      join(bunBinDir, file)
    );

    for (const candidate of windowsCandidates) {
      if (existsSync(candidate)) {
        return candidate;
      }
    }

    return "opencode.exe";
  }

  return "opencode";
}

function startOpencodeProcess(config: SessionServiceRuntimeConfig): void {
  const opencodeBinary = resolveOpencodeBinary();
  const args = [
    opencodeBinary,
    "serve",
    "--hostname",
    config.opencodeHost,
    "--port",
    String(config.opencodePort),
  ];
  const child = Bun.spawn(args, {
    cwd: config.projectRoot,
    stdout: "inherit",
    stderr: "inherit",
  });

  void child.exited.then(code => {
    if (code !== 0) {
      console.warn(`[api-v3] OpenCode server process exited with code ${code}`);
    }
  });
}

export async function ensureOpencodeServer(config: SessionServiceRuntimeConfig): Promise<void> {
  if (await isHealthy(config.opencodeBaseUrl)) {
    console.log(`[api-v3] Connected to existing OpenCode API at ${config.opencodeBaseUrl}`);
    return;
  }

  if (!config.manageOpencodeProcess) {
    console.log(
      `[api-v3] Waiting for external OpenCode API at ${config.opencodeBaseUrl}...`
    );
    for (let attempt = 0; attempt < 180; attempt += 1) {
      await sleep(250);
      if (await isHealthy(config.opencodeBaseUrl)) {
        console.log(`[api-v3] Connected to OpenCode API at ${config.opencodeBaseUrl}`);
        return;
      }
    }
    throw new Error(`Failed to connect to external OpenCode API at ${config.opencodeBaseUrl}`);
  }

  console.log(
    `[api-v3] Starting OpenCode server on ${config.opencodeHost}:${config.opencodePort}...`
  );
  try {
    startOpencodeProcess(config);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to launch opencode serve: ${message}`);
  }

  for (let attempt = 0; attempt < 180; attempt += 1) {
    await sleep(250);
    if (await isHealthy(config.opencodeBaseUrl)) {
      console.log("[api-v3] OpenCode server is ready");
      return;
    }
  }

  throw new Error(
    `Failed to connect to OpenCode server on ${config.opencodeHost}:${config.opencodePort}`
  );
}

export function createClient(config: SessionServiceRuntimeConfig) {
  return createOpencodeClient({ baseUrl: config.opencodeBaseUrl });
}

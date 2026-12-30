import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import {
  resolveRuntimeConfig,
  type SessionServiceRuntimeOptions,
} from "./config.ts";
import { SessionExporter } from "./exporter.ts";
import { loadIdentity, saveIdentity } from "./identity.ts";
import { ensureOpencodeServer, createClient } from "./opencode.ts";
import { RelayClient, registerNode } from "./relay-client.ts";
import { buildApp, buildCommandExecutor } from "./routes.ts";
import { SessionService } from "./session-service.ts";
import { startRelaySocket } from "./ws-client.ts";

export interface StartedSessionService {
  stop(): Promise<void>;
}

export async function startSessionServiceServer(
  options: SessionServiceRuntimeOptions = {}
): Promise<StartedSessionService> {
  const config = resolveRuntimeConfig(options);

  // The desktop shell runs the service against a user-scoped workspace.
  // Ensure those directories exist before spawning child processes with `cwd`.
  await mkdir(config.projectRoot, { recursive: true });
  await mkdir(config.chatsDir, { recursive: true });
  await mkdir(dirname(config.identityPath), { recursive: true });

  await ensureOpencodeServer(config);

  const existingIdentity = await loadIdentity(config.identityPath);
  const registeredIdentity = await registerNode({
    relayBaseUrl: config.relayBaseUrl,
    name: config.nodeName,
    existingCode: existingIdentity?.code,
  });
  await saveIdentity(config.identityPath, registeredIdentity);

  const relayClient = new RelayClient(config.relayBaseUrl, registeredIdentity);
  const client = createClient(config);
  const exporter = new SessionExporter(
    config.projectRoot,
    config.chatsDir,
    config.opencodeBaseUrl
  );
  const service = new SessionService(
    client,
    exporter,
    config.projectRoot,
    config.opencodeBaseUrl
  );
  const executeCommand = buildCommandExecutor(service);

  const stopRelaySocket = startRelaySocket({
    getWsUrl: () => relayClient.wsUrl,
    nodeId: relayClient.nodeId,
    execute: executeCommand,
  });

  const app = buildApp({
    service,
    relayClient,
    nodeId: relayClient.nodeId,
    onIdentityUpdated: async identity => {
      await saveIdentity(config.identityPath, identity);
    },
  });

  console.log(`[api-v3] Session API v3 running on http://localhost:${config.apiPort}`);
  console.log(`[api-v3] Relay: ${config.relayBaseUrl}`);
  console.log(`[api-v3] Node ID: ${registeredIdentity.nodeId}`);
  console.log(`[api-v3] Node Code: ${registeredIdentity.code}`);
  console.log("[api-v3] Endpoints:");
  console.log("[api-v3]   GET  /network/list");
  console.log("[api-v3]   POST /network/elect");
  console.log("[api-v3]   POST /network/reregister-name");
  console.log("[api-v3]   GET  /network/logs");
  console.log("[api-v3]   POST /session/start");
  console.log("[api-v3]   POST /capture/snapshot");
  console.log("[api-v3]   GET  /sessions");
  console.log("[api-v3]   GET  /session/:id/updates");

  const server = Bun.serve({
    port: config.apiPort,
    fetch: app.fetch,
  });

  return {
    async stop(): Promise<void> {
      stopRelaySocket();
      server.stop(true);
    },
  };
}

export async function main(): Promise<void> {
  await startSessionServiceServer();
}

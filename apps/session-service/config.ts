import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DEFAULT_OPENCODE_HOST = "127.0.0.1";
const DEFAULT_OPENCODE_PORT = 4096;
const DEFAULT_RELAY_BASE_URL = "http://127.0.0.1:8787";

export interface SessionServiceRuntimeOptions {
  apiPort?: number;
  relayBaseUrl?: string;
  nodeName?: string;
  projectRoot?: string;
  chatsDir?: string;
  identityPath?: string;
  opencodeHost?: string;
  opencodePort?: number;
  opencodeBaseUrl?: string;
}

export interface SessionServiceRuntimeConfig {
  apiPort: number;
  relayBaseUrl: string;
  nodeName: string;
  projectRoot: string;
  chatsDir: string;
  identityPath: string;
  opencodeHost: string;
  opencodePort: number;
  opencodeBaseUrl: string;
  manageOpencodeProcess: boolean;
}

export function resolveRuntimeConfig(
  options: SessionServiceRuntimeOptions = {}
): SessionServiceRuntimeConfig {
  const projectRoot =
    options.projectRoot || process.env.SESSION_SERVICE_PROJECT_ROOT || DEFAULT_PROJECT_ROOT;
  const chatsDir =
    options.chatsDir || process.env.SESSION_SERVICE_CHATS_DIR || join(projectRoot, "manager/chats");
  const identityPath =
    options.identityPath ||
    process.env.SESSION_SERVICE_IDENTITY_PATH ||
    process.env.SESSION_API_V3_IDENTITY_PATH ||
    join(projectRoot, "manager/node.identity.json");
  const apiPort = Number(
    options.apiPort ||
      process.env.SESSION_SERVICE_PORT ||
      process.env.SESSION_API_V3_PORT ||
      "3458"
  );
  const relayBaseUrl =
    options.relayBaseUrl || process.env.RELAY_BASE_URL || DEFAULT_RELAY_BASE_URL;
  const nodeName = options.nodeName || process.env.NODE_NAME || `node-${Bun.env.USER || "local"}`;
  const opencodeHost = options.opencodeHost || DEFAULT_OPENCODE_HOST;
  const opencodePort = Number(options.opencodePort || DEFAULT_OPENCODE_PORT);
  const explicitBaseUrl = (
    options.opencodeBaseUrl ||
    process.env.OPENCODE_BASE_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  return {
    apiPort,
    relayBaseUrl,
    nodeName,
    projectRoot,
    chatsDir,
    identityPath,
    opencodeHost,
    opencodePort,
    opencodeBaseUrl: explicitBaseUrl || `http://${opencodeHost}:${opencodePort}`,
    manageOpencodeProcess: !explicitBaseUrl,
  };
}

import { resolveRuntimeConfig, type SessionServiceRuntimeOptions } from "./config.ts";

export function getRelayBaseUrl(options?: SessionServiceRuntimeOptions): string {
  return resolveRuntimeConfig(options).relayBaseUrl;
}

export function getNodeName(options?: SessionServiceRuntimeOptions): string {
  return resolveRuntimeConfig(options).nodeName;
}

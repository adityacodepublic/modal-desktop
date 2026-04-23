/**
 * Runtime configuration helper.
 *
 * When running inside the ElectroBun desktop shell, config values are injected
 * into `window.__MODAL_CONFIG__` via a preload script (populated from
 * ~/.modal-desktop/config.json). In dev mode (plain Vite), values come from
 * VITE_* environment variables in .env.
 *
 * Usage:
 *   import { runtimeConfig } from "@/lib/runtime-config";
 *   const key = runtimeConfig.GEMINI_API_KEY;
 */

interface ModalConfig {
  GEMINI_API_KEY: string;
  SESSION_API_BASE: string;
  HOST_URL: string;
  SUPABASE_ANON_KEY: string;
}

declare global {
  interface Window {
    __MODAL_CONFIG__?: Partial<ModalConfig>;
  }
}

function get(key: keyof ModalConfig, viteEnvKey: string, fallback: string = ""): string {
  // 1. Check runtime injection from desktop-shell preload
  const injected = window.__MODAL_CONFIG__?.[key];
  if (injected) return injected;

  // 2. Fall back to Vite build-time env vars (for dev mode)
  const viteVal = (import.meta.env as Record<string, string | undefined>)[viteEnvKey];
  if (viteVal) return viteVal;

  // 3. Hardcoded fallback
  return fallback;
}

export const runtimeConfig = {
  get GEMINI_API_KEY(): string {
    return get("GEMINI_API_KEY", "VITE_GEMINI_API_KEY");
  },
  /** Points to the local desktop session-service unless overridden in dev. */
  get SESSION_API_BASE(): string {
    return get("SESSION_API_BASE", "VITE_SESSION_API_BASE", "http://127.0.0.1:3458");
  },
  get HOST_URL(): string {
    return get("HOST_URL", "VITE_HOST_URL");
  },
  get SUPABASE_ANON_KEY(): string {
    return get("SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY");
  },
} as const;

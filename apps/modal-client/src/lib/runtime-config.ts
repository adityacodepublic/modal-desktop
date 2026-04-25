/**
 * Runtime configuration helper.
 *
 * When running inside the ElectroBun desktop shell, config values are injected
 * into `window.__MODAL_CONFIG__` via a preload script. In plain Vite dev mode,
 * values fall back to `VITE_*` environment variables from `.env`.
 */

interface ModalConfig {
  GEMINI_API_KEY: string;
  SESSION_API_BASE: string;
  HOST_URL: string;
  SUPABASE_ANON_KEY: string;
  OPENCHAMBER_URL: string;
  MODAL_APP_SERVER_URL: string;
}

declare global {
  interface Window {
    __MODAL_CONFIG__?: Partial<ModalConfig>;
  }
}

function get(
  key: keyof ModalConfig,
  viteEnvKey: string,
  fallback: string = "",
): string {
  const injected = window.__MODAL_CONFIG__?.[key];
  if (injected) {
    return injected;
  }

  const viteVal = (import.meta.env as Record<string, string | undefined>)[
    viteEnvKey
  ];
  if (viteVal) {
    return viteVal;
  }

  return fallback;
}

export const runtimeConfig = {
  get GEMINI_API_KEY(): string {
    return get("GEMINI_API_KEY", "VITE_GEMINI_API_KEY");
  },
  get SESSION_API_BASE(): string {
    return get("SESSION_API_BASE", "VITE_SESSION_API_BASE", "http://127.0.0.1:3458");
  },
  get HOST_URL(): string {
    return get("HOST_URL", "VITE_HOST_URL");
  },
  get SUPABASE_ANON_KEY(): string {
    return get("SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY");
  },
  get OPENCHAMBER_URL(): string {
    return get(
      "OPENCHAMBER_URL",
      "VITE_OPENCHAMBER_URL",
      "http://127.0.0.1:39200",
    );
  },
  get MODAL_APP_SERVER_URL(): string {
    return get("MODAL_APP_SERVER_URL", "VITE_MODAL_APP_SERVER_URL");
  },
} as const;

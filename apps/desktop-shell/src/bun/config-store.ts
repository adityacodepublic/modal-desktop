import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { decryptForCurrentUser, encryptForCurrentUser } from "./secure-store";

const CONFIG_DIR = join(homedir(), ".modal-desktop");
const CONFIG_PATH = join(CONFIG_DIR, "config.json");
const SESSION_SERVICE_ROOT = join(CONFIG_DIR, "session-service");
const SESSION_SERVICE_PROJECT_ROOT = join(SESSION_SERVICE_ROOT, "workspace");

export interface ModalDesktopConfig {
  geminiApiKey: string;
  geminiApiKeyEncrypted: string;
  hostUrl: string;
  supabaseAnonKey: string;
  installedAt: string;
  watchUserId: string;
  watchUserName: string;
  setupComplete: boolean;
}

function defaultConfig(): ModalDesktopConfig {
  return {
    geminiApiKey: "",
    geminiApiKeyEncrypted: "",
    hostUrl: "",
    supabaseAnonKey: "",
    installedAt: "",
    watchUserId: "",
    watchUserName: "",
    setupComplete: false,
  };
}

function ensureConfigDir(): void {
  if (!existsSync(CONFIG_DIR)) {
    mkdirSync(CONFIG_DIR, { recursive: true });
  }
}

export function loadConfig(): ModalDesktopConfig {
  let config = defaultConfig();
  let raw = "";

  try {
    if (!existsSync(CONFIG_PATH)) {
      return config;
    }
    raw = readFileSync(CONFIG_PATH, "utf-8");
  } catch {
    return config;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<ModalDesktopConfig>;
    config = { ...defaultConfig(), ...parsed };
  } catch {
    return config;
  }

  if (config.geminiApiKeyEncrypted) {
    try {
      config.geminiApiKey = decryptForCurrentUser(config.geminiApiKeyEncrypted);
    } catch {
      config.geminiApiKey = "";
      config.setupComplete = false;
    }
    return config;
  }

  // Migrate legacy plaintext configs to encrypted-at-rest storage.
  if (config.geminiApiKey) {
    try {
      saveConfig(config);
    } catch {
      // Leave the in-memory value available for this run even if migration fails.
    }
  }

  return config;
}

export function saveConfig(config: ModalDesktopConfig): void {
  ensureConfigDir();
  const persisted: ModalDesktopConfig = {
    ...config,
    geminiApiKeyEncrypted: config.geminiApiKey
      ? encryptForCurrentUser(config.geminiApiKey)
      : "",
    geminiApiKey: "",
  };
  writeFileSync(CONFIG_PATH, JSON.stringify(persisted, null, 2), "utf-8");
}

export function isSetupComplete(): boolean {
  const config = loadConfig();
  return config.setupComplete && !!config.geminiApiKey && hasTrackingIdentity(config);
}

export function getGeminiApiKey(): string {
  return loadConfig().geminiApiKey;
}

export function hasTrackingIdentity(config: ModalDesktopConfig): boolean {
  return config.watchUserId.trim().length > 0 && config.watchUserName.trim().length > 0;
}

export function getWatchUserId(): string {
  return loadConfig().watchUserId;
}

export function getWatchUserName(): string {
  return loadConfig().watchUserName;
}

export function getConfigDir(): string {
  return CONFIG_DIR;
}

export function getConfigPath(): string {
  return CONFIG_PATH;
}

export function getSessionServiceRuntimePaths(): {
  rootDir: string;
  projectRoot: string;
  chatsDir: string;
  identityPath: string;
} {
  return {
    rootDir: SESSION_SERVICE_ROOT,
    projectRoot: SESSION_SERVICE_PROJECT_ROOT,
    chatsDir: join(SESSION_SERVICE_PROJECT_ROOT, "manager", "chats"),
    identityPath: join(SESSION_SERVICE_PROJECT_ROOT, "manager", "node.identity.json"),
  };
}

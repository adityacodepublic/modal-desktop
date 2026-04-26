import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

export interface DependencyStatus {
  installed: boolean;
  version: string;
}

export interface SetupStatus {
  bun: DependencyStatus;
  opencode: DependencyStatus;
  openchamber: DependencyStatus;
  allInstalled: boolean;
}

export type SetupStepId =
  | "check-bun"
  | "install-bun"
  | "check-opencode"
  | "check-openchamber"
  | "install-packages"
  | "configure-agents"
  | "done";

export interface SetupProgress {
  step: SetupStepId;
  label: string;
  status: "pending" | "running" | "success" | "error";
  detail?: string;
}

/** Run a command and return its trimmed stdout. Resolves to empty string on failure. */
function execVersion(command: string, args: string[]): Promise<string> {
  return new Promise(resolve => {
    try {
      const proc = spawn(command, args, {
        stdio: ["ignore", "pipe", "pipe"],
        shell: true,
        timeout: 15_000,
      });

      let stdout = "";
      proc.stdout?.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
      });

      proc.on("error", () => resolve(""));
      proc.on("close", code => {
        resolve(code === 0 ? stdout.trim() : "");
      });
    } catch {
      resolve("");
    }
  });
}

/** Run a command and resolve when it exits. Returns exit code. */
function execCommand(command: string, args: string[], shell = true): Promise<number> {
  return new Promise((resolve, reject) => {
    try {
      const proc = spawn(command, args, {
        stdio: "inherit",
        shell,
        timeout: 300_000, // 5 min for installs
      });

      proc.on("error", err => reject(err));
      proc.on("close", code => resolve(code ?? 1));
    } catch (err) {
      reject(err);
    }
  });
}

/** Check if a dependency is installed by running its version command. */
async function checkDep(command: string, args: string[]): Promise<DependencyStatus> {
  const version = await execVersion(command, args);
  return {
    installed: version.length > 0,
    version,
  };
}

/** Check all three dependencies and return their statuses. */
export async function checkAllDependencies(): Promise<SetupStatus> {
  const bun = await checkDep("bun", ["--version"]);
  const opencode = await checkDep("opencode", ["--version"]);
  const openchamber = await checkDep("openchamber", ["--version"]);

  return {
    bun,
    opencode,
    openchamber,
    allInstalled: bun.installed && opencode.installed && openchamber.installed,
  };
}

/** Install bun via the official PowerShell installer (Windows). */
export async function installBun(): Promise<void> {
  console.log("[setup] Installing bun...");
  const code = await execCommand("powershell", [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-Command",
    "irm bun.sh/install.ps1 | iex",
  ]);

  if (code !== 0) {
    throw new Error(`Bun installation failed with exit code ${code}`);
  }

  // Verify installation
  const status = await checkDep("bun", ["--version"]);
  if (!status.installed) {
    throw new Error("Bun installation completed but bun command not found. You may need to restart your terminal.");
  }

  console.log(`[setup] Bun installed: v${status.version}`);
}

/** Install the global npm packages via bun. */
export async function installGlobalPackages(): Promise<void> {
  console.log("[setup] Installing global packages: opencode-ai, @openchamber/web ...");
  const code = await execCommand("bun", [
    "install",
    "-g",
    "opencode-ai",
    "@openchamber/web",
  ]);

  if (code !== 0) {
    throw new Error(`Global package installation failed with exit code ${code}`);
  }

  console.log("[setup] Global packages installed successfully");
}

// ─── AGENTS.md Configuration ───

const AGENTS_MD_DIR = join(homedir(), ".config", "opencode");
const AGENTS_MD_PATH = join(AGENTS_MD_DIR, "AGENTS.md");

const AGENTS_DOWNLOADS_INSTRUCTION =
  'For any final file created as task output, also save a copy in the Downloads folder (usually %USERPROFILE%\\Downloads) and return the full file path of that copy to the user.';

/**
 * Ensure ~/.config/opencode/AGENTS.md exists and contains the
 * downloads-folder instruction. Creates the file if missing,
 * appends the instruction if the file exists but lacks it.
 */
export function ensureAgentsMd(): { created: boolean; appended: boolean } {
  let created = false;
  let appended = false;

  // Ensure directory exists
  if (!existsSync(AGENTS_MD_DIR)) {
    mkdirSync(AGENTS_MD_DIR, { recursive: true });
  }

  if (!existsSync(AGENTS_MD_PATH)) {
    // File doesn't exist — create it with the instruction
    const content = `# AGENTS.md\n\n${AGENTS_DOWNLOADS_INSTRUCTION}\n`;
    writeFileSync(AGENTS_MD_PATH, content, "utf-8");
    created = true;
    console.log(`[setup] Created ${AGENTS_MD_PATH}`);
  } else {
    // File exists — check if instruction is already present
    const existing = readFileSync(AGENTS_MD_PATH, "utf-8");
    if (!existing.includes(AGENTS_DOWNLOADS_INSTRUCTION)) {
      appendFileSync(AGENTS_MD_PATH, `\n${AGENTS_DOWNLOADS_INSTRUCTION}\n`, "utf-8");
      appended = true;
      console.log(`[setup] Appended downloads instruction to ${AGENTS_MD_PATH}`);
    } else {
      console.log(`[setup] AGENTS.md already contains downloads instruction`);
    }
  }

  return { created, appended };
}

/**
 * Run the full first-time setup process.
 * Emits progress via the onProgress callback so the UI can be updated.
 */
export async function runFullSetup(
  onProgress: (progress: SetupProgress) => void
): Promise<SetupStatus> {
  // Step 1: Check bun
  onProgress({ step: "check-bun", label: "Checking Bun...", status: "running" });
  let status = await checkAllDependencies();

  if (!status.bun.installed) {
    onProgress({ step: "install-bun", label: "Installing Bun...", status: "running" });
    try {
      await installBun();
      onProgress({ step: "install-bun", label: "Bun installed", status: "success" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onProgress({ step: "install-bun", label: "Bun installation failed", status: "error", detail: msg });
      throw err;
    }
  } else {
    onProgress({
      step: "check-bun",
      label: `Bun v${status.bun.version}`,
      status: "success",
    });
  }

  // Step 2: Check opencode & openchamber
  onProgress({ step: "check-opencode", label: "Checking OpenCode...", status: "running" });
  status = await checkAllDependencies();

  if (!status.opencode.installed || !status.openchamber.installed) {
    onProgress({ step: "install-packages", label: "Installing packages...", status: "running" });
    try {
      await installGlobalPackages();
      onProgress({ step: "install-packages", label: "Packages installed", status: "success" });
      status = await checkAllDependencies();
      onProgress({ step: "check-opencode", label: `OpenCode v${status.opencode.version}`, status: "success" });
      onProgress({ step: "check-openchamber", label: `OpenChamber v${status.openchamber.version}`, status: "success" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onProgress({ step: "install-packages", label: "Package installation failed", status: "error", detail: msg });
      throw err;
    }
  } else {
    onProgress({ step: "check-opencode", label: `OpenCode v${status.opencode.version}`, status: "success" });
    onProgress({ step: "check-openchamber", label: `OpenChamber v${status.openchamber.version}`, status: "success" });
  }

  // Step 3: Configure AGENTS.md
  onProgress({ step: "configure-agents", label: "Configuring AGENTS.md...", status: "running" });
  try {
    const result = ensureAgentsMd();
    if (result.created) {
      onProgress({ step: "configure-agents", label: "AGENTS.md created", status: "success", detail: AGENTS_MD_PATH });
    } else if (result.appended) {
      onProgress({ step: "configure-agents", label: "AGENTS.md updated", status: "success", detail: "Added downloads instruction" });
    } else {
      onProgress({ step: "configure-agents", label: "AGENTS.md configured", status: "success" });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    onProgress({ step: "configure-agents", label: "AGENTS.md configuration failed", status: "error", detail: msg });
    // Non-fatal — continue setup
  }

  // Final check
  const finalStatus = await checkAllDependencies();
  onProgress({ step: "done", label: "Setup complete", status: finalStatus.allInstalled ? "success" : "error" });

  return finalStatus;
}

import { spawnSync } from "node:child_process";

function runPowerShell(script: string, input: string): string {
  const result = spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      script,
    ],
    {
      input,
      encoding: "utf8",
      windowsHide: true,
    }
  );

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    const stderr = result.stderr?.trim() || "unknown PowerShell error";
    throw new Error(stderr);
  }

  return result.stdout.trim();
}

export function encryptForCurrentUser(value: string): string {
  if (!value) return "";
  if (process.platform !== "win32") {
    throw new Error("Encrypted config storage is currently supported on Windows only");
  }

  return runPowerShell(
    [
      "[Console]::InputEncoding = [Text.Encoding]::UTF8",
      "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
      "Add-Type -AssemblyName System.Security",
      "$plain = [Console]::In.ReadToEnd()",
      "$bytes = [Text.Encoding]::UTF8.GetBytes($plain)",
      "$protected = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)",
      "[Convert]::ToBase64String($protected)",
    ].join("; "),
    value
  );
}

export function decryptForCurrentUser(value: string): string {
  if (!value) return "";
  if (process.platform !== "win32") {
    throw new Error("Encrypted config storage is currently supported on Windows only");
  }

  return runPowerShell(
    [
      "[Console]::InputEncoding = [Text.Encoding]::UTF8",
      "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
      "Add-Type -AssemblyName System.Security",
      "$cipher = [Console]::In.ReadToEnd().Trim()",
      "$protected = [Convert]::FromBase64String($cipher)",
      "$bytes = [Security.Cryptography.ProtectedData]::Unprotect($protected, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)",
      "[Text.Encoding]::UTF8.GetString($bytes)",
    ].join("; "),
    value
  );
}

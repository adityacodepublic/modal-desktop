import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { ExportedSession, SessionLifecycle } from "./types.ts";

function toDayKey(timestampMs: number): string {
  const date = new Date(timestampMs);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

function extractMessageText(raw: unknown): string {
  const chunks: string[] = [];

  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    // OpenCode v2: { data: [{ type, content: [{ type: "text"|"tool", ... }] }] }
    const v2Messages = Array.isArray(obj.data) ? obj.data : Array.isArray(raw) ? raw : null;
    if (v2Messages) {
      // v2 returns newest-first; reverse so transcript reads chronologically.
      for (const message of [...v2Messages].reverse()) {
        if (!message || typeof message !== "object") continue;
        const msg = message as Record<string, unknown>;
        const content = Array.isArray(msg.content) ? msg.content : [];
        for (const block of content) {
          if (!block || typeof block !== "object") continue;
          const b = block as Record<string, unknown>;
          if (b.type === "text" && typeof b.text === "string" && b.text.trim()) {
            chunks.push(b.text.trim());
          } else if (b.type === "tool" && typeof b.name === "string") {
            const state = (b.state as Record<string, unknown> | undefined) || {};
            const status = typeof state.status === "string" ? state.status : "unknown";
            const title = typeof state.title === "string" ? state.title : b.name;
            chunks.push(`## Tool: ${b.name}\n**Description:** ${title}\n**Status:** ${status}`);
          }
        }
      }
      return chunks.filter(Boolean).join("\n\n").trim();
    }
  }

  const session = raw as ExportedSession;
  for (const message of session?.messages || []) {
    for (const part of message.parts || []) {
      if (part.type === "text" && part.text) {
        chunks.push(part.text.trim());
      }

      if (part.type === "tool" && part.tool) {
        const status = part.state?.status || "unknown";
        const title = part.state?.title || part.tool;
        chunks.push(`## Tool: ${part.tool}\n**Description:** ${title}\n**Status:** ${status}`);
      }
    }
  }

  return chunks.filter(Boolean).join("\n\n").trim();
}

export class SessionExporter {
  constructor(
    private readonly projectRoot: string,
    private readonly chatsDir: string,
    private readonly opencodeBaseUrl: string = "http://127.0.0.1:39200"
  ) {}

  private sessionDir(sessionId: string): string {
    return join(this.chatsDir, sessionId);
  }

  async exportSession(sessionId: string, status: SessionLifecycle, title: string): Promise<string> {
    const url = `${this.opencodeBaseUrl}/api/session/${encodeURIComponent(sessionId)}/message?limit=50`;
    const response = await fetch(url);
    const raw = await response.text();

    if (!response.ok) {
      throw new Error(raw || `session fetch failed with status ${response.status}`);
    }

    const parsed = raw ? JSON.parse(raw) : {};
    const markdown = extractMessageText(parsed);
    const created =
      (parsed as { info?: { time?: { created?: number } } })?.info?.time?.created ?? Date.now();
    const dayKey = toDayKey(created);
    const safeTitle =
      (title || basename(sessionId)).replace(/[\\/:*?"<>|]/g, "-").trim() || "Untitled";
    const fileName = `${dayKey}-${safeTitle}.md`;

    const targetDir = this.sessionDir(sessionId);
    const targetPath = join(targetDir, fileName);

    await ensureDir(dirname(targetPath));
    await writeFile(targetPath, markdown, "utf-8");

    return targetPath;
  }

  async readLatestTail(sessionId: string, maxChars: number): Promise<string> {
    const targetDir = this.sessionDir(sessionId);

    let files: string[] = [];
    try {
      files = (await readdir(targetDir)).filter(name => name.endsWith(".md"));
    } catch {
      return "";
    }

    if (files.length === 0) {
      return "";
    }

    let latestPath = "";
    let latestMtime = 0;

    for (const name of files) {
      const fullPath = join(targetDir, name);
      const metadata = await stat(fullPath);
      if (metadata.mtimeMs > latestMtime) {
        latestMtime = metadata.mtimeMs;
        latestPath = fullPath;
      }
    }

    if (!latestPath) {
      return "";
    }

    const content = await readFile(latestPath, "utf-8");
    if (content.length <= maxChars) {
      return content;
    }

    return content.slice(content.length - maxChars);
  }
}

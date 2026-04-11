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

function extractMessageText(session: ExportedSession): string {
  const chunks: string[] = [];

  for (const message of session.messages || []) {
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
    private readonly chatsDir: string
  ) {}

  private sessionDir(sessionId: string): string {
    return join(this.chatsDir, sessionId);
  }

  async exportSession(sessionId: string, status: SessionLifecycle, title: string): Promise<string> {
    const url = `http://127.0.0.1:4096/session/${encodeURIComponent(
      sessionId
    )}?directory=${encodeURIComponent(this.projectRoot)}`;
    const response = await fetch(url);
    const raw = await response.text();

    if (!response.ok) {
      throw new Error(raw || `session fetch failed with status ${response.status}`);
    }

    const parsed = (raw ? JSON.parse(raw) : {}) as ExportedSession;
    const markdown = extractMessageText(parsed);
    const created = parsed?.info?.time?.created ?? Date.now();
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

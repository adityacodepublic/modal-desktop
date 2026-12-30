import type { SessionExporter } from "./exporter.ts";
import type { SessionLifecycle, SessionSummary, StartSessionResponse } from "./types.ts";

type SessionStatusValue = { type: "idle" | "busy" | "retry"; [key: string]: unknown };
type SessionStatusMap = Record<string, SessionStatusValue | undefined>;

type SessionStartInput = {
  sessionId?: string;
  prompt: string;
  model?: string;
};

type SessionDetails = {
  id: string;
  title: string;
  createdAt?: number;
};

function extractCreatedAt(value: unknown): number | undefined {
  if (!value || typeof value !== "object") return undefined;
  const root = value as Record<string, unknown>;

  const direct = root.created;
  if (typeof direct === "number" && Number.isFinite(direct)) return direct;

  const time = root.time;
  if (time && typeof time === "object") {
    const created = (time as Record<string, unknown>).created;
    if (typeof created === "number" && Number.isFinite(created)) return created;
  }

  const info = root.info;
  if (info && typeof info === "object") {
    const createdFromInfo = extractCreatedAt(info);
    if (typeof createdFromInfo === "number") return createdFromInfo;
  }

  return undefined;
}

function isWithinRecentDays(timestamp: number, numberOfDaysBefore: number): boolean {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const rangeStart = start - numberOfDaysBefore * 24 * 60 * 60 * 1000;
  const end = start + 24 * 60 * 60 * 1000;
  return timestamp >= rangeStart && timestamp < end;
}

function normalizeNumberOfDaysBefore(numberOfDaysBefore: number): number {
  if (!Number.isInteger(numberOfDaysBefore) || numberOfDaysBefore < 0 || numberOfDaysBefore > 5) {
    throw new Error("numberOfDaysBefore must be an integer between 0 and 5");
  }
  return numberOfDaysBefore;
}

function unwrap<T>(result: any): T {
  if (result && typeof result === "object" && "error" in result && result.error) {
    throw new Error(JSON.stringify(result.error));
  }
  return (result?.data || result) as T;
}

function toModel(model?: string): { providerID: string; id: string } | undefined {
  if (!model?.trim()) return undefined;
  const trimmed = model.trim();
  const [providerID, id] = trimmed.includes("/") ? trimmed.split("/", 2) : ["", trimmed];
  if (!id) return undefined;
  return { providerID, id };
}

function unwrapData<T>(parsed: unknown): T {
  if (parsed && typeof parsed === "object" && "data" in parsed) {
    return (parsed as { data: T }).data;
  }
  return parsed as T;
}

function withDirectory(path: string, projectRoot: string): string {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}directory=${encodeURIComponent(projectRoot)}`;
}

async function fetchOpencodeJSON<T>(
  opencodeBaseUrl: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(`${opencodeBaseUrl}${path}`, init);
  const text = await response.text();
  if (!response.ok) {
    throw new Error(text || `${path} failed with status ${response.status}`);
  }
  if (!text) return {} as T;
  const trimmed = text.trimStart();
  if (trimmed.startsWith("<")) {
    throw new Error(
      `OpenCode API at ${opencodeBaseUrl}${path} returned HTML instead of JSON (expected OpenCode v2 /api endpoint)`
    );
  }
  return unwrapData<T>(JSON.parse(text));
}

async function getSessionStatusMap(opencodeBaseUrl: string): Promise<SessionStatusMap> {
  const data = await fetchOpencodeJSON<unknown>(opencodeBaseUrl, "/api/session/active");
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return {};
  }
  return data as SessionStatusMap;
}

async function getSessionDetails(
  opencodeBaseUrl: string,
  sessionID: string
): Promise<SessionDetails | null> {
  const response = await fetch(
    `${opencodeBaseUrl}/api/session/${encodeURIComponent(sessionID)}`
  );

  if (response.status === 404) {
    return null;
  }

  const text = await response.text();
  if (!response.ok) {
    throw new Error(text || `session lookup failed with status ${response.status}`);
  }

  const parsed = text ? unwrapData<SessionDetails>(JSON.parse(text)) : null;
  if (!parsed?.id) return null;
  return {
    id: parsed.id,
    title: parsed.title || "Untitled",
    createdAt: extractCreatedAt(parsed),
  };
}

function mapToLifecycle(statusMap: SessionStatusMap, sessionID: string): SessionLifecycle {
  const entry = statusMap[sessionID];
  if (!entry) return "finished";
  const stateType = typeof entry === "object" ? entry.type : undefined;
  if (stateType === "idle") return "finished";
  return "running";
}

function stripToolBlocks(markdown: string): string {
  if (!markdown) return markdown;

  const lines = markdown.split("\n");
  const output: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i] || "";
    const next = lines[i + 1] || "";
    const nextNext = lines[i + 2] || "";

    if (
      current.startsWith("## Tool:") &&
      next.startsWith("**Description:**") &&
      nextNext.startsWith("**Status:**")
    ) {
      i += 2;
      continue;
    }

    output.push(current);
  }

  const withoutTools = output.join("\n");
  return withoutTools
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+/, "")
    .replace(/\n+$/, "");
}

async function switchSessionModelIfValid(
  opencodeBaseUrl: string,
  sessionID: string,
  model?: { providerID: string; id: string }
): Promise<void> {
  if (!model || !model.providerID || !model.id) return;
  try {
    const response = await fetch(
      `${opencodeBaseUrl}/api/session/${encodeURIComponent(sessionID)}/model`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model }),
      }
    );
    if (!response.ok) {
      const text = await response.text();
      console.warn(
        `[api-v3] Ignoring unavailable model ${model.providerID}/${model.id} for ${sessionID}: ${response.status} ${text.slice(0, 160)}`
      );
    }
  } catch (err) {
    console.warn(
      `[api-v3] Failed to switch model for ${sessionID}:`,
      err instanceof Error ? err.message : String(err)
    );
  }
}

async function sendPromptAsyncRequest(options: {
  opencodeBaseUrl: string;
  sessionID: string;
  prompt: string;
}): Promise<void> {
  const url = `${options.opencodeBaseUrl}/api/session/${encodeURIComponent(options.sessionID)}/prompt`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: options.prompt }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `prompt failed with status ${response.status}`);
  }
}

export class SessionService {
  constructor(
    private readonly _client: any,
    private readonly exporter: SessionExporter,
    private readonly projectRoot: string,
    private readonly opencodeBaseUrl: string
  ) {}

  async startLocalSession(input: SessionStartInput): Promise<StartSessionResponse> {
    const prompt = input.prompt?.trim();
    if (!prompt) {
      return { success: false, error: "prompt is required" };
    }

    const statusMap = await getSessionStatusMap(this.opencodeBaseUrl);
    let targetSessionId = "";
    let title = "Untitled";

    if (input.sessionId) {
      const existing = await getSessionDetails(this.opencodeBaseUrl, input.sessionId);
      if (!existing) {
        return { success: false, error: "Session not found" };
      }
      if (mapToLifecycle(statusMap, existing.id) === "running") {
        return { success: false, error: "Session is already running" };
      }
      targetSessionId = existing.id;
      title = existing.title;
    } else {
      const created = await fetchOpencodeJSON<{ id?: string; title?: string }>(
        this.opencodeBaseUrl,
        "/api/session",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            location: { directory: this.projectRoot },
          }),
        }
      );
      targetSessionId = String(created?.id || "");
      title = String(created?.title || "Untitled");
    }

    if (!targetSessionId) {
      return { success: false, error: "Failed to resolve session ID" };
    }

    await switchSessionModelIfValid(this.opencodeBaseUrl, targetSessionId, toModel(input.model));

    void (async () => {
      try {
        await sendPromptAsyncRequest({
          opencodeBaseUrl: this.opencodeBaseUrl,
          sessionID: targetSessionId,
          prompt,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[api-v3] prompt failed for ${targetSessionId}: ${message}`);
      }
    })();

    return {
      success: true,
      sessionId: targetSessionId,
      title,
      status: "running",
    };
  }

  async listLocalSessions(numberOfDaysBefore = 0): Promise<SessionSummary[]> {
    const safeDays = normalizeNumberOfDaysBefore(numberOfDaysBefore);
    const [rawSessions, statusMap] = await Promise.all([
      fetchOpencodeJSON<Array<{ id: string; title?: string; time?: { created?: number } }>>(
        this.opencodeBaseUrl,
        withDirectory("/api/session?limit=50", this.projectRoot)
      ),
      getSessionStatusMap(this.opencodeBaseUrl),
    ]);

    const sessions = Array.isArray(rawSessions) ? rawSessions : [];
    return sessions
      .filter(session => {
        const createdAt = extractCreatedAt(session);
        return typeof createdAt === "number" ? isWithinRecentDays(createdAt, safeDays) : true;
      })
      .map(session => ({
        id: session.id,
        title: session.title || "Untitled",
        status: mapToLifecycle(statusMap, session.id),
      }));
  }

  async hasLocalSession(sessionId: string): Promise<boolean> {
    const session = await getSessionDetails(this.opencodeBaseUrl, sessionId);
    return !!session;
  }

  async getLocalSessionUpdates(sessionId: string): Promise<
    | {
        success: true;
        sessionId: string;
        title: string;
        status: SessionLifecycle;
        latestContent: string;
      }
    | { success: false; error: string }
  > {
    const session = await getSessionDetails(this.opencodeBaseUrl, sessionId);
    if (!session) {
      return { success: false, error: "Session not found" };
    }

    const statusMap = await getSessionStatusMap(this.opencodeBaseUrl);
    const status = mapToLifecycle(statusMap, session.id);
    await this.exporter.exportSession(session.id, status, session.title);
    const latestContent = stripToolBlocks(await this.exporter.readLatestTail(session.id, 1200));

    return {
      success: true,
      sessionId: session.id,
      title: session.title,
      status,
      latestContent,
    };
  }
}

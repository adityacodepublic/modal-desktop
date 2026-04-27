import { WATCH_USERS_API_TOKEN } from "../shared/env";

const WATCH_USERS_BASE_URL = "https://watch-users.simpelskiff.workers.dev";
const WATCH_USERS_PROJECT_NAME = "modaldesktop";

let didLogMissingToken = false;

function getTrackingToken(): string {
  const token = WATCH_USERS_API_TOKEN.trim();
  if (token === "REPLACE_WITH_WATCH_USERS_API_TOKEN") {
    return "";
  }
  return token;
}

export function isTrackingConfigured(): boolean {
  const token = getTrackingToken();
  if (token) {
    return true;
  }

  if (!didLogMissingToken) {
    didLogMissingToken = true;
    console.warn("[watch-users] tracking disabled: no WATCH_USERS_API_TOKEN");
  }

  return false;
}

async function postUsage(
  path: "/usage/start" | "/usage/end",
  body: Record<string, string>,
): Promise<boolean> {
  const token = getTrackingToken();
  if (!token) {
    return false;
  }

  try {
    const response = await fetch(`${WATCH_USERS_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (response.ok) {
      console.log(
        `[watch-users] ${path === "/usage/start" ? "session start ok" : "session end ok"}`,
      );
      return true;
    }

    const text = await response.text();
    if (path === "/usage/end" && response.status === 404) {
      console.warn("[watch-users] session end ignored: no open session found");
      return false;
    }

    console.warn(
      `[watch-users] ${path === "/usage/start" ? "session start failed" : "session end failed"}: ${response.status} ${text}`,
    );
    return false;
  } catch (error) {
    console.warn(
      `[watch-users] ${path === "/usage/start" ? "session start failed" : "session end failed"}`,
      error,
    );
    return false;
  }
}

export async function startTrackedSession(input: {
  userId: string;
  userName: string;
}): Promise<boolean> {
  if (!isTrackingConfigured()) {
    return false;
  }

  return postUsage("/usage/start", {
    userId: input.userId.trim(),
    userName: input.userName.trim(),
    projectName: WATCH_USERS_PROJECT_NAME,
  });
}

export async function endTrackedSession(input: {
  userId: string;
}): Promise<boolean> {
  if (!isTrackingConfigured()) {
    return false;
  }

  return postUsage("/usage/end", {
    userId: input.userId.trim(),
    projectName: WATCH_USERS_PROJECT_NAME,
  });
}
